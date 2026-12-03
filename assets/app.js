/* WFG_Notes — 정적 사이트 (GitHub Pages)
 * 공유 데이터(To-Do, 일정, 게시판, 직접 등록 일정)는 data/notes.json 에 저장되며,
 * GitHub 토큰을 등록한 브라우저에서는 저장소에 바로 커밋되어 팀원 모두에게 공유됩니다.
 * 토큰이 없으면 이 브라우저(localStorage)에만 저장됩니다.
 */
(() => {
  'use strict';
  const CFG = Object.assign({ repo: '', branch: 'main', password: '1234', staff: [], refreshMinutes: 10 }, window.WFG_CONFIG || {});
  const STAFF = CFG.staff;
  const OWNER_COLOR = ['var(--c1)', 'var(--c2)', 'var(--c3)', '#8a6d3b', '#6b7785'];
  // 투어 표시 순서 · 색상 · 약칭
  const TOUR_META = {
    KPGA: { c: '#1a8a4c', s: 'KPGA' },
    'PGA TOUR': { c: '#0b2a63', s: 'PGA' },
    'LIV Golf': { c: '#222', s: 'LIV' },
    'DP World Tour': { c: '#0f7c8c', s: 'DP' },
    'Asian Tour': { c: '#c8102e', s: 'ASIA' },
    JGTO: { c: '#e07b00', s: 'JGTO' },
    '근대5종': { c: '#7b48a8', s: '근대5종' },
    'KGA (아마추어)': { c: '#3c7a78', s: 'KGA' },
    'KPGA 2부': { c: '#487958', s: 'KPGA 2부' },
  };
  const TOUR_LIST = Object.keys(TOUR_META);
  const MANUAL_TOURS = [...TOUR_LIST, '기타'];
  const LS = { auth: 'wfg_auth', token: 'wfg_gh_token', notes: 'wfg_notes_local', seenAlert: 'wfg_seen_alert', calMode: 'wfg_cal_mode', tours: 'wfg_tours_on', oursOnly: 'wfg_ours_only' };

  const savedTours = JSON.parse(localStorage.getItem(LS.tours) || 'null');
  const S = {
    view: 'cal',
    month: firstOfMonth(new Date()),
    calMode: localStorage.getItem(LS.calMode) || 'month',
    toursOn: new Set(savedTours ? [...savedTours, ...(localStorage.getItem('wfg_tours_v2') ? [] : ['KGA (아마추어)', 'KPGA 2부'])] : TOUR_LIST),
    oursOnly: localStorage.getItem(LS.oursOnly) === '1',
    listRange: 'month',
    players: [], schedule: { tourEvents: [], entries: [] }, results: { events: [] }, news: { items: [] }, alerts: { alerts: [] }, season: { tours: {} }, wooriFx: {},
    notes: emptyNotes(), sha: null,
    todoFilter: 'all', newsFilter: 'all', playerTab: 'season', seasonPlayer: 'all', seasonTour: 'all', sport: localStorage.getItem('wfg_sport') || 'golf',
    infoTab: 'board', boardQ: '', boardPage: 1, boardView: null,
  };

  // ---------- 유틸 ----------
  const $ = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
  function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function ds(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function today() { return ds(new Date()); }
  function firstOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1); }
  function parseD(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  function fmtDT(iso) { if (!iso) return '-'; const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function fmtFull(iso) { if (!iso) return '-'; const d = new Date(iso); return `${ds(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function fmtDay(iso) { return iso ? ds(new Date(iso)) : '-'; }
  function fmtRange(a, b) { if (!a) return '-'; const s = a.slice(5).replace('-', '/'); return !b || a === b ? s : `${s} ~ ${b.slice(5).replace('-', '/')}`; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function ownerColor(name) { const i = STAFF.indexOf(name); return OWNER_COLOR[i >= 0 ? i : 4]; }
  function playerName(id) { return (S.players.find((p) => p.id === id) || {}).name || id; }
  function emptyNotes() { return { todos: [], events: [], playerSchedules: [], infos: [] }; }
  function ago(iso) {
    if (!iso) return '-';
    const m = Math.round((Date.now() - new Date(iso)) / 60000);
    if (m < 1) return '방금'; if (m < 60) return `${m}분 전`; if (m < 1440) return `${Math.round(m / 60)}시간 전`; return `${Math.round(m / 1440)}일 전`;
  }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600); }
  function dday(end) {
    if (!end) return '';
    const diff = Math.round((parseD(end) - parseD(today())) / 864e5);
    if (diff < 0) return `<span class="dday late">D+${-diff}</span>`;
    if (diff === 0) return '<span class="dday soon">D-Day</span>';
    return `<span class="dday ${diff <= 2 ? 'soon' : ''}">D-${diff}</span>`;
  }
  function eachDay(start, end, fn) {
    if (!start) return;
    let d = parseD(start); const e = parseD(end && end >= start ? end : start);
    for (let i = 0; d <= e && i < 400; i++, d = addDays(d, 1)) fn(ds(d));
  }
  function tourBadge(t) { const m = TOUR_META[t] || { c: '#6b7785', s: t }; return `<span class="tb" style="background:${m.c}">${esc(m.s)}</span>`; }
  const NO_PRIZE = /^(?:CUT|MC|MDF|WDN?|RTD|DQ|DNS|DNP|W\/D)(?:$|\s)/i;
  const isCurrency = (value) => /^[A-Z]{3}$/.test(value || '');
  const noPayout = (r) => NO_PRIZE.test(String(r.pos || '').trim());
  const prizeNA = (r) => ['notApplicable', 'amateurNotApplicable'].includes(r?.earningsClass);
  const prizeReference = (r) => r?.earningsClass === 'tourEquivalent';
  function hasPrize(r, ev) {
    if (!r || prizeNA(r) || prizeReference(r) || [r.earningsStatus, r.earningsSourceStatus].some((status) => /^(?:unknown|unverified|pending|missing|estimated|media(?:corroborated|reported)?)$/i.test(status || '')) || !Number.isFinite(r.earnings) || r.earnings < 0 || !isCurrency(r.currency)) return false;
    if (r.earnings > 0) return true;
    return r.earningsStatus === 'verified' || r.earningsStatus === 'confirmed' || r.earningsStatus === 'official' ||
      r.earningsVerified === true || noPayout(r) || /\(아마\)|\(A\)/i.test(r.name || '');
  }
  function formatMoney(n, currency) {
    const opts = { minimumFractionDigits: 0, maximumFractionDigits: ['KRW', 'JPY'].includes(currency) ? 0 : 2 };
    const value = n.toLocaleString('ko-KR', opts);
    if (currency === 'KRW') return `${value}원`;
    if (currency === 'JPY') return `¥${value}`;
    if (currency === 'USD') return `$${value}`;
    if (currency === 'EUR') return `€${value}`;
    if (currency === 'GBP') return `£${value}`;
    return `${esc(currency)} ${value}`;
  }
  function rowBonuses(r) {
    const source = r.bonuses ?? r.verifiedBonuses ?? r.bonus ?? r.bonusEarnings ?? [];
    return (Array.isArray(source) ? source : [source]).flatMap((x) => {
      const bonusLabels = { cutStipend: '컷 탈락 지급금', clubLowRoundBonus: '클럽 최저타 보너스', qualification: '예선 상금', qualifier: '예선 상금' };
      const bonus = typeof x === 'number' ? { amount: x, currency: r.bonusCurrency || r.currency, label: r.bonusLabel || bonusLabels[r.bonusEarningsClass] } : x;
      const amount = bonus?.amount ?? bonus?.earnings ?? bonus?.value;
      const currency = bonus?.currency || r.bonusCurrency || r.currency;
      if (!Number.isFinite(amount) || amount <= 0 || !isCurrency(currency) || bonus.verified === false || ['pending', 'unverified', 'unknown'].includes(bonus.status)) return [];
      return [{ amount, currency, label: bonus.label || bonus.name || '별도 보너스', id: bonus.id }];
    });
  }
  function reportedPrize(r) {
    const reported = r?.reportedEarnings;
    const amount = typeof reported === 'number' ? reported : reported?.amount;
    const currency = reported?.currency || r?.reportedEarningsCurrency || r?.reportedCurrency || r?.currency;
    return Number.isFinite(amount) && isCurrency(currency) ? { amount, currency } : null;
  }
  function money(r, ev) {
    if (!r || !r.currency && ev?.tour === '근대5종') return '-';
    const reported = reportedPrize(r);
    if (!hasPrize(r, ev) && reported) return `${formatMoney(reported.amount, reported.currency)} <span class="sub">(보도 기준 · 합계 제외)</span>`;
    if (prizeNA(r)) return '<span class="sub">상금 대상 아님</span>';
    if (prizeReference(r) && Number.isFinite(r.earnings) && isCurrency(r.currency)) return `${formatMoney(r.earnings, r.currency)} <span class="sub">(투어 환산액)</span>`;
    if (!hasPrize(r, ev)) return '<span class="sub" title="검증된 개인 상금 금액 없음">미확인</span>';
    return formatMoney(r.earnings, r.currency);
  }
  function bonusText(r) {
    return rowBonuses(r).map((x) => `${esc(x.label)} ${formatMoney(x.amount, x.currency)}`).join(' + ');
  }
  function payoutCell(r, ev) {
    const bonus = bonusText(r);
    const qualifier = ['qualifier', 'qualification'].includes(r.earningsClass) || ev.eventType === 'qualifier';
    return `${qualifier && hasPrize(r, ev) ? `<span class="sub">예선 상금</span> ${money(r, ev)}` : money(r, ev)}${bonus ? `<br><span class="sub">${bonus}</span>` : ''}`;
  }
  function rank(pos) {
    const m = String(pos ?? '').trim().match(/^T?(\d+)$/i);
    return m && +m[1] > 0 ? +m[1] : null;
  }
  function isTop10(pos) { const n = rank(pos); return n !== null && n <= 10; }
  function isWin(pos) { return String(pos) === '1'; }
  function linkify(s) { return esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener noreferrer">$1</a>'); }
  function isDone(ev) { return ev.state === 'post'; }
  function isLive(ev) { return ev.state === 'in'; }
  function isCancelled(ev) { return /^(cancel(?:l?ed)?|postpone(?:d)?|suspend(?:ed)?)$/i.test(ev.state || ''); }
  function isUpcoming(ev) { return !isCancelled(ev) && !isDone(ev) && !isLive(ev) && (ev.end || ev.start || '') >= today(); }
  function stateLabel(ev) {
    if (isCancelled(ev)) return /^postpone|^suspend/i.test(ev.state) ? '연기' : '취소';
    if (isLive(ev)) return '진행중';
    if (isDone(ev)) return '종료';
    return isUpcoming(ev) ? '예정' : '상태 미확인';
  }
  function stateBadge(ev, showWinner = false) {
    if (isLive(ev)) return '<span class="tag live">LIVE</span>';
    if (isDone(ev) && showWinner && ev.winner) return `<span class="sub">우승 ${esc(ev.winner)}</span>`;
    return `<span class="tag${isDone(ev) ? ' done' : ''}">${stateLabel(ev)}</span>`;
  }
  function openResult(ev) { if (ev.resultUrl) window.open(ev.resultUrl, '_blank', 'noopener'); }

  // ---------- 데이터 로딩 ----------
  async function loadJson(name) {
    const t = Date.now();
    const urls = [];
    if (CFG.repo) urls.push(`https://raw.githubusercontent.com/${CFG.repo}/${CFG.branch}/data/${name}?t=${t}`);
    urls.push(`data/${name}?t=${t}`);
    for (const u of urls) {
      try { const r = await fetch(u, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) { /* 다음 후보 */ }
    }
    return null;
  }

  // ---------- 공유 노트 저장소 ----------
  const b64enc = (str) => { const bytes = new TextEncoder().encode(str); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(bin); };
  const b64dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), (c) => c.charCodeAt(0)));
  const Store = {
    token: () => localStorage.getItem(LS.token) || '',
    mode() { return this.token() && CFG.repo ? 'github' : 'local'; },
    api: () => `https://api.github.com/repos/${CFG.repo}/contents/data/notes.json`,
    headers() { return { Authorization: `Bearer ${this.token()}`, Accept: 'application/vnd.github+json' }; },
    async fetchRemote() {
      const r = await fetch(`${this.api()}?ref=${CFG.branch}&t=${Date.now()}`, { headers: this.headers(), cache: 'no-store' });
      if (r.status === 404) return { notes: emptyNotes(), sha: null };
      if (!r.ok) throw new Error(`GitHub ${r.status}`);
      const j = await r.json();
      return { notes: Object.assign(emptyNotes(), JSON.parse(b64dec(j.content))), sha: j.sha };
    },
    async load() {
      if (this.mode() === 'github') {
        try { const { notes, sha } = await this.fetchRemote(); S.notes = notes; S.sha = sha; return; }
        catch (e) { toast('GitHub 동기화 실패 — 토큰을 확인하세요 (' + e.message + ')'); }
      }
      const local = localStorage.getItem(LS.notes);
      if (local) S.notes = Object.assign(emptyNotes(), JSON.parse(local));
      else S.notes = Object.assign(emptyNotes(), (await loadJson('notes.json')) || {});
    },
    // fn(notes) 로 수정 → 저장. GitHub 모드는 최신본을 다시 받아 적용 후 커밋(충돌 시 재시도)
    async mutate(fn, msg = 'update notes') {
      if (this.mode() === 'github') {
        for (let i = 0; i < 3; i++) {
          try {
            const { notes, sha } = await this.fetchRemote();
            fn(notes);
            const body = { message: `notes: ${msg}`, content: b64enc(JSON.stringify(notes, null, 2) + '\n'), branch: CFG.branch };
            if (sha) body.sha = sha;
            const r = await fetch(this.api(), { method: 'PUT', headers: { ...this.headers(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            if (r.ok) { S.notes = notes; S.sha = (await r.json()).content.sha; render(); toast('저장되었습니다 (팀 공유)'); return true; }
            if (r.status !== 409 && r.status !== 422) throw new Error(`GitHub ${r.status}`);
          } catch (e) { if (i === 2) { toast('저장 실패: ' + e.message); return false; } }
        }
        return false;
      }
      fn(S.notes);
      localStorage.setItem(LS.notes, JSON.stringify(S.notes));
      render(); toast('저장되었습니다 (이 브라우저에만)');
      return true;
    },
  };

  async function loadAll() {
    const [players, schedule, results, news, alerts, season, fx] = await Promise.all(
      ['players.json', 'schedule.json', 'results.json', 'news.json', 'alerts.json', 'season.json', 'woori-fx.json'].map(loadJson));
    S.players = players?.players || [];
    S.schedule = schedule || S.schedule;
    S.results = results || S.results;
    S.news = news || S.news;
    S.alerts = alerts || S.alerts;
    S.season = season || S.season;
    S.wooriFx = fx?.months || {};
    await Store.load();
    render();
    checkAlerts();
  }

  // 시즌 전체 대회 (모든 투어) + 실시간 결과 병합
  function seasonEvents() {
    const out = [];
    for (const t of new Set([...TOUR_LIST, ...Object.keys(S.season.tours || {})])) for (const e of S.season.tours?.[t] || []) {
      if (e.winner) e.winner = e.winner.replace(/\s+\d{4}$/, ''); // KPGA 동명이인 번호 제거 ("정재현 2575")
      out.push(e);
    }
    // 실시간(results.json) 상태가 더 최신이면 반영
    for (const live of S.results.events || []) {
      const e = out.find((x) => x.id === live.id);
      if (e && !isCancelled(e) && !isDone(e) && live.state === 'in') { e.state = 'in'; e.live = live; }
    }
    return out.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
  }

  // ---------- 알림 ----------
  function liveTop10() {
    const out = [];
    for (const ev of S.results.events || []) {
      if (ev.state !== 'in') continue;
      for (const p of ev.players) if (p.top10) out.push(`<b>${esc(p.name)} ${esc(p.positionText)}위</b> (${esc(p.total)}) ${esc(ev.name)}`);
    }
    return out;
  }
  function checkAlerts() {
    const bar = $('#alertBar');
    const live = liveTop10();
    if (live.length) { bar.innerHTML = '🔔 진행 중 Top10: ' + live.join(' · '); bar.classList.remove('hidden'); }
    else bar.classList.add('hidden');
    const latest = (S.alerts.alerts || [])[0];
    if (!latest) return;
    const seen = localStorage.getItem(LS.seenAlert);
    if (seen && seen !== latest.id && 'Notification' in window && Notification.permission === 'granted') {
      const fresh = [];
      for (const a of S.alerts.alerts) { if (a.id === seen) break; fresh.push(a); }
      fresh.slice(0, 5).forEach((a) => new Notification('WFG Top10 알림', { body: a.message }));
    }
    localStorage.setItem(LS.seenAlert, latest.id);
  }

  // ---------- 화면 공통 ----------
  function render() {
    $$('#nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === S.view));
    $$('.view').forEach((v) => v.classList.toggle('hidden', v.id !== `view-${S.view}`));
    const badge = $('#syncBadge');
    if (Store.mode() === 'github') { badge.textContent = '● 팀 공유 저장'; badge.className = 'badge'; badge.title = ''; }
    else { badge.textContent = '● 로컬 저장'; badge.className = 'badge local'; badge.title = '기타정보 > 설정에서 GitHub 토큰을 등록하면 팀원과 공유됩니다'; }
    ({ cal: renderCal, todo: renderTodo, players: renderPlayers, news: renderNews, info: renderInfo })[S.view]();
  }
  function openModal(html, onMount, wide) {
    $('#modalBody').innerHTML = html;
    $('#modal .modal-card').classList.toggle('wide', !!wide);
    $('#modal').classList.remove('hidden');
    onMount && onMount($('#modalBody'));
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }

  // ---------- 캘린더 / 리스트 ----------
  function oursIn(ev) { return (ev.results || []).length > 0; }
  function calendarItems() {
    const items = [];
    for (const e of S.notes.events) items.push({ kind: 'event', start: e.start, end: e.end || e.start, label: e.title, ref: e });
    for (const t of S.notes.todos) items.push({ kind: 'todo', start: t.start || t.created?.slice(0, 10), end: t.end || t.start, label: `${t.owner}: ${t.text}`, color: ownerColor(t.owner), done: t.done, ref: t });
    for (const x of S.notes.playerSchedules) items.push({ kind: 'player', start: x.start, end: x.end, label: `${playerName(x.playerId)} · ${x.event}`, tour: x.tour, ref: x, manual: true });
    const seen = new Set();
    const catalog = seasonEvents();
    const blocked = new Set(catalog.filter(isCancelled).map((e) => e.id));
    const calendarEvents = new Map();
    for (const ev of catalog) {
      if (!S.toursOn.has(ev.tour)) continue;
      if (oursIn(ev)) seen.add(ev.id);
      const key = eventKey(ev);
      const prior = calendarEvents.get(key);
      if (!prior) { calendarEvents.set(key, ev); continue; }
      const all = new Map();
      for (const source of [prior, ev]) for (const r of source.results || []) {
        const k = `${r.playerId}|${resultDiscipline(source, r).id}`;
        all.set(k, all.has(k) ? mergeSeasonResult(all.get(k), { ev: source, r }) : { ev: source, r });
      }
      const summary = [prior, ev].find((e) => e.tour === 'KPGA') || prior;
      calendarEvents.set(key, { ...summary, results: [...all.values()].map(({ r }) => r) });
    }
    for (const ev of calendarEvents.values()) {
      const ours = oursIn(ev);
      if (S.oursOnly && !ours) continue;
      const names = [...new Set((ev.results || []).map((r) => r.name.replace('(아마)', '')))];
      items.push({ kind: ours ? 'player' : 'tour', start: ev.start, end: ev.end, tour: ev.tour, label: `${isCancelled(ev) ? `[${stateLabel(ev)}] ` : ''}${ours ? `${names.join('·')} · ${ev.name}` : ev.name}`, ref: ev, season: true });
    }
    // 이번 주 ESPN 출전명단(시즌 데이터에 아직 반영 안 된 것)
    for (const x of S.schedule.entries || []) {
      if (seen.has(x.eventId) || isCancelled(x) || blocked.has(x.eventId) || !S.toursOn.has(x.tour)) continue;
      items.push({ kind: 'player', start: x.start, end: x.end, tour: x.tour, label: `${x.name} · ${x.event}`, ref: x });
    }
    return items;
  }
  function itemHtml(it, idx) {
    const style = it.kind === 'todo' ? ` style="border-color:${it.color}"` : it.tour && TOUR_META[it.tour] ? ` style="border-color:${TOUR_META[it.tour].c}"` : '';
    const pre = it.tour ? `<i class="dot" style="background:${(TOUR_META[it.tour] || {}).c || '#999'}"></i>` : '';
    const done = it.season && isDone(it.ref) ? ' fin' : '';
    return `<div class="ev ${it.kind}${it.done ? ' done' : ''}${done}"${style} data-idx="${idx}" title="${esc((it.tour ? it.tour + ' · ' : '') + it.label)}">${pre}${esc(it.label)}</div>`;
  }
  function calToolbar() {
    return `
      <div class="cal-head">
        <div class="seg"><button data-m="month" class="${S.calMode === 'month' ? 'on' : ''}">📅 달력형</button><button data-m="list" class="${S.calMode === 'list' ? 'on' : ''}">☰ 리스트형</button></div>
        <div class="mnav">
          <button class="btn sm" id="calPrev" aria-label="이전 달">◀</button>
          <h2>${S.month.getFullYear()}년 ${S.month.getMonth() + 1}월</h2>
          <button class="btn sm" id="calNext" aria-label="다음 달">▶</button>
          <button class="btn sm" id="calToday">오늘</button>
        </div>
        <button class="btn sm xls" id="calXlsx" title="현재 보고 있는 기간·필터 그대로 엑셀(.xlsx)로 저장">⬇ 엑셀</button>
        <button class="btn primary round fab" id="calAdd" title="일정 등록" aria-label="일정 등록">+</button>
      </div>
      <div class="row filters">
        ${TOUR_LIST.map((t) => `<button class="chip tchip ${S.toursOn.has(t) ? 'on' : ''}" data-t="${esc(t)}" style="--tc:${TOUR_META[t].c}">${esc(t)}</button>`).join('')}
        <label class="sub" style="margin-left:6px"><input type="checkbox" id="oursOnly" ${S.oursOnly ? 'checked' : ''}> 후원선수 출전 대회만</label>
      </div>`;
  }
  function bindToolbar(el) {
    $$('.seg button', el).forEach((b) => b.onclick = () => { S.calMode = b.dataset.m; localStorage.setItem(LS.calMode, S.calMode); renderCal(); });
    const m = S.month;
    $('#calPrev').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderCal(); };
    $('#calNext').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderCal(); };
    $('#calToday').onclick = () => { S.month = firstOfMonth(new Date()); renderCal(); };
    $('#calAdd').onclick = () => eventForm({ start: today(), end: today() });
    $('#calXlsx').onclick = exportExcel;
    $('#oursOnly').onchange = (e) => { S.oursOnly = e.target.checked; localStorage.setItem(LS.oursOnly, S.oursOnly ? '1' : '0'); renderCal(); };
    $$('.tchip', el).forEach((c) => c.onclick = () => {
      const t = c.dataset.t; S.toursOn.has(t) ? S.toursOn.delete(t) : S.toursOn.add(t);
      localStorage.setItem(LS.tours, JSON.stringify([...S.toursOn])); localStorage.setItem('wfg_tours_v2', '1'); renderCal();
    });
  }
  function renderCal() { S.calMode === 'list' ? renderList() : renderMonth(); }
  function renderMonth() {
    const el = $('#view-cal');
    const m = S.month;
    const start = addDays(m, -m.getDay());
    const items = calendarItems();
    const byDay = {};
    const order = { event: 0, player: 1, todo: 2, tour: 3 };
    items.forEach((it, idx) => eachDay(it.start, it.end, (d) => (byDay[d] ||= []).push(idx)));
    Object.values(byDay).forEach((arr) => arr.sort((a, b) => order[items[a].kind] - order[items[b].kind]));
    let cells = ['일', '월', '화', '수', '목', '금', '토'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i); const key = ds(d);
      const list = byDay[key] || [];
      const cls = ['cal-cell', d.getMonth() !== m.getMonth() && 'other', key === today() && 'today', d.getDay() === 0 && 'sun', d.getDay() === 6 && 'sat'].filter(Boolean).join(' ');
      const shown = list.slice(0, 5).map((idx) => itemHtml(items[idx], idx)).join('');
      const more = list.length > 5 ? `<div class="more">+${list.length - 5}개 더보기</div>` : '';
      cells += `<div class="${cls}" data-date="${key}"><span class="dnum">${d.getDate()}</span>${shown}${more}</div>`;
    }
    el.innerHTML = `${calToolbar()}
      <div class="cal-grid">${cells}</div>
      <div class="legend">
        <span><i style="background:var(--blue)"></i>일정</span>
        <span><i style="background:var(--gold)"></i>후원선수 출전 대회</span>
        ${STAFF.map((s) => `<span><i style="background:${ownerColor(s)}"></i>To-Do · ${esc(s)}</span>`).join('')}
        <span><i style="background:#b8bec6"></i>기타 투어 대회</span>
        <span class="sub">· 종료된 대회를 누르면 공식 결과 페이지가 열립니다</span>
      </div>`;
    bindToolbar(el);
    $$('.cal-cell', el).forEach((c) => c.onclick = (e) => {
      const evEl = e.target.closest('.ev');
      if (evEl) return itemDetail(items[+evEl.dataset.idx]);
      dayDetail(c.dataset.date, (byDay[c.dataset.date] || []).map((i) => items[i]));
    });
  }
  function resultChips(ev) {
    return (ev.results || []).map((r) => {
      const cls = isWin(r.pos) ? 'rc win' : isTop10(r.pos) ? 'rc top' : /CUT|WD|RTD|DQ/.test(r.pos) ? 'rc cut' : 'rc';
      return `<span class="${cls}"><b>${esc(r.name)}</b> ${esc(r.pos)}${r.toPar && r.toPar !== '-' ? ` <span>${esc(r.toPar)}</span>` : ''}${hasPrize(r, ev) && r.earnings > 0 ? ` <span class="mn">${money(r, ev)}</span>` : ''}${bonusText(r) ? ` <span class="sub">${bonusText(r)}</span>` : ''}</span>`;
    }).join('');
  }
  function listItems(range) {
    const m = S.month;
    const from = range === 'month' ? ds(m) : range === 'upcoming' ? today() : `${m.getFullYear()}-01-01`;
    const to = range === 'month' ? ds(new Date(m.getFullYear(), m.getMonth() + 1, 0)) : `${m.getFullYear()}-12-31`;
    return calendarItems().filter((it) => (it.end || it.start) >= from && it.start <= to && (range !== 'upcoming' || !it.season || isUpcoming(it.ref)))
      .sort((a, b) => b.start.localeCompare(a.start) || (b.end || '').localeCompare(a.end || '') || (a.kind === 'player' ? -1 : 1)); // 최근 경기순(내림차순)
  }

  // ---------- 엑셀 내려받기 ----------
  function loadXlsxLib() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('엑셀 모듈 로드 실패'));
      document.head.appendChild(s);
    });
  }
  function exportRows(items) {
    const out = [];
    for (const it of items) {
      const ev = it.ref;
      const base = { 시작일: it.start, 종료일: it.end || it.start };
      if (it.season) {
        const common = { ...base, 구분: ev.tour, '대회 / 일정': ev.name, 장소: ev.venue || '', 총상금: ev.purse || '', 우승자: ev.winner || '',
          상태: stateLabel(ev), 결과링크: ev.resultUrl || '' };
        if (!ev.results.length) { out.push({ ...common, 선수: '', 순위: '', 최종타수: '', 타수: '', 획득상금: '' }); continue; }
        for (const r of ev.results) {
          const mt = money(r, ev).replace(/<[^>]+>/g, '');
          out.push({ ...common, 선수: r.name, 순위: r.pos, 최종타수: r.toPar || '', 타수: r.strokes || '', 획득상금: mt === '-' ? '' : mt, '별도 보너스': bonusText(r).replace(/<[^>]+>/g, '') });
        }
      } else if (it.kind === 'todo') {
        out.push({ ...base, 구분: 'To-Do', '대회 / 일정': ev.text, 선수: '', 담당자: ev.owner, 상태: ev.done ? '완료' : '진행' });
      } else if (it.kind === 'event') {
        out.push({ ...base, 구분: '일정', '대회 / 일정': ev.title, 비고: ev.memo || '' });
      } else {
        out.push({ ...base, 구분: ev.tour || '', '대회 / 일정': ev.event || it.label, 선수: ev.name || playerName(ev.playerId), 순위: ev.result || '', 상태: '출전 확정' });
      }
    }
    return out;
  }
  async function exportExcel() {
    const range = S.calMode === 'list' ? S.listRange : 'month';
    const m = S.month;
    const label = range === 'month' ? `${m.getFullYear()}-${pad(m.getMonth() + 1)}` : range === 'upcoming' ? `${today()}_이후` : `${m.getFullYear()}_전체`;
    const rows = exportRows(listItems(range));
    if (!rows.length) return toast('내려받을 일정이 없습니다');
    const cols = ['시작일', '종료일', '구분', '대회 / 일정', '장소', '선수', '순위', '최종타수', '타수', '획득상금', '총상금', '우승자', '담당자', '상태', '비고', '결과링크'];
    const name = `WFG_일정_${label}`;
    try {
      const X = await loadXlsxLib();
      const ws = X.utils.json_to_sheet(rows, { header: cols });
      ws['!cols'] = cols.map((c) => ({ wch: { '대회 / 일정': 40, 장소: 26, 결과링크: 45, 획득상금: 14, 총상금: 16, 우승자: 18 }[c] || 10 }));
      ws['!autofilter'] = { ref: ws['!ref'] };
      const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws, '일정');
      X.writeFile(wb, `${name}.xlsx`);
    } catch (e) { // 오프라인 등: CSV(엑셀에서 열림)로 대체
      const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\r\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    toast(`${rows.length}행 내려받기 완료`);
  }

  function renderList() {
    const el = $('#view-cal');
    const m = S.month;
    const items = listItems(S.listRange);
    let lastMonth = '';
    const rows = items.map((it, idx) => {
      const mon = it.start.slice(0, 7);
      const head = mon !== lastMonth ? `<tr class="mhead"><td colspan="5">${+mon.slice(0, 4)}년 ${+mon.slice(5)}월</td></tr>` : '';
      lastMonth = mon;
      const ev = it.ref;
      const kindLabel = it.kind === 'event' ? '<span class="tag auto">일정</span>' : it.kind === 'todo' ? `<span class="owner" style="background:${it.color}">${esc(it.ref.owner)}</span>` : it.tour ? tourBadge(it.tour) : '<span class="tag manual">직접등록</span>';
      const entry = it.kind === 'player' && !it.season && !it.manual; // 이번 주 출전명단
      const title = it.season ? esc(ev.name) : it.kind === 'todo' ? esc(ev.text) : entry || it.manual ? esc(ev.event) : esc(it.label);
      const status = it.season ? stateBadge(ev, true) : it.kind === 'todo' ? (ev.done ? '<span class="tag done">완료</span>' : dday(ev.end)) : entry ? '<span class="tag">출전 확정</span>' : '';
      const detail = it.season ? resultChips(ev) : entry ? `<span class="rc"><b>${esc(ev.name)}</b> 출전</span>` : it.manual ? `<span class="rc"><b>${esc(playerName(ev.playerId))}</b> ${esc(ev.result || '출전')}</span>` : '';
      return `${head}<tr class="lrow ${it.kind}${it.season && isDone(ev) ? ' fin' : ''}" data-idx="${idx}">
        <td class="nowrap">${fmtRange(it.start, it.end)}</td><td>${kindLabel}</td>
        <td class="ttl">${title}${it.season && ev.venue ? `<div class="sub">${esc(ev.venue)}</div>` : ''}</td>
        <td>${detail}</td><td class="nowrap">${status}${it.season && isDone(ev) && ev.resultUrl ? ' <span class="go">결과 ↗</span>' : ''}</td></tr>`;
    }).join('');
    el.innerHTML = `${calToolbar()}
      <div class="row" style="margin:6px 0 10px">
        <div class="seg sm">${[['month', '이번 달'], ['upcoming', '오늘 이후'], ['year', `${m.getFullYear()}년 전체`]].map(([k, l]) => `<button data-r="${k}" class="${S.listRange === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <span class="sub">${items.length}건 · 종료된 대회 행을 누르면 공식 결과 페이지로 이동</span>
      </div>
      <div class="card tbl-wrap" style="padding:0"><table class="ltable m-cards">
        <thead><tr><th>기간</th><th>구분</th><th>대회 / 일정</th><th>후원선수 성적 (순위 · 타수 · 상금)</th><th>상태</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5" class="empty">해당 기간에 일정이 없습니다.</td></tr>'}</tbody></table></div>`;
    bindToolbar(el);
    $$('.seg.sm button', el).forEach((b) => b.onclick = () => { S.listRange = b.dataset.r; renderList(); });
    $$('tr.lrow', el).forEach((tr) => tr.onclick = () => itemDetail(items[+tr.dataset.idx]));
  }
  function dayDetail(date, list) {
    openModal(`
      <h3>${date} 일정</h3>
      <div class="day-list">${list.length ? list.map((it, i) => itemHtml(it, i)).join('') : '<p class="muted">등록된 일정이 없습니다.</p>'}</div>
      <div class="modal-actions"><button class="btn primary" id="dAdd">+ 이 날짜에 일정 등록</button></div>`, (b) => {
      $$('.ev', b).forEach((x) => x.onclick = () => itemDetail(list[+x.dataset.idx]));
      $('#dAdd', b).onclick = () => eventForm({ start: date, end: date });
    });
  }
  function itemDetail(it) {
    if (it.kind === 'event') return eventForm(it.ref);
    if (it.kind === 'todo') return todoForm(it.ref);
    if (it.manual) return playerScheduleForm(it.ref);
    if (it.season) {
      const ev = it.ref;
      if (isDone(ev) && ev.resultUrl) { closeModal(); return openResult(ev); } // 종료 대회 → 공식 결과 페이지
      return seasonEventModal(ev);
    }
    const r = it.ref;
    openModal(`<h3>${esc(it.label)}</h3><p>${esc(r.tour || '')} · ${fmtRange(r.start, r.end)}</p><p class="sub">이번 주 출전명단에서 자동 확인된 일정입니다.</p>`);
  }
  function seasonEventModal(ev) {
    const live = ev.live;
    const rows = (live ? live.players.map((p) => ({ name: p.name, pos: p.positionText, toPar: p.total, extra: `오늘 ${p.today} · ${p.thru}홀` })) : ev.results.map((r) => ({ name: r.name, pos: r.pos, toPar: r.toPar, extra: payoutCell(r, ev) })))
      .map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.pos)}</td><td>${esc(r.toPar)}</td><td>${r.extra}</td></tr>`).join('');
    openModal(`
      <div class="row">${tourBadge(ev.tour)}<h3 style="margin:0">${esc(ev.name)}</h3></div>
      <p class="sub">${fmtRange(ev.start, ev.end)}${ev.venue ? ' · ' + esc(ev.venue) : ''}${ev.purse ? ' · 총상금 ' + esc(ev.purse) : ''}</p>
      ${isCancelled(ev) ? `<p class="muted">대회 ${stateLabel(ev)}</p>` : rows ? `<table><thead><tr><th>선수</th><th>순위</th><th>타수</th><th>${live ? '진행' : '상금'}</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">후원선수 출전 정보가 아직 없습니다 (출전명단 발표 후 자동 반영).</p>'}
      <div class="modal-actions">${ev.resultUrl ? `<a class="btn primary" href="${esc(ev.resultUrl)}" target="_blank" rel="noopener">공식 페이지 ↗</a>` : ''}</div>`);
  }
  function eventForm(ev) {
    const isNew = !ev.id;
    openModal(`
      <h3>${isNew ? '일정 등록' : '일정 수정'}</h3>
      <label class="f">제목</label><input id="eTitle" value="${esc(ev.title || '')}" placeholder="예) 우리금융 챔피언십 현장 점검">
      <div class="two">
        <div><label class="f">시작일</label><input type="date" id="eStart" value="${esc(ev.start)}"></div>
        <div><label class="f">종료일</label><input type="date" id="eEnd" value="${esc(ev.end || ev.start)}"></div>
      </div>
      <label class="f">메모</label><textarea id="eMemo">${esc(ev.memo || '')}</textarea>
      ${ev.created ? `<p class="sub">등록: ${fmtFull(ev.created)}</p>` : ''}
      <div class="modal-actions">
        ${isNew ? '' : '<button class="btn danger" id="eDel">삭제</button>'}
        <button class="btn" data-close>취소</button>
        <button class="btn primary" id="eSave">저장</button>
      </div>`, (b) => {
      $('#eTitle', b).focus();
      $('#eSave', b).onclick = async () => {
        const title = $('#eTitle', b).value.trim(); const start = $('#eStart', b).value; let end = $('#eEnd', b).value || start;
        if (!title || !start) return toast('제목과 시작일을 입력하세요');
        if (end < start) end = start;
        const memo = $('#eMemo', b).value.trim();
        closeModal();
        await Store.mutate((n) => {
          if (isNew) n.events.push({ id: uid(), title, start, end, memo, created: new Date().toISOString() });
          else Object.assign(n.events.find((x) => x.id === ev.id) || {}, { title, start, end, memo });
        }, `${isNew ? 'add' : 'edit'} event`);
      };
      const del = $('#eDel', b);
      if (del) del.onclick = async () => { if (!confirm('이 일정을 삭제할까요?')) return; closeModal(); await Store.mutate((n) => { n.events = n.events.filter((x) => x.id !== ev.id); }, 'delete event'); };
    });
  }

  // ---------- To-Do ----------
  function renderTodo() {
    const el = $('#view-todo');
    const f = S.todoFilter;
    let list = [...S.notes.todos];
    if (STAFF.includes(f)) list = list.filter((t) => t.owner === f);
    if (f === 'open') list = list.filter((t) => !t.done);
    list.sort((a, b) => (a.done - b.done) || (a.end || '9').localeCompare(b.end || '9') || b.created.localeCompare(a.created));
    const openCount = S.notes.todos.filter((t) => !t.done).length;
    el.innerHTML = `
      <div class="card">
        <div class="todo-form">
          <div><label>시작일</label><input type="date" id="tStart" value="${today()}"></div>
          <div><label>마감일</label><input type="date" id="tEnd" value="${today()}"></div>
          <div><label>담당자</label><select id="tOwner">${STAFF.map((s) => `<option>${esc(s)}</option>`).join('')}</select></div>
          <div class="wide"><label>업무내용</label><input id="tText" placeholder="업무 내용을 입력하고 Enter"></div>
          <div><button class="btn primary" id="tAdd">등록</button></div>
        </div>
        <p class="sub" style="margin:8px 0 0">등록일시는 자동 기록되며, 등록한 업무는 캘린더에 기간으로 표시됩니다.</p>
      </div>
      <div class="row between" style="margin-bottom:10px">
        <div class="chips">
          ${[['all', `전체 ${S.notes.todos.length}`], ['open', `미완료 ${openCount}`], ...STAFF.map((s) => [s, s])].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${esc(k)}">${esc(l)}</button>`).join('')}
        </div>
      </div>
      <div class="card tbl-wrap" style="padding:0">
        <table class="ttable m-cards">
          <thead><tr><th style="width:44px">완료</th><th>등록일시</th><th>기간</th><th>D-day</th><th>담당자</th><th>업무내용</th><th></th></tr></thead>
          <tbody>${list.length ? list.map((t) => `
            <tr class="${t.done ? 'done' : ''}" data-id="${t.id}">
              <td><input type="checkbox" class="tDone" ${t.done ? 'checked' : ''}></td>
              <td class="sub">${fmtDT(t.created)}</td>
              <td>${fmtRange(t.start, t.end)}</td>
              <td>${t.done ? '<span class="tag done">완료</span>' : dday(t.end)}</td>
              <td><span class="owner" style="background:${ownerColor(t.owner)}">${esc(t.owner)}</span></td>
              <td class="txt">${esc(t.text)}</td>
              <td style="white-space:nowrap"><button class="btn ghost sm tEdit">수정</button><button class="btn ghost sm danger tDel">삭제</button></td>
            </tr>`).join('') : '<tr><td colspan="7" class="empty">등록된 업무가 없습니다.</td></tr>'}</tbody>
        </table>
      </div>`;
    const add = async () => {
      const text = $('#tText').value.trim(); const start = $('#tStart').value; let end = $('#tEnd').value || start; const owner = $('#tOwner').value;
      if (!text) return toast('업무내용을 입력하세요');
      if (end < start) end = start;
      await Store.mutate((n) => n.todos.push({ id: uid(), created: new Date().toISOString(), start, end, owner, text, done: false }), `add todo (${owner})`);
    };
    $('#tAdd').onclick = add;
    $('#tText').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) add(); };
    $$('.chip', el).forEach((c) => c.onclick = () => { S.todoFilter = c.dataset.f; renderTodo(); });
    $$('tbody tr[data-id]', el).forEach((tr) => {
      const id = tr.dataset.id;
      $('.tDone', tr).onchange = (e) => Store.mutate((n) => { const t = n.todos.find((x) => x.id === id); if (t) { t.done = e.target.checked; t.doneAt = t.done ? new Date().toISOString() : null; } }, 'toggle todo');
      $('.tDel', tr).onclick = () => { if (confirm('이 업무를 삭제할까요?')) Store.mutate((n) => { n.todos = n.todos.filter((x) => x.id !== id); }, 'delete todo'); };
      $('.tEdit', tr).onclick = () => todoForm(S.notes.todos.find((x) => x.id === id));
    });
  }
  function todoForm(t) {
    openModal(`
      <h3>업무 수정</h3>
      <p class="sub">등록: ${fmtFull(t.created)}</p>
      <div class="two">
        <div><label class="f">시작일</label><input type="date" id="mStart" value="${esc(t.start)}"></div>
        <div><label class="f">마감일</label><input type="date" id="mEnd" value="${esc(t.end)}"></div>
      </div>
      <label class="f">담당자</label><select id="mOwner">${STAFF.map((s) => `<option ${s === t.owner ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <label class="f">업무내용</label><textarea id="mText">${esc(t.text)}</textarea>
      <label class="sub"><input type="checkbox" id="mDone" ${t.done ? 'checked' : ''}> 완료</label>
      <div class="modal-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="mSave">저장</button></div>`, (b) => {
      $('#mSave', b).onclick = async () => {
        const v = { start: $('#mStart', b).value, end: $('#mEnd', b).value, owner: $('#mOwner', b).value, text: $('#mText', b).value.trim(), done: $('#mDone', b).checked };
        if (!v.text) return toast('업무내용을 입력하세요');
        if (v.end < v.start) v.end = v.start;
        closeModal();
        await Store.mutate((n) => Object.assign(n.todos.find((x) => x.id === t.id) || {}, v), 'edit todo');
      };
    });
  }

  // ---------- 후원선수 ----------
  const coSanctioned = [
    ['maekyung-open', /매경오픈|maekyungopen/],
    ['korea-open', /한국오픈|kolon.*koreaopen|^koreaopen/],
    ['genesis-championship', /제네시스챔피언십|genesischampionship/],
    ['shinhan-donghae-open', /신한동해오픈|shinhandonghaeopen/],
    ['genesis-scottish-open', /스코티시오픈|scottishopen/],
  ];
  const norm = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  function eventKey(ev) {
    if (ev.canonicalEventId) return ev.canonicalEventId;
    const alias = coSanctioned.find(([, re]) => re.test(norm(ev.name)));
    const year = String(ev.start || ev.end || '').slice(0, 4);
    return alias && year ? `${year}-${alias[0]}` : ev.id || `${ev.tour}|${ev.name}|${ev.start}`;
  }
  function resultDiscipline(ev, r) {
    const raw = String(r.discipline || ev.discipline || r.category || ev.category || '').trim();
    const phase = String(r.phase || ev.phase || '').trim();
    const label = r.disciplineLabel || ev.disciplineLabel || raw || phase;
    const x = `${raw} ${phase} ${r.pos || ''} ${r.eventType || ev.eventType || ev.type || ''} ${ev.name || ''}`;
    if (/relay|계주|릴레이/i.test(x)) return { id: norm(label) || 'relay', label: label || '릴레이', individual: false };
    if (/\bteam\b|단체|팀전/i.test(x)) return { id: norm(label) || 'team', label: label || '단체', individual: false };
    if (r.isQualifier || ev.isQualifier || ['qualifier', 'qualification'].includes(r.earningsClass) || /\b(?:qualifiers?|qualifications?|qualifying|q-school|qschool|q-tour|qt)\b|예선전|퀄리파잉/i.test(x))
      return { id: norm(label) || 'qualifier', label: label || '예선', individual: false };
    if (/semi[- ]?final|준결승/i.test(`${phase} ${r.pos || ''}`))
      return { id: 'individual', label: phase || '준결승', individual: true };
    return { id: /^$|^individual$|^개인(?:전)?$|^senior$/i.test(raw) ? 'individual' : norm(raw), label, individual: true };
  }
  function disciplineBadge(ev, r) {
    const d = resultDiscipline(ev, r);
    if (d.individual && !d.label) return '';
    return d.label ? ` <span class="tag">${esc(d.label)}</span>` : '';
  }
  function matchResult(r) { return r.matchResult ? ` <span class="sub">${esc(r.matchResult)}</span>` : ''; }
  function medalMarker(r) { return ({gold:' 🥇', silver:' 🥈', bronze:' 🥉'})[r.medal] || (isWin(r.pos) ? ' 🏆' : ''); }
  function mergeSeasonResult(a, b) {
    const power = ({ ev, r }) => (hasPrize(r, ev) ? (r.earnings > 0 ? 20 : 4) : 0) +
      (r.currency === 'KRW' && ev.tour === 'KPGA' && hasPrize(r, ev) ? 10 : 0) +
      (isDone(ev) ? 2 : 0) + (r.strokes != null ? 1 : 0);
    const [primary, secondary] = power(b) > power(a) ? [b, a] : [a, b];
    const bonus = new Map();
    for (const x of [...rowBonuses(primary.r), ...rowBonuses(secondary.r)]) {
      const key = x.id || `${x.label}|${x.amount}|${x.currency}`;
      if (!bonus.has(key)) bonus.set(key, x);
    }
    return { ...primary, r: { ...primary.r, strokes: primary.r.strokes ?? secondary.r.strokes,
      points: primary.r.points ?? secondary.r.points, bonuses: [...bonus.values()] } };
  }
  function seasonRows(tour = null) {
    const rows = [];
    // 공동주관 대회만 동일 대회 ID로 합치고, 개인·단체·릴레이 성적은 별도 유지.
    const key = new Map();
    for (const ev of seasonEvents().filter((e) => !tour || e.tour === tour)) for (const r of ev.results || []) {
      const k = `${r.playerId}|${eventKey(ev)}|${resultDiscipline(ev, r).id}`;
      const prev = key.get(k);
      if (prev === undefined) { key.set(k, rows.length); rows.push({ ev, r }); continue; }
      rows[prev] = mergeSeasonResult(rows[prev], { ev, r });
    }
    for (const x of S.notes.playerSchedules) if (x.result && (!tour || x.tour === tour)) rows.push({ ev: { id: x.id, tour: x.tour, name: x.event, start: x.start, end: x.end, state: 'post', manual: true }, r: { playerId: x.playerId, name: playerName(x.playerId), pos: x.result, toPar: '-', earnings: 0 } });
    return rows;
  }
  function aggregatePayout(rows) {
    const out = { prizes: new Map(), bonus: new Map(), unknown: 0 };
    for (const { ev, r } of rows) {
      if (!isDone(ev)) continue;
      if (resultDiscipline(ev, r).individual && !ev.excludeFromOfficialMoney && ev.tour !== '근대5종' && !prizeNA(r)) {
        if (hasPrize(r, ev)) out.prizes.set(r.currency, (out.prizes.get(r.currency) || 0) + r.earnings);
        else out.unknown++;
      }
      for (const b of rowBonuses(r)) out.bonus.set(b.currency, (out.bonus.get(b.currency) || 0) + b.amount);
    }
    return out;
  }
  function formatPayout(map) { return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([c, n]) => formatMoney(n, c)).join(' + ') || '-'; }
  function summarizePlacements(rows) {
    const placements = { n: 0, first: 0, secondFifth: 0, sixthTenth: 0 };
    for (const { ev, r } of rows) {
      if (!isDone(ev) || !resultDiscipline(ev, r).individual || /^(?:DNS|DNP)$/i.test(String(r.pos).trim())) continue;
      placements.n++;
      const place = rank(r.pos);
      if (place === 1) placements.first++;
      else if (place >= 2 && place <= 5) placements.secondFifth++;
      else if (place >= 6 && place <= 10) placements.sixthTenth++;
    }
    return placements;
  }
  function prizeQuote(currency, ev, months) {
    // 월을 걸친 대회는 상금이 확정되는 공식 종료일 기준.
    const month = String(ev.end || ev.start || '').slice(0, 7);
    const snapshot = months[month];
    const quote = snapshot?.rates?.[currency];
    return Number.isFinite(quote?.rate) && quote.rate > 0 && [1, 100].includes(quote.unit)
      ? { ...quote, date: snapshot.date, source: snapshot.source } : null;
  }
  function convertPrize(earnings, currency, ev, months) {
    if (currency === 'KRW' || earnings === 0) return earnings;
    const quote = prizeQuote(currency, ev, months);
    return quote ? earnings * quote.rate / quote.unit : null;
  }
  function countsForSeasonMoney(ev, r) {
    return isDone(ev) && resultDiscipline(ev, r).individual &&
      !ev.excludeFromOfficialMoney && ev.tour !== '근대5종' && !prizeNA(r);
  }
  function prizeFxDetails(ev, r) {
    if (!countsForSeasonMoney(ev, r) || !hasPrize(r, ev) || r.currency === 'KRW' || r.earnings === 0) return null;
    const quote = prizeQuote(r.currency, ev, S.wooriFx);
    return quote ? { ...quote, amount: convertPrize(r.earnings, r.currency, ev, S.wooriFx) } : { pending: true };
  }
  function prizeFxCells(ev, r) {
    const fx = prizeFxDetails(ev, r);
    const amount = fx?.pending ? '<span class="sub">환산 대기</span>' : fx ? `<b>${formatMoney(fx.amount, 'KRW')}</b>` : '';
    const rate = fx && !fx.pending
      ? `${fx.unit} ${esc(r.currency)} = ${fx.rate.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}원${fx.date ? `<small class="sub fx-rate-date">${esc(fx.date)}</small>` : ''}`
      : '';
    return `<td class="nowrap fx-detail">${amount}</td><td class="nowrap fx-basis" title="우리은행 최초고시 매매기준율">${rate}</td>`;
  }
  function summaryPrizeBuckets() {
    return { total: { amount: 0, confirmed: 0, unknown: 0, pendingFx: 0 },
      top10: { amount: 0, confirmed: 0, unknown: 0, pendingFx: 0 } };
  }
  function summarizeKrwPayout(rows, months = S.wooriFx) {
    const out = summaryPrizeBuckets();
    for (const { ev, r } of rows) {
      if (!countsForSeasonMoney(ev, r)) continue;
      const buckets = isTop10(r.pos) ? [out.total, out.top10] : [out.total];
      if (!hasPrize(r, ev)) {
        for (const bucket of buckets) bucket.unknown++;
        continue;
      }
      const converted = convertPrize(r.earnings, r.currency, ev, months);
      for (const bucket of buckets) {
        if (converted === null) bucket.pendingFx++;
        else { bucket.amount += converted; bucket.confirmed++; }
      }
    }
    return out;
  }
  function combineKrwPayout(summaries) {
    const out = summaryPrizeBuckets();
    for (const s of summaries) for (const bucket of ['total', 'top10']) {
      for (const field of Object.keys(out[bucket])) out[bucket][field] += s[bucket][field];
    }
    return out;
  }
  function summaryMoneyCells(payout) {
    const cell = ({ amount, confirmed, unknown, pendingFx }, top10) => {
      const missing = [unknown ? `상금 미확인 ${unknown}건` : '', pendingFx ? `환산 대기 ${pendingFx}건` : ''].filter(Boolean);
      const value = confirmed || !missing.length ? formatMoney(amount, 'KRW') : '—';
      return `<td class="num mn${top10 ? ' top10-money' : ''}">${value}${missing.length ? `<small class="sum-note">${missing.join(' · ')}</small>` : ''}</td>`;
    };
    return cell(payout.total, false) + cell(payout.top10, true);
  }
  function playerExportSheets(tab = S.playerTab) {
    if (tab === 'live') {
      const rows = liveEvents().flatMap((ev) => [...ev.players]
        .sort((a, b) => (a.position ?? 999) - (b.position ?? 999))
        .map((p) => ({ 시작일: ev.start, 종료일: ev.end, 투어: ev.tour, 대회: ev.name,
          상태: stateLabel(ev), 라운드: ev.round, 선수: p.name, 순위: p.positionText, 합계: p.total,
          오늘: p.today, 홀: p.thru, '라운드 타수': (p.rounds || []).join(' / '), 결과링크: liveResultUrl(ev) })));
      return [{ name: '실시간 성적', cols: ['시작일', '종료일', '투어', '대회', '상태', '라운드', '선수', '순위', '합계', '오늘', '홀', '라운드 타수', '결과링크'], rows }];
    }
    if (tab === 'upcoming') {
      const rows = upcomingRows().map((x) => ({ 시작일: x.start, 종료일: x.end, 선수: x.name, 투어: x.tour, 대회: x.event, 구분: x.src }));
      return [{ name: '다가오는 일정', cols: ['시작일', '종료일', '선수', '투어', '대회', '구분'], rows }];
    }
    const { mineSum, rows, golf, placementsTotal, payoutTotal } = seasonSummaryData();
    const payoutFields = (p) => {
      const moneyValue = (b) => b.confirmed || !(b.pendingFx || b.unknown) ? Math.round(b.amount) : null;
      return { '총 상금액(KRW)': moneyValue(p.total), 'TOP 10 상금(KRW)': moneyValue(p.top10),
        '상금 미확인': p.total.unknown, '환산 대기': p.total.pendingFx,
        'TOP 10 상금 미확인': p.top10.unknown, 'TOP 10 환산 대기': p.top10.pendingFx };
    };
    const summaryRow = (s, name, tour = '') => ({ 선수: name, ...(golf ? { 투어: tour } : {}),
      출전횟수: s.n, '1위': s.first, '2–5위': s.secondFifth, '6–10위': s.sixthTenth,
      ...(golf ? payoutFields(s.payout) : {}) });
    const summary = mineSum.map((s) => summaryRow(s, s.p.name, s.p.tours.join(' · ')));
    if (golf && summary.length) summary.push(summaryRow({ ...placementsTotal, payout: payoutTotal }, '합계'));
    const details = rows.map(({ ev, r }) => {
      const meta = golf ? prizeFxDetails(ev, r) : null;
      const ref = !golf || hasPrize(r, ev) ? null : reportedPrize(r) || (prizeReference(r) && Number.isFinite(r.earnings) ? { amount: r.earnings, currency: r.currency } : null);
      return { 시작일: ev.start, 종료일: ev.end, [golf ? '투어' : '종목']: ev.tour, 대회: ev.name,
        선수: r.name, 순위: r.pos, 부문: resultDiscipline(ev, r).label || ev.category || '개인',
        상태: stateLabel(ev), ...(golf ? { 최종타수: r.toPar, 타수: r.strokes,
          '획득상금': hasPrize(r, ev) ? r.earnings : null, '지급 통화': hasPrize(r, ev) ? r.currency : '',
          '원화 환산액(KRW)': meta?.amount ?? null, '매매기준율(KRW)': meta?.rate ?? null,
          '고시 단위': meta?.unit ?? null, '고시일': meta?.date || '', '환율 출처': meta?.source || '',
          '상금 상태': meta?.pending ? '환산 대기' : prizeNA(r) ? '상금 대상 아님' : ev.excludeFromOfficialMoney || !resultDiscipline(ev, r).individual ? '시즌 합계 제외' : hasPrize(r, ev) ? '확인' : prizeReference(r) ? '투어 환산액 · 실제 지급액 미확인' : isLive(ev) ? '진행 중' : '미확인',
          '참고액(합계 제외)': ref ? `${ref.amount} ${ref.currency}` : '',
          '별도 보너스': rowBonuses(r).map((b) => `${b.label}: ${b.amount} ${b.currency}`).join(' + ') } :
          { 점수: r.competitionScore, 랭킹포인트: r.points, 메달: r.medal }), 결과링크: ev.resultUrl || '' };
    });
    return [
      { name: '선수별 시즌 요약', cols: ['선수', ...(golf ? ['투어'] : []), '출전횟수', '1위', '2–5위', '6–10위', ...(golf ? Object.keys(payoutFields(summaryPrizeBuckets())) : [])], rows: summary },
      { name: '대회별 성적', cols: ['시작일', '종료일', golf ? '투어' : '종목', '대회', '선수', '순위', '부문', '상태',
        ...(golf ? ['최종타수', '타수', '획득상금', '지급 통화', '원화 환산액(KRW)', '매매기준율(KRW)', '고시 단위', '고시일', '환율 출처', '상금 상태', '참고액(합계 제외)', '별도 보너스'] : ['점수', '랭킹포인트', '메달']), '결과링크'], rows: details },
    ];
  }
  async function exportPlayerExcel(detailOnly = false) {
    const tab = detailOnly ? 'season' : S.playerTab;
    const sheets = detailOnly ? playerExportSheets(tab).slice(1) : playerExportSheets(tab);
    const count = sheets.reduce((n, sheet) => n + sheet.rows.length, 0);
    if (!count) return toast('내려받을 성적 또는 일정이 없습니다');
    const year = S.season.year || new Date().getFullYear();
    const detailFilter = S.sport !== 'golf' ? '근대5종' : S.seasonTour === 'all' ? '전체투어' : S.seasonTour;
    const name = 'WFG_' + (detailOnly ? `대회별성적_${year}_${detailFilter.replace(/[\\/:*?"<>|]/g, '_')}` : tab === 'live' ? `실시간성적_${today()}` : tab === 'upcoming' ? `선수일정_${today()}` :
      `시즌성적_${S.season.year || new Date().getFullYear()}_${S.sport === 'golf' ? '골프' : '근대5종'}`);
    try {
      const X = await loadXlsxLib();
      const wb = X.utils.book_new();
      for (const { name: sheetName, cols, rows } of sheets) {
        const ws = X.utils.aoa_to_sheet([cols, ...rows.map((r) => cols.map((c) => r[c] ?? null))]);
        ws['!cols'] = cols.map((c) => ({ wch: /링크|출처/.test(c) ? 48 : c === '대회' ? 42 : c === '투어' ? 26 : Math.max(12, c.length * 2 + 4) }));
        ws['!autofilter'] = { ref: ws['!ref'] };
        cols.forEach((c, j) => {
          if (!c.includes('상금') && !c.includes('환산액') && !c.includes('기준율')) return;
          rows.forEach((_, i) => {
            const cell = ws[X.utils.encode_cell({ r: i + 1, c: j })];
            if (cell?.t === 'n') cell.z = c === '원화 환산액(KRW)' || c === '획득상금' || c === '매매기준율(KRW)' ? '#,##0.00####' : '#,##0';
          });
        });
        X.utils.book_append_sheet(wb, ws, sheetName);
      }
      X.writeFile(wb, `${name}.xlsx`);
      toast('엑셀 내려받기 완료');
    } catch {
      const encode = (v) => {
        let s = String(v ?? '');
        if (/^\s*[=+@-]/.test(s) && !/^\s*[+-]?\d+(?:\.\d+)?\s*$/.test(s)) s = "'" + s;
        return `"${s.replace(/"/g, '""')}"`;
      };
      const csv = sheets.flatMap(({ name: sheet, cols, rows }) =>
        [[sheet], cols, ...rows.map((r) => cols.map((c) => r[c])), []]).map((row) => row.map(encode).join(',')).join('\r\n');
      const a = document.createElement('a');
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
      a.href = url; a.download = `${name}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast('엑셀 모듈을 불러오지 못해 CSV로 저장했습니다');
    }
  }

  function renderPlayers() {
    const el = $('#view-players');
    const tab = S.playerTab;
    const year = S.season.year || new Date().getFullYear();
    el.innerHTML = `
      <div class="row between" style="margin-bottom:6px">
        <h2>후원선수 성적</h2>
        <div class="row">
          <span class="sub">매일 07:00 자동 수집 · 시즌 데이터 ${ago(S.season.updated)} · 실시간 ${ago(S.results.updated)} 갱신</span>
          <button class="btn sm xls" id="playerXlsx" title="현재 성적 탭·필터대로 엑셀(.xlsx) 저장">⬇ 엑셀</button>
        </div>
      </div>
      <div class="tabs">
        <button data-t="season" class="${tab === 'season' ? 'on' : ''}">${year} 시즌 성적 요약</button>
        <button data-t="live" class="${tab === 'live' ? 'on' : ''}">실시간 성적</button>
        <button data-t="upcoming" class="${tab === 'upcoming' ? 'on' : ''}">다가오는 일정</button>
      </div>
      <div id="pBody"></div>`;
    $$('.tabs button', el).forEach((b) => b.onclick = () => { S.playerTab = b.dataset.t; renderPlayers(); });
    $('#playerXlsx', el).onclick = () => exportPlayerExcel();
    const body = $('#pBody');
    if (!['season', 'live', 'upcoming'].includes(tab)) S.playerTab = 'season';
    body.innerHTML = S.playerTab === 'live' ? liveView() : S.playerTab === 'upcoming' ? upcomingView() : seasonView();
    const detailXlsx = $('#resultsXlsx', body);
    if (detailXlsx) detailXlsx.onclick = () => exportPlayerExcel(true);
    $$('[data-pc]', body).forEach((c) => c.onclick = () => playerModal(c.dataset.pc));
    $$('[data-ps]', body).forEach((r) => r.onclick = (e) => { e.stopPropagation(); playerScheduleForm(S.notes.playerSchedules.find((x) => x.id === r.dataset.ps)); });
    $$('[data-url]', body).forEach((r) => r.onclick = () => window.open(r.dataset.url, '_blank', 'noopener'));
    $$('[data-sp]', body).forEach((c) => c.onclick = () => { S.seasonPlayer = c.dataset.sp; renderPlayers(); });
    $$('[data-st]', body).forEach((c) => c.onclick = () => { S.seasonTour = c.dataset.st; renderPlayers(); });
    $$('[data-sport]', body).forEach((c) => c.onclick = () => { S.sport = c.dataset.sport; localStorage.setItem('wfg_sport', S.sport); renderPlayers(); });
    const np = $('#notifBtn', body); if (np) np.onclick = async () => { if (!('Notification' in window)) return toast('이 브라우저는 알림을 지원하지 않습니다'); const r = await Notification.requestPermission(); toast(r === 'granted' ? '브라우저 알림이 켜졌습니다' : '알림 권한이 거부되었습니다'); };
  }
  function seasonSummaryData() {
    const all = seasonRows();
    // 선수별 요약. 대회별 보기에는 원천 통화를 그대로 표시한다.
    const sum = S.players.map((p) => {
      const mine = all.filter((x) => x.r.playerId === p.id);
      return { p, ...summarizePlacements(mine), payout: summarizeKrwPayout(mine) };
    });
    const sport = S.sport;
    const golf = sport === 'golf';
    const mineSum = sum.filter((s) => s.p.sport === sport);
    const posNum = (pos) => rank(pos) ?? 999;
    const payoutTotal = combineKrwPayout(mineSum.map((s) => s.payout));
    const placementsTotal = Object.fromEntries(['n', 'first', 'secondFifth', 'sixthTenth'].map((k) => [k, mineSum.reduce((a, s) => a + s[k], 0)]));
    const listed = golf && S.seasonTour !== 'all' ? seasonRows(S.seasonTour) : all;
    const rows = listed.filter((x) => (isDone(x.ev) || isLive(x.ev)) && (golf ? x.ev.tour !== '근대5종' : x.ev.tour === '근대5종'));
    rows.sort((a, b) => (b.ev.start || '').localeCompare(a.ev.start || '') || posNum(a.r.pos) - posNum(b.r.pos));
    return { mineSum, rows, golf, placementsTotal, payoutTotal };
  }
  function seasonView() {
    const { mineSum, rows, golf, placementsTotal, payoutTotal } = seasonSummaryData();
    const cnt = (sp) => S.players.filter((p) => p.sport === sp).length;
    const places = (s) => `<td class="num">${s.n}</td><td class="num">${s.first}</td><td class="num">${s.secondFifth}</td><td class="num">${s.sixthTenth}</td>`;
    const sumRows = mineSum.map((s) => `
      <tr class="click" data-pc="${esc(s.p.id)}">
        <td class="nm"><b>${esc(s.p.name)}</b></td>${golf ? `<td class="sub sum-tours">${esc(s.p.tours.join(' · '))}</td>` : ''}
        ${places(s)}
        ${golf ? summaryMoneyCells(s.payout) : ''}<td class="go">›</td>
      </tr>`).join('');
    const sumHead = `<th scope="col">선수</th>${golf ? '<th scope="col">투어</th>' : ''}
      <th scope="col" class="num">출전횟수</th><th scope="col" class="num">1위</th><th scope="col" class="num">2–5위</th><th scope="col" class="num">6–10위</th>
      ${golf ? '<th scope="col" class="num money-head">총 상금액</th><th scope="col" class="num money-head top10-money">TOP 10 상금</th>' : ''}<th scope="col" aria-label="상세"></th>`;
    const sumFoot = golf ? `<tr class="total"><td class="nm"><b>합계</b></td><td></td>${places(placementsTotal)}${summaryMoneyCells(payoutTotal)}<td></td></tr>` : '';

    const tours = ['all', ...[...new Set([...TOUR_LIST, ...Object.keys(S.season.tours || {})])].filter((t) => t !== '근대5종' && seasonRows(t).length)];
    return `
      <div class="seg layer" style="margin-bottom:12px">
        <button data-sport="golf" class="${golf ? 'on' : ''}">⛳ 골프 <span>${cnt('golf')}명</span></button>
        <button data-sport="pentathlon" class="${golf ? '' : 'on'}">🤺 근대5종 <span>${cnt('pentathlon')}명</span></button>
      </div>
      <h3 class="sec">선수별 시즌 요약 <span class="sub">· 행을 누르면 출전 대회별 성적·상금</span></h3>
      <div class="card tbl-wrap sum-wrap" tabindex="0" role="region" aria-label="선수별 시즌 요약 표" style="padding:0"><table class="sumtable${golf ? ' golf-summary' : ''}">
        <thead><tr>${sumHead}</tr></thead><tbody>${sumRows}</tbody>${sumFoot ? `<tfoot>${sumFoot}</tfoot>` : ''}</table></div>
      ${golf ? '<p class="sub sum-payout-note">외화는 대회 종료 월 마지막 영업일의 <a href="https://spot.wooribank.com/pot/Dream?withyou=FXXRT0011" target="_blank" rel="noopener noreferrer">우리은행 최초고시 매매기준율</a>로 환산합니다. TOP 10은 공동 10위까지 포함합니다. 보너스·예선·투어 환산액과 미확인분은 제외하며, 지급 통화와 보너스는 대회 상세에서 확인할 수 있습니다.</p>' : ''}
      <div class="row between" style="margin:18px 0 8px">
        <h3 class="sec" style="margin:0">대회별 성적 <span class="sub">${rows.length}건 · 행을 누르면 공식 결과 ↗</span></h3>
        <button class="btn sm xls" id="resultsXlsx" title="현재 필터의 대회별 성적만 엑셀(.xlsx)로 저장"${rows.length ? '' : ' disabled'}>⬇ 엑셀</button>
        ${golf ? `<div class="chips">${tours.map((t) => `<button class="chip ${S.seasonTour === t ? 'on' : ''}" data-st="${esc(t)}">${t === 'all' ? '전체 투어' : esc(t)}</button>`).join('')}</div>` : ''}
      </div>
      <div class="card tbl-wrap" style="padding:0"><table class="stable m-cards">
        <thead><tr><th>기간</th><th>${golf ? '투어' : '종목'}</th><th>대회</th><th>선수</th><th>순위</th><th>${golf ? '최종타수' : '포인트'}</th><th>${golf ? '획득상금' : '부문'}</th>${golf ? '<th>원화 환산</th><th>매매기준율</th>' : ''}<th></th></tr></thead>
        <tbody>${rows.map(({ ev, r }) => `
          <tr class="${isWin(r.pos) ? 'win' : isTop10(r.pos) ? 'top10' : ''} ${ev.resultUrl ? 'click' : ''}" ${ev.resultUrl ? `data-url="${esc(ev.resultUrl)}"` : ''}>
            <td class="nowrap">${fmtRange(ev.start, ev.end)}</td><td>${tourBadge(ev.tour)}</td>
            <td>${esc(ev.name)}${disciplineBadge(ev, r)}${isLive(ev) ? ' <span class="tag live">LIVE</span>' : ''}</td>
            <td class="nowrap"><b>${esc(r.name)}</b></td>
            <td class="pos">${esc(r.pos)}${medalMarker(r)}${matchResult(r)}</td>
            <td>${r.competitionScore != null ? `${esc(r.competitionScore)}점${r.toPar && r.toPar !== '-' ? ` <span class="sub">(랭킹 ${esc(r.toPar)})</span>` : ''}` : esc(r.toPar)}${r.strokes ? ` <span class="sub">(${r.strokes})</span>` : ''}</td>
            <td class="nowrap">${golf ? payoutCell(r, ev) : `<span class="sub">${esc(resultDiscipline(ev, r).label || ev.category || '개인')}</span>`}</td>
            ${golf ? prizeFxCells(ev, r) : ''}
            <td class="season-go">${ev.resultUrl ? '<span class="go">↗</span>' : ''}</td>
          </tr>`).join('') || `<tr><td colspan="${golf ? 10 : 8}" class="empty">성적이 없습니다.</td></tr>`}</tbody>
      </table></div>
      <p class="sub">${golf ? '· 매일 07:00 자동 갱신 · 확인된 지급액만 합산 · 공동주관 대회는 통합 합계에서 한 번만 반영' : '· UIPM 공식 기록 — 매일 07:00 자동 갱신 · 포인트는 UIPM 랭킹포인트'}</p>`;
  }
  function liveEvents() { return (S.results.events || []).filter((e) => e.state !== 'pre' || e.players.length); }
  function liveResultUrl(ev) { return ev.resultUrl || (/^(pga|eur|liv)-/.test(ev.id) ? `https://www.espn.com/golf/leaderboard/_/tournamentId/${ev.id.split('-')[1]}` : ''); }
  function liveView() {
    const evs = liveEvents();
    const cards = evs.map((ev) => {
      const st = stateBadge(ev);
      const rows = [...ev.players].sort((a, b) => (a.position ?? 999) - (b.position ?? 999)).map((p) => `
        <tr class="${p.top10 ? 'top10' : ''}">
          <td class="pos">${esc(p.positionText)}${p.top10 ? ' 🔔' : ''}</td>
          <td><b>${esc(p.name)}</b> <span class="sub">${esc(p.espnName || '')}</span></td>
          <td>${esc(p.total)}</td><td>${esc(p.today)}</td><td>${esc(p.thru)}</td>
          <td class="sub">${(p.rounds || []).join(' / ') || '-'}</td>
        </tr>`).join('');
      const url = liveResultUrl(ev);
      return `<div class="ev-card">
        <div class="hd"><div>${tourBadge(ev.tour)} <b>${esc(ev.name)}</b> <span class="sub">${fmtRange(ev.start, ev.end)}</span></div>
          <div class="row">${st}<span class="sub">${ev.round ? `${ev.round}R` : ''} · ${ago(ev.updated)} 갱신</span>${url ? `<a class="btn sm" href="${esc(url)}" target="_blank" rel="noopener">리더보드 ↗</a>` : ''}</div></div>
        <div class="tbl-wrap"><table><thead><tr><th>순위</th><th>선수</th><th>합계</th><th>오늘</th><th>홀</th><th>라운드 타수</th></tr></thead><tbody>${rows}</tbody></table></div>
        ${ev.leaders?.length && ev.state !== 'pre' ? `<div class="ld">선두권: ${ev.leaders.map((l) => `${esc(l.name)} ${esc(l.total)}`).join(' · ')}</div>` : ''}
      </div>`;
    }).join('');
    return `
      <div class="row between" style="margin-bottom:10px">
        <span class="sub">매일 07:00 · 일요일(KST)은 1시간마다 PGA·DP월드·LIV·KPGA·JGTO 진행 중 대회 확인 · 10위 이내 진입 시 알림</span>
        <button class="btn sm" id="notifBtn">🔔 브라우저 알림 켜기</button>
      </div>
      ${cards || '<div class="card empty">현재 진행 중인 대회가 없습니다.</div>'}`;
  }
  function upcomingRows() {
    const t = today();
    const list = [];
    const events = seasonEvents();
    const excluded = new Set(events.filter((e) => !isUpcoming(e)).map((e) => e.id));
    for (const ev of events) if (isUpcoming(ev) && ev.results.length) for (const r of ev.results) list.push({ start: ev.start, end: ev.end, name: r.name, tour: ev.tour, event: ev.name, src: '자동' });
    for (const x of S.schedule.entries || []) if (!excluded.has(x.eventId) && !isCancelled(x) && (x.end || x.start) >= t && !list.some((y) => y.event === x.event && y.name === x.name)) list.push({ start: x.start, end: x.end, name: x.name, tour: x.tour, event: x.event, src: '자동' });
    for (const x of S.notes.playerSchedules) if ((x.end || x.start) >= t) list.push({ start: x.start, end: x.end, name: playerName(x.playerId), tour: x.tour, event: x.event, src: '직접등록', id: x.id });
    return list.sort((a, b) => a.start.localeCompare(b.start));
  }
  function upcomingView() {
    const list = upcomingRows();
    return `<p class="sub">KPGA·PGA·LIV·DP월드·아시안투어·JGTO·근대5종 일정과 출전명단을 매일 07:00 자동 확인해 반영합니다.</p>
      <div class="card tbl-wrap" style="padding:0"><table class="utable m-cards">
      <thead><tr><th>기간</th><th>선수</th><th>투어</th><th>대회</th><th>구분</th></tr></thead>
      <tbody>${list.map((x) => `<tr ${x.id ? `data-ps="${x.id}" class="click"` : ''}><td class="nowrap">${fmtRange(x.start, x.end)}</td><td><b>${esc(x.name)}</b></td><td>${tourBadge(x.tour)}</td><td>${esc(x.event)}</td><td><span class="tag ${x.src === '자동' ? 'auto' : 'manual'}">${x.src}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">예정된 출전 일정이 없습니다.</td></tr>'}</tbody></table></div>`;
  }
  // 선수 카드 클릭 → 출전 대회별 성적 · 상금
  function playerModal(pid) {
    const p = S.players.find((x) => x.id === pid);
    if (!p) return;
    const rows = seasonRows().filter((x) => x.r.playerId === pid && (isDone(x.ev) || x.ev.state === 'in'))
      .sort((a, b) => (b.ev.start || '').localeCompare(a.ev.start || ''));
    const upcoming = seasonRows().filter((x) => x.r.playerId === pid && isUpcoming(x.ev));
    const totals = aggregatePayout(rows);
    const totTxt = formatPayout(totals.prizes);
    const bonusTxt = totals.bonus.size ? ` · 별도 보너스 <b>${formatPayout(totals.bonus)}</b>` : '';
    const prizeTxt = p.sport === 'golf' ? ` · 확인 상금 합계 <b>${totTxt}</b>${totals.unknown ? ` (미확인 ${totals.unknown}건)` : ''}${bonusTxt}` : '';
    const body = rows.map(({ ev, r }) => `
      <tr class="${isWin(r.pos) ? 'win' : isTop10(r.pos) ? 'top10' : ''} ${ev.resultUrl ? 'click' : ''}" ${ev.resultUrl ? `data-url="${esc(ev.resultUrl)}"` : ''}>
        <td class="nowrap">${fmtRange(ev.start, ev.end)}</td><td>${tourBadge(ev.tour)}</td>
        <td>${esc(ev.name)}${disciplineBadge(ev, r)}${isLive(ev) ? ' <span class="tag live">LIVE</span>' : ''}</td>
        <td class="pos">${esc(r.pos)}${medalMarker(r)}${matchResult(r)}</td>
        <td class="nowrap">${r.competitionScore != null ? `${esc(r.competitionScore)}점${r.toPar && r.toPar !== '-' ? ` <span class="sub">(랭킹 ${esc(r.toPar)})</span>` : ''}` : esc(r.toPar)}${r.strokes ? ` <span class="sub">(${r.strokes})</span>` : ''}</td>
        <td class="nowrap">${p.sport === 'golf' ? payoutCell(r, ev) : esc(resultDiscipline(ev, r).label || '개인')}</td>
        ${p.sport === 'golf' ? prizeFxCells(ev, r) : ''}
      </tr>`).join('');
    openModal(`
      <h3>${p.sport === 'pentathlon' ? '🤺' : '⛳'} ${esc(p.name)} <span class="sub">${esc(p.tours.join(' · '))}</span></h3>
      <p class="sub">${S.season.year || ''} 시즌 ${rows.filter(({ ev, r }) => resultDiscipline(ev, r).individual).length}개 개인 출전${prizeTxt}${upcoming.length ? ` · 예정 ${upcoming.map((x) => esc(x.ev.name)).join(', ')}` : ''}</p>
      <div class="tbl-wrap"><table class="ptable m-cards">
        <thead><tr><th>기간</th><th>투어</th><th>대회</th><th>순위</th><th>${p.sport === 'pentathlon' ? '점수' : '최종타수'}</th><th>${p.sport === 'pentathlon' ? '부문' : '획득상금'}</th>${p.sport === 'golf' ? '<th>원화 환산</th><th>매매기준율</th>' : ''}</tr></thead>
        <tbody>${body || `<tr><td colspan="${p.sport === 'golf' ? 8 : 6}" class="empty">출전 기록이 없습니다.</td></tr>`}</tbody>
      </table></div>
      <p class="sub">행을 누르면 해당 대회 공식 결과 페이지가 열립니다.</p>
      <div class="modal-actions"><button class="btn" data-close>닫기</button></div>`, (b) => {
      $$('[data-url]', b).forEach((tr) => tr.onclick = () => window.open(tr.dataset.url, '_blank', 'noopener'));
    }, true);
  }
  function playerScheduleForm(x) {
    const isNew = !x.id;
    openModal(`
      <h3>${isNew ? '선수 경기일정 직접 등록' : '경기일정 수정'}</h3>
      <p class="sub">자동 수집되지 않는 대회(KGA 아마추어 대회, KPGA 2부 등)를 등록하세요. 캘린더에 자동 표시됩니다.</p>
      <label class="f">선수</label><select id="pPlayer">${S.players.map((p) => `<option value="${p.id}" ${p.id === x.playerId ? 'selected' : ''}>${esc(p.name)} (${esc(p.tours[0])})</option>`).join('')}</select>
      <label class="f">투어/종목</label><select id="pTour">${MANUAL_TOURS.map((t) => `<option ${t === x.tour ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <label class="f">대회명</label><input id="pEvent" value="${esc(x.event || '')}" placeholder="예) 허정구배 한국아마추어선수권">
      <div class="two">
        <div><label class="f">시작일</label><input type="date" id="pStart" value="${esc(x.start || today())}"></div>
        <div><label class="f">종료일</label><input type="date" id="pEnd" value="${esc(x.end || x.start || today())}"></div>
      </div>
      <label class="f">성적 (경기 후 입력)</label><input id="pResult" value="${esc(x.result || '')}" placeholder="예) T5 (-12)">
      <div class="modal-actions">
        ${isNew ? '' : '<button class="btn danger" id="pDel">삭제</button>'}
        <button class="btn" data-close>취소</button><button class="btn primary" id="pSave">저장</button>
      </div>`, (b) => {
      const pp = $('#pPlayer', b);
      const syncTour = () => { if (isNew) { const p = S.players.find((q) => q.id === pp.value); const t = p?.tours.find((q) => MANUAL_TOURS.includes(q)); if (t) $('#pTour', b).value = t; } };
      pp.onchange = syncTour; syncTour();
      $('#pSave', b).onclick = async () => {
        const v = { playerId: pp.value, tour: $('#pTour', b).value, event: $('#pEvent', b).value.trim(), start: $('#pStart', b).value, end: $('#pEnd', b).value, result: $('#pResult', b).value.trim() };
        if (!v.event || !v.start) return toast('대회명과 시작일을 입력하세요');
        if (!v.end || v.end < v.start) v.end = v.start;
        closeModal();
        await Store.mutate((n) => { if (isNew) n.playerSchedules.push({ id: uid(), created: new Date().toISOString(), ...v }); else Object.assign(n.playerSchedules.find((y) => y.id === x.id) || {}, v); }, 'player schedule');
      };
      const del = $('#pDel', b);
      if (del) del.onclick = async () => { if (!confirm('삭제할까요?')) return; closeModal(); await Store.mutate((n) => { n.playerSchedules = n.playerSchedules.filter((y) => y.id !== x.id); }, 'delete player schedule'); };
    });
  }

  // ---------- 뉴스 ----------
  function renderNews() {
    const el = $('#view-news');
    const f = S.newsFilter;
    const items = (S.news.items || []).filter((i) => f === 'all' || i.tags.includes(f));
    const counts = {}; (S.news.items || []).forEach((i) => i.tags.forEach((t) => counts[t] = (counts[t] || 0) + 1));
    const chips = [['all', '전체'], ...S.players.map((p) => [p.id, p.name])];
    el.innerHTML = `
      <div class="row between" style="margin-bottom:12px"><h2>관련뉴스</h2><span class="sub">최근 7일 · 매일 07:00 갱신 (${ago(S.news.updated)})</span></div>
      <div class="chips" style="margin-bottom:12px">${chips.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${k}">${esc(l)}${k !== 'all' && counts[k] ? ` ${counts[k]}` : ''}</button>`).join('')}</div>
      <div class="card">${items.length ? items.map((i) => `
        <a class="news-item" href="${esc(i.link)}" target="_blank" rel="noopener noreferrer">
          <div class="t">${esc(i.title)}</div>
          <div class="m">${esc(i.source || '')} · ${fmtFull(i.time)} · ${i.tags.map((t) => t === 'all' ? '우리금융' : esc(playerName(t))).join(', ')}</div>
        </a>`).join('') : '<div class="empty">표시할 뉴스가 없습니다.</div>'}</div>`;
    $$('.chip', el).forEach((c) => c.onclick = () => { S.newsFilter = c.dataset.f; renderNews(); });
  }

  // ---------- 기타정보: 게시판 ----------
  const CATS = ['공지', '업무', '자료', '일반'];
  function renderInfo() {
    const el = $('#view-info');
    const tab = S.infoTab;
    el.innerHTML = `
      <div class="tabs">
        <button data-i="board" class="${tab === 'board' ? 'on' : ''}">게시판</button>
        <button data-i="links" class="${tab === 'links' ? 'on' : ''}">공식 사이트</button>
        <button data-i="settings" class="${tab === 'settings' ? 'on' : ''}">설정</button>
      </div><div id="iBody"></div>`;
    $$('.tabs button', el).forEach((b) => b.onclick = () => { S.infoTab = b.dataset.i; S.boardView = null; renderInfo(); });
    const body = $('#iBody');
    if (tab === 'board') S.boardView ? boardPost(body) : boardList(body);
    if (tab === 'links') body.innerHTML = linksHtml();
    if (tab === 'settings') settingsView(body);
  }
  function posts() { return [...S.notes.infos].sort((a, b) => (b.cat === '공지') - (a.cat === '공지') || b.created.localeCompare(a.created)); }
  function boardList(body) {
    const q = S.boardQ.trim().toLowerCase();
    const all = posts().filter((p) => !q || (p.title + ' ' + p.body + ' ' + (p.author || '')).toLowerCase().includes(q));
    const per = 15, pages = Math.max(1, Math.ceil(all.length / per));
    S.boardPage = Math.min(S.boardPage, pages);
    const list = all.slice((S.boardPage - 1) * per, S.boardPage * per);
    body.innerHTML = `
      <div class="row between" style="margin-bottom:10px">
        <div class="row"><input id="bQ" placeholder="제목·내용·작성자 검색" value="${esc(S.boardQ)}" style="width:240px"><button class="btn sm" id="bSearch">검색</button>${q ? '<button class="btn sm ghost" id="bReset">초기화</button>' : ''}</div>
        <button class="btn primary" id="bWrite">✏️ 글쓰기</button>
      </div>
      <div class="card tbl-wrap" style="padding:0"><table class="board m-cards">
        <thead><tr><th style="width:60px">번호</th><th style="width:70px">분류</th><th>제목</th><th style="width:90px">작성자</th><th style="width:100px">작성일</th></tr></thead>
        <tbody>${list.map((p) => {
          const no = S.notes.infos.findIndex((x) => x.id === p.id) + 1;
          return `<tr class="click ${p.cat === '공지' ? 'notice' : ''}" data-post="${p.id}">
            <td class="sub">${p.cat === '공지' ? '<b>공지</b>' : no}</td><td><span class="tag">${esc(p.cat || '일반')}</span></td>
            <td class="ttl">${esc(p.title)}${(p.comments || []).length ? ` <span class="cm">[${p.comments.length}]</span>` : ''}${Date.now() - new Date(p.created) < 2 * 864e5 ? ' <span class="new">N</span>' : ''}</td>
            <td>${esc(p.author || '-')}</td><td class="sub">${fmtDay(p.created)}</td></tr>`;
        }).join('') || `<tr><td colspan="5" class="empty">${q ? '검색 결과가 없습니다.' : '등록된 글이 없습니다. [글쓰기]로 첫 글을 남겨보세요.'}</td></tr>`}</tbody>
      </table></div>
      ${pages > 1 ? `<div class="pager">${Array.from({ length: pages }, (_, i) => `<button class="${i + 1 === S.boardPage ? 'on' : ''}" data-pg="${i + 1}">${i + 1}</button>`).join('')}</div>` : ''}`;
    const search = () => { S.boardQ = $('#bQ', body).value; S.boardPage = 1; renderInfo(); };
    $('#bSearch', body).onclick = search;
    $('#bQ', body).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) search(); };
    const rs = $('#bReset', body); if (rs) rs.onclick = () => { S.boardQ = ''; renderInfo(); };
    $('#bWrite', body).onclick = () => postForm({});
    $$('[data-post]', body).forEach((tr) => tr.onclick = () => { S.boardView = tr.dataset.post; renderInfo(); });
    $$('[data-pg]', body).forEach((b) => b.onclick = () => { S.boardPage = +b.dataset.pg; renderInfo(); });
  }
  function boardPost(body) {
    const p = S.notes.infos.find((x) => x.id === S.boardView);
    if (!p) { S.boardView = null; return boardList(body); }
    body.innerHTML = `
      <div class="card post">
        <div class="post-hd"><span class="tag">${esc(p.cat || '일반')}</span><h2>${esc(p.title)}</h2>
          <div class="sub">${esc(p.author || '-')} · ${fmtFull(p.created)}${p.updated ? ` · 수정 ${fmtFull(p.updated)}` : ''}</div></div>
        <div class="post-body">${linkify(p.body)}</div>
        <div class="row between" style="margin-top:18px">
          <button class="btn" id="pList">← 목록</button>
          <div class="row"><button class="btn" id="pEdit">수정</button><button class="btn danger" id="pDel">삭제</button></div>
        </div>
      </div>
      <div class="card">
        <h3>댓글 ${(p.comments || []).length}</h3>
        ${(p.comments || []).map((c) => `<div class="cmt"><b>${esc(c.author)}</b> <span class="sub">${fmtFull(c.created)}</span> <button class="btn ghost sm danger cDel" data-c="${c.id}">삭제</button><div>${linkify(c.text)}</div></div>`).join('') || '<p class="sub">첫 댓글을 남겨보세요.</p>'}
        <div class="row" style="margin-top:10px"><select id="cAuthor">${STAFF.map((s) => `<option>${esc(s)}</option>`).join('')}</select><input id="cText" placeholder="댓글 입력 후 Enter" style="flex:1"><button class="btn primary sm" id="cAdd">등록</button></div>
      </div>`;
    $('#pList', body).onclick = () => { S.boardView = null; renderInfo(); };
    $('#pEdit', body).onclick = () => postForm(p);
    $('#pDel', body).onclick = async () => { if (!confirm('이 글을 삭제할까요?')) return; S.boardView = null; await Store.mutate((n) => { n.infos = n.infos.filter((x) => x.id !== p.id); }, 'delete post'); };
    const addC = async () => {
      const text = $('#cText', body).value.trim(); if (!text) return;
      const author = $('#cAuthor', body).value;
      await Store.mutate((n) => { const x = n.infos.find((y) => y.id === p.id); if (x) (x.comments ||= []).push({ id: uid(), author, text, created: new Date().toISOString() }); }, 'add comment');
    };
    $('#cAdd', body).onclick = addC;
    $('#cText', body).onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) addC(); };
    $$('.cDel', body).forEach((b) => b.onclick = async () => { if (!confirm('댓글을 삭제할까요?')) return; await Store.mutate((n) => { const x = n.infos.find((y) => y.id === p.id); if (x) x.comments = (x.comments || []).filter((c) => c.id !== b.dataset.c); }, 'delete comment'); });
  }
  function postForm(p) {
    const isNew = !p.id;
    openModal(`
      <h3>${isNew ? '글쓰기' : '글 수정'}</h3>
      <div class="two">
        <div><label class="f">분류</label><select id="wCat">${CATS.map((c) => `<option ${c === (p.cat || '일반') ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
        <div><label class="f">작성자</label><select id="wAuthor">${STAFF.map((s) => `<option ${s === p.author ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      </div>
      <label class="f">제목</label><input id="wTitle" style="width:100%" value="${esc(p.title || '')}">
      <label class="f">내용</label><textarea id="wBody" rows="12">${esc(p.body || '')}</textarea>
      <div class="modal-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="wSave">${isNew ? '등록' : '저장'}</button></div>`, (b) => {
      $('#wTitle', b).focus();
      $('#wSave', b).onclick = async () => {
        const v = { cat: $('#wCat', b).value, author: $('#wAuthor', b).value, title: $('#wTitle', b).value.trim(), body: $('#wBody', b).value };
        if (!v.title) return toast('제목을 입력하세요');
        closeModal();
        const id = p.id || uid();
        await Store.mutate((n) => {
          if (isNew) n.infos.push({ id, ...v, created: new Date().toISOString(), comments: [] });
          else Object.assign(n.infos.find((x) => x.id === p.id) || {}, v, { updated: new Date().toISOString() });
        }, isNew ? 'add post' : 'edit post');
        S.boardView = id; renderInfo();
      };
    }, true);
  }
  function linksHtml() {
    const L = [
      ['KPGA 코리안투어', 'https://www.kpga.co.kr'], ['PGA TOUR', 'https://www.pgatour.com'], ['LIV Golf', 'https://www.livgolf.com'],
      ['DP World Tour', 'https://www.europeantour.com'], ['Asian Tour', 'https://www.asiantour.com'], ['JGTO (일본골프투어)', 'https://www.jgto.org'],
      ['대한골프협회 (KGA)', 'https://www.kgagolf.or.kr'], ['UIPM 근대5종 연맹', 'https://www.uipmworld.org'], ['대한근대5종연맹', 'https://www.pentathlon.or.kr'], ['OWGR 세계랭킹', 'https://www.owgr.com'],
    ];
    return `<div class="card links">${L.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n} <span class="sub">${u.replace('https://', '')}</span></a>`).join('')}</div>`;
  }
  function settingsView(body) {
    body.innerHTML = `
      <div class="info-grid">
        <div class="card">
          <h3>공유 설정 (GitHub 동기화)</h3>
          <p class="sub">현재: <b>${Store.mode() === 'github' ? '팀 공유 저장 (GitHub)' : '이 브라우저에만 저장'}</b> · 저장소: <code>${esc(CFG.repo || '미설정')}</code></p>
          <p class="sub">팀원 각자 GitHub 토큰(Fine-grained, 이 저장소 Contents: Read and write)을 한 번 등록하면 To-Do·일정·게시판이 팀 전체에 공유됩니다. 토큰은 이 브라우저에만 보관됩니다.</p>
          <div class="row"><input type="password" id="tokIn" placeholder="github_pat_..." style="flex:1" value="${Store.token() ? '••••••••' : ''}"><button class="btn primary sm" id="tokSave">등록</button><button class="btn sm" id="tokClear">해제</button></div>
          ${Store.mode() === 'local' && localStorage.getItem(LS.notes) ? '<p class="sub" style="margin-top:10px">※ 이 브라우저에 로컬 데이터가 있습니다. 토큰을 등록하면 [팀 저장소로 합치기] 버튼이 나타납니다.</p>' : ''}
          <div id="mergeBox"></div>
        </div>
        <div class="card">
          <h3>자동 업데이트</h3>
          <p class="sub">· 매일 07:00 (KST): KPGA·PGA·LIV·DP월드·아시안투어·JGTO·근대5종 일정/성적/상금, 관련뉴스<br>· 일요일 00:00 ~ 월요일 10:00 (KST) 1시간마다: 진행 중 대회 성적 + Top10 알림<br>· GitHub Actions 스케줄은 수 분~수십 분 지연될 수 있습니다.</p>
          <p class="sub">마지막 갱신 — 시즌 ${fmtFull(S.season.updated)} · 실시간 ${fmtFull(S.results.updated)} · 뉴스 ${fmtFull(S.news.updated)}</p>
          <button class="btn sm" id="reloadBtn">지금 화면 새로고침</button>
        </div>
      </div>`;
    $('#tokSave', body).onclick = async () => {
      const v = $('#tokIn', body).value.trim();
      if (!v || v.startsWith('•')) return toast('토큰을 입력하세요');
      if (!CFG.repo) return toast('assets/config.js 의 repo 값이 비어 있습니다');
      localStorage.setItem(LS.token, v);
      try { await Store.fetchRemote(); toast('GitHub 연결 성공'); } catch (e) { toast('연결 실패: ' + e.message); }
      await Store.load(); render();
    };
    $('#tokClear', body).onclick = async () => { localStorage.removeItem(LS.token); await Store.load(); render(); toast('토큰을 해제했습니다'); };
    if (Store.mode() === 'github' && localStorage.getItem(LS.notes)) {
      $('#mergeBox', body).innerHTML = '<p class="sub" style="margin-top:10px">이 브라우저에 로컬 데이터가 남아 있습니다. <button class="btn sm" id="mergeLocal">팀 저장소로 합치기</button></p>';
      $('#mergeLocal', body).onclick = async () => {
        const local = JSON.parse(localStorage.getItem(LS.notes));
        const ok = await Store.mutate((n) => { for (const k of Object.keys(emptyNotes())) { const ids = new Set(n[k].map((x) => x.id)); (local[k] || []).forEach((x) => { if (!ids.has(x.id)) n[k].push(x); }); } }, 'merge local notes');
        if (ok) { localStorage.removeItem(LS.notes); render(); }
      };
    }
    $('#reloadBtn', body).onclick = () => loadAll().then(() => toast('새로고침 완료'));
  }

  // ---------- 시작 ----------
  function start() {
    $('#login').classList.add('hidden');
    $('#app').classList.remove('hidden');
    loadAll();
    setInterval(loadAll, CFG.refreshMinutes * 60000);
  }
  $('#loginForm').onsubmit = (e) => {
    e.preventDefault();
    if ($('#pw').value === String(CFG.password)) { sessionStorage.setItem(LS.auth, '1'); start(); }
    else { $('#loginErr').textContent = '비밀번호가 올바르지 않습니다'; $('#pw').select(); }
  };
  $('#logoutBtn').onclick = () => { sessionStorage.removeItem(LS.auth); location.reload(); };
  $('#nav').onclick = (e) => { const b = e.target.closest('button[data-view]'); if (b) { S.view = b.dataset.view; render(); window.scrollTo(0, 0); } };
  $('#modal').onclick = (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
  if (sessionStorage.getItem(LS.auth) === '1') start();
})();
