const fs = require('fs');
const path = require('path');

const API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const BASE_URL = 'https://v1.volleyball.api-sports.io';

// VolleySci AI lig kodları ile API-Volleyball arama anahtar kelimeleri eşleştirmesi
const LEAGUE_MATCHERS = [
  { code: 'SULTANLAR', country: 'Turkey', kw: ['sultanlar', 'women'] },
  { code: 'EFELER', country: 'Turkey', kw: ['efeler', 'men'] },
  { code: 'CL_WOMEN', country: 'Europe', kw: ['champions league women'] },
  { code: 'CL_MEN', country: 'Europe', kw: ['champions league', 'men'] },
  { code: 'CEV_CUP_W', country: 'Europe', kw: ['cev cup women'] },
  { code: 'CEV_CUP_M', country: 'Europe', kw: ['cev cup'] },

  { code: 'SERIE_A1_W', country: 'Italy', kw: ['serie a1 women'] },
  { code: 'SUPERLEGA_M', country: 'Italy', kw: ['superlega'] },
  { code: 'PLUSLIGA', country: 'Poland', kw: ['plusliga'] },
  { code: 'TAURON_W', country: 'Poland', kw: ['tauron liga', 'women'] },

  { code: 'GER_BL_W', country: 'Germany', kw: ['bundesliga women', '1. bundesliga women'] },
  { code: 'GER_BL_M', country: 'Germany', kw: ['bundesliga'] },

  { code: 'RUS_SL_W', country: 'Russia', kw: ['superliga women'] },
  { code: 'RUS_SL_M', country: 'Russia', kw: ['superliga'] },

  { code: 'BRA_SL_W', country: 'Brazil', kw: ['superliga women'] },
  { code: 'BRA_SL_M', country: 'Brazil', kw: ['superliga'] },

  { code: 'CZE_EL_W', country: 'Czech-Republic', kw: ['extraliga women'] },
  { code: 'CZE_EL_M', country: 'Czech-Republic', kw: ['extraliga'] },

  { code: 'CHN_CVL_W', country: 'China', kw: ['cvl women'] },
  { code: 'CHN_CVL_M', country: 'China', kw: ['cvl'] },

  { code: 'FRA_LA_W', country: 'France', kw: ['ligue a women'] },
  { code: 'FRA_LA_M', country: 'France', kw: ['ligue a'] },

  { code: 'JPN_SV_W', country: 'Japan', kw: ['sv.league women', 'v.league women'] },
  { code: 'JPN_SV_M', country: 'Japan', kw: ['sv.league', 'v.league'] },
  { code: 'KOR_VL_W', country: 'South-Korea', kw: ['v-league women'] },
  { code: 'KOR_VL_M', country: 'South-Korea', kw: ['v-league'] },
  { code: 'USA_PVF_W', country: 'USA', kw: ['pvf', 'pro volleyball'] },

  { code: 'GRE_A1_W', country: 'Greece', kw: ['a1 women', 'volley league women'] },
  { code: 'GRE_A1_M', country: 'Greece', kw: ['volley league', 'a1'] },
  { code: 'BEL_M', country: 'Belgium', kw: ['liga a'] },
  { code: 'NED_ER_W', country: 'Netherlands', kw: ['eredivisie women'] },
  { code: 'SRB_SL_W', country: 'Serbia', kw: ['superliga women'] },

  { code: 'VNL_W', country: 'World', kw: ['nations league women'] },
  { code: 'VNL_M', country: 'World', kw: ['nations league'] }
];

function mapLeagueCode(apiLeague) {
  if (!apiLeague) return null;
  const cName = (apiLeague.country?.name || '').toLowerCase();
  const lName = (apiLeague.name || '').toLowerCase();

  for (const m of LEAGUE_MATCHERS) {
    const countryMatch = cName === m.country.toLowerCase() || (m.country === 'Europe' && cName.includes('europe')) || (m.country === 'World' && cName.includes('world'));
    if (!countryMatch) continue;
    if (m.kw.some(k => lName.includes(k))) {
      // Erkek/Kadın ayrımında yanlış eşleşmeyi önle
      const isWomenApi = lName.includes('women') || lName.includes(' w');
      const isWomenCode = m.code.includes('_W') || m.code === 'SULTANLAR' || m.code === 'CL_WOMEN';
      if (isWomenApi === isWomenCode) return m.code;
    }
  }
  return null;
}

async function fetchJson(endpoint) {
  const res = await fetch(`${BASE_URL}${endpoint}`, {
    headers: { 'x-apisports-key': API_KEY }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${endpoint}`);
  return res.json();
}

function getDateStr(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

async function main() {
  const outPath = path.join(process.cwd(), 'stats.json');

  if (!API_KEY) {
    console.log('API_VOLLEYBALL_KEY tanımlı değil; mevcut stats.json korunuyor.');
    return;
  }

  try {
    const dates = [getDateStr(0), getDateStr(1)];
    const allMatches = [];

    for (const date of dates) {
      console.log(`Tarih çekiliyor: ${date}`);
      const data = await fetchJson(`/games?date=${date}&timezone=Europe/Istanbul`);
      const games = Array.isArray(data.response) ? data.response : [];

      for (const g of games) {
        const leagueCode = mapLeagueCode(g.league);
        if (!leagueCode) continue;

        const hSets = g.scores?.home;
        const aSets = g.scores?.away;
        const statusShort = g.status?.short || '';
        const isLive = ['S1', 'S2', 'S3', 'S4', 'S5', 'LIVE'].includes(statusShort);
        const liveScore = isLive && hSets !== null && aSets !== null ? `${hSets}-${aSets} (${statusShort})` : null;

        // API'den detaylı hücum/savunma reytingi gelmezse dengeli başlangıç değeri atanır
        allMatches.push({
          id: `av_${g.id}`,
          league: leagueCode,
          commenceTime: g.date,
          liveScore,
          hasStats: false,
          homeTeam: g.teams?.home?.name || 'Ev Sahibi',
          awayTeam: g.teams?.away?.name || 'Deplasman',
          homeOff: 108.0,
          homeDef: 94.0,
          awayOff: 107.0,
          awayDef: 95.0,
          ml1: null,
          ml2: null,
          hcpHome15: null,
          hcpAway15: null,
          totalLine: leagueCode.includes('_W') || leagueCode === 'SULTANLAR' || leagueCode === 'CL_WOMEN' ? 178.5 : 182.5,
          overOdds: 1.85,
          underOdds: 1.85
        });
      }
    }

    const payload = {
      updatedAt: new Date().toISOString(),
      count: allMatches.length,
      matches: allMatches
    };

    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`Toplam ${allMatches.length} maç stats.json dosyasına yazıldı.`);
  } catch (err) {
    console.error('Veri çekme hatası:', err.message);
    process.exit(1);
  }
}

main();
