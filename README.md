# FileSure Company Story (`filesure.in` prototype)

A fast, zero-dependency, browser-side web app that turns a company's filings JSON into a clear, readable company story for business owners, CAs, and lawyers.

No backend, no sign-in, and no data ever leaves the user's browser.

## What It Does

1. **Year-by-Year Company Story** — Groups filings by Indian Financial Year (April 1 – March 31) with plain-English headlines, filters, board/ownership/capital snapshot cards, and explicit missing-year gap cards.
2. **Revenue & Profit Over Time** — Interactive responsive SVG grouped bar chart + Net Profit Margin (%) trend chart with unit toggling (`Auto`, `₹ Lakhs`, `₹ Crores`, `₹`), hover/tap tooltips, missing-year gap slots, dashed trend bridges, and expandable financial summary table with CSV export.
3. **Automatic Anomaly Detection & Handling** — Audits incoming filings and explains *what was detected*, *how it was handled*, and *what to verify*:
   - Duplicate filing IDs (including conflicting duplicate IDs and near-duplicate Accounts)
   - Inconsistent / non-ISO date formats (`DD/MM/YYYY`, etc.), invalid dates, future dates
   - Mixed monetary units (`rupees`, `thousands`, `lakhs`, `crores`, `millions`, `billions`)
   - **Suspected unit-label mismatches** (e.g., 100× outlier where `crores` appear mislabeled as `lakhs`) with a reversible one-click toggle between *Adjusted* and *Literal as filed*
   - Revised / restated Accounts filings (keeps active figure, preserves superseded record & exact delta)
   - Missing Accounts FY gaps and missing Annual Returns summary
   - Loan chronology conflicts (repayment dated *before* registration), amount mismatches, unmatched repayments
   - Filings dated before incorporation, accounts filed before FY end, out-of-order IDs, potential late filings
   - Inferred Indian FYs when `financial_year` is `null`
4. **Graceful Edge-Case Handling** — Friendly recovery UI for empty input, invalid JSON syntax, wrong JSON shape, unsupported file types, partially corrupted rows, XSS payloads, and very long files (tested smoothly at 10,000 filings via paginated ledger and compact year timelines).
5. **Responsive & Print-Ready** — Designed cleanly for phones, tablets, and laptops, plus clean `@media print` styling for saving an executive PDF dossier.

## Project Structure

```
filesure-company-story/
├── index.html                        # Entry HTML
├── styles.css                        # Responsive editorial design system + print styles
├── js/
│   ├── utils.js                      # Escaping, Indian date/FY, unit normalization, INR formatting
│   ├── anomalies.js                  # Parser, normalizer & anomaly detection engine (Node + Browser)
│   ├── charts.js                     # Zero-dependency responsive SVG charts with tooltips
│   ├── sample-data.js                # Tarangini Packaging sample + edge-case/stress generators
│   └── app.js                        # UI controller, drag-and-drop, modal, pagination, exports
├── tests/
│   └── run-tests.js                  # Automated Node.js test suite + 10k-filing benchmark
├── netlify.toml                      # Ready for Netlify
├── vercel.json                       # Ready for Vercel
├── .nojekyll                         # Ready for GitHub Pages
└── .github/workflows/deploy-pages.yml
```

## Run Locally

Zero build step required! You can either double-click `index.html` directly, or run a local server:

```bash
# Option A: Python
python -m http.server 4173

# Option B: Node
npx serve -l 4173 .
```

## Run Tests

```bash
npm test
```

## Deploy (Free Public Static Host — No Sign-In Required)

### Option 1: GitHub Pages
1. Push this folder to a public GitHub repository with default branch `main`.
2. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included `.github/workflows/deploy-pages.yml` automatically publishes your site.

### Option 2: Vercel
1. Import the repo at https://vercel.com/new (or run `npx vercel --prod`).
2. Framework preset: **Other** (no build command, output directory `.`).

### Option 3: Netlify
1. Drag & drop this folder onto https://app.netlify.com/drop (or connect the repo; `netlify.toml` is already configured).
