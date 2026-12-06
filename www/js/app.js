import { store } from './store.js';
import { CATEGORIES, CATEGORY_MAP, INCOME } from './categories.js';
import { splitMessages, parseSmsBackupXml, prettifyMerchant, merchantKey } from './parser.js';
import * as A from './analytics.js';
import { donut, stackedBars, paceChart } from './charts.js';
import { demoMessages, DEFAULT_BUDGETS } from './demo.js';
import { canReadSms, readSms } from './sms-source.js';
import { analysisCsv, budgetSummary, shareFile, copyText } from './export.js';
import { parseInboxText, parseStatementCsv } from './importers.js';

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
// Ask the browser not to evict our data (Safari honours this for home-screen apps).
navigator.storage?.persist?.().catch(() => {});

const IOS_GUIDE = `
  <h3>Set up iPhone auto-capture</h3>
  <p class="muted small">One-time, about 2 minutes. Needs iOS 17 or later. Menu names can differ slightly between iOS versions.</p>
  <ol class="steps">
    <li>Open the <b>Shortcuts</b> app → <b>Automation</b> tab → <b>+</b> (New Automation) → <b>Message</b>.</li>
    <li>Leave <i>Sender</i> as <b>Any</b> and <i>Message Contains</i> empty. Choose <b>Run Immediately</b> and turn <b>Notify When Run</b> off. Tap <b>Next</b> → <b>New Blank Automation</b>.</li>
    <li>Add the action <b>Match Text</b>. Set the pattern to
      <div class="raw" style="margin:6px 0">(?i)(debited|credited|spent|sent rs|withdrawn|txn|mandate)</div>
      and set its text to <b>Shortcut Input</b>. Tap that and pick <b>Content</b> if it offers it.</li>
    <li>Add <b>If</b>: <i>Matches</i> <b>has any value</b>.</li>
    <li>Inside the If, add a <b>Text</b> action containing exactly:
      <div class="raw" style="margin:6px 0">@@ <i>Current Date</i><br><i>Shortcut Input</i></div>
      Insert <i>Current Date</i> as a variable. Tap it and set <b>Date Format → ISO 8601</b>.</li>
    <li>Below that (still inside the If), add <b>Append to Text File</b>. Set the file path to <b>Shortcuts/kharcha-inbox.txt</b> (iCloud Drive) and turn <b>Make New Line</b> on.</li>
    <li>Done. Each bank SMS now lands in that file. In Kharcha, tap <b>Sync iPhone inbox</b> and pick <b>iCloud Drive → Shortcuts → kharcha-inbox.txt</b>.</li>
  </ol>
  <p class="small muted">Only messages that match the pattern are saved, so personal chats don't go into the file. Kharcha then keeps only real bank transactions (OTPs, reminders and promos are dropped).</p>
  <button class="btn block" data-close>Got it</button>`;

const analysisData = () => analysisCsv(store.get().txns, { months: ui.exportMonths, hidePeople: ui.hidePeople });

const $ = sel => document.querySelector(sel);
const view = $('#view');
const inr = A.inr;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cat = id => CATEGORY_MAP[id] || (id === 'income' ? INCOME : CATEGORY_MAP.other);

const ui = {
  tab: 'home',
  month: A.monthKey(Date.now()),
  trendCat: 'all',
  q: '', filterCat: 'all',
  exportMonths: 6, hidePeople: true,
};

// ---------- helpers ----------
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600);
}
function openSheet(html) { $('#sheetBody').innerHTML = html; $('#sheet').classList.remove('hidden'); }
function closeSheet() { $('#sheet').classList.add('hidden'); }
const fmtDate = ts => new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const fmtTime = ts => (new Date(ts).getHours() === 0 && new Date(ts).getMinutes() === 0) ? 'no time' : new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const pctPill = (now, before) => {
  if (!before) return '';
  const p = ((now - before) / before) * 100;
  return `<span class="pill ${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(Math.round(p))}% vs ${A.cutoffDay(ui.month) ? `same day in ${A.monthLabel(A.shiftMonth(ui.month, -1), true)}` : A.monthLabel(A.shiftMonth(ui.month, -1), true)}</span>`;
};
const modeLabel = { upi: 'UPI', card: 'Card', mandate: 'AutoPay', atm: 'ATM', netbanking: 'Bank', manual: 'Manual', other: '' };

