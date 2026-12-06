// Turns Indian bank / UPI transaction SMS into structured transactions.
// Pure functions, no DOM: also runs under Node for tests.

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

// Messages that mention money but are not a completed transaction.
const NOISE = [
  /\b(otp|one[- ]time password|verification code|passcode)\b/i,
  /\b(declined|failed|unsuccessful|could not be processed|has not been|was not)\b/i,
  /\b(will be debited|to be debited|is due|due on|due date|payment due|min(imum)? (amt|amount) due|total due|statement (is|for)|bill (is )?generated)\b/i,
  /\b(requested|request of|collect request|is requesting)\b/i,
  /\b(offer|cashback upto|win|congratulations|pre-approved|apply now|loan of)\b/i,
];

const DEBIT_WORDS = /\b(debited|debit|spent|paid|sent|withdrawn|withdrawal|purchase|purchased|charged|used|using|deducted|dr\.?|txn of|transaction of|payment of|transferred)\b/i;
const CREDIT_WORDS = /\b(credited|received|deposited|refund(ed)?|cr\.?|reversed|cashback of)\b/i;
const MANDATE_WORDS = /\b(mandate|e-?mandate|auto-?pay|autodebit|auto debit|standing instruction|nach|ecs|recurring|subscription|si (txn|debit))\b/i;

const AMOUNT_RE = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;

function toNumber(s) { return parseFloat(String(s).replace(/,/g, '')); }

export function extractAmount(text) {
  const candidates = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const before = text.slice(Math.max(0, m.index - 22), m.index).toLowerCase();
    const isBalance = /(bal|balance|limit|avl|available|outstanding)[^a-z]*[:.]?\s*$/.test(before) || /bal(ance)?\s*(is|:)?\s*$/.test(before);
    candidates.push({ value: toNumber(m[1]), isBalance });
  }
  const real = candidates.filter(c => !c.isBalance && c.value > 0);
  if (real.length) return real[0].value;
  // SBI style: "debited by 250.0" (no currency marker)
  const m = text.match(/\b(?:debited|credited) (?:by|with|for)\s+([\d,]+(?:\.\d{1,2})?)/i);
  return m ? toNumber(m[1]) : null;
}

export function extractType(text) {
  const c = text.search(CREDIT_WORDS);
  let d = text.search(DEBIT_WORDS);
  // HDFC card format: "Txn Rs.385.00 On HDFC Bank Card 9012 At CHAI POINT ..."
  if (d === -1 && c === -1 && /^txn\b/i.test(text)) d = 0;
  if (d === -1 && c === -1) return null;
  if (d === -1) return 'credit';
  if (c === -1) return 'debit';
  return d < c ? 'debit' : 'credit';
}

function yearFrom(y) { const n = parseInt(y, 10); return n < 100 ? 2000 + n : n; }

export function extractDate(text) {
  let m;
  // 2026-12-05
  if ((m = text.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/))) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  // 05-Dec-26, 05 Dec 2026, 05Dec26
  if ((m = text.match(/\b(\d{1,2})[- ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ,]?(\d{2,4})\b/i)))
    return new Date(yearFrom(m[3]), MONTHS[m[2].toLowerCase()], +m[1]).getTime();
  // 05-12-26, 05/12/2026, 05.12.26
  if ((m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/))) {
    const day = +m[1], mon = +m[2];
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) return new Date(yearFrom(m[3]), mon - 1, day).getTime();
  }
  return null;
}

export function extractAccount(text) {
  const ACCT = new RegExp('\\b(?:a/c|ac|acct|account|card)(?:\\s*(?:no\\.?|number|ending(?: with)?))?[\\s:.*x#-]*?[x*]*(\\d{3,6})\\b', 'i');
  const m = text.match(ACCT);
  return m ? m[1].slice(-4) : null;
}

function extractMode(text) {
  if (MANDATE_WORDS.test(text)) return 'mandate';
  if (/\b(upi|vpa)\b|@[a-z]+/i.test(text)) return 'upi';
  if (/\b(card|pos|swipe)\b/i.test(text)) return 'card';
  if (/\b(atm|cash withdrawal)\b/i.test(text)) return 'atm';
  if (/\b(neft|imps|rtgs|net ?banking)\b/i.test(text)) return 'netbanking';
  return 'other';
}

const STOP = '(?=\\s+(?:on|via|using|ref|refno|reference|txn|upi|for|from|by|avl|avbl|bal|is|has|at|dated|thru|through|in|not|w\\.e\\.f|umrn|-)\\b|\\s*[,;(?!]|\\s*[.:/](?=\\s|$)|\\s*$)';
const NAME = "([A-Za-z0-9][A-Za-z0-9 &'_.@*\\-]{1,45}?)";
const NOT_MERCHANT = /^(a\/?c|ac|acct|account|your|you|the|beneficiary|bank|card|xx|\*|\d+$)/i;

