// KPGA · Asian Tour · JGTO 공식 사이트 자동 수집 (헤드리스 브라우저, 매일 07:00)
//   node scripts/scrape.mjs [year]
// 결과: data/season_scraped.json  → season.mjs 가 ESPN 데이터와 병합
import fs from 'node:fs/promises';
import { chromium } from 'playwright';
import { DAVID_TOUR, fetchDavidSeason } from './kpga-david.mjs';

const YEAR = Number(process.argv[2]) || new Date(Date.now() + 9 * 3600e3).getUTCFullYear();
const DATA = new URL('../data/', import.meta.url);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const readJson = async (n, fb) => { try { return JSON.parse(await fs.readFile(new URL(n, DATA), 'utf8')); } catch { return fb; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad = (n) => String(n).padStart(2, '0');
const nrm = (s) => (s || '').toLowerCase().normalize('NFKC').replace(/\/a$/i, '').replace(/[^a-z0-9가-힣ぁ-んァ-ヶ一-龯]/g, '');
const evKey = (s) => nrm(s).replace(/^\d{4}|^제?\d+회/, '');

const { players } = await readJson('players.json', { players: [] });
const nameMap = new Map();
for (const p of players) {
  nameMap.set(nrm(p.name), p);
  for (const a of [...(p.aliases || []), ...(p.jp || [])]) {
    const t = a.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean);
    nameMap.set(nrm(a), p);
    if (t.length > 1) for (let i = 1; i < t.length; i++) nameMap.set(nrm([...t.slice(i), ...t.slice(0, i)].join('')), p);
  }
}
const who = (raw) => {
  const s = String(raw || '').replace(/\s*\/\s*A$/i, '');
  const direct = nameMap.get(nrm(s));
  if (direct) return direct;
  const kana = s.match(/[（(]([^）)]+)[）)]/); // JGTO: 黄 重坤（ハン ジュンゴン）
  if (kana && nameMap.get(nrm(kana[1]))) return nameMap.get(nrm(kana[1]));
  const base = s.replace(/[（(].*$/, '');
  return nameMap.get(nrm(base)) || null;
};
const toPar = (v) => {
  if (v == null || v === '') return '-';
  const s = String(v).trim();
  if (/^E$|^Par$|^0$/i.test(s)) return 'E';
  const n = Number(s.replace('+', ''));
  if (!Number.isFinite(n)) return s;
  return n > 0 ? `+${n}` : String(n);
};
const money = (s) => { const n = Number(String(s || '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) ? n : 0; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ userAgent: UA, locale: 'ko-KR', viewport: { width: 1280, height: 900 } });
const page = await ctx.newPage();
const go = async (url, wait = 2500) => {
  try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 }); } catch (e) { console.warn('[goto]', url, e.message); return false; }
  await sleep(wait);
  return true;
};
const out = { year: YEAR, updated: new Date().toISOString(), tours: {} };
const prev = await readJson('season_scraped.json', { tours: {} });

// ---------------- KPGA ----------------
async function kpga() {
  const events = [];
  await go('https://www.kpga.co.kr/tours/schedule/schedule/?tourId=11', 4000);
  const text = await page.evaluate(() => document.querySelector('main')?.innerText || '');
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  let month = 0;
  for (let i = Math.max(0, lines.indexOf('예정대회')); i < lines.length; i++) {
    const mm = lines[i].match(/^(\d{1,2})월$/);
    if (mm) { month = +mm[1]; continue; }
    const d = lines[i].match(/^(\d{1,2})\s*~\s*(\d{1,2})$/);
    if (!d || !month) continue;
    const s = +d[1], e = +d[2];
    const em = e < s ? month + 1 : month;
    let purse = null, winner = null;
    for (let j = i + 3; j < Math.min(lines.length, i + 16); j++) {
      if (/^\d{1,2}\s*~\s*\d{1,2}$/.test(lines[j]) || /^\d{1,2}월$/.test(lines[j])) break;
      if (!purse && /(원|달러|\$)/.test(lines[j]) && /\d/.test(lines[j])) purse = lines[j];
      if (/우승자$/.test(lines[j]) && lines[j + 1] && lines[j + 1] !== '결과보기') winner = lines[j + 1];
    }
    const ev = {
      tour: 'KPGA', name: lines[i + 1], venue: lines[i + 2], purse,
      start: `${YEAR}-${pad(month)}-${pad(s)}`, end: `${YEAR}-${pad(em)}-${pad(e)}`,
      winner, results: [],
    };
    ev.state = ev.winner ? 'post' : 'pre';
    events.push(ev);
  }
  console.log('KPGA schedule', events.length);
  const findEv = (name) => events.find((e) => evKey(e.name) === evKey(name)) || events.find((e) => evKey(e.name).includes(evKey(name)) || evKey(name).includes(evKey(e.name)));

  // 선수 상세 페이지: 컷 탈락 포함 전 대회 성적 + 상금
  for (const p of players.filter((x) => x.kpgaId)) {
    if (!(await go(`https://www.kpga.co.kr/tours/player/playerDetail/?memberId=${p.kpgaId}&tourId=11`, 3500))) continue;
    const t = await page.evaluate(() => document.querySelector('main')?.innerText || '');
    const seg = t.slice(t.indexOf('대회명\t순위'), t.indexOf('PLAYER SHOT'));
    const ls = seg.split('\n');
    for (let i = 1; i < ls.length; i++) {
      // 넓은 화면: "MM.DD ~ MM.DD\t대회명\t순위\t..."  /  좁은 화면: "대회명\nMM.DD ~ MM.DD\t순위\t..."
      let evName, c;
      const wide = ls[i].match(/^\d{2}\.\d{2}\s*~\s*\d{2}\.\d{2}\t(.*)$/);
      const narrow = ls[i + 1]?.match(/^\d{2}\.\d{2}\s*~\s*\d{2}\.\d{2}\t(.*)$/);
      if (wide) { const parts = wide[1].split('\t'); evName = parts[0]; c = parts.slice(1); }
      else if (narrow && !/^\d{2}\.\d{2}/.test(ls[i])) { evName = ls[i]; c = narrow[1].split('\t'); i++; }
      else continue;
      const ev = findEv(evName.trim());
      if (!ev) continue;
      const tot = (c[1] || '').match(/^(\d+)\((-?\d+)\)$/);
      const rounds = c.slice(2, 6).filter((x) => /^\d+$/.test(x));
      const prize = money(c[7]);
      let pos = c[0] || '-';
      if (tot && rounds.length <= 2 && !prize && ev.state === 'post' && !/RTD|WD|DQ/.test(pos)) pos = 'CUT';
      ev.results = ev.results.filter((r) => r.playerId !== p.id);
      ev.results.push({ playerId: p.id, name: p.name, pos, toPar: tot ? toPar(tot[2]) : (c[1] ? c[1] : '스테이블포드'), strokes: tot ? +tot[1] : null, earnings: prize, currency: 'KRW' });
    }
  }

  // 대회 결과 페이지: 결과 링크(gameId) 확보 + 비회원 후원선수(임성재·이태훈·손제이 등) 성적
  let miss = 0;
  for (let n = 1; n <= 45 && miss < 6; n++) {
    const gameId = `${YEAR}11${String(n).padStart(6, '0')}M`;
    const url = `https://www.kpga.co.kr/tours/game/game/?&tourId=11&year=${YEAR}&gameId=${gameId}&type=result`;
    if (!(await go(url, 2500))) { miss++; continue; }
    const r = await page.evaluate(() => ({
      title: [...document.querySelectorAll('main img')].map((i) => i.alt || '').find((a) => / 이미지$/.test(a)) || '',
      rows: [...document.querySelectorAll('tr')].map((tr) => [...tr.cells].map((c) => c.innerText.trim())),
    }));
    const name = r.title.replace(/ 이미지$/, '');
    const ev = name && findEv(name);
    if (!ev) { miss++; continue; }
    miss = 0;
    ev.id = `kpga-${gameId}`;
    ev.resultUrl = url;
    // 화면 폭에 따라 열 구성이 달라서 헤더로 열 위치를 찾음
    const head = r.rows.find((x) => x.includes('선수명')) || ['순위', '선수명', '합계', 'Total', '상금'];
    const ix = { pos: head.indexOf('순위'), name: head.indexOf('선수명'), par: head.indexOf('합계'), tot: head.indexOf('Total'), prize: head.indexOf('상금') };
    let pos = '';
    for (const row of r.rows) {
      if (row.length < 4 || row === head) continue;
      if (row[ix.pos]) pos = row[ix.pos];
      const nm = row[ix.name];
      const p = who(nm);
      if (!p || ev.results.some((x) => x.playerId === p.id)) continue;
      // 합계/Total 열 이름이 화면마다 뒤바뀌므로 값 형태로 판별 (타수 = 3자리)
      const a = row[ix.par], b = row[ix.tot];
      const [par, tot] = /^\d{3}$/.test(a) ? [b, a] : [a, b];
      ev.results.push({ playerId: p.id, name: p.name + (/\/A$/.test(nm) ? '(아마)' : ''), pos, toPar: toPar(par), strokes: +tot || null, earnings: money(row[ix.prize]), currency: 'KRW' });
    }
  }
  events.forEach((e, i) => { e.id ||= `kpga-${YEAR}-${i + 1}`; e.resultUrl ||= 'https://www.kpga.co.kr/tours/schedule/schedule/?tourId=11'; });
  return events;
}

// ---------------- Asian Tour ----------------
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function atDates(s) { // "Feb 26th - Mar 1st"
  const m = s.match(/([A-Za-z]{3})\w*\s+(\d+)\w*\s*-\s*(?:([A-Za-z]{3})\w*\s+)?(\d+)/);
  if (!m) return [null, null];
  const m1 = MON[m[1].toLowerCase()], m2 = m[3] ? MON[m[3].toLowerCase()] : m1;
  return [`${YEAR}-${pad(m1)}-${pad(m[2])}`, `${YEAR}-${pad(m2)}-${pad(m[4])}`];
}
async function asian() {
  await go('https://www.asiantour.com/schedule', 4000);
  try { await page.click('text=Reject All', { timeout: 3000 }); } catch {}
  try { await page.selectOption('select', String(YEAR), { timeout: 20000 }); } catch (e) { console.warn('[asian] year select 실패:', e.message.split('\n')[0], '| title:', await page.title().catch(() => '?')); }
  await sleep(3500);
  const rows = await page.evaluate((yr) => {
    const seen = new Set(); const res = [];
    for (const r of document.querySelectorAll('.datarow')) {
      if (!r.offsetParent) continue;
      const a = r.querySelector(`a[href*="/tournament/"][href$="/${yr}"]`);
      if (!a || seen.has(a.getAttribute('href'))) continue;
      seen.add(a.getAttribute('href'));
      const cols = [...r.querySelectorAll(':scope > .col')].map((c) => c.innerText.trim().replace(/\s+/g, ' '));
      res.push({ href: a.getAttribute('href'), cols });
    }
    return res;
  }, YEAR);
  console.log('Asian schedule', rows.length);
  const todayK = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  if (!rows.length) {
    // 일정 페이지가 안 열리면(해외 서버 IP 등) 이전에 수집한 대회 목록으로 각 대회 결과 페이지를 직접 갱신
    for (const e of prev.tours?.['Asian Tour'] || []) {
      if (!e.resultUrl) continue;
      rows.push({ href: e.resultUrl.replace('https://www.asiantour.com', ''), cols: [null, e.name, e.venue, e.purse, e.winner || ''], prevEv: e });
    }
    console.log('Asian fallback (이전 목록 사용)', rows.length);
  }
  const events = [];
  for (const { href, cols, prevEv } of rows) {
    if (/US Open|The \d+\w* Open$|Masters Tournament|PGA Championship/i.test(cols[1] || '')) continue; // 메이저는 PGA TOUR 쪽에서 표시
    const [start, end] = prevEv ? [prevEv.start, prevEv.end] : atDates(cols[0] || '');
    const ev = { id: `at-${href.split('/')[2]}`, tour: 'Asian Tour', name: cols[1], venue: cols[2], purse: cols[3] || null, winner: (cols[4] || '').trim() || null, start, end, results: [], resultUrl: `https://www.asiantour.com${href}` };
    ev.state = ev.winner || (prevEv && end && end < todayK) ? 'post' : 'pre';
    if (ev.state === 'post') {
      await go(ev.resultUrl, 3500);
      const res = await page.evaluate(async () => {
        for (let i = 0; i < 25; i++) {
          const b = [...document.querySelectorAll('a,button,span,div')].find((e) => e.children.length === 0 && /^SHOW MORE$/i.test(e.innerText.trim()));
          if (!b) break; b.click(); await new Promise((r) => setTimeout(r, 500));
        }
        const t = document.body.innerText; const s = t.indexOf('Final Result');
        return s < 0 ? [] : t.slice(s, t.indexOf('Scorecard', s)).split('\n');
      });
      let pos = '';
      for (const l of res) {
        if (/^(T?\d+|CUT|MC|WD|DQ|RTD)$/i.test(l.trim())) { pos = l.trim(); continue; }
        if (!l.includes('\t')) continue;
        const c = l.split('\t').map((x) => x.trim());
        const p = who(c[0]);
        if (!p) continue;
        // 열 위치가 화면마다 달라서 값 형태로 판별: 상금(12,345.00) / 파(-4, Par, +2, WDN) / 라운드(2자리) / 합계(3자리)
        const win = c.find((x) => /^[\d,]+\.\d{2}$/.test(x) && x.includes(',')) || c.slice(1, 3).find((x) => /^[\d,]+\.\d{2}$/.test(x) && Number(x.replace(/,/g, '')) >= 500);
        const parIdx = c.findIndex((x, k) => k > 0 && /^([+-]\d+|Par|E|WDN?|DQ)$/i.test(x));
        const par = parIdx > 0 ? c[parIdx] : '-';
        const rounds = c.slice(parIdx + 1).filter((x) => /^\d{2}$/.test(x)).slice(0, 4);
        const total = c.slice(parIdx + 1).find((x) => /^\d{3}$/.test(x));
        const wd = /WD|DQ/i.test(par);
        const cut = !wd && rounds.length <= 2 && !money(win);
        ev.results.push({ playerId: p.id, name: p.name, pos: wd ? par.toUpperCase().replace('WDN', 'WD') : cut ? 'CUT' : pos, toPar: wd ? '-' : toPar(par), strokes: total ? +total : null, earnings: money(win), currency: 'USD' });
      }
    }
    if (prevEv && !ev.results.length && prevEv.results?.length) ev.results = prevEv.results; // 결과 페이지도 실패 시 이전 값 유지
    events.push(ev);
  }
  return events;
}

// ---------------- JGTO ----------------
async function jgto() {
  await go(`https://www.jgto.org/tournament?&tourna_kbn_id=1&year=${YEAR}`, 2500);
  const list = await page.evaluate(() => {
    const ids = new Map();
    for (const a of document.querySelectorAll('a[href^="/tournament/"]')) {
      const m = a.getAttribute('href').match(/^\/tournament\/(\d+)$/);
      const t = a.innerText.trim();
      if (m && t && !ids.has(t)) ids.set(t, m[1]);
    }
    return { text: document.querySelector('main').innerText, ids: [...ids] };
  });
  const ids = new Map(list.ids);
  const ls = list.text.split('\n').map((s) => s.trim()).filter(Boolean);
  const events = [];
  const seen = new Set();
  for (let i = 0; i < ls.length; i++) {
    if (ls[i] !== 'ツアー' || ls[i + 2] !== '週') continue; // 해외 메이저 제외
    const a = ls[i + 3].match(/^(\d{2})\.(\d{2})$/), b = ls[i + 5]?.match(/^(\d{2})\.(\d{2})$/);
    if (!a || !b) continue;
    const name = ls[i + 6];
    if (seen.has(name)) continue; seen.add(name);
    const wIdx = ls.indexOf('優勝者', i + 7) === i + 8 ? i + 9 : -1;
    const purseIdx = ls.indexOf('賞金総額', i + 7);
    const id = ids.get(name) || [...ids].find(([k]) => k.includes(name.slice(0, 8)))?.[1];
    events.push({
      id: id ? `jgto-${id}` : `jgto-${YEAR}-${events.length}`, tour: 'JGTO', name, venue: ls[i + 7],
      start: `${YEAR}-${a[1]}-${a[2]}`, end: `${YEAR}-${b[1]}-${b[2]}`,
      winner: wIdx > 0 ? ls[wIdx] : null, purse: purseIdx > 0 && purseIdx < i + 14 ? ls[purseIdx + 1] : null,
      state: wIdx > 0 ? 'post' : 'pre', results: [],
      resultUrl: id ? `https://www.jgto.org/tournament/${id}/leaderboard` : 'https://www.jgto.org/tournament?&tourna_kbn_id=1',
      jid: id,
    });
  }
  console.log('JGTO schedule', events.length);
  for (const ev of events.filter((e) => e.state === 'post' && e.jid)) {
    await go(ev.resultUrl, 1500);
    const rows = await page.evaluate(() => [...document.querySelectorAll('tr')].map((tr) => [...tr.cells].map((c) => c.innerText.trim().replace(/\s+/g, ' '))));
    for (const r of rows) {
      if (r.length < 9) continue;
      const m = r[0].match(/^(T?\d+|WD|DQ|CUT)\s+(.+)$/);
      if (!m) continue;
      const p = who(m[2]);
      if (!p) continue;
      ev.results.push({ playerId: p.id, name: p.name, pos: m[1], toPar: toPar(r[1]), strokes: +r[8] || null, earnings: 0, points: r[9] || null, currency: 'JPY' });
    }
    delete ev.jid;
  }
  events.forEach((e) => delete e.jid);
  return events;
}

// ---------------- 근대5종 (UIPM 선수 페이지의 PERFORMANCES) ----------------
const MON_UP = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
async function uipm() {
  const byComp = new Map();
  for (const p of players.filter((x) => x.uipm)) {
    const url = `https://www.uipmworld.org/athlete/${p.uipm}`;
    if (!(await go(url, 2000))) continue;
    const t = await page.evaluate(() => document.querySelector('article')?.innerText || document.body.innerText);
    const seg = t.slice(t.search(/PERFORMANCES/i));
    const ls = seg.split('\n').map((s) => s.trim()).filter(Boolean);
    for (let i = 0; i < ls.length; i++) {
      if (!/^DATE$/i.test(ls[i])) continue;
      const g = (k) => { const j = ls.indexOf(k, i); return j > 0 && j < i + 14 ? ls[j + 1] : ''; };
      const dm = ls[i + 1].match(/^(\d{1,2}) ([A-Z]{3}) (\d{4})$/i);
      if (!dm || +dm[3] !== YEAR) continue;
      const date = `${dm[3]}-${pad(MON_UP[dm[2].toUpperCase()])}-${pad(dm[1])}`;
      const comp = g('COMPETITION'), phase = g('PHASE'), pos = g('POSITION'), pts = g('POINTS'), cat = g('CATEGORY');
      if (!comp) continue;
      const key = `${comp}|${cat}`;
      if (!byComp.has(key)) byComp.set(key, { id: `uipm-${key.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase().slice(0, 60)}`, tour: '근대5종', name: comp.replace(/\b([A-Z])([A-Z]+)\b/g, (m, a, b) => (m === 'UIPM' ? m : a + b.toLowerCase())), category: cat, start: date, end: date, state: 'post', results: [], resultUrl: url });
      const ev = byComp.get(key);
      if (date < ev.start) ev.start = date;
      if (date > ev.end) ev.end = date;
      // 같은 대회에서 결승 성적 우선, 그 외(준결승·릴레이)는 비고로
      const label = /^FINAL$/i.test(phase) ? '' : ` (${phase.toLowerCase()})`;
      const prevR = ev.results.find((r) => r.playerId === p.id && !r.phase);
      if (prevR && label) continue;
      if (!label) ev.results = ev.results.filter((r) => r.playerId !== p.id);
      ev.results.push({ playerId: p.id, name: p.name, pos: pos + label, toPar: pts && pts !== 'N/A' ? `${pts}pt` : '-', strokes: null, earnings: 0, currency: '', phase: label ? phase : '' });
      ev.resultUrl = url;
    }
  }
  return [...byComp.values()].sort((a, b) => a.start.localeCompare(b.start));
}

for (const [tour, fn] of [['KPGA', kpga], [DAVID_TOUR, () => fetchDavidSeason(YEAR, players, prev.year === YEAR ? prev.tours?.[DAVID_TOUR] : [])], ['Asian Tour', asian], ['JGTO', jgto], ['근대5종', uipm]]) {
  try {
    const ev = await fn();
    out.tours[tour] = ev.length ? ev : prev.tours?.[tour] || [];
    console.log(`${tour}: ${ev.length} events, with ours ${ev.filter((e) => e.results.length).length}`);
  } catch (e) {
    console.warn(`[fail] ${tour}: ${e.message}`);
    out.tours[tour] = prev.tours?.[tour] || [];
  }
}
await browser.close();
await fs.writeFile(new URL('season_scraped.json', DATA), JSON.stringify(out, null, 1) + '\n', 'utf8');
console.log('saved season_scraped.json');