function emptyState() {
  return `<section class="card empty">
    <div class="big-ico">📩</div>
    <h2 style="justify-content:center">No transactions yet</h2>
    <p>${canReadSms() ? 'Sync your bank SMS to get started.' : 'Paste bank SMS, import an SMS backup, or try it with demo data.'}</p>
    <div class="btn-row">
      ${canReadSms() ? '<button class="btn" data-act="sync">Sync bank SMS</button>' : '<button class="btn" data-go="import">Import SMS</button>'}
      <button class="btn secondary" data-act="demo">Load demo data</button>
    </div></section>`;
}

// ---------- Home ----------
function renderHome() {
  const s = store.get();
  if (!s.txns.length) return emptyState();
  const month = A.inMonth(s.txns, ui.month);
  const prevKey = A.shiftMonth(ui.month, -1);
  const prev = A.inMonth(s.txns, prevKey);
  const cut = A.cutoffDay(ui.month);
  const prevToDate = cut ? prev.filter(x => new Date(x.date).getDate() <= cut) : prev;
  const t = A.totals(month), tp = A.totals(prevToDate);
  const isCurrent = ui.month === A.monthKey(Date.now());
  const dim = A.daysInMonth(ui.month);
  const day = isCurrent ? new Date().getDate() : dim;
  const total = s.budgets.__total;
  const used = total ? (t.spend / total) * 100 : 0;
  const cats = A.byCategory(month);
  const prevCats = A.byCategory(prevToDate);
  const ranked = CATEGORIES.map(c => ({ c, ...cats[c.id] })).filter(x => x.total > 0).sort((a, b) => b.total - a.total);
  const insights = A.insights(s.txns, ui.month, s.budgets);
  const recurring = A.detectRecurring(s.txns);
  const recTotal = recurring.reduce((a, r) => a + r.monthlyCost, 0);
  const budgeted = CATEGORIES.filter(c => s.budgets[c.id]);

  return `
  <section class="card hero">
    <div class="label">Spent in ${A.monthLabel(ui.month)}</div>
    <div class="big">${inr(t.spend)}</div>
    <div class="row">${pctPill(t.spend, tp.spend)}${total ? `<span class="pill">${Math.round(used)}% of ${inr(total)}</span>` : ''}</div>
    ${total ? `<div class="bar"><i class="${used > 100 ? 'over' : used > (day / dim) * 100 + 10 ? 'warn' : ''}" style="width:${Math.min(100, used)}%"></i>${isCurrent ? `<span class="pace" style="left:${(day / dim) * 100}%" title="Where you'd be at an even pace"></span>` : ''}</div>
      <div class="small muted">${t.spend <= total ? `${inr(total - t.spend)} left` : `${inr(t.spend - total)} over`}${isCurrent && day < dim ? ` · ${inr(Math.max(0, total - t.spend) / (dim - day + 1))}/day for the next ${dim - day + 1} days` : ''}</div>` : `<div class="small muted" style="margin-top:8px"><button class="link" data-go="budgets">Set a monthly budget →</button></div>`}
    <div class="stats">
      <div class="stat"><span>Money in</span><b style="color:var(--good)">${inr(t.income)}</b></div>
      <div class="stat"><span>Daily avg</span><b>${inr(t.spend / day)}</b></div>
      <div class="stat"><span>Payments</span><b>${month.filter(A.isSpend).length}</b></div>
    </div>
  </section>

  <section class="card">
    <h2>Spending pace <small>day by day</small></h2>
    ${paceChart(A.dailyCumulative(s.txns, ui.month), total, day - 1, prev.length ? A.dailyCumulative(s.txns, prevKey) : null)}
    <div class="chart-key"><span><i style="border-color:var(--accent)"></i>${A.monthLabel(ui.month, true)}</span>${prev.length ? `<span><i style="border-color:var(--muted);border-top-style:dotted"></i>${A.monthLabel(prevKey, true)}</span>` : ''}${total ? `<span><i style="border-color:var(--warn);border-top-style:dashed"></i>Budget pace</span>` : ''}</div>
  </section>

  ${insights.length ? `<section class="card"><h2>What stands out</h2><div class="insights">${insights.map(i => `<div class="insight ${i.tone}">${esc(i.text)}</div>`).join('')}</div></section>` : ''}

  <section class="card">
    <h2>Where it went <small>tap a bracket to see payments</small></h2>
    <div class="split">
      ${donut(ranked.map(x => ({ value: x.total, color: x.c.color, label: `${x.c.name}: ${inr(x.total)}` })), inr(t.spend), `${ranked.length} brackets`)}
      <div class="legend">${ranked.slice(0, 8).map(x => {
        const before = prevCats[x.c.id].total;
        const ch = before ? Math.round(((x.total - before) / before) * 100) : null;
        return `<div class="legend-row" data-cat="${x.c.id}" style="cursor:pointer"><span class="dotc" style="background:${x.c.color}"></span><span>${x.c.icon} ${x.c.name}${ch !== null && Math.abs(ch) >= 15 ? ` <span class="small" style="color:${ch > 0 ? 'var(--bad)' : 'var(--good)'}">${ch > 0 ? '▲' : '▼'}${Math.abs(ch)}%</span>` : ''}</span><b>${inr(x.total)}</b><span class="pct">${Math.round((x.total / t.spend) * 100)}%</span></div>`;
      }).join('')}</div>
    </div>
  </section>

  ${budgeted.length ? `<section class="card"><h2>Budgets <small><button class="link" data-go="budgets">Edit</button></small></h2>
    ${budgeted.map(c => budgetRow(c, cats[c.id].total, s.budgets[c.id], isCurrent ? day / dim : 1)).join('')}</section>` : ''}

  ${recurring.length ? `<section class="card"><h2>Subscriptions & repeats <small>${inr(recTotal)}/month</small></h2><div class="list">
    ${recurring.slice(0, 8).map(r => `<div class="item"><div class="ico">${cat(r.category).icon}</div>
      <div><div class="name">${esc(r.merchant)}${r.isMandate ? '<span class="badge">AutoPay</span>' : ''}</div><div class="meta">${r.cadence} · next ~${fmtDate(r.nextDate)}</div></div>
      <div class="amt">${inr(r.amount)}</div></div>`).join('')}</div></section>` : ''}

  <section class="card"><h2>Top places</h2><div class="list">
    ${A.topMerchants(month, 6).map(m => `<div class="item"><div class="ico">${cat(m.category).icon}</div>
      <div><div class="name">${esc(m.name)}</div><div class="meta">${m.count} payment${m.count > 1 ? 's' : ''} · avg ${inr(m.total / m.count)}</div></div>
      <div class="amt">${inr(m.total)}</div></div>`).join('') || '<p class="muted small">Nothing this month yet.</p>'}
  </div></section>`;
}

