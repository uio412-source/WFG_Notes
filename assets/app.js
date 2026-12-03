/* WFG_Notes — 정적 사이트 (GitHub Pages)
 * 공유 데이터(To-Do, 일정, 메모)는 data/notes.json 에 저장되며,
 * GitHub 토큰을 등록한 브라우저에서는 저장소에 바로 커밋되어 팀원 모두에게 공유됩니다.
 * 토큰이 없으면 이 브라우저(localStorage)에만 저장됩니다.
 */
(() => {
  'use strict';
  const CFG = Object.assign({ repo: '', branch: 'main', password: '1234', staff: [], refreshMinutes: 10 }, window.WFG_CONFIG || {});
  const STAFF = CFG.staff;
  const OWNER_COLOR = ['var(--c1)', 'var(--c2)', 'var(--c3)', '#8a6d3b', '#6b7785'];
  const TOURS = ['KPGA', 'PGA TOUR', 'DP World Tour', 'Asian Tour', 'JGTO', 'KGA (아마추어)', 'UIPM 근대5종', '기타'];
  const LS = { auth: 'wfg_auth', token: 'wfg_gh_token', notes: 'wfg_notes_local', seenAlert: 'wfg_seen_alert', showTour: 'wfg_show_tour' };

  const S = {
    view: 'cal',
    month: firstOfMonth(new Date()),
    players: [], schedule: { tourEvents: [], entries: [] }, results: { events: [] }, news: { items: [] }, alerts: { alerts: [] },
    notes: emptyNotes(), sha: null,
    todoFilter: 'all', newsFilter: 'all', playerTab: 'schedule', showPast: false,
    showTour: localStorage.getItem(LS.showTour) === '1',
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
    if (diff === 0) return `<span class="dday soon">D-Day</span>`;
    return `<span class="dday ${diff <= 2 ? 'soon' : ''}">D-${diff}</span>`;
  }
  function eachDay(start, end, fn) {
    if (!start) return;
    let d = parseD(start); const e = parseD(end && end >= start ? end : start);
    for (let i = 0; d <= e && i < 400; i++, d = addDays(d, 1)) fn(ds(d));
  }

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
    const [players, schedule, results, news, alerts] = await Promise.all(
      ['players.json', 'schedule.json', 'results.json', 'news.json', 'alerts.json'].map(loadJson));
    S.players = players?.players || [];
    S.schedule = schedule || S.schedule;
    S.results = results || S.results;
    S.news = news || S.news;
    S.alerts = alerts || S.alerts;
    await Store.load();
    render();
    checkAlerts();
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
    if (Store.mode() === 'github') { badge.textContent = '● 팀 공유 저장'; badge.className = 'badge'; }
    else { badge.textContent = '● 로컬 저장'; badge.className = 'badge local'; badge.title = '기타정보 > 공유 설정에서 GitHub 토큰을 등록하면 팀원과 공유됩니다'; }
    ({ cal: renderCal, todo: renderTodo, players: renderPlayers, news: renderNews, info: renderInfo })[S.view]();
  }
  function openModal(html, onMount) {
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
    onMount && onMount($('#modalBody'));
  }
  function closeModal() { $('#modal').classList.add('hidden'); $('#modalBody').innerHTML = ''; }

  // ---------- 캘린더 ----------
  function calendarItems() {
    const items = [];
    for (const e of S.notes.events) items.push({ kind: 'event', start: e.start, end: e.end || e.start, label: e.title, ref: e });
    for (const t of S.notes.todos) items.push({ kind: 'todo', start: t.start || t.created?.slice(0, 10), end: t.end || t.start, label: `${t.owner}: ${t.text}`, color: ownerColor(t.owner), done: t.done, ref: t });
    for (const x of S.schedule.entries || []) items.push({ kind: 'player', start: x.start, end: x.end, label: `⛳ ${x.name} · ${x.event}`, ref: x });
    for (const x of S.notes.playerSchedules) items.push({ kind: 'player', start: x.start, end: x.end, label: `${x.tour === 'UIPM 근대5종' ? '🤺' : '⛳'} ${playerName(x.playerId)} · ${x.event}`, ref: x, manual: true });
    if (S.showTour) for (const x of S.schedule.tourEvents || []) items.push({ kind: 'tour', start: x.start, end: x.end, label: `${x.tour === 'PGA TOUR' ? 'PGA' : 'DPWT'} ${x.name}`, ref: x });
    return items;
  }
  function itemHtml(it, idx) {
    const style = it.kind === 'todo' ? ` style="border-color:${it.color}"` : '';
    return `<div class="ev ${it.kind}${it.done ? ' done' : ''}"${style} data-idx="${idx}" title="${esc(it.label)}">${esc(it.label)}</div>`;
  }
  function renderCal() {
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
      const shown = list.slice(0, 4).map((idx) => itemHtml(items[idx], idx)).join('');
      const more = list.length > 4 ? `<div class="more">+${list.length - 4}개 더보기</div>` : '';
      cells += `<div class="${cls}" data-date="${key}"><span class="dnum">${d.getDate()}</span>${shown}${more}</div>`;
    }
    el.innerHTML = `
      <div class="cal-head">
        <div class="row">
          <button class="btn sm" id="calPrev">◀</button>
          <h2>${m.getFullYear()}년 ${m.getMonth() + 1}월</h2>
          <button class="btn sm" id="calNext">▶</button>
          <button class="btn sm" id="calToday">오늘</button>
        </div>
        <div class="row">
          <label class="sub"><input type="checkbox" id="showTour" ${S.showTour ? 'checked' : ''}> PGA·DP월드 전체 대회 표시</label>
          <button class="btn primary round" id="calAdd" title="일정 등록">+</button>
        </div>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="legend">
        <span><i style="background:var(--blue)"></i>일정</span>
        <span><i style="background:var(--gold)"></i>후원선수 경기</span>
        ${STAFF.map((s) => `<span><i style="background:${ownerColor(s)}"></i>To-Do · ${esc(s)}</span>`).join('')}
        <span><i style="background:#b8bec6"></i>투어 대회</span>
      </div>`;
    $('#calPrev').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() - 1, 1); renderCal(); };
    $('#calNext').onclick = () => { S.month = new Date(m.getFullYear(), m.getMonth() + 1, 1); renderCal(); };
    $('#calToday').onclick = () => { S.month = firstOfMonth(new Date()); renderCal(); };
    $('#calAdd').onclick = () => eventForm({ start: today(), end: today() });
    $('#showTour').onchange = (e) => { S.showTour = e.target.checked; localStorage.setItem(LS.showTour, S.showTour ? '1' : '0'); renderCal(); };
    $$('.cal-cell', el).forEach((c) => c.onclick = (e) => {
      const evEl = e.target.closest('.ev');
      if (evEl) return itemDetail(items[+evEl.dataset.idx]);
      dayDetail(c.dataset.date, (byDay[c.dataset.date] || []).map((i) => items[i]));
    });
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
    if (it.kind === 'player' && it.manual) return playerScheduleForm(it.ref);
    const r = it.ref;
    openModal(`<h3>${esc(it.label)}</h3>
      <p>${esc(r.tour || '')} · ${fmtRange(r.start, r.end)}</p>
      <p class="sub">${it.kind === 'player' ? '자동 수집된 출전 일정입니다 (매일 07:00 갱신).' : '투어 공식 일정 (자동 수집).'}</p>
      <div class="modal-actions">${it.kind === 'player' ? '<button class="btn primary" id="goRes">성적 보기</button>' : ''}</div>`, (b) => {
      const g = $('#goRes', b); if (g) g.onclick = () => { closeModal(); S.view = 'players'; S.playerTab = 'results'; render(); };
    });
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
        <table>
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
  function allPlayerSchedules() {
    const auto = (S.schedule.entries || []).map((x) => ({ ...x, source: 'auto' }));
    const manual = S.notes.playerSchedules.map((x) => ({ ...x, name: playerName(x.playerId), source: 'manual' }));
    return [...auto, ...manual].sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.name.localeCompare(b.name));
  }
  function resultFor(entry) {
    if (entry.source === 'manual') return entry.result ? esc(entry.result) : '';
    const ev = (S.results.events || []).find((e) => e.id === entry.eventId);
    const p = ev?.players.find((x) => x.playerId === entry.playerId);
    if (!ev || !p) return '';
    const st = ev.state === 'in' ? '<span class="tag live">LIVE</span>' : ev.state === 'post' ? '<span class="tag done">종료</span>' : '';
    return ev.state === 'pre' ? '<span class="tag">출전 예정</span>' : `${st} <b>${esc(p.positionText)}위</b> ${esc(p.total)}${p.top10 ? ' 🔔' : ''}`;
  }
  function renderPlayers() {
    const el = $('#view-players');
    const tab = S.playerTab;
    el.innerHTML = `
      <div class="row between" style="margin-bottom:6px">
        <h2>후원선수 성적</h2>
        <div class="row">
          <span class="sub">일정 갱신 ${ago(S.schedule.updated)} · 성적 갱신 ${ago(S.results.updated)}</span>
          <button class="btn sm" id="psAdd">+ 일정 직접 등록</button>
        </div>
      </div>
      <div class="tabs">
        <button data-t="schedule" class="${tab === 'schedule' ? 'on' : ''}">전체 일정표</button>
        <button data-t="results" class="${tab === 'results' ? 'on' : ''}">경기 성적</button>
        <button data-t="roster" class="${tab === 'roster' ? 'on' : ''}">선수 명단</button>
        <button data-t="alerts" class="${tab === 'alerts' ? 'on' : ''}">Top10 알림 기록</button>
      </div>
      <div id="pBody"></div>`;
    $$('.tabs button', el).forEach((b) => b.onclick = () => { S.playerTab = b.dataset.t; renderPlayers(); });
    $('#psAdd').onclick = () => playerScheduleForm({});
    const body = $('#pBody');
    if (tab === 'schedule') body.innerHTML = scheduleTable();
    if (tab === 'results') body.innerHTML = resultsView();
    if (tab === 'roster') body.innerHTML = rosterView();
    if (tab === 'alerts') body.innerHTML = alertsView();
    $$('[data-ps]', body).forEach((r) => r.onclick = () => playerScheduleForm(S.notes.playerSchedules.find((x) => x.id === r.dataset.ps)));
    const sp = $('#showPast', body); if (sp) sp.onchange = (e) => { S.showPast = e.target.checked; renderPlayers(); };
    const np = $('#notifBtn', body); if (np) np.onclick = async () => { if (!('Notification' in window)) return toast('이 브라우저는 알림을 지원하지 않습니다'); const r = await Notification.requestPermission(); toast(r === 'granted' ? '브라우저 알림이 켜졌습니다' : '알림 권한이 거부되었습니다'); };
  }
  function scheduleTable() {
    const t = today();
    let list = allPlayerSchedules();
    if (!S.showPast) list = list.filter((x) => (x.end || x.start) >= t);
    const rows = list.map((x) => `
      <tr ${x.source === 'manual' ? `data-ps="${x.id}" style="cursor:pointer"` : ''}>
        <td style="white-space:nowrap">${fmtRange(x.start, x.end)}</td>
        <td><b>${esc(x.name)}</b></td>
        <td>${esc(x.tour)}</td>
        <td>${esc(x.event)}</td>
        <td>${resultFor(x)}</td>
        <td><span class="tag ${x.source}">${x.source === 'auto' ? '자동' : '직접등록'}</span></td>
      </tr>`).join('');
    return `
      <div class="row between" style="margin-bottom:10px">
        <span class="sub">PGA TOUR·DP World Tour 출전은 매일 07:00 자동 확인 / KPGA·아시안투어·JGTO·KGA·근대5종은 [+ 일정 직접 등록]</span>
        <label class="sub"><input type="checkbox" id="showPast" ${S.showPast ? 'checked' : ''}> 지난 일정 포함</label>
      </div>
      <div class="card tbl-wrap" style="padding:0"><table>
        <thead><tr><th>기간</th><th>선수</th><th>투어</th><th>대회</th><th>성적</th><th>구분</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty">예정된 일정이 없습니다.</td></tr>'}</tbody>
      </table></div>`;
  }
  function resultsView() {
    const evs = S.results.events || [];
    const manual = S.notes.playerSchedules.filter((x) => x.result).sort((a, b) => b.start.localeCompare(a.start));
    const cards = evs.map((ev) => {
      const st = ev.state === 'in' ? '<span class="tag live">LIVE</span>' : ev.state === 'post' ? '<span class="tag done">종료</span>' : '<span class="tag">예정</span>';
      const rows = [...ev.players].sort((a, b) => (a.position ?? 999) - (b.position ?? 999)).map((p) => `
        <tr class="${p.top10 ? 'top10' : ''}">
          <td class="pos">${esc(p.positionText)}${p.top10 ? ' 🔔' : ''}</td>
          <td><b>${esc(p.name)}</b> <span class="sub">${esc(p.espnName || '')}</span></td>
          <td>${esc(p.total)}</td><td>${esc(p.today)}</td><td>${esc(p.thru)}</td>
          <td class="sub">${(p.rounds || []).join(' / ') || '-'}</td>
        </tr>`).join('');
      return `<div class="ev-card">
        <div class="hd"><div><b>${esc(ev.name)}</b> <span class="sub">${esc(ev.tour)} · ${fmtRange(ev.start, ev.end)}</span></div>
          <div class="row">${st}<span class="sub">${ev.round ? `${ev.round}R` : ''} · 출전 ${ev.fieldSize}명 · ${ago(ev.updated)} 갱신</span></div></div>
        <div class="tbl-wrap"><table><thead><tr><th>순위</th><th>선수</th><th>합계</th><th>오늘</th><th>홀</th><th>라운드 타수</th></tr></thead><tbody>${rows}</tbody></table></div>
        ${ev.leaders?.length && ev.state !== 'pre' ? `<div class="ld">선두권: ${ev.leaders.map((l) => `${esc(l.name)} ${esc(l.total)}`).join(' · ')}</div>` : ''}
      </div>`;
    }).join('');
    const manualHtml = manual.length ? `<h3 style="margin-top:20px">직접 등록 성적</h3><div class="card tbl-wrap" style="padding:0"><table>
      <thead><tr><th>기간</th><th>선수</th><th>투어</th><th>대회</th><th>성적</th></tr></thead>
      <tbody>${manual.map((x) => `<tr data-ps="${x.id}" style="cursor:pointer"><td>${fmtRange(x.start, x.end)}</td><td><b>${esc(playerName(x.playerId))}</b></td><td>${esc(x.tour)}</td><td>${esc(x.event)}</td><td>${esc(x.result)}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `
      <div class="row between" style="margin-bottom:10px">
        <span class="sub">대회 기간 중 매일 07:00, 일요일(KST)은 1시간마다 자동 갱신 · 10위 이내 진입 시 알림</span>
        <button class="btn sm" id="notifBtn">🔔 브라우저 알림 켜기</button>
      </div>
      ${cards || '<div class="card empty">아직 수집된 대회 성적이 없습니다.</div>'}
      ${manualHtml}`;
  }
  function rosterView() {
    const t = today();
    const all = allPlayerSchedules();
    return `<div class="pgrid">${S.players.map((p) => {
      const next = all.find((x) => x.playerId === p.id && (x.end || x.start) >= t);
      let last = null;
      for (const ev of S.results.events || []) { const r = ev.players.find((x) => x.playerId === p.id); if (r && ev.state !== 'pre') { last = { ev, r }; break; } }
      return `<div class="pcard">
        <div class="nm">${p.sport === 'pentathlon' ? '🤺' : '⛳'} ${esc(p.name)}</div>
        <div class="tr">${esc(p.tours.join(' · '))}</div>
        <div class="ln">다음 경기: ${next ? `<b>${esc(next.event)}</b> <span class="sub">${fmtRange(next.start, next.end)}</span>` : '<span class="muted">-</span>'}</div>
        <div class="ln">최근 성적: ${last ? `<b>${esc(last.r.positionText)}위</b> ${esc(last.r.total)} <span class="sub">${esc(last.ev.name)}</span>` : '<span class="muted">-</span>'}</div>
      </div>`;
    }).join('')}</div>`;
  }
  function alertsView() {
    const a = S.alerts.alerts || [];
    return `<div class="row between" style="margin-bottom:10px"><span class="sub">알림은 GitHub 알림(메일) · ntfy · 텔레그램 중 설정된 채널로 발송됩니다. 설정 방법은 [기타정보] 참고.</span>
      <button class="btn sm" id="notifBtn">🔔 브라우저 알림 켜기</button></div>
      <div class="card">${a.length ? a.map((x) => `<div class="memo"><div class="sub">${fmtFull(x.time)}</div><div>${esc(x.message)}</div></div>`).join('') : '<div class="empty">아직 발송된 알림이 없습니다.</div>'}</div>`;
  }
  function playerScheduleForm(x) {
    const isNew = !x.id;
    openModal(`
      <h3>${isNew ? '선수 경기일정 직접 등록' : '경기일정 수정'}</h3>
      <p class="sub">KPGA · 아시안투어 · JGTO · KGA · 근대5종 등 자동 수집되지 않는 대회를 등록하세요. 캘린더에 자동 표시됩니다.</p>
      <label class="f">선수</label><select id="pPlayer">${S.players.map((p) => `<option value="${p.id}" ${p.id === x.playerId ? 'selected' : ''}>${esc(p.name)} (${esc(p.tours[0])})</option>`).join('')}</select>
      <label class="f">투어/종목</label><select id="pTour">${TOURS.map((t) => `<option ${t === x.tour ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
      <label class="f">대회명</label><input id="pEvent" value="${esc(x.event || '')}" placeholder="예) 우리금융 챔피언십">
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
      const syncTour = () => { if (isNew) { const p = S.players.find((q) => q.id === pp.value); const t = p?.tours.find((q) => TOURS.includes(q)); if (t) $('#pTour', b).value = t; } };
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

  // ---------- 기타정보 ----------
  function renderInfo() {
    const el = $('#view-info');
    const infos = [...S.notes.infos].sort((a, b) => b.created.localeCompare(a.created));
    el.innerHTML = `
      <div class="info-grid">
        <div>
          <div class="card">
            <div class="row between"><h3>메모 · 공지</h3><button class="btn sm primary" id="iAdd">+ 메모</button></div>
            ${infos.length ? infos.map((m) => `<div class="memo" data-id="${m.id}"><div class="row between"><span class="t">${esc(m.title)}</span><span><span class="sub">${fmtDT(m.created)}</span> <button class="btn ghost sm danger iDel">삭제</button></span></div><div class="b">${esc(m.body)}</div></div>`).join('') : '<div class="empty">등록된 메모가 없습니다.</div>'}
          </div>
          <div class="card links">
            <h3>투어 · 협회 공식 사이트</h3>
            <a href="https://www.kpga.co.kr" target="_blank" rel="noopener">KPGA 코리안투어</a>
            <a href="https://www.pgatour.com" target="_blank" rel="noopener">PGA TOUR</a>
            <a href="https://www.europeantour.com" target="_blank" rel="noopener">DP World Tour</a>
            <a href="https://www.asiantour.com" target="_blank" rel="noopener">Asian Tour</a>
            <a href="https://www.jgto.org" target="_blank" rel="noopener">JGTO (일본골프투어)</a>
            <a href="https://www.kgagolf.or.kr" target="_blank" rel="noopener">대한골프협회 (KGA)</a>
            <a href="https://www.uipmworld.org" target="_blank" rel="noopener">UIPM 근대5종 연맹</a>
            <a href="https://www.owgr.com" target="_blank" rel="noopener">OWGR 세계랭킹</a>
          </div>
        </div>
        <div>
          <div class="card">
            <h3>공유 설정 (GitHub 동기화)</h3>
            <p class="sub">현재: <b>${Store.mode() === 'github' ? '팀 공유 저장 (GitHub)' : '이 브라우저에만 저장'}</b> · 저장소: <code>${esc(CFG.repo || '미설정')}</code></p>
            <p class="sub">팀원 각자 GitHub 토큰(Fine-grained, 이 저장소 Contents: Read and write)을 한 번 등록하면 To-Do·일정·메모가 팀 전체에 공유됩니다. 토큰은 이 브라우저에만 보관됩니다.</p>
            <div class="row"><input type="password" id="tokIn" placeholder="github_pat_..." style="flex:1" value="${Store.token() ? '••••••••' : ''}"><button class="btn primary sm" id="tokSave">등록</button><button class="btn sm" id="tokClear">해제</button></div>
            ${Store.mode() === 'local' && localStorage.getItem(LS.notes) ? '<p class="sub" style="margin-top:10px">※ 이 브라우저에 로컬 데이터가 있습니다. 토큰을 등록하면 [팀 저장소로 합치기] 버튼이 나타납니다.</p>' : ''}
          </div>
          <div class="card">
            <h3>자동 업데이트</h3>
            <p class="sub">· 매일 07:00 (KST): PGA·DP월드 일정/출전명단, 성적, 뉴스<br>· 일요일 00:00 ~ 월요일 10:00 (KST) 1시간마다: 진행 중 대회 성적 + Top10 알림<br>· GitHub Actions 스케줄은 수 분~수십 분 지연될 수 있습니다.</p>
            <p class="sub">마지막 갱신 — 일정 ${fmtFull(S.schedule.updated)} · 성적 ${fmtFull(S.results.updated)} · 뉴스 ${fmtFull(S.news.updated)}</p>
            <button class="btn sm" id="reloadBtn">지금 화면 새로고침</button>
          </div>
        </div>
      </div>`;
    $('#iAdd').onclick = () => openModal(`<h3>메모 등록</h3><label class="f">제목</label><input id="mT" style="width:100%"><label class="f">내용</label><textarea id="mB" rows="6"></textarea>
      <div class="modal-actions"><button class="btn" data-close>취소</button><button class="btn primary" id="mS">저장</button></div>`, (b) => {
      $('#mT', b).focus();
      $('#mS', b).onclick = async () => { const title = $('#mT', b).value.trim(); const body = $('#mB', b).value.trim(); if (!title) return toast('제목을 입력하세요'); closeModal(); await Store.mutate((n) => n.infos.push({ id: uid(), title, body, created: new Date().toISOString() }), 'add memo'); };
    });
    $$('.memo[data-id] .iDel', el).forEach((btn) => btn.onclick = () => { const id = btn.closest('.memo').dataset.id; if (confirm('메모를 삭제할까요?')) Store.mutate((n) => { n.infos = n.infos.filter((x) => x.id !== id); }, 'delete memo'); });
    $('#tokSave').onclick = async () => {
      const v = $('#tokIn').value.trim();
      if (!v || v.startsWith('•')) return toast('토큰을 입력하세요');
      if (!CFG.repo) return toast('assets/config.js 의 repo 값이 비어 있습니다');
      localStorage.setItem(LS.token, v);
      try { await Store.fetchRemote(); toast('GitHub 연결 성공'); } catch (e) { toast('연결 실패: ' + e.message); }
      await Store.load(); render();
    };
    $('#tokClear').onclick = async () => { localStorage.removeItem(LS.token); await Store.load(); render(); toast('토큰을 해제했습니다'); };
    if (Store.mode() === 'github' && localStorage.getItem(LS.notes)) {
      // 토큰 등록 후 로컬 데이터가 남아 있으면 병합 업로드 버튼 제공
      const card = $('#tokIn').closest('.card');
      card.insertAdjacentHTML('beforeend', '<p class="sub" style="margin-top:10px">이 브라우저에 로컬 데이터가 남아 있습니다. <button class="btn sm" id="mergeLocal">팀 저장소로 합치기</button></p>');
      $('#mergeLocal').onclick = async () => {
        const local = JSON.parse(localStorage.getItem(LS.notes));
        const ok = await Store.mutate((n) => { for (const k of Object.keys(emptyNotes())) { const ids = new Set(n[k].map((x) => x.id)); (local[k] || []).forEach((x) => { if (!ids.has(x.id)) n[k].push(x); }); } }, 'merge local notes');
        if (ok) { localStorage.removeItem(LS.notes); render(); }
      };
    }
    $('#reloadBtn').onclick = () => loadAll().then(() => toast('새로고침 완료'));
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
