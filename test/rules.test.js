// Run with: node --test   (Node 18+)
const test = require('node:test');
const assert = require('node:assert');
const R = require('../rules.js');

const has = (res, field, sev, text) =>
  res.issues.some((i) => i.field.startsWith(field) && i.sev === sev && i.msg.toLowerCase().includes(text.toLowerCase()));

const good = {
  market: 'IN',
  brand: 'Kitchora',
  title: 'Kitchora Stainless Steel Water Bottle 1 Litre, Leak Proof, Silver',
  highlights: 'Double wall insulated flask keeps drinks cold 24 hours and hot 12 hours; BPA free lid for gym and office',
  bullets: [
    'Keeps drinks cold for 24 hours and hot for 12 hours with double wall vacuum insulation',
    'Food grade 304 stainless steel body; no metallic taste and easy to clean',
    'Leak proof screw cap fits in bags without spills during travel',
    'Slim shape fits most car cup holders and cycle bottle cages',
    'In the box: 1 bottle; 1 year manufacturer warranty'
  ],
  description: 'A simple steel bottle for daily use at home, office, school and gym.',
  backend: 'flask thermos sipper insulated vacuum hot cold gym office school kids men women steel ki bottle'
};

test('a clean listing has no errors', () => {
  const r = R.check(good);
  assert.strictEqual(r.errors, 0, JSON.stringify(r.issues.filter((i) => i.sev === 'error'), null, 2));
  assert.ok(r.score >= 80);
});

test('title over 75 characters fails in India but passes in UAE', () => {
  const t = 'Kitchora Stainless Steel Water Bottle 1 Litre Leak Proof Double Wall Insulated Flask for Gym Office';
  assert.ok(has(R.check({ ...good, title: t }), 'title', 'error', 'characters'));
  assert.ok(!has(R.check({ ...good, title: t, market: 'AE' }), 'title', 'error', 'characters'));
});

test('media titles use 200 limit', () => {
  const t = 'A'.repeat(100);
  assert.ok(!has(R.check({ ...good, brand: '', title: 'Book ' + t.toLowerCase(), media: true }), 'title', 'error', 'characters'));
});

test('banned characters, emoji and promo words in title', () => {
  const r = R.check({ ...good, title: 'Kitchora Bottle! Best Seller 🔥 {Steel}' });
  assert.ok(has(r, 'title', 'error', 'banned characters'));
  assert.ok(has(r, 'title', 'error', 'emoji'));
  assert.ok(has(r, 'title', 'error', 'promotional'));
});

test('banned character inside brand name is allowed', () => {
  const r = R.check({ ...good, brand: 'Yay!', title: 'Yay! Steel Water Bottle 1 Litre' });
  assert.ok(!has(r, 'title', 'error', 'banned characters'));
});

test('word used three times (plural counts) fails', () => {
  const r = R.check({ ...good, title: 'Kitchora Bottle Steel Bottles Gym Bottle Set' });
  assert.ok(has(r, 'title', 'error', 'more than twice'));
});

test('brand not first gives a warning', () => {
  assert.ok(has(R.check({ ...good, title: 'Steel Water Bottle by Kitchora 1 Litre' }), 'title', 'warning', 'brand'));
});

test('bullet rules', () => {
  const r = R.check({
    ...good,
    bullets: ['short', '✅ Premium steel™ bottle with money back guarantee.', 'Call 9876543210 for bulk orders today', 'N/A', '']
  });
  assert.ok(has(r, 'bullet1', 'error', 'too short'));
  assert.ok(has(r, 'bullet2', 'error', 'emoji'));
  assert.ok(has(r, 'bullet2', 'error', 'special characters'));
  assert.ok(has(r, 'bullet2', 'error', 'guarantee'));
  assert.ok(has(r, 'bullet3', 'error', 'phone'));
  assert.ok(has(r, 'bullet4', 'error', 'placeholder'));
});

test('fewer than 3 bullets fails', () => {
  assert.ok(has(R.check({ ...good, bullets: [good.bullets[0], '', '', '', ''] }), 'bullets', 'error', 'add at least'));
});

test('vendor bullets allow up to 500', () => {
  const long = 'Steel bottle ' + 'with extra detail '.repeat(16);
  assert.ok(has(R.check({ ...good, bullets: [long, ...good.bullets.slice(1)] }), 'bullet1', 'error', 'keep it under 255'));
  assert.ok(!has(R.check({ ...good, vendor: true, bullets: [long, ...good.bullets.slice(1)] }), 'bullet1', 'error', 'keep it under'));
});

