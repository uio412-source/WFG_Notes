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
    isUpcoming, isDone, stateLabel, upcomingView, seasonView, summarizePlacements, summaryMoneyCells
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
const moneyCols = app.summaryMoneyCells({
  prizes: new Map([['KRW', 18500000], ['USD', 52.23], ['EUR', 3.14], ['JPY', 25000]]),
  bonus: new Map([['USD', 4300], ['EUR', 500]]), unknown: 1,
}, true, true);
const cellStrings = [...moneyCols.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
assert.deepEqual(cellStrings, ['18,500,000원', '$52.23', '€3.14', '¥25,000', '$4,300', '€500']);
const excludedMoney = app.aggregatePayout([
  { ev: kr, r: r('2', 100, 'USD', { earningsSourceStatus: 'mediaCorroborated' }) },
  { ev: kr, r: r('3', 200, 'EUR', { earningsStatus: 'estimated' }) },
  { ev: kr, r: r('4', 300, 'USD', { earningsClass: 'tourEquivalent' }) },
]);
assert.equal(excludedMoney.prizes.size, 0);
assert.equal(excludedMoney.unknown, 3);
const summaryHTML = app.seasonView().split('대회별 성적 <span')[0];
for (const label of ['출전횟수', '1위', '2–5위', '6–10위', 'KRW(국내)', 'USD(해외)', 'EUR(유럽)', '보너스(USD)', '상금 미확인 1건']) {
  assert.ok(summaryHTML.includes(label), `missing summary label: ${label}`);
}
for (const label of ['최근 대회', '컷탈락', '최고순위', 'KRW 환산', '기타 상금', '기타 보너스']) {
  assert.ok(!summaryHTML.includes(label), `unexpected summary label: ${label}`);
}
app.S.sport = 'pentathlon';
const pentSummary = app.seasonView().split('대회별 성적 <span')[0];
assert.ok(!pentSummary.includes('보너스(USD)'));
app.S.sport = 'golf';
const base = JSON.parse(fs.readFileSync(new URL('../data/season.json', import.meta.url), 'utf8'));
app.S.season = base;
const actual = app.seasonRows();
assert.equal(actual.filter(({ ev, r }) => app.eventKey(ev) === '2026-maekyung-open' && r.playerId === 'lee-junghwan').length, 1);
assert.equal(actual.filter(({ ev, r }) => app.eventKey(ev) === '2026-korea-open' && r.playerId === 'lee-junghwan').length, 1);
console.log('WFG audit UI: passed');
