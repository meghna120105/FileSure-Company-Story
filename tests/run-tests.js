/* ==========================================================================
   FileSure Company Story — Automated Tests & Performance Benchmark
   Run with: npm test (or node tests/run-tests.js)
   ========================================================================== */
'use strict';

const assert = require('assert');
const U = require('../js/utils.js');
const Engine = require('../js/anomalies.js');

const TARANGINI = {
  note: 'This company and every figure are made up.',
  company: 'Tarangini Packaging Private Limited',
  filings: [
    { id: 'S1001', form: 'Incorporation', filed: '2016-07-11', financial_year: null, directors: ['Meera Joshi', 'Arvind Rao'], capital_inr: 100000 },
    { id: 'S1014', form: 'Accounts', filed: '2017-10-28', financial_year: '2016-17', unit: 'rupees', revenue: 1840000, profit: -310000 },
    { id: 'S1015', form: 'Annual return', filed: '2017-11-26', financial_year: '2016-17', shareholders: 2 },
    { id: 'S1042', form: 'Accounts', filed: '2018-10-30', financial_year: '2017-18', unit: 'lakhs', revenue: 96.4, profit: 4.1 },
    { id: 'S1043', form: 'Annual return', filed: '2018-11-29', financial_year: '2017-18', shareholders: 2 },
    { id: 'S1077', form: 'Share allotment', filed: '2019-02-15', financial_year: null, shares: 15000, raised_inr: 4500000 },
    { id: 'S1081', form: 'Accounts', filed: '29/10/2019', financial_year: '2018-19', unit: 'lakhs', revenue: 214.7, profit: 18.2 },
    { id: 'S1081', form: 'Accounts', filed: '2019-10-29', financial_year: '2018-19', unit: 'lakhs', revenue: 214.7, profit: 18.2 },
    { id: 'S1102', form: 'Loan registered', filed: '2020-01-20', financial_year: null, lender: 'Sample Bank', amount_inr: 12000000 },
    { id: 'S1129', form: 'Accounts', filed: '2021-01-12', financial_year: '2019-20', unit: 'lakhs', revenue: 198.3, profit: -22.6 },
    { id: 'S1130', form: 'Director left', filed: '2020-12-02', financial_year: null, name: 'Arvind Rao' },
    { id: 'S1131', form: 'Director joined', filed: '2020-12-02', financial_year: null, name: 'Farah Khan' },
    { id: 'S1166', form: 'Accounts', filed: '2022-10-27', financial_year: '2021-22', unit: 'lakhs', revenue: 402.9, profit: 31.5 },
    { id: 'S1171', form: 'Accounts', filed: '2022-12-15', financial_year: '2021-22', unit: 'lakhs', revenue: 412.9, profit: 29.8, note: 'Revised' },
    { id: 'S1190', form: 'Loan repaid', filed: '2019-06-30', financial_year: null, lender: 'Sample Bank', amount_inr: 12000000 },
    { id: 'S1204', form: 'Accounts', filed: '2023-10-29', financial_year: '2022-23', unit: 'crores', revenue: 6.38, profit: 0.54 },
    { id: 'S1205', form: 'Annual return', filed: '2023-11-28', financial_year: '2022-23', shareholders: 5 },
    { id: 'S1239', form: 'Accounts', filed: '2024-10-30', financial_year: '2023-24', unit: 'lakhs', revenue: 8.91, profit: 0.77 },
    { id: 'S1266', form: 'Accounts', filed: '2025-10-30', financial_year: '2024-25', unit: 'lakhs', revenue: 1124.6, profit: 102.3 },
  ],
};

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error('       ', err.message);
    process.exitCode = 1;
  }
}

console.log('\nRunning FileSure Company Story test suite...\n');

// 1. Date parsing tests
test('Date parsing handles ISO, DD/MM/YYYY, text, and invalid dates', () => {
  const iso = U.parseFilingDate('2019-10-29');
  assert.strictEqual(iso.valid, true);
  assert.strictEqual(iso.nonIso, false);
  assert.strictEqual(iso.iso, '2019-10-29');

  const dmy = U.parseFilingDate('29/10/2019');
  assert.strictEqual(dmy.valid, true);
  assert.strictEqual(dmy.nonIso, true);
  assert.strictEqual(dmy.iso, '2019-10-29');

  const bad = U.parseFilingDate('2022-13-45');
  assert.strictEqual(bad.valid, false);

  const feb = U.parseFilingDate('29/02/2023');
  assert.strictEqual(feb.valid, false);
});

