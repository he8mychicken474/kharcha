import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSms, parseSmsBackupXml } from '../www/js/parser.js';
import { categorize } from '../www/js/categories.js';

const cases = [
  { name: 'HDFC UPI to merchant VPA',
    sms: 'Rs.450.00 debited from A/c XX1234 on 05-12-26 to VPA zomato@hdfcbank (UPI Ref No 434512345678). Not you? Call 18002586161',
    want: { amount: 450, type: 'debit', merchant: 'Zomato', account: '1234', mode: 'upi', cat: 'food' } },
  { name: 'HDFC "Sent" format',
    sms: 'Sent Rs.120.00\nFrom HDFC Bank A/C *1234\nTo BLINKIT\nOn 05/12/26\nRef 434512345678\nNot You?\nCall 18002586161/SMS BLOCK UPI to 7308080808',
    want: { amount: 120, type: 'debit', merchant: 'Blinkit', cat: 'groceries' } },
  { name: 'Card spend',
    sms: 'INR 299.00 spent on HDFC Bank Card XX5678 at SWIGGY on 2026-12-05:21:14:09. Avl Lmt: INR 45,000.00. Not you? Call 18002586161',
    want: { amount: 299, type: 'debit', merchant: 'Swiggy', account: '5678', mode: 'card', cat: 'food' } },
  { name: 'SBI UPI (no currency marker)',
    sms: 'Dear UPI user A/C X1234 debited by 250.0 on date 05Dec26 trf to ZEPTO MARKETPLACE Refno 434512345678. If not u? call 1800111109. -SBI',
    want: { amount: 250, type: 'debit', merchant: 'Zepto Marketplace', cat: 'groceries' } },
  { name: 'ICICI semicolon format',
    sms: 'ICICI Bank Acct XX123 debited for Rs 649.00 on 05-Dec-26; NETFLIX credited. UPI:434512345678. Call 18002662 for dispute. SMS BLOCK 123 to 9215676766.',
    want: { amount: 649, type: 'debit', merchant: 'Netflix', cat: 'subscriptions' } },
  { name: 'Axis P2M',
    sms: 'INR 312.00 debited\nA/c no. XX1234\n05-12-26, 10:15:30\nUPI/P2M/434512345678/UBER INDIA\nNot you? SMS BLOCK 1234 to 919951860002\nAxis Bank',
    want: { amount: 312, type: 'debit', merchant: 'Uber', cat: 'transport' } },
  { name: 'Kotak P2P to a friend',
    sms: 'Sent Rs.200.00 from Kotak Bank AC X1234 to rahul.k@okaxis on 05-12-26.UPI Ref 434512345678. Not you, kotak.com/fraud',
    want: { amount: 200, type: 'debit', merchant: 'Rahul K', cat: 'transfers' } },
  { name: 'Credit from parent',
    sms: 'Rs.5000.00 credited to your A/c XX1234 by VPA dad.sharma@oksbi on 01-12-26 (UPI Ref No 434512345678). Avl bal Rs 8,240.50',
    want: { amount: 5000, type: 'credit' } },
  { name: 'e-mandate debit',
    sms: 'Your A/c XX1234 has been debited with INR 119.00 towards SPOTIFY for e-mandate UMRN HDFC7021807230034209 on 05-12-26.',
    want: { amount: 119, type: 'debit', merchant: 'Spotify', mode: 'mandate', cat: 'subscriptions' } },
  { name: 'Credit card "thank you for using"',
    sms: 'Thank you for using your Kotak Credit Card XX4321 for Rs 520.00 at STARBUCKS COFFEE on 06-Dec-2026. Avl limit Rs 39,480.',
    want: { amount: 520, type: 'debit', merchant: 'Starbucks Coffee', cat: 'dining' } },
  { name: 'HDFC "Txn ... At" card format',
    sms: 'Txn Rs.385.00 On HDFC Bank Card 9012 At CHAI POINT by UPI 434598761234 On 07-12',
    want: { amount: 385, type: 'debit', merchant: 'Chai Point', account: '9012', cat: 'dining' } },
  { name: 'Pub card spend',
    sms: 'Rs.1,850.00 spent on your SBI Credit Card ending 9876 at TOIT BREWPUB on 06/12/26. Trxn. not done by you? Report at https://sbicard.com/Dispute',
    want: { amount: 1850, type: 'debit', merchant: 'Toit Brewpub', cat: 'nightlife' } },
];

for (const c of cases) {
  test(c.name, () => {
    const t = parseSms(c.sms);
    assert.ok(t, 'should parse');
    for (const k of ['amount', 'type', 'merchant', 'account', 'mode']) {
      if (c.want[k] !== undefined) assert.equal(t[k], c.want[k], k);
    }
    if (c.want.cat) assert.equal(categorize(t.merchantKey, t.vpa), c.want.cat, 'category');
  });
}

const ignored = [
  '123456 is your OTP for txn of Rs 499.00 at AMAZON. Do not share it with anyone.',
  'Your UPI mandate for Rs 149.00 to NETFLIX will be debited on 10-12-26.',
  'Your HDFC Bank Credit Card statement is generated. Total due Rs 4,200. Min amt due Rs 210. Due date 25-12-26.',
  'Txn of Rs 300.00 at ZOMATO declined due to insufficient balance.',
  'rahul@ybl is requesting Rs 250.00 from you. Approve on your UPI app.',
  'Get a pre-approved loan of Rs 2,00,000 instantly! Apply now.',
];
for (const sms of ignored) test(`ignores: ${sms.slice(0, 40)}`, () => assert.equal(parseSms(sms), null));

test('date comes from the text when no timestamp is given', () => {
  const t = parseSms('INR 299.00 spent on HDFC Bank Card XX5678 at SWIGGY on 2026-11-03:21:14:09.');
  const d = new Date(t.date);
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 10, 3]);
});

test('user rule overrides keywords', () => {
  assert.equal(categorize('canteen h4', '', { 'canteen h4': 'food' }), 'food');
});

test('SMS Backup & Restore XML', () => {
  const xml = `<?xml version='1.0'?><smses count="2"><sms protocol="0" address="VM-HDFCBK" date="1764950400000" type="1" body="Rs.99.00 debited from A/c XX1234 to VPA spotify@hdfcbank (UPI Ref No 1)" /><sms address="Mom" date="1" type="2" body="ok" /></smses>`;
  const msgs = parseSmsBackupXml(xml);
  assert.equal(msgs.length, 1);
  assert.equal(parseSms(msgs[0].body, msgs[0].date).amount, 99);
});
