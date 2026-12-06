// Ways to get transactions in on an iPhone, where apps cannot read SMS:
//  1. The "Kharcha inbox" text file that an iOS Shortcuts automation appends bank SMS to.
//  2. A bank statement exported as CSV.
import { splitMessages, extractDate, prettifyMerchant, merchantKey, hash } from './parser.js';

/**
 * Read the inbox file written by the iOS Shortcut. Each entry is
 *   @@ 2026-12-07T21:14:09+05:30
 *   <message text, possibly several lines>
 * Falls back to blank-line separated messages if there are no @@ markers.
 * @returns {{body: string, date?: number}[]}
 */
export function parseInboxText(text) {
  const clean = text.replace(/\r\n?/g, '\n');
  if (!/^@@ /m.test(clean)) return splitMessages(clean).map(body => ({ body }));
  return clean.split(/^@@ /m).map(chunk => chunk.trim()).filter(Boolean).map(chunk => {
    const nl = chunk.indexOf('\n');
    const head = nl === -1 ? chunk : chunk.slice(0, nl).trim();
    const body = nl === -1 ? '' : chunk.slice(nl + 1).trim();
    const date = parseLooseDate(head);
    return date ? { body, date } : { body: chunk };
  }).filter(m => m.body);
}

/** ISO dates from Shortcuts, plus "7 Dec 2026 at 9:14 PM" style if the user picked another format. */
function parseLooseDate(s) {
  const iso = Date.parse(s);
  if (!Number.isNaN(iso)) return iso;
  const day = extractDate(s);
  if (!day) return null;
  const t = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (!t) return day;
  let h = +t[1];
  if (t[3]) h = (h % 12) + (/pm/i.test(t[3]) ? 12 : 0);
  return day + (h * 60 + +t[2]) * 60000;
}

// ---------- bank statement CSV ----------

/** Minimal RFC 4180 CSV reader (quotes, commas and newlines inside quotes). */
export function readCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}

const col = (header, ...res) => {
  for (const re of res) { const i = header.findIndex(h => re.test(h)); if (i !== -1) return i; }
  return -1;
};
const money = s => { const n = parseFloat(String(s || '').replace(/[₹,\s]|inr|rs\.?/gi, '')); return Number.isFinite(n) ? Math.abs(n) : 0; };

const NOISE_TOKEN = /^((imps|neft|rtgs|upi|ach|nach|mmt)( ?(dr|cr|in|out))?|dr|cr|p2m|p2a|p2p|pos|ecom|to transfer|by transfer|transfer|payment.*|pay to.*|sent using.*|na|null|[a-z]{4}0[a-z0-9]{6}|.*\bbank\b.*|hdfc|icici|sbi|axis|kotak|yes|ybl|ibl|axl|paytm|ok[a-z]+)$/i;

/** "UPI-ZOMATO LTD-zomato@hdfcbank-HDFC0000001-4345…" -> { name: 'ZOMATO LTD', vpa: 'zomato@hdfcbank' } */
export function merchantFromNarration(narration) {
  const text = narration.replace(/\s+/g, ' ').trim();
  const vpa = (text.match(/[\w.\-]+@[a-z]+/i) || [])[0] || '';
  if (/^(atw|atm|nwd|eaw)\b|atm wdl|cash withdrawal/i.test(text)) return { name: 'ATM cash', vpa: '' };
  const cleaned = text.replace(/\b(pos|ecom|vps|ips)\s+\d{4,}x*\d*\s*/i, '').replace(/\b\d{4,}x+\d{2,}\b/gi, '');
  const tokens = cleaned.split(/[\/\-|:]+/).map(t => t.trim()).filter(Boolean);
  const name = tokens.find(t => !t.includes('@') && /[a-z]{3,}/i.test(t) && !NOISE_TOKEN.test(t) && (t.replace(/\D/g, '').length < t.length / 2));
  return { name: name || vpa || text.slice(0, 40), vpa };
}

function modeOf(n) {
  if (/\bupi\b/i.test(n)) return 'upi';
  if (/\b(ach|nach|ecs|mandate|si )\b/i.test(n)) return 'mandate';
  if (/\b(pos|ecom|card)\b/i.test(n)) return 'card';
  if (/\b(atw|atm|nwd)\b/i.test(n)) return 'atm';
  if (/\b(neft|imps|rtgs)\b/i.test(n)) return 'netbanking';
  return 'other';
}

/**
 * Parse a bank statement CSV (HDFC, SBI, ICICI, Axis, Kotak layouts: separate
 * withdrawal/deposit columns, or one amount column with a Dr/Cr column).
 * @returns {{txns: object[], skipped: number, error?: string}}
 */
export function parseStatementCsv(text) {
  const rows = readCsv(text);
  const hi = rows.findIndex(r => r.some(c => /date/i.test(c)) && r.some(c => /narration|description|particulars|details|remarks/i.test(c)));
  if (hi === -1) return { txns: [], skipped: 0, error: 'Could not find the header row (needs Date and Narration/Description columns).' };
  const header = rows[hi].map(h => h.toLowerCase());
  const iDate = col(header, /^(txn|tran|transaction)\.? ?date/, /^date$/, /date/);
  const iDesc = col(header, /narration/, /description/, /particulars/, /details/, /remarks/);
  const iDr = col(header, /withdraw/, /debit/, /^dr\.?$/);
  const iCr = col(header, /deposit/, /credit/, /^cr\.?$/);
  const iAmt = col(header, /^amount/, /amount/);
  const iType = col(header, /dr\s*\/\s*cr/, /^type$/, /cr\/dr/);
  const txns = [];
  let skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    const desc = r[iDesc] || '';
    const date = extractDate(r[iDate] || '');
    let amount = 0, type = null;
    if (iDr !== -1 || iCr !== -1) {
      const dr = money(r[iDr]), cr = money(r[iCr]);
      if (dr > 0) { amount = dr; type = 'debit'; } else if (cr > 0) { amount = cr; type = 'credit'; }
    } else if (iAmt !== -1) {
      amount = money(r[iAmt]);
      const t = (r[iType] || r[iAmt] || '').toLowerCase();
      type = /cr|credit/.test(t) ? 'credit' : 'debit';
    }
    if (!date || !amount || !type || !desc) { skipped++; continue; }
    const { name, vpa } = merchantFromNarration(desc);
    txns.push({
      id: 's' + hash(`${date}|${amount}|${type}|${desc}`),
      date, amount, type, mode: modeOf(desc), account: null,
      merchant: prettifyMerchant(name), merchantKey: merchantKey(name), vpa, raw: desc,
    });
  }
  return { txns, skipped };
}
