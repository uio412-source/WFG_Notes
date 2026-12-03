// WFG_Notes 데이터 수집 스크립트 (Node 20+, 외부 패키지 없음)
//   node scripts/update.mjs daily   → 투어 일정 + 출전 선수 + 성적 + 뉴스 (매일 07:00 KST)
//   node scripts/update.mjs live    → 진행 중 대회 성적 + Top10 알림 (일요일 매시간)
//
// 자동 수집 범위: PGA TOUR, DP World Tour (ESPN 공개 스코어보드)
// KPGA / Asian Tour / JGTO / KGA / 근대5종은 사이트의 '일정 직접 등록'으로 관리합니다.

import fs from 'node:fs/promises';
import { applyLiveAudit, applyScheduleAudit, loadAudit } from './audit-overrides.mjs';

const MODE = process.argv[2] || 'daily';
// 점검용: node scripts/update.mjs test 20260409  → 해당 주 대회를 분석해 출력만 함(파일 저장 없음)
const TEST_DATE = MODE === 'test' ? process.argv[3] : null;
const DATA_DIR = new URL('../data/', import.meta.url);
const LEAGUES = [
  { key: 'pga', tour: 'PGA TOUR' },
  { key: 'eur', tour: 'DP World Tour' },
];
const TOP_N = 10;
const UA = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  Accept: 'application/json, text/xml, */*',
};
const NEWS_EXCLUDE = /부고|별세|모친상|부친상|빙모상|빙부상|시모상|시부상|인사\]|\[인사/;

// ---------- 공통 ----------
const readJson = async (name, fallback) => {
  try { return JSON.parse(await fs.readFile(new URL(name, DATA_DIR), 'utf8')); }
  catch { return fallback; }
};
const writeJson = (name, obj) =>
  fs.writeFile(new URL(name, DATA_DIR), JSON.stringify(obj, null, 2) + '\n', 'utf8');

const getJson = async (url) => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.json();
};
const getText = async (url) => {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
};

const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const kstDate = (d = kstNow()) => d.toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();
const ymd = (d) => d.toISOString().slice(0, 10).replace(/-/g, '');
// ESPN 날짜(UTC, 미국 기준)를 대회 '현지 날짜'로 쓰기 위해 날짜 부분만 사용
const datePart = (s) => (s ? String(s).slice(0, 10) : null);

