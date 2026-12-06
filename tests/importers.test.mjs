import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseInboxText, parseStatementCsv, merchantFromNarration, readCsv } from '../www/js/importers.js';
import { parseSms } from '../www/js/parser.js';
import { prettifyMerchant } from '../www/js/parser.js';

test('iPhone inbox file: @@ date markers, multi-line bodies', () => {
  const file = [
    '@@ 2026-12-07T21:14:09+05:30',
    'Sent Rs.120.00',
    'From HDFC Bank A/C *1234',
    'To BLINKIT',
    'On 07/12/26',
    '@@ 2026-12-06T09:02:00+05:30',
    'INR 299.00 spent on HDFC Bank Card XX5678 at SWIGGY on 2026-12-06.',
    '',
  ].join('\r\n');
  const msgs = parseInboxText(file);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].date, Date.parse('2026-12-07T21:14:09+05:30'));
  const t = parseSms(msgs[0].body, msgs[0].date);
  assert.equal(t.amount, 120);
  assert.equal(t.merchant, 'Blinkit');
});

test('iPhone inbox file: friendly date format and plain text fallback', () => {
  const [m] = parseInboxText('@@ 7 Dec 2026 at 9:14 PM\nRs.50 debited from A/c XX1 to VPA chai@ybl');
  const d = new Date(m.date);
  assert.deepEqual([d.getDate(), d.getHours(), d.getMinutes()], [7, 21, 14]);
  assert.equal(parseInboxText('first sms\n\nsecond sms').length, 2);
});

test('narration merchant extraction across banks', () => {
  const cases = [
    ['UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000001-434512345678-Payment', 'Zomato'],
    ['TO TRANSFER-UPI/DR/434512345678/ZEPTO/YESB/zepto@ybl/Payment--', 'Zepto'],
    ['UPI/434512345678/Payment from Ph/spotify@hdfcbank/HDFC BANK', 'Spotify'],
    ['UPI/P2M/434512345678/UBER INDIA SYSTEMS/HDFC BANK', 'Uber Systems'],
    ['POS 416021XXXXXX1234 STARBUCKS COFFEE', 'Starbucks Coffee'],
    ['NEFT CR-SBIN0001234-PAPA SHARMA-SALARY', 'Papa Sharma'],
    ['ATW-416021XXXXXX1234-S1ANBG01-BANGALORE', 'Atm Cash'],
  ];
  for (const [n, want] of cases) assert.equal(prettifyMerchant(merchantFromNarration(n).name), want, n);
});

test('HDFC-style statement: withdrawal / deposit columns with a preamble', () => {
  const csv = `HDFC BANK Ltd.,,,,,,
Statement of account,,,,,,
Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
05/12/26,UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000001-434512345678-Payment,0000434512345678,05/12/26,450.00,,"12,550.00"
01/12/26,NEFT CR-SBIN0001234-PAPA SHARMA-POCKET MONEY,N335,01/12/26,,"15,000.00","13,000.00"
,,,,,,
`;
  const { txns, skipped } = parseStatementCsv(csv);
  assert.equal(txns.length, 2);
  assert.equal(skipped, 0);
  assert.deepEqual([txns[0].amount, txns[0].type, txns[0].merchant, txns[0].mode], [450, 'debit', 'Zomato', 'upi']);
  assert.deepEqual([txns[1].amount, txns[1].type], [15000, 'credit']);
  assert.equal(new Date(txns[0].date).getDate(), 5);
});

test('single amount column with Dr/Cr', () => {
  const csv = 'Txn Date,Description,Amount,Dr/Cr\n07 Dec 2026,UPI/P2M/434512345678/BLINKIT/YESB,"1,250.50",DR\n06 Dec 2026,UPI/P2A/1/RAHUL K/SBIN,200,CR\n';
  const { txns } = parseStatementCsv(csv);
  assert.deepEqual(txns.map(t => [t.amount, t.type, t.merchant]), [[1250.5, 'debit', 'Blinkit'], [200, 'credit', 'Rahul K']]);
});

test('missing header is reported', () => {
  assert.match(parseStatementCsv('a,b\n1,2').error, /header/);
});

test('CSV reader handles quotes and embedded commas/newlines', () => {
  assert.deepEqual(readCsv('a,"b,c","d ""e""\nf"\r\n1,2,3'), [['a', 'b,c', 'd "e"\nf'], ['1', '2', '3']]);
});