test('backend bytes ignore spaces and punctuation, count Hindi as 3 bytes', () => {
  assert.strictEqual(R.backendBytes('ab cd, ef; gh.'), 8);
  assert.strictEqual(R.backendBytes('बोतल'), 12);
});

test('backend over limit, repeats and title words', () => {
  const r = R.check({ ...good, backend: 'flask flask steel ' + 'x'.repeat(200) });
  assert.ok(has(r, 'backend', 'error', 'bytes'));
  assert.ok(has(r, 'backend', 'warning', 'repeated'));
  assert.ok(has(r, 'backend', 'warning', 'already in title'));
});

test('backend limit differs by market', () => {
  const s = 'x'.repeat(220);
  assert.ok(has(R.check({ ...good, backend: s }), 'backend', 'error', 'bytes'));
  assert.ok(!has(R.check({ ...good, market: 'US', backend: s }), 'backend', 'error', 'bytes'));
});

test('cleaners', () => {
  assert.strictEqual(R.cleanTitle('Kitchora Bottle!! {Steel} 🔥', 'Kitchora'), 'Kitchora Bottle Steel');
  assert.strictEqual(R.cleanBullet('• ✅ keeps cold™.'), 'Keeps cold');
  const c = R.cleanBackend('the flask Flask steel best thermos', { title: 'Steel Bottle', limit: 249 });
  assert.strictEqual(c, 'flask thermos');
  assert.ok(R.backendBytes(R.cleanBackend('word '.repeat(10) + 'abcdefghij '.repeat(40), { limit: 50 })) <= 50);
});

// ---------- Bulk CSV ----------
test('CSV parser handles quotes, commas and new lines', () => {
  const rows = R.parseCSV('a,b\n"x, y","line1\nline2"\n"he said ""hi""",z\n');
  assert.deepStrictEqual(rows, [['a', 'b'], ['x, y', 'line1\nline2'], ['he said "hi"', 'z']]);
});

test('CSV parser detects tab-separated flat files', () => {
  assert.deepStrictEqual(R.parseCSV('item_sku\titem_name\nA1\tSteel, Bottle'), [['item_sku', 'item_name'], ['A1', 'Steel, Bottle']]);
});

test('checkRows reads simple headers', () => {
  const csv = 'sku,brand,title,bullet1,bullet2,bullet3,backend\n' +
    'S1,Kitchora,"Kitchora Steel Water Bottle 1 Litre, Silver",Keeps drinks cold for 24 hours,Food grade steel body,Leak proof screw cap,flask thermos\n' +
    'S2,Kitchora,Kitchora Bottle! Best Seller Bottle Bottle,short,,,\n';
  const out = R.checkRows(csv);
  assert.strictEqual(out.results.length, 2);
  assert.strictEqual(out.results[0].listing.sku, 'S1');
  assert.strictEqual(out.results[0].result.errors, 0);
  assert.ok(out.results[1].result.errors >= 4);
});

test('checkRows finds header below flat-file template rows and skips empty titles', () => {
  const csv = 'TemplateType=fptcustom\tVersion=2026\n' +
    'Seller SKU\tProduct Name\tBullet Point 1\n' +
    'item_sku\titem_name\tbullet_point1\n' +
    'A1\tKitchora Steel Bottle 1 Litre\tKeeps drinks cold for 24 hours\n' +
    'A2\t\t\n';
  const out = R.checkRows(csv);
  assert.strictEqual(out.headerRow, 3);
  assert.strictEqual(out.results.length, 1);
  assert.strictEqual(out.results[0].row, 4);
});

test('checkRows reports a missing title column', () => {
  assert.ok(R.checkRows('sku,price\nA,1').error);
});

test('results export to CSV with escaping', () => {
  const out = R.checkRows('sku,title\nS1,"Kitchora Bottle, Steel!"');
  const csv = R.resultsToCSV(out.results);
  assert.ok(csv.startsWith('row,sku,asin,score'));
  assert.strictEqual(R.parseCSV(csv)[1][1], 'S1');
});

test('any error caps the score below 70', () => {
  const r = R.check({ ...good, title: good.title + ' extra words to push it well past the limit' });
  assert.ok(r.errors >= 1 && r.score <= 69);
});