const MERCHANT_PATTERNS = [
  { re: new RegExp(`\\b(?:vpa|upi id)\\s+([\\w.\\-]+@[\\w]+)`, 'i'), types: ['debit', 'credit'] },
  { re: new RegExp(`\\bupi\\/p2[am]\\/\\d+\\/${NAME}${STOP}`, 'i'), types: ['debit', 'credit'] },
  { re: new RegExp(`\\btrf to\\s+${NAME}${STOP}`, 'i'), types: ['debit'] },
  { re: new RegExp(`;\\s*${NAME}\\s+credited`, 'i'), types: ['debit'] },
  { re: new RegExp(`\\bat\\s+${NAME}${STOP}`, 'i'), types: ['debit'] },
  { re: new RegExp(`\\bto\\s+${NAME}${STOP}`, 'i'), types: ['debit'] },
  { re: new RegExp(`\\b(?:towards|for)\\s+${NAME}${STOP}`, 'i'), types: ['debit'] },
  { re: new RegExp(`\\binfo[:\\s-]+(?:upi\\/(?:p2[am]\\/)?\\d+\\/)?${NAME}${STOP}`, 'i'), types: ['debit', 'credit'] },
  { re: new RegExp(`\\b(?:from|by)\\s+${NAME}${STOP}`, 'i'), types: ['credit'] },
];

function cleanName(s) {
  return s.replace(/\s+/g, ' ').replace(/[.\-_*\s]+$/, '').trim();
}

export function extractMerchant(text, type) {
  for (const { re, types } of MERCHANT_PATTERNS) {
    if (!types.includes(type)) continue;
    const m = text.match(re);
    if (!m) continue;
    const name = cleanName(m[1]);
    if (!name || NOT_MERCHANT.test(name) || /^(rs|inr)\b/i.test(name)) continue;
    return name;
  }
  return null;
}

/** "zomato-order@ptybl" -> "Zomato Order"; "SWIGGY BANGALORE" -> "Swiggy Bangalore" */
export function prettifyMerchant(raw) {
  if (!raw) return 'Unknown';
  let s = raw.includes('@') ? raw.split('@')[0] : raw;
  s = s.replace(/[._\-]+/g, ' ').replace(/\b(pvt|ltd|private|limited|india|in|payu|razorpay|rzp|paytm|cashfree|billdesk|order|orders)\b/gi, ' ');
  if (/^\d{6,}$/.test(s.trim())) return `UPI ${s.trim().slice(-4)}`;
  s = s.replace(/\s+/g, ' ').trim() || raw;
  return s.toLowerCase().replace(/\b[a-z]/g, ch => ch.toUpperCase());
}

/** Stable key for grouping a merchant across messages. */
export function merchantKey(raw) {
  return prettifyMerchant(raw).toLowerCase()
    .replace(/\b(bangalore|bengaluru|mumbai|delhi|pune|chennai|hyderabad|kolkata|noida|gurgaon|gurugram)\b/g, '')
    .replace(/\s+/g, ' ').trim();
}

export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

/**
 * Parse one SMS. Returns null when it is not a completed transaction.
 * @param {string} body
 * @param {number} [receivedAt] epoch ms the SMS arrived (preferred over the date in the text)
 */
export function parseSms(body, receivedAt) {
  if (!body) return null;
  const text = body.replace(/\s+/g, ' ').trim();
  if (NOISE.some(re => re.test(text))) return null;
  const type = extractType(text);
  if (!type) return null;
  const amount = extractAmount(text);
  if (!amount || amount <= 0 || amount > 10_000_000) return null;
  // Must look like it is from a bank, wallet or card.
  if (!/(a\/c|acct|account|card|upi|vpa|bank|wallet|ref|txn|imps|neft)/i.test(text)) return null;

  const rawMerchant = extractMerchant(text, type);
  const date = receivedAt || extractDate(text) || Date.now();
  const vpa = (text.match(/[\w.\-]+@[a-z]+/i) || [])[0] || '';
  return {
    id: hash(text + '|' + new Date(date).toDateString()),
    date,
    amount,
    type,
    mode: extractMode(text),
    account: extractAccount(text),
    merchant: rawMerchant ? prettifyMerchant(rawMerchant) : (type === 'credit' ? 'Money received' : 'Unknown'),
    merchantKey: rawMerchant ? merchantKey(rawMerchant) : '',
    vpa,
    raw: text,
  };
}

/** Split pasted text into separate messages (blank-line separated, or one per line). */
export function splitMessages(blob) {
  const parts = blob.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  if (parts.length > 1) return parts;
  return blob.split(/\n/).map(s => s.trim()).filter(Boolean);
}

/** Parse an "SMS Backup & Restore" XML export. */
export function parseSmsBackupXml(xml) {
  const out = [];
  const re = /<sms\b([^>]*)\/?>/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = {};
    for (const a of m[1].matchAll(/(\w+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    if (attrs.type && attrs.type !== '1') continue; // inbox only
    const body = (attrs.body || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#10;/g, ' ');
    out.push({ body, date: attrs.date ? +attrs.date : undefined, address: attrs.address });
  }
  return out;
}
