// Getting data out of the app: an analysis-friendly CSV, and helpers to share or copy it.
// On Android, file downloads don't work inside the WebView, so files go through the system
// share sheet (Drive, WhatsApp, Gmail, the Claude app...) via the Filesystem + Share plugins.
import { CATEGORY_MAP, INCOME } from './categories.js';
import { monthKey } from './analytics.js';

const pad = n => String(n).padStart(2, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const csvCell = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/**
 * Transactions as CSV for analysis. Leaves out account numbers, UPI IDs and the raw SMS.
 * @param {object[]} txns
 * @param {{months?: number, hidePeople?: boolean, now?: number}} opts
 */
export function analysisCsv(txns, { months = 0, hidePeople = true, now = Date.now() } = {}) {
  let list = [...txns].sort((a, b) => a.date - b.date);
  if (months > 0) {
    const d = new Date(now);
    const from = new Date(d.getFullYear(), d.getMonth() - (months - 1), 1).getTime();
    list = list.filter(t => t.date >= from);
  }
  const people = new Map();
  const rows = [['date', 'time', 'month', 'weekday', 'type', 'amount', 'category', 'merchant', 'mode', 'counted']];
  for (const t of list) {
    const d = new Date(t.date);
    let merchant = t.merchant;
    if (hidePeople && (t.category === 'transfers' || t.type === 'credit')) {
      const key = t.merchantKey || t.merchant;
      if (!people.has(key)) people.set(key, `Person ${people.size + 1}`);
      merchant = people.get(key);
    }
    const cat = t.category === 'income' ? INCOME : CATEGORY_MAP[t.category] || CATEGORY_MAP.other;
    rows.push([
      `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
      d.getHours() || d.getMinutes() ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '',
      monthKey(t.date), DAYS[d.getDay()], t.type, t.amount, cat.name, merchant, t.mode, t.ignored ? 'no' : 'yes',
    ]);
  }
  return { csv: rows.map(r => r.map(csvCell).join(',')).join('\n'), count: list.length };
}

/** Budgets as readable lines, to give context alongside the CSV. */
export function budgetSummary(budgets) {
  const lines = Object.entries(budgets).map(([k, v]) => `${k === '__total' ? 'Total' : (CATEGORY_MAP[k]?.name || k)}: ₹${v}`);
  return lines.length ? `Monthly budgets: ${lines.join('; ')}` : 'No budgets set.';
}

const cap = () => globalThis.Capacitor;
const isNative = () => !!(cap() && cap().isNativePlatform && cap().isNativePlatform());
const plugin = name => cap().Plugins?.[name] || cap().registerPlugin(name);

/** Hand a text file to the user: share sheet on Android, share or download in a browser. */
export async function shareFile(filename, text, mime = 'text/plain') {
  if (isNative()) {
    const { uri } = await plugin('Filesystem').writeFile({ path: filename, data: text, directory: 'CACHE', encoding: 'utf8' });
    try {
      await plugin('Share').share({ title: filename, url: uri, dialogTitle: 'Send Kharcha data to…' });
    } catch (e) {
      if (!/cancel/i.test(e?.message || '')) throw e;
    }
    return;
  }
  const file = typeof File !== 'undefined' ? new File([text], filename, { type: mime }) : null;
  if (file && navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: mime })), download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Copy text to the clipboard, with a fallback for WebViews without the async clipboard API. */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall through */ }
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  return ok;
}
