const fs = require('fs');
const path = require('path');

const API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const BASE_URL = 'https://v1.volleyball.api-sports.io';

function mapLeagueCode(leagueObj) {
  const name = (leagueObj?.name || '').toLowerCase();
  const country = (leagueObj?.country?.name || '').toLowerCase();
  const isWomen = /women|kadin|female|\(w\)|f\b|sultanlar|tauron|serie a1 women/i.test(name);

  if (country.includes('turkey')) return isWomen ? 'SULTANLAR' : 'EFELER';
  if (name.includes('champions league')) return isWomen ? 'CL_WOMEN' : 'CL_MEN';
  if (name.includes('cev cup')) return isWomen ? 'CEV_CUP_W' : 'CEV_CUP_M';
  if (country.includes('italy')) return isWomen ? 'SERIE_A1_W' : 'SUPERLEGA_M';
  if (country.includes('poland')) return isWomen ? 'TAURON_W' : 'PLUSLIGA';
  if (country.includes('germany')) return isWomen ? 'GER_BL_W' : 'GER_BL_M';
  if (country.includes('russia')) return isWomen ? 'RUS_SL_W' : 'RUS_SL_M';
  if (country.includes('brazil')) return isWomen ? 'BRA_SL_W' : 'BRA_SL_M';
  if (country.includes('czech')) return isWomen ? 'CZE_EL_W' : 'CZE_EL_M';
  if (country.includes('china')) return isWomen ? 'CHN_CVL_W' : 'CHN_CVL_M';
  if (country.includes('france')) return isWomen ? 'FRA_LA_W' : 'FRA_LA_M';
  if (country.includes('japan')) return isWomen ? 'JPN_SV_W' : 'JPN_SV_M';
  if (country.includes('korea')) return isWomen ? 'KOR_VL_W' : 'KOR_VL_M';
  if (country.includes('greece')) return isWomen ? 'GRE_A1_W' : 'GRE_A1_M';
  if (country.includes('belgium')) return 'BEL_M';
  if (country.includes('netherlands')) return 'NED_ER_W';
  if (country.includes('serbia')) return 'SRB_SL_W';
  if (name.includes('nations league') || name.includes('vnl')) return isWomen ? 'VNL_W' : 'VNL_M';

  return (leagueObj?.name || 'VOLLEY').toUpperCase().replace(/[^A-Z0-9]+/g, '_').slice(0, 18);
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

    const winnerBet = bets.find(b => b.id === 1 || /Home\/Away|Winner/i.test(b.name));
    if (winnerBet?.values) {
      const h = winnerBet.values.find(v => /Home/i.test(v.value));
      const a = winnerBet.values.find(v => /Away/i.test(v.value));
      if (h) out.ml1 = Number(h.odd);
      if (a) out.ml2 = Number(a.odd);
    }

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

  const dates = [getDateStr(0), getDateStr(1), getDateStr(2)];
  const matches = [];
  const seenIds = new Set();
  const FINISHED_STATUSES = ['FT', 'AET', 'POST', 'CANC', 'ABD', 'AWD', 'WO'];

  for (const dt of dates) {
    console.log(`Fikstür çekiliyor: ${dt}`);
    const games = await apiGet(`/games?date=${dt}`);
    for (const g of games) {
      if (seenIds.has(g.id)) continue;
      seenIds.add(g.id);

      const status = g.status?.short || '';
      const isLive = ['S1', 'S2', 'S3', 'S4', 'S5', 'LIVE'].includes(status);

      // Bitmiş, iptal veya ertelenmiş maçları atla
      if (FINISHED_STATUSES.includes(status)) continue;

      // Başlama saati 3 saatten fazla geçmiş ve canlı olmayan maçları atla
      if (!isLive && g.date) {
        const matchTs = new Date(g.date).getTime();
        if (matchTs < Date.now() - 3 * 60 * 60 * 1000) continue;
      }

      const code = mapLeagueCode(g.league);
      const countryName = g.league?.country?.name ? `${g.league.country.name} • ` : '';
      const leagueFullName = `${countryName}${g.league?.name || code}`;

      const liveScore = isLive
        ? `${g.scores?.home ?? 0}-${g.scores?.away ?? 0} (${status})`
        : null;

      let odds = {};
      if (matches.length < 20) {
        odds = await fetchOddsForGame(g.id);
      }

      matches.push({
        id: `av_${g.id}`,
        league: code,
        leagueName: leagueFullName,
        status,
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

  // Lig bazlı maç sayıları özeti
  const leagueCounts = {};
  for (const m of matches) {
    leagueCounts[m.league] = (leagueCounts[m.league] || 0) + 1;
  }

  const payload = {
    updatedAt: new Date().toISOString(),
    count: matches.length,
    leagueCounts,
    matches
  };

  const outPath = path.resolve(process.cwd(), 'stats.json');
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`Tamamlandı: ${matches.length} aktif/gelecek maç stats.json dosyasına yazıldı.`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
