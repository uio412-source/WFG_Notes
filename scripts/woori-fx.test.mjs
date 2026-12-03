import assert from 'node:assert/strict';
import { lastWooriDay, parseWooriDay } from './woori-fx.mjs';

const row = (code, rate) => '<tr><td><a>' + code + '</a></th>' +
  ['통화', '1', '2', '3', '4%', '5', '6%', rate, '7', '8'].map((v) => '<td>' + v + '</td>').join('') + '</tr>';
const head = (day) => '<caption>일별환율 조회결과</caption><th>매매<br/>기준율</th><dt>조회기준일 :</dt><dd>' + day + '</dd>';
const holiday = head('2026.10.31') + '당일의 환율이 고시되지 않았습니다.';
const workday = head('2026.10.30') + '<dt>고시기준일시 :</dt><dd>2026.10.30 08:46:37</dd>' +
  row('USD', '1,338.40') + row('EUR', '1,497.47') + row('JPY', '869.11');
assert.equal(parseWooriDay(holiday, '2026-10-31'), null);
assert.throws(() => parseWooriDay(holiday, '2026-10-30'));
assert.throws(() => parseWooriDay('<html>Temporary error</html>', '2026-10-31'));
const visited = [];
const quote = await lastWooriDay('2026-10', async (raw) => {
  const url = new URL(raw);
  assert.equal(url.searchParams.get('NTC_DIS'), 'B');
  const date = url.searchParams.get('BAS_DT');
  visited.push(date);
  return new Response(date === '20261031' ? holiday : workday);
});
assert.deepEqual(visited, ['20261031', '20261030']);
assert.equal(quote.date, '2026-10-30');
assert.deepEqual(quote.rates.USD, { rate: 1338.4, unit: 1 });
assert.deepEqual(quote.rates.JPY, { rate: 869.11, unit: 100 });
let attempts = 0;
await assert.rejects(lastWooriDay('2026-10', async () => {
  attempts++;
  return new Response('', { status: 503 });
}), /503/);
assert.equal(attempts, 1);
console.log('Woori monthly FX: earliest publication, business-day fallback, units, and failure handling passed.');