function budgetRow(c, spent, budget, paceFrac) {
  const p = (spent / budget) * 100;
  const cls = p > 100 ? 'over' : p > paceFrac * 100 + 15 ? 'warn' : '';
  return `<div class="budget-row"><div class="top-line"><span>${c.icon} ${c.name}</span><b>${inr(spent)} <span class="muted small">/ ${inr(budget)}</span></b></div>
    <div class="bar"><i class="${cls}" style="width:${Math.min(100, p)}%;${cls ? '' : `background:${c.color}`}"></i>${paceFrac < 1 ? `<span class="pace" style="left:${paceFrac * 100}%"></span>` : ''}</div>
    <div class="sub"><span>${Math.round(p)}% used</span><span>${spent <= budget ? `${inr(budget - spent)} left` : `${inr(spent - budget)} over`}</span></div></div>`;
}

// ---------- Trends ----------
function renderTrends() {
  const s = store.get();
  if (!s.txns.length) return emptyState();
  const months = [-5, -4, -3, -2, -1, 0].map(d => A.shiftMonth(ui.month, d));
  const sel = ui.trendCat;
  const bars = months.map(m => {
    const cats = A.byCategory(A.inMonth(s.txns, m));
    const segs = sel === 'all'
      ? CATEGORIES.map(c => ({ value: cats[c.id].total, color: c.color, label: `${c.name}: ${inr(cats[c.id].total)}` }))
      : [{ value: cats[sel].total, color: cat(sel).color, label: inr(cats[sel].total) }];
    return { label: A.monthLabel(m, true), segments: segs, highlight: m === ui.month };
  });
  const cut = A.cutoffDay(ui.month);
  const cmp = A.compareMonths(s.txns, ui.month, cut).sort((a, b) => b.now - a.now);
  const hab = A.habits(s.txns, ui.month);
  const prevKey = A.shiftMonth(ui.month, -1);
  const prevHead = A.monthLabel(prevKey, true) + (cut ? ` 1–${cut}` : '');
  const budgetLine = sel === 'all' ? s.budgets.__total : s.budgets[sel];

  return `
  <section class="card">
    <h2>Last 6 months <small>${sel === 'all' ? 'all brackets' : cat(sel).name}</small></h2>
    <div class="chips" style="margin-bottom:10px">
      <button class="chip ${sel === 'all' ? 'active' : ''}" data-trend="all">All</button>
      ${CATEGORIES.map(c => `<button class="chip ${sel === c.id ? 'active' : ''}" data-trend="${c.id}">${c.icon} ${c.name}</button>`).join('')}
    </div>
    ${stackedBars(bars, budgetLine)}
    ${budgetLine ? '<div class="chart-key"><span><i style="border-color:var(--warn);border-top-style:dashed"></i>Budget</span></div>' : ''}
  </section>

  <section class="card">
    <h2>${A.monthLabel(ui.month, true)} vs ${A.monthLabel(prevKey, true)} <small>${cut ? `first ${cut} days of each · ` : ''}high = 25%+ over 3-month avg</small></h2>
    <table><thead><tr><th>Bracket</th><th>${prevHead}</th><th>${A.monthLabel(ui.month, true)}</th><th>Change</th></tr></thead><tbody>
      ${cmp.map(r => {
        const c = cat(r.id);
        const high = r.vsAvg !== null && r.vsAvg > 25 && r.now - r.avg > 300;
        const low = r.vsAvg !== null && r.vsAvg < -25 && r.avg - r.now > 300;
        return `<tr><td>${c.icon} ${c.name}${high ? '<span class="flag">high</span>' : ''}${low ? '<span class="flag" style="background:rgba(22,163,74,.12);color:var(--good)">low</span>' : ''}</td>
          <td class="muted">${inr(r.before)}</td><td><b>${inr(r.now)}</b></td>
          <td class="${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}">${r.delta === 0 ? '–' : (r.delta > 0 ? '+' : '−') + inr(Math.abs(r.delta)).slice(1).replace(/^/, '₹')}${isFinite(r.pct) && r.before ? `<div class="small">${r.pct > 0 ? '+' : ''}${Math.round(r.pct)}%</div>` : r.before === 0 ? '<div class="small">new</div>' : ''}</td></tr>`;
      }).join('')}
    </tbody></table>
  </section>

  ${hab.length ? `<section class="card"><h2>Habits this month <small>4+ payments to one place</small></h2><div class="list">
    ${hab.map(h => `<div class="item"><div class="ico">${cat(h.category).icon}</div><div><div class="name">${esc(h.name)}</div><div class="meta">${h.count} times · avg ${inr(h.total / h.count)}</div></div><div class="amt">${inr(h.total)}</div></div>`).join('')}
  </div></section>` : ''}

  <section class="card"><h2>Money in vs out</h2><table><thead><tr><th>Month</th><th>In</th><th>Out</th><th>Net</th></tr></thead><tbody>
    ${months.slice().reverse().map(m => { const t = A.totals(A.inMonth(s.txns, m)); if (!t.spend && !t.income) return ''; return `<tr><td>${A.monthLabel(m, true)}</td><td style="color:var(--good)">${inr(t.income)}</td><td>${inr(t.spend)}</td><td class="${t.net < 0 ? 'up' : 'down'}">${t.net < 0 ? '−' : '+'}${inr(Math.abs(t.net))}</td></tr>`; }).join('')}
  </tbody></table></section>`;
}

