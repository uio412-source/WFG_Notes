import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const data = new URL('../data/', import.meta.url);
const files = ['audit-core-overrides.json', 'audit-golf-overrides.json', 'audit-dpworld-overrides.json', 'audit-uipm-overrides.json'];
export async function loadAudit() {
  return Promise.all(files.map(async (name) => JSON.parse(await fs.readFile(new URL(name, data), 'utf8'))));
}
const blockState = (state) => ['cancelled', 'postponed'].includes(state);
const key = (id, playerId, discipline) => JSON.stringify([id, playerId, discipline || '']);
function metadata(row, sources) {
  if (sources?.length) row.auditSources = [...new Set([...(row.auditSources || []), ...sources])];
}
export function applySeasonAudit(season, specs, today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10)) {
  const inputs = specs.filter(s => !s.year || s.year === season.year);
  const index = new Map(Object.values(season.tours).flat().map(e => [e.id, e]));
  for (const spec of inputs) {
    for (const e of spec.newEvents || []) {
      let ev = index.get(e.id);
      if (!ev) {
        ev = structuredClone(e);
        (season.tours[e.tour] ||= []).push(ev);
        index.set(e.id, ev);
      }
    }
    for (const { id, patch, sources } of spec.events || []) {
      const e = index.get(id);
      if (!e) continue;
      Object.assign(e, structuredClone(patch));
      metadata(e, sources);
    }
  }
  for (const e of index.values()) {
    if (e.knownLiveOn && e.state === 'pre' && today >= e.knownLiveOn && today <= e.end) e.state = 'in';
    for (const r of e.results || []) {
      // These feeds do not establish a payout when the value is absent or synthesized.
      if (r.earnings === 0 && (
        e.tour === 'LIV Golf' || e.tour === 'JGTO' || e.tour === '근대5종' ||
        (e.tour === 'DP World Tour' && /^T?\d+$/.test(r.pos)) ||
        (['Asian Tour', 'KPGA'].includes(e.tour) && /^T?\d+$/.test(r.pos) && !r.name?.includes('(아마)'))
      )) r.earnings = null;
    }
  }
  for (const spec of inputs) for (const { eventId, playerId, discipline, patch, sources } of spec.results || []) {
    const ev = index.get(eventId);
    if (!ev) continue;
    const ident = key(eventId, playerId, discipline ?? patch.discipline);
    ev.results ||= [];
    let r = ev.results.find(x => key(eventId, x.playerId, x.discipline) === ident);
    if (!r) {
      if (!patch.name || !patch.pos) continue;
      r = { playerId, ...(discipline ? { discipline } : {}) };
      ev.results.push(r);
    }
    Object.assign(r, structuredClone(patch));
    metadata(r, sources);
  }
  for (const es of Object.values(season.tours)) es.sort((a,b) => (a.start || '').localeCompare(b.start || ''));
  return season;
}
export function applyLiveAudit(store, specs) {
  const patches = new Map(specs.flatMap(s => s.events || []).map(({id,patch}) => [id,patch]));
  store.events = (store.events || []).flatMap(e => {
    const p = patches.get(e.id);
    if (!p) return [e];
    if (blockState(p.state)) return [];
    const { start = e.start, end = e.end } = p;
    return [{...e,start,end}];
  });
  return store;
}
export function applyScheduleAudit(schedule, season, specs) {
  const patches = new Map(specs.flatMap(s => s.events || []).map(({id,patch}) => [id,patch]));
  const events = new Map((schedule.tourEvents || []).map(e => [e.id, e]));
  const entries = new Map((schedule.entries || []).map(e => [e.id,e]));
  const confirmed = new Set(specs.flatMap(s => [...(s.newEvents || []).map(e=>e.id), ...(s.results || []).map(r=>r.eventId)]));
  for (const e of Object.values(season.tours).flat()) {
    const old = events.get(e.id);
    const patch = patches.get(e.id);
    if (confirmed.has(e.id) || patch) {
      events.set(e.id, { ...old, id:e.id, name:e.name,tour:e.tour,
        start:patch?.start || old?.start || e.start,end:patch?.end || old?.end || e.end,
        state:e.state, ...(e.canonicalEventId ? {canonicalEventId:e.canonicalEventId} : {}) });
    }
    if (patch || confirmed.has(e.id)) for (const [id, item] of entries) if (item.eventId === e.id) {
      if (blockState(e.state)) entries.delete(id);
      else entries.set(id,{...item, start:patch?.start || item.start || e.start,end:patch?.end || item.end || e.end,state:e.state});
    }
    if (confirmed.has(e.id) && !blockState(e.state)) {
      for (const p of e.results || []) {
        const id = `${e.id}:${p.playerId}`;
        if (!entries.has(id)) entries.set(id,{id,playerId:p.playerId,name:p.name,tour:e.tour,event:e.name,start:e.start,end:e.end,eventId:e.id,source:'audit',state:e.state});
      }
    }
  }
  schedule.tourEvents=[...events.values()].sort((a,b)=>(a.start||'').localeCompare(b.start||''));
  schedule.entries=[...entries.values()].sort((a,b)=>(a.start||'').localeCompare(b.start||''));
  return schedule;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const specs = await loadAudit();
  const read = async (n) => JSON.parse(await fs.readFile(new URL(n,data),'utf8'));
  const write = (n,x,indent) => fs.writeFile(new URL(n,data),JSON.stringify(x,null,indent)+'\n','utf8');
  const season = applySeasonAudit(await read('season.json'),specs);
  await write('season.json',season,1);
  await write('schedule.json',applyScheduleAudit(await read('schedule.json'),season,specs),2);
  await write('results.json',applyLiveAudit(await read('results.json'),specs),2);
}
