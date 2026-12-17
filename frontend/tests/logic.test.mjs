/* the shared logic of the screens: npm test */
import assert from 'node:assert/strict';
import { before, test } from 'node:test';

globalThis.localStorage = { d: {}, getItem(k) { return this.d[k] ?? null; }, setItem(k, v) { this.d[k] = String(v); }, removeItem(k) { delete this.d[k]; } };
globalThis.location = { hash: '' };
const core = await import('../src/lib/core.js');
const { seedP, seedB } = await import('../src/lib/demo.js');
const { DICT } = await import('../src/lib/i18n.js');
const { Vault } = await import('../src/lib/vault.js');
const book = await import('../src/lib/book.js');

before(() => core.set({ P: seedP() }));

test('every text has French, Dutch and Estonian', () => {
  for (const [k, v] of Object.entries(DICT)) {
    assert.equal(v.length, 3, k);
    const holes = s => [...s.matchAll(/\{\d\}/g)].map(x => x[0]).sort().join();
    v.forEach(x => assert.equal(holes(x), holes(k), k));
  }
});
test('Canada and dollars come first', () => {
  assert.equal(core.DEF.region, 'Canada');
  assert.equal(core.money(1234.5), '$1,234.50');
});
test('the daily amount is the free money shared over the days left', () => {
  const c = core.calc();
  assert.ok(c.days > 0);
  assert.ok(Math.abs(c.free - (c.cash - c.bills - c.debt - c.keep)) < 0.01);
  assert.ok(Math.abs(c.daily - Math.max(0, c.free) / c.days) < 0.01);
});
test('a result from the server replaces the local one only for the same day', () => {
  const mine = core.calc(),
    other = { on: mine.t, free: 1, daily: 2, dry: null, lv: 'ok', fore: [5] };
  core.set({ outlook: other });
  assert.equal(core.calc().daily, 2);
  core.set({ outlook: { ...other, on: '2000-01-01' } });
  assert.equal(core.calc().daily, mine.daily);
  core.set({ outlook: null });
});
test('a monthly bill on the 31st stays at the end of shorter months', () => {
  const r = { freq: 'Monthly', next: '2026-01-31', day: 31 };
  assert.equal(core.nextOf(r), '2026-02-28');
  assert.equal(core.nextOf({ ...r, next: '2026-02-28' }), '2026-03-31');
});
test('yearly bills are shared over twelve months', () => {
  assert.equal(book.monthly({ freq: 'Yearly', amt: 120 }), 10);
});
test('the two-step code matches the RFC 6238 example', async () => {
  assert.equal(await Vault.totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 1), '287082');
});
test('the sample company adds up', () => {
  assert.ok(seedB().claims.length > 2);
});
test('each country and province has its own tax rates', () => {
  const first = (region, prov = '') => core.taxRates(region, prov)[0].join('+');
  assert.deepEqual(
    [first('Canada', 'Manitoba'), first('Canada', 'Ontario'), first('Canada', 'Nova Scotia'), first('Canada', 'Quebec'), first('Canada', 'Alberta')],
    ['5+7', '13+0', '14+0', '14.975+0', '5+0']
  );
  assert.deepEqual([first('France'), first('Netherlands'), first('Estonia'), first('United Kingdom')], ['20+0', '21+0', '24+0', '20+0']);
  for (const p of core.PROV) assert.ok(core.taxRates('Canada', p) !== core.taxRates('Canada', ''), p);
});
test('GST and RST are taken out of a Manitoba price separately', async () => {
  const { taxOf, pstOf, gross } = await import('../src/lib/company.js');
  assert.deepEqual([taxOf({ gross: 112, vat: 5, pst: 7 }), pstOf({ gross: 112, vat: 5, pst: 7 }), gross({ net: 100, vat: 5, pst: 7 })], [5, 7, 112]);
});
test('a category is guessed from the shop', () => {
  assert.equal(book.guessCategory('Tim Hortons', 'out'), 'Eating out');
  assert.equal(book.guessCategory('Uber Eats', 'out'), 'Eating out');
  assert.equal(book.guessCategory('Something new', 'out'), null);
});