const norm = (s) =>
  (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');

// ---------- 선수 매칭 ----------
const { players } = await readJson('players.json', { players: [] });
const aliasMap = new Map();
for (const p of players) {
  for (const a of p.aliases || []) {
    const t = a.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
    for (let i = 0; i < t.length; i++) {
      aliasMap.set(norm([...t.slice(i), ...t.slice(0, i)].join('')), p); // 이름 순서 회전 (성-이름 / 이름-성)
    }
  }
}
const matchPlayer = (fullName) => aliasMap.get(norm(fullName)) || null;

// ---------- 스코어 계산 ----------
const parseScore = (s) => {
  if (s == null) return null;
  s = String(s).trim().toUpperCase();
  if (s === 'E') return 0;
  const n = Number(s.replace('+', ''));
  return Number.isFinite(n) ? n : null;
};

function analyzeEvent(ev, league) {
  const comp = ev.competitions?.[0] || {};
  const cs = comp.competitors || [];
  const state = ev.status?.type?.state || comp.status?.type?.state || 'pre'; // pre | in | post
  const detail = ev.status?.type?.detail || ev.status?.type?.description || '';

  // 현재 라운드 = 선수들이 진행한 최대 라운드
  const roundsPlayed = (c) => (c.linescores || []).filter((l) => l.value != null || (l.linescores || []).length).length;
  const round = Math.max(0, ...cs.map(roundsPlayed));

  // 컷 탈락자 판별: 최종 라운드 진행 중/종료인데 라운드 수가 적은 선수
  const isCut = (c) => round >= 3 && roundsPlayed(c) <= 2 && state !== 'pre';

  const scored = cs.map((c) => ({ c, total: parseScore(c.score), cut: isCut(c) }));
  const active = scored.filter((x) => x.total != null && !x.cut);

  const ours = [];
  for (const x of scored) {
    const p = matchPlayer(x.c.athlete?.fullName || x.c.athlete?.displayName);
    if (!p) continue;
    let pos = null, tie = false;
    if (state !== 'pre' && x.total != null && !x.cut) {
      pos = 1 + active.filter((y) => y.total < x.total).length;
      tie = active.filter((y) => y.total === x.total).length > 1;
    }
    const ls = x.c.linescores || [];
    const cur = ls[ls.length - 1] || {};
    const holes = (cur.linescores || []).length;
    ours.push({
      playerId: p.id,
      name: p.name,
      espnName: x.c.athlete?.fullName,
      position: pos,
      positionText: x.cut ? 'CUT' : pos == null ? '-' : `${tie ? 'T' : ''}${pos}`,
      total: x.c.score ?? '-',
      today: state === 'pre' ? '-' : cur.displayValue ?? '-',
      thru: state === 'pre' ? '-' : state === 'post' || holes >= 18 ? 'F' : holes ? String(holes) : '-',
      rounds: ls.map((l) => l.value ?? null).filter((v) => v != null),
      top10: pos != null && pos <= TOP_N,
    });
  }

  // 참고용 상위 5명
  const leaders = [...active].sort((a, b) => a.total - b.total).slice(0, 5)
    .map((x) => ({ name: x.c.athlete?.displayName, total: x.c.score }));

  return {
    id: `${league.key}-${ev.id}`,
    league: league.key,
    tour: league.tour,
    name: ev.name,
    start: datePart(ev.date),
    end: datePart(ev.endDate) || datePart(ev.date),
    state,
    detail,
    round,
    fieldSize: cs.length,
    leaders,
    players: ours,
    updated: nowIso(),
  };
}

// ---------- ESPN 수집 ----------
async function fetchLeague(league, { withCalendar }) {
  const out = { events: [], calendar: [] };
  const base = `https://site.api.espn.com/apis/site/v2/sports/golf/${league.key}/scoreboard`;
  if (TEST_DATE) return { events: (await getJson(`${base}?dates=${TEST_DATE}`)).events.map((ev) => analyzeEvent(ev, league)), calendar: [] };
  const urls = [base];
  if (withCalendar) {
    // 다음 주 대회 출전명단(필드)이 미리 공개된 경우를 위해 +7일도 조회
    const next = new Date(Date.now() + 7 * 864e5);
    urls.push(`${urls[0]}?dates=${ymd(next)}`);
  }
  const seen = new Set();
  for (const url of urls) {
    try {
      const j = await getJson(url);
      if (withCalendar && !out.calendar.length) {
        out.calendar = (j.leagues?.[0]?.calendar || []).map((c) => ({
          id: `${league.key}-${c.id}`, tour: league.tour, name: c.label,
          start: datePart(c.startDate), end: datePart(c.endDate),
        }));
      }
      for (const ev of j.events || []) {
        if (seen.has(ev.id)) continue;
        seen.add(ev.id);
        out.events.push(analyzeEvent(ev, league));
      }
    } catch (e) {
      console.warn(`[warn] ${league.key}: ${e.message}`);
    }
  }
  return out;
}

// ---------- 알림 ----------
async function sendAlerts(newAlerts) {
  if (!newAlerts.length) return;
  const lines = newAlerts.map((a) => `• ${a.message}`).join('\n');
  const title = `[WFG] 후원선수 Top10 알림 (${newAlerts.length}건)`;
  console.log(title + '\n' + lines);

  const { GITHUB_TOKEN, GITHUB_REPOSITORY, NTFY_TOPIC, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, SITE_URL } = process.env;
  const link = SITE_URL ? `\n\n${SITE_URL}` : '';

  // 1) GitHub Issue (저장소 Watch 중인 사람에게 메일/앱 알림)
  if (GITHUB_TOKEN && GITHUB_REPOSITORY) {
    try {
      const r = await fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/issues`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', ...UA },
        body: JSON.stringify({ title, body: lines + link, labels: ['top10-alert'] }),
      });
      console.log('github issue:', r.status);
    } catch (e) { console.warn('[warn] issue', e.message); }
  }
  // 2) ntfy.sh 푸시 (휴대폰 ntfy 앱에서 토픽 구독)
  if (NTFY_TOPIC) {
    try {
      await fetch(`https://ntfy.sh/${encodeURIComponent(NTFY_TOPIC)}`, {
        method: 'POST',
        headers: { Title: 'WFG Top10 alert', Priority: 'high', Tags: 'golf' },
        body: lines + link,
      });
    } catch (e) { console.warn('[warn] ntfy', e.message); }
  }
  // 3) 텔레그램
  if (TELEGRAM_BOT_TOKEN && TELEGRAM_CHAT_ID) {
    try {
      await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text: `${title}\n${lines}${link}` }),
      });
    } catch (e) { console.warn('[warn] telegram', e.message); }
  }
}

function detectAlerts(events, alertsDb) {
  const fresh = [];
  for (const ev of events) {
    if (ev.state === 'pre') continue;
    for (const p of ev.players) {
      const key = `${ev.id}:${p.playerId}`;
      const prev = alertsDb.state[key] || {};
      const final = ev.state === 'post';
      let reason = null;
      if (p.top10 && !prev.top10) reason = 'Top10 진입';
      else if (p.top10 && prev.round !== ev.round && !final) reason = `${ev.round}R Top10 유지`;
      else if (p.top10 && final && !prev.final) reason = '최종 Top10 마무리';
      alertsDb.state[key] = { top10: p.top10, round: ev.round, final, pos: p.positionText };
      if (reason) {
        fresh.push({
          id: `${key}:${ev.round}:${final ? 'F' : 'L'}:${Date.now()}`,
          time: nowIso(),
          eventId: ev.id,
          playerId: p.playerId,
          message: `${p.name} ${p.positionText}위 (${p.total}, 오늘 ${p.today}, ${p.thru}홀) — ${ev.tour} ${ev.name} · ${reason}`,
        });
      }
    }
  }
  alertsDb.alerts = [...fresh, ...alertsDb.alerts].slice(0, 200);
  return fresh;
}

