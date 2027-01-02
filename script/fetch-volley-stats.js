const fs = require('fs');
const path = require('path');

const API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const BASE_URL = 'https://v1.volleyball.api-sports.io';

const LEAGUE_MAP = {
  SULTANLAR: [137],
  EFELER: [136],
  CL_WOMEN: [11],
  CL_MEN: [10],
  SERIE_A1_W: [45],
  SUPERLEGA_M: [44],
  PLUSLIGA: [67],
  GER_BL_W: [36],
  BRA_SL_W: [23]
};

function findLeagueCode(leagueId) {
  for (const [code, ids] of Object.entries(LEAGUE_MAP)) {
    if (ids.includes(Number(leagueId))) return code;
  }
  return null;
}

async function apiGet(endpoint) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { 'x-apisports-key': API_KEY }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${endpoint}`);
  const data = await res.json();
  return data.response || [];
}

function getDateStr(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

async function fetchOddsForGame(gameId) {
  try {
    const oddsResp = await apiGet(`/odds?game=${gameId}`);
    if (!oddsResp.length || !oddsResp[0].bookmakers?.length) return {};

    const bm = oddsResp[0].bookmakers[0];
    const bets = bm.bets || [];
    const out = {};

    // Maç Sonucu (MS 1 / MS 2)
    const winnerBet = bets.find(b => b.id === 1 || /Home\/Away|Winner/i.test(b.name));
    if (winnerBet?.values) {
      const h = winnerBet.values.find(v => /Home/i.test(v.value));
      const a = winnerBet.values.find(v => /Away/i.test(v.value));
      if (h) out.ml1 = Number(h.odd);
      if (a) out.ml2 = Number(a.odd);
    }

    // Toplam Sayı Alt / Üst
    const ouBet = bets.find(b => /Over\/Under/i.test(b.name) && !/Set/i.test(b.name));
    if (ouBet?.values) {
      const overVal = ouBet.values.find(v => /^Over\s/i.test(v.value));
      const underVal = ouBet.values.find(v => /^Under\s/i.test(v.value));
      if (overVal && underVal) {
        const lineMatch = overVal.value.match(/([\d.]+)/);
        if (lineMatch) out.totalLine = Number(lineMatch[1]);
        out.overOdds = Number(overVal.odd);
        out.underOdds = Number(underVal.odd);
      }
    }

    // Puan Handikap (HMS)
    const hcpBet = bets.find(b => /Handicap/i.test(b.name) && !/Set/i.test(b.name));
    if (hcpBet?.values) {
      const h = hcpBet.values.find(v => /^Home/i.test(v.value));
      const a = hcpBet.values.find(v => /^Away/i.test(v.value));
      if (h && a) {
        const m = h.value.match(/([+-]?[\d.]+)/);
        if (m) out.ptsHcpLine = Number(m[1]);
        out.ptsHcpHome = Number(h.odd);
        out.ptsHcpAway = Number(a.odd);
      }
    }

    return out;
  } catch {
    return {};
  }
}

async function main() {
  if (!API_KEY) {
    console.error('HATA: API_VOLLEYBALL_KEY tanımlı değil.');
    process.exit(1);
  }

  const dates = [getDateStr(0), getDateStr(1)];
  const matches = [];

  for (const dt of dates) {
    console.log(`Fikstür çekiliyor: ${dt}`);
    const games = await apiGet(`/games?date=${dt}`);
    for (const g of games) {
      const code = findLeagueCode(g.league?.id);
      if (!code) continue;

      const isLive = ['S1', 'S2', 'S3', 'S4', 'S5', 'LIVE'].includes(g.status?.short);
      const liveScore = isLive
        ? `${g.scores?.home ?? 0}-${g.scores?.away ?? 0} (${g.status?.short})`
        : null;

      let odds = {};
      if (matches.length < 12) {
        odds = await fetchOddsForGame(g.id);
      }

      matches.push({
        id: `av_${g.id}`,
        league: code,
        commenceTime: g.date,
        liveScore,
        hasStats: Boolean(odds.ml1 && odds.ml2),
        homeTeam: g.teams?.home?.name || 'Ev Sahibi',
        awayTeam: g.teams?.away?.name || 'Deplasman',
        homeOff: 108.0,
        homeDef: 92.0,
        awayOff: 107.0,
        awayDef: 93.0,
        ...odds
      });
    }
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    count: matches.length,
    matches
  };

  const outPath = path.resolve(process.cwd(), 'stats.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Tamamlandı: ${matches.length} maç stats.json dosyasına yazıldı.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
