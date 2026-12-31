/* ==========================================================================
   FileSure Company Story — Sample Dataset & Edge-Case Generators
   ========================================================================== */
(function (root) {
  'use strict';

  const TARANGINI_SAMPLE = {
    note: 'This company and every figure are made up.',
    company: 'Tarangini Packaging Private Limited',
    filings: [
      {
        id: 'S1001',
        form: 'Incorporation',
        filed: '2016-07-11',
        financial_year: null,
        directors: ['Meera Joshi', 'Arvind Rao'],
        capital_inr: 100000,
      },
      {
        id: 'S1014',
        form: 'Accounts',
        filed: '2017-10-28',
        financial_year: '2016-17',
        unit: 'rupees',
        revenue: 1840000,
        profit: -310000,
      },
      {
        id: 'S1015',
        form: 'Annual return',
        filed: '2017-11-26',
        financial_year: '2016-17',
        shareholders: 2,
      },
      {
        id: 'S1042',
        form: 'Accounts',
        filed: '2018-10-30',
        financial_year: '2017-18',
        unit: 'lakhs',
        revenue: 96.4,
        profit: 4.1,
      },
      {
        id: 'S1043',
        form: 'Annual return',
        filed: '2018-11-29',
        financial_year: '2017-18',
        shareholders: 2,
      },
      {
        id: 'S1077',
        form: 'Share allotment',
        filed: '2019-02-15',
        financial_year: null,
        shares: 15000,
        raised_inr: 4500000,
      },
      {
        id: 'S1081',
        form: 'Accounts',
        filed: '29/10/2019',
        financial_year: '2018-19',
        unit: 'lakhs',
        revenue: 214.7,
        profit: 18.2,
      },
      {
        id: 'S1081',
        form: 'Accounts',
        filed: '2019-10-29',
        financial_year: '2018-19',
        unit: 'lakhs',
        revenue: 214.7,
        profit: 18.2,
      },
      {
        id: 'S1102',
        form: 'Loan registered',
        filed: '2020-01-20',
        financial_year: null,
        lender: 'Sample Bank',
        amount_inr: 12000000,
      },
      {
        id: 'S1129',
        form: 'Accounts',
        filed: '2021-01-12',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 198.3,
        profit: -22.6,
      },
      {
        id: 'S1130',
        form: 'Director left',
        filed: '2020-12-02',
        financial_year: null,
        name: 'Arvind Rao',
      },
      {
        id: 'S1131',
        form: 'Director joined',
        filed: '2020-12-02',
        financial_year: null,
        name: 'Farah Khan',
      },
      {
        id: 'S1166',
        form: 'Accounts',
        filed: '2022-10-27',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 402.9,
        profit: 31.5,
      },
      {
        id: 'S1171',
        form: 'Accounts',
        filed: '2022-12-15',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 412.9,
        profit: 29.8,
        note: 'Revised',
      },
      {
        id: 'S1190',
        form: 'Loan repaid',
        filed: '2019-06-30',
        financial_year: null,
        lender: 'Sample Bank',
        amount_inr: 12000000,
      },
      {
        id: 'S1204',
        form: 'Accounts',
        filed: '2023-10-29',
        financial_year: '2022-23',
        unit: 'crores',
        revenue: 6.38,
        profit: 0.54,
      },
      {
        id: 'S1205',
        form: 'Annual return',
        filed: '2023-11-28',
        financial_year: '2022-23',
        shareholders: 5,
      },
      {
        id: 'S1239',
        form: 'Accounts',
        filed: '2024-10-30',
        financial_year: '2023-24',
        unit: 'lakhs',
        revenue: 8.91,
        profit: 0.77,
      },
      {
        id: 'S1266',
        form: 'Accounts',
        filed: '2025-10-30',
        financial_year: '2024-25',
        unit: 'lakhs',
        revenue: 1124.6,
        profit: 102.3,
      },
    ],
  };

  function generateStressTestData(targetCount = 2500) {
    const filings = [];
    const startYear = 2000;
    const years = 25;
    let idNum = 1000;
    const directorsPool = ['Ananya Sharma', 'Vikram Patel', 'Rohan Mehta', 'Kavita Iyer', 'Sanjay Nair', 'Neha Kulkarni', 'Deepak Verma', 'Priya Menon'];
    const lenders = ['National Commercial Bank', 'Deccan Finance Corp', 'Western Industrial Bank', 'Sunrise Credit Ltd'];

    filings.push({
      id: `L${idNum++}`,
      form: 'Incorporation',
      filed: `${startYear}-05-14`,
      financial_year: null,
      directors: [directorsPool[0], directorsPool[1]],
      capital_inr: 500000,
    });

    let revLakhs = 120;
    for (let y = 0; y < years; y++) {
      const sy = startYear + y;
      const fy = `${sy}-${String((sy + 1) % 100).padStart(2, '0')}`;
      revLakhs = revLakhs * (y === 8 || y === 20 ? 0.88 : 1.18 + (y % 3) * 0.04);
      const margin = y === 8 ? -0.05 : y === 20 ? -0.02 : 0.07 + (y % 4) * 0.015;
      const profLakhs = revLakhs * margin;

      // Deliberately skip FY 2012-13 accounts to test gap handling
      if (sy !== 2012) {
        const useCrores = sy >= 2018 && sy % 2 === 0;
        const revVal = sy === 2022 ? Number((revLakhs / 100).toFixed(2)) : Number((useCrores ? revLakhs / 100 : revLakhs).toFixed(2));
        const profVal = sy === 2022 ? Number((profLakhs / 100).toFixed(2)) : Number((useCrores ? profLakhs / 100 : profLakhs).toFixed(2));
        const acctId = `L${idNum++}`;
        filings.push({
          id: acctId,
          form: 'Accounts',
          filed: sy === 2015 ? `28/10/${sy + 1}` : `${sy + 1}-10-28`,
          financial_year: fy,
          unit: sy === 2022 ? 'lakhs' : (useCrores ? 'crores' : 'lakhs'),
          revenue: revVal,
          profit: profVal,
        });
        if (sy === 2015) {
          // Duplicate with ISO date
          filings.push({
            id: acctId,
            form: 'Accounts',
            filed: `${sy + 1}-10-28`,
            financial_year: fy,
            unit: 'lakhs',
            revenue: revVal,
            profit: profVal,
          });
        }
        if (sy === 2019) {
          filings.push({
            id: `L${idNum++}`,
            form: 'Accounts',
            filed: `${sy + 1}-12-12`,
            financial_year: fy,
            unit: 'lakhs',
            revenue: Number((revLakhs * 1.04).toFixed(2)),
            profit: Number((profLakhs * 0.94).toFixed(2)),
            note: 'Revised',
          });
        }
      }

      if (y % 2 === 0) {
        filings.push({
          id: `L${idNum++}`,
          form: 'Annual return',
          filed: `${sy + 1}-11-24`,
          financial_year: fy,
          shareholders: 2 + Math.floor(y / 3),
        });
      }
    }

    // Pad with realistic high-volume share allotment, loan, and statutory filings
    const perYearExtra = Math.ceil((targetCount - filings.length) / years);
    for (let i = 0; filings.length < targetCount; i++) {
      const sy = startYear + (i % years);
      const minMonth = sy === startYear ? 6 : 1;
      const monthNum = minMonth + ((i * 3) % (13 - minMonth));
      const month = String(monthNum).padStart(2, '0');
      const day = String(((i * 7) % 27) + 1).padStart(2, '0');
      const mod = i % 10;
      if (mod === 0) {
        filings.push({
          id: `L${idNum++}`,
          form: 'Share allotment',
          filed: `${sy}-${month}-${day}`,
          financial_year: null,
          shares: 500 + (i % 5) * 250,
          raised_inr: 250000 + (i % 4) * 100000,
        });
      } else if (mod === 1) {
        const lender = lenders[i % lenders.length];
        const amt = 2000000 + (i % 6) * 500000;
        filings.push({
          id: `L${idNum++}`,
          form: 'Loan registered',
          filed: `${sy}-${month}-${day}`,
          financial_year: null,
          lender,
          amount_inr: amt,
        });
      } else if (mod === 2) {
        filings.push({
          id: `L${idNum++}`,
          form: 'Director joined',
          filed: `${sy}-${month}-${day}`,
          financial_year: null,
          name: directorsPool[i % directorsPool.length],
        });
      } else if (mod === 3) {
        filings.push({
          id: `L${idNum++}`,
          form: 'Director left',
          filed: `${sy}-${month}-${day}`,
          financial_year: null,
          name: directorsPool[(i + 2) % directorsPool.length],
        });
      } else {
        filings.push({
          id: `L${idNum++}`,
          form: mod % 2 === 0 ? 'Board resolution' : 'Statutory notice',
          filed: `${sy}-${month}-${day}`,
          financial_year: null,
          note: `Routine corporate compliance record #${i + 1} (${perYearExtra}/yr volume benchmark)`,
        });
      }
    }

    return {
      note: `Synthetic stress-test dataset (${filings.length.toLocaleString('en-IN')} filings across ${years} years) — all figures are fictional.`,
      company: 'Vistara Industrial Holdings Limited (Stress Test)',
      filings,
    };
  }

  root.FileSureSamples = {
    TARANGINI_SAMPLE,
    INVALID_JSON_EXAMPLE: '{\n  "company": "Broken Sample Pvt Ltd",\n  "filings": [\n    { "id": "F001", "form": "Accounts", revenue: 120, }\n  ]\n}',
    WRONG_SHAPE_EXAMPLE: JSON.stringify({ company: 'Missing Filings Array Ltd', status: 'active', records_count: 0 }, null, 2),
    EMPTY_EXAMPLE: '',
    generateStressTestData,
  };
})(typeof self !== 'undefined' ? self : this);
