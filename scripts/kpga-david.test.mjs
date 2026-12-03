import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DAVID_TOUR, davidSchedule, davidResult, davidPrizeUrl, fetchDavidSeason } from './kpga-david.mjs';
const apiEntry = { tourId: '12', apcYear: '2026', seriseId: '0003', gameType: 'M', gameId: '202612000042M',
  gameName: '2026 KPGA 데이비드골프 투어 20회 대회', gameOpenDate: '20260928', gameCloseDate: '20260930',
  gameOpenStatus: 'after', isGameEnding: 'Y', gameCourseName: '솔라시도', gamePrize: '200000000' };
const invalid = [
  { ...apiEntry, tourId: '54' },
  { ...apiEntry, gameType: 'P', gameName: '2026 KPGA 선발전 예선' },
  { ...apiEntry, gameId: '202612000009M', gameName: '2026 KPGA 데이비드골프 투어 19,20회 예선' },
  { ...apiEntry, gameId: '202612000029M', hiddenGameDate: 'Y' },
  { ...apiEntry, gameId: '202612000034M', seriseId: '5400' },
];
const [event] = davidSchedule([apiEntry, ...invalid], 2026);
assert.equal(davidSchedule([apiEntry, ...invalid], 2026).length, 1);
assert.equal(event.tour, DAVID_TOUR);
assert.equal(event.start, '2026-09-28');
assert.equal(event.end, '2026-09-30');

const row = { gameId: '202612000042M', memberId: '00056578', playerName: '안해천', gameTieRanking: '2', gameRanking: '3',
  prizeAmt: '806666', prizeRealWon: '726,026', playerClassType: 'TP', accuSumScore: '129', accuSumUnderpar: '-13' };
const body = { isGameEnding: 'Y', pointList: [row, { ...row, memberId: 'not-ours', gameRanking: '2' }] };
const players = [{ id:'ahn-haecheon', name:'안해천', kpgaDavidId:'00056578' }];
const published = davidResult(event, body, players);
assert.equal(published.results[0].pos, 'T2');
assert.equal(published.results[0].earnings, 806666);
assert.equal(published.results[0].sourceUrl, davidPrizeUrl(row.gameId));
assert.equal(published.results.length, 1);
const amateur = davidResult(event, { isGameEnding: 'Y', pointList: [{ ...row, prizeAmt: '0', playerClassType: 'AMA' }] }, players);
assert.equal(amateur.results[0].earnings, 0);
assert.equal(amateur.results[0].earningsClass, 'amateurNotApplicable');
assert.equal(davidResult(event, { isGameEnding: 'Y', pointList: [{ ...row, prizeAmt: '-' }] }, players).results[0].earnings, null);
assert.throws(() => davidResult(event, { isGameEnding:'N', pointList: body.pointList }, players), /final payouts/);
const online = await fetchDavidSeason(2026, players, [], async (url) => url.includes('/player/prizePoint') ? body : [apiEntry]);
assert.deepEqual(online, [published]);

for (const f of ['season.json','season_scraped.json']) {
  const data = JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8')).tours[DAVID_TOUR];
  assert.equal(data.length, 20);
  const starts = data.flatMap((e) => e.results.map((r) => [e.id, r]));
  assert.deepEqual(starts.map(([id, r]) => [id, r.pos, r.strokes, r.earnings]), [
    ['kpga-202612000032M','T30',139,0],
    ['kpga-202612000037M','T2',129,8000000],
    ['kpga-202612000038M','T24',137,806666],
    ['kpga-202612000039M','T7',135,2892728],
    ['kpga-202612000042M','1',197,40000000],
  ]);
  assert.equal(starts.reduce((sum, [, r]) => sum + r.earnings, 0), 51699394);
}
console.log('KPGA David Golf schedule, sponsor results, and gross prize audit: passed');
