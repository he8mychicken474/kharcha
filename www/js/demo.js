// Generates ~4 months of realistic college-student bank SMS, so the app can be
// explored before connecting real messages. The SMS go through the real parser.

function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const pad = n => String(n).padStart(2, '0');
const dmy = d => `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${String(d.getFullYear()).slice(2)}`;
const mon = d => d.toLocaleDateString('en-GB', { month: 'short' });
const amt = n => n.toFixed(2);

// Several bank formats, so the demo exercises the parser.
const UPI = [
  (a, vpa, d) => `Rs.${amt(a)} debited from A/c XX4821 on ${dmy(d)} to VPA ${vpa} (UPI Ref No 4${Math.floor(a * 7919) % 99999999}). Not you? Call 18002586161`,
  (a, vpa, d, name) => `Sent Rs.${amt(a)}\nFrom HDFC Bank A/C *4821\nTo ${name.toUpperCase()}\nOn ${dmy(d)}\nRef 5${Math.floor(a * 104729) % 99999999}\nNot You?`,
  (a, vpa, d, name) => `Dear UPI user A/C X7730 debited by ${a.toFixed(1)} on date ${pad(d.getDate())}${mon(d)}${String(d.getFullYear()).slice(2)} trf to ${name.toUpperCase()} Refno 6${Math.floor(a * 3571) % 99999999}. If not u? call 1800111109. -SBI`,
];
const CARD = (a, name, d) => `INR ${amt(a)} spent on HDFC Bank Card XX9012 at ${name.toUpperCase()} on ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}. Avl Lmt: INR 41,250.00. Not you? Call 18002586161`;
const MANDATE = (a, name, d) => `Your A/c XX4821 has been debited with INR ${amt(a)} towards ${name.toUpperCase()} for e-mandate UMRN HDFC70218072300${Math.floor(a)} on ${dmy(d)}.`;
const CREDIT = (a, vpa, d) => `Rs.${amt(a)} credited to your A/c XX4821 by VPA ${vpa} on ${dmy(d)} (UPI Ref No 7${Math.floor(a)}31). Avl bal Rs 9,120.40`;

// [name, vpa, min, max, timesPerMonth, hours, weekendOnly, viaCard]
const PATTERNS = [
  ['Zomato', 'zomato-order@ptybl', 120, 380, [6, 8, 12, 8], [13, 21, 23, 0, 1], false],
  ['Swiggy', 'swiggy.stores@axb', 110, 340, [4, 5, 7, 5], [13, 20, 22, 23], false],
  ['Zepto', 'zepto.marketplace@ybl', 90, 640, [5, 6, 6, 4], [10, 18, 21], false],
  ['Blinkit', 'blinkit.payu@hdfcbank', 70, 520, [3, 4, 3, 4], [11, 19, 22], false],
  ['Uber', 'uber.india@axisbank', 80, 380, [5, 6, 8, 6], [9, 18, 23], false],
  ['Rapido', 'rapido.bike@ybl', 40, 160, [6, 5, 7, 5], [8, 9, 17], false],
  ['Chaayos Cafe', 'chaayos.cafe@icici', 120, 380, [3, 4, 3, 5], [11, 16, 17], false],
  ['Starbucks Coffee', '', 280, 640, [1, 2, 2, 1], [12, 17], false, true],
  ['Toit Brewpub', '', 700, 1800, [1, 1, 3, 1], [21, 22, 23], true, true],
  ['Social Koramangala', '', 500, 1400, [0, 1, 1, 1], [20, 22], true, true],
  ['Amazon', 'amazon@apl', 200, 1500, [1, 1, 2, 1], [15, 22], false],
  ['Myntra', 'myntra@icici', 500, 1400, [0, 1, 0, 0], [14, 23], false],
  ['BookMyShow', 'bookmyshow@hdfcbank', 220, 640, [1, 1, 2, 1], [12, 19], false],
  ['Campus Xerox', 'xerox.campus@okicici', 20, 120, [2, 3, 1, 3], [10, 15], false],
  ['Apollo Pharmacy', 'apollopharmacy@icici', 90, 450, [1, 0, 1, 1], [11, 19], false],
  ['Rahul', 'rahul.k@okaxis', 100, 800, [2, 3, 2, 3], [13, 22], false],
  ['Priya', '9876543210@ybl', 150, 600, [1, 2, 1, 2], [14, 21], false],
];

/** @returns {{body:string,date:number}[]} */
export function demoMessages(now = Date.now()) {
  const r = rng(42);
  const pick = arr => arr[Math.floor(r() * arr.length)];
  const between = (a, b) => Math.round((a + r() * (b - a)) / 5) * 5 - (r() < 0.4 ? 1 : 0);
  const msgs = [];
  const today = new Date(now);

  for (let back = 3; back >= 0; back--) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const lastDay = back === 0 ? today.getDate() : new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const scale = back === 0 ? lastDay / new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate() : 1;
    const at = (day, hour) => new Date(first.getFullYear(), first.getMonth(), day, hour, Math.floor(r() * 60));
    const idx = 3 - back;

    // Money in
    if (lastDay >= 1) msgs.push({ body: CREDIT(16000, 'papa.sharma@oksbi', at(1, 9)), date: at(1, 9).getTime() });
    if (idx === 2 && lastDay >= 18) msgs.push({ body: CREDIT(2500, 'mom.sharma@okhdfcbank', at(18, 20)), date: at(18, 20).getTime() });

    // Fixed monthly payments
    const fixed = [
      [5, 'Spotify', 119, MANDATE], [12, 'Netflix', 199, MANDATE], [20, 'Jio Prepaid', 349, null], [3, 'Hostel Mess', 2800, null],
    ];
    for (const [day, name, a, fmt] of fixed) {
      if (day > lastDay) continue;
      const d = at(day, 10);
      const body = fmt ? fmt(a, name, d) : UPI[0](a, name.toLowerCase().replace(/\s+/g, '.') + '@icici', d, name);
      msgs.push({ body, date: d.getTime() });
    }

    for (const [name, vpa, min, max, times, hours, weekendOnly, viaCard] of PATTERNS) {
      const n = Math.round(times[idx] * scale);
      for (let i = 0; i < n; i++) {
        let day = 1 + Math.floor(r() * lastDay);
        if (weekendOnly) {
          for (let tries = 0; tries < 10 && ![5, 6].includes(at(day, 12).getDay()); tries++) day = 1 + Math.floor(r() * lastDay);
        }
        const hour = pick(hours);
        const d = at(day, hour);
        if (d.getTime() > now) continue;
        const a = between(min, max);
        const body = viaCard ? CARD(a, name, d) : (/@ok|^\d+@/.test(vpa) ? UPI[0] : pick(UPI))(a, vpa, d, name);
        msgs.push({ body, date: d.getTime() });
      }
    }
  }

  // A few messages the parser should ignore
  msgs.push({ body: '482913 is your OTP for txn of Rs 499.00 at AMAZON. Valid for 10 mins. Do not share.', date: now - 86400000 });
  msgs.push({ body: 'Your UPI mandate for Rs 199.00 to NETFLIX will be debited on 12-12-26.', date: now - 2 * 86400000 });
  return msgs;
}

export const DEFAULT_BUDGETS = { __total: 18000, food: 3500, groceries: 2200, transport: 1800, dining: 1500, nightlife: 2500, shopping: 1500, subscriptions: 400 };