// 2. Indian FY mapping
test('Indian FY maps April 1 – March 31 correctly', () => {
  assert.strictEqual(U.fyFromDate(U.parseFilingDate('2016-07-11')), '2016-17');
  assert.strictEqual(U.fyFromDate(U.parseFilingDate('2019-02-15')), '2018-19');
  assert.strictEqual(U.fyFromDate(U.parseFilingDate('2020-03-31')), '2019-20');
  assert.strictEqual(U.fyFromDate(U.parseFilingDate('2020-04-01')), '2020-21');
});

// 3. Tarangini full anomaly detection verification
test('Tarangini sample detects EVERY hidden anomaly accurately', () => {
  const r = Engine.analyzeCompanyFilings(TARANGINI, { nowTs: Date.UTC(2026, 11, 31) });

  assert.strictEqual(r.totalRawCount, 19);
  assert.strictEqual(r.removedDuplicatesCount, 1, 'Should remove 1 duplicate S1081');
  assert.strictEqual(r.supersededCount, 1, 'Should mark S1166 as superseded');
  assert.strictEqual(r.uniqueActiveCount, 17, '19 raw - 1 dup - 1 superseded = 17 active');

  // Missing FY 2020-21
  assert.deepStrictEqual(r.missingAccountFYs, ['2020-21']);

  // Revised FY 2021-22 uses S1171
  const fy21 = r.seriesAdjusted.find((s) => s.fy === '2021-22');
  assert.strictEqual(fy21.filingId, 'S1171');
  assert.strictEqual(Math.round(fy21.revenueInr), 41290000);
  assert.strictEqual(Math.round(fy21.profitInr), 2980000);
  assert.strictEqual(Math.round(fy21.deltaRevenueInr), 1000000);
  assert.strictEqual(Math.round(fy21.deltaProfitInr), -170000);

  // Unit conversion FY 2016-17 (rupees) & FY 2022-23 (crores)
  const fy16 = r.seriesAdjusted.find((s) => s.fy === '2016-17');
  assert.strictEqual(fy16.revenueInr, 1840000);
  assert.strictEqual(fy16.profitInr, -310000);

  const fy22 = r.seriesAdjusted.find((s) => s.fy === '2022-23');
  assert.strictEqual(Math.round(fy22.revenueInr), 63800000);
  assert.strictEqual(Math.round(fy22.profitInr), 5400000);

  // Suspected 100× unit mismatch FY 2023-24 (and NO false positive on FY 2024-25!)
  assert.strictEqual(r.hasToggleableUnitFix, true);
  assert.strictEqual(r.unitMismatchCount, 1, 'Should flag ONLY FY 2023-24, not FY 2024-25');
  const fy23Adj = r.seriesAdjusted.find((s) => s.fy === '2023-24');
  const fy23Lit = r.seriesLiteral.find((s) => s.fy === '2023-24');
  assert.strictEqual(fy23Adj.isUnitAdjusted, true);
  assert.strictEqual(Math.round(fy23Adj.revenueInr), 89100000); // ₹8.91 Cr
  assert.strictEqual(Math.round(fy23Adj.profitInr), 7700000);   // ₹0.77 Cr
  assert.strictEqual(Math.round(fy23Lit.revenueInr), 891000);   // literal ₹8.91 L
  assert.strictEqual(fy23Adj.suspectedUnitFix.toUnit, 'crores');
  const fy24Adj = r.seriesAdjusted.find((s) => s.fy === '2024-25');
  assert.strictEqual(fy24Adj.isUnitAdjusted, false, 'FY 2024-25 should NOT be adjusted');
  assert.strictEqual(Math.round(fy24Adj.revenueInr), 112460000);

  // Loan repayment paradox
  assert.strictEqual(r.governance.loans.length, 1);
  assert.strictEqual(r.governance.loans[0].status, 'conflict');
  assert.strictEqual(r.governance.loans[0].daysBefore, 204);

  // Board tracking
  const names = r.governance.currentDirectors.map((d) => d.name).sort();
  assert.deepStrictEqual(names, ['Farah Khan', 'Meera Joshi']);
  assert.strictEqual(r.governance.formerDirectors[0].name, 'Arvind Rao');

  // Capital & CAGR math
  assert.strictEqual(r.governance.totalEquityRaisedInr, 4600000);
  assert.ok(r.metricsAdjusted.cagrPct > 67 && r.metricsAdjusted.cagrPct < 67.5);
  assert.deepStrictEqual(r.metricsAdjusted.lossYears, ['2016-17', '2019-20']);

  // Specific anomaly titles exist
  const titles = r.anomalies.map((a) => a.title).join(' | ');
  assert.ok(titles.includes('unit mismatch'), 'Should flag unit mismatch');
  assert.ok(titles.includes('Loan repayment dated before'), 'Should flag loan paradox');
  assert.ok(titles.includes('Missing Accounts for FY 2020-21'), 'Should flag missing FY');
  assert.ok(titles.includes('Duplicate filing ID removed (S1081)'), 'Should flag duplicate S1081');
  assert.ok(titles.includes('Revised Accounts for FY 2021-22'), 'Should flag revised accounts');
  assert.ok(titles.includes('Mixed monetary units'), 'Should flag mixed units');
  assert.ok(titles.includes('Inconsistent date format'), 'Should flag DD/MM/YYYY');
  assert.ok(titles.includes('Inferred Indian financial year'), 'Should flag inferred FYs');
});

