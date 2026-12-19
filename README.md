# Listing Checker

A free, open-source tool that checks an Amazon product listing against current listing rules **before** you upload it.

Paste your title, item highlights, bullet points, description and backend search terms. It shows every rule break, explains how to fix it, and gives cleaned text you can copy.

- Runs fully in your browser. Nothing is uploaded.
- No install, no account, no build step. Open `index.html`.
- Built for Indian sellers first (amazon.in byte limits, Hindi byte counting), works for 14 marketplaces.
- **Bulk mode:** check a whole catalog from a CSV or an Amazon flat file, see the most common problems, and fix the worst listings first.

> Not affiliated with or endorsed by Amazon. Rules change. Always confirm in Seller Central before a large upload.

## Use it
- **Online:** https://chirag886699.github.io/listing-checker/
- **Offline:** download this repo and open `index.html` in any browser.
- **In code (Node 18+):**

```js
const { check } = require('./rules.js');
const result = check({
  market: 'IN',
  brand: 'Kitchora',
  title: 'Kitchora Stainless Steel Water Bottle 1 Litre, Leak Proof',
  bullets: ['Keeps drinks cold for 24 hours', 'Food grade steel body', 'Leak proof cap'],
  backend: 'flask thermos sipper'
});
console.log(result.score, result.issues);
```

## Bulk CSV mode
Open the **Bulk CSV** tab (or `index.html#bulk`) and upload a file. It reads:

| Column | Also accepted |
|---|---|
| `sku` | `item_sku`, `seller_sku` |
| `asin` | `external_product_id` |
| `brand` | `brand_name` |
| `title` | `item_name`, `product_name` |
| `item_highlights` | `highlights` |
| `bullet1` ... `bullet5` | `bullet_point1` ... `bullet_point5` |
| `description` | `product_description` |
| `generic_keywords` | `search_terms`, `backend` |
| `market` (optional) | `IN`, `US`, `UK` ... per row |

Amazon flat files (tab-separated `.txt` with template rows on top) work as they are. Try `examples/sample-catalog.csv`.

In code:
```js
const { checkRows, resultsToCSV } = require('./rules.js');
const out = checkRows(fs.readFileSync('catalog.csv', 'utf8'), { market: 'IN' });
fs.writeFileSync('report.csv', resultsToCSV(out.results));
```

## Score
Starts at 100, minus 12 per error and 4 per warning. Any error caps the score at 69, so 70 or more always means no errors.

## What it checks

| Field | Rule | Level |
|---|---|---|
| Title | 75 characters max, spaces included (200 in UAE, SA, EG, TR and media) | Error |
| Title | No `! $ ? _ { } ^ ¬ ¦` unless part of the brand name | Error |
| Title | `~ # < > *` only in model numbers or measurements | Warning |
| Title | No word more than twice (plurals count as the same word) | Error |
| Title | No emoji, ASINs or sales claims (best seller, sale, offer) | Error |
| Title | Brand first, no ALL CAPS words | Warning |
| Item highlights | 125 characters max, only when the title is within its limit | Error |
| Bullets | At least 3, each more than 10 and under 255 characters (500 for Vendor Central) | Error |
| Bullets | No emoji, ™ ® ©, currency signs, ASINs, placeholders, links or phone numbers | Error |
| Bullets | No refund or guarantee claims (warranty is fine) | Error |
| Bullets | Capital first letter, no end punctuation | Tip |
| Description | 2,000 characters max, no links, contact details or guarantees | Error |
| Search terms | 200 bytes on amazon.in, 249 on most stores, 500 on amazon.co.jp | Error |
| Search terms | No repeats, no title words, no brand names, no subjective words | Warning |

### Sources
- Amazon title policy update, effective 21 January 2025 (character limit, special characters, repeated words)
- Amazon bullet point update, effective 15 August 2024 (special characters, emoji, guarantee phrases)
- Amazon title update, effective 27 July 2026 (75-character titles, Item Highlights; not applied in AE, SA, EG, TR)
- Amazon search terms guidance (byte limits, spaces and punctuation not counted)

Some limits (amazon.in backend bytes, vendor bullet length) differ between sources. If you can confirm them from Seller Central, please open an issue.

## Run the tests
```
npm test
```
Needs Node 18 or newer. No packages to install.

## Host it free on GitHub Pages
1. Push this repo to GitHub.
2. Settings → Pages → Source: `main` branch, `/ (root)`.
3. Put the Pages link in this README and in `REPO_URL` inside `index.html`.

## Roadmap
- Category-specific limits
- Hindi interface
- Rule sets for Flipkart, Myntra and Meesho

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md). Bug reports about wrong or outdated rules are the most useful help.

## License
MIT
