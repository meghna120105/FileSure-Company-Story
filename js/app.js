/* ==========================================================================
   FileSure Company Story — Interactive UI Controller
   ========================================================================== */
(function () {
  'use strict';

  const U = window.FileSureUtils;
  const Engine = window.FileSureEngine;
  const Charts = window.FileSureCharts;
  const Samples = window.FileSureSamples;

  const MAX_FILE_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
  const WARN_FILE_BYTES = 10 * 1024 * 1024; // 10 MB gentle notice
  const INITIAL_TIMELINE_YEARS = 20;
  const EVENTS_PER_YEAR_COMPACT = 10;

  const state = {
    report: null,
    rawSourceLabel: 'Illustrative sample dataset',
    isSample: true,
    unitMode: 'auto', // 'auto' | 'lakhs' | 'crores' | 'rupees'
    applyUnitFix: true,
    timelineOrder: 'asc', // 'asc' | 'desc'
    timelineFilter: 'all',
    timelineVisibleYears: INITIAL_TIMELINE_YEARS,
    expandedTimelineYears: new Set(),
    anomalyFilter: 'all',
    expandedFinRows: new Set(),
    ledgerSearch: '',
    ledgerForm: 'all',
    ledgerStatus: 'all',
    ledgerPage: 1,
    ledgerPageSize: 25,
    expandedLedgerUids: new Set(),
    resizeTimer: null,
    toastTimer: null,
  };

  // DOM helper
  const $ = (id) => document.getElementById(id);

  function showToast(msg, ms = 3200) {
    const el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  function currentSeries() {
    if (!state.report) return [];
    return state.applyUnitFix ? state.report.seriesAdjusted : state.report.seriesLiteral;
  }

  function currentMetrics() {
    if (!state.report) return null;
    return state.applyUnitFix ? state.report.metricsAdjusted : state.report.metricsLiteral;
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slugifyCompany(name) {
    return (name || 'company').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'company';
  }

  /* ------------------------------------------------------------------------
     Load & Validate Data
     ------------------------------------------------------------------------ */
  function loadFromObject(obj, sourceLabel, isSample = false) {
    const validation = Engine.validateParsedShape(obj);
    if (!validation.ok) {
      renderErrorState(validation);
      return false;
    }
    const report = Engine.analyzeCompanyFilings(validation.data);
    applyNewReport(report, sourceLabel, isSample);
    return true;
  }

  function loadFromRawText(rawText, sourceLabel) {
    const validation = Engine.parseJsonInput(rawText);
    if (!validation.ok) {
      renderErrorState(validation);
      return false;
    }
    const t0 = performance.now();
    const report = Engine.analyzeCompanyFilings(validation.data);
    const elapsed = Math.round(performance.now() - t0);
    applyNewReport(report, sourceLabel, false);
    if (report.totalRawCount >= 250) {
      showToast(`Analyzed ${U.formatNumber(report.totalRawCount)} filings in ${elapsed} ms.`);
    }
    return true;
  }

  function applyNewReport(report, sourceLabel, isSample) {
    state.report = report;
    state.rawSourceLabel = sourceLabel;
    state.isSample = isSample;
    state.applyUnitFix = true;
    state.timelineFilter = 'all';
    state.timelineVisibleYears = INITIAL_TIMELINE_YEARS;
    state.expandedTimelineYears = new Set();
    state.anomalyFilter = 'all';
    state.expandedFinRows = new Set();
    state.ledgerSearch = '';
    state.ledgerForm = 'all';
    state.ledgerStatus = 'all';
    state.ledgerPage = 1;
    state.expandedLedgerUids = new Set();

    // Reset filter UI active pills
    document.querySelectorAll('[data-tfilter]').forEach((b) => b.classList.toggle('active', b.dataset.tfilter === 'all'));
    document.querySelectorAll('[data-afilter]').forEach((b) => b.classList.toggle('active', b.dataset.afilter === 'all'));
    if ($('ledgerSearch')) $('ledgerSearch').value = '';
    if ($('ledgerStatusFilter')) $('ledgerStatusFilter').value = 'all';

    // Populate form filter dropdown
    const formSelect = $('ledgerFormFilter');
    if (formSelect) {
      formSelect.innerHTML = `<option value="all">All forms (${U.formatNumber(report.totalRawCount)})</option>` +
        report.formTypes.map((f) => `<option value="${U.escapeHtml(f)}">${U.escapeHtml(f)}</option>`).join('');
    }

    $('statePanel').hidden = true;
    $('reportRoot').hidden = false;
    document.querySelectorAll('.nav-link[data-section], .mobile-pill[data-section]').forEach((a) => {
      a.classList.toggle('active', a.dataset.section === 'overview');
    });

    const banner = $('sourceBannerLabel');
    if (banner) {
      if (isSample) {
        banner.innerHTML = `Showing illustrative sample dataset · Drag &amp; drop or click <strong>Load JSON</strong> to analyze your own file.`;
      } else {
        banner.innerHTML = `Loaded <strong>${U.escapeHtml(U.truncate(sourceLabel, 60))}</strong> · ${U.formatNumber(report.totalRawCount)} raw filings processed locally.`;
      }
    }

    document.title = `${U.truncate(report.company, 46)} — FileSure Company Story`;
    renderAll();
  }

  /* ------------------------------------------------------------------------
     Graceful Empty & Error States
     ------------------------------------------------------------------------ */
  function renderErrorState(err) {
    state.report = null;
    $('reportRoot').hidden = true;
    $('statePanel').hidden = false;
    $('navIssueBadge').hidden = true;
    document.querySelectorAll('.nav-link[data-section], .mobile-pill[data-section]').forEach((a) => {
      a.classList.remove('active');
    });

    const isEmpty = err.errorType === 'empty';
    const isSyntax = err.errorType === 'syntax';
    const isShape = err.errorType === 'wrong_shape';

    const iconSvg = isEmpty
      ? `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`
      : `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;

    const detailHtml = (isSyntax || isShape)
      ? `<div class="state-detail-box">${U.escapeHtml(err.message)}</div>`
      : '';

    const hintHtml = err.hint
      ? `<p class="state-hint">${U.escapeHtml(err.hint)}</p>`
      : '';

    const schemaHtml = isShape || isEmpty
      ? `<pre class="state-schema-pre">{
  "company": "Example Packaging Private Limited",
  "filings": [
    {
      "id": "S1001",
      "form": "Incorporation",
      "filed": "2019-07-11",
      "financial_year": null,
      "directors": ["Asha Verma", "Kiran Rao"],
      "capital_inr": 100000
    },
    {
      "id": "S1014",
      "form": "Accounts",
      "filed": "2020-10-28",
      "financial_year": "2019-20",
      "unit": "lakhs",
      "revenue": 145.2,
      "profit": 12.8
    }
  ]
}</pre>`
      : '';

    $('stateCard').innerHTML = `
      <div class="state-icon ${isEmpty ? '' : 'error'}">${iconSvg}</div>
      <h1 class="state-title">${U.escapeHtml(err.title)}</h1>
      <p class="state-msg">${isEmpty ? U.escapeHtml(err.message) : 'We could not generate a company story from this input, and nothing crashed.'}</p>
      ${detailHtml}
      ${hintHtml}
      ${schemaHtml}
      <div class="state-actions">
        <button id="stateUploadBtn" type="button" class="btn btn-primary">Upload or Paste JSON</button>
        <button id="stateSampleBtn" type="button" class="btn btn-secondary">Load Sample Company</button>
      </div>
    `;

    $('stateUploadBtn').addEventListener('click', openModal);
    $('stateSampleBtn').addEventListener('click', () => loadFromObject(Samples.TARANGINI_SAMPLE, 'Tarangini Packaging (Sample)', true));
    $('sourceBannerLabel').innerHTML = `Waiting for a valid company filings JSON file.`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /* ------------------------------------------------------------------------
     Render Orchestrator
     ------------------------------------------------------------------------ */
  function renderAll() {
    if (!state.report) return;
    renderNavBadge();
    renderHero();
    renderAlertStrip();
    renderFinancialsSection();
    renderGovernanceStrip();
    renderTimeline();
    renderAnomalies();
    renderLedger();
  }

  function renderNavBadge() {
    const r = state.report;
    const badge = $('navIssueBadge');
    if (!badge) return;
    const highMed = r.severityCounts.high + r.severityCounts.medium;
    if (r.severityCounts.total === 0) {
      badge.hidden = true;
    } else {
      badge.hidden = false;
      badge.textContent = String(highMed > 0 ? highMed : r.severityCounts.total);
      badge.classList.toggle('high', r.severityCounts.high > 0);
    }
  }

  /* ------------------------------------------------------------------------
     1. Hero & Executive Narrative
     ------------------------------------------------------------------------ */
  function buildExecutiveSummary(r, metrics, series) {
    const sentences = [];
    if (r.incorporation) {
      const foundersText = r.incorporation.founders.length
        ? ` by ${formatList(r.incorporation.founders.slice(0, 3))}${r.incorporation.founders.length > 3 ? ` and ${r.incorporation.founders.length - 3} others` : ''}`
        : '';
      const capText = r.incorporation.capitalInr !== null
        ? ` with ${U.formatINRLong(r.incorporation.capitalInr, 'auto')} in initial capital`
        : '';
      sentences.push(`${U.truncate(r.company, 80)} was incorporated on ${r.incorporation.displayDate}${capText}${foundersText}.`);
    } else {
      sentences.push(`Filing summary for ${U.truncate(r.company, 80)} covering ${U.formatNumber(r.totalRawCount)} submitted records.`);
    }

    if (metrics && metrics.first && metrics.latest) {
      if (metrics.first.fy === metrics.latest.fy) {
        sentences.push(`In its single reported year (FY ${metrics.latest.fy}), it posted ${U.formatINRLong(metrics.latest.revenueInr, state.unitMode)} in revenue and ${U.formatINRLong(metrics.latest.profitInr, state.unitMode)} in net ${metrics.latest.profitInr < 0 ? 'loss' : 'profit'}.`);
      } else {
        const revGrowthWord = metrics.latest.revenueInr >= metrics.first.revenueInr ? 'grew' : 'moved';
        const marginText = metrics.latest.marginPct !== null
          ? ` with a ${metrics.latest.marginPct.toFixed(1)}% net margin`
          : '';
        sentences.push(`Reported revenue ${revGrowthWord} from ${U.formatINRLong(metrics.first.revenueInr, 'auto')} in FY ${metrics.first.fy} to ${U.formatINRLong(metrics.latest.revenueInr, 'auto')} in FY ${metrics.latest.fy}${marginText}.`);
      }

      const gapNote = r.missingAccountFYs.length > 0
        ? ` Accounts are missing for ${r.missingAccountFYs.length === 1 ? `FY ${r.missingAccountFYs[0]}` : `${r.missingAccountFYs.length} financial years`}.`
        : '';
      if (metrics.lossYears.length > 0 && metrics.latest.profitInr !== null && metrics.latest.profitInr >= 0) {
        const lastLossFY = metrics.lossYears[metrics.lossYears.length - 1];
        const lastLossIdx = series.findIndex((s) => s.fy === lastLossFY);
        const reboundRow = lastLossIdx >= 0
          ? series.slice(lastLossIdx + 1).find((s) => !s.isMissing && s.profitInr !== null && s.profitInr >= 0)
          : null;
        if (reboundRow && reboundRow.fy !== metrics.latest.fy) {
          sentences.push(`After posting a loss in ${formatList(metrics.lossYears.slice(0, 3).map((y) => `FY ${y}`))}, the company returned to profitability in FY ${reboundRow.fy} and stayed profitable through FY ${metrics.latest.fy}.${gapNote}`);
        } else {
          sentences.push(`After posting a loss in ${formatList(metrics.lossYears.slice(0, 3).map((y) => `FY ${y}`))}, the company turned profitable in FY ${metrics.latest.fy}.${gapNote}`);
        }
      } else if (gapNote) {
        sentences.push(gapNote.trim());
      }
    } else {
      sentences.push('No valid Accounts filings with known monetary units were found to compute revenue or profit trends.');
    }

    if (r.severityCounts.total > 0) {
      const hi = r.severityCounts.high;
      const fixNote = r.hasToggleableUnitFix && state.applyUnitFix
        ? ' (including a reversible adjustment for a suspected unit mismatch)'
        : '';
      sentences.push(`Our automated check flagged ${r.severityCounts.total} data-quality ${r.severityCounts.total === 1 ? 'item' : 'items'}${hi > 0 ? ` — ${hi} marked high priority to verify` : ''}${fixNote}.`);
    }

    void series;
    return sentences.join(' ');
  }

  function formatList(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    if (items.length === 2) return `${items[0]} and ${items[1]}`;
    return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
  }

  function renderHero() {
    const r = state.report;
    const metrics = currentMetrics();
    const series = currentSeries();

    $('companyName').textContent = r.company;
    $('heroSubtitle').textContent = r.fySpan
      ? `FY ${r.fySpan.first} to FY ${r.fySpan.last}`
      : `${U.formatNumber(r.uniqueActiveCount)} active filings`;

    const noteBadge = $('heroNoteBadge');
    if (r.sourceNote) {
      noteBadge.hidden = false;
      noteBadge.textContent = U.truncate(r.sourceNote, 110);
    } else {
      noteBadge.hidden = true;
    }

    $('executiveSummary').textContent = buildExecutiveSummary(r, metrics, series);

    // Status chips
    const chips = [];
    if (r.fySpan) {
      chips.push(`<span class="meta-chip">${r.fySpan.reportedCount} of ${r.fySpan.count} FY accounts present</span>`);
    }
    chips.push(`<span class="meta-chip">${U.formatNumber(r.uniqueActiveCount)} active · ${U.formatNumber(r.totalRawCount)} raw filings</span>`);
    if (r.removedDuplicatesCount > 0) {
      chips.push(`<span class="meta-chip ok">${r.removedDuplicatesCount} duplicate${r.removedDuplicatesCount > 1 ? 's' : ''} removed</span>`);
    }
    if (r.supersededCount > 0) {
      chips.push(`<span class="meta-chip">${r.supersededCount} revised/superseded</span>`);
    }
    if (r.severityCounts.high > 0) {
      chips.push(`<a href="#data-quality" class="meta-chip danger">${r.severityCounts.high} high-priority check${r.severityCounts.high > 1 ? 's' : ''}</a>`);
    } else if (r.severityCounts.total > 0) {
      chips.push(`<a href="#data-quality" class="meta-chip warn">${r.severityCounts.total} notes handled</a>`);
    } else {
      chips.push(`<span class="meta-chip ok">Clean filing dataset</span>`);
    }
    $('heroChips').innerHTML = chips.join('');

    // 4 KPI Cards
    const kpis = [];
    if (metrics && metrics.latest) {
      const l = metrics.latest;
      const yoyHtml = l.isConsecutiveYoY && l.yoyRevPct !== null
        ? `<span class="delta-pill ${l.yoyRevPct >= 0 ? 'pos' : 'neg'}">${U.formatPercent(l.yoyRevPct, 1, true)} YoY</span>`
        : '';
      kpis.push(`
        <div class="kpi-card">
          <div class="kpi-label">Latest Revenue (FY ${U.escapeHtml(l.fy)})</div>
          <div class="kpi-value">${U.escapeHtml(U.formatINR(l.revenueInr, state.unitMode))}</div>
          <div class="kpi-sub">${yoyHtml} ${l.isUnitAdjusted ? '<span class="delta-pill neutral">Adjusted</span>' : `<span>${U.escapeHtml(l.filingId)}</span>`}</div>
        </div>
      `);

      const isLoss = l.profitInr !== null && l.profitInr < 0;
      kpis.push(`
        <div class="kpi-card">
          <div class="kpi-label">Latest ${isLoss ? 'Net Loss' : 'Net Profit'} (FY ${U.escapeHtml(l.fy)})</div>
          <div class="kpi-value ${isLoss ? 'neg' : 'pos'}">${U.escapeHtml(U.formatINR(l.profitInr, state.unitMode))}</div>
          <div class="kpi-sub">${l.marginPct !== null ? `${l.marginPct.toFixed(1)}% net margin` : 'Margin unavailable'}</div>
        </div>
      `);

      kpis.push(`
        <div class="kpi-card">
          <div class="kpi-label">Revenue CAGR</div>
          <div class="kpi-value">${metrics.cagrPct !== null ? U.formatPercent(metrics.cagrPct, 1) : '—'}</div>
          <div class="kpi-sub">${metrics.spanYears > 0 && metrics.multiple !== null ? `${metrics.multiple.toFixed(1)}× over ${metrics.spanYears} yrs` : 'Need ≥2 FYs'}</div>
        </div>
      `);
    } else {
      kpis.push(`<div class="kpi-card"><div class="kpi-label">Latest Revenue</div><div class="kpi-value">—</div><div class="kpi-sub">No valid Accounts</div></div>`);
      kpis.push(`<div class="kpi-card"><div class="kpi-label">Latest Profit</div><div class="kpi-value">—</div><div class="kpi-sub">No valid Accounts</div></div>`);
      kpis.push(`<div class="kpi-card"><div class="kpi-label">Revenue CAGR</div><div class="kpi-value">—</div><div class="kpi-sub">Need ≥2 FYs</div></div>`);
    }

    const totalIssues = r.severityCounts.total;
    const issueColor = r.severityCounts.high > 0 ? 'warn' : (totalIssues > 0 ? '' : 'pos');
    kpis.push(`
      <a href="#data-quality" class="kpi-card">
        <div class="kpi-label">Data Quality Flags</div>
        <div class="kpi-value ${issueColor}">${totalIssues === 0 ? 'Clean' : `${totalIssues} found`}</div>
        <div class="kpi-sub">${r.severityCounts.high} high · ${r.severityCounts.medium} med · ${r.severityCounts.info} info</div>
      </a>
    `);

    $('kpiGrid').innerHTML = kpis.join('');
  }

  function renderAlertStrip() {
    const r = state.report;
    const strip = $('qualityAlertStrip');
    const highItems = r.anomalies.filter((a) => a.severity === 'high');
    if (highItems.length === 0) {
      strip.hidden = true;
      return;
    }
    strip.hidden = false;
    strip.className = 'alert-strip high';
    const topTitles = highItems.slice(0, 3).map((a) => a.title).join(' · ');
    const fixBtn = r.hasToggleableUnitFix
      ? `<button id="stripUnitFixBtn" type="button" class="btn btn-secondary btn-sm">${state.applyUnitFix ? 'View literal filed values' : 'Apply unit fix'}</button>`
      : '';
    strip.innerHTML = `
      <div class="alert-strip-left">
        <svg class="alert-strip-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path>
          <line x1="12" y1="9" x2="12" y2="13"></line>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
        <div>
          <div class="alert-strip-title">${highItems.length} high-priority item${highItems.length > 1 ? 's' : ''} detected before you rely on these numbers</div>
          <div class="alert-strip-body">${U.escapeHtml(topTitles)}${highItems.length > 3 ? ` (+${highItems.length - 3} more)` : ''}</div>
        </div>
      </div>
      <div class="alert-strip-actions">
        ${fixBtn}
        <a href="#data-quality" class="btn btn-primary btn-sm">Review handling</a>
      </div>
    `;

    const sBtn = $('stripUnitFixBtn');
    if (sBtn) {
      sBtn.addEventListener('click', toggleUnitFix);
    }
  }

  /* ------------------------------------------------------------------------
     2. Financials Section (Charts, Highlights & Table)
     ------------------------------------------------------------------------ */
  function toggleUnitFix() {
    state.applyUnitFix = !state.applyUnitFix;
    renderHero();
    renderAlertStrip();
    renderFinancialsSection();
    renderTimeline();
    showToast(state.applyUnitFix
      ? 'Applied reversible unit-mismatch fix for clearer trends.'
      : 'Showing literal numbers exactly as written in the JSON.');
  }

  function renderFinancialsSection() {
    const r = state.report;
    const series = currentSeries();
    const metrics = currentMetrics();

    // Unit toggle button active state
    document.querySelectorAll('.seg-btn[data-unit]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.unit === state.unitMode);
    });

    // Suspected unit fix chip
    const fixBtn = $('btnToggleUnitFix');
    if (r.hasToggleableUnitFix) {
      fixBtn.hidden = false;
      fixBtn.setAttribute('aria-pressed', state.applyUnitFix ? 'true' : 'false');
      $('unitFixLabel').textContent = state.applyUnitFix
        ? 'Unit fix: Applied (Adjusted)'
        : 'Unit fix: Off (Literal filed)';
    } else {
      fixBtn.hidden = true;
    }

    $('legendAdjusted').hidden = !r.hasToggleableUnitFix;
    $('legendRevised').hidden = r.supersededCount === 0;

    // Render SVG Charts
    Charts.renderRevenueProfitChart($('revProfitChart'), series, { unitMode: state.unitMode });
    Charts.renderMarginChart($('marginChart'), series);

    // Financial Highlights Strip
    const hl = $('financialHighlights');
    if (metrics && metrics.count > 0) {
      const boxes = [];
      if (metrics.bestYear) {
        boxes.push(`
          <div class="highlight-box">
            <div class="highlight-label">Peak Revenue Year</div>
            <div class="highlight-val">${U.escapeHtml(U.formatINR(metrics.bestYear.revenueInr, state.unitMode))}</div>
            <div class="highlight-sub">FY ${U.escapeHtml(metrics.bestYear.fy)}</div>
          </div>
        `);
      }
      if (metrics.cumulativeProfitInr !== null) {
        boxes.push(`
          <div class="highlight-box">
            <div class="highlight-label">Cumulative Net Profit</div>
            <div class="highlight-val ${metrics.cumulativeProfitInr >= 0 ? 'pos' : 'neg'}">${U.escapeHtml(U.formatINR(metrics.cumulativeProfitInr, state.unitMode))}</div>
            <div class="highlight-sub">Across ${metrics.count} reported FYs</div>
          </div>
        `);
      }
      boxes.push(`
        <div class="highlight-box">
          <div class="highlight-label">Loss-Making Years</div>
          <div class="highlight-val ${metrics.lossYears.length > 0 ? 'neg' : 'pos'}">${metrics.lossYears.length === 0 ? 'None' : metrics.lossYears.length}</div>
          <div class="highlight-sub">${metrics.lossYears.length ? metrics.lossYears.slice(0, 3).map((y) => `FY ${y}`).join(', ') + (metrics.lossYears.length > 3 ? '…' : '') : 'Profitable every reported year'}</div>
        </div>
      `);
      boxes.push(`
        <div class="highlight-box">
          <div class="highlight-label">Blended Net Margin</div>
          <div class="highlight-val">${metrics.avgMarginPct !== null ? U.formatPercent(metrics.avgMarginPct, 1) : '—'}</div>
          <div class="highlight-sub">Total profit ÷ total revenue</div>
        </div>
      `);
      hl.innerHTML = boxes.join('');
      hl.hidden = false;
    } else {
      hl.hidden = true;
    }

    // Financial Table
    const tbody = $('financialTableBody');
    if (!series.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#64748B;padding:24px;">No financial years with Accounts data to display.</td></tr>`;
      return;
    }

    const rowsHtml = [];
    for (const row of series) {
      if (row.isMissing) {
        rowsHtml.push(`
          <tr class="row-missing">
            <td class="sticky-col"><strong>FY ${U.escapeHtml(row.fy)}</strong></td>
            <td class="num">—</td>
            <td class="num">—</td>
            <td class="num">—</td>
            <td class="num">—</td>
            <td>—</td>
            <td>No Accounts filed</td>
            <td><span class="badge badge-warn">Missing FY</span></td>
          </tr>
        `);
        continue;
      }

      const isExp = state.expandedFinRows.has(row.fy);
      const statusBadges = [];
      if (row.isUnitAdjusted) statusBadges.push(`<span class="badge badge-warn">Unit Fixed</span>`);
      else if (row.hasUnitWarning) statusBadges.push(`<span class="badge badge-danger">Suspect Unit</span>`);
      if (row.isRevised) statusBadges.push(`<span class="badge badge-indigo">Revised</span>`);
      if (!statusBadges.length) statusBadges.push(`<span class="badge badge-ok">Filed</span>`);

      const yoyCell = row.isConsecutiveYoY && row.yoyRevPct !== null
        ? `<span class="${row.yoyRevPct >= 0 ? 'val-pos' : 'val-neg'}">${U.formatPercent(row.yoyRevPct, 1, true)}</span>`
        : `<span style="color:#94A3B8">—</span>`;

      const origText = `${U.formatRawAmount(row.originalRevenue, row.originalUnit)} / ${U.formatRawAmount(row.originalProfit, '')}`.replace(/ \/ $/, '');
      const profCls = row.profitInr !== null ? (row.profitInr < 0 ? 'val-neg' : 'val-pos') : '';

      rowsHtml.push(`
        <tr class="row-expandable" data-fin-fy="${U.escapeHtml(row.fy)}" title="Click for filing details">
          <td class="sticky-col"><strong>FY ${U.escapeHtml(row.fy)}</strong></td>
          <td class="num val-strong">${U.escapeHtml(U.formatINR(row.revenueInr, state.unitMode))}</td>
          <td class="num">${yoyCell}</td>
          <td class="num ${profCls}">${U.escapeHtml(U.formatINR(row.profitInr, state.unitMode))}</td>
          <td class="num">${U.escapeHtml(U.formatPercent(row.marginPct, 1))}</td>
          <td><span class="mono" style="font-size:12px;">${U.escapeHtml(row.filingId)}</span><div style="font-size:11px;color:#64748B;">${U.escapeHtml(row.filedDate || 'No date')}</div></td>
          <td style="font-size:12px;color:#475569;">${U.escapeHtml(origText)}</td>
          <td>${statusBadges.join(' ')}</td>
        </tr>
      `);

      if (isExp) {
        const details = [];
        details.push(`<strong>Filing ${U.escapeHtml(row.filingId)}</strong> filed on ${U.escapeHtml(U.formatDisplayDate(row.record.parsedDate))}. Original unit: <strong>${U.escapeHtml(row.originalUnit || '—')}</strong>.`);
        if (row.isRevised && row.supersedesIds.length) {
          const dRev = row.deltaRevenueInr !== null ? `${row.deltaRevenueInr >= 0 ? '+' : ''}${U.formatINR(row.deltaRevenueInr, state.unitMode)}` : '—';
          const dProf = row.deltaProfitInr !== null ? `${row.deltaProfitInr >= 0 ? '+' : ''}${U.formatINR(row.deltaProfitInr, state.unitMode)}` : '—';
          details.push(`Supersedes earlier filing <strong>${U.escapeHtml(row.supersedesIds.join(', '))}</strong> (revision delta: revenue ${dRev}, profit ${dProf}).`);
        }
        if (row.suspectedUnitFix) {
          const f = row.suspectedUnitFix;
          details.push(`Unit check: Stated as "${U.escapeHtml(f.fromUnit)}" (${U.escapeHtml(U.formatINR(f.literalRevenueInr, 'auto'))} rev), likely "${U.escapeHtml(f.toUnit)}" (${U.escapeHtml(U.formatINR(f.adjustedRevenueInr, 'auto'))} rev). Currently showing <strong>${row.isUnitAdjusted ? 'Adjusted' : 'Literal'}</strong> view.`);
        }
        if (row.note) details.push(`Filing note: "${U.escapeHtml(row.note)}".`);
        rowsHtml.push(`<tr class="fin-detail-row"><td colspan="8">${details.join(' &nbsp;·&nbsp; ')}</td></tr>`);
      }
    }

    tbody.innerHTML = rowsHtml.join('');
    tbody.querySelectorAll('tr.row-expandable').forEach((tr) => {
      tr.addEventListener('click', () => {
        const fy = tr.dataset.finFy;
        if (state.expandedFinRows.has(fy)) state.expandedFinRows.delete(fy);
        else state.expandedFinRows.add(fy);
        renderFinancialsSection();
      });
    });
  }

  /* ------------------------------------------------------------------------
     3. Governance Snapshot & Year-by-Year Story Timeline
     ------------------------------------------------------------------------ */
  function renderGovernanceStrip() {
    const g = state.report.governance;
    const strip = $('governanceStrip');

    // Current Board card
    const dirItems = g.currentDirectors.slice(0, 6).map((d) => `
      <li class="gov-item">
        <span class="gov-item-main">${U.escapeHtml(d.name)}</span>
        <span class="gov-item-meta">${d.isFounder ? 'Founder' : `Since ${d.joinedDate ? d.joinedDate.slice(0, 4) : '—'}`}</span>
      </li>
    `);
    const formerLine = g.formerDirectors.length
      ? `Former: ${g.formerDirectors.slice(0, 3).map((d) => `${d.name}${d.leftDate ? ` (left ${d.leftDate.slice(0, 4)})` : ''}`).join(', ')}${g.formerDirectors.length > 3 ? ` +${g.formerDirectors.length - 3}` : ''}`
      : 'No director exits recorded';

    // Ownership card
    const shLatest = g.latestShareholders;
    const shItems = g.shareholderHistory.slice(-4).reverse().map((s) => `
      <li class="gov-item">
        <span class="gov-item-main">FY ${U.escapeHtml(s.fy)}</span>
        <span class="gov-item-meta">${U.formatNumber(s.shareholders)} shareholders</span>
      </li>
    `);

    // Capital & Debt card
    const loanItems = g.loans.slice(0, 3).map((l) => {
      const badge = l.status === 'conflict'
        ? `<span class="badge badge-danger">Verify date</span>`
        : l.status === 'repaid'
          ? `<span class="badge badge-ok">Repaid</span>`
          : l.status === 'partial'
            ? `<span class="badge badge-warn">Mismatch</span>`
            : `<span class="badge badge-brand">Open</span>`;
      return `
        <li class="gov-item">
          <span class="gov-item-main">${U.escapeHtml(l.lender)} (${U.formatINR(l.amountInr, 'auto')})</span>
          <span class="gov-item-meta">${badge}</span>
        </li>
      `;
    });

    strip.innerHTML = `
      <div class="gov-card">
        <h3 class="gov-card-title">Board of Directors (${g.currentDirectors.length})</h3>
        ${dirItems.length ? `<ul class="gov-list">${dirItems.join('')}</ul>` : `<div style="font-size:13px;color:#64748B;">No director records in this file.</div>`}
        ${g.currentDirectors.length > 6 ? `<div class="gov-foot-note">+${g.currentDirectors.length - 6} more active directors</div>` : `<div class="gov-foot-note">${U.escapeHtml(formerLine)}</div>`}
      </div>

      <div class="gov-card">
        <h3 class="gov-card-title">Ownership &amp; Returns</h3>
        ${shItems.length ? `<ul class="gov-list">${shItems.join('')}</ul>` : `<div style="font-size:13px;color:#64748B;">No Annual Return filings found.</div>`}
        <div class="gov-foot-note">${shLatest ? `Latest return: FY ${U.escapeHtml(shLatest.fy)}` : 'Annual returns missing'}${state.report.missingAnnualReturnFYs.length ? ` · ${state.report.missingAnnualReturnFYs.length} FYs without return` : ''}</div>
      </div>

      <div class="gov-card">
        <h3 class="gov-card-title">Capital &amp; Loans</h3>
        <ul class="gov-list">
          <li class="gov-item">
            <span class="gov-item-main">Equity capital recorded</span>
            <span class="gov-item-meta"><strong>${U.escapeHtml(U.formatINR(g.totalEquityRaisedInr, 'auto'))}</strong></span>
          </li>
          ${g.allotmentsRaisedInr > 0 ? `
          <li class="gov-item">
            <span class="gov-item-main">Allotments (${U.formatNumber(g.allotmentsShares)} shares)</span>
            <span class="gov-item-meta">${U.escapeHtml(U.formatINR(g.allotmentsRaisedInr, 'auto'))}</span>
          </li>` : ''}
          ${loanItems.join('')}
        </ul>
        <div class="gov-foot-note">${g.loans.length === 0 ? 'No loans / charges filed' : `${g.loans.length} loan record${g.loans.length > 1 ? 's' : ''} tracked`}</div>
      </div>
    `;
  }

  function eventMatchesFilter(ev, filter) {
    if (filter === 'all') return true;
    if (filter === 'accounts') return ev.formInfo.key === 'accounts';
    if (filter === 'capital') return ev.formInfo.group === 'capital';
    if (filter === 'governance') return ev.formInfo.group === 'governance';
    if (filter === 'alerts') {
      return ev.flags.includes('date_conflict')
        || ev.flags.includes('unit_mismatch')
        || ev.flags.includes('revised')
        || ev.flags.includes('id_conflict')
        || ev.flags.includes('unmatched_loan')
        || !ev.parsedDate.valid;
    }
    return true;
  }

  function renderEventDescription(ev) {
    const k = ev.formInfo.key;
    const raw = ev.raw;
    const callouts = [];
    const sideBadges = [];

    if (ev.fyInferred) sideBadges.push(`<span class="badge badge-muted">FY inferred</span>`);
    if (ev.parsedDate.nonIso && ev.parsedDate.valid) sideBadges.push(`<span class="badge badge-muted">Date normalized</span>`);
    if (ev.flags.includes('deduplicated')) sideBadges.push(`<span class="badge badge-ok">1 dup removed</span>`);

    let desc = '';
    if (k === 'incorporation') {
      const founders = ev.directors.length ? ` Founding directors: ${ev.directors.join(', ')}.` : '';
      const cap = ev.capitalInr !== null ? ` Initial capital: ${U.formatINRLong(ev.capitalInr, 'auto')}.` : '';
      desc = `Company legally incorporated.${cap}${founders}`;
    } else if (k === 'accounts') {
      if (ev.hasAccountValues) {
        const useFix = Boolean(state.applyUnitFix && ev.suspectedUnitFix);
        const rev = useFix ? ev.suspectedUnitFix.adjustedRevenueInr : ev.revenueInr;
        const prof = useFix ? ev.suspectedUnitFix.adjustedProfitInr : ev.profitInr;
        const margin = rev !== null && rev !== 0 && prof !== null ? (prof / rev) * 100 : null;
        desc = `Revenue <strong>${U.escapeHtml(U.formatINR(rev, state.unitMode))}</strong> · ${prof < 0 ? 'Net loss' : 'Net profit'} <strong class="${prof < 0 ? 'val-neg' : 'val-pos'}">${U.escapeHtml(U.formatINR(prof, state.unitMode))}</strong>${margin !== null ? ` (${margin.toFixed(1)}% margin)` : ''}.`;
        desc += ` <span style="color:#64748B;font-size:12px;">Filed as ${U.escapeHtml(U.formatRawAmount(ev.rawRevenue, ev.unitInfo.label))}.</span>`;

        if (ev.suspectedUnitFix) {
          const f = ev.suspectedUnitFix;
          if (state.applyUnitFix) {
            sideBadges.push(`<span class="badge badge-warn">Unit adjusted</span>`);
            callouts.push(`<div class="event-callout warn">Suspected ${f.factor}× unit mismatch: filed as <strong>"${U.escapeHtml(f.fromUnit)}"</strong> (${U.escapeHtml(U.formatINR(f.literalRevenueInr, 'auto'))}), likely <strong>"${U.escapeHtml(f.toUnit)}"</strong> (${U.escapeHtml(U.formatINR(f.adjustedRevenueInr, 'auto'))}). Verify AOC-4 PDF.</div>`);
          } else {
            sideBadges.push(`<span class="badge badge-danger">Unit warning</span>`);
            callouts.push(`<div class="event-callout danger">Showing literal filed value (${U.escapeHtml(U.formatINR(f.literalRevenueInr, 'auto'))}). Likely mislabeled as "${U.escapeHtml(f.fromUnit)}" instead of "${U.escapeHtml(f.toUnit)}".</div>`);
          }
        }
        if (ev.flags.includes('revised')) {
          sideBadges.push(`<span class="badge badge-indigo">Revised</span>`);
          const revD = ev.deltaRevenueInr !== null ? `${ev.deltaRevenueInr >= 0 ? '+' : ''}${U.formatINR(ev.deltaRevenueInr, state.unitMode)}` : '';
          const profD = ev.deltaProfitInr !== null ? `${ev.deltaProfitInr >= 0 ? '+' : ''}${U.formatINR(ev.deltaProfitInr, state.unitMode)}` : '';
          callouts.push(`<div class="event-callout indigo">Supersedes earlier filing <strong>${U.escapeHtml(ev.supersedesIds.join(', '))}</strong>${revD ? ` (rev ${revD}, profit ${profD})` : ''}. Original filing is preserved in the ledger.</div>`);
        }
        if (ev.status === 'superseded') {
          sideBadges.push(`<span class="badge badge-muted">Superseded by ${U.escapeHtml(ev.supersededById)}</span>`);
        }
      } else {
        desc = 'Accounts filing submitted (monetary amounts or unit could not be converted).';
        sideBadges.push(`<span class="badge badge-danger">Incomplete data</span>`);
      }
    } else if (k === 'annual_return') {
      desc = ev.shareholders !== null
        ? `Annual return filed reporting <strong>${U.formatNumber(ev.shareholders)} shareholders</strong>.`
        : 'Annual return filed.';
    } else if (k === 'share_allotment') {
      const pps = ev.shares && ev.raisedInr ? ` (₹${(ev.raisedInr / ev.shares).toLocaleString('en-IN', { maximumFractionDigits: 2 })}/share)` : '';
      desc = `Allotted <strong>${ev.shares !== null ? U.formatNumber(ev.shares) : '—'} shares</strong>, raising <strong>${ev.raisedInr !== null ? U.formatINR(ev.raisedInr, state.unitMode) : '—'}</strong>${pps}.`;
    } else if (k === 'loan_registered') {
      desc = `Registered loan/charge of <strong>${U.escapeHtml(U.formatINR(ev.amountInr, state.unitMode))}</strong> from <strong>${U.escapeHtml(ev.lender || 'unspecified lender')}</strong>.`;
      if (ev.flags.includes('date_conflict')) {
        sideBadges.push(`<span class="badge badge-danger">Date conflict</span>`);
        callouts.push(`<div class="event-callout danger">A matching repayment filing is dated <em>before</em> this loan was registered. Verify actual registration and satisfaction dates on MCA.</div>`);
      }
    } else if (k === 'loan_repaid') {
      desc = `Reported repayment of <strong>${U.escapeHtml(U.formatINR(ev.amountInr, state.unitMode))}</strong> to <strong>${U.escapeHtml(ev.lender || 'unspecified lender')}</strong>.`;
      if (ev.flags.includes('date_conflict')) {
        sideBadges.push(`<span class="badge badge-danger">Date conflict</span>`);
        callouts.push(`<div class="event-callout danger">Impossible chronology: this repayment is dated <em>earlier</em> than the matching loan registration. Likely a mistyped/backdated filing date.</div>`);
      } else if (ev.flags.includes('unmatched_loan')) {
        sideBadges.push(`<span class="badge badge-warn">Unmatched</span>`);
      }
    } else if (k === 'director_joined') {
      desc = `<strong>${U.escapeHtml(ev.name || 'Director')}</strong> joined the board.`;
    } else if (k === 'director_left') {
      desc = `<strong>${U.escapeHtml(ev.name || 'Director')}</strong> resigned / left the board.`;
    } else {
      desc = ev.note ? U.escapeHtml(U.truncate(ev.note, 220)) : `Corporate filing recorded (${U.escapeHtml(Object.keys(raw).slice(0, 4).join(', '))}).`;
    }

    if (ev.note && k !== 'other' && k !== 'accounts') {
      desc += ` <span style="color:#64748B;font-size:12px;">Note: ${U.escapeHtml(U.truncate(ev.note, 140))}</span>`;
    }

    return { desc, callouts, sideBadges };
  }

  function renderTimeline() {
    const r = state.report;
    const container = $('timelineContainer');
    const order = state.timelineOrder;
    const filter = state.timelineFilter;
    const seriesMap = new Map(currentSeries().map((s) => [s.fy, s]));

    $('timelineOrderLabel').textContent = order === 'asc' ? 'Oldest first' : 'Newest first';

    let years = [...r.timelineYears];
    if (order === 'desc') years.reverse();

    // Filter years that have matching events (or missing FY for all/alerts)
    const filteredYears = years.map((yr) => {
      const showMissing = yr.isMissingAccounts && (filter === 'all' || filter === 'accounts' || filter === 'alerts');
      const matchingEvents = yr.events.filter((ev) => eventMatchesFilter(ev, filter));
      if (!showMissing && matchingEvents.length === 0) return null;
      return { ...yr, matchingEvents, showMissing };
    }).filter(Boolean);

    if (filteredYears.length === 0) {
      container.innerHTML = `<div class="chart-empty">No events match the selected timeline filter.</div>`;
      $('timelineMoreWrap').hidden = true;
      return;
    }

    const visibleYears = filteredYears.slice(0, state.timelineVisibleYears);
    const htmlParts = [];

    for (const yr of visibleYears) {
      const sRow = seriesMap.get(yr.fy);
      const metricsPills = [];
      if (yr.isMissingAccounts) {
        metricsPills.push(`<span class="badge badge-warn">Accounts missing</span>`);
      } else if (sRow && !sRow.isMissing) {
        metricsPills.push(`<span class="badge badge-brand">Rev ${U.escapeHtml(U.formatINR(sRow.revenueInr, state.unitMode))}</span>`);
        if (sRow.profitInr !== null) {
          metricsPills.push(`<span class="badge ${sRow.profitInr < 0 ? 'badge-danger' : 'badge-ok'}">${sRow.profitInr < 0 ? 'Loss' : 'Profit'} ${U.escapeHtml(U.formatINR(sRow.profitInr, state.unitMode))}</span>`);
        }
      }

      const isExpanded = state.expandedTimelineYears.has(yr.fy);
      const shouldCompact = yr.matchingEvents.length > EVENTS_PER_YEAR_COMPACT && !isExpanded;
      const shownEvents = shouldCompact ? yr.matchingEvents.slice(0, 5) : yr.matchingEvents;

      const evRows = [];
      if (yr.showMissing) {
        evRows.push(`
          <div class="missing-fy-banner">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0;margin-top:2px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <div><strong>No Accounts filing found for FY ${U.escapeHtml(yr.fy)}.</strong> This year appears as a gap in the financial chart so FY ${U.escapeHtml(yr.fy)} is never silently skipped.</div>
          </div>
        `);
      }

      for (const ev of shownEvents) {
        const rendered = renderEventDescription(ev);
        const dateLabel = ev.parsedDate.valid ? U.formatDisplayDate(ev.parsedDate) : 'Invalid date';
        evRows.push(`
          <div class="event-row">
            <div class="event-date-col">
              <span>${U.escapeHtml(dateLabel)}</span>
              <span class="ev-id">${U.escapeHtml(ev.id)}</span>
            </div>
            <div class="event-body">
              <div class="event-title-line">
                <span class="event-kind">${U.escapeHtml(ev.formInfo.label)}</span>
              </div>
              <div class="event-desc">${rendered.desc}</div>
              ${rendered.callouts.join('')}
            </div>
            <div class="event-side">${rendered.sideBadges.join('')}</div>
          </div>
        `);
      }

      if (shouldCompact) {
        evRows.push(`
          <button type="button" class="btn btn-secondary btn-sm compact-more-btn" data-expand-fy="${U.escapeHtml(yr.fy)}">
            Show all ${U.formatNumber(yr.matchingEvents.length)} filings in FY ${U.escapeHtml(yr.fy)}
          </button>
        `);
      } else if (isExpanded && yr.matchingEvents.length > EVENTS_PER_YEAR_COMPACT) {
        evRows.push(`
          <button type="button" class="btn btn-ghost btn-sm compact-more-btn" data-collapse-fy="${U.escapeHtml(yr.fy)}">
            Show fewer filings
          </button>
        `);
      }

      htmlParts.push(`
        <article class="fy-group ${yr.isMissingAccounts ? 'is-missing' : ''}">
          <div class="fy-head">
            <div class="fy-head-left">
              <span class="fy-tag">FY ${U.escapeHtml(yr.fy)}</span>
              <span class="fy-headline">${U.escapeHtml(yr.headline)}</span>
            </div>
            <div class="fy-head-metrics">${metricsPills.join('')}</div>
          </div>
          <div class="fy-events">${evRows.join('')}</div>
        </article>
      `);
    }

    container.innerHTML = htmlParts.join('');

    container.querySelectorAll('[data-expand-fy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.expandedTimelineYears.add(btn.dataset.expandFy);
        renderTimeline();
      });
    });
    container.querySelectorAll('[data-collapse-fy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.expandedTimelineYears.delete(btn.dataset.collapseFy);
        renderTimeline();
      });
    });

    const moreWrap = $('timelineMoreWrap');
    if (filteredYears.length > state.timelineVisibleYears) {
      moreWrap.hidden = false;
      $('btnTimelineMore').textContent = `Show more years (${filteredYears.length - state.timelineVisibleYears} remaining)`;
    } else {
      moreWrap.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     4. Anomalies Audit Section
     ------------------------------------------------------------------------ */
  function renderAnomalies() {
    const r = state.report;
    const c = r.severityCounts;
    $('severitySummaryChips').innerHTML = `
      <span class="badge badge-danger">${c.high} High</span>
      <span class="badge badge-warn">${c.medium} Medium</span>
      <span class="badge badge-brand">${c.info} Info</span>
    `;

    const filtered = state.anomalyFilter === 'all'
      ? r.anomalies
      : r.anomalies.filter((a) => a.severity === state.anomalyFilter);

    const container = $('anomaliesContainer');
    if (r.anomalies.length === 0) {
      container.innerHTML = `<div class="clean-state">No anomalies, duplicates, unit switches, or missing financial years were detected in this dataset.</div>`;
      return;
    }
    if (filtered.length === 0) {
      container.innerHTML = `<div class="chart-empty">No ${U.escapeHtml(state.anomalyFilter)} severity findings in this dataset.</div>`;
      return;
    }

    container.innerHTML = filtered.map((a) => {
      const sevLabel = a.severity === 'high' ? 'High · Verify' : (a.severity === 'medium' ? 'Medium · Adjusted' : 'Info · Normalized');
      const sevBadge = a.severity === 'high' ? 'badge-danger' : (a.severity === 'medium' ? 'badge-warn' : 'badge-brand');
      const fidsHtml = a.filingIds.length
        ? `<div class="anomaly-fids"><span>Filings:</span>${a.filingIds.map((fid) => `<button type="button" class="fid-chip" data-jump-fid="${U.escapeHtml(fid)}" title="Search this filing in the ledger">${U.escapeHtml(fid)}</button>`).join('')}</div>`
        : '';
      const toggleBtn = a.toggleableUnitFix
        ? `<button type="button" class="btn btn-secondary btn-sm" data-toggle-unit-fix="1">${state.applyUnitFix ? 'Show literal value' : 'Apply unit fix'}</button>`
        : '';
      return `
        <article class="anomaly-card sev-${U.escapeHtml(a.severity)}">
          <div class="anomaly-head">
            <div class="anomaly-title-wrap">
              <span class="badge ${sevBadge}">${sevLabel}</span>
              <h3 class="anomaly-title">${U.escapeHtml(a.title)}</h3>
            </div>
            ${toggleBtn}
          </div>
          <div class="anomaly-grid">
            <div>
              <div class="anomaly-col-label">What we detected</div>
              <p class="anomaly-col-text">${U.escapeHtml(a.detected)}</p>
            </div>
            <div>
              <div class="anomaly-col-label">How we handled it</div>
              <p class="anomaly-col-text">${U.escapeHtml(a.handled)}</p>
            </div>
          </div>
          ${(a.recommendation || fidsHtml) ? `
          <div class="anomaly-foot">
            <div>${a.recommendation ? `<strong>Suggested check:</strong> ${U.escapeHtml(a.recommendation)}` : ''}</div>
            ${fidsHtml}
          </div>` : ''}
        </article>
      `;
    }).join('');

    container.querySelectorAll('[data-jump-fid]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fid = btn.dataset.jumpFid;
        state.ledgerSearch = fid;
        state.ledgerForm = 'all';
        state.ledgerStatus = 'all';
        state.ledgerPage = 1;
        $('ledgerSearch').value = fid;
        $('ledgerFormFilter').value = 'all';
        $('ledgerStatusFilter').value = 'all';
        renderLedger();
        $('ledger').scrollIntoView({ behavior: 'smooth', block: 'start' });
        showToast(`Filtered ledger to filing ${fid}`);
      });
    });

    container.querySelectorAll('[data-toggle-unit-fix]').forEach((btn) => {
      btn.addEventListener('click', toggleUnitFix);
    });
  }

  /* ------------------------------------------------------------------------
     5. Searchable & Paginated Filings Ledger
     ------------------------------------------------------------------------ */
  function getFilteredLedgerRecords() {
    const r = state.report;
    if (!r) return [];
    const q = state.ledgerSearch.trim().toLowerCase();
    const formF = state.ledgerForm;
    const statusF = state.ledgerStatus;

    return r.ledgerRecords.filter((rec) => {
      if (formF !== 'all' && rec.formInfo.label !== formF) return false;
      if (statusF === 'active' && rec.status !== 'active') return false;
      if (statusF === 'superseded' && rec.status !== 'superseded') return false;
      if (statusF === 'duplicate_removed' && rec.status !== 'duplicate_removed') return false;
      if (statusF === 'flagged' && rec.flags.length === 0 && rec.linkedAnomalyIds.length === 0) return false;

      if (q) {
        const haystack = [
          rec.id,
          rec.formInfo.label,
          rec.effectiveFY || '',
          rec.parsedDate.iso || '',
          String(rec.raw.filed || ''),
          rec.name || '',
          rec.lender || '',
          rec.note || '',
          rec.directors.join(' '),
        ].join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function briefLedgerSummary(rec) {
    const k = rec.formInfo.key;
    if (k === 'accounts') {
      if (!rec.hasAccountValues) return 'Missing unit or amount';
      return `Rev ${U.formatRawAmount(rec.rawRevenue, rec.unitInfo.label)} · Profit ${U.formatRawAmount(rec.rawProfit, rec.unitInfo.label)}`;
    }
    if (k === 'incorporation') {
      return `Capital ${U.formatINR(rec.capitalInr, 'auto')}${rec.directors.length ? ` · ${rec.directors.join(', ')}` : ''}`;
    }
    if (k === 'annual_return') {
      return rec.shareholders !== null ? `${U.formatNumber(rec.shareholders)} shareholders` : 'Annual return';
    }
    if (k === 'share_allotment') {
      return `${rec.shares !== null ? U.formatNumber(rec.shares) : '—'} shares · ${U.formatINR(rec.raisedInr, 'auto')}`;
    }
    if (k === 'loan_registered' || k === 'loan_repaid') {
      return `${rec.lender || 'Lender'} · ${U.formatINR(rec.amountInr, 'auto')}`;
    }
    if (k === 'director_joined' || k === 'director_left') {
      return rec.name || 'Director change';
    }
    return rec.note ? U.truncate(rec.note, 80) : 'Corporate record';
  }

  function renderLedger() {
    const r = state.report;
    const filtered = getFilteredLedgerRecords();
    const total = filtered.length;
    const pageSize = state.ledgerPageSize;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    if (state.ledgerPage > totalPages) state.ledgerPage = totalPages;
    const startIdx = (state.ledgerPage - 1) * pageSize;
    const pageItems = filtered.slice(startIdx, startIdx + pageSize);

    $('ledgerDesc').textContent = `Showing ${U.formatNumber(r.totalRawCount)} total submitted records (click any row to inspect raw JSON).`;

    const tbody = $('ledgerTableBody');
    if (pageItems.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748B;padding:24px;">No filings match your search or filters.</td></tr>`;
    } else {
      const rows = [];
      for (const rec of pageItems) {
        const rowClass = rec.status === 'duplicate_removed' ? 'row-dup' : (rec.status === 'superseded' ? 'row-superseded' : '');
        const statusBadges = [];
        if (rec.status === 'duplicate_removed') statusBadges.push(`<span class="badge badge-muted">Duplicate removed</span>`);
        else if (rec.status === 'superseded') statusBadges.push(`<span class="badge badge-indigo">Superseded</span>`);
        else if (rec.flags.includes('date_conflict') || rec.flags.includes('id_conflict')) statusBadges.push(`<span class="badge badge-danger">Verify date</span>`);
        else if (rec.flags.includes('unit_mismatch')) statusBadges.push(`<span class="badge badge-warn">Unit mismatch</span>`);
        else if (rec.flags.includes('revised')) statusBadges.push(`<span class="badge badge-indigo">Active (Revised)</span>`);
        else statusBadges.push(`<span class="badge badge-ok">Active</span>`);

        rows.push(`
          <tr class="${rowClass}" data-uid="${U.escapeHtml(rec.uid)}">
            <td><span class="mono" style="font-weight:600;color:#0F3D56;">${U.escapeHtml(rec.id)}</span></td>
            <td><strong>${U.escapeHtml(rec.formInfo.label)}</strong></td>
            <td style="white-space:nowrap;">${U.escapeHtml(rec.parsedDate.valid ? rec.parsedDate.iso : String(rec.raw.filed || '—'))}${rec.parsedDate.nonIso && rec.parsedDate.valid ? ` <span class="badge badge-muted" title="Original: ${U.escapeHtml(rec.parsedDate.raw)}">norm</span>` : ''}</td>
            <td style="white-space:nowrap;">${rec.effectiveFY ? `FY ${U.escapeHtml(rec.effectiveFY)}` : '—'}${rec.fyInferred ? ' <span style="font-size:10.5px;color:#94A3B8;">*</span>' : ''}</td>
            <td style="font-size:12.5px;max-width:340px;overflow-wrap:anywhere;">${U.escapeHtml(briefLedgerSummary(rec))}</td>
            <td>${statusBadges.join(' ')}</td>
          </tr>
        `);

        if (state.expandedLedgerUids.has(rec.uid)) {
          const pretty = JSON.stringify(rec.raw, null, 2);
          rows.push(`
            <tr class="fin-detail-row">
              <td colspan="6">
                <div style="margin-bottom:6px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                  <span><strong>Raw JSON entry</strong>${rec.fyInferred ? ' · *FY inferred from Indian April–March calendar' : ''}</span>
                  ${rec.linkedAnomalyIds.length ? `<span>Linked audit items: <strong>${U.escapeHtml(rec.linkedAnomalyIds.join(', '))}</strong></span>` : ''}
                </div>
                <pre class="ledger-raw-pre">${U.escapeHtml(pretty)}</pre>
              </td>
            </tr>
          `);
        }
      }
      tbody.innerHTML = rows.join('');

      tbody.querySelectorAll('tr[data-uid]').forEach((tr) => {
        tr.addEventListener('click', () => {
          const uid = tr.dataset.uid;
          if (state.expandedLedgerUids.has(uid)) state.expandedLedgerUids.delete(uid);
          else state.expandedLedgerUids.add(uid);
          renderLedger();
        });
      });
    }

    $('ledgerCountText').textContent = total === 0
      ? '0 filings'
      : `Showing ${U.formatNumber(startIdx + 1)}–${U.formatNumber(Math.min(startIdx + pageSize, total))} of ${U.formatNumber(total)} filings`;
    $('pagerInfo').textContent = `Page ${state.ledgerPage} of ${totalPages}`;
    $('btnPrevPage').disabled = state.ledgerPage <= 1;
    $('btnNextPage').disabled = state.ledgerPage >= totalPages;
  }

  /* ------------------------------------------------------------------------
     Exports (CSV & Cleaned Report JSON)
     ------------------------------------------------------------------------ */
  function exportFinancialCsv() {
    const r = state.report;
    if (!r) return;
    const series = currentSeries();
    const header = ['Financial Year', 'Status', 'Filing ID', 'Filed Date', 'Revenue (INR)', 'Profit (INR)', 'Net Margin (%)', 'Original Unit', 'Original Revenue', 'Original Profit', 'Unit Adjusted'];
    const lines = [header.map(U.csvCell).join(',')];
    for (const row of series) {
      lines.push([
        `FY ${row.fy}`,
        row.isMissing ? 'Missing' : (row.isRevised ? 'Revised' : (row.isUnitAdjusted ? 'Adjusted' : 'Filed')),
        row.filingId || '',
        row.filedDate || '',
        row.revenueInr !== null ? Math.round(row.revenueInr) : '',
        row.profitInr !== null ? Math.round(row.profitInr) : '',
        row.marginPct !== null ? row.marginPct.toFixed(2) : '',
        row.originalUnit || '',
        row.originalRevenue !== null ? row.originalRevenue : '',
        row.originalProfit !== null ? row.originalProfit : '',
        row.isUnitAdjusted ? 'Yes' : 'No',
      ].map(U.csvCell).join(','));
    }
    downloadFile(`${slugifyCompany(r.company)}-financials.csv`, lines.join('\r\n'), 'text/csv;charset=utf-8');
    showToast('Exported financial summary CSV.');
  }

  function exportCleanedJson() {
    const r = state.report;
    if (!r) return;
    const payload = {
      company: r.company,
      generated_by: 'FileSure Company Story (filesure.in)',
      generated_at: new Date().toISOString(),
      view_mode: state.applyUnitFix ? 'adjusted_unit_fix_applied' : 'literal_as_filed',
      counts: {
        raw: r.totalRawCount,
        unique_active: r.uniqueActiveCount,
        duplicates_removed: r.removedDuplicatesCount,
        superseded: r.supersededCount,
        anomalies: r.severityCounts,
      },
      financials: currentSeries().map((row) => ({
        financial_year: row.fy,
        missing: row.isMissing,
        filing_id: row.filingId,
        filed_date: row.filedDate,
        revenue_inr: row.revenueInr,
        profit_inr: row.profitInr,
        net_margin_pct: row.marginPct !== null ? Number(row.marginPct.toFixed(2)) : null,
        original_unit: row.originalUnit,
        original_revenue: row.originalRevenue,
        original_profit: row.originalProfit,
        is_revised: row.isRevised,
        is_unit_adjusted: row.isUnitAdjusted,
      })),
      anomalies: r.anomalies.map((a) => ({
        id: a.id,
        severity: a.severity,
        title: a.title,
        detected: a.detected,
        handled: a.handled,
        recommendation: a.recommendation,
        filing_ids: a.filingIds,
      })),
    };
    downloadFile(`${slugifyCompany(r.company)}-cleaned-report.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
    showToast('Exported cleaned report JSON.');
  }

  /* ------------------------------------------------------------------------
     Modal & File Handling
     ------------------------------------------------------------------------ */
  function openModal() {
    $('loaderModal').hidden = false;
    $('modalInlineError').hidden = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('jsonPasteArea').focus(), 40);
  }

  function closeModal() {
    $('loaderModal').hidden = true;
    document.body.style.overflow = '';
  }

  function handleFileObject(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      const msg = `This file is ${(file.size / 1048576).toFixed(1)} MB, which exceeds the 50 MB browser limit.`;
      $('modalInlineError').textContent = msg;
      $('modalInlineError').hidden = false;
      openModal();
      return;
    }
    const lower = (file.name || '').toLowerCase();
    const looksWrongExt = lower && !lower.endsWith('.json') && !lower.endsWith('.txt') && file.type && !file.type.includes('json') && !file.type.includes('text');
    if (looksWrongExt) {
      renderErrorState({
        errorType: 'wrong_shape',
        title: 'Unsupported file type',
        message: `"${file.name}" doesn’t look like a JSON file (${file.type}).`,
        hint: 'Please upload a .json filings file.',
      });
      closeModal();
      return;
    }
    if (file.size > WARN_FILE_BYTES) {
      showToast('Large file detected — parsing locally, please wait a moment…', 4000);
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      loadFromRawText(text, file.name);
      closeModal();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    reader.onerror = () => {
      renderErrorState({
        errorType: 'invalid_input',
        title: 'Could not read file',
        message: `Browser failed to read "${file.name}". Try pasting the JSON text instead.`,
      });
      closeModal();
    };
    reader.readAsText(file);
  }

  /* ------------------------------------------------------------------------
     Active Section Scroll Spy
     ------------------------------------------------------------------------ */
  function setupScrollSpy() {
    const sections = ['overview', 'financials', 'timeline', 'data-quality', 'ledger']
      .map((id) => $(id))
      .filter(Boolean);
    const navLinks = document.querySelectorAll('.nav-link[data-section], .mobile-pill[data-section]');

    const onScroll = () => {
      const scrollY = window.scrollY + 130;
      let current = 'overview';
      for (const sec of sections) {
        if (sec.offsetTop <= scrollY) current = sec.id;
      }
      navLinks.forEach((a) => {
        a.classList.toggle('active', a.dataset.section === current);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  function init() {
    // Header & Footer buttons
    $('btnOpenLoader').addEventListener('click', openModal);
    $('footerOpenLoader').addEventListener('click', openModal);
    $('btnPrint').addEventListener('click', () => window.print());
    $('btnCloseModal').addEventListener('click', closeModal);
    $('btnCancelModal').addEventListener('click', closeModal);
    $('loaderModal').addEventListener('click', (e) => {
      if (e.target === $('loaderModal')) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !$('loaderModal').hidden) closeModal();
    });

    $('footerLoadSample').addEventListener('click', () => {
      loadFromObject(Samples.TARANGINI_SAMPLE, 'Tarangini Packaging (Sample)', true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Loaded Tarangini Packaging sample dataset.');
    });

    $('footerStressTest').addEventListener('click', () => {
      const big = Samples.generateStressTestData(2500);
      loadFromObject(big, 'Vistara Stress Test (2,500 filings)', false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Loaded 2,500-filing stress test across 25 years.');
    });

    // Unit selector buttons
    document.querySelectorAll('.seg-btn[data-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.unitMode = btn.dataset.unit;
        renderHero();
        renderFinancialsSection();
        renderTimeline();
      });
    });

    $('btnToggleUnitFix').addEventListener('click', toggleUnitFix);

    // Timeline controls
    $('btnTimelineOrder').addEventListener('click', () => {
      state.timelineOrder = state.timelineOrder === 'asc' ? 'desc' : 'asc';
      renderTimeline();
    });
    document.querySelectorAll('[data-tfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.timelineFilter = btn.dataset.tfilter;
        state.timelineVisibleYears = INITIAL_TIMELINE_YEARS;
        document.querySelectorAll('[data-tfilter]').forEach((b) => b.classList.toggle('active', b === btn));
        renderTimeline();
      });
    });
    $('btnTimelineMore').addEventListener('click', () => {
      state.timelineVisibleYears += 20;
      renderTimeline();
    });

    // Anomaly severity filters
    document.querySelectorAll('[data-afilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.anomalyFilter = btn.dataset.afilter;
        document.querySelectorAll('[data-afilter]').forEach((b) => b.classList.toggle('active', b === btn));
        renderAnomalies();
      });
    });

    // Ledger controls
    let searchTimer = null;
    $('ledgerSearch').addEventListener('input', (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.ledgerSearch = e.target.value;
        state.ledgerPage = 1;
        renderLedger();
      }, 120);
    });
    $('ledgerFormFilter').addEventListener('change', (e) => {
      state.ledgerForm = e.target.value;
      state.ledgerPage = 1;
      renderLedger();
    });
    $('ledgerStatusFilter').addEventListener('change', (e) => {
      state.ledgerStatus = e.target.value;
      state.ledgerPage = 1;
      renderLedger();
    });
    $('ledgerPageSize').addEventListener('change', (e) => {
      state.ledgerPageSize = Number(e.target.value) || 25;
      state.ledgerPage = 1;
      renderLedger();
    });
    $('btnPrevPage').addEventListener('click', () => {
      if (state.ledgerPage > 1) {
        state.ledgerPage--;
        renderLedger();
      }
    });
    $('btnNextPage').addEventListener('click', () => {
      state.ledgerPage++;
      renderLedger();
    });

    // Exports
    $('btnExportCsv').addEventListener('click', exportFinancialCsv);
    $('btnExportJson').addEventListener('click', exportCleanedJson);

    // File upload inside modal
    const dropZone = $('fileDropZone');
    const fileInput = $('fileInput');
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) handleFileObject(e.target.files[0]);
      fileInput.value = '';
    });
    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('dragover');
    });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) handleFileObject(e.dataTransfer.files[0]);
    });

    // Modal paste actions
    $('btnClearInput').addEventListener('click', () => {
      $('jsonPasteArea').value = '';
      $('modalInlineError').hidden = true;
      $('jsonPasteArea').focus();
    });
    $('btnAnalyzePaste').addEventListener('click', () => {
      const text = $('jsonPasteArea').value;
      closeModal();
      loadFromRawText(text, 'Pasted JSON');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    // Modal preset chips
    document.querySelectorAll('[data-preset]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const p = chip.dataset.preset;
        $('modalInlineError').hidden = true;
        if (p === 'sample') {
          $('jsonPasteArea').value = JSON.stringify(Samples.TARANGINI_SAMPLE, null, 2);
        } else if (p === 'invalid') {
          $('jsonPasteArea').value = Samples.INVALID_JSON_EXAMPLE;
        } else if (p === 'wrong-shape') {
          $('jsonPasteArea').value = Samples.WRONG_SHAPE_EXAMPLE;
        } else if (p === 'empty') {
          $('jsonPasteArea').value = Samples.EMPTY_EXAMPLE;
        } else if (p === 'stress') {
          const big = Samples.generateStressTestData(2500);
          closeModal();
          loadFromObject(big, 'Vistara Stress Test (2,500 filings)', false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
          showToast('Loaded 2,500-filing stress test across 25 years.');
        }
      });
    });

    // Global full-page drag-and-drop
    let dragDepth = 0;
    const overlay = $('dropOverlay');
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer || !e.dataTransfer.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
      dragDepth++;
      overlay.hidden = false;
    });
    window.addEventListener('dragover', (e) => {
      if (!overlay.hidden) e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) overlay.hidden = true;
    });
    window.addEventListener('drop', (e) => {
      dragDepth = 0;
      overlay.hidden = true;
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        e.preventDefault();
        handleFileObject(e.dataTransfer.files[0]);
      }
    });

    // Dismiss chart tooltips on outside tap
    document.addEventListener('click', () => {
      document.querySelectorAll('.chart-tooltip').forEach((t) => { t.style.display = 'none'; });
    });

    // Responsive chart redraw on resize
    window.addEventListener('resize', () => {
      if (!state.report) return;
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(() => {
        Charts.renderRevenueProfitChart($('revProfitChart'), currentSeries(), { unitMode: state.unitMode });
        Charts.renderMarginChart($('marginChart'), currentSeries());
      }, 150);
    });

    setupScrollSpy();

    // Load sample dataset immediately on first visit (zero instructions needed!)
    loadFromObject(Samples.TARANGINI_SAMPLE, 'Tarangini Packaging (Sample)', true);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