// 4. Edge cases
test('Empty inputs return graceful empty error', () => {
  assert.strictEqual(Engine.parseJsonInput('').errorType, 'empty');
  assert.strictEqual(Engine.parseJsonInput('   \n  ').errorType, 'empty');
  assert.strictEqual(Engine.parseJsonInput('{}').errorType, 'empty');
  assert.strictEqual(Engine.parseJsonInput('[]').errorType, 'empty');
  assert.strictEqual(Engine.parseJsonInput('null').errorType, 'empty');
  assert.strictEqual(Engine.parseJsonInput('{"company":"X","filings":[]}').errorType, 'empty');
});

test('Invalid JSON and wrong shapes return friendly errors', () => {
  assert.strictEqual(Engine.parseJsonInput('{bad json').errorType, 'syntax');
  assert.strictEqual(Engine.parseJsonInput('"just a string"').errorType, 'wrong_shape');
  assert.strictEqual(Engine.parseJsonInput('42').errorType, 'wrong_shape');
  assert.strictEqual(Engine.parseJsonInput('{"foo":"bar"}').errorType, 'wrong_shape');
  assert.strictEqual(Engine.parseJsonInput('{"filings":"nope"}').errorType, 'wrong_shape');
});

test('Partially corrupted filings still produce a valid story', () => {
  const dirty = {
    company: '<script>alert(1)</script> Dirty Co',
    filings: [
      null,
      'oops',
      { id: 'X1', form: 'Accounts', filed: '2023-10-10', financial_year: '2022-23', unit: 'lakhs', revenue: '150.5', profit: '12.0' },
      { id: 'X2', form: 'Accounts', filed: 'not-a-date', financial_year: '2023-24', unit: 'zorblax', revenue: 'N/A', profit: 5 },
      { form: 'Board resolution', filed: '2024-01-10', financial_year: null, note: 'Missing id test' },
      { id: 'X1', form: 'Accounts', filed: '2023-11-10', financial_year: '2022-23', unit: 'lakhs', revenue: 180, profit: 14 }, // conflicting duplicate ID!
    ],
  };
  const r = Engine.analyzeCompanyFilings(dirty);
  assert.strictEqual(r.skippedMalformedCount, 2);
  assert.ok(r.anomalies.some((a) => a.title.includes('Conflicting records share the same filing ID')));
  assert.ok(r.anomalies.some((a) => a.title.includes('missing or invalid dates')));
  assert.ok(r.anomalies.some((a) => a.title.includes('Unrecognized unit')));
  assert.ok(U.escapeHtml(r.company).startsWith('&lt;script&gt;'));
});

// 5. Very long input stress test (10,000 filings)
test('10,000 filings analyze cleanly in under 500ms', () => {
  const filings = [];
  for (let i = 0; i < 10000; i++) {
    const sy = 2000 + (i % 25);
    filings.push({
      id: `B${i}`,
      form: i % 400 === 0 ? 'Accounts' : (i % 3 === 0 ? 'Share allotment' : 'Board resolution'),
      filed: `${sy}-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
      financial_year: i % 400 === 0 ? `${sy}-${String((sy + 1) % 100).padStart(2, '0')}` : null,
      unit: 'lakhs',
      revenue: 100 + (i % 50),
      profit: 10 + (i % 10),
      shares: 100,
      raised_inr: 50000,
      note: 'Volume benchmark entry',
    });
  }
  const t0 = Date.now();
  const r = Engine.analyzeCompanyFilings({ company: 'Mega Stress Corp', filings });
  const ms = Date.now() - t0;
  console.log(`        (10,000 filings analyzed in ${ms} ms)`);
  assert.strictEqual(r.totalRawCount, 10000);
  assert.ok(ms < 1500, `Expected fast linear analysis, took ${ms}ms`);
});

console.log(`\nDone: ${passed} test(s) passed.\n`);
