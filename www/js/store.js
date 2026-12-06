// All data stays on the device, in localStorage. Nothing is sent anywhere.
import { categorize } from './categories.js';
import { parseSms } from './parser.js';

const KEY = 'kharcha.v1';

const empty = () => ({ txns: [], budgets: {}, rules: {}, settings: { lastSmsSync: 0 } });

let state = load();
const listeners = new Set();

function load() {
  try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return empty(); }
}
function save() {
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach(fn => fn(state));
}

export const store = {
  get: () => state,
  subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  /** Add parsed transactions, skipping ones already stored. Returns how many were new. */
  addTxns(list, source) {
    const seen = new Set(state.txns.map(t => t.id));
    // A statement row may be a payment already captured from SMS: match on amount, type and day (±1).
    const day = ts => Math.floor((ts + 5.5 * 3600000) / 86400000);
    const sameKey = (t, d) => `${t.type}|${t.amount}|${d}`;
    const fromMessages = new Set();
    if (source === 'statement') for (const t of state.txns) if (t.source !== 'statement') fromMessages.add(sameKey(t, day(t.date)));
    let added = 0, merged = 0;
    for (const t of list) {
      if (!t || seen.has(t.id)) continue;
      if (source === 'statement' && [-1, 0, 1].some(o => fromMessages.has(sameKey(t, day(t.date) + o)))) { merged++; continue; }
      seen.add(t.id);
      state.txns.push({ ...t, source, category: t.category || (t.type === 'credit' ? 'income' : categorize(t.merchantKey, t.vpa, state.rules)) });
      added++;
    }
    state.txns.sort((a, b) => b.date - a.date);
    save();
    this.lastMerged = merged;
    return added;
  },

  /** Parse raw SMS objects ({body, date}) and add the transactions found. */
  importSms(messages, source = 'sms') {
    const parsed = messages.map(m => parseSms(m.body, m.date)).filter(Boolean);
    return { found: parsed.length, added: this.addTxns(parsed, source), scanned: messages.length };
  },

  updateTxn(id, patch) {
    const t = state.txns.find(x => x.id === id);
    if (t) Object.assign(t, patch);
    save();
  },

  /** Recategorise one transaction; optionally remember it for that merchant. */
  setCategory(id, category, remember) {
    const t = state.txns.find(x => x.id === id);
    if (!t) return;
    t.category = category;
    if (remember && t.merchantKey) {
      state.rules[t.merchantKey] = category;
      for (const o of state.txns) if (o.merchantKey === t.merchantKey && o.type === 'debit') o.category = category;
    }
    save();
  },

  deleteTxn(id) { state.txns = state.txns.filter(t => t.id !== id); save(); },

  setBudget(cat, amount) {
    if (amount > 0) state.budgets[cat] = amount; else delete state.budgets[cat];
    save();
  },

  setSetting(k, v) { state.settings[k] = v; save(); },

  clearAll() { state = empty(); save(); },
  clearDemo() { state.txns = state.txns.filter(t => t.source !== 'demo'); save(); },

  exportJson() { return JSON.stringify(state, null, 2); },
  importJson(text) { const d = JSON.parse(text); if (!Array.isArray(d.txns)) throw new Error('Not a Kharcha backup'); state = { ...empty(), ...d }; save(); },
};
