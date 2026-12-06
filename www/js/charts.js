// Small dependency-free SVG charts.

const NS = 'http://www.w3.org/2000/svg';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const k = n => n >= 100000 ? (n / 100000).toFixed(1) + 'L' : n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(Math.round(n));

/** Donut chart. segments: [{value, color, label}] */
export function donut(segments, center, sub) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  const R = 70, r = 48, cx = 90, cy = 90, gap = segments.length > 1 ? 0.012 : 0;
  let a0 = -Math.PI / 2;
  const paths = segments.filter(s => s.value > 0).map(s => {
    const sweep = (s.value / total) * Math.PI * 2;
    const a1 = a0 + sweep;
    const s0 = a0 + gap, s1 = Math.max(s0 + 0.001, a1 - gap);
    const large = s1 - s0 > Math.PI ? 1 : 0;
    const p = (rad, ang) => `${cx + rad * Math.cos(ang)} ${cy + rad * Math.sin(ang)}`;
    const d = sweep >= Math.PI * 2 - 0.001
      ? `M ${p(R, 0)} A ${R} ${R} 0 1 1 ${p(R, Math.PI)} A ${R} ${R} 0 1 1 ${p(R, 0)} M ${p(r, 0)} A ${r} ${r} 0 1 0 ${p(r, Math.PI)} A ${r} ${r} 0 1 0 ${p(r, 0)} Z`
      : `M ${p(R, s0)} A ${R} ${R} 0 ${large} 1 ${p(R, s1)} L ${p(r, s1)} A ${r} ${r} 0 ${large} 0 ${p(r, s0)} Z`;
    a0 = a1;
    return `<path d="${d}" fill="${s.color}" fill-rule="evenodd"><title>${esc(s.label)}</title></path>`;
  }).join('');
  return `<svg viewBox="0 0 180 180" class="donut" role="img">${paths}
    <text x="90" y="88" text-anchor="middle" class="donut-big">${esc(center)}</text>
    <text x="90" y="108" text-anchor="middle" class="donut-sub">${esc(sub)}</text></svg>`;
}

/** Stacked monthly bars. months: [{label, segments:[{value,color,label}], highlight}] */
export function stackedBars(months, budget) {
  const W = 340, H = 190, pad = { l: 34, r: 8, t: 12, b: 24 };
  const max = Math.max(budget || 0, ...months.map(m => m.segments.reduce((s, x) => s + x.value, 0))) * 1.08 || 1;
  const bw = Math.min(38, (W - pad.l - pad.r) / months.length * 0.6);
  const step = (W - pad.l - pad.r) / months.length;
  const y = v => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  let out = '';
  for (let i = 0; i <= 3; i++) {
    const v = (max / 1.08) * i / 3;
    out += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pad.l - 5}" y="${y(v) + 3}" text-anchor="end" class="axis">${k(v)}</text>`;
  }
  months.forEach((m, i) => {
    const x = pad.l + step * i + (step - bw) / 2;
    let acc = 0;
    for (const s of m.segments) {
      if (!s.value) continue;
      const y0 = y(acc), y1 = y(acc + s.value);
      out += `<rect x="${x}" y="${y1}" width="${bw}" height="${Math.max(0.5, y0 - y1)}" fill="${s.color}" opacity="${m.highlight ? 1 : 0.55}"><title>${esc(s.label)}</title></rect>`;
      acc += s.value;
    }
    out += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" class="axis${m.highlight ? ' strong' : ''}">${esc(m.label)}</text>`;
    if (acc > 0) out += `<text x="${x + bw / 2}" y="${y(acc) - 4}" text-anchor="middle" class="axis${m.highlight ? ' strong' : ''}">${k(acc)}</text>`;
  });
  if (budget) out += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(budget)}" y2="${y(budget)}" class="budget-line"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${out}</svg>`;
}

/** Cumulative spend through the month vs an even-pace budget line. */
export function paceChart(cumulative, budget, todayIdx, prevCumulative) {
  const W = 340, H = 150, pad = { l: 34, r: 8, t: 10, b: 20 };
  const n = cumulative.length;
  const shown = cumulative.slice(0, todayIdx + 1);
  const max = Math.max(budget || 0, ...cumulative.slice(0, todayIdx + 1), ...(prevCumulative || [0])) * 1.08 || 1;
  const x = i => pad.l + (W - pad.l - pad.r) * (i / (n - 1));
  const y = v => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  let out = '';
  for (let i = 0; i <= 2; i++) { const v = (max / 1.08) * i / 2; out += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${pad.l - 5}" y="${y(v) + 3}" text-anchor="end" class="axis">${k(v)}</text>`; }
  for (const d of [1, 10, 20, n]) out += `<text x="${x(d - 1)}" y="${H - 5}" text-anchor="middle" class="axis">${d}</text>`;
  if (budget) out += `<line x1="${x(0)}" y1="${y(0)}" x2="${x(n - 1)}" y2="${y(budget)}" class="budget-line"/>`;
  if (prevCumulative) out += `<polyline points="${prevCumulative.slice(0, n).map((v, i) => `${x(i)},${y(v)}`).join(' ')}" class="prev-line"/>`;
  const pts = shown.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  out += `<polygon points="${x(0)},${y(0)} ${pts} ${x(shown.length - 1)},${y(0)}" class="area"/><polyline points="${pts}" class="main-line"/>`;
  out += `<circle cx="${x(shown.length - 1)}" cy="${y(shown[shown.length - 1])}" r="3.5" class="dot"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="chart">${out}</svg>`;
}

export { NS };
