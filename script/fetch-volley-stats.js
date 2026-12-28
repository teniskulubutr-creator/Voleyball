const fs = require('fs');
const path = require('path');

const API_KEY = process.env.API_VOLLEYBALL_KEY || '';
const ODDS_API_KEY = process.env.THE_ODDS_API_KEY || '';
const BASE_URL = 'https://v1.volleyball.api-sports.io';

// VolleySci AI lig kodları ile API-Volleyball arama anahtar kelimeleri eşleştirmesi
const LEAGUE_MATCHERS = [
  { code: 'SULTANLAR', country: 'Turkey', kw: ['sultanlar'] },
  { code: 'EFELER', country: 'Turkey', kw: ['efeler'] },
  { code: 'CL_WOMEN', country: 'Europe', kw: ['champions league women', 'champions league - women'] },
  { code: 'CL_MEN', country: 'Europe', kw: ['champions league'] },
  { code: 'CEV_CUP_W', country: 'Europe', kw: ['cev cup women', 'cev cup - women'] },
  { code: 'CEV_CUP_M', country: 'Europe', kw: ['cev cup'] },

  { code: 'SERIE_A1_W', country: 'Italy', kw: ['serie a1 women', 'serie a1'] },
  { code: 'SUPERLEGA_M', country: 'Italy', kw: ['superlega', 'serie a1', 'coppa italia a1', 'a1'] },
  { code: 'PLUSLIGA', country: 'Poland', kw: ['plusliga', 'polish cup'] },
  { code: 'TAURON_W', country: 'Poland', kw: ['tauron', 'liga women', 'polish cup women'] },

  { code: 'GER_BL_W', country: 'Germany', kw: ['1. bundesliga women', 'bundesliga women'] },
  { code: 'GER_BL_M', country: 'Germany', kw: ['1. bundesliga', 'bundesliga'] },

  { code: 'RUS_SL_W', country: 'Russia', kw: ['superleague women', 'superliga women'] },
  { code: 'RUS_SL_M', country: 'Russia', kw: ['superleague', 'superliga'] },

  { code: 'BRA_SL_W', country: 'Brazil', kw: ['superliga women', 'superliga'] },
  { code: 'BRA_SL_M', country: 'Brazil', kw: ['superliga'] },

  { code: 'CZE_EL_W', country: 'Czech-Republic', kw: ['extraliga women'] },
  { code: 'CZE_EL_M', country: 'Czech-Republic', kw: ['extraliga'] },

  { code: 'CHN_CVL_W', country: 'China', kw: ['cvl women', 'super league women'] },
  { code: 'CHN_CVL_M', country: 'China', kw: ['cvl', 'super league'] },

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

const FINISHED_STATUSES = ['FT', 'AET', 'PEN', 'CANC', 'PST', 'ABD', 'AWD', 'WO', 'INTR'];
const LIVE_STATUSES = ['S1', 'S2', 'S3', 'S4', 'S5', 'LIVE'];

function mapLeagueCode(g) {
  const apiLeague = g.league;
  if (!apiLeague) return null;
  const cName = (g.country?.name || apiLeague.country?.name || '').toLowerCase().trim();
  const lName = (apiLeague.name || '').toLowerCase().trim();

  const isWomenApi =
    lName.includes('women') ||
    lName.includes('female') ||
    /\bw\b/.test(lName) ||
    lName.endsWith(' w');

  for (const m of LEAGUE_MATCHERS) {
    const isWomenCode = m.code.includes('_W') || m.code === 'SULTANLAR' || m.code === 'CL_WOMEN';
    if (isWomenApi !== isWomenCode) continue;

    const mc = m.country.toLowerCase();
    const countryMatch =
      !cName ||
      cName === mc ||
      cName.includes(mc) ||
      mc.includes(cName) ||
      (mc === 'czech-republic' && cName.includes('czech')) ||
      (mc === 'south-korea' && cName.includes('korea'));
    if (!countryMatch) continue;

    if (m.kw.some(k => lName === k || lName.includes(k))) {
      return m.code;
    }
  }
  return null;
}

function normalizeName(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(vk|vc|vb|sk|sc|ec|w|women|men|volley|volleyball|club|spor|kulubu|belediyesi|dynavit|medicana)\b/g, ' ')
    .replace(/[^a-z0-9]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isTeamMatch(a, b) {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const ta = new Set(na.split(' ').filter(w => w.length >= 3));
  const tb = nb.split(' ').filter(w => w.length >= 3);
  if (!ta.size || !tb.length) return false;
  const common = tb.filter(w => ta.has(w)).length;
  return common >= 1 && (common / Math.max(ta.size, tb.length)) >= 0.5;
}

async function fetchJson(url, headers = {}) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status} - ${url}`);
  return res.json();
}

function getDateStr(offsetDays = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

async function fetchOddsApiVolley() {
  if (!ODDS_API_KEY) {
    console.log('THE_ODDS_API_KEY tanımlı değil; oran eşleştirmesi atlanıyor.');
    return [];
  }
  try {
    const sports = await fetchJson(`https://api.the-odds-api.com/v4/sports/?apiKey=${ODDS_API_KEY}`);
    const volleyKeys = (Array.isArray(sports) ? sports : [])
      .filter(s => s.key && s.key.startsWith('volleyball_') && s.active)
      .map(s => s.key);

    console.log(`The Odds API aktif voleybol ligleri: ${volleyKeys.length}`);
    const oddsEvents = [];

    for (const key of volleyKeys) {
      try {
        const data = await fetchJson(
          `https://api.the-odds-api.com/v4/sports/${key}/odds/?apiKey=${ODDS_API_KEY}&regions=eu&markets=h2h,totals,spreads`
        );
        if (Array.isArray(data)) oddsEvents.push(...data);
      } catch (e) {
        console.warn(`Odds çekilemedi (${key}):`, e.message);
      }
    }
    return oddsEvents;
  } catch (err) {
    console.warn('The Odds API genel hata:', err.message);
    return [];
  }
}

