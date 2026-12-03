import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const output = new URL('../data/woori-fx.json', import.meta.url);
export const queryPage = 'https://spot.wooribank.com/pot/Dream?withyou=FXXRT0011';
export const dayUrl = (iso) => 'https://spot.wooribank.com/pot/jcc?withyou=FXXRT0011&__ID=c008329&NTC_DIS=B&BAS_DT=' + iso.replaceAll('-', '');
const units100 = new Set(['JPY', 'IDR', 'VND', 'KHR']);
const plain = (html) => html.replace(/<[^>]*>/g, '').trim();

export function parseWooriDay(html, iso) {
  const dotted = iso.replaceAll('-', '.');
  if (!html.includes('일별환율 조회결과') || !/매매<br\s*\/?\s*>기준율/.test(html)
      || !html.match(/조회기준일\s*:\s*<\/dt>\s*<dd>([\d.]+)/)?.[1]?.startsWith(dotted)) {
    throw new Error(`Unexpected Woori daily quote response for ${iso}`);
  }
  const announcedAt = html.match(/고시기준일시\s*:\s*<\/dt>\s*<dd>([\d.]+\s+[\d:]+)/)?.[1]?.trim();
  if (!announcedAt && html.includes('당일의 환율이 고시되지 않았습니다.')) return null;
  if (!announcedAt?.startsWith(dotted + ' ')) throw new Error(`Quote timestamp does not match ${iso}`);
  const rates = {};
  for (const [, row] of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    // The official markup may end a <td> with </th>.
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(([, inner]) => plain(inner));
    if (cells.length !== 11 || !/^[A-Z]{3}$/.test(cells[0]) || !/^[\d,.]+$/.test(cells[8])) continue;
    const code = cells[0];
    const rate = Number(cells[8].replaceAll(',', ''));
    if (rate > 0) rates[code] = { rate, unit: units100.has(code) ? 100 : 1 };
  }
  if (!rates.USD || !rates.EUR) throw new Error(`Missing core Woori quote for ${iso}`);
  return { date: iso, announcedAt, source: dayUrl(iso), rates };
}

export async function lastWooriDay(month, get = fetch) {
  const [y, m] = month.split('-').map(Number);
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) throw new Error('Invalid month');
  const day = new Date(Date.UTC(y, m, 0));
  while (day.toISOString().startsWith(month + '-')) {
    const date = day.toISOString().slice(0, 10);
    const response = await get(dayUrl(date), { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Woori HTTP ${response.status} for ${date}`);
    const quote = parseWooriDay(await response.text(), date);
    if (quote) return quote;
    day.setUTCDate(day.getUTCDate() - 1);
  }
  throw new Error(`No Woori quote in ${month}`);
}

async function main() {
  const season = JSON.parse(fs.readFileSync(new URL('../data/season.json', import.meta.url), 'utf8'));
  const current = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).format();
  const snapshot = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : { source: queryPage, bank: '우리은행', basis: '월 마지막 영업일 최초고시 매매기준율', months: {} };
  const seasonMonths = Array.from({ length: 12 }, (_, i) => `${season.year}-${String(i + 1).padStart(2, '0')}`);
  const [currentYear, currentMonth] = current.split('-').map(Number);
  const lastClosedMonth = new Date(Date.UTC(currentYear, currentMonth - 2, 1)).toISOString().slice(0, 7);
  const needed = [...new Set([...seasonMonths, lastClosedMonth])].filter((month) => month < current && !snapshot.months[month]);
  const result = await Promise.allSettled(needed.map(async (month) => [month, await lastWooriDay(month)]));
  let newCount = 0;
  result.forEach((r, i) => {
    if (r.status === 'fulfilled') {
      snapshot.months[r.value[0]] = r.value[1];
      newCount++;
    } else {
      console.error(needed[i], String(r.reason));
      process.exitCode = 1;
    }
  });
  if (newCount) {
    snapshot.months = Object.fromEntries(Object.entries(snapshot.months).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(output, JSON.stringify(snapshot, null, 2) + '\n');
  }
  console.log(`Verified Woori FX: ${newCount}/${needed.length} newly requested months`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
