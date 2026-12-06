// Spending maths: monthly totals, comparisons, recurring payments and insights.
import { CATEGORIES, CATEGORY_MAP } from './categories.js';

export const monthKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
export const monthLabel = (key, short = false) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', short ? { month: 'short' } : { month: 'long', year: 'numeric' });
};
export const shiftMonth = (key, delta) => {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1).getTime());
};
export const daysInMonth = key => { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); };

export const isSpend = t => t.type === 'debit' && !t.ignored;
export const isIncome = t => t.type === 'credit' && !t.ignored;

export function inMonth(txns, key) { return txns.filter(t => monthKey(t.date) === key); }

export function totals(txns) {
  let spend = 0, income = 0;
  for (const t of txns) { if (isSpend(t)) spend += t.amount; else if (isIncome(t)) income += t.amount; }
  return { spend, income, net: income - spend };
}

export function byCategory(txns) {
  const out = Object.fromEntries(CATEGORIES.map(c => [c.id, { total: 0, count: 0 }]));
  for (const t of txns) {
    if (!isSpend(t)) continue;
    const c = out[t.category] || out.other;
    c.total += t.amount; c.count++;
  }
  return out;
}

export function topMerchants(txns, n = 6) {
  const m = new Map();
  for (const t of txns) {
    if (!isSpend(t)) continue;
    const k = t.merchantKey || t.merchant;
    const e = m.get(k) || { name: t.merchant, category: t.category, total: 0, count: 0 };
    e.total += t.amount; e.count++;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.total - a.total).slice(0, n);
}

/** Daily cumulative spend for a month, for the pace chart. */
export function dailyCumulative(txns, key) {
  const days = daysInMonth(key);
  const daily = new Array(days).fill(0);
  for (const t of txns) if (isSpend(t) && monthKey(t.date) === key) daily[new Date(t.date).getDate() - 1] += t.amount;
  let run = 0;
  return daily.map(v => (run += v));
}

export function monthsWithData(txns) {
  return [...new Set(txns.map(t => monthKey(t.date)))].sort();
}

/** Month-so-far cutoff: for the running month, compare only up to today's day of month. */
export function cutoffDay(key, today = Date.now()) {
  return monthKey(today) === key ? new Date(today).getDate() : null;
}
const upTo = (list, day) => day ? list.filter(t => new Date(t.date).getDate() <= day) : list;

/**
 * Compare a month with the previous one and with the average of the 3 before it.
 * With `day`, earlier months only count their first `day` days (fair for a month in progress).
 */
export function compareMonths(txns, key, day = null) {
  const cur = byCategory(inMonth(txns, key));
  const prev = byCategory(upTo(inMonth(txns, shiftMonth(key, -1)), day));
  const hist = [1, 2, 3].map(i => byCategory(upTo(inMonth(txns, shiftMonth(key, -i)), day)));
  const histMonths = [1, 2, 3].filter(i => inMonth(txns, shiftMonth(key, -i)).length > 0).length || 1;
  return CATEGORIES.map(c => {
    const now = cur[c.id].total, before = prev[c.id].total;
    const avg = hist.reduce((s, h) => s + h[c.id].total, 0) / histMonths;
    return {
      id: c.id, now, before, avg,
      delta: now - before,
      pct: before > 0 ? ((now - before) / before) * 100 : (now > 0 ? Infinity : 0),
      vsAvg: avg > 0 ? ((now - avg) / avg) * 100 : null,
    };
  }).filter(r => r.now > 0 || r.before > 0);
}

/**
 * Find subscriptions, mandates and other repeating payments: same merchant,
 * similar amount, roughly weekly or monthly gaps.
 */
export function detectRecurring(txns) {
  const groups = new Map();
  for (const t of txns) {
    if (!isSpend(t) || !t.merchantKey) continue;
    if (!groups.has(t.merchantKey)) groups.set(t.merchantKey, []);
    groups.get(t.merchantKey).push(t);
  }
  const out = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.date - b.date);
    const last = list[list.length - 1];
    const isMandate = list.some(t => t.mode === 'mandate');
    const amounts = list.map(t => t.amount).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)];
    const similar = list.filter(t => Math.abs(t.amount - median) <= Math.max(5, median * 0.1));
    // A place you pay many times a month at varying amounts (Zomato, Uber) is a habit, not a subscription.
    const exactRepeat = similar.length >= 2 && similar.every(t => t.amount === similar[0].amount);
    const regular = (similar.length >= 3 || exactRepeat) && similar.length / list.length >= 0.75;
    let cadence = null;
    if (regular) {
      const gaps = similar.slice(1).map((t, i) => (t.date - similar[i].date) / 86400000);
      const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const steady = gaps.every(g => Math.abs(g - avgGap) <= Math.max(4, avgGap * 0.25));
      if (steady && avgGap >= 25 && avgGap <= 35) cadence = 'monthly';
      else if (steady && avgGap >= 6 && avgGap <= 8) cadence = 'weekly';
      else if (steady && avgGap >= 85 && avgGap <= 95) cadence = 'quarterly';
    }
    if (!cadence && isMandate) cadence = 'monthly';
    if (!cadence) continue;
    const step = { weekly: 7, monthly: 30.4, quarterly: 91 }[cadence];
    const monthlyCost = median * (30.4 / step);
    out.push({
      merchant: last.merchant, merchantKey: last.merchantKey, category: last.category,
      amount: median, cadence, isMandate, count: similar.length,
      lastDate: last.date, nextDate: last.date + step * 86400000, monthlyCost,
    });
  }
  return out.sort((a, b) => b.monthlyCost - a.monthlyCost);
}

