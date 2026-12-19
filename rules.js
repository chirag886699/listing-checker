/*!
 * Listing Checker rules engine
 * Checks an Amazon product listing (title, item highlights, bullets,
 * description, backend search terms) against published listing rules.
 * Works in the browser (window.ListingRules) and in Node (require).
 * MIT License. Not affiliated with or endorsed by Amazon.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ListingRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Marketplace settings ----------
  // title: max title characters (75-character rule from 27 July 2026; not applied in AE, SA, EG, TR)
  // backend: max bytes for generic keywords (spaces and punctuation not counted)
  const MARKETS = {
    IN: { name: 'India (amazon.in)', title: 75, backend: 200 },
    US: { name: 'United States (amazon.com)', title: 75, backend: 249 },
    UK: { name: 'United Kingdom (amazon.co.uk)', title: 75, backend: 249 },
    CA: { name: 'Canada (amazon.ca)', title: 75, backend: 249 },
    DE: { name: 'Germany (amazon.de)', title: 75, backend: 249 },
    FR: { name: 'France (amazon.fr)', title: 75, backend: 249 },
    IT: { name: 'Italy (amazon.it)', title: 75, backend: 249 },
    ES: { name: 'Spain (amazon.es)', title: 75, backend: 249 },
    AU: { name: 'Australia (amazon.com.au)', title: 75, backend: 249 },
    JP: { name: 'Japan (amazon.co.jp)', title: 75, backend: 500 },
    AE: { name: 'UAE (amazon.ae)', title: 200, backend: 249 },
    SA: { name: 'Saudi Arabia (amazon.sa)', title: 200, backend: 249 },
    EG: { name: 'Egypt (amazon.eg)', title: 200, backend: 249 },
    TR: { name: 'Türkiye (amazon.com.tr)', title: 200, backend: 249 }
  };

  const LIMITS = {
    mediaTitle: 200,
    highlights: 125,
    bulletMin: 10,
    bulletMax: 255,
    bulletMaxVendor: 500,
    bulletsRequired: 3,
    description: 2000
  };

  // ---------- Word lists ----------
  const STOP = new Set('a an and are as at be by for from in is it of on or the to with'.split(' '));
  const TITLE_BANNED = /[!$?_{}^¬¦]/g;
  const TITLE_RESTRICTED = /[~#<>*]/g;
  const BULLET_SPECIAL = /[™®€…†‡¢£¥©±~]/g;
  const EMOJI = /(?![™®©])[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu;
  const ASIN = /\bB0[A-Z0-9]{8}\b/i;
  const URL = /(https?:\/\/|www\.)\S+|\b[\w-]+\.(com|in|net|org|co)\b(\/\S*)?/i;
  const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;
  const PHONE = /(\+91[\s-]?)?\b[6-9]\d{9}\b|\+\d{1,3}[\s-]?\d{6,}/;
  const PROMO = /\b(best[\s-]?sell(er|ing)|top[\s-]rated|#1|no\.?\s?1|free (shipping|delivery)|on sale|sale|discount(ed)?|offer|limited time|hot (item|deal|sale)|new arrival|cheapest|lowest price|deal of the day)\b/i;
  const GUARANTEE = /\b(money[\s-]?back|full refund|refund(able)?|100%\s*satisfaction|satisfaction guarantee(d)?|risk[\s-]?free|lifetime guarantee)\b/i;
  const PLACEHOLDER_WHOLE = /^(n\/?a|not applicable|-|none|tbd)$/i;
  const PLACEHOLDER_ANY = /\b(tbd|to be decided|yet to decide|not eligible|copy pending|lorem ipsum)\b/i;
  const SUBJECTIVE = new Set('best amazing awesome cheap cheapest top new latest sale offer discount free premium perfect great excellent'.split(' '));

  // ---------- Helpers ----------
  const chars = (s) => Array.from(s || '').length;
  const bytes = (s) => new TextEncoder().encode(s || '').length;
  const uniq = (a) => Array.from(new Set(a));
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function words(s) {
    return (s || '').toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu) || [];
  }

  // Very small stemmer so "bottle" and "bottles" count as the same word
  function stem(w) {
    if (w.length > 4 && /ies$/.test(w)) return w.slice(0, -3) + 'y';
    if (w.length > 4 && /(ches|shes|sses|xes)$/.test(w)) return w.slice(0, -2);
    if (w.length > 3 && /[^s]s$/.test(w)) return w.slice(0, -1);
    return w;
  }

  function withoutBrand(text, brand) {
    if (!brand) return text || '';
    return (text || '').replace(new RegExp(escRe(brand.trim()), 'gi'), ' ');
  }

  function found(re, s) {
    const m = (s || '').match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g'));
    return m ? uniq(m) : [];
  }

  // Bytes Amazon counts for backend search terms: no spaces, no ; , . punctuation
  function backendBytes(s) {
    return bytes((s || '').replace(/[\s;,.]+/g, ''));
  }

  function issue(list, field, sev, msg, fix) {
    list.push({ field, sev, msg, fix: fix || '' });
  }

  // ---------- Cleaners ----------
  function cleanTitle(t, brand) {
    let brandPart = '';
    let s = (t || '');
    if (brand && s.toLowerCase().includes(brand.toLowerCase())) {
      // keep brand exactly as written
      const re = new RegExp(escRe(brand), 'i');
      brandPart = s.match(re)[0];
      s = s.replace(re, '\u0000');
    }
    s = s.replace(TITLE_BANNED, ' ').replace(EMOJI, '').replace(/\s{2,}/g, ' ').trim();
    return s.replace('\u0000', brandPart);
  }

  function cleanBullet(b) {
    return (b || '')
      .replace(EMOJI, '')
      .replace(BULLET_SPECIAL, '')
      .replace(/^[\s\-•*·]+/, '')
      .replace(/[.!?]+\s*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .replace(/^\p{Ll}/u, (c) => c.toUpperCase());
  }

  function cleanBackend(s, opts) {
    const o = opts || {};
    const limit = o.limit || 249;
    const skip = new Set(words((o.title || '') + ' ' + (o.brand || '')).map(stem));
    const seen = new Set();
    const out = [];
    for (const w of words(s)) {
      const st = stem(w);
      if (STOP.has(w) || skip.has(st) || seen.has(st) || ASIN.test(w) || SUBJECTIVE.has(w)) continue;
      seen.add(st);
      const next = out.concat(w).join(' ');
      if (backendBytes(next) > limit) break;
      out.push(w);
    }
    return out.join(' ');
  }

  // ---------- Field checks ----------
  function checkTitle(L, ctx, list) {
    const t = (L.title || '').trim();
    const limit = L.media ? LIMITS.mediaTitle : ctx.market.title;
    const n = chars(t);
    const out = { length: n, limit };
    if (!t) { issue(list, 'title', 'error', 'Title is empty.'); return out; }

    if (n > limit) {
      issue(list, 'title', 'error', `Title is ${n} characters. The limit here is ${limit}, spaces included.`,
        limit === 75 ? 'Keep brand, product type, key spec and size. Move extra features to Item Highlights (125 characters) or bullets. Over-limit titles can be rewritten by Amazon.' : 'Cut repeated or minor details.');
    } else if (limit === 75 && n > 60) {
      issue(list, 'title', 'info', `Title is ${n}/75 characters. Fine, but little room is left.`);
    }

    const noBrand = withoutBrand(t, L.brand);
    const banned = found(TITLE_BANNED, noBrand);
    if (banned.length) issue(list, 'title', 'error', `Banned characters in title: ${banned.join(' ')}`, 'Remove them. They are allowed only inside a registered brand name.');
    const restricted = found(TITLE_RESTRICTED, noBrand);
    if (restricted.length) issue(list, 'title', 'warning', `Restricted characters in title: ${restricted.join(' ')}`, 'Allowed only in model numbers or measurements, like "Style #4301" or "<10 kg".');
    const em = found(EMOJI, t);
    if (em.length) issue(list, 'title', 'error', 'Emoji or symbols in title.', 'Remove all emoji and decorative symbols.');

    // repeated words (more than twice), brand words and stop words ignored
    const brandWords = new Set(words(L.brand).map(stem));
    const counts = {};
    for (const w of words(noBrand)) {
      if (STOP.has(w) || /^\d+$/.test(w) || brandWords.has(stem(w))) continue;
      const s = stem(w);
      counts[s] = (counts[s] || 0) + 1;
    }
    const rep = Object.keys(counts).filter((k) => counts[k] > 2);
    if (rep.length) issue(list, 'title', 'error', `Words used more than twice: ${rep.join(', ')}`, 'A word (including plural forms) may appear at most twice in the title.');

    const promo = t.match(PROMO);
    if (promo) issue(list, 'title', 'error', `Promotional wording in title: "${promo[0]}"`, 'Remove sales claims like "best seller", "sale", "offer" or "free delivery".');

    if (L.brand && !t.toLowerCase().startsWith(L.brand.trim().toLowerCase()))
      issue(list, 'title', 'warning', 'Title does not start with the brand name.', 'Amazon asks for the brand first, then the product type.');

    const caps = (noBrand.match(/\b[A-Z]{5,}\b/g) || []);
    if (caps.length) issue(list, 'title', 'warning', `Words in ALL CAPS: ${uniq(caps).join(', ')}`, 'Use normal capitalisation, except for real acronyms.');

    if (ASIN.test(t)) issue(list, 'title', 'error', 'Title contains an ASIN.', 'Remove it.');
    if (/\s{2,}/.test(t)) issue(list, 'title', 'info', 'Double spaces in title.', 'Use single spaces.');
    return out;
  }

  function checkHighlights(L, ctx, list, titleOut) {
    const h = (L.highlights || '').trim();
    const n = chars(h);
    const out = { length: n, limit: LIMITS.highlights };
    if (!h) {
      if (titleOut.limit === 75)
        issue(list, 'highlights', 'info', 'Item Highlights is empty.', 'It is an extra 125-character searchable line shown with the title. Use it for features cut from the title.');
      return out;
    }
    if (n > LIMITS.highlights) issue(list, 'highlights', 'error', `Item Highlights is ${n} characters. The limit is 125.`);
    if (titleOut.length > titleOut.limit) issue(list, 'highlights', 'error', 'Item Highlights is accepted only when the title is within its limit.', 'Fix the title length first.');
    const banned = found(TITLE_BANNED, withoutBrand(h, L.brand));
    if (banned.length) issue(list, 'highlights', 'warning', `Special characters in Item Highlights: ${banned.join(' ')}`);
    if (found(EMOJI, h).length) issue(list, 'highlights', 'error', 'Emoji in Item Highlights.');
    const promo = h.match(PROMO);
    if (promo) issue(list, 'highlights', 'error', `Promotional wording: "${promo[0]}"`);
    const tw = new Set(words(L.title).filter((w) => !STOP.has(w)).map(stem));
    const dup = uniq(words(h).filter((w) => !STOP.has(w) && !/^\d+$/.test(w) && tw.has(stem(w))));
    if (dup.length > 3) issue(list, 'highlights', 'warning', `Repeats title words: ${dup.join(', ')}`, 'Use new words here to reach more searches.');
    return out;
  }

  function checkBullets(L, ctx, list) {
    const max = L.vendor ? LIMITS.bulletMaxVendor : LIMITS.bulletMax;
    const items = (L.bullets || []).map((b) => (b || '').trim());
    const filled = items.filter(Boolean);
    const out = { count: filled.length, lengths: items.map(chars), limit: max };
    if (filled.length < LIMITS.bulletsRequired)
      issue(list, 'bullets', 'error', `Only ${filled.length} bullet point${filled.length === 1 ? '' : 's'}. Add at least ${LIMITS.bulletsRequired}.`);

    const seen = new Map();
    items.forEach((b, i) => {
      if (!b) return;
      const f = `bullet${i + 1}`;
      const n = chars(b);
      if (n <= LIMITS.bulletMin) issue(list, f, 'error', `Bullet ${i + 1} is too short (${n} characters). It needs more than ${LIMITS.bulletMin}.`);
      if (n >= max) issue(list, f, 'error', `Bullet ${i + 1} is ${n} characters. Keep it under ${max}.`);
      const em = found(EMOJI, b);
      if (em.length) issue(list, f, 'error', `Bullet ${i + 1} has emoji or symbols: ${em.join(' ')}`, 'Emoji are not allowed in bullets.');
      const sp = found(BULLET_SPECIAL, b);
      if (sp.length) issue(list, f, 'error', `Bullet ${i + 1} has special characters: ${sp.join(' ')}`, 'Remove ™ ® © currency signs and similar symbols.');
      if (ASIN.test(b)) issue(list, f, 'error', `Bullet ${i + 1} contains an ASIN.`);
      if (PLACEHOLDER_WHOLE.test(b) || PLACEHOLDER_ANY.test(b)) issue(list, f, 'error', `Bullet ${i + 1} has placeholder text.`, 'Write real product information.');
      const g = b.match(GUARANTEE);
      if (g) issue(list, f, 'error', `Bullet ${i + 1} has a refund or guarantee claim: "${g[0]}"`, 'Refund and guarantee claims are not allowed. A manufacturer warranty is fine.');
      if (URL.test(b) || EMAIL.test(b) || PHONE.test(b)) issue(list, f, 'error', `Bullet ${i + 1} has a link, email or phone number.`);
      const p = b.match(PROMO);
      if (p) issue(list, f, 'warning', `Bullet ${i + 1} has promotional wording: "${p[0]}"`);
      if (/^[\s\-•*·]/.test(b)) issue(list, f, 'warning', `Bullet ${i + 1} starts with a symbol.`, 'Amazon adds the bullet mark itself.');
      else if (/^\p{Ll}/u.test(b)) issue(list, f, 'warning', `Bullet ${i + 1} starts with a small letter.`, 'Start with a capital letter.');
      if (/[.!?]\s*$/.test(b)) issue(list, f, 'info', `Bullet ${i + 1} ends with punctuation.`, 'Write bullets as fragments without end punctuation.');
      const key = words(b).join(' ');
      if (seen.has(key)) issue(list, f, 'warning', `Bullet ${i + 1} is the same as bullet ${seen.get(key) + 1}.`);
      else seen.set(key, i);
    });
    return out;
  }

  function checkDescription(L, ctx, list) {
    const d = (L.description || '').trim();
    const n = chars(d);
    const out = { length: n, limit: LIMITS.description };
    if (!d) { issue(list, 'description', 'info', 'Description is empty.', 'Brands with A+ content can skip it; others should add one.'); return out; }
    if (n > LIMITS.description) issue(list, 'description', 'error', `Description is ${n} characters. The limit is ${LIMITS.description}.`);
    if (/<\/?[a-z][^>]*>/i.test(d)) issue(list, 'description', 'warning', 'Description contains HTML tags.', 'HTML is often stripped or rejected. Use plain text and line breaks.');
    if (URL.test(d) || EMAIL.test(d) || PHONE.test(d)) issue(list, 'description', 'error', 'Description has a link, email or phone number.');
    const g = d.match(GUARANTEE);
    if (g) issue(list, 'description', 'error', `Refund or guarantee claim: "${g[0]}"`);
    if (found(EMOJI, d).length) issue(list, 'description', 'warning', 'Emoji in description.');
    if (ASIN.test(d)) issue(list, 'description', 'error', 'Description contains an ASIN.');
    return out;
  }

  function checkBackend(L, ctx, list) {
    const s = (L.backend || '').trim();
    const limit = ctx.market.backend;
    const b = backendBytes(s);
    const out = { bytes: b, limit, chars: chars(s.replace(/[\s;,.]+/g, '')) };
    if (!s) { issue(list, 'backend', 'warning', 'Backend search terms are empty.', `You have ${limit} bytes for synonyms, spellings and other languages.`); return out; }
    if (b > limit) issue(list, 'backend', 'error', `Backend search terms are ${b} bytes. The limit is ${limit}.`, 'If the limit is crossed, the whole field can be ignored. Cut words.');
    else if (b < limit * 0.5) issue(list, 'backend', 'info', `Only ${b} of ${limit} bytes used.`, 'Add synonyms, other spellings and Hindi or regional words.');
    if (out.chars !== b) issue(list, 'backend', 'info', `Non-English letters use more bytes (${out.chars} characters = ${b} bytes).`, 'Devanagari and most Indian scripts take 3 bytes per letter.');

    const ws = words(s);
    const counts = {};
    ws.forEach((w) => { const k = stem(w); counts[k] = (counts[k] || 0) + 1; });
    const rep = Object.keys(counts).filter((k) => counts[k] > 1);
    if (rep.length) issue(list, 'backend', 'warning', `Repeated words: ${rep.join(', ')}`, 'Each word only needs to appear once.');

    const tw = new Set(words((L.title || '') + ' ' + (L.highlights || '')).map(stem));
    const inTitle = uniq(ws.filter((w) => !STOP.has(w) && tw.has(stem(w))));
    if (inTitle.length) issue(list, 'backend', 'warning', `Already in title or highlights: ${inTitle.join(', ')}`, 'These are already indexed. Use the bytes for new words.');

    const stops = uniq(ws.filter((w) => STOP.has(w)));
    if (stops.length) issue(list, 'backend', 'info', `Stop words: ${stops.join(', ')}`, 'Words like "for", "the", "with" are not needed.');
    if (/[;,]/.test(s)) issue(list, 'backend', 'info', 'Commas or semicolons used.', 'Separate words with spaces only.');
    if (ASIN.test(s)) issue(list, 'backend', 'error', 'Backend search terms contain an ASIN.');
    if (L.brand && words(s).some((w) => words(L.brand).includes(w))) issue(list, 'backend', 'warning', 'Your brand name is in search terms.', 'The brand is already indexed. Never add other brands.');
    const subj = uniq(ws.filter((w) => SUBJECTIVE.has(w)));
    if (subj.length) issue(list, 'backend', 'warning', `Subjective or temporary words: ${subj.join(', ')}`, 'Words like "best", "new", "sale" are not allowed.');
    return out;
  }

  // ---------- Main ----------
  function check(listing, options) {
    const L = listing || {};
    const market = MARKETS[(options && options.market) || L.market || 'IN'] || MARKETS.IN;
    const ctx = { market };
    const list = [];
    const fields = {};
    fields.title = checkTitle(L, ctx, list);
    fields.highlights = checkHighlights(L, ctx, list, fields.title);
    fields.bullets = checkBullets(L, ctx, list);
    fields.description = checkDescription(L, ctx, list);
    fields.backend = checkBackend(L, ctx, list);

    const errors = list.filter((i) => i.sev === 'error').length;
    const warnings = list.filter((i) => i.sev === 'warning').length;
    // any error caps the score at 69, so 70+ always means "no errors"
    let score = Math.max(0, 100 - errors * 12 - warnings * 4);
    if (errors) score = Math.min(score, 69);

    const cleaned = {
      title: cleanTitle(L.title, L.brand),
      bullets: (L.bullets || []).map((b) => (b ? cleanBullet(b) : '')),
      backend: cleanBackend(L.backend, { limit: market.backend, title: (L.title || '') + ' ' + (L.highlights || ''), brand: L.brand })
    };
    return { market, score, errors, warnings, issues: list, fields, cleaned };
  }

  // ---------- Bulk CSV ----------
  // RFC 4180 style parser: quotes, escaped quotes, commas and new lines inside quotes.
  // Detects tab-separated files (Amazon flat files are often .txt with tabs).
  function parseCSV(text) {
    const src = String(text || '').replace(/^\uFEFF/, '');
    const firstLine = src.split(/\r?\n/, 1)[0] || '';
    const sep = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t' : ',';
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) {
        if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim() !== ''));
  }

  // Column names we understand, including Amazon flat file attribute names
  const COLS = {
    sku: ['sku', 'item_sku', 'seller_sku', 'contribution_sku'],
    asin: ['asin', 'external_product_id'],
    brand: ['brand', 'brand_name'],
    title: ['title', 'item_name', 'product_name', 'product_title'],
    highlights: ['highlights', 'item_highlights', 'title_differentiation', 'title_differentiation_value'],
    description: ['description', 'product_description'],
    backend: ['backend', 'search_terms', 'generic_keywords', 'generic_keywords1', 'keywords', 'backend_keywords'],
    market: ['market', 'marketplace']
  };
  const normHead = (h) => String(h || '').toLowerCase().trim().replace(/[\s.#-]+/g, '_').replace(/_+$/, '');

  function mapHeaders(header) {
    const map = { bullets: [] };
    header.forEach((h, i) => {
      const n = normHead(h);
      for (const k in COLS) if (map[k] === undefined && COLS[k].includes(n)) map[k] = i;
      const b = n.match(/^(bullet|bullet_point|bullet_points|key_product_features|feature)_?(\d)$/);
      if (b && +b[2] >= 1 && +b[2] <= 5) map.bullets[+b[2] - 1] = i;
    });
    return map;
  }

  // Finds the header row (flat files have 1-3 template rows on top)
  // Picks the row with the most known columns; on a tie the lower row wins,
  // because flat files put friendly labels above the machine names.
  function findHeader(rows) {
    let best = null;
    for (let i = 0; i < Math.min(rows.length, 6); i++) {
      const m = mapHeaders(rows[i]);
      if (m.title === undefined) continue;
      const n = Object.keys(COLS).filter((k) => m[k] !== undefined).length + m.bullets.filter((x) => x !== undefined).length;
      if (!best || n >= best.n) best = { index: i, map: m, n };
    }
    return best;
  }

  function checkRows(text, options) {
    const rows = parseCSV(text);
    const h = findHeader(rows);
    if (!h) return { error: 'No title column found. Name it "title" or "item_name".', results: [] };
    const o = options || {};
    const results = [];
    for (let r = h.index + 1; r < rows.length; r++) {
      const row = rows[r];
      const get = (i) => (i === undefined ? '' : (row[i] || '').trim());
      // skip flat-file description rows like "Required" or example rows with no title
      if (!get(h.map.title)) continue;
      const L = {
        sku: get(h.map.sku), asin: get(h.map.asin),
        brand: get(h.map.brand), title: get(h.map.title), highlights: get(h.map.highlights),
        bullets: [0, 1, 2, 3, 4].map((i) => get(h.map.bullets[i])),
        description: get(h.map.description), backend: get(h.map.backend),
        vendor: !!o.vendor, media: !!o.media
      };
      const mk = (get(h.map.market) || o.market || 'IN').toUpperCase();
      L.market = MARKETS[mk] ? mk : (o.market || 'IN');
      results.push({ row: r + 1, listing: L, result: check(L) });
    }
    const found = Object.keys(COLS).filter((k) => h.map[k] !== undefined).concat(h.map.bullets.filter((x) => x !== undefined).length ? ['bullets'] : []);
    return { results, headerRow: h.index + 1, columns: found };
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function resultsToCSV(results) {
    const head = ['row', 'sku', 'asin', 'score', 'errors', 'warnings', 'title_length', 'backend_bytes', 'issues', 'clean_title', 'clean_backend'];
    const lines = [head.join(',')];
    for (const x of results) {
      const r = x.result;
      lines.push([
        x.row, x.listing.sku, x.listing.asin, r.score, r.errors, r.warnings,
        r.fields.title.length, r.fields.backend.bytes,
        r.issues.filter((i) => i.sev !== 'info').map((i) => `[${i.sev}] ${i.msg}`).join(' | '),
        r.cleaned.title, r.cleaned.backend
      ].map(csvCell).join(','));
    }
    return lines.join('\n');
  }

  return { check, checkRows, parseCSV, mapHeaders, resultsToCSV, MARKETS, LIMITS, backendBytes, cleanTitle, cleanBullet, cleanBackend, stem, words, chars };
});