// ---------- 뉴스 (Google News RSS) ----------
const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').trim();

async function fetchNews() {
  const queries = [
    { tag: 'all', label: '우리금융', q: '우리금융 골프단 OR 우리금융그룹 후원' },
    { tag: 'all', label: '우리금융', q: '우리금융 근대5종' },
    ...players.map((p) => ({
      tag: p.id, label: p.name,
      q: `"${p.name}" ${p.sport === 'pentathlon' ? '근대5종' : '골프'}`,
    })),
  ];
  const items = [];
  const seen = new Set();
  const cutoff = Date.now() - 10 * 864e5;
  for (const { tag, label, q } of queries) {
    try {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&hl=ko&gl=KR&ceid=KR:ko`;
      const xml = await getText(url);
      const blocks = xml.split('<item>').slice(1, 16);
      for (const b of blocks) {
        const pick = (t) => { const m = b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? decode(m[1]) : ''; };
        const title = pick('title');
        const link = pick('link');
        const pub = new Date(pick('pubDate'));
        const source = pick('source');
        if (!title || !link || isNaN(pub) || pub.getTime() < cutoff) continue;
        if (NEWS_EXCLUDE.test(title)) continue;
        if (tag !== 'all' && !title.includes(label)) continue; // 제목에 선수 이름이 있는 기사만
        const k = title.replace(/\s+-\s+[^-]+$/, '');
        if (seen.has(k)) { const it = items.find((i) => i.key === k); if (it && !it.tags.includes(tag)) it.tags.push(tag); continue; }
        seen.add(k);
        items.push({ key: k, title: k, link, source, time: pub.toISOString(), tags: [tag], label });
      }
    } catch (e) { console.warn(`[warn] news ${label}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 400));
  }
  items.sort((a, b) => b.time.localeCompare(a.time));
  return items.slice(0, 300).map(({ key, ...rest }) => rest);
}

// ---------- 메인 ----------
const results = await readJson('results.json', { events: [] });
const alertsDb = await readJson('alerts.json', { state: {}, alerts: [] });
alertsDb.state ||= {}; alertsDb.alerts ||= [];

const fetched = [];
const calendar = [];
for (const lg of LEAGUES) {
  const r = await fetchLeague(lg, { withCalendar: MODE === 'daily' });
  fetched.push(...r.events);
  calendar.push(...r.calendar);
}

if (TEST_DATE) {
  for (const e of fetched) console.log(e.tour, e.name, e.state, `R${e.round}`, JSON.stringify(e.players.map((p) => [p.name, p.positionText, p.total, p.today, p.thru])));
  process.exit(0);
}

// 결과: 우리 선수가 출전한 대회만 보관 (이전 기록 유지, 같은 대회는 갱신)
const auditSpecs = await loadAudit();
const withOurs = fetched.filter((e) => e.players.length);
// KPGA·JGTO 실시간 리더보드 (scripts/live.mjs 결과, 6시간 이내 데이터만)
const extra = await readJson('live_extra.json', { events: [] });
for (const e of extra.events || []) if (Date.now() - new Date(e.updated) < 6 * 3600e3) withOurs.push(e);
const byId = new Map(results.events.map((e) => [e.id, e]));
for (const e of withOurs) byId.set(e.id, e);
results.events = [...byId.values()].sort((a, b) => (b.start || '').localeCompare(a.start || '')).slice(0, 80);
applyLiveAudit(results, auditSpecs);
results.updated = nowIso();
await writeJson('results.json', results);

// Top10 알림
const fresh = detectAlerts(applyLiveAudit({ events: withOurs }, auditSpecs).events, alertsDb);
alertsDb.updated = nowIso();
await writeJson('alerts.json', alertsDb);
await sendAlerts(fresh);

if (MODE === 'daily') {
  // 전체 일정: 투어 캘린더 + 우리 선수 출전 확정 대회
  const schedule = await readJson('schedule.json', { tourEvents: [], entries: [] });
  if (calendar.length) schedule.tourEvents = calendar;
  const entries = new Map((schedule.entries || []).map((x) => [x.id, x]));
  for (const e of fetched) {
    for (const p of e.players) {
      entries.set(`${e.id}:${p.playerId}`, {
        id: `${e.id}:${p.playerId}`, playerId: p.playerId, name: p.name,
        tour: e.tour, event: e.name, start: e.start, end: e.end, eventId: e.id, source: 'auto',
      });
    }
  }
  schedule.entries = [...entries.values()].sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  applyScheduleAudit(schedule, await readJson('season.json', { tours: {} }), auditSpecs);
  schedule.updated = nowIso();
  await writeJson('schedule.json', schedule);

  const items = await fetchNews();
  await writeJson('news.json', { updated: nowIso(), items });
  console.log(`news: ${items.length}`);
}

console.log(`[${MODE}] ${kstDate()} events=${fetched.length} withOurs=${withOurs.length} alerts=${fresh.length}`);
