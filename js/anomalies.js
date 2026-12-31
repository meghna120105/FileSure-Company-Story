/* ==========================================================================
   FileSure Company Story — Parser, Normalizer & Anomaly Detection Engine
   Pure, zero-DOM module usable in both Browser and Node.js
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./utils.js'));
  } else {
    root.FileSureEngine = factory(root.FileSureUtils);
  }
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const FORM_CATEGORIES = {
    incorporation: { key: 'incorporation', label: 'Incorporation', group: 'governance' },
    accounts: { key: 'accounts', label: 'Accounts', group: 'accounts' },
    'annual return': { key: 'annual_return', label: 'Annual Return', group: 'governance' },
    'share allotment': { key: 'share_allotment', label: 'Share Allotment', group: 'capital' },
    'loan registered': { key: 'loan_registered', label: 'Loan Registered', group: 'capital' },
    'loan repaid': { key: 'loan_repaid', label: 'Loan Repaid', group: 'capital' },
    'director joined': { key: 'director_joined', label: 'Director Joined', group: 'governance' },
    'director left': { key: 'director_left', label: 'Director Left', group: 'governance' },
  };

  function classifyForm(rawForm) {
    const clean = U.safeText(rawForm, 'Unknown Filing');
    const lower = clean.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (FORM_CATEGORIES[lower]) return { ...FORM_CATEGORIES[lower], raw: clean };
    if (lower.includes('incorp')) return { key: 'incorporation', label: clean, group: 'governance', raw: clean };
    if (lower.includes('account') || lower.includes('aoc-4') || lower.includes('aoc 4') || lower.includes('financial')) {
      return { key: 'accounts', label: clean, group: 'accounts', raw: clean };
    }
    if (lower.includes('annual return') || lower.includes('mgt-7') || lower.includes('mgt 7')) {
      return { key: 'annual_return', label: clean, group: 'governance', raw: clean };
    }
    if (lower.includes('allot') || lower.includes('pas-3') || lower.includes('share')) {
      return { key: 'share_allotment', label: clean, group: 'capital', raw: clean };
    }
    if (lower.includes('loan') && (lower.includes('repay') || lower.includes('repaid') || lower.includes('satisf') || lower.includes('closed') || lower.includes('chg-4'))) {
      return { key: 'loan_repaid', label: clean, group: 'capital', raw: clean };
    }
    if (lower.includes('loan') || lower.includes('charge') || lower.includes('chg-1')) {
      return { key: 'loan_registered', label: clean, group: 'capital', raw: clean };
    }
    if (lower.includes('director') && (lower.includes('left') || lower.includes('resign') || lower.includes('cessat') || lower.includes('exit'))) {
      return { key: 'director_left', label: clean, group: 'governance', raw: clean };
    }
    if (lower.includes('director') && (lower.includes('join') || lower.includes('appoint'))) {
      return { key: 'director_joined', label: clean, group: 'governance', raw: clean };
    }
    return { key: 'other', label: clean, group: 'other', raw: clean };
  }

  function unitLabelForFactor(factor) {
    if (factor === 1) return 'rupees';
    if (factor === 1e3) return 'thousands';
    if (factor === 1e5) return 'lakhs';
    if (factor === 1e6) return 'millions';
    if (factor === 1e7) return 'crores';
    if (factor === 1e9) return 'billions';
    return null;
  }

  function countCompleteness(obj) {
    let score = 0;
    for (const k of Object.keys(obj)) {
      if (obj[k] !== null && obj[k] !== undefined && obj[k] !== '') score++;
    }
    return score;
  }

  function canonicalPayloadSignature(rec) {
    const parts = [
      rec.formInfo.key,
      rec.parsedDate.iso || String(rec.raw.filed || ''),
      rec.effectiveFY || '',
      rec.revenueInr !== null ? Math.round(rec.revenueInr) : '',
      rec.profitInr !== null ? Math.round(rec.profitInr) : '',
      rec.amountInr !== null ? Math.round(rec.amountInr) : '',
      rec.raisedInr !== null ? Math.round(rec.raisedInr) : '',
      rec.capitalInr !== null ? Math.round(rec.capitalInr) : '',
      rec.shareholders !== null ? rec.shareholders : '',
      rec.name || '',
      rec.lender || '',
      rec.note || '',
    ];
    return parts.join('|');
  }

  function nearDuplicateAccountsKey(rec) {
    return [
      rec.effectiveFY || '',
      rec.revenueInr !== null ? Math.round(rec.revenueInr) : '',
      rec.profitInr !== null ? Math.round(rec.profitInr) : '',
      rec.unitInfo ? rec.unitInfo.key : '',
    ].join('|');
  }

  function capList(arr, max = 8) {
    if (arr.length <= max) return { items: arr, extra: 0 };
    return { items: arr.slice(0, max), extra: arr.length - max };
  }

  function parseJsonInput(rawText) {
    if (typeof rawText !== 'string') {
      return { ok: false, errorType: 'invalid_input', title: 'Invalid input type', message: 'Expected JSON text representing a company filings file.' };
    }
    const trimmed = rawText.trim();
    if (!trimmed) {
      return { ok: false, errorType: 'empty', title: 'No JSON provided yet', message: 'Upload a .json file, paste a company filings JSON, or load the sample company to see its story.' };
    }

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      const msg = err && err.message ? err.message : 'Unable to parse JSON.';
      return {
        ok: false,
        errorType: 'syntax',
        title: 'This isn’t valid JSON',
        message: msg,
        hint: 'Check for missing commas, trailing commas, unclosed brackets, or unquoted keys.',
      };
    }

    return validateParsedShape(parsed);
  }

  function validateParsedShape(parsed) {
    if (parsed === null || parsed === undefined) {
      return { ok: false, errorType: 'empty', title: 'Empty JSON value', message: 'The file only contains null. Provide a JSON object with a "filings" array.' };
    }

    if (Array.isArray(parsed)) {
      if (parsed.length === 0) {
        return { ok: false, errorType: 'empty', title: 'No filings found', message: 'The JSON array is empty. Add at least one filing record to generate a company story.' };
      }
      return { ok: true, data: { company: 'Unnamed Company', note: null, filings: parsed } };
    }

    if (typeof parsed !== 'object') {
      return {
        ok: false,
        errorType: 'wrong_shape',
        title: 'Unexpected JSON format',
        message: `Expected an object containing a "filings" array, but received a ${typeof parsed}.`,
        hint: 'Root JSON should look like { "company": "Acme Pvt Ltd", "filings": [ ... ] }.',
      };
    }

    if (!('filings' in parsed)) {
      const keys = Object.keys(parsed);
      if (keys.length === 0) {
        return { ok: false, errorType: 'empty', title: 'Empty JSON object', message: 'The object "{}" contains no company or filings data.' };
      }
      return {
        ok: false,
        errorType: 'wrong_shape',
        title: 'Missing "filings" list',
        message: `This JSON has keys (${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ', …' : ''}) but no "filings" array.`,
        hint: 'Provide a JSON object with a "filings" array of filing objects.',
      };
    }

    if (!Array.isArray(parsed.filings)) {
      return {
        ok: false,
        errorType: 'wrong_shape',
        title: '"filings" must be an array',
        message: `Expected "filings" to be a JSON array [...], but got ${parsed.filings === null ? 'null' : typeof parsed.filings}.`,
        hint: 'Wrap your filing entries in square brackets: "filings": [ { ... } ].',
      };
    }

    if (parsed.filings.length === 0) {
      return {
        ok: false,
        errorType: 'empty',
        title: 'No filings inside this company file',
        message: `${U.safeText(parsed.company, 'This company')} has an empty "filings" array. Add filing entries to generate a story.`,
        company: U.safeText(parsed.company, ''),
      };
    }

    return { ok: true, data: parsed };
  }

  function analyzeCompanyFilings(inputData, options = {}) {
    const nowTs = typeof options.nowTs === 'number' ? options.nowTs : Date.now();
    const companyName = U.safeText(inputData.company, 'Unnamed Company');
    const sourceNote = U.safeText(inputData.note, null);
    const rawFilings = Array.isArray(inputData.filings) ? inputData.filings : [];
    const totalRawCount = rawFilings.length;

    const anomalies = [];
    let anomalySeq = 1;
    function addAnomaly(item) {
      anomalies.push({
        id: `A${String(anomalySeq++).padStart(2, '0')}`,
        severity: item.severity || 'info', // 'high' | 'medium' | 'info'
        category: item.category || 'data_quality',
        title: item.title,
        detected: item.detected,
        handled: item.handled,
        recommendation: item.recommendation || null,
        filingIds: item.filingIds || [],
        financialYear: item.financialYear || null,
        toggleableUnitFix: Boolean(item.toggleableUnitFix),
        sortRank: item.severity === 'high' ? 0 : (item.severity === 'medium' ? 1 : 2),
      });
    }

    // Track malformed records & normalization findings
    const skippedMalformed = [];
    const nonIsoRecords = [];
    const invalidDateRecords = [];
    const futureDateRecords = [];
    const missingIdRecords = [];
    const inferredFyRecords = [];
    const coercedNumRecords = [];
    const unknownUnitRecords = [];
    const missingUnitRecords = [];
    const invalidAmountRecords = [];

    // 1. Parse and normalize each raw filing record
    const normalizedAll = [];
    for (let i = 0; i < rawFilings.length; i++) {
      const raw = rawFilings[i];
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        skippedMalformed.push({ index: i, reason: 'Entry is not a JSON object' });
        continue;
      }

      const hasId = raw.id !== null && raw.id !== undefined && String(raw.id).trim() !== '';
      const id = hasId ? String(raw.id).trim() : `ROW-${i + 1}`;
      if (!hasId) missingIdRecords.push(id);

      const formInfo = classifyForm(raw.form);
      const parsedDate = U.parseFilingDate(raw.filed);
      if (parsedDate.missing) {
        invalidDateRecords.push({ id, raw: '(missing)' });
      } else if (!parsedDate.valid) {
        invalidDateRecords.push({ id, raw: String(raw.filed) });
      } else {
        if (parsedDate.nonIso) {
          nonIsoRecords.push({ id, raw: parsedDate.raw, iso: parsedDate.iso, format: parsedDate.format, ambiguous: Boolean(parsedDate.ambiguous) });
        }
        if (parsedDate.timestamp > nowTs + 2 * 86400000) {
          futureDateRecords.push({ id, iso: parsedDate.iso });
        }
      }

      const rawFY = raw.financial_year !== undefined ? raw.financial_year : raw.fy;
      const explicitFY = U.normalizeFY(rawFY);
      const inferredFY = !explicitFY && parsedDate.valid ? U.fyFromDate(parsedDate) : null;
      const effectiveFY = explicitFY || inferredFY || null;
      const fyInferred = !explicitFY && Boolean(inferredFY);
      if (fyInferred) {
        inferredFyRecords.push({ id, fy: inferredFY, form: formInfo.label });
      }

      let invalidRawFY = null;
      if (rawFY !== null && rawFY !== undefined && String(rawFY).trim() !== '' && !explicitFY) {
        invalidRawFY = String(rawFY).trim();
      }

      const note = U.safeText(raw.note, null);
      const isRevisedNote = Boolean(note && /\b(revis|restat|amend|corrig|correct)/i.test(note));

      // Extract numeric fields carefully
      let unitInfo = null;
      let rawRevenue = null, rawProfit = null;
      let revenueInr = null, profitInr = null;
      let hasAccountValues = false;
      let capitalInr = null, raisedInr = null, shares = null, amountInr = null, shareholders = null;

      if (formInfo.key === 'accounts') {
        unitInfo = U.parseUnit(raw.unit);
        rawRevenue = raw.revenue;
        rawProfit = raw.profit;
        const revP = U.parseFiniteNumber(raw.revenue);
        const profP = U.parseFiniteNumber(raw.profit);

        if (revP.coerced || profP.coerced) coercedNumRecords.push(id);
        if (raw.revenue !== undefined && raw.revenue !== null && !revP.ok) {
          invalidAmountRecords.push({ id, field: 'revenue', raw: raw.revenue });
        }
        if (raw.profit !== undefined && raw.profit !== null && !profP.ok) {
          invalidAmountRecords.push({ id, field: 'profit', raw: raw.profit });
        }

        if (unitInfo.missing) {
          missingUnitRecords.push(id);
        } else if (!unitInfo.known) {
          unknownUnitRecords.push({ id, raw: String(raw.unit) });
        } else {
          if (revP.ok) {
            revenueInr = revP.value * unitInfo.factor;
            hasAccountValues = true;
          }
          if (profP.ok) {
            profitInr = profP.value * unitInfo.factor;
            hasAccountValues = true;
          }
        }
      }

      if (raw.capital_inr !== undefined && raw.capital_inr !== null) {
        const p = U.parseFiniteNumber(raw.capital_inr);
        if (p.ok) capitalInr = p.value;
        if (p.coerced) coercedNumRecords.push(id);
      }
      if (raw.raised_inr !== undefined && raw.raised_inr !== null) {
        const p = U.parseFiniteNumber(raw.raised_inr);
        if (p.ok) raisedInr = p.value;
        if (p.coerced) coercedNumRecords.push(id);
      }
      if (raw.shares !== undefined && raw.shares !== null) {
        const p = U.parseFiniteNumber(raw.shares);
        if (p.ok) shares = p.value;
      }
      if (raw.amount_inr !== undefined && raw.amount_inr !== null) {
        const p = U.parseFiniteNumber(raw.amount_inr);
        if (p.ok) amountInr = p.value;
        if (p.coerced) coercedNumRecords.push(id);
      }
      if (raw.shareholders !== undefined && raw.shareholders !== null) {
        const p = U.parseFiniteNumber(raw.shareholders);
        if (p.ok) shareholders = p.value;
      }

      const directors = Array.isArray(raw.directors)
        ? raw.directors.map((d) => U.safeText(d)).filter(Boolean)
        : [];
      const name = U.safeText(raw.name, null);
      const lender = U.safeText(raw.lender, null);

      normalizedAll.push({
        uid: `U${i}`,
        sourceIndex: i,
        id,
        hasId,
        raw,
        formInfo,
        parsedDate,
        sortTs: parsedDate.valid ? parsedDate.timestamp : Number.MAX_SAFE_INTEGER,
        explicitFY,
        invalidRawFY,
        inferredFY,
        effectiveFY,
        fyInferred,
        note,
        isRevisedNote,
        unitInfo,
        rawRevenue,
        rawProfit,
        revenueInr,
        profitInr,
        hasAccountValues,
        capitalInr,
        raisedInr,
        shares,
        amountInr,
        shareholders,
        directors,
        name,
        lender,
        idNumber: U.extractIdNumber(id),
        status: 'active', // 'active' | 'duplicate_removed' | 'superseded' | 'flagged'
        flags: [], // short badge codes for UI
        linkedAnomalyIds: [],
        supersededById: null,
        supersedesIds: [],
        deltaRevenueInr: null,
        deltaProfitInr: null,
        suspectedUnitFix: null,
        loanRef: null,
        duplicateOfUid: null,
      });
    }

    if (skippedMalformed.length > 0) {
      addAnomaly({
        severity: 'medium',
        category: 'parsing',
        title: `Skipped ${skippedMalformed.length} malformed filing ${skippedMalformed.length === 1 ? 'entry' : 'entries'}`,
        detected: `Found ${skippedMalformed.length} row${skippedMalformed.length === 1 ? '' : 's'} in the "filings" array that were not valid JSON objects (at index ${skippedMalformed.slice(0, 5).map((s) => s.index).join(', ')}${skippedMalformed.length > 5 ? ', …' : ''}).`,
        handled: 'Skipped only the invalid entries and continued building the company story from all valid filings.',
        recommendation: 'Inspect the source JSON export for corrupted array entries.',
      });
    }

    // 2. Deduplicate identical filing IDs (O(n) via Map)
    const idGroups = new Map();
    for (const rec of normalizedAll) {
      if (!rec.hasId) continue;
      let grp = idGroups.get(rec.id);
      if (!grp) {
        grp = [];
        idGroups.set(rec.id, grp);
      }
      grp.push(rec);
    }

    const activePool = [];
    const removedDuplicates = [];
    const conflictingDupIds = [];
    const handledDuplicateIdSet = new Set();

    for (const rec of normalizedAll) {
      if (!rec.hasId) {
        activePool.push(rec);
        continue;
      }
      if (handledDuplicateIdSet.has(rec.id)) continue;
      handledDuplicateIdSet.add(rec.id);

      const grp = idGroups.get(rec.id);
      if (grp.length === 1) {
        activePool.push(grp[0]);
        continue;
      }

      // Check if records are identical in payload or conflicting
      const sigs = new Set(grp.map(canonicalPayloadSignature));
      if (sigs.size === 1) {
        // Pick canonical: prefer exact ISO date, then higher completeness, then earliest index
        const sorted = [...grp].sort((a, b) => {
          const aIso = a.parsedDate.valid && !a.parsedDate.nonIso ? 1 : 0;
          const bIso = b.parsedDate.valid && !b.parsedDate.nonIso ? 1 : 0;
          if (aIso !== bIso) return bIso - aIso;
          const compDiff = countCompleteness(b.raw) - countCompleteness(a.raw);
          if (compDiff !== 0) return compDiff;
          return a.sourceIndex - b.sourceIndex;
        });
        const keeper = sorted[0];
        const dups = sorted.slice(1);
        const dateVariants = [...new Set(grp.map((r) => String(r.raw.filed || '')))];
        const hasFormatDiff = dateVariants.length > 1;

        keeper.flags.push('deduplicated');
        activePool.push(keeper);

        for (const d of dups) {
          d.status = 'duplicate_removed';
          d.duplicateOfUid = keeper.uid;
          d.flags.push('duplicate');
          removedDuplicates.push({ kept: keeper, dropped: d, hasFormatDiff, dateVariants });
        }
      } else {
        // Conflicting records sharing the same ID! Keep both visible but flag HIGH
        conflictingDupIds.push({ id: rec.id, records: grp });
        for (const r of grp) {
          r.flags.push('id_conflict');
          activePool.push(r);
        }
      }
    }

    if (removedDuplicates.length > 0) {
      const groupedById = new Map();
      for (const item of removedDuplicates) {
        const k = item.kept.id;
        if (!groupedById.has(k)) {
          groupedById.set(k, { kept: item.kept, count: 0, dateVariants: item.dateVariants, hasFormatDiff: item.hasFormatDiff });
        }
        groupedById.get(k).count++;
      }
      const uniqueIds = [...groupedById.keys()];
      const capped = capList(uniqueIds, 6);
      if (uniqueIds.length === 1) {
        const info = groupedById.get(uniqueIds[0]);
        const fmtDetail = info.hasFormatDiff
          ? ` — one used a non-standard date (${info.dateVariants.join(' vs ')})`
          : '';
        addAnomaly({
          severity: 'medium',
          category: 'duplicates',
          title: `Duplicate filing ID removed (${info.kept.id})`,
          detected: `Filing ${info.kept.id} (${info.kept.formInfo.label}${info.kept.effectiveFY ? `, FY ${info.kept.effectiveFY}` : ''}) appeared ${info.count + 1} times with identical data${fmtDetail}.`,
          handled: `Kept the canonical record${info.kept.parsedDate.valid ? ` (${info.kept.parsedDate.iso})` : ''} and excluded ${info.count} duplicate ${info.count === 1 ? 'copy' : 'copies'} so figures and filing counts aren’t double-counted.`,
          recommendation: 'Deduplicate upstream filing exports by ID after normalizing dates.',
          filingIds: [info.kept.id],
          financialYear: info.kept.effectiveFY,
        });
      } else {
        addAnomaly({
          severity: 'medium',
          category: 'duplicates',
          title: `${removedDuplicates.length} duplicate filings removed across ${uniqueIds.length} IDs`,
          detected: `Repeated filing IDs with identical payloads were detected: ${capped.items.join(', ')}${capped.extra > 0 ? ` (+${capped.extra} more)` : ''}.`,
          handled: 'Kept one canonical copy per ID (preferring ISO-formatted dates and more complete entries) and excluded all extra copies from totals and charts.',
          recommendation: 'Deduplicate your filings export before uploading.',
          filingIds: capped.items,
        });
      }
    }

    if (conflictingDupIds.length > 0) {
      const ids = conflictingDupIds.map((c) => c.id);
      const capped = capList(ids, 6);
      addAnomaly({
        severity: 'high',
        category: 'duplicates',
        title: `Conflicting records share the same filing ID (${capped.items.join(', ')}${capped.extra ? '…' : ''})`,
        detected: `${conflictingDupIds.length} filing ID${conflictingDupIds.length === 1 ? '' : 's'} appeared multiple times with different amounts, dates, or form types.`,
        handled: 'Kept all conflicting records visible in the ledger so no potentially material change is hidden.',
        recommendation: 'Verify the authoritative filing in the official MCA portal.',
        filingIds: capped.items,
      });
    }

    // 2b. Check near-duplicate Accounts (different ID, same FY + identical values)
    const acctSigMap = new Map();
    const nearDupAccounts = [];
    for (const rec of activePool) {
      if (rec.formInfo.key !== 'accounts' || !rec.effectiveFY || !rec.hasAccountValues) continue;
      const key = nearDuplicateAccountsKey(rec);
      const prev = acctSigMap.get(key);
      if (prev && prev.id !== rec.id) {
        nearDupAccounts.push({ kept: prev, dropped: rec });
      } else {
        acctSigMap.set(key, rec);
      }
    }
    if (nearDupAccounts.length > 0) {
      const ids = nearDupAccounts.flatMap((x) => [x.kept.id, x.dropped.id]);
      const capped = capList([...new Set(ids)], 8);
      for (const pair of nearDupAccounts) {
        pair.dropped.flags.push('near_duplicate');
      }
      addAnomaly({
        severity: 'info',
        category: 'duplicates',
        title: `${nearDupAccounts.length} identical Accounts filing${nearDupAccounts.length === 1 ? '' : 's'} under different IDs`,
        detected: `Multiple Accounts entries for the same financial year carry identical revenue and profit values (${capped.items.join(', ')}${capped.extra ? '…' : ''}).`,
        handled: 'Retained both in the ledger and used the latest filing date as the active record for that financial year.',
        filingIds: capped.items,
      });
    }

    // 3. Report date parsing & format anomalies
    // Only report non-ISO dates that weren't purely explained away — actually DO report them clearly!
    if (nonIsoRecords.length > 0) {
      const uniqueIds = [...new Set(nonIsoRecords.map((r) => r.id))];
      const formats = [...new Set(nonIsoRecords.map((r) => r.format))];
      const capped = capList(uniqueIds, 6);
      const examples = nonIsoRecords.slice(0, 3).map((r) => `"${r.raw}" → ${r.iso}`).join(', ');
      const ambigCount = nonIsoRecords.filter((r) => r.ambiguous).length;
      addAnomaly({
        severity: ambigCount > 0 ? 'medium' : 'info',
        category: 'dates',
        title: `Inconsistent date format on ${uniqueIds.length} ${uniqueIds.length === 1 ? 'filing' : 'filings'} (${formats.join(', ')})`,
        detected: `Expected ISO YYYY-MM-DD, but found non-standard date format${formats.length > 1 ? 's' : ''}: ${examples}${nonIsoRecords.length > 3 ? ` (+${nonIsoRecords.length - 3} more)` : ''}.${ambigCount > 0 ? ` ${ambigCount} date(s) could be ambiguous between DD/MM and MM/DD and were read using Indian DD/MM/YYYY order.` : ''}`,
        handled: 'Parsed and normalized every date into ISO YYYY-MM-DD before sorting the timeline and assigning financial years.',
        recommendation: ambigCount > 0 ? 'Confirm ambiguous day/month dates against source PDFs.' : 'Standardize exported dates to ISO YYYY-MM-DD.',
        filingIds: capped.items,
      });
    }

    if (invalidDateRecords.length > 0) {
      const capped = capList(invalidDateRecords.map((r) => r.id), 6);
      addAnomaly({
        severity: 'high',
        category: 'dates',
        title: `${invalidDateRecords.length} filing${invalidDateRecords.length === 1 ? '' : 's'} with missing or invalid dates`,
        detected: `Could not parse filing dates for: ${invalidDateRecords.slice(0, 4).map((r) => `${r.id} ("${r.raw}")`).join(', ')}${invalidDateRecords.length > 4 ? ` (+${invalidDateRecords.length - 4} more)` : ''}.`,
        handled: 'Placed undated records at the end of the ledger and grouped them under their stated financial year where available.',
        recommendation: 'Correct invalid filing dates in the source JSON.',
        filingIds: capped.items,
      });
    }

    if (futureDateRecords.length > 0) {
      const capped = capList(futureDateRecords.map((r) => r.id), 6);
      addAnomaly({
        severity: 'medium',
        category: 'dates',
        title: `${futureDateRecords.length} filing${futureDateRecords.length === 1 ? '' : 's'} dated in the future`,
        detected: `Filing date lies after today for: ${futureDateRecords.slice(0, 4).map((r) => `${r.id} (${r.iso})`).join(', ')}.`,
        handled: 'Kept visible with a flag for verification.',
        recommendation: 'Double-check whether the year was mistyped.',
        filingIds: capped.items,
      });
    }

    if (missingIdRecords.length > 0) {
      const capped = capList(missingIdRecords, 6);
      addAnomaly({
        severity: 'info',
        category: 'parsing',
        title: `Assigned fallback IDs to ${missingIdRecords.length} unlabelled ${missingIdRecords.length === 1 ? 'filing' : 'filings'}`,
        detected: `Some entries lacked an "id" field (${capped.items.join(', ')}${capped.extra ? ` +${capped.extra} more` : ''}).`,
        handled: 'Generated stable row identifiers (ROW-N) so every record can be referenced and searched.',
      });
    }

    if (coercedNumRecords.length > 0) {
      const uniq = [...new Set(coercedNumRecords)];
      const capped = capList(uniq, 6);
      addAnomaly({
        severity: 'info',
        category: 'units',
        title: `Numeric values stored as text on ${uniq.length} ${uniq.length === 1 ? 'filing' : 'filings'}`,
        detected: `Monetary amounts were formatted as strings (e.g., with quotes or commas) in ${capped.items.join(', ')}${capped.extra ? ` (+${capped.extra} more)` : ''}.`,
        handled: 'Safely stripped formatting and converted valid text numbers to numeric INR values.',
        filingIds: capped.items,
      });
    }

    if (missingUnitRecords.length > 0) {
      const capped = capList(missingUnitRecords, 6);
      addAnomaly({
        severity: 'high',
        category: 'units',
        title: `Missing monetary unit on ${missingUnitRecords.length} Accounts ${missingUnitRecords.length === 1 ? 'filing' : 'filings'}`,
        detected: `No "unit" (rupees/lakhs/crores) specified for: ${capped.items.join(', ')}${capped.extra ? ` (+${capped.extra} more)` : ''}.`,
        handled: 'Excluded from scaled charts rather than guessing an unverified unit; retained in the filings ledger.',
        recommendation: 'Specify "unit" as "rupees", "lakhs", or "crores" in those Accounts records.',
        filingIds: capped.items,
      });
    }

    if (unknownUnitRecords.length > 0) {
      const uniqUnits = [...new Set(unknownUnitRecords.map((u) => u.raw))];
      const capped = capList(unknownUnitRecords.map((u) => u.id), 6);
      addAnomaly({
        severity: 'high',
        category: 'units',
        title: `Unrecognized unit${uniqUnits.length > 1 ? 's' : ''} (${uniqUnits.slice(0, 3).join(', ')})`,
        detected: `Could not convert unit label on ${unknownUnitRecords.length} Accounts ${unknownUnitRecords.length === 1 ? 'filing' : 'filings'}.`,
        handled: 'Excluded those figures from charts to avoid misleading conversions and preserved the raw text in the ledger.',
        filingIds: capped.items,
      });
    }

    if (invalidAmountRecords.length > 0) {
      const capped = capList(invalidAmountRecords.map((a) => `${a.id}.${a.field}`), 6);
      addAnomaly({
        severity: 'medium',
        category: 'parsing',
        title: `Non-numeric revenue or profit on ${invalidAmountRecords.length} ${invalidAmountRecords.length === 1 ? 'entry' : 'entries'}`,
        detected: `Found unreadable numeric values: ${invalidAmountRecords.slice(0, 4).map((a) => `${a.id} ${a.field}="${a.raw}"`).join(', ')}.`,
        handled: 'Treated unreadable figures as missing (—) instead of zero so totals and margins stay accurate.',
        filingIds: [...new Set(invalidAmountRecords.slice(0, 6).map((a) => a.id))],
      });
    }

    // 4. Sort activePool chronologically (with stable tie-breaker)
    activePool.sort((a, b) => {
      if (a.sortTs !== b.sortTs) return a.sortTs - b.sortTs;
      if (a.idNumber !== null && b.idNumber !== null && a.idNumber !== b.idNumber) return a.idNumber - b.idNumber;
      return a.sourceIndex - b.sourceIndex;
    });

    // 5. Handle revised / multiple Accounts per FY
    const accountsByFY = new Map();
    const accountsNoFY = [];
    for (const rec of activePool) {
      if (rec.formInfo.key !== 'accounts') continue;
      if (!rec.effectiveFY) {
        accountsNoFY.push(rec);
        continue;
      }
      let arr = accountsByFY.get(rec.effectiveFY);
      if (!arr) {
        arr = [];
        accountsByFY.set(rec.effectiveFY, arr);
      }
      arr.push(rec);
    }

    const activeAccountsByFY = new Map();
    const revisedEvents = [];
    const mixedUnitsSet = new Set();
    const mixedUnitsSeq = [];

    const sortedAcctFYs = [...accountsByFY.keys()].sort((a, b) => U.fyStartYear(a) - U.fyStartYear(b));
    for (const fy of sortedAcctFYs) {
      const list = accountsByFY.get(fy);
      for (const r of list) {
        if (r.unitInfo && r.unitInfo.known) {
          if (!mixedUnitsSet.has(r.unitInfo.key)) mixedUnitsSet.add(r.unitInfo.key);
          mixedUnitsSeq.push({ fy, unit: r.unitInfo.key, id: r.id });
        }
      }
      if (list.length === 1) {
        activeAccountsByFY.set(fy, list[0]);
        continue;
      }
      // Choose authoritative filing: prefer explicit revised/restated note, then latest date, then highest ID number
      const ranked = [...list].sort((a, b) => {
        if (a.isRevisedNote !== b.isRevisedNote) return b.isRevisedNote ? 1 : -1;
        if (a.sortTs !== b.sortTs) return b.sortTs - a.sortTs;
        if (a.idNumber !== null && b.idNumber !== null && a.idNumber !== b.idNumber) return b.idNumber - a.idNumber;
        return b.sourceIndex - a.sourceIndex;
      });
      const active = ranked[0];
      const older = ranked.slice(1).sort((a, b) => a.sortTs - b.sortTs);
      const prevLatest = older[older.length - 1];

      active.flags.push('revised');
      active.supersedesIds = older.map((o) => o.id);
      if (active.revenueInr !== null && prevLatest.revenueInr !== null) {
        active.deltaRevenueInr = active.revenueInr - prevLatest.revenueInr;
      }
      if (active.profitInr !== null && prevLatest.profitInr !== null) {
        active.deltaProfitInr = active.profitInr - prevLatest.profitInr;
      }

      for (const o of older) {
        o.status = 'superseded';
        o.supersededById = active.id;
        o.flags.push('superseded');
      }

      activeAccountsByFY.set(fy, active);
      revisedEvents.push({ fy, active, older, prevLatest });
    }

    for (const rev of revisedEvents) {
      const revDelta = rev.active.deltaRevenueInr;
      const profDelta = rev.active.deltaProfitInr;
      const revChangeStr = revDelta !== null
        ? `revenue ${revDelta >= 0 ? '+' : ''}${U.formatINR(revDelta, 'lakhs')} (${U.formatINR(rev.prevLatest.revenueInr, 'lakhs')} → ${U.formatINR(rev.active.revenueInr, 'lakhs')})`
        : 'updated revenue';
      const profChangeStr = profDelta !== null
        ? `profit ${profDelta >= 0 ? '+' : ''}${U.formatINR(profDelta, 'lakhs')} (${U.formatINR(rev.prevLatest.profitInr, 'lakhs')} → ${U.formatINR(rev.active.profitInr, 'lakhs')})`
        : 'updated profit';

      addAnomaly({
        severity: 'medium',
        category: 'revisions',
        title: `Revised Accounts for FY ${rev.fy} (${rev.older.map((o) => o.id).join(', ')} → ${rev.active.id})`,
        detected: `${rev.older.length + 1} Accounts filings exist for FY ${rev.fy}. ${rev.active.id} (filed ${rev.active.parsedDate.iso || 'later'}${rev.active.note ? `, noted "${rev.active.note}"` : ''}) supersedes ${rev.prevLatest.id} (filed ${rev.prevLatest.parsedDate.iso || 'earlier'}): ${revChangeStr}; ${profChangeStr}.`,
        handled: `Used the revised filing (${rev.active.id}) for KPIs, charts, and year-by-year metrics while archiving ${rev.older.map((o) => o.id).join(', ')} in the audit trail and ledger.`,
        recommendation: 'Review the reason for restatement/revision with the statutory auditor.',
        filingIds: [...rev.older.map((o) => o.id), rev.active.id],
        financialYear: rev.fy,
      });
    }

    // Report mixed units across Accounts
    if (mixedUnitsSet.size > 1) {
      const unitTransitions = [];
      let prevUnit = null;
      for (const item of mixedUnitsSeq) {
        if (item.unit !== prevUnit) {
          unitTransitions.push(`${item.unit} (from FY ${item.fy})`);
          prevUnit = item.unit;
        }
      }
      addAnomaly({
        severity: 'medium',
        category: 'units',
        title: `Mixed monetary units across Accounts (${[...mixedUnitsSet].join(', ')})`,
        detected: `Accounts filings switch units over time: ${unitTransitions.slice(0, 6).join(' → ')}${unitTransitions.length > 6 ? ' → …' : ''}.`,
        handled: 'Normalized every figure into canonical Indian Rupees internally before converting consistently to your chosen display unit (Auto, Lakhs, Crores, or Rupees).',
        recommendation: 'Double-check unit labels whenever a company changes reporting units between years.',
      });
    }

    // 6. Detect suspected unit mismatch (e.g., crores mislabeled as lakhs -> 100× outlier)
    const activeAcctsOrdered = sortedAcctFYs
      .map((fy) => activeAccountsByFY.get(fy))
      .filter((r) => r && r.revenueInr !== null && r.revenueInr > 0);

    const CANDIDATE_FACTORS = [100, 1000, 100000, 10, 0.01, 0.001, 0.00001, 0.1];
    const unitMismatchFindings = [];

    function marginOf(rec) {
      if (!rec || rec.revenueInr === null || rec.revenueInr === 0 || rec.profitInr === null) return null;
      return (rec.profitInr / rec.revenueInr) * 100;
    }

    // Pass 1: Bracketed interior outliers (strongest signal: differs sharply from BOTH prev & next)
    for (let i = 1; i < activeAcctsOrdered.length - 1; i++) {
      const cur = activeAcctsOrdered[i];
      const prev = activeAcctsOrdered[i - 1];
      const next = activeAcctsOrdered[i + 1];
      const curUnitFactor = cur.unitInfo && cur.unitInfo.known ? cur.unitInfo.factor : null;
      if (!curUnitFactor) continue;

      const downRatioPrev = prev.revenueInr / cur.revenueInr;
      const downRatioNext = next.revenueInr / cur.revenueInr;
      const upRatioPrev = cur.revenueInr / prev.revenueInr;
      const upRatioNext = cur.revenueInr / next.revenueInr;
      const isExtremeDrop = downRatioPrev >= 12 && downRatioNext >= 12;
      const isExtremeSpike = upRatioPrev >= 12 && upRatioNext >= 12;

      if (!isExtremeDrop && !isExtremeSpike) continue;

      const geoMean = Math.sqrt(prev.revenueInr * next.revenueInr);
      const targetFactor = geoMean / cur.revenueInr;
      let closest = null;
      let bestDist = Infinity;
      for (const f of CANDIDATE_FACTORS) {
        const dist = Math.abs(Math.log10(targetFactor / f));
        if (dist < bestDist && dist < 0.45) {
          const adjRev = cur.revenueInr * f;
          const minN = Math.min(prev.revenueInr, next.revenueInr);
          const maxN = Math.max(prev.revenueInr, next.revenueInr);
          if (adjRev >= minN * 0.35 && adjRev <= maxN * 2.8) {
            bestDist = dist;
            closest = f;
          }
        }
      }
      if (closest !== null) {
        const impliedFactor = curUnitFactor * closest;
        const impliedUnitLabel = unitLabelForFactor(impliedFactor);
        const curMargin = marginOf(cur);
        const prevMargin = marginOf(prev);
        const nextMargin = marginOf(next);
        const marginMatches =
          curMargin !== null &&
          prevMargin !== null &&
          nextMargin !== null &&
          Math.abs(curMargin - ((prevMargin + nextMargin) / 2)) < 8;

        const bestFix = {
          factor: closest,
          fromUnit: cur.unitInfo.label,
          toUnit: impliedUnitLabel || `×${closest}`,
          literalRevenueInr: cur.revenueInr,
          literalProfitInr: cur.profitInr,
          adjustedRevenueInr: cur.revenueInr * closest,
          adjustedProfitInr: cur.profitInr !== null ? cur.profitInr * closest : null,
          prevFY: prev.effectiveFY,
          prevRevenueInr: prev.revenueInr,
          nextFY: next.effectiveFY,
          nextRevenueInr: next.revenueInr,
          downRatioPrev,
          downRatioNext,
          upRatioPrev,
          upRatioNext,
          marginPct: curMargin,
          prevMarginPct: prevMargin,
          nextMarginPct: nextMargin,
          marginMatches,
          confidence: impliedUnitLabel && marginMatches ? 'very_high' : (impliedUnitLabel ? 'high' : 'medium'),
          mode: 'bracketed',
        };
        cur.suspectedUnitFix = bestFix;
        cur.flags.push('unit_mismatch');
        unitMismatchFindings.push({ rec: cur, fix: bestFix });
      }
    }

    // Pass 2: Edge outliers (first or last year only; compare against neighbor's adjusted value
    // so an already-caught interior outlier never causes a false positive on the edge year!)
    if (activeAcctsOrdered.length >= 2) {
      const edgeIndices = [0, activeAcctsOrdered.length - 1];
      for (const i of edgeIndices) {
        const cur = activeAcctsOrdered[i];
        if (cur.suspectedUnitFix) continue;
        const curUnitFactor = cur.unitInfo && cur.unitInfo.known ? cur.unitInfo.factor : null;
        if (!curUnitFactor) continue;
        const isFirst = i === 0;
        const prev = isFirst ? null : activeAcctsOrdered[i - 1];
        const next = isFirst ? activeAcctsOrdered[i + 1] : null;
        const neighbor = prev || next;
        if (!neighbor) continue;

        const neighborRev = neighbor.suspectedUnitFix ? neighbor.suspectedUnitFix.adjustedRevenueInr : neighbor.revenueInr;
        if (!neighborRev || neighborRev <= 0) continue;

        const ratio = neighborRev / cur.revenueInr;
        for (const f of [100, 1000, 100000, 0.01, 0.001, 0.00001]) {
          const dist = Math.abs(Math.log10(ratio / f));
          if (dist < 0.25) {
            const impliedUnitLabel = unitLabelForFactor(curUnitFactor * f);
            const curMargin = marginOf(cur);
            const nMargin = marginOf(neighbor);
            const marginConsistent = curMargin !== null && nMargin !== null && Math.abs(curMargin - nMargin) < 5;
            if (impliedUnitLabel && marginConsistent) {
              const bestFix = {
                factor: f,
                fromUnit: cur.unitInfo.label,
                toUnit: impliedUnitLabel,
                literalRevenueInr: cur.revenueInr,
                literalProfitInr: cur.profitInr,
                adjustedRevenueInr: cur.revenueInr * f,
                adjustedProfitInr: cur.profitInr !== null ? cur.profitInr * f : null,
                prevFY: prev ? prev.effectiveFY : null,
                prevRevenueInr: prev ? neighborRev : null,
                nextFY: next ? next.effectiveFY : null,
                nextRevenueInr: next ? neighborRev : null,
                marginPct: curMargin,
                prevMarginPct: prev ? nMargin : null,
                nextMarginPct: next ? nMargin : null,
                marginMatches: true,
                confidence: 'medium',
                mode: 'edge',
              };
              cur.suspectedUnitFix = bestFix;
              cur.flags.push('unit_mismatch');
              unitMismatchFindings.push({ rec: cur, fix: bestFix });
              break;
            }
          }
        }
      }
    }

    for (const item of unitMismatchFindings) {
      const { rec, fix } = item;
      const multStr = fix.factor >= 1 ? `${fix.factor}×` : `1/${Math.round(1 / fix.factor)}×`;
      const prevTxt = fix.prevFY ? `FY ${fix.prevFY} (${U.formatINR(fix.prevRevenueInr, 'auto')})` : null;
      const nextTxt = fix.nextFY ? `FY ${fix.nextFY} (${U.formatINR(fix.nextRevenueInr, 'auto')})` : null;
      const neighborTxt = [prevTxt, nextTxt].filter(Boolean).join(' and ');
      const marginTxt = fix.marginMatches && fix.marginPct !== null
        ? ` Net margin (${fix.marginPct.toFixed(1)}%) stays completely consistent with neighboring years${fix.prevMarginPct !== null && fix.nextMarginPct !== null ? ` (${fix.prevMarginPct.toFixed(1)}% and ${fix.nextMarginPct.toFixed(1)}%)` : ''}.`
        : '';

      addAnomaly({
        severity: 'high',
        category: 'units',
        title: `Suspected ${multStr} unit mismatch in FY ${rec.effectiveFY} (${rec.id})`,
        detected: `Reported as "${fix.fromUnit}" (revenue ${U.formatRawAmount(rec.rawRevenue, fix.fromUnit)}, profit ${U.formatRawAmount(rec.rawProfit, fix.fromUnit)}), which is off by ~${multStr} compared to ${neighborTxt}.${marginTxt} Likely mislabeled — should probably be "${fix.toUnit}" (${U.formatINR(fix.adjustedRevenueInr, 'auto')} revenue, ${U.formatINR(fix.adjustedProfitInr, 'auto')} profit).`,
        handled: `Flagged prominently and applied a reversible ${multStr} adjustment (${fix.fromUnit} → ${fix.toUnit}) in Adjusted View so growth trends aren’t distorted. Use the "Unit fix" toggle anytime to view the literal filed value (${U.formatINR(fix.literalRevenueInr, 'auto')}).`,
        recommendation: `Verify the unit box on the signed AOC-4 PDF for filing ${rec.id} before finalizing reports.`,
        filingIds: [rec.id],
        financialYear: rec.effectiveFY,
        toggleableUnitFix: true,
      });
    }

    // 7. Missing Financial Year gaps & Missing Annual Returns
    const allKnownStartYears = [];
    for (const fy of sortedAcctFYs) allKnownStartYears.push(U.fyStartYear(fy));
    for (const rec of activePool) {
      if (rec.effectiveFY) allKnownStartYears.push(U.fyStartYear(rec.effectiveFY));
    }

    const minAcctSY = sortedAcctFYs.length ? U.fyStartYear(sortedAcctFYs[0]) : null;
    const maxAcctSY = sortedAcctFYs.length ? U.fyStartYear(sortedAcctFYs[sortedAcctFYs.length - 1]) : null;
    const missingAccountFYs = [];
    if (minAcctSY !== null && maxAcctSY !== null) {
      for (let sy = minAcctSY; sy <= maxAcctSY; sy++) {
        const fy = U.fyFromStartYear(sy);
        if (!activeAccountsByFY.has(fy)) missingAccountFYs.push(fy);
      }
    }

    if (missingAccountFYs.length > 0) {
      const capped = capList(missingAccountFYs, 8);
      const fyListText = capped.items.map((f) => `FY ${f}`).join(', ') + (capped.extra ? ` (+${capped.extra} more)` : '');
      addAnomaly({
        severity: 'high',
        category: 'gaps',
        title: `Missing Accounts for ${missingAccountFYs.length === 1 ? `FY ${missingAccountFYs[0]}` : `${missingAccountFYs.length} financial years`}`,
        detected: `No Accounts filing was found for ${fyListText} between FY ${sortedAcctFYs[0]} and FY ${sortedAcctFYs[sortedAcctFYs.length - 1]}.`,
        handled: 'Shown explicitly as a gap slot in the timeline and chart (with dashed connecting lines in trend charts) so missing years are never mistaken for consecutive years.',
        recommendation: 'Check whether these AOC-4 filings were missed in the data export or remain unfiled on MCA.',
        financialYear: missingAccountFYs[0],
      });
    }

    // Annual return coverage check
    const annualReturnsByFY = new Map();
    for (const rec of activePool) {
      if (rec.formInfo.key === 'annual_return' && rec.effectiveFY) {
        const list = annualReturnsByFY.get(rec.effectiveFY) || [];
        list.push(rec);
        annualReturnsByFY.set(rec.effectiveFY, list);
      }
    }
    const missingAnnualReturnFYs = [];
    if (minAcctSY !== null && maxAcctSY !== null) {
      for (let sy = minAcctSY; sy <= maxAcctSY; sy++) {
        const fy = U.fyFromStartYear(sy);
        if (!annualReturnsByFY.has(fy)) missingAnnualReturnFYs.push(fy);
      }
    }

    const totalFYsInSpan = minAcctSY !== null && maxAcctSY !== null ? (maxAcctSY - minAcctSY + 1) : 0;
    if (missingAnnualReturnFYs.length > 0 && annualReturnsByFY.size > 0) {
      const capped = capList(missingAnnualReturnFYs, 8);
      addAnomaly({
        severity: 'info',
        category: 'gaps',
        title: `Annual Returns missing for ${missingAnnualReturnFYs.length} of ${totalFYsInSpan} financial years`,
        detected: `Annual returns are present for ${annualReturnsByFY.size} FYs, and absent for ${capped.items.map((f) => `FY ${f}`).join(', ')}${capped.extra ? ` (+${capped.extra} more)` : ''}.`,
        handled: 'Noted in the governance summary and timeline without blocking financial trend analysis.',
        recommendation: 'Fetch missing MGT-7 / MGT-7A returns if full shareholder history is needed for due diligence.',
      });
    }

    // 8. Loan registration vs repayment consistency (O(n) via Map keyed by lender)
    const loansByLender = new Map();
    const loanSummary = [];
    const loanParadoxes = [];
    const unmatchedRepayments = [];
    const loanAmountMismatches = [];

    for (const rec of activePool) {
      if (rec.formInfo.key !== 'loan_registered' && rec.formInfo.key !== 'loan_repaid') continue;
      const lenderKey = U.safeText(rec.lender, 'unknown lender').toLowerCase();
      let bucket = loansByLender.get(lenderKey);
      if (!bucket) {
        bucket = { lender: U.safeText(rec.lender, 'Unknown Lender'), registered: [], repaid: [] };
        loansByLender.set(lenderKey, bucket);
      }
      if (rec.formInfo.key === 'loan_registered') bucket.registered.push(rec);
      else bucket.repaid.push(rec);
    }

    for (const bucket of loansByLender.values()) {
      const matchedRepaidSet = new Set();
      for (const reg of bucket.registered) {
        // Prefer exact amount match
        let match = bucket.repaid.find((rep) => !matchedRepaidSet.has(rep.uid) && rep.amountInr !== null && reg.amountInr !== null && Math.abs(rep.amountInr - reg.amountInr) < 1);
        if (!match) {
          match = bucket.repaid.find((rep) => !matchedRepaidSet.has(rep.uid));
        }
        if (match) {
          matchedRepaidSet.add(match.uid);
          const dayDiff = U.daysBetween(reg.sortTs, match.sortTs);
          const isTemporalParadox = reg.parsedDate.valid && match.parsedDate.valid && match.sortTs < reg.sortTs;
          const amountDiff = reg.amountInr !== null && match.amountInr !== null && Math.abs(reg.amountInr - match.amountInr) >= 1;
          if (isTemporalParadox) {
            reg.flags.push('date_conflict');
            match.flags.push('date_conflict');
            loanParadoxes.push({ lender: bucket.lender, reg, rep: match, daysBefore: Math.abs(dayDiff) });
          }
          if (amountDiff) {
            loanAmountMismatches.push({ lender: bucket.lender, reg, rep: match });
          }
          loanSummary.push({
            lender: bucket.lender,
            amountInr: reg.amountInr,
            registeredDate: reg.parsedDate.iso,
            registeredId: reg.id,
            repaidDate: match.parsedDate.iso,
            repaidId: match.id,
            repaidAmountInr: match.amountInr,
            status: isTemporalParadox ? 'conflict' : (amountDiff ? 'partial' : 'repaid'),
            daysBefore: isTemporalParadox ? Math.abs(dayDiff) : null,
          });
        } else {
          loanSummary.push({
            lender: bucket.lender,
            amountInr: reg.amountInr,
            registeredDate: reg.parsedDate.iso,
            registeredId: reg.id,
            repaidDate: null,
            repaidId: null,
            repaidAmountInr: null,
            status: 'active',
            daysBefore: null,
          });
        }
      }
      for (const rep of bucket.repaid) {
        if (!matchedRepaidSet.has(rep.uid)) {
          rep.flags.push('unmatched_loan');
          unmatchedRepayments.push({ lender: bucket.lender, rep });
        }
      }
    }

    for (const p of loanParadoxes) {
      const idNote = p.reg.idNumber !== null && p.rep.idNumber !== null && p.rep.idNumber > p.reg.idNumber
        ? ` Notably, repayment ID ${p.rep.id} is higher than registration ID ${p.reg.id}, suggesting a likely backdated or mistyped year.`
        : '';
      addAnomaly({
        severity: 'high',
        category: 'logic',
        title: `Loan repayment dated before loan registration (${p.rep.id} vs ${p.reg.id})`,
        detected: `Loan ${p.reg.id} (${U.formatINR(p.reg.amountInr, 'auto')} from ${p.lender}) was registered on ${p.reg.parsedDate.iso}, yet repayment ${p.rep.id} (same lender & amount) is dated ${p.rep.parsedDate.iso} — ${p.daysBefore} days earlier.${idNote}`,
        handled: `Kept both records visible at their stated dates with conflict warnings and marked the loan status as "Verify date" instead of assuming it closed before disbursement.`,
        recommendation: 'Cross-check Form CHG-1 (registration) and Form CHG-4 (satisfaction of charge) dates on the MCA portal.',
        filingIds: [p.reg.id, p.rep.id],
        financialYear: p.rep.effectiveFY,
      });
    }

    for (const m of loanAmountMismatches) {
      addAnomaly({
        severity: 'medium',
        category: 'logic',
        title: `Loan repayment amount differs from registered loan (${m.lender})`,
        detected: `Registered ${m.reg.id} for ${U.formatINR(m.reg.amountInr, 'auto')}, while repayment ${m.rep.id} states ${U.formatINR(m.rep.amountInr, 'auto')}.`,
        handled: 'Displayed the loan as partially settled / mismatched for manual review.',
        filingIds: [m.reg.id, m.rep.id],
      });
    }

    if (unmatchedRepayments.length > 0) {
      const capped = capList(unmatchedRepayments.map((u) => u.rep.id), 6);
      addAnomaly({
        severity: 'medium',
        category: 'logic',
        title: `${unmatchedRepayments.length} loan repayment${unmatchedRepayments.length === 1 ? '' : 's'} with no matching registration`,
        detected: `Could not pair repayment filing${unmatchedRepayments.length === 1 ? '' : 's'} (${capped.items.join(', ')}${capped.extra ? '…' : ''}) to a registered loan from the same lender.`,
        handled: 'Shown in the timeline with an unmatched-loan flag.',
        filingIds: capped.items,
      });
    }

    // 9. Incorporation, Board & Date Sequence checks
    const incorpRec = activePool.find((r) => r.formInfo.key === 'incorporation') || null;
    if (incorpRec && incorpRec.parsedDate.valid) {
      const beforeIncorp = activePool.filter((r) => r.uid !== incorpRec.uid && r.parsedDate.valid && r.sortTs < incorpRec.sortTs);
      if (beforeIncorp.length > 0) {
        const capped = capList(beforeIncorp.map((r) => r.id), 6);
        addAnomaly({
          severity: 'high',
          category: 'logic',
          title: `${beforeIncorp.length} filing${beforeIncorp.length === 1 ? '' : 's'} dated before incorporation`,
          detected: `Incorporation (${incorpRec.id}) is dated ${incorpRec.parsedDate.iso}, but ${capped.items.join(', ')} carry earlier dates.`,
          handled: 'Flagged for review and kept in chronological order so discrepancies stay transparent.',
          filingIds: [incorpRec.id, ...capped.items],
        });
      }
    }

    // Accounts filed before FY end check
    const prematureAccounts = [];
    for (const rec of activePool) {
      if (rec.formInfo.key !== 'accounts' || !rec.effectiveFY || !rec.parsedDate.valid) continue;
      const fyEnd = U.fyEndTimestamp(rec.effectiveFY);
      if (fyEnd !== null && rec.sortTs < fyEnd) {
        prematureAccounts.push(rec);
        rec.flags.push('date_conflict');
      }
    }
    if (prematureAccounts.length > 0) {
      const capped = capList(prematureAccounts.map((r) => r.id), 6);
      addAnomaly({
        severity: 'high',
        category: 'logic',
        title: `Accounts filed before financial year ended (${capped.items.join(', ')})`,
        detected: `Annual accounts cannot normally be finalized before March 31 of their financial year, yet ${prematureAccounts.slice(0, 3).map((r) => `${r.id} (FY ${r.effectiveFY}, filed ${r.parsedDate.iso})`).join(', ')} precede that date.`,
        handled: 'Flagged for verification and kept in the dataset.',
        filingIds: capped.items,
      });
    }

    // Late Accounts filing informational check (> Oct 30 following March 31 close)
    const lateAccounts = [];
    for (const rec of activePool) {
      if (rec.formInfo.key !== 'accounts' || !rec.effectiveFY || !rec.parsedDate.valid || rec.isRevisedNote) continue;
      const sy = U.fyStartYear(rec.effectiveFY);
      if (sy === null) continue;
      const oct30 = Date.UTC(sy + 1, 9, 30);
      const daysLate = U.daysBetween(oct30, rec.sortTs);
      if (daysLate !== null && daysLate > 5) {
        const isCovidFY = rec.effectiveFY === '2019-20' && rec.sortTs <= Date.UTC(2021, 1, 28);
        lateAccounts.push({ rec, daysLate, isCovidFY });
      }
    }

    // Out-of-order filing IDs vs dates (skip IDs already called out in loan paradoxes only if redundant? Mention clearly!)
    const idOrderIssues = [];
    const byIdNum = activePool
      .filter((r) => r.idNumber !== null && r.parsedDate.valid)
      .sort((a, b) => a.idNumber - b.idNumber);
    let maxDateSoFar = -Infinity;
    let maxRecSoFar = null;
    for (const rec of byIdNum) {
      if (rec.sortTs < maxDateSoFar - 20 * 86400000) { // > 20 days backward relative to earlier filing ID
        idOrderIssues.push({ rec, earlierIdRec: maxRecSoFar, daysBack: U.daysBetween(rec.sortTs, maxDateSoFar) });
      }
      if (rec.sortTs > maxDateSoFar) {
        maxDateSoFar = rec.sortTs;
        maxRecSoFar = rec;
      }
    }
    if (idOrderIssues.length > 0 || lateAccounts.length > 0) {
      const parts = [];
      const fids = [];
      if (lateAccounts.length > 0) {
        const sample = lateAccounts[0];
        const covidNote = sample.isCovidFY ? ' (likely within MCA’s COVID-19 extension for FY 2019-20)' : '';
        parts.push(`FY ${sample.rec.effectiveFY} Accounts (${sample.rec.id}) was filed on ${sample.rec.parsedDate.iso}, ~${sample.daysLate} days past the standard Oct 30 window${covidNote}.`);
        fids.push(...lateAccounts.slice(0, 4).map((l) => l.rec.id));
      }
      if (idOrderIssues.length > 0) {
        const sampleIds = idOrderIssues.slice(0, 3).map((x) => `${x.rec.id} (${x.rec.parsedDate.iso} after ${x.earlierIdRec.id} on ${x.earlierIdRec.parsedDate.iso})`).join('; ');
        parts.push(`Some filing IDs appear out of chronological order: ${sampleIds}${idOrderIssues.length > 3 ? ` (+${idOrderIssues.length - 3} more)` : ''}.`);
        fids.push(...idOrderIssues.slice(0, 4).map((x) => x.rec.id));
      }
      addAnomaly({
        severity: 'info',
        category: 'dates',
        title: lateAccounts.length > 0 && idOrderIssues.length > 0
          ? 'Chronology & filing-timing notes'
          : (lateAccounts.length > 0 ? 'Accounts filed after typical Oct 30 window' : 'Filing IDs out of chronological order'),
        detected: parts.join(' '),
        handled: 'Sorted the company timeline strictly by parsed filing date rather than JSON order or filing ID sequence.',
        recommendation: lateAccounts.length > 0 ? 'Confirm AGM/AOC-4 extension applicability for late-dated filings.' : null,
        filingIds: [...new Set(fids)].slice(0, 8),
      });
    }

    // Track missing `financial_year` inferred records (grouped!)
    if (inferredFyRecords.length > 0) {
      const uniqIds = [...new Set(inferredFyRecords.map((r) => r.id))];
      const capped = capList(uniqIds, 8);
      addAnomaly({
        severity: 'info',
        category: 'dates',
        title: `Inferred Indian financial year for ${uniqIds.length} event ${uniqIds.length === 1 ? 'filing' : 'filings'}`,
        detected: `Non-account filings (${capped.items.join(', ')}${capped.extra ? ` +${capped.extra} more` : ''}) had "financial_year": null.`,
        handled: 'Mapped each event to the Indian Financial Year (April 1 – March 31) derived from its filing date and tagged it with an "FY inferred" badge.',
        filingIds: capped.items,
      });
    }

    // Invalid raw financial_year strings
    const badFYRecs = activePool.filter((r) => r.invalidRawFY);
    if (badFYRecs.length > 0) {
      const capped = capList(badFYRecs.map((r) => r.id), 6);
      addAnomaly({
        severity: 'medium',
        category: 'dates',
        title: `Malformed financial_year values on ${badFYRecs.length} ${badFYRecs.length === 1 ? 'filing' : 'filings'}`,
        detected: `Could not recognize FY labels such as ${badFYRecs.slice(0, 3).map((r) => `"${r.invalidRawFY}" (${r.id})`).join(', ')}.`,
        handled: 'Fell back to inferring the Indian FY from the filing date where valid.',
        filingIds: capped.items,
      });
    }

    // Track board of directors chronologically
    const activeDirectors = new Map(); // lowercase -> { name, joinedDate, joinedId, isFounder }
    const formerDirectors = [];
    const directorTimelineAnomalies = [];
    const boardEventsByDate = new Map();

    for (const rec of activePool) {
      if (rec.formInfo.key === 'incorporation' && rec.directors.length) {
        for (const name of rec.directors) {
          activeDirectors.set(name.toLowerCase(), { name, joinedDate: rec.parsedDate.iso, joinedId: rec.id, isFounder: true });
        }
      } else if (rec.formInfo.key === 'director_joined' && rec.name) {
        activeDirectors.set(rec.name.toLowerCase(), { name: rec.name, joinedDate: rec.parsedDate.iso, joinedId: rec.id, isFounder: false });
        if (rec.parsedDate.iso) {
          const b = boardEventsByDate.get(rec.parsedDate.iso) || { joined: [], left: [] };
          b.joined.push(rec.name);
          boardEventsByDate.set(rec.parsedDate.iso, b);
        }
      } else if (rec.formInfo.key === 'director_left' && rec.name) {
        const key = rec.name.toLowerCase();
        const existing = activeDirectors.get(key);
        if (!existing) {
          directorTimelineAnomalies.push({ rec, reason: 'no prior appointment record' });
        } else {
          activeDirectors.delete(key);
        }
        formerDirectors.push({
          name: existing ? existing.name : rec.name,
          joinedDate: existing ? existing.joinedDate : null,
          leftDate: rec.parsedDate.iso,
          leftId: rec.id,
          isFounder: existing ? existing.isFounder : false,
        });
        if (rec.parsedDate.iso) {
          const b = boardEventsByDate.get(rec.parsedDate.iso) || { joined: [], left: [] };
          b.left.push(rec.name);
          boardEventsByDate.set(rec.parsedDate.iso, b);
        }
      }
    }

    if (directorTimelineAnomalies.length > 0) {
      const capped = capList(directorTimelineAnomalies.map((d) => d.rec.id), 6);
      addAnomaly({
        severity: 'info',
        category: 'logic',
        title: `Director exit without matching appointment record`,
        detected: `${directorTimelineAnomalies.slice(0, 3).map((d) => `${d.rec.name} (${d.rec.id})`).join(', ')} left the board with no prior incorporation/appointment filing in this file.`,
        handled: 'Listed under former directors with an unknown appointment date.',
        filingIds: capped.items,
      });
    }

    // Capital & shareholders history
    let initialCapitalInr = incorpRec && incorpRec.capitalInr !== null ? incorpRec.capitalInr : 0;
    let allotmentsRaisedInr = 0;
    let allotmentsShares = 0;
    const shareAllotments = [];
    const shareholderHistory = [];
    for (const rec of activePool) {
      if (rec.formInfo.key === 'share_allotment') {
        if (rec.raisedInr !== null) allotmentsRaisedInr += rec.raisedInr;
        if (rec.shares !== null) allotmentsShares += rec.shares;
        shareAllotments.push({
          id: rec.id,
          date: rec.parsedDate.iso,
          fy: rec.effectiveFY,
          shares: rec.shares,
          raisedInr: rec.raisedInr,
          pricePerShare: rec.shares && rec.raisedInr ? rec.raisedInr / rec.shares : null,
        });
      } else if (rec.formInfo.key === 'annual_return' && rec.shareholders !== null) {
        shareholderHistory.push({
          id: rec.id,
          fy: rec.effectiveFY,
          date: rec.parsedDate.iso,
          shareholders: rec.shareholders,
        });
      }
    }

    // Build financial series (both Adjusted and Literal views!)
    function buildSeries(useAdjusted) {
      if (minAcctSY === null || maxAcctSY === null) return [];
      const rows = [];
      let prevValid = null;
      for (let sy = minAcctSY; sy <= maxAcctSY; sy++) {
        const fy = U.fyFromStartYear(sy);
        const rec = activeAccountsByFY.get(fy);
        if (!rec) {
          rows.push({
            fy,
            startYear: sy,
            isMissing: true,
            filingId: null,
            filedDate: null,
            revenueInr: null,
            profitInr: null,
            marginPct: null,
            yoyRevPct: null,
            yoyProfitPct: null,
            isConsecutiveYoY: false,
            isRevised: false,
            supersedesIds: [],
            deltaRevenueInr: null,
            deltaProfitInr: null,
            originalUnit: null,
            originalRevenue: null,
            originalProfit: null,
            isUnitAdjusted: false,
            hasUnitWarning: false,
            suspectedUnitFix: null,
            note: null,
            record: null,
          });
          continue;
        }

        const fix = rec.suspectedUnitFix;
        const applyFix = Boolean(useAdjusted && fix);
        const rev = applyFix ? fix.adjustedRevenueInr : rec.revenueInr;
        const prof = applyFix ? fix.adjustedProfitInr : rec.profitInr;
        const margin = rev !== null && rev !== 0 && prof !== null ? (prof / rev) * 100 : null;

        let yoyRevPct = null;
        let yoyProfitPct = null;
        let isConsecutiveYoY = false;
        if (prevValid && prevValid.revenueInr !== null && rev !== null && prevValid.revenueInr > 0) {
          isConsecutiveYoY = prevValid.startYear === sy - 1;
          if (isConsecutiveYoY) {
            yoyRevPct = ((rev - prevValid.revenueInr) / prevValid.revenueInr) * 100;
            if (prevValid.profitInr !== null && prof !== null && prevValid.profitInr > 0 && prof > 0) {
              yoyProfitPct = ((prof - prevValid.profitInr) / prevValid.profitInr) * 100;
            }
          }
        }

        const row = {
          fy,
          startYear: sy,
          isMissing: false,
          filingId: rec.id,
          filedDate: rec.parsedDate.iso,
          revenueInr: rev,
          profitInr: prof,
          marginPct: margin,
          yoyRevPct,
          yoyProfitPct,
          isConsecutiveYoY,
          isRevised: rec.flags.includes('revised'),
          supersedesIds: rec.supersedesIds,
          deltaRevenueInr: rec.deltaRevenueInr,
          deltaProfitInr: rec.deltaProfitInr,
          originalUnit: rec.unitInfo ? rec.unitInfo.label : null,
          originalRevenue: rec.rawRevenue,
          originalProfit: rec.rawProfit,
          isUnitAdjusted: applyFix,
          hasUnitWarning: Boolean(fix),
          suspectedUnitFix: fix,
          note: rec.note,
          record: rec,
        };
        rows.push(row);
        if (rev !== null) prevValid = row;
      }
      return rows;
    }

    function computeMetrics(series) {
      const valid = series.filter((r) => !r.isMissing && r.revenueInr !== null);
      if (valid.length === 0) {
        return {
          count: 0,
          first: null,
          latest: null,
          cagrPct: null,
          spanYears: 0,
          multiple: null,
          bestYear: null,
          bestProfitYear: null,
          lossYears: [],
          cumulativeProfitInr: null,
          cumulativeRevenueInr: null,
          avgMarginPct: null,
        };
      }
      const first = valid[0];
      const latest = valid[valid.length - 1];
      const spanYears = latest.startYear - first.startYear;
      let cagrPct = null;
      let multiple = null;
      if (spanYears > 0 && first.revenueInr > 0 && latest.revenueInr > 0) {
        multiple = latest.revenueInr / first.revenueInr;
        cagrPct = (Math.pow(multiple, 1 / spanYears) - 1) * 100;
      }

      let bestYear = valid[0];
      let bestProfitYear = valid.find((r) => r.profitInr !== null) || null;
      let cumRev = 0;
      let cumProf = 0;
      let hasProf = false;
      const lossYears = [];

      for (const r of valid) {
        cumRev += r.revenueInr;
        if (r.revenueInr > bestYear.revenueInr) bestYear = r;
        if (r.profitInr !== null) {
          hasProf = true;
          cumProf += r.profitInr;
          if (!bestProfitYear || r.profitInr > bestProfitYear.profitInr) bestProfitYear = r;
          if (r.profitInr < 0) lossYears.push(r.fy);
        }
      }

      return {
        count: valid.length,
        first,
        latest,
        cagrPct,
        spanYears,
        multiple,
        bestYear,
        bestProfitYear,
        lossYears,
        cumulativeRevenueInr: cumRev,
        cumulativeProfitInr: hasProf ? cumProf : null,
        avgMarginPct: hasProf && cumRev > 0 ? (cumProf / cumRev) * 100 : null,
      };
    }

    const seriesAdjusted = buildSeries(true);
    const seriesLiteral = buildSeries(false);
    const metricsAdjusted = computeMetrics(seriesAdjusted);
    const metricsLiteral = computeMetrics(seriesLiteral);

    // Build Year-by-Year Timeline Groups
    const eventsByFY = new Map();
    const undatedEvents = [];

    for (const rec of activePool) {
      if (!rec.effectiveFY) {
        undatedEvents.push(rec);
        continue;
      }
      let arr = eventsByFY.get(rec.effectiveFY);
      if (!arr) {
        arr = [];
        eventsByFY.set(rec.effectiveFY, arr);
      }
      arr.push(rec);
    }

    const timelineFYSet = new Set([...eventsByFY.keys(), ...missingAccountFYs]);
    const sortedTimelineFYs = [...timelineFYSet].sort((a, b) => U.fyStartYear(a) - U.fyStartYear(b));

    const timelineYears = sortedTimelineFYs.map((fy) => {
      const evs = eventsByFY.get(fy) || [];
      const acctRec = activeAccountsByFY.get(fy) || null;
      const isMissingAccounts = missingAccountFYs.includes(fy);
      const superseded = evs.filter((r) => r.status === 'superseded');
      const activeEvents = evs.filter((r) => r.status !== 'superseded');

      // Generate plain-English headline for the year
      const tags = [];
      const hasIncorp = activeEvents.some((e) => e.formInfo.key === 'incorporation');
      const hasAllot = activeEvents.some((e) => e.formInfo.key === 'share_allotment');
      const hasLoanReg = activeEvents.some((e) => e.formInfo.key === 'loan_registered');
      const hasLoanRep = activeEvents.some((e) => e.formInfo.key === 'loan_repaid');
      const hasDirJoin = activeEvents.some((e) => e.formInfo.key === 'director_joined');
      const hasDirLeft = activeEvents.some((e) => e.formInfo.key === 'director_left');
      const hasConflict = activeEvents.some((e) => e.flags.includes('date_conflict'));
      const hasUnitFix = Boolean(acctRec && acctRec.suspectedUnitFix);
      const hasRev = Boolean(acctRec && acctRec.flags.includes('revised'));

      let headline = '';
      if (hasIncorp && acctRec) {
        headline = acctRec.profitInr !== null && acctRec.profitInr < 0
          ? 'Company incorporated; first year closed at a loss'
          : 'Company incorporated and first accounts filed';
      } else if (hasIncorp) {
        headline = 'Company incorporated';
      } else if (isMissingAccounts) {
        if (hasDirJoin && hasDirLeft) headline = 'No accounts filed; board leadership changed';
        else if (hasDirJoin || hasDirLeft) headline = 'No accounts filed; director change recorded';
        else headline = 'Accounts filing missing for this year';
      } else if (hasUnitFix) {
        headline = 'Steady growth likely — unit label looks off by 100×';
      } else if (hasRev) {
        headline = 'Accounts filed and later revised';
      } else if (hasLoanReg && hasConflict) {
        headline = 'Loan taken; repayment date conflict flagged';
      } else if (acctRec && acctRec.profitInr !== null && acctRec.profitInr < 0) {
        headline = hasLoanReg ? 'Bank loan registered; year ended in a loss' : 'Year closed with a net loss';
      } else if (hasAllot) {
        headline = 'Equity capital raised via share allotment';
      } else if (acctRec) {
        const sy = U.fyStartYear(fy);
        const prevRow = seriesAdjusted.find((r) => r.startYear === sy - 1 && !r.isMissing);
        const curRow = seriesAdjusted.find((r) => r.fy === fy && !r.isMissing);
        if (prevRow && curRow && prevRow.profitInr < 0 && curRow.profitInr >= 0) {
          headline = 'Turned profitable with strong revenue growth';
        } else if (curRow && curRow.yoyRevPct !== null && curRow.yoyRevPct >= 30) {
          headline = `Rapid revenue expansion (+${curRow.yoyRevPct.toFixed(0)}% YoY)`;
        } else if (curRow && curRow.yoyRevPct !== null && curRow.yoyRevPct >= 10) {
          headline = `Healthy revenue growth (+${curRow.yoyRevPct.toFixed(0)}% YoY)`;
        } else if (curRow && curRow.yoyRevPct !== null && curRow.yoyRevPct < 0) {
          headline = `Revenue dipped (${curRow.yoyRevPct.toFixed(0)}% YoY)`;
        } else {
          headline = 'Routine filings and accounts reported';
        }
      } else {
        headline = `${activeEvents.length} corporate filing${activeEvents.length === 1 ? '' : 's'} recorded`;
      }

      if (hasAllot) tags.push('capital');
      if (hasLoanReg || hasLoanRep) tags.push('loan');
      if (hasDirJoin || hasDirLeft) tags.push('board');
      if (isMissingAccounts || hasConflict || hasUnitFix || hasRev) tags.push('alert');

      return {
        fy,
        startYear: U.fyStartYear(fy),
        headline,
        events: evs,
        activeEvents,
        supersededEvents: superseded,
        accountsRecord: acctRec,
        isMissingAccounts,
        hasConflict,
        hasUnitFix,
        hasRevised: hasRev,
        tags,
        hasSameDayBoardSwap: activeEvents.some((e) => e.parsedDate.iso && boardEventsByDate.has(e.parsedDate.iso) && boardEventsByDate.get(e.parsedDate.iso).joined.length > 0 && boardEventsByDate.get(e.parsedDate.iso).left.length > 0),
        boardSwaps: [...new Set(activeEvents.filter((e) => e.parsedDate.iso && boardEventsByDate.has(e.parsedDate.iso) && boardEventsByDate.get(e.parsedDate.iso).joined.length > 0 && boardEventsByDate.get(e.parsedDate.iso).left.length > 0).map((e) => ({ date: e.parsedDate.iso, ...boardEventsByDate.get(e.parsedDate.iso) })))],
      };
    });

    // Sort anomalies: High -> Medium -> Info
    anomalies.sort((a, b) => a.sortRank - b.sortRank);

    // Link anomalies back to records for quick lookup in ledger & timeline
    const recById = new Map();
    for (const r of normalizedAll) {
      const list = recById.get(r.id) || [];
      list.push(r);
      recById.set(r.id, list);
    }
    for (const a of anomalies) {
      for (const fid of a.filingIds) {
        const list = recById.get(fid);
        if (list) {
          for (const r of list) {
            if (!r.linkedAnomalyIds.includes(a.id)) r.linkedAnomalyIds.push(a.id);
          }
        }
      }
    }

    const severityCounts = {
      high: anomalies.filter((a) => a.severity === 'high').length,
      medium: anomalies.filter((a) => a.severity === 'medium').length,
      info: anomalies.filter((a) => a.severity === 'info').length,
      total: anomalies.length,
    };

    const ledgerRecords = [...normalizedAll].sort((a, b) => {
      if (a.sortTs !== b.sortTs) return b.sortTs - a.sortTs; // newest first in ledger
      return a.sourceIndex - b.sourceIndex;
    });

    const uniqueActiveCount = activePool.filter((r) => r.status !== 'superseded').length;
    const supersededCount = activePool.filter((r) => r.status === 'superseded').length;

    return {
      company: companyName,
      sourceNote,
      totalRawCount,
      uniqueRecordsCount: activePool.length,
      uniqueActiveCount,
      removedDuplicatesCount: removedDuplicates.length,
      supersededCount,
      skippedMalformedCount: skippedMalformed.length,
      incorporation: incorpRec ? {
        date: incorpRec.parsedDate.iso,
        displayDate: U.formatDisplayDate(incorpRec.parsedDate),
        founders: incorpRec.directors,
        capitalInr: incorpRec.capitalInr,
        id: incorpRec.id,
      } : null,
      fySpan: minAcctSY !== null && maxAcctSY !== null ? {
        first: sortedAcctFYs[0],
        last: sortedAcctFYs[sortedAcctFYs.length - 1],
        count: totalFYsInSpan,
        reportedCount: sortedAcctFYs.length,
      } : null,
      missingAccountFYs,
      missingAnnualReturnFYs,
      hasToggleableUnitFix: unitMismatchFindings.length > 0,
      unitMismatchCount: unitMismatchFindings.length,
      seriesAdjusted,
      seriesLiteral,
      metricsAdjusted,
      metricsLiteral,
      timelineYears,
      undatedEvents,
      anomalies,
      severityCounts,
      governance: {
        currentDirectors: [...activeDirectors.values()],
        formerDirectors,
        shareholderHistory,
        latestShareholders: shareholderHistory.length ? shareholderHistory[shareholderHistory.length - 1] : null,
        initialCapitalInr,
        allotmentsRaisedInr,
        allotmentsShares,
        totalEquityRaisedInr: initialCapitalInr + allotmentsRaisedInr,
        shareAllotments,
        loans: loanSummary,
      },
      ledgerRecords,
      formTypes: [...new Set(normalizedAll.map((r) => r.formInfo.label))].sort(),
      accountsNoFY,
    };
  }

  return {
    parseJsonInput,
    validateParsedShape,
    analyzeCompanyFilings,
    classifyForm,
  };
});
