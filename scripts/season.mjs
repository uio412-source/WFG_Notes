// 2026 시즌 전체 일정 + 후원선수 대회별 성적(순위·타수·상금) 생성
//   node scripts/season.mjs [year]
// - PGA TOUR / LIV Golf / DP World Tour: ESPN 리더보드에서 자동 수집
// - KPGA / Asian Tour / JGTO: data/season_manual.json (공식 사이트에서 정리한 데이터)를 병합
// 결과: data/season.json

import fs from 'node:fs/promises';

const YEAR = Number(process.argv[2]) || 2026;
const DATA = new URL('../data/', import.meta.url);
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' };
const LEAGUES = [
  { key: 'pga', tour: 'PGA TOUR', currency: 'USD' },
  { key: 'liv', tour: 'LIV Golf', currency: 'USD' },
  { key: 'eur', tour: 'DP World Tour', currency: 'USD' },
];

const readJson = async (n, fb) => { try { return JSON.parse(await fs.readFile(new URL(n, DATA), 'utf8')); } catch { return fb; } };
const getJson = async (u) => { const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
const norm = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
const d10 = (s) => (s ? String(s).slice(0, 10) : null);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { players } = await readJson('players.json', { players: [] });
const alias = new Map();
for (const p of players) for (const a of p.aliases || []) {
  const t = a.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
  for (let i = 0; i < t.length; i++) alias.set(norm([...t.slice(i), ...t.slice(0, i)].join('')), p);
}
const match = (n) => alias.get(norm(n)) || null;

async function espnSeason(lg) {
  // 캘린더(시즌 전체 대회 목록)
  const sb = await getJson(`https://site.api.espn.com/apis/site/v2/sports/golf/${lg.key}/scoreboard?dates=${YEAR}0601`).catch(() => null)
    || await getJson(`https://site.api.espn.com/apis/site/v2/sports/golf/${lg.key}/scoreboard`);
  const cal = (sb.leagues?.[0]?.calendar || []).filter((c) => d10(c.startDate)?.startsWith(String(YEAR)) || d10(c.endDate)?.startsWith(String(YEAR)));
  const out = [];
  for (const c of cal) {
    const ev = {
      id: `${lg.key}-${c.id}`, tour: lg.tour, name: c.label, start: d10(c.startDate), end: d10(c.endDate), state: 'pre', winner: null, results: [], source: 'ESPN',
      resultUrl: `https://www.espn.com/golf/leaderboard/_/tournamentId/${c.id}`,
      noPrize: lg.key !== 'pga', // ESPN은 LIV·DP월드 개인 상금을 제공하지 않음
    };
    try {
      const lb = await getJson(`https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=${lg.key}&event=${c.id}`);
      const e = lb.events?.[0];
      const comp = e?.competitions?.[0];
      ev.state = e?.status?.type?.state || comp?.status?.type?.state || ev.state;
      ev.venue = comp?.venue?.fullName || e?.courses?.[0]?.name || null;
      const cs = comp?.competitors || [];
      const lead = cs.find((x) => x.status?.position?.id === '1') || cs[0];
      if (ev.state === 'post' && lead) ev.winner = lead.athlete?.displayName || null;
      ev.purse = e?.purse || e?.displayPurse || null;
      for (const x of cs) {
        const p = match(x.athlete?.displayName || x.athlete?.fullName);
        if (!p) continue;
        const st = x.status?.type?.shortDetail || x.status?.type?.name || '';
        const cut = /CUT|WD|DQ|MDF/i.test(st) && !/^\d/.test(st);
        const pos = x.status?.position?.displayName;
        ev.results.push({
          playerId: p.id, name: p.name,
          pos: cut ? st.toUpperCase().replace('STATUS_', '') : (pos && pos !== '-' ? pos : '-'),
          toPar: x.score?.displayValue ?? '-',
          strokes: x.score?.value || null,
          earnings: x.earnings || 0,
          currency: lg.currency,
        });
      }
    } catch (err) { console.warn('[warn]', lg.key, c.label, err.message); }
    out.push(ev);
    await sleep(150);
  }
  console.log(`${lg.tour}: ${out.length} events, with ours ${out.filter((e) => e.results.length).length}`);
  return out;
}

const season = { year: YEAR, updated: new Date().toISOString(), tours: {} };
for (const lg of LEAGUES) {
  try { season.tours[lg.tour] = await espnSeason(lg); } catch (e) { console.warn('[warn]', lg.tour, e.message); }
}
// 이전 결과가 있으면 실패한 투어는 유지
const prev = await readJson('season.json', null);
for (const lg of LEAGUES) if (!season.tours[lg.tour]?.length && prev?.tours?.[lg.tour]) season.tours[lg.tour] = prev.tours[lg.tour];

// KPGA · Asian Tour · JGTO (scripts/scrape.mjs 결과)
const scraped = await readJson('season_scraped.json', { tours: {} });
const SRC = { KPGA: 'KPGA 공식', 'Asian Tour': 'Asian Tour 공식', JGTO: 'JGTO 공식' };
for (const [tour, events] of Object.entries(scraped.tours || {})) {
  if (events?.length) season.tours[tour] = events.map((e) => ({ source: SRC[tour] || '공식 사이트', ...e, tour }));
}
// JGTO 공동주관 대회(신한동해오픈 등)는 KPGA 상금으로 보완
for (const ev of season.tours.JGTO || []) {
  for (const r of ev.results) {
    if (r.earnings) continue;
    const k = (season.tours.KPGA || []).find((x) => x.start === ev.start);
    const kr = k?.results.find((x) => x.playerId === r.playerId);
    if (kr?.earnings) { r.earnings = kr.earnings; r.currency = 'KRW'; }
  }
}
// 출전 정보가 있으면 대회 상태 보정
for (const evs of Object.values(season.tours)) for (const e of evs) e.results.sort((a, b) => (parseInt(String(a.pos).replace(/\D/g, '')) || 999) - (parseInt(String(b.pos).replace(/\D/g, '')) || 999));
await fs.writeFile(new URL('season.json', DATA), JSON.stringify(season, null, 1) + '\n', 'utf8');
console.log('saved season.json', Object.entries(season.tours).map(([k, v]) => `${k}:${v.length}`).join(' '));
