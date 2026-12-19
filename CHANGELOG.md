# Changelog

## 0.2.0 - 2026-12-19
- Bulk CSV mode: upload a CSV or Amazon flat file, catalog summary, most common problems, sortable list of listings, open any listing in the single checker, copy results as CSV
- Flat file support: tab-separated files, header row found below template rows
- Optional per-row marketplace column
- Score: any error now caps the score at 69
- Trademark symbols no longer reported twice as emoji

## 0.1.0 - 2026-12-19
- First release
- Title: 75-character limit (200 for UAE, SA, EG, TR and media), banned and restricted characters, repeated words, emoji, promotional words, brand first, ALL CAPS
- Item Highlights: 125 characters, only when the title is within limit
- Bullets: count, length (255, or 500 for Vendor Central), emoji, special characters, ASINs, placeholders, guarantees, contact details
- Description: length, HTML, contact details, guarantees
- Backend search terms: byte count per marketplace, repeats, words already in title, stop words, brand, subjective words
- Cleaned text output and copyable report
