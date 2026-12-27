// scripts/fetch-volley-stats.js
const fs = require('fs');

const VOLLEY_API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const OUT_FILE = 'stats.json';

const normName = s => String(s || '')
  .toLowerCase()
  .replace(/ı/g, 'i')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(vk|sk|vc|as|volley|volleyball|voleybol|club|kulubu|women|men|w|m)\b/g, ' ')
  .replace(/[^a-z0-9]/g, '');

const TEAM_ALIASES = {
  "vakifbankistanbul": "vakifbank",
  "eczacibasidynavit": "eczacibasi",
  "fenerbahcemedicana": "fenerbahce",
  "fenerbahceopet": "fenerbahce",
  "turkhavayollari": "thy",
  "galatasaraydaikin": "galatasaray",
  "ziraatbankkart": "ziraatbankasi",
  "halkbankankara": "halkbank",
  "proseccodocimoco": "conegliano",
  "imocovolleyconegliano": "conegliano",
  "savinoDelBenescandicci": "scandicci",
  "savinodelbenescandicci": "scandicci",
  "allianzverovolleymilano": "milanow",
  "sirSusaVimPerugia": "perugia",
  "sirsusavimperugia": "perugia",
  "itasTrentino": "trentino",
  "itastrentino": "trentino",
  "cucineLubeCivitanova": "civitanova",
  "cucinelubecivitanova": "civitanova",
  "jastrzebskiwegiel": "jastrzebski",
  "zaksakedzierzynkozle": "zaksa"
};

// statik güç verileri: off (hücum verimliliği 100 bazlı), def (savunma/blok/manşet 100 bazlı, düşük = daha iyi), avgPts (set başı ortalama sayı katkısı)
const TEAM_STATS = {
  // --- Sultanlar Ligi (Kadınlar) ---
  "vakifbank": { off: 114.5, def: 90.0, avgPts: 24.8 },
  "fenerbahce": { off: 115.0, def: 90.5, avgPts: 24.9 },
  "eczacibasi": { off: 113.8, def: 91.2, avgPts: 24.6 },
  "thy": { off: 106.5, def: 96.8, avgPts: 23.0 },
  "galatasaray": { off: 107.2, def: 96.2, avgPts: 23.2 },
  "kuzeyboru": { off: 104.5, def: 98.5, avgPts: 22.6 },
  "niluferbelediyespor": { off: 100.5, def: 101.8, avgPts: 21.8 },
  "aydinbuyuksehir": { off: 99.8, def: 102.2, avgPts: 21.5 },
  "besiktas": { off: 99.2, def: 102.5, avgPts: 21.4 },
  "sigortashop": { off: 98.0, def: 103.5, avgPts: 21.1 },

  // --- Efeler Ligi (Erkekler) ---
  "ziraatbankasi": { off: 113.5, def: 91.0, avgPts: 24.7 },
  "halkbank": { off: 114.0, def: 91.5, avgPts: 24.8 },
  "fenerbahce_m": { off: 110.2, def: 94.0, avgPts: 24.0 },
  "galatasaray_m": { off: 109.5, def: 94.8, avgPts: 23.8 },
  "arkasspor": { off: 107.5, def: 96.5, avgPts: 23.4 },
  "sportoto": { off: 105.0, def: 98.2, avgPts: 22.9 },
  "altekma": { off: 101.5, def: 101.0, avgPts: 22.0 },
  "cizrebelediyespor": { off: 100.8, def: 101.5, avgPts: 21.8 },

  // --- İtalya Serie A1 (Kadınlar) ---
  "conegliano": { off: 118.0, def: 87.5, avgPts: 25.0 },
  "scandicci": { off: 112.8, def: 92.0, avgPts: 24.3 },
  "milanow": { off: 112.2, def: 92.5, avgPts: 24.1 },
  "novara": { off: 109.5, def: 94.5, avgPts: 23.6 },
  "chieri": { off: 106.0, def: 97.0, avgPts: 22.9 },

  // --- İtalya SuperLega (Erkekler) ---
  "perugia": { off: 116.5, def: 89.0, avgPts: 25.0 },
  "trentino": { off: 114.2, def: 90.8, avgPts: 24.6 },
  "civitanova": { off: 111.5, def: 93.2, avgPts: 24.0 },
  "piacenza": { off: 110.8, def: 93.8, avgPts: 23.9 },
  "monza": { off: 107.5, def: 96.5, avgPts: 23.2 },

  // --- Polonya PlusLiga (Erkekler) ---
  "jastrzebski": { off: 114.0, def: 91.0, avgPts: 24.6 },
  "projektvarsova": { off: 112.2, def: 92.5, avgPts: 24.2 },
  "wartazawiercie": { off: 111.8, def: 92.8, avgPts: 24.1 },
  "zaksa": { off: 108.5, def: 95.5, avgPts: 23.5 },
  "resovia": { off: 109.0, def: 95.0, avgPts: 23.6 }
};

