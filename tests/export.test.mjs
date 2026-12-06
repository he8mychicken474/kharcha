import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analysisCsv } from '../www/js/export.js';
import { parseSms } from '../www/js/parser.js';
import { categorize } from '../www/js/categories.js';

const NOW = new Date(2026, 11, 7, 20).getTime();
const mk = (sms, date) => { const t = parseSms(sms, date); return { ...t, category: t.type === 'credit' ? 'income' : categorize(t.merchantKey, t.vpa) }; };
const txns = [
  mk('Rs.450.00 debited from A/c XX1234 on 05-12-26 to VPA zomato@hdfcbank (UPI Ref No 434512345678).', new Date(2026, 11, 5, 22, 10).getTime()),
  mk('Sent Rs.200.00 from Kotak Bank AC X1234 to rahul.k@okaxis on 05-12-26.UPI Ref 434512345678.', new Date(2026, 11, 5, 13, 0).getTime()),
  mk('Rs.5000.00 credited to your A/c XX1234 by VPA dad.sharma@oksbi on 01-12-26 (UPI Ref No 1)', new Date(2026, 11, 1, 9, 0).getTime()),
  mk('Rs.120.00 debited from A/c XX1234 to VPA blinkit@hdfcbank, Zepto, groceries (UPI Ref No 1)', new Date(2026, 1, 3, 9, 0).getTime()),
];

test('CSV has a header, hides people and private fields', () => {
  const { csv, count } = analysisCsv(txns, { months: 0, hidePeople: true, now: NOW });
  const lines = csv.split('\n');
  assert.equal(count, 4);
  assert.equal(lines[0], 'date,time,month,weekday,type,amount,category,merchant,mode,counted');
  assert.match(csv, /2026-12-05,22:10,2026-12,Sat,debit,450,Food delivery,Zomato,upi,yes/);
  assert.match(csv, /Money in,Person 1,/);
  assert.match(csv, /Sent to people,Person 2,/);
  assert.doesNotMatch(csv, /rahul|sharma|1234|@|UPI Ref/i);
});

test('range filter keeps only recent months', () => {
  assert.equal(analysisCsv(txns, { months: 3, now: NOW }).count, 3);
});

test('names shown when not hidden', () => {
  assert.match(analysisCsv(txns, { hidePeople: false, now: NOW }).csv, /Rahul K/);
});