function extractOdds(event) {
  const result = { ml1: null, ml2: null, hcpHome15: null, hcpAway15: null, totalLine: null, overOdds: null, underOdds: null };
  const books = Array.isArray(event.bookmakers) ? event.bookmakers : [];
  if (!books.length) return result;

  for (const book of books) {
    const markets = Array.isArray(book.markets) ? book.markets : [];
    for (const m of markets) {
      if (m.key === 'h2h' && result.ml1 === null) {
        const hOut = m.outcomes.find(o => o.name === event.home_team);
        const aOut = m.outcomes.find(o => o.name === event.away_team);
        if (hOut && aOut) {
          result.ml1 = Number(hOut.price);
          result.ml2 = Number(aOut.price);
        }
      }
      if (m.key === 'totals' && result.totalLine === null) {
        const overOut = m.outcomes.find(o => o.name === 'Over');
        const underOut = m.outcomes.find(o => o.name === 'Under');
        if (overOut && underOut && overOut.point) {
          result.totalLine = Number(overOut.point);
          result.overOdds = Number(overOut.price);
          result.underOdds = Number(underOut.price);
        }
      }
      if (m.key === 'spreads' && result.hcpHome15 === null) {
        const hSp = m.outcomes.find(o => o.name === event.home_team && Number(o.point) === -1.5);
        const aSp = m.outcomes.find(o => o.name === event.away_team && Number(o.point) === 1.5);
        if (hSp) result.hcpHome15 = Number(hSp.price);
        if (aSp) result.hcpAway15 = Number(aSp.price);
      }
    }
    if (result.ml1 !== null && result.totalLine !== null && result.hcpHome15 !== null) break;
  }
  return result;
}

