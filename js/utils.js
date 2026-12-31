/* ==========================================================================
   FileSure Company Story — Core Utilities
   Safe HTML escaping, Indian date/FY parsing, unit normalization, INR format
   Works in both Browser (window.FileSureUtils) and Node.js (module.exports)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FileSureUtils = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HTML_ESCAPE_MAP = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
  }

  function safeText(value, fallback = '') {
    if (value === null || value === undefined) return fallback;
    const str = String(value).trim();
    return str.length ? str : fallback;
  }

  function truncate(str, maxLen = 120) {
    const s = safeText(str);
    if (s.length <= maxLen) return s;
    return s.slice(0, Math.max(0, maxLen - 1)).trimEnd() + '…';
  }

  /* ------------------------------------------------------------------------
     Monetary Unit Normalization (canonical unit: INR / rupees)
     ------------------------------------------------------------------------ */
  const UNIT_DEFS = [
    { key: 'rupees', factor: 1, label: 'rupees', short: '₹', aliases: ['rupee', 'rupees', 'inr', 'rs', 'rs.', '₹', 'unit', 'units', 'absolute'] },
    { key: 'thousands', factor: 1e3, label: 'thousands', short: 'K', aliases: ['thousand', 'thousands', 'k', 'inr thousand', 'in thousands'] },
    { key: 'lakhs', factor: 1e5, label: 'lakhs', short: 'L', aliases: ['lakh', 'lakhs', 'lac', 'lacs', 'l', 'inr lakh', 'in lakhs'] },
    { key: 'crores', factor: 1e7, label: 'crores', short: 'Cr', aliases: ['crore', 'crores', 'cr', 'crs', 'inr crore', 'in crores'] },
    { key: 'millions', factor: 1e6, label: 'millions', short: 'M', aliases: ['million', 'millions', 'mn', 'm'] },
    { key: 'billions', factor: 1e9, label: 'billions', short: 'B', aliases: ['billion', 'billions', 'bn', 'b'] },
  ];

  const UNIT_LOOKUP = new Map();
  for (const def of UNIT_DEFS) {
    for (const alias of def.aliases) {
      UNIT_LOOKUP.set(alias, def);
    }
  }

  function parseUnit(rawUnit) {
    if (rawUnit === null || rawUnit === undefined || String(rawUnit).trim() === '') {
      return { known: false, missing: true, key: 'unknown', factor: 1, label: 'unspecified', raw: rawUnit };
    }
    const normalized = String(rawUnit).trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    const found = UNIT_LOOKUP.get(normalized);
    if (found) {
      return { known: true, missing: false, ...found, raw: String(rawUnit) };
    }
    return { known: false, missing: false, key: 'unknown', factor: 1, label: normalized, raw: String(rawUnit) };
  }

  function parseFiniteNumber(val) {
    if (typeof val === 'number') {
      return Number.isFinite(val) ? { ok: true, value: val, coerced: false } : { ok: false, value: null, coerced: false };
    }
    if (typeof val === 'string') {
      const cleaned = val.trim().replace(/[₹,\s]/g, '').replace(/^\((.+)\)$/, '-$1');
      if (!cleaned) return { ok: false, value: null, coerced: false };
      const num = Number(cleaned);
      if (Number.isFinite(num)) return { ok: true, value: num, coerced: true };
    }
    return { ok: false, value: null, coerced: false };
  }

  /* ------------------------------------------------------------------------
     Indian Currency Formatting (Lakhs / Crores / Rupees / Auto)
     ------------------------------------------------------------------------ */
  const inrIntFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const inrDec1Fmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const inrDec2Fmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function formatINR(amountInr, mode = 'auto', opts = {}) {
    if (amountInr === null || amountInr === undefined || !Number.isFinite(amountInr)) return '—';
    const compact = Boolean(opts.compact);
    const showSign = Boolean(opts.showSign);
    const neg = amountInr < 0;
    const abs = Math.abs(amountInr);
    const sign = neg ? '−' : (showSign && abs > 0 ? '+' : '');

    if (mode === 'rupees') {
      return `${sign}₹${inrIntFmt.format(Math.round(abs))}`;
    }
    if (mode === 'lakhs') {
      const val = abs / 1e5;
      const formatted = val >= 1000 ? inrDec1Fmt.format(val) : (val < 1 && val > 0 ? inrDec2Fmt.format(val) : inrDec2Fmt.format(val));
      return `${sign}₹${formatted}${compact ? ' L' : ' L'}`;
    }
    if (mode === 'crores') {
      const val = abs / 1e7;
      const formatted = val >= 100 ? inrDec1Fmt.format(val) : inrDec2Fmt.format(val);
      return `${sign}₹${formatted} Cr`;
    }

    // Auto mode: pick most human-readable Indian unit
    if (abs >= 1e7) {
      const val = abs / 1e7;
      const formatted = val >= 100 ? inrDec1Fmt.format(val) : inrDec2Fmt.format(val);
      return `${sign}₹${formatted}${compact ? ' Cr' : ' Cr'}`;
    }
    if (abs >= 1e5) {
      const val = abs / 1e5;
      const formatted = val >= 100 ? inrDec1Fmt.format(val) : inrDec2Fmt.format(val);
      return `${sign}₹${formatted}${compact ? ' L' : ' L'}`;
    }
    if (abs >= 1e3) {
      return `${sign}₹${inrIntFmt.format(Math.round(abs))}`;
    }
    return `${sign}₹${inrIntFmt.format(Math.round(abs))}`;
  }

  function formatINRLong(amountInr, mode = 'auto') {
    if (amountInr === null || amountInr === undefined || !Number.isFinite(amountInr)) return '—';
    const neg = amountInr < 0;
    const abs = Math.abs(amountInr);
    const sign = neg ? '−' : '';
    if (mode === 'rupees') return `${sign}₹${inrIntFmt.format(Math.round(abs))}`;
    if (mode === 'lakhs') return `${sign}₹${inrDec2Fmt.format(abs / 1e5)} lakh`;
    if (mode === 'crores') return `${sign}₹${inrDec2Fmt.format(abs / 1e7)} crore`;
    if (abs >= 1e7) return `${sign}₹${inrDec2Fmt.format(abs / 1e7)} crore`;
    if (abs >= 1e5) return `${sign}₹${inrDec2Fmt.format(abs / 1e5)} lakh`;
    return `${sign}₹${inrIntFmt.format(Math.round(abs))}`;
  }

  function formatRawAmount(val, unitStr) {
    if (val === null || val === undefined) return '—';
    const num = parseFiniteNumber(val);
    const numText = num.ok
      ? (Number.isInteger(num.value) ? inrIntFmt.format(num.value) : String(num.value))
      : safeText(val);
    const u = safeText(unitStr);
    return u ? `${numText} ${u}` : numText;
  }

  function formatPercent(value, decimals = 1, showSign = false) {
    if (value === null || value === undefined || !Number.isFinite(value)) return '—';
    const sign = value < 0 ? '−' : (showSign && value > 0 ? '+' : '');
    return `${sign}${Math.abs(value).toFixed(decimals)}%`;
  }

  function formatNumber(val) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    return inrIntFmt.format(val);
  }

  /* ------------------------------------------------------------------------
     Date Parsing & Formatting (ISO, DD/MM/YYYY, DD-MM-YYYY, YYYY/MM/DD, text)
     ------------------------------------------------------------------------ */
  const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTH_LOOKUP = {
    jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
    apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
    aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
    nov: 11, november: 11, dec: 12, december: 12,
  };

  function isValidYMD(year, month, day) {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
    if (year < 1800 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return false;
    const d = new Date(Date.UTC(year, month - 1, day));
    return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
  }

  function toIsoDate(y, m, d) {
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }

  function parseFilingDate(rawDate) {
    if (rawDate === null || rawDate === undefined || String(rawDate).trim() === '') {
      return { valid: false, missing: true, raw: rawDate, iso: null, format: 'missing', nonIso: false, timestamp: null, y: null, m: null, d: null };
    }
    const raw = String(rawDate).trim();

    // 1. Standard ISO: YYYY-MM-DD (or ISO timestamp)
    let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (isValidYMD(y, mo, d)) {
        const isExactIso = /^\d{4}-\d{2}-\d{2}$/.test(raw);
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, mo, d),
          format: isExactIso ? 'YYYY-MM-DD' : 'ISO-datetime',
          nonIso: !isExactIso, timestamp: Date.UTC(y, mo - 1, d), y, m: mo, d,
        };
      }
      return { valid: false, missing: false, raw, iso: null, format: 'invalid', nonIso: true, timestamp: null, y: null, m: null, d: null };
    }

    // 2. YYYY/MM/DD or YYYY.MM.DD
    m = raw.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
    if (m) {
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (isValidYMD(y, mo, d)) {
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, mo, d),
          format: 'YYYY/MM/DD', nonIso: true, timestamp: Date.UTC(y, mo - 1, d), y, m: mo, d,
        };
      }
      return { valid: false, missing: false, raw, iso: null, format: 'invalid', nonIso: true, timestamp: null, y: null, m: null, d: null };
    }

    // 3. DD/MM/YYYY or DD-MM-YYYY (Indian convention; fallback to MM/DD/YYYY only if middle > 12)
    m = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) {
      const a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
      if (isValidYMD(y, b, a)) {
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, b, a),
          format: raw.includes('/') ? 'DD/MM/YYYY' : 'DD-MM-YYYY',
          nonIso: true, ambiguous: a <= 12 && b <= 12 && a !== b,
          timestamp: Date.UTC(y, b - 1, a), y, m: b, d: a,
        };
      }
      if (b > 12 && isValidYMD(y, a, b)) {
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, a, b),
          format: 'MM/DD/YYYY', nonIso: true, ambiguous: false,
          timestamp: Date.UTC(y, a - 1, b), y, m: a, d: b,
        };
      }
      return { valid: false, missing: false, raw, iso: null, format: 'invalid', nonIso: true, timestamp: null, y: null, m: null, d: null };
    }

    // 4. DD Mon YYYY or Mon DD, YYYY
    m = raw.match(/^(\d{1,2})[\s-]+([A-Za-z]+)[\s,]+(\d{4})$/);
    if (m) {
      const d = Number(m[1]), mo = MONTH_LOOKUP[m[2].toLowerCase()], y = Number(m[3]);
      if (mo && isValidYMD(y, mo, d)) {
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, mo, d),
          format: 'DD Mon YYYY', nonIso: true, timestamp: Date.UTC(y, mo - 1, d), y, m: mo, d,
        };
      }
    }

    m = raw.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
    if (m) {
      const mo = MONTH_LOOKUP[m[1].toLowerCase()], d = Number(m[2]), y = Number(m[3]);
      if (mo && isValidYMD(y, mo, d)) {
        return {
          valid: true, missing: false, raw, iso: toIsoDate(y, mo, d),
          format: 'Mon DD, YYYY', nonIso: true, timestamp: Date.UTC(y, mo - 1, d), y, m: mo, d,
        };
      }
    }

    return { valid: false, missing: false, raw, iso: null, format: 'invalid', nonIso: true, timestamp: null, y: null, m: null, d: null };
  }

  function formatDisplayDate(parsedOrIso) {
    if (!parsedOrIso) return 'Unknown date';
    const p = typeof parsedOrIso === 'string' ? parseFilingDate(parsedOrIso) : parsedOrIso;
    if (!p || !p.valid) return safeText(typeof parsedOrIso === 'string' ? parsedOrIso : p && p.raw, 'Invalid date');
    return `${p.d} ${MONTHS_SHORT[p.m - 1]} ${p.y}`;
  }

  function formatShortMonthYear(parsed) {
    if (!parsed || !parsed.valid) return '—';
    return `${MONTHS_SHORT[parsed.m - 1]} ${parsed.y}`;
  }

  function daysBetween(tsA, tsB) {
    if (tsA === null || tsB === null) return null;
    return Math.round((tsB - tsA) / 86400000);
  }

  /* ------------------------------------------------------------------------
     Indian Financial Year helpers (April 1 – March 31)
     ------------------------------------------------------------------------ */
  function fyFromDate(parsedDate) {
    if (!parsedDate || !parsedDate.valid) return null;
    const startYear = parsedDate.m >= 4 ? parsedDate.y : parsedDate.y - 1;
    const endShort = String((startYear + 1) % 100).padStart(2, '0');
    return `${startYear}-${endShort}`;
  }

  function normalizeFY(rawFY) {
    if (rawFY === null || rawFY === undefined || String(rawFY).trim() === '') return null;
    const s = String(rawFY).trim().replace(/^fy\s*/i, '').replace(/[–—/]/g, '-');
    let m = s.match(/^(\d{4})-(\d{2})$/);
    if (m) {
      const start = Number(m[1]);
      const endTwo = Number(m[2]);
      if ((start + 1) % 100 === endTwo) return `${start}-${String(endTwo).padStart(2, '0')}`;
      return null;
    }
    m = s.match(/^(\d{4})-(\d{4})$/);
    if (m) {
      const start = Number(m[1]);
      const end = Number(m[2]);
      if (end === start + 1) return `${start}-${String(end % 100).padStart(2, '0')}`;
      return null;
    }
    return null;
  }

  function fyStartYear(fy) {
    if (!fy) return null;
    const m = String(fy).match(/^(\d{4})-/);
    return m ? Number(m[1]) : null;
  }

  function fyFromStartYear(startYear) {
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  }

  function fyEndTimestamp(fy) {
    const sy = fyStartYear(fy);
    if (sy === null) return null;
    return Date.UTC(sy + 1, 2, 31); // March 31 of end year
  }

  function extractIdNumber(id) {
    if (!id) return null;
    const m = String(id).match(/(\d+)/);
    return m ? Number(m[1]) : null;
  }

  /* ------------------------------------------------------------------------
     CSV helper (safe against formula injection)
     ------------------------------------------------------------------------ */
  function csvCell(val) {
    let s = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(s) && !/^-\d/.test(s)) {
      s = "'" + s;
    }
    if (/[",\n\r]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  return {
    escapeHtml,
    safeText,
    truncate,
    parseUnit,
    parseFiniteNumber,
    formatINR,
    formatINRLong,
    formatRawAmount,
    formatPercent,
    formatNumber,
    parseFilingDate,
    formatDisplayDate,
    formatShortMonthYear,
    daysBetween,
    fyFromDate,
    normalizeFY,
    fyStartYear,
    fyFromStartYear,
    fyEndTimestamp,
    extractIdNumber,
    csvCell,
  };
});