const API_VOLLEY_LEAGUES = [
  { id: 132, code: 'SULTANLAR', name: 'Türkiye Sultanlar Ligi (K)' },
  { id: 131, code: 'EFELER', name: 'Türkiye Efeler Ligi (E)' },
  { id: 89,  code: 'SERIE_A1_W', name: 'İtalya Serie A1 (K)' },
  { id: 97,  code: 'SUPERLEGA_M', name: 'İtalya SuperLega (E)' },
  { id: 113, code: 'PLUSLIGA', name: 'Polonya PlusLiga (E)' },
  { id: 249, code: 'CL_WOMEN', name: 'CEV Şampiyonlar Ligi (K)' },
  { id: 248, code: 'CL_MEN', name: 'CEV Şampiyonlar Ligi (E)' }
];

function getDateStr(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
}

function findTeamStats(rawName, apiMap = {}) {
  const rn = normName(rawName);
  const n = TEAM_ALIASES[rn] || rn;
  if (!n) return null;
  if (apiMap[n]) return { ...apiMap[n], source: 'api_volleyball' };
  if (TEAM_STATS[n]) return { ...TEAM_STATS[n], source: 'static' };
  for (const [k, v] of Object.entries(TEAM_STATS)) {
    if (Math.min(n.length, k.length) >= 5 && (n.includes(k) || k.includes(n))) {
      return { ...v, source: 'static_fuzzy' };
    }
  }
  return null;
}

async function fetchFixtures() {
  const matches = [];
  if (!VOLLEY_API_KEY) {
    console.log('API_VOLLEYBALL_KEY tanimli degil, bos/yedek stats.json olusturuluyor.');
    fs.writeFileSync(OUT_FILE, JSON.stringify({
      updatedAt: new Date().toISOString(),
      count: 0,
      teams: TEAM_STATS,
      matches: []
    }, null, 2));
    return;
  }

  const dates = [getDateStr(0), getDateStr(1)];
  for (const lg of API_VOLLEY_LEAGUES) {
    for (const date of dates) {
      try {
        const url = `https://v1.volleyball.api-sports.io/games?league=${lg.id}&season=2026&date=${date}`;
        const res = await fetch(url, { headers: { 'x-apisports-key': VOLLEY_API_KEY } });
        if (!res.ok) continue;
        const data = await res.json();
        const games = data.response || [];

        for (const g of games) {
          const homeName = g?.teams?.home?.name;
          const awayName = g?.teams?.away?.name;
          if (!homeName || !awayName) continue;
          const hs = findTeamStats(homeName);
          const as = findTeamStats(awayName);

          matches.push({
            id: `vb-${g.id}`,
            league: lg.code,
            homeTeam: homeName,
            awayTeam: awayName,
            commenceTime: g.date,
            homeSets: g?.scores?.home ?? null,
            awaySets: g?.scores?.away ?? null,
            homeOff: hs?.off ?? null,
            homeDef: hs?.def ?? null,
            awayOff: as?.off ?? null,
            awayDef: as?.def ?? null,
            totalLine: 180.5,
            overOdds: null,
            underOdds: null,
            ml1: null,
            ml2: null,
            hasStats: !!(hs && as),
            isSynthetic: !(hs && as)
          });
        }
      } catch (e) {
        console.warn(`API-Volleyball hatasi (${lg.name}):`, e.message);
      }
    }
  }

  matches.sort((a, b) => {
    if ((a.hasStats ? 1 : 0) !== (b.hasStats ? 1 : 0)) return (b.hasStats ? 1 : 0) - (a.hasStats ? 1 : 0);
    return new Date(a.commenceTime || 0) - new Date(b.commenceTime || 0);
  });

  fs.writeFileSync(OUT_FILE, JSON.stringify({
    updatedAt: new Date().toISOString(),
    count: matches.length,
    matchedCount: matches.filter(m => m.hasStats).length,
    teams: TEAM_STATS,
    matches
  }, null, 2));
  console.log(`Toplam ${matches.length} voleybol maci ${OUT_FILE} dosyasina yazildi.`);
}

fetchFixtures().catch(err => { console.error(err); process.exit(1); });