// ---------- Activity ----------
function renderActivity() {
  const s = store.get();
  if (!s.txns.length) return emptyState();
  const q = ui.q.trim().toLowerCase();
  let list = A.inMonth(s.txns, ui.month);
  if (ui.filterCat !== 'all') list = list.filter(t => t.category === ui.filterCat);
  if (q) list = list.filter(t => `${t.merchant} ${t.vpa} ${t.amount} ${cat(t.category).name}`.toLowerCase().includes(q));
  const byDay = new Map();
  for (const t of list) {
    const k = new Date(t.date).toDateString();
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(t);
  }
  const sum = list.filter(A.isSpend).reduce((a, t) => a + t.amount, 0);
  return `
  <section class="card">
    <div class="search">
      <input id="q" type="search" placeholder="Search merchant, amount…" value="${esc(ui.q)}" />
      <select id="filterCat"><option value="all">All brackets</option>${[...CATEGORIES, INCOME].map(c => `<option value="${c.id}" ${ui.filterCat === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`).join('')}</select>
    </div>
    <div class="small muted" style="margin-top:10px;display:flex;justify-content:space-between"><span>${list.length} transactions · ${inr(sum)} spent</span><button class="link" data-act="add">+ Add manually</button></div>
    <div class="list">
      ${[...byDay.entries()].map(([day, ts]) => `<div class="day-head">${new Date(day).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
        ${ts.map(txnRow).join('')}`).join('') || '<p class="muted small" style="margin-top:14px">No transactions match.</p>'}
    </div>
  </section>`;
}

function txnRow(t) {
  const c = cat(t.category);
  return `<button class="item ${t.ignored ? 'ignored' : ''}" data-txn="${t.id}">
    <div class="ico" style="background:${c.color}22">${c.icon}</div>
    <div style="min-width:0"><div class="name">${esc(t.merchant)}</div><div class="meta">${c.name} · ${fmtTime(t.date)}${modeLabel[t.mode] ? ` · ${modeLabel[t.mode]}` : ''}${t.ignored ? ' · not counted' : ''}</div></div>
    <div class="amt ${t.type === 'credit' ? 'in' : ''}">${t.type === 'credit' ? '+' : '−'}${inr(t.amount)}</div></button>`;
}

function openTxn(id) {
  const t = store.get().txns.find(x => x.id === id);
  if (!t) return;
  const options = (t.type === 'credit' ? [INCOME, ...CATEGORIES] : CATEGORIES);
  openSheet(`
    <h3>${esc(t.merchant)}</h3>
    <div class="muted small" style="margin-bottom:14px">${new Date(t.date).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}${t.account ? ` · A/c ••${esc(t.account)}` : ''}${t.vpa ? ` · ${esc(t.vpa)}` : ''}</div>
    <div class="big" style="font-size:28px;font-weight:750;margin-bottom:14px;color:${t.type === 'credit' ? 'var(--good)' : 'inherit'}">${t.type === 'credit' ? '+' : '−'}${inr(t.amount)}</div>
    <div class="field"><label>Bracket</label><select id="txnCat">${options.map(c => `<option value="${c.id}" ${t.category === c.id ? 'selected' : ''}>${c.icon} ${c.name}</option>`).join('')}</select></div>
    ${t.merchantKey ? `<label class="check"><input type="checkbox" id="txnRemember" checked /> Always put “${esc(t.merchant)}” in this bracket</label>` : ''}
    <label class="check"><input type="checkbox" id="txnIgnore" ${t.ignored ? 'checked' : ''} /> Don't count this (e.g. self-transfer, refund, rent split)</label>
    ${t.raw ? `<div class="field"><label>Original SMS</label><div class="raw">${esc(t.raw)}</div></div>` : ''}
    <div class="btn-row"><button class="btn" data-act="saveTxn" data-id="${t.id}">Save</button><button class="btn danger" data-act="delTxn" data-id="${t.id}">Delete</button></div>`);
}

function openAdd() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  openSheet(`<h3>Add a transaction</h3><p class="muted small">For cash or anything that didn't come as an SMS.</p>
    <div class="field"><label>Amount (₹)</label><input id="mAmt" type="number" inputmode="decimal" min="1" placeholder="250" /></div>
    <div class="field"><label>Where / what</label><input id="mName" placeholder="Canteen, auto, movie…" /></div>
    <div class="field"><label>Bracket</label><select id="mCat">${[...CATEGORIES, INCOME].map(c => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('')}</select></div>
    <div class="field"><label>When</label><input id="mDate" type="datetime-local" value="${local}" /></div>
    <button class="btn block" data-act="saveManual">Add</button>`);
}

// ---------- Budgets ----------
function renderBudgets() {
  const s = store.get();
  const cur = A.byCategory(A.inMonth(s.txns, ui.month));
  const avg = {};
  const back = [1, 2, 3].map(i => A.byCategory(A.inMonth(s.txns, A.shiftMonth(ui.month, -i))));
  const n = [1, 2, 3].filter(i => A.inMonth(s.txns, A.shiftMonth(ui.month, -i)).length).length || 1;
  for (const c of CATEGORIES) avg[c.id] = back.reduce((a, b) => a + b[c.id].total, 0) / n;
  const avgTotal = Object.values(avg).reduce((a, b) => a + b, 0);
  return `
  <section class="card">
    <h2>Monthly budget <small>overall cap</small></h2>
    <div class="budget-input" style="grid-template-columns:1fr 130px;border:0"><div><b>Total</b><div class="small muted">3-month avg: ${inr(avgTotal)}</div></div>
      <input type="number" inputmode="numeric" min="0" step="100" data-budget="__total" value="${s.budgets.__total || ''}" placeholder="e.g. 15000" /></div>
  </section>
  <section class="card">
    <h2>Per bracket <small>leave blank for no limit</small></h2>
    ${CATEGORIES.map(c => `<div class="budget-input"><div class="ico" style="width:34px;height:34px">${c.icon}</div>
      <div><div style="font-size:14px;font-weight:600">${c.name}</div><div class="small muted">this month ${inr(cur[c.id].total)}${avg[c.id] ? ` · avg ${inr(avg[c.id])} <button class="link" data-useavg="${c.id}" data-v="${Math.ceil(avg[c.id] / 100) * 100}">use</button>` : ''}</div></div>
      <input type="number" inputmode="numeric" min="0" step="100" data-budget="${c.id}" value="${s.budgets[c.id] || ''}" placeholder="—" /></div>`).join('')}
  </section>
  <p class="small muted" style="text-align:center">Budgets save when you leave a field. Progress shows on Home.</p>`;
}

// ---------- Import ----------
function renderImport() {
  const s = store.get();
  const native = canReadSms();
  const hasDemo = s.txns.some(t => t.source === 'demo');
  return `
  ${native ? `<section class="card"><h2>Bank SMS <small>${s.settings.lastSmsSync ? `last synced ${fmtDate(s.settings.lastSmsSync)}, ${fmtTime(s.settings.lastSmsSync)}` : 'not synced yet'}</small></h2>
    <p class="small muted">Reads transaction SMS from your inbox on this phone. Nothing leaves the device. New messages sync whenever you open the app.</p>
    <div class="btn-row"><button class="btn" data-act="sync">Sync new SMS</button><button class="btn secondary" data-act="resync">Rescan all</button></div></section>`
  : `${isIOS && !isStandalone ? `<section class="card" style="border-color:#bbf7d0;background:linear-gradient(135deg,#f0fdf4 0%,#ffffff 70%)">
      <h2>📲 Add Kharcha to your home screen</h2>
      <p class="small muted" style="margin:0">In Safari tap <b>Share</b> (the square with an arrow) → <b>Add to Home Screen</b>. It then opens full-screen like an app, and iOS keeps its data safe. In a normal Safari tab, iOS may clear site data that hasn't been used for a few weeks.</p></section>` : ''}
    <section class="card"><h2>iPhone auto-capture <small>${s.settings.lastInboxSync ? `last synced ${fmtDate(s.settings.lastInboxSync)}` : 'not set up yet'}</small></h2>
      <p class="small muted" style="margin-top:0">iPhones don't let apps read SMS, but a Shortcuts automation can save each bank SMS to a file in iCloud Drive as it arrives. Tap below and pick <b>kharcha-inbox.txt</b>. Re-importing the same file is safe because duplicates are skipped.</p>
      <label class="btn block" style="text-align:center;display:block">Sync iPhone inbox<input type="file" id="inboxFile" accept=".txt,text/plain" hidden /></label>
      <button class="link" data-act="iosGuide" style="margin-top:10px">How to set up the Shortcut (2 minutes) →</button>
    </section>`}

  <section class="card">
    <h2>Bank statement <small>CSV</small></h2>
    <p class="small muted" style="margin-top:0">Fill in older months from your net-banking statement: download it as <b>CSV</b> (HDFC calls it "Delimited"; for Excel files, open in Numbers and export as CSV). Payments already captured from SMS aren't added twice.</p>
    <input type="file" id="statementFile" accept=".csv,text/csv,text/plain" />
  </section>

  <section class="card" style="border-color:#c7d2fe;background:linear-gradient(135deg,#eef2ff 0%,#ffffff 70%)">
    <h2>Analyse with Claude <small>${s.txns.length} transactions</small></h2>
    <p class="small muted" style="margin-top:0">Exports date, amount, category, merchant and payment mode. It never includes account numbers, UPI IDs or the SMS text. Share the file or paste the text into a Claude chat to get a breakdown.</p>
    <div class="field"><label>Range</label><select id="exportRange">
      ${[[3, 'Last 3 months'], [6, 'Last 6 months'], [12, 'Last 12 months'], [0, 'Everything']].map(([v, l]) => `<option value="${v}" ${ui.exportMonths === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select></div>
    <label class="check"><input type="checkbox" id="hidePeople" ${ui.hidePeople ? 'checked' : ''} /> Hide the names of people I sent money to or got money from</label>
    <div class="btn-row"><button class="btn" data-act="shareCsv">${canReadSms() ? 'Share CSV file' : 'Download CSV'}</button><button class="btn secondary" data-act="copyForClaude">Copy as text</button></div>
  </section>

  <section class="card">
    <h2>Paste SMS</h2>
    <textarea id="pasteBox" placeholder="Paste one or more bank SMS here. Separate messages with a blank line.

e.g. Rs.450.00 debited from A/c XX1234 on 05-12-26 to VPA zomato@hdfcbank (UPI Ref No 4345…)"></textarea>
    <button class="btn block" data-act="parsePaste" style="margin-top:10px">Add transactions</button>
  </section>

  ${isIOS ? '' : `<section class="card">
    <h2>Import an SMS backup</h2>
    <p class="small muted">Export your inbox with the free <b>SMS Backup &amp; Restore</b> Android app (XML), then pick the file. Only bank transaction messages are kept.</p>
    <input type="file" id="xmlFile" accept=".xml,text/xml" />
  </section>`}

  <section class="card">
    <h2>Demo data</h2>
    <p class="small muted">Four months of made-up college spending (Zomato, Zepto, Uber, pubs, Netflix…) to explore the app.</p>
    <div class="btn-row"><button class="btn secondary" data-act="demo">Load demo</button>${hasDemo ? '<button class="btn secondary" data-act="clearDemo">Remove demo</button>' : ''}</div>
  </section>

  <section class="card">
    <h2>Backup</h2>
    <div class="btn-row"><button class="btn secondary" data-act="export">Export JSON</button><label class="btn secondary" style="text-align:center">Restore JSON<input type="file" id="jsonFile" accept=".json,application/json" hidden /></label></div>
    <button class="btn danger block" data-act="clear" style="margin-top:10px">Delete all data</button>
  </section>
  <p class="small muted" style="text-align:center">${s.txns.length} transactions · ${Object.keys(s.rules).length} learned merchant rules · data stays on this device</p>`;
}

// ---------- render loop ----------
const RENDER = { home: renderHome, trends: renderTrends, activity: renderActivity, budgets: renderBudgets, import: renderImport };

function render() {
  $('#monthLabel').textContent = A.monthLabel(ui.month);
  $('#nextMonth').disabled = ui.month >= A.monthKey(Date.now());
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
  const y = window.scrollY;
  view.innerHTML = RENDER[ui.tab]();
  if (ui.keepScroll) window.scrollTo(0, y); else window.scrollTo(0, 0);
  ui.keepScroll = false;
}

function go(tab) { ui.tab = tab; render(); }

// ---------- actions ----------
async function syncSms(full = false) {
  const s = store.get();
  const since = full ? 0 : s.settings.lastSmsSync || Date.now() - 180 * 86400000;
  try {
    const msgs = await readSms(since);
    const r = store.importSms(msgs, 'sms');
    store.setSetting('lastSmsSync', Date.now());
    toast(`Scanned ${r.scanned} SMS · ${r.added} new transactions`);
  } catch (e) {
    toast(e.message || 'Could not read SMS');
  }
  render();
}

const actions = {
  sync: () => syncSms(false),
  resync: () => syncSms(true),
  demo() {
    const r = store.importSms(demoMessages(), 'demo');
    const s = store.get();
    if (!Object.keys(s.budgets).length) for (const [k, v] of Object.entries(DEFAULT_BUDGETS)) store.setBudget(k, v);
    toast(`Loaded ${r.added} demo transactions`);
    ui.month = A.monthKey(Date.now());
    go('home');
  },
  clearDemo() { store.clearDemo(); toast('Demo data removed'); render(); },
  parsePaste() {
    const text = $('#pasteBox').value;
    if (!text.trim()) return toast('Paste some SMS first');
    const r = store.importSms(splitMessages(text).map(body => ({ body })), 'paste');
    toast(r.found ? `Found ${r.found} transactions · ${r.added} new` : 'No bank transactions found in that text');
    if (r.added) { $('#pasteBox').value = ''; }
    render();
  },
  async export() {
    try { await shareFile(`kharcha-backup-${new Date().toISOString().slice(0, 10)}.json`, store.exportJson(), 'application/json'); }
    catch (e) { toast(e.message || 'Could not export'); }
  },
  async shareCsv() {
    const { csv, count } = analysisData();
    if (!count) return toast('No transactions in that range');
    try { await shareFile(`kharcha-transactions-${new Date().toISOString().slice(0, 10)}.csv`, csv, 'text/csv'); }
    catch (e) { toast(e.message || 'Could not share'); }
  },
  async copyForClaude() {
    const { csv, count } = analysisData();
    if (!count) return toast('No transactions in that range');
    const s = store.get();
    const text = `Here is my spending data from Kharcha (${count} transactions). ${budgetSummary(s.budgets)}\n` +
      `"counted"=no means I excluded it from spending. Please analyse where my money goes, month-on-month changes, and where I can cut back.\n\n${csv}`;
    toast(await copyText(text) ? `Copied ${count} transactions. Paste them into Claude` : 'Copy failed. Use Share CSV instead');
  },
  clear() { if (confirm('Delete every transaction, budget and rule on this device?')) { store.clearAll(); toast('All data deleted'); render(); } },
  add: openAdd,
  iosGuide: () => openSheet(IOS_GUIDE),
  saveManual() {
    const amount = parseFloat($('#mAmt').value);
    const name = $('#mName').value.trim() || 'Cash';
    const category = $('#mCat').value;
    const date = new Date($('#mDate').value).getTime() || Date.now();
    if (!(amount > 0)) return toast('Enter an amount');
    store.addTxns([{ id: 'm' + Date.now().toString(36), date, amount, type: category === 'income' ? 'credit' : 'debit', mode: 'manual',
      merchant: prettifyMerchant(name), merchantKey: merchantKey(name), vpa: '', raw: '', category }], 'manual');
    closeSheet(); toast('Added'); ui.month = A.monthKey(date); render();
  },
  saveTxn(el) {
    const id = el.dataset.id;
    const remember = $('#txnRemember')?.checked;
    store.setCategory(id, $('#txnCat').value, remember);
    store.updateTxn(id, { ignored: $('#txnIgnore').checked });
    closeSheet(); ui.keepScroll = true; render(); toast(remember ? 'Saved · will remember this merchant' : 'Saved');
  },
  delTxn(el) { store.deleteTxn(el.dataset.id); closeSheet(); ui.keepScroll = true; render(); toast('Deleted'); },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act],[data-go],[data-tab],[data-txn],[data-trend],[data-cat],[data-useavg],[data-close]');
  if (!el) return;
  if (el.dataset.close !== undefined) return closeSheet();
  if (el.dataset.tab) return go(el.dataset.tab);
  if (el.dataset.go) return go(el.dataset.go);
  if (el.dataset.txn) return openTxn(el.dataset.txn);
  if (el.dataset.trend) { ui.trendCat = el.dataset.trend; ui.keepScroll = true; return render(); }
  if (el.dataset.cat) { ui.filterCat = el.dataset.cat; ui.q = ''; return go('activity'); }
  if (el.dataset.useavg) { store.setBudget(el.dataset.useavg, +el.dataset.v); ui.keepScroll = true; return render(); }
  if (el.dataset.act && actions[el.dataset.act]) actions[el.dataset.act](el);
});

document.addEventListener('input', e => {
  if (e.target.id === 'q') {
    ui.q = e.target.value;
    const pos = e.target.selectionStart;
    ui.keepScroll = true; render();
    const q = $('#q'); q.focus(); q.setSelectionRange(pos, pos);
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'exportRange') ui.exportMonths = +e.target.value;
  if (e.target.id === 'hidePeople') ui.hidePeople = e.target.checked;
  if (e.target.id === 'filterCat') { ui.filterCat = e.target.value; ui.keepScroll = true; render(); }
  if (e.target.dataset.budget) { store.setBudget(e.target.dataset.budget, parseFloat(e.target.value) || 0); toast('Budget saved'); }
  if (e.target.id === 'inboxFile' && e.target.files[0]) {
    e.target.files[0].text().then(text => {
      const msgs = parseInboxText(text);
      const r = store.importSms(msgs, 'iphone');
      store.setSetting('lastInboxSync', Date.now());
      toast(r.found ? `${r.found} transactions in ${msgs.length} messages · ${r.added} new` : `No bank transactions found in ${msgs.length} messages`);
      render();
    });
  }
  if (e.target.id === 'statementFile' && e.target.files[0]) {
    e.target.files[0].text().then(text => {
      const { txns, skipped, error } = parseStatementCsv(text);
      if (error) { toast(error); return; }
      const added = store.addTxns(txns, 'statement');
      toast(`${txns.length} rows · ${added} new${store.lastMerged ? ` · ${store.lastMerged} already from SMS` : ''}${skipped ? ` · ${skipped} skipped` : ''}`);
      render();
    });
  }
  if (e.target.id === 'xmlFile' && e.target.files[0]) {
    e.target.files[0].text().then(xml => {
      const msgs = parseSmsBackupXml(xml);
      const r = store.importSms(msgs, 'backup');
      toast(`Read ${msgs.length} SMS · ${r.found} transactions · ${r.added} new`); render();
    });
  }
  if (e.target.id === 'jsonFile' && e.target.files[0]) {
    e.target.files[0].text().then(t => { try { store.importJson(t); toast('Backup restored'); render(); } catch (err) { toast(err.message); } });
  }
});

$('#prevMonth').onclick = () => { ui.month = A.shiftMonth(ui.month, -1); render(); };
$('#nextMonth').onclick = () => { if (ui.month < A.monthKey(Date.now())) { ui.month = A.shiftMonth(ui.month, 1); render(); } };
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

// Auto-sync on launch and whenever the app comes back to the foreground.
if (canReadSms()) {
  syncSms(false);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncSms(false); });
}

render();

// Offline support for the web / home-screen version (not needed inside the Android app).
if ('serviceWorker' in navigator && !globalThis.Capacitor?.isNativePlatform?.() && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