/** Merchants you hit again and again in a month (e.g. 14 Swiggy orders). */
export function habits(txns, key) {
  return topMerchants(inMonth(txns, key), 50).filter(m => m.count >= 4).sort((a, b) => b.count - a.count).slice(0, 4);
}

const inr = n => '₹' + Math.round(n).toLocaleString('en-IN');

/** Plain-language observations for the selected month. */
export function insights(txns, key, budgets, today = Date.now()) {
  const out = [];
  const month = inMonth(txns, key);
  const { spend, income } = totals(month);
  if (!month.length) return out;
  const cats = byCategory(month);
  const isCurrent = monthKey(today) === key;
  const cmp = compareMonths(txns, key, cutoffDay(key, today));
  const vsWhat = isCurrent ? 'this point last month' : 'last month';
  const day = isCurrent ? new Date(today).getDate() : daysInMonth(key);
  const dim = daysInMonth(key);

  if (isCurrent && day < dim && spend > 0) {
    const projected = (spend / day) * dim;
    const overall = budgets.__total;
    out.push({ tone: overall && projected > overall ? 'bad' : 'info',
      text: `At this pace you'll spend about ${inr(projected)} this month (${inr(spend / day)}/day)` + (overall ? ` against a ${inr(overall)} budget.` : '.') });
  }

  const ranked = CATEGORIES.map(c => ({ c, ...cats[c.id] })).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
  if (ranked[0] && spend > 0) {
    out.push({ tone: 'info', text: `${ranked[0].c.icon} ${ranked[0].c.name} is your biggest bracket: ${Math.round((ranked[0].total / spend) * 100)}% of spending (${inr(ranked[0].total)}).` });
  }

  const jumps = cmp.filter(r => r.before > 0 && r.delta > 300 && r.pct > 20).sort((a, b) => b.delta - a.delta);
  if (jumps[0]) {
    const c = CATEGORY_MAP[jumps[0].id];
    out.push({ tone: 'bad', text: `${c.icon} ${c.name} is up ${Math.round(jumps[0].pct)}% vs ${vsWhat} (+${inr(jumps[0].delta)}).` });
  }
  const drops = cmp.filter(r => r.before > 0 && r.delta < -300).sort((a, b) => a.delta - b.delta);
  if (drops[0]) {
    const c = CATEGORY_MAP[drops[0].id];
    out.push({ tone: 'good', text: `${c.icon} ${c.name} is down ${inr(-drops[0].delta)} vs ${vsWhat}. Nice.` });
  }

  for (const c of CATEGORIES) {
    const b = budgets[c.id];
    if (!b) continue;
    const spent = cats[c.id].total;
    if (spent > b) out.push({ tone: 'bad', text: `${c.icon} Over the ${c.name} budget by ${inr(spent - b)}.` });
    else if (isCurrent && spent / b > day / dim + 0.15 && spent / b > 0.5)
      out.push({ tone: 'warn', text: `${c.icon} ${c.name}: ${Math.round((spent / b) * 100)}% of budget used, ${Math.round((day / dim) * 100)}% of the month gone.` });
  }

  const late = month.filter(t => isSpend(t) && t.category === 'food' && (new Date(t.date).getHours() >= 23 || new Date(t.date).getHours() < 4));
  if (late.length >= 3) out.push({ tone: 'warn', text: `🌙 ${late.length} late-night food orders this month (${inr(late.reduce((s, t) => s + t.amount, 0))}).` });

  let wkend = 0, wkday = 0;
  for (const t of month) if (isSpend(t)) { const d = new Date(t.date).getDay(); (d === 0 || d === 5 || d === 6) ? wkend += t.amount : wkday += t.amount; }
  if (spend > 0 && wkend / spend > 0.55) out.push({ tone: 'info', text: `🎉 ${Math.round((wkend / spend) * 100)}% of spending happens Fri–Sun.` });

  if (income > 0 && spend > income) out.push({ tone: 'bad', text: `You've spent ${inr(spend - income)} more than came in this month.` });

  for (const h of habits(txns, key).slice(0, 1)) {
    out.push({ tone: 'info', text: `${CATEGORY_MAP[h.category]?.icon || '🔁'} ${h.count} payments to ${h.name} this month, averaging ${inr(h.total / h.count)} each.` });
  }
  return out;
}

export { inr };
