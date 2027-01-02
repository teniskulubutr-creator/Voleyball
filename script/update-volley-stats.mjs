import fs from 'node:fs/promises';
import path from 'node:path';

const API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const BASE_URL = 'https://v1.volleyball.api-sports.io';

// index.html'deki LEAGUES kodlarıyla API-Volleyball lig ID eşleştirmesi
// Not: API-Sports ücretsiz planda güncel ID'leri panelden kontrol edebilirsin.
const LEAGUE_MAP = {
  SULTANLAR: { ids: [137], name: 'Türkiye Sultanlar Ligi (K)' },
  EFELER: { ids: [136], name: 'Türkiye Efeler Ligi (E)' },
  CL_WOMEN: { ids: [11], name: 'CEV Şampiyonlar Ligi (K)' },
  CL_MEN: { ids: [10], name: 'CEV Şampiyonlar Ligi (E)' },
  SERIE_A1_W: { ids: [45], name: 'İtalya Serie A1 (K)' },
  SUPERLEGA_M: { ids: [44], name: 'İtalya SuperLega (E)' },
  PLUSLIGA: { ids: [67], name: 'Polonya PlusLiga (E)' },
  GER_BL_W: { ids: [36], name: 'Almanya Bundesliga (K)' },
  BRA_SL_W: { ids: [23], name: 'Brezilya Superliga (K)' }
};

function findLeagueCode(leagueId) {
  for (const [code, info] of Object.entries(LEAGUE_MAP)) {
    if (info.ids.includes(Number(leagueId))) return code;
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

    // En çok pazar sunan büroyu seç
    const bm = oddsResp[0].bookmakers[0];
    const bets = bm.bets || [];
    const out = {};

    // Maç Sonucu (Home/Away)
    const winnerBet = bets.find(b => b.id === 1 || /Home\/Away|Winner/i.test(b.name));
    if (winnerBet?.values) {
      const h = winnerBet.values.find(v => /Home/i.test(v.value));
      const a = winnerBet.values.find(v => /Away/i.test(v.value));
      if (h) out.ml1 = Number(h.odd);
      if (a) out.ml2 = Number(a.odd);
    }

    // Toplam Sayı Alt / Üst (Over/Under)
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

    // Puan Handikap (Asian Handicap / Points Handicap)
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
    console.error('HATA: API_VOLLEYBALL_KEY ortam değişkeni tanımlı değil.');
    process.exit(1);
  }

  const dates = [getDateStr(0), getDateStr(1)]; // Bugün + Yarın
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

      // Ücretsiz API limitini (günlük 100 istek) aşmamak için ilk 15 eşleşen maçın oranını çek
      let odds = {};
      if (matches.length < 15) {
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
  await fs.writeFile(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Tamamlandı: ${matches.length} maç stats.json dosyasına yazıldı.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
