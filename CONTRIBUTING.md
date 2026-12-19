# Contributing

Thanks for helping. This project is small on purpose: one rules file, one page, no build step.

## Report a wrong rule
Amazon changes rules often. If a check is wrong or out of date, open an issue with:
- the marketplace (for example amazon.in)
- the text you tested
- what the tool said, and what Amazon actually did
- a link to the Seller Central page or announcement, if you have one

## Add or change a rule
1. Edit `rules.js`. Each field has its own `check...` function.
2. Add a test in `test/rules.test.js` that fails before your change and passes after.
3. Run `npm test` (Node 18 or newer, no install needed).
4. Update the rules table in `index.html` and `README.md` if the rule is user-facing.
5. Open a pull request that explains the source of the rule.

## Ideas we would welcome
- Category-specific limits (apparel, jewellery, etc.)
- Hindi and regional-language interface text
- Flipkart, Myntra and Meesho rule sets
- Support for more flat file column names from other categories
