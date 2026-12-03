import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/app.js', import.meta.url), 'utf8');
const sessionStorage = { getItem: () => null };
const localStorage = { getItem: () => null };
const document = { querySelector: () => ({}), addEventListener() {} };
const context = vm.createContext({ window: {}, document, localStorage, sessionStorage });
assert.match(source, /  \/\/ ---------- 시작 ----------/);
vm.runInContext(source.replace('  // ---------- 시작 ----------', `  Object.assign(window, {
    S, money, payoutCell, eventKey, resultDiscipline, seasonRows, aggregatePayout, calendarItems,
    isUpcoming, isDone, stateLabel, upcomingView, seasonView, summarizePlacements, summaryMoneyCells, summarizeKrwPayout, combineKrwPayout, playerExportSheets, prizeFxCells
  });
  // ---------- 시작 ----------`), context);
const app = context.window;
const e = (id, name, tour, results, extra = {}) => ({ id, name, tour, state: 'post', start: '2026-04-30', end: '2026-05-03', results, ...extra });
const r = (pos, earnings, currency, extra = {}) => ({ playerId: 'p', name: '테스트', pos, earnings, currency, ...extra });
const kr = e('kpga', '제45회 GS칼텍스 매경오픈', 'KPGA', [r('T14', 18500000, 'KRW')], { canonicalEventId: '2026-maekyung-open' });
const at = e('asia', 'The 45th GS Caltex Maekyung Open Golf Championship', 'Asian Tour', [r('14', 13046.55, 'USD')]);
const different = e('other', 'Unrelated Open', 'Asian Tour', [r('14', 3, 'EUR')]);
const bonus = e('bonus', 'Bonus Test', 'Asian Tour', [r('CUT', 0, 'USD', { bonusEarnings: 4300, bonusEarningsClass: 'cutStipend' })]);
const unknown = e('unverified', 'Unverified Result', 'Asian Tour', [r('26', 0, 'USD', { reportedEarnings: 284466.5, earningsStatus: 'unverified' })]);
const amateur = e('amateur', 'Amateur Result', 'KGA (아마추어)', [r('1', null, null, { earningsClass: 'amateurNotApplicable' })]);
const qualifier = e('qt', 'LIV Promotions', 'LIV Golf', [r('1', 200000, 'USD', { earningsClass: 'qualifier' })], { eventType: 'qualifier' });
const cancelled = e('cancel', 'Cancelled Tournament', 'PGA TOUR', [], { state: 'cancelled', end: '9999-12-31' });
const delayed = e('delay', 'Postponed Tournament', 'PGA TOUR', [], { state: 'postponed', end: '9999-12-31' });
const pent = e('pent', 'Asian Games', '근대5종', [r('2', null, null), r('1', null, null, { discipline: 'team', disciplineLabel: '남자 단체전', medal: 'gold' })]);
app.S.season = { tours: { KPGA: [kr], 'Asian Tour': [at, different, bonus, unknown], 'KGA (아마추어)': [amateur], 'LIV Golf': [qualifier], 'PGA TOUR': [cancelled, delayed], '근대5종': [pent] } };
app.S.players = [{ id: 'p', name: '테스트', sport: 'golf', tours: [] }];
const rows = app.seasonRows();
assert.equal(rows.length, 8);
assert.equal(rows[0].ev.id, 'kpga');
assert.equal(rows.filter(({ev}) => app.eventKey(ev) === '2026-maekyung-open').length, 1);
assert.equal(app.seasonRows('Asian Tour').find(({ev}) => ev.id === 'asia').r.earnings, 13046.55);
assert.equal(rows.filter(({ev}) => ev.id === 'pent').length, 2);
assert.equal(app.resultDiscipline(pent, pent.results[1]).individual, false);
assert.equal(app.resultDiscipline(qualifier, qualifier.results[0]).individual, false);
const payout = app.aggregatePayout(rows);
assert.deepEqual(Object.fromEntries(payout.prizes), { KRW: 18500000, EUR: 3, USD: 0 });
assert.deepEqual(Object.fromEntries(payout.bonus), { USD: 4300 });
assert.equal(payout.unknown, 1);
assert.match(app.payoutCell(bonus.results[0], bonus), /컷 탈락 지급금/);
assert.match(app.payoutCell(unknown.results[0], unknown), /보도 기준 · 합계 제외/);
assert.match(app.payoutCell(qualifier.results[0], qualifier), /예선 상금/);
assert.match(app.money(amateur.results[0], amateur), /상금 대상 아님/);
assert.match(app.money(r('6', 10, 'EUR')), /€10/);
assert.match(app.money(r('6', 1000, 'JPY')), /¥1,000/);
assert.match(app.money(r('6', 0, 'USD')), /미확인/);
assert.match(app.money(r('CUT', 0, 'USD')), /^\$0$/);
assert.equal(app.stateLabel(cancelled), '취소');
assert.equal(app.stateLabel(delayed), '연기');
assert.equal(app.isDone(cancelled), false);
assert.equal(app.isUpcoming(cancelled), false);
assert.doesNotMatch(app.upcomingView(), /Cancelled Tournament|Postponed Tournament/);
assert.match(app.seasonView(), /KGA|아마추어/);
assert.equal(app.calendarItems().filter(({ref}) => app.eventKey(ref) === '2026-maekyung-open').length, 1);
const placementRows = [
  ...['1', 'T2', '5', '6', 'T10', '11', 'CUT', 'DNS'].map((pos) => ({ ev: kr, r: r(pos, 0, 'KRW') })),
  { ev: qualifier, r: qualifier.results[0] },
  { ev: pent, r: pent.results[1] },
  { ev: cancelled, r: r('1', 0, 'KRW') },
];
assert.deepEqual({ ...app.summarizePlacements(placementRows) }, { n: 7, first: 1, secondFifth: 2, sixthTenth: 2 });
const fx = {
  '2026-04': { rates: { USD: { rate: 1500, unit: 1 } } },
  '2026-05': { rates: { USD: { rate: 1400, unit: 1 }, EUR: { rate: 1600, unit: 1 }, JPY: { rate: 950, unit: 100 } } },
};
const fxRows = [
  { ev: kr, r: r('T10', 100, 'USD') }, // April start, May finish
  { ev: { ...kr, end: '2026-04-30' }, r: r('11', 100, 'USD') },
  { ev: kr, r: r('5', 10, 'EUR') },
  { ev: kr, r: r('3', 100, 'JPY') },
  { ev: kr, r: r('1', 1234, 'KRW') },
  { ev: bonus, r: bonus.results[0] },
  { ev: kr, r: r('6', 5, 'GBP') },
  { ev: unknown, r: { ...unknown.results[0], pos: '8' } },
  { ev: qualifier, r: qualifier.results[0] },
  { ev: cancelled, r: r('1', 100000, 'KRW') },
];
const krw = app.summarizeKrwPayout(fxRows, fx);
assert.deepEqual(JSON.parse(JSON.stringify(krw)), {
  total: { amount: 308184, confirmed: 6, unknown: 1, pendingFx: 1 },
  top10: { amount: 158184, confirmed: 4, unknown: 1, pendingFx: 1 },
});
assert.equal(app.combineKrwPayout([krw, krw]).top10.amount, 316368);
assert.match(app.summaryMoneyCells(krw), /308,184원.*158,184원/);
assert.match(app.summaryMoneyCells(krw), /상금 미확인 1건 · 환산 대기 1건/);
assert.match(app.summaryMoneyCells(app.summarizeKrwPayout([{ ev: kr, r: r('10', 5, 'GBP') }], fx)), /—<small/);
fx['2026-05'].date = '2026-05-29';
app.S.wooriFx = fx;
assert.match(app.prizeFxCells(kr, r('T10', 100, 'JPY')), /fx-detail"><b>950원<\/b><\/td><td[^>]*fx-basis[^>]*>100 JPY = 950.00원<small[^>]*>2026-05-29/);
for (const [ev, row] of [[kr, r('T10', 100, 'KRW')], [kr, r('T10', 100, 'USD', { earningsStatus:'unverified' })], [qualifier, qualifier.results[0]]]) {
  assert.match(app.prizeFxCells(ev, row), /^<td[^>]*fx-detail"><\/td><td[^>]*fx-basis[^>]*><\/td>$/);
}
assert.match(app.prizeFxCells(kr, r('10', 10, 'GBP')), /fx-detail"><span[^>]*>환산 대기<\/span><\/td><td[^>]*fx-basis[^>]*><\/td>/);
assert.match(app.seasonView(), /<th>획득상금<\/th><th>원화 환산<\/th><th>매매기준율<\/th>/);
assert.match(app.seasonView(), /id="resultsXlsx"/);
const [exportSummary, exportResults] = app.playerExportSheets('season');
assert.equal(exportSummary.name, '선수별 시즌 요약');
assert.equal(exportResults.name, '대회별 성적');
assert.equal(exportSummary.rows[0]['총 상금액(KRW)'], 18504800);
assert.equal(exportSummary.rows[0]['TOP 10 상금(KRW)'], 0);
assert.equal(exportSummary.rows[0]['상금 미확인'], 1);
const x = exportResults.rows.find((r) => r.대회 === 'Unrelated Open');
assert.equal(x.획득상금, 3);
assert.equal(x['지급 통화'], 'EUR');
assert.equal(x['원화 환산액(KRW)'], 4800);
assert.equal(x['매매기준율(KRW)'], 1600);
assert.equal(x.고시일, '2026-05-29');
assert.equal(exportResults.rows.find((r) => r.대회 === 'Unverified Result').획득상금, null);
app.S.seasonTour = 'KPGA';
const [filteredSummary, filteredDetails] = app.playerExportSheets('season');
assert.equal(filteredSummary.rows[0]['총 상금액(KRW)'], 18504800);
assert.equal(filteredDetails.rows.length, 1);
assert.equal(filteredDetails.rows[0].투어, 'KPGA');
app.S.seasonTour = 'all';
app.S.sport = 'pentathlon';
const [, pentExport] = app.playerExportSheets('season');
assert.equal(pentExport.rows.length, 2);
assert.ok(!pentExport.cols.includes('원화 환산액(KRW)'));
app.S.sport = 'golf';
const excludedMoney = app.aggregatePayout([
  { ev: kr, r: r('2', 100, 'USD', { earningsSourceStatus: 'mediaCorroborated' }) },
  { ev: kr, r: r('3', 200, 'EUR', { earningsStatus: 'estimated' }) },
  { ev: kr, r: r('4', 300, 'USD', { earningsClass: 'tourEquivalent' }) },
]);
assert.equal(excludedMoney.prizes.size, 0);
assert.equal(excludedMoney.unknown, 3);
const summaryHTML = app.seasonView().split('대회별 성적 <span')[0];
for (const label of ['출전횟수', '1위', '2–5위', '6–10위', '총 상금액', 'TOP 10 상금', '최초고시 매매기준율', '상금 미확인 1건']) {
  assert.ok(summaryHTML.includes(label), `missing summary label: ${label}`);
}
for (const label of ['최근 대회', '컷탈락', '최고순위', 'USD(해외)', 'EUR(유럽)', '기타 상금', '기타 보너스']) {
  assert.ok(!summaryHTML.includes(label), `unexpected summary label: ${label}`);
}
app.S.sport = 'pentathlon';
const pentSummary = app.seasonView().split('대회별 성적 <span')[0];
assert.ok(!pentSummary.includes('TOP 10 상금'));
app.S.sport = 'golf';
const base = JSON.parse(fs.readFileSync(new URL('../data/season.json', import.meta.url), 'utf8'));
app.S.season = base;
const actual = app.seasonRows();
assert.equal(actual.filter(({ ev, r }) => app.eventKey(ev) === '2026-maekyung-open' && r.playerId === 'lee-junghwan').length, 1);
assert.equal(actual.filter(({ ev, r }) => app.eventKey(ev) === '2026-korea-open' && r.playerId === 'lee-junghwan').length, 1);
const verifiedFx = JSON.parse(fs.readFileSync(new URL('../data/woori-fx.json', import.meta.url), 'utf8')).months;
assert.equal(verifiedFx['2026-10'].date, '2026-10-30');
assert.equal(verifiedFx['2026-11'].rates.USD.rate, 1336.5);
assert.equal(app.summarizeKrwPayout(actual.filter(({ ev }) => verifiedFx[(ev.end || ev.start || '').slice(0, 7)]), verifiedFx).total.pendingFx, 0);
const players = JSON.parse(fs.readFileSync(new URL('../data/players.json', import.meta.url), 'utf8')).players;
app.S.players = players;
const [realSummary, realDetails] = app.playerExportSheets('season');
const davidAhn = realSummary.rows.find((r) => r.선수 === '안해천');
assert.deepEqual([davidAhn.출전횟수, davidAhn['1위'], davidAhn['총 상금액(KRW)'], davidAhn['TOP 10 상금(KRW)']], [7, 1, 51699394, 50892728]);
assert.equal(realDetails.rows.filter((r) => r.선수.startsWith('안해천') && r.투어 === 'KPGA 2부').length, 5);
const winner = realDetails.rows.find((r) => r.선수 === '안해천' && r.순위 === '1');
assert.equal(winner.획득상금, 40000000);
assert.equal(winner['원화 환산액(KRW)'], null);
assert.match(realDetails.rows.find((r) => r.대회 === 'LIV Golf Singapore')['참고액(합계 제외)'], /2250000 USD/);

for (const p of players.filter((p) => p.sport === 'golf')) {
  const b = app.summarizeKrwPayout(actual.filter(({r}) => r.playerId === p.id), verifiedFx);
  console.log(p.name, Math.round(b.total.amount), Math.round(b.top10.amount), b.total.unknown, b.top10.unknown);
}
console.log('WFG audit UI: passed');
