import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoMessages } from '../www/js/demo.js';
import { parseSms } from '../www/js/parser.js';
import { categorize } from '../www/js/categories.js';
import { detectRecurring, compareMonths, monthKey } from '../www/js/analytics.js';

const NOW = new Date(2026, 11, 7, 20, 0).getTime();

test('demo SMS parse and categorise cleanly', () => {
  const msgs = demoMessages(NOW);
  const txns = msgs.map(m => parseSms(m.body, m.date)).filter(Boolean)
    .map(t => ({ ...t, category: t.type === 'credit' ? 'income' : categorize(t.merchantKey, t.vpa) }));
  assert.equal(txns.length, msgs.length - 2, 'all but the 2 noise messages parse');
  const other = txns.filter(t => t.category === 'other');
  assert.deepEqual(other.map(t => t.merchant), [], 'nothing falls into Other');
  const rec = detectRecurring(txns).map(r => r.merchant);
  for (const m of ['Spotify', 'Netflix', 'Jio Prepaid', 'Hostel Mess']) assert.ok(rec.includes(m), `recurring: ${m} in ${rec}`);
  assert.ok(compareMonths(txns, monthKey(NOW)).length > 3);
});
