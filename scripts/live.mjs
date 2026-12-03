// KPGA · JGTO 진행 중 대회 실시간 리더보드 → data/live_extra.json
// update.mjs 가 이 파일을 읽어 성적 화면 + Top10 알림에 합칩니다. (일요일 매시간 / 매일 07:00)
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const DATA = new URL('../data/', import.meta.url);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const readJson = async (n, fb) => { try { return JSON.parse(await fs.readFile(new URL(n, DATA), 'utf8')); } catch { return fb; } };
const nrm = (s) => (s || '').toLowerCase().normalize('NFKC').replace(/[*]|\/a$/gi, '').replace(/[^a-z0-9가-힣ぁ-んァ-ヶ一-龯]/g, '');
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

const { players } = await readJson('players.json', { players: [] });
const map = new Map();
for (const p of players) for (const a of [p.name, ...(p.aliases || []), ...(p.jp || [])]) map.set(nrm(a), p);
const who = (s) => {
  if (process.env.LIVE_TEST) return { id: 'test', name: String(s) }; // 파서 점검용: 모든 선수를 매칭
  const t = String(s || '').replace(/\s*\d{4}$/, ''); // "정재현 2575" 같은 동명이인 번호 제거
  const k = t.match(/[（(]([^）)]+)[）)]/);
  const latin = t.match(/[A-Za-z][A-Za-z .'-]+$/); // "黄 重坤 Junggon HWANG" 형식
  return map.get(nrm(t)) || (k && map.get(nrm(k[1]))) || map.get(nrm(t.replace(/[（(].*$/, ''))) ||
    map.get(nrm(t.replace(/\s+[A-Za-z][A-Za-z .'-]+$/, ''))) || (latin && map.get(nrm(latin[0]))) || null;
};
const posNum = (p) => parseInt(String(p).replace(/\D/g, ''), 10) || null;

const season = await readJson('season.json', { tours: {} });
const current = (tour) => (season.tours[tour] || []).find((e) => e.start <= today && today <= e.end);

const browser = await chromium.launch();
const page = await (await browser.newContext({ userAgent: UA, locale: 'ko-KR', viewport: { width: 1280, height: 900 } })).newPage();
const events = [];

async function board(url, tour, ev, cols) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(3500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('tr')].map((tr) => [...tr.cells].map((c) => c.innerText.trim().replace(/\s+/g, ' '))));
  const head = rows.find((r) => r.some((c) => cols.head.test(c))) || [];
  let pos = '', round = 0;
  const ours = [];
  for (const r of rows) {
    if (r === head || r.length < 4) continue;
    const parsed = cols.parse(r, head);
    if (!parsed) continue;
    if (parsed.pos) pos = parsed.pos;
    round = Math.max(round, parsed.round || 0);
    const p = who(parsed.name);
    if (!p) continue;
    const n = posNum(pos);
    ours.push({ playerId: p.id, name: p.name, espnName: parsed.name, position: n, positionText: pos || '-', total: parsed.total, today: parsed.today ?? '-', thru: parsed.thru ?? '-', rounds: [], top10: !!n && n <= 10 });
  }
  if (!ours.length) return;
  const allDone = ev.end === today && rows.filter((r) => r.length >= 4).every((r) => !/^\d{1,2}$/.test(r[head.indexOf('Thru')] || 'F'));
  events.push({ id: ev.id, league: tour.toLowerCase(), tour, name: ev.name, start: ev.start, end: ev.end, state: allDone ? 'post' : 'in', detail: '', round, fieldSize: rows.length, leaders: [], players: ours, updated: new Date().toISOString(), resultUrl: ev.resultUrl });
}

try {
  const k = current('KPGA');
  if (k) {
    await board('https://www.kpga.co.kr/tours/leaderboard/?tourId=11', 'KPGA', k, {
      head: /^선수명$/,
      parse: (r, h) => {
        const g = (name) => r[h.indexOf(name)];
        const rk = h.findLast ? h.findLast((x) => /^\dR$/.test(x)) : null;
        return { pos: g('순위'), name: g('선수명'), total: g('합계'), thru: g('Thru'), today: rk ? g(rk) : '-', round: rk ? +rk[0] : 0 };
      },
    });
  }
} catch (e) { console.warn('[KPGA live]', e.message); }

try {
  const j = current('JGTO');
  if (j && /\/tournament\/\d+/.test(j.resultUrl || '')) {
    await board(j.resultUrl, 'JGTO', j, {
      head: /^Score$/,
      parse: (r) => {
        const m = r[0].match(/^(T?\d+|WD|DQ|CUT)?\s*(.+)$/);
        if (!m || !/^([+-]\d+|E|0)$/.test(r[1])) return null;
        return { pos: m[1] || '', name: m[2], total: r[1], today: r[2], thru: r[3] === 'FIN' ? 'F' : r[3], round: [r[4], r[5], r[6], r[7]].filter((x) => /^\d+$/.test(x)).length };
      },
    });
  }
} catch (e) { console.warn('[JGTO live]', e.message); }

await browser.close();
await fs.writeFile(new URL('live_extra.json', DATA), JSON.stringify({ updated: new Date().toISOString(), events }, null, 1) + '\n', 'utf8');
console.log(`live_extra: ${events.length} events (${events.map((e) => `${e.tour} ${e.name} ${e.players.length}명`).join(', ') || '진행 중 대회 없음'})`);
