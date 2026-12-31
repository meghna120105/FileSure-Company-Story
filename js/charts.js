/* ==========================================================================
   FileSure Company Story — Interactive Responsive SVG Charts
   Zero dependencies, crisp retina SVG, hover/tap tooltips, print-friendly
   ========================================================================== */
(function (root) {
  'use strict';

  const U = root.FileSureUtils;

  function niceStep(range, targetTicks = 5) {
    if (!Number.isFinite(range) || range <= 0) return 1;
    const rough = range / targetTicks;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rough)));
    const frac = rough / pow10;
    let nice;
    if (frac <= 1) nice = 1;
    else if (frac <= 2) nice = 2;
    else if (frac <= 2.5) nice = 2.5;
    else if (frac <= 5) nice = 5;
    else nice = 10;
    return nice * pow10;
  }

  function formatAxisTick(valueInr, unitMode) {
    if (valueInr === 0) return '0';
    const neg = valueInr < 0;
    const abs = Math.abs(valueInr);
    const sign = neg ? '−' : '';

    if (unitMode === 'rupees') {
      if (abs >= 1e7) return `${sign}₹${(abs / 1e7).toFixed(abs % 1e7 === 0 ? 0 : 1)}Cr`;
      if (abs >= 1e5) return `${sign}₹${(abs / 1e5).toFixed(abs % 1e5 === 0 ? 0 : 1)}L`;
      if (abs >= 1e3) return `${sign}₹${Math.round(abs / 1e3)}k`;
      return `${sign}₹${Math.round(abs)}`;
    }
    if (unitMode === 'lakhs') {
      const v = abs / 1e5;
      return `${sign}${v >= 100 ? Math.round(v).toLocaleString('en-IN') : Number(v.toFixed(1))}L`;
    }
    if (unitMode === 'crores') {
      const v = abs / 1e7;
      return `${sign}${v >= 10 ? Math.round(v).toLocaleString('en-IN') : Number(v.toFixed(1))}Cr`;
    }
    // Auto
    if (abs >= 1e7) {
      const v = abs / 1e7;
      return `${sign}₹${Number(v.toFixed(v >= 10 ? 0 : 1))}Cr`;
    }
    if (abs >= 1e5) {
      const v = abs / 1e5;
      return `${sign}₹${Number(v.toFixed(v >= 10 ? 0 : 1))}L`;
    }
    return `${sign}₹${Math.round(abs / 1e3)}k`;
  }

  function compactBarLabel(valueInr, unitMode) {
    if (valueInr === null || !Number.isFinite(valueInr)) return '';
    const neg = valueInr < 0;
    const abs = Math.abs(valueInr);
    const sign = neg ? '−' : '';
    if (unitMode === 'crores') {
      const v = abs / 1e7;
      return `${sign}${v < 1 ? v.toFixed(2) : v.toFixed(1)}`;
    }
    if (unitMode === 'lakhs') {
      const v = abs / 1e5;
      return `${sign}${v >= 100 ? Math.round(v) : v.toFixed(1)}`;
    }
    if (unitMode === 'rupees') {
      if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(1)}Cr`;
      if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(1)}L`;
      return `${sign}${Math.round(abs / 1e3)}k`;
    }
    // Auto
    if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(vDecimals(abs / 1e7))}Cr`;
    if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(vDecimals(abs / 1e5))}L`;
    return `${sign}${Math.round(abs / 1e3)}k`;
  }

  function vDecimals(n) {
    if (n >= 100) return 0;
    if (n >= 10) return 1;
    return 2;
  }

  function ensureTooltip(container) {
    let tip = container.querySelector('.chart-tooltip');
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'chart-tooltip';
      tip.setAttribute('role', 'status');
      tip.setAttribute('aria-live', 'polite');
      tip.style.display = 'none';
      container.appendChild(tip);
    }
    return tip;
  }

  function positionTooltip(container, tip, clientX, clientY) {
    const rect = container.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    let x = clientX - rect.left + 14;
    let y = clientY - rect.top - tipRect.height / 2;
    if (x + tipRect.width > rect.width - 8) {
      x = clientX - rect.left - tipRect.width - 14;
    }
    if (x < 8) x = 8;
    if (y < 8) y = 8;
    if (y + tipRect.height > rect.height - 8) {
      y = rect.height - tipRect.height - 8;
    }
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }

  function shortFYLabel(fy) {
    // '2016-17' -> 'FY16-17' or '16-17'
    return fy ? fy.replace(/^20(\d{2}-\d{2})$/, 'FY $1') : '';
  }

  function renderRevenueProfitChart(container, series, options = {}) {
    if (!container) return;
    const unitMode = options.unitMode || 'auto';
    const hasData = series && series.some((r) => !r.isMissing && (r.revenueInr !== null || r.profitInr !== null));

    if (!hasData) {
      container.innerHTML = `<div class="chart-empty">No Accounts filings with valid monetary units are available to plot.</div>`;
      return;
    }

    const containerWidth = Math.max(container.clientWidth || 680, 300);
    const n = series.length;
    const minSlotWidth = n > 14 ? 54 : (containerWidth < 520 ? 58 : 68);
    const padLeft = containerWidth < 480 ? 54 : 66;
    const padRight = 20;
    const padTop = 36;
    const padBottom = 46;
    const chartHeight = containerWidth < 480 ? 270 : 320;

    const neededWidth = padLeft + padRight + n * minSlotWidth;
    const svgWidth = Math.max(containerWidth, neededWidth);
    const plotW = svgWidth - padLeft - padRight;
    const plotH = chartHeight - padTop - padBottom;
    const slotW = plotW / n;

    // Determine Y domain (always includes 0)
    let minVal = 0;
    let maxVal = 0;
    for (const r of series) {
      if (r.isMissing) continue;
      if (r.revenueInr !== null) {
        if (r.revenueInr < minVal) minVal = r.revenueInr;
        if (r.revenueInr > maxVal) maxVal = r.revenueInr;
      }
      if (r.profitInr !== null) {
        if (r.profitInr < minVal) minVal = r.profitInr;
        if (r.profitInr > maxVal) maxVal = r.profitInr;
      }
    }
    if (maxVal === 0 && minVal === 0) maxVal = 1e5;

    const step = niceStep(maxVal - minVal, 5);
    const yMax = Math.ceil((maxVal * 1.08) / step) * step;
    const yMin = minVal < 0 ? Math.floor((minVal * 1.2) / step) * step : 0;
    const span = yMax - yMin || 1;

    const yOf = (val) => padTop + ((yMax - val) / span) * plotH;
    const zeroY = yOf(0);

    // Ticks
    const ticks = [];
    for (let v = yMin; v <= yMax + step * 0.01; v += step) {
      ticks.push(Math.abs(v) < step * 1e-6 ? 0 : v);
    }

    const barGap = Math.max(3, Math.min(6, slotW * 0.07));
    const barW = Math.max(10, Math.min(26, (slotW * 0.7 - barGap) / 2));
    const showBarLabels = slotW >= 68 && n <= 14;

    const svgParts = [];
    svgParts.push(`
      <svg class="chart-svg" viewBox="0 0 ${svgWidth} ${chartHeight}" width="${svgWidth}" height="${chartHeight}" role="img" aria-label="Revenue and profit by financial year">
        <defs>
          <pattern id="fsGapPattern" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="#CBD5E1" stroke-width="2" />
          </pattern>
        </defs>
    `);

    // Gridlines & Y-axis labels
    for (const t of ticks) {
      const y = yOf(t);
      const isZero = t === 0;
      svgParts.push(`
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${svgWidth - padRight}" y2="${y.toFixed(1)}"
              stroke="${isZero ? '#64748B' : '#E2E8F0'}" stroke-width="${isZero ? 1.25 : 1}"
              stroke-dasharray="${isZero ? '' : '3,3'}" />
        <text x="${padLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">
          ${U.escapeHtml(formatAxisTick(t, unitMode))}
        </text>
      `);
    }

    // Bars & Missing FY Slots
    series.forEach((r, i) => {
      const cx = padLeft + i * slotW + slotW / 2;
      const slotX = padLeft + i * slotW;
      const fyText = n > 10 ? r.fy.replace(/^20/, "'") : shortFYLabel(r.fy);

      if (r.isMissing) {
        svgParts.push(`
          <g class="chart-group chart-group-missing" data-idx="${i}" tabindex="0" aria-label="FY ${r.fy}: Missing accounts">
            <rect x="${(slotX + slotW * 0.14).toFixed(1)}" y="${(padTop + 8).toFixed(1)}"
                  width="${(slotW * 0.72).toFixed(1)}" height="${(plotH - 12).toFixed(1)}"
                  rx="6" fill="url(#fsGapPattern)" fill-opacity="0.55" stroke="#CBD5E1" stroke-dasharray="4,3" />
            <rect x="${(cx - 24).toFixed(1)}" y="${(padTop + plotH / 2 - 12).toFixed(1)}" width="48" height="24" rx="4" fill="#FFFBEB" stroke="#FCD34D" />
            <text x="${cx.toFixed(1)}" y="${(padTop + plotH / 2 + 4).toFixed(1)}" text-anchor="middle" class="chart-gap-label">No data</text>
            <text x="${cx.toFixed(1)}" y="${(chartHeight - 16).toFixed(1)}" text-anchor="middle" class="chart-axis-text chart-fy-missing">${U.escapeHtml(fyText)}</text>
          </g>
        `);
        return;
      }

      const revX = cx - barGap / 2 - barW;
      const profX = cx + barGap / 2;

      const revVal = r.revenueInr ?? 0;
      const revYTop = revVal >= 0 ? yOf(revVal) : zeroY;
      const revH = Math.max(revVal !== 0 ? 2 : 0, Math.abs(yOf(revVal) - zeroY));

      const profVal = r.profitInr ?? 0;
      const profYTop = profVal >= 0 ? yOf(profVal) : zeroY;
      const profH = Math.max(profVal !== 0 ? 2 : 0, Math.abs(yOf(profVal) - zeroY));
      const profColor = profVal < 0 ? '#C24136' : '#0D7A5F';

      const revFill = r.isUnitAdjusted ? '#1E6B7B' : '#0F3D56';
      const revStroke = r.isUnitAdjusted ? '#D97706' : (r.hasUnitWarning ? '#B91C1C' : 'none');

      // Subtle hover target band
      svgParts.push(`<g class="chart-group" data-idx="${i}" tabindex="0" aria-label="FY ${r.fy}: Revenue ${U.formatINR(r.revenueInr, unitMode)}, Profit ${U.formatINR(r.profitInr, unitMode)}">`);
      svgParts.push(`<rect class="chart-hover-band" x="${slotX.toFixed(1)}" y="${padTop}" width="${slotW.toFixed(1)}" height="${plotH}" rx="4" fill="transparent" />`);

      // Revenue bar
      if (r.revenueInr !== null) {
        svgParts.push(`
          <rect x="${revX.toFixed(1)}" y="${revYTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${revH.toFixed(1)}"
                rx="3" fill="${revFill}" ${revStroke !== 'none' ? `stroke="${revStroke}" stroke-width="1.5" stroke-dasharray="3,2"` : ''} class="chart-bar" />
        `);
        if (showBarLabels) {
          svgParts.push(`
            <text x="${(revX + barW / 2).toFixed(1)}" y="${(revVal >= 0 ? revYTop - 5 : revYTop + revH + 11).toFixed(1)}"
                  text-anchor="middle" class="chart-bar-label chart-bar-label-rev">
              ${U.escapeHtml(compactBarLabel(r.revenueInr, unitMode))}
            </text>
          `);
        }
      }

      // Profit / Loss bar
      if (r.profitInr !== null) {
        svgParts.push(`
          <rect x="${profX.toFixed(1)}" y="${profYTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${profH.toFixed(1)}"
                rx="3" fill="${profColor}" ${r.isUnitAdjusted ? `stroke="#D97706" stroke-width="1.2" stroke-dasharray="3,2"` : ''} class="chart-bar" />
        `);
        if (showBarLabels && (Math.abs(profVal) > span * 0.015 || profVal < 0)) {
          const ly = profVal >= 0 ? profYTop - 5 : profYTop + profH + 11;
          // avoid colliding with zero axis label below if very small
          svgParts.push(`
            <text x="${(profX + barW / 2).toFixed(1)}" y="${ly.toFixed(1)}"
                  text-anchor="middle" class="chart-bar-label ${profVal < 0 ? 'chart-bar-label-loss' : 'chart-bar-label-prof'}">
              ${U.escapeHtml(compactBarLabel(r.profitInr, unitMode))}
            </text>
          `);
        }
      }

      // Indicator badges above slot (Revised / Unit Adjusted / Literal Unit Warning)
      if (r.isUnitAdjusted || r.hasUnitWarning) {
        const badgeY = Math.max(12, revYTop - (showBarLabels ? 22 : 12));
        svgParts.push(`
          <g transform="translate(${cx.toFixed(1)}, ${badgeY.toFixed(1)})">
            <rect x="-15" y="-9" width="30" height="15" rx="7.5" fill="${r.isUnitAdjusted ? '#FEF3C7' : '#FEE2E2'}" stroke="${r.isUnitAdjusted ? '#D97706' : '#DC2626'}" stroke-width="1" />
            <text x="0" y="2" text-anchor="middle" font-size="8.5" font-weight="700" fill="${r.isUnitAdjusted ? '#92400E' : '#991B1B'}">${r.isUnitAdjusted ? 'FIX' : '!'}</text>
          </g>
        `);
      } else if (r.isRevised) {
        const badgeY = Math.max(12, Math.min(revYTop, profYTop) - (showBarLabels ? 22 : 12));
        svgParts.push(`
          <g transform="translate(${cx.toFixed(1)}, ${badgeY.toFixed(1)})">
            <rect x="-15" y="-9" width="30" height="15" rx="7.5" fill="#E0E7FF" stroke="#4F46E5" stroke-width="1" />
            <text x="0" y="2" text-anchor="middle" font-size="8.5" font-weight="700" fill="#3730A3">REV</text>
          </g>
        `);
      }

      svgParts.push(`
        <text x="${cx.toFixed(1)}" y="${(chartHeight - 16).toFixed(1)}" text-anchor="middle" class="chart-axis-text chart-fy-label">${U.escapeHtml(fyText)}</text>
      `);
      svgParts.push(`</g>`);
    });

    svgParts.push(`</svg>`);

    container.innerHTML = `<div class="chart-scroll-inner">${svgParts.join('')}</div>`;
    const tip = ensureTooltip(container);

    const groups = container.querySelectorAll('.chart-group');
    groups.forEach((g) => {
      const idx = Number(g.dataset.idx);
      const row = series[idx];
      const showTip = (clientX, clientY) => {
        if (row.isMissing) {
          tip.innerHTML = `
            <div class="tip-title">FY ${U.escapeHtml(row.fy)}</div>
            <div class="tip-note tip-note-amber">No Accounts filing found for this financial year.</div>
          `;
        } else {
          const yoyHtml = row.isConsecutiveYoY && row.yoyRevPct !== null
            ? `<span class="tip-yoy ${row.yoyRevPct >= 0 ? 'pos' : 'neg'}">${U.formatPercent(row.yoyRevPct, 1, true)} YoY</span>`
            : `<span class="tip-muted">${row.yoyRevPct === null ? '—' : ''}</span>`;
          let statusHtml = '';
          if (row.isUnitAdjusted && row.suspectedUnitFix) {
            statusHtml = `<div class="tip-note tip-note-amber">Adjusted from literal <strong>${U.escapeHtml(U.formatRawAmount(row.originalRevenue, row.originalUnit))}</strong> (suspected ${row.suspectedUnitFix.factor}× unit label error).</div>`;
          } else if (row.hasUnitWarning && row.suspectedUnitFix) {
            statusHtml = `<div class="tip-note tip-note-red">Literal filed value shown. Likely mislabeled as "${U.escapeHtml(row.originalUnit)}" instead of "${U.escapeHtml(row.suspectedUnitFix.toUnit)}".</div>`;
          } else if (row.isRevised) {
            statusHtml = `<div class="tip-note tip-note-indigo">Revised filing (${U.escapeHtml(row.filingId)}) superseding ${U.escapeHtml(row.supersedesIds.join(', '))}.</div>`;
          }
          tip.innerHTML = `
            <div class="tip-title">FY ${U.escapeHtml(row.fy)} <span class="tip-fid">${U.escapeHtml(row.filingId)}</span></div>
            <div class="tip-row"><span class="tip-dot rev"></span><span>Revenue</span><strong>${U.escapeHtml(U.formatINR(row.revenueInr, unitMode))}</strong></div>
            <div class="tip-row"><span class="tip-dot ${row.profitInr < 0 ? 'loss' : 'prof'}"></span><span>${row.profitInr < 0 ? 'Net Loss' : 'Net Profit'}</span><strong class="${row.profitInr < 0 ? 'neg' : 'pos'}">${U.escapeHtml(U.formatINR(row.profitInr, unitMode))}</strong></div>
            <div class="tip-row"><span class="tip-dot margin"></span><span>Net Margin</span><strong>${U.escapeHtml(U.formatPercent(row.marginPct, 1))}</strong></div>
            ${row.isConsecutiveYoY && row.yoyRevPct !== null ? `<div class="tip-row"><span class="tip-spacer"></span><span>Revenue YoY</span>${yoyHtml}</div>` : ''}
            <div class="tip-meta">Filed as: ${U.escapeHtml(U.formatRawAmount(row.originalRevenue, row.originalUnit))} rev · ${U.escapeHtml(U.formatRawAmount(row.originalProfit, row.originalUnit))} profit</div>
            ${statusHtml}
          `;
        }
        tip.style.display = 'block';
        positionTooltip(container, tip, clientX, clientY);
      };

      g.addEventListener('pointerenter', (e) => showTip(e.clientX, e.clientY));
      g.addEventListener('pointermove', (e) => showTip(e.clientX, e.clientY));
      g.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
      g.addEventListener('click', (e) => {
        showTip(e.clientX, e.clientY);
        e.stopPropagation();
      });
      g.addEventListener('blur', () => { tip.style.display = 'none'; });
    });
  }

  function renderMarginChart(container, series) {
    if (!container) return;
    const valid = (series || []).filter((r) => !r.isMissing && r.marginPct !== null && Number.isFinite(r.marginPct));
    if (valid.length < 2) {
      container.innerHTML = `<div class="chart-empty chart-empty-sm">Need at least two financial years with revenue and profit to chart margin trend.</div>`;
      return;
    }

    const containerWidth = Math.max(container.clientWidth || 680, 300);
    const n = series.length;
    const minSlotWidth = n > 14 ? 50 : 56;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 24;
    const padBottom = 34;
    const chartHeight = 190;
    const svgWidth = Math.max(containerWidth, padLeft + padRight + n * minSlotWidth);
    const plotW = svgWidth - padLeft - padRight;
    const plotH = chartHeight - padTop - padBottom;
    const slotW = plotW / n;

    let minM = Math.min(0, ...valid.map((r) => r.marginPct));
    let maxM = Math.max(0, ...valid.map((r) => r.marginPct));
    const pad = Math.max(4, (maxM - minM) * 0.18);
    minM -= minM < 0 ? pad : 0;
    maxM += pad;
    const span = maxM - minM || 1;
    const yOf = (m) => padTop + ((maxM - m) / span) * plotH;
    const zeroY = yOf(0);
    const step = niceStep(maxM - minM, 4);

    const parts = [];
    parts.push(`<svg class="chart-svg" viewBox="0 0 ${svgWidth} ${chartHeight}" width="${svgWidth}" height="${chartHeight}" role="img" aria-label="Net profit margin percentage trend">`);

    // Gridlines
    const startTick = Math.ceil(minM / step) * step;
    for (let t = startTick; t <= maxM + 0.01; t += step) {
      const y = yOf(t);
      const isZero = Math.abs(t) < step * 1e-6;
      parts.push(`
        <line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${svgWidth - padRight}" y2="${y.toFixed(1)}"
              stroke="${isZero ? '#64748B' : '#E2E8F0'}" stroke-width="${isZero ? 1.2 : 1}" stroke-dasharray="${isZero ? '' : '3,3'}" />
        <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${Math.round(t)}%</text>
      `);
    }

    // Segments: solid between consecutive valid years, dashed across missing FY gap!
    let prevPt = null;
    const points = [];
    series.forEach((r, i) => {
      const x = padLeft + i * slotW + slotW / 2;
      if (r.isMissing || r.marginPct === null) {
        points.push(null);
        return;
      }
      const pt = { x, y: yOf(r.marginPct), row: r, idx: i };
      points.push(pt);
      if (prevPt) {
        const isGap = (i - prevPt.idx) > 1;
        parts.push(`
          <line x1="${prevPt.x.toFixed(1)}" y1="${prevPt.y.toFixed(1)}" x2="${pt.x.toFixed(1)}" y2="${pt.y.toFixed(1)}"
                stroke="${isGap ? '#94A3B8' : '#0F4C5C'}" stroke-width="${isGap ? 1.75 : 2.5}"
                stroke-dasharray="${isGap ? '5,4' : ''}" stroke-linecap="round" />
        `);
      }
      prevPt = pt;
    });

    // Dots & Labels
    series.forEach((r, i) => {
      const x = padLeft + i * slotW + slotW / 2;
      const fyText = n > 10 ? r.fy.replace(/^20/, "'") : shortFYLabel(r.fy);
      parts.push(`<text x="${x.toFixed(1)}" y="${(chartHeight - 10).toFixed(1)}" text-anchor="middle" class="chart-axis-text ${r.isMissing ? 'chart-fy-missing' : ''}">${U.escapeHtml(fyText)}</text>`);
      const pt = points[i];
      if (!pt) return;
      const isNeg = r.marginPct < 0;
      const color = isNeg ? '#C24136' : '#0D7A5F';
      parts.push(`
        <g class="margin-pt" data-idx="${i}" tabindex="0">
          ${r.isUnitAdjusted || r.hasUnitWarning ? `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="8" fill="none" stroke="${r.isUnitAdjusted ? '#D97706' : '#DC2626'}" stroke-width="1.5" stroke-dasharray="2,2" />` : ''}
          <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="${color}" stroke="#FFFFFF" stroke-width="2" />
          ${n <= 14 ? `<text x="${pt.x.toFixed(1)}" y="${(isNeg ? Math.min(chartHeight - 26, pt.y + 15) : Math.max(12, pt.y - 10)).toFixed(1)}" text-anchor="middle" class="chart-bar-label ${isNeg ? 'chart-bar-label-loss' : 'chart-bar-label-prof'}">${r.marginPct.toFixed(1)}%</text>` : ''}
        </g>
      `);
    });

    // Zero baseline label clarity if needed
    void zeroY;
    parts.push(`</svg>`);
    container.innerHTML = `<div class="chart-scroll-inner">${parts.join('')}</div>`;
    const tip = ensureTooltip(container);

    container.querySelectorAll('.margin-pt').forEach((g) => {
      const idx = Number(g.dataset.idx);
      const row = series[idx];
      const showTip = (clientX, clientY) => {
        tip.innerHTML = `
          <div class="tip-title">FY ${U.escapeHtml(row.fy)} Margin</div>
          <div class="tip-row"><span class="tip-dot ${row.marginPct < 0 ? 'loss' : 'prof'}"></span><span>Net Margin</span><strong>${U.escapeHtml(U.formatPercent(row.marginPct, 2))}</strong></div>
          <div class="tip-meta">Profit ÷ Revenue${row.isUnitAdjusted ? ' (unchanged by unit fix)' : ''}</div>
        `;
        tip.style.display = 'block';
        positionTooltip(container, tip, clientX, clientY);
      };
      g.addEventListener('pointerenter', (e) => showTip(e.clientX, e.clientY));
      g.addEventListener('pointermove', (e) => showTip(e.clientX, e.clientY));
      g.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
      g.addEventListener('click', (e) => {
        showTip(e.clientX, e.clientY);
        e.stopPropagation();
      });
      g.addEventListener('blur', () => { tip.style.display = 'none'; });
    });
  }

  root.FileSureCharts = {
    renderRevenueProfitChart,
    renderMarginChart,
  };
})(typeof self !== 'undefined' ? self : this);