async function main() {
  const outPath = path.join(process.cwd(), 'stats.json');

  if (!API_KEY) {
    console.log('API_VOLLEYBALL_KEY tanımlı değil; mevcut stats.json korunuyor.');
    return;
  }

  try {
    const [oddsEvents] = await Promise.all([fetchOddsApiVolley()]);
    const dates = [getDateStr(0), getDateStr(1)];
    const allMatches = [];
    const unmatchedLeagues = new Set();
    let matchedOddsCount = 0;
    let skippedFinished = 0;
    const nowMs = Date.now();

    for (const date of dates) {
      console.log(`Tarih çekiliyor: ${date}`);
      const data = await fetchJson(`${BASE_URL}/games?date=${date}&timezone=Europe/Istanbul`, {
        'x-apisports-key': API_KEY
      });
      const games = Array.isArray(data.response) ? data.response : [];
      console.log(`${date} -> API'den gelen toplam maç: ${games.length}`);
      if (data.errors && Object.keys(data.errors).length) {
        console.log('API Hatası:', JSON.stringify(data.errors));
      }

      for (const g of games) {
        const statusShort = String(g.status?.short || '').toUpperCase();
        const isLive = LIVE_STATUSES.includes(statusShort);
        const isFinished = FINISHED_STATUSES.includes(statusShort);

        // Bitmiş, ertelenmiş veya iptal edilmiş maçları atla
        if (isFinished) {
          skippedFinished++;
          continue;
        }

        // Canlı değilse ve başlama saati 2.5 saatten fazla geçmişse atla
        const gameMs = g.date ? new Date(g.date).getTime() : NaN;
        if (!isLive && !Number.isNaN(gameMs) && (nowMs - gameMs) > 2.5 * 60 * 60 * 1000) {
          skippedFinished++;
          continue;
        }

        const leagueCode = mapLeagueCode(g);
        if (!leagueCode) {
          unmatchedLeagues.add(`${g.country?.name || g.league?.country?.name || '?'} - ${g.league?.name || '?'}`);
          continue;
        }

        const homeName = g.teams?.home?.name || 'Ev Sahibi';
        const awayName = g.teams?.away?.name || 'Deplasman';

        const matchedEvent = oddsEvents.find(ev =>
          (isTeamMatch(ev.home_team, homeName) && isTeamMatch(ev.away_team, awayName)) ||
          (isTeamMatch(ev.home_team, awayName) && isTeamMatch(ev.away_team, homeName))
        );

        let odds = {
          ml1: null,
          ml2: null,
          hcpHome15: null,
          hcpAway15: null,
          totalLine: null,
          overOdds: null,
          underOdds: null
        };

        if (matchedEvent) {
          const ex = extractOdds(matchedEvent);
          const isReversed = isTeamMatch(matchedEvent.home_team, awayName) && isTeamMatch(matchedEvent.away_team, homeName);
          odds.ml1 = isReversed ? ex.ml2 : ex.ml1;
          odds.ml2 = isReversed ? ex.ml1 : ex.ml2;
          odds.hcpHome15 = isReversed ? ex.hcpAway15 : ex.hcpHome15;
          odds.hcpAway15 = isReversed ? ex.hcpHome15 : ex.hcpAway15;
          if (ex.totalLine) odds.totalLine = ex.totalLine;
          if (ex.overOdds) odds.overOdds = ex.overOdds;
          if (ex.underOdds) odds.underOdds = ex.underOdds;
          if (odds.ml1 || odds.ml2) matchedOddsCount++;
        }

        const hSets = g.scores?.home;
        const aSets = g.scores?.away;
        const liveScore = isLive && hSets !== null && aSets !== null ? `${hSets}-${aSets} (${statusShort})` : null;

        allMatches.push({
          id: `av_${g.id}`,
          league: leagueCode,
          commenceTime: g.date,
          liveScore,
          hasStats: Boolean(odds.ml1 && odds.ml2),
          homeTeam: homeName,
          awayTeam: awayName,
          homeOff: 108.0,
          homeDef: 94.0,
          awayOff: 107.0,
          awayDef: 95.0,
          ...odds
        });
      }
    }

    if (unmatchedLeagues.size > 0) {
      console.log('Eşleşmeyen ligler (ilk 25):', Array.from(unmatchedLeagues).slice(0, 25).join(' | '));
    }

    const payload = {
      updatedAt: new Date().toISOString(),
      count: allMatches.length,
      matchedOddsCount,
      skippedFinished,
      matches: allMatches
    };

    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2), 'utf8');
    console.log(`Toplam ${allMatches.length} maç (${matchedOddsCount} oran eşleşmesi, ${skippedFinished} bitmiş/geçmiş maç atlandı) stats.json dosyasına yazıldı.`);
  } catch (err) {
    console.error('Veri çekme hatası:', err.message);
    process.exit(1);
  }
}

main();
