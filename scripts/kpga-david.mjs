// Official KPGA David Golf (formerly Challenge Tour) results.
// tourId=12 is the second tier; tourId=54 is the separate KPGA Pro Membership Test.
const API = 'https://api.kpga.co.kr';
const WEB = 'https://www.kpga.co.kr';
export const DAVID_TOUR = 'KPGA 2부';
const TOUR_ID = '12';
const dateString = (x) => /^\d{8}$/.test(x || '') ? `${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}` : null;
const integer = (x) => /^-?\d+$/.test(String(x ?? '').trim()) ? Number(x) : null;

export const davidScheduleUrl = (year) => `${API}/game?${new URLSearchParams({ dateType: 'all', tourId: TOUR_ID, gameType: '', year: String(year), loginMemberId: '-1' })}`;
export const davidPrizeUrl = (id) => `${API}/game/player/prizePoint?gameId=${encodeURIComponent(id)}`;

export function davidSchedule(items, year) {
  if (!Array.isArray(items)) throw new Error('KPGA second-tier schedule format changed.');
  const byId = new Map();
  for (const x of items) {
    if (String(x.tourId) !== TOUR_ID || String(x.apcYear) !== String(year) || x.seriseId !== '0003' || x.gameType !== 'M' ||
        !new RegExp(`^${year}12\\d{6}M$`).test(x.gameId || '') || !x.gameName || /예선|선발전|QT/i.test(x.gameName)) continue;
    const start = dateString(x.gameOpenDate), end = dateString(x.gameCloseDate);
    if (!start || !end || x.hiddenGameDate === 'Y') continue;
    const id = x.gameId;
    const purse = integer(x.gamePrize);
    const state = x.gameCancelYn === 'Y' ? 'cancelled' : x.isGameEnding === 'Y' || x.gameOpenStatus === 'after' ? 'post' : x.gameOpenStatus === 'ing' ? 'in' : 'pre';
    byId.set(id, {
      id: `kpga-${id}`, tour: DAVID_TOUR, source: 'KPGA 공식',
      name: x.gameName, start, end, state, venue: x.gameCourseName || null,
      purse: purse === null ? null : `${purse.toLocaleString('en-US')}원`, winner: x.gameChampName || null, results: [],
      resultUrl: `${WEB}/tours/game/game/?tourId=${TOUR_ID}&year=${year}&gameId=${id}&type=result`,
    });
  }
  return [...byId.values()].sort((a, b) => a.start.localeCompare(b.start));
}

export function davidResult(event, payload, players) {
  if (!Array.isArray(payload?.pointList) || !payload.pointList.length || payload.isGameEnding !== 'Y') throw new Error('KPGA second-tier final payouts unavailable.');
  const roster = new Map(players.filter((p) => p.kpgaDavidId).map((p) => [String(p.kpgaDavidId), p]));
  const id = event.id.replace(/^kpga-/, '');
  if (!payload.pointList.some((r) => r.gameId === id)) throw new Error('KPGA second-tier payout response does not match event.');
  const sourceUrl = davidPrizeUrl(id);
  const results = [];
  // The official display finish uses gameTieRanking; gameRanking is row order.
  const groups = new Map();
  for (const row of payload.pointList) {
    const key = integer(row.gameTieRanking) ?? integer(row.gameRanking);
    if (key !== null) groups.set(key, (groups.get(key) || 0) + 1);
  }
  const seen = new Set();
  for (const row of payload.pointList) {
    const p = roster.get(String(row.memberId || ''));
    if (!p || row.gameId !== id || seen.has(p.id)) continue;
    const rank = integer(row.gameTieRanking) ?? integer(row.gameRanking);
    const amateur = row.playerClassType === 'AMA';
    const published = integer(row.prizeAmt);
    // prizeAmt is the gross official tournament award. Never use tax/net, points, or rank allocations.
    const earnings = published !== null && published >= 0 ? published : null;
    const par = integer(row.accuSumUnderpar);
    const status = String(row.exceptionTypeNm || '').trim();
    const pos = /기권|실격|^(?:CUT|RTD|WD|DQ|DNS)$/i.test(status) ? ({
      기권: 'RTD', 실격: 'DQ',
    })[status] || status.toUpperCase() : row.isCutoffPass === 'N' ? 'CUT' :
      rank > 0 ? `${groups.get(rank) > 1 ? 'T' : ''}${rank}` : '-';
    results.push({
      playerId: p.id, name: p.name + (amateur ? '(아마)' : ''), pos,
      toPar: par === null ? '-' : par === 0 ? 'E' : par > 0 ? `+${par}` : String(par),
      strokes: integer(row.accuSumScore) || null, earnings, currency: 'KRW',
      earningsStatus: earnings === null ? 'unknown' : 'official',
      ...(amateur && (earnings === null || earnings === 0) ? { earningsClass: 'amateurNotApplicable' } : {}),
      sourceUrl,
    });
    seen.add(p.id);
  }
  const winner = payload.pointList.find((r) => r.gameId === id && integer(r.gameRanking) === 1)?.playerName || event.winner;
  return { ...event, winner, results, davidResultsVerified: true };
}

async function getOfficialJson(url) {
  const res = await fetch(url, { headers: { Referer: WEB + '/', Accept: 'application/json' }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`KPGA official API HTTP ${res.status}`);
  return res.json();
}

export async function fetchDavidSeason(year, players, previous = [], getJson = getOfficialJson) {
  const events = davidSchedule(await getJson(davidScheduleUrl(year)), year);
  if (!events.length) return [];
  const previousById = new Map(previous.map((e) => [e.id, e]));
  const work = events.map((e, i) => [e, i]).filter(([e]) => e.state === 'post');
  // Ended-event payouts remain stable; refetch the very recent events for final amendments.
  const todayKST = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const recentCutoff = new Date(Date.parse(todayKST) - 7 * 86400e3).toISOString().slice(0, 10);
  for (let i = 0; i < work.length; i += 4) {
    await Promise.all(work.slice(i, i + 4).map(async ([event, ix]) => {
      const prior = previousById.get(event.id);
      if (prior?.davidResultsVerified && prior.end === event.end && event.end < recentCutoff) {
        events[ix] = { ...event, winner: prior.winner || event.winner, results: prior.results, davidResultsVerified: true };
        return;
      }
      try { events[ix] = davidResult(event, await getJson(davidPrizeUrl(event.id.replace(/^kpga-/, ''))), players); }
      catch (error) {
        console.warn(`[KPGA 2부 ${event.id}] ${error.message}`);
        if (prior?.davidResultsVerified && prior.end === event.end) events[ix] = { ...event, winner: prior.winner || event.winner, results: prior.results, davidResultsVerified: true };
      }
    }));
  }
  return events;
}
