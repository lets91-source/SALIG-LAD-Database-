import {
  renderWhereaboutsProvincialGraphSvg,
  renderWhereaboutsMonthlyGraphSvg,
  renderLadBalanceVsRegisteredPieSvg,
  renderEasternVisayasMapSvg,
  EV_MAP_PROVINCES
} from './charts.js';
import {
  getReportedMonthOptions,
  isReportedMonthKey,
  resolveSurveyCurrentStatus,
  SURVEY_STATUS_STAGES,
  formatLhidDisplay,
  getOptoolRowKey,
  normalizePdfUrl,
  formatReportedMonthWord,
  formatYearDisplay,
  EPEB_STATUS_OPTIONS
} from './reportingUtils.js';

export { EPEB_STATUS_OPTIONS };

export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function parseNumericValue(val) {
  const cleaned = typeof val === 'string' ? val.replace(/,/g, '').trim() : val;
  if (cleaned === '' || cleaned === null || cleaned === undefined) return NaN;
  return Number(cleaned);
}

export function fmtArea(val) {
  const num = parseNumericValue(val);
  if (!Number.isFinite(num)) return '0.0000';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 4
  });
}

export function getRowLadStatus(row) {
  if (!row) return '';
  return String(
    row.ladStatus ||
    row.lad_status ||
    row['Lad Status'] ||
    row['LAD Status'] ||
    row.lad ||
    ''
  ).trim();
}

export function isLadBalance(row) {
  const val = getRowLadStatus(row).toLowerCase();
  return val === 'lad balance' || val === 'lad_balance' || val === 'balance' || val.includes('lad balance');
}

export function isTempPark(row) {
  const val = getRowLadStatus(row).toLowerCase();
  return (
    val === 'temp. park' ||
    val === 'temp park' ||
    val === 'temppark' ||
    val === 'temporary park' ||
    val.includes('temp. park') ||
    val.includes('temp park')
  );
}

function stageBadgeClass(stage) {
  const s = String(stage || '').toLowerCase();
  if (s.includes('installed')) return 'badge-green';
  if (s.includes('distributed')) return 'badge-green';
  if (s.includes('registered')) return 'badge-blue';
  if (s.includes('generated') || s.includes('approved')) return 'badge-amber';
  return 'badge-gray';
}

function getSurveyStatusBadgeClass(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('asp') || s.includes('completed')) return 'badge-green';
  if (s.includes('ongoing') || s.includes('accepted')) return 'badge-purple';
  if (s.includes('rss') || s.includes('forwarded') || s.includes('transmitted') || s.includes('finalized')) return 'badge-blue';
  if (s.includes('returned') || s.includes('correction')) return 'badge-amber';
  if (s.includes('pending')) return 'badge-gray';
  return 'badge-blue';
}

function formatMetricsCell(eTitles, areaHas, monitoringLevel) {
  if (monitoringLevel === 'etitles') {
    return `<span class="num"><strong>${eTitles}</strong></span>`;
  }
  if (monitoringLevel === 'area') {
    return `<span class="num"><strong>${fmtArea(areaHas)}</strong> <small class="muted">HAS</small></span>`;
  }
  return `<div class="num"><strong>${eTitles}</strong> eTitles</div><div class="num" style="font-size:11.5px;color:#52665a">${fmtArea(areaHas)} HAS</div>`;
}

/**
 * Render an inline callout when both Milestone_Data and OPTool tabs have zero loaded rows,
 * surfacing live sync diagnostics (e.g., 0-row Regional Hub or HTTP 401 provincial sheets)
 * alongside immediate recovery actions.
 */
function renderEmptyWorkspaceCallout(state) {
  if (!state) return '';
  const msCount = (state.milestoneData || []).length;
  const optoolCount = Object.values(state.optool || {}).reduce(
    (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
    0
  );
  if (msCount > 0 || optoolCount > 0) return '';

  const nodeStatuses = Object.values(state.nodeStatuses || {});
  const unauthorizedNodes = nodeStatuses.filter((n) => n && n.status === 'unauthorized');
  const snap = state.liveHubSnapshot || {};
  const hubTabCount = Object.keys(snap.tabRowCounts || {}).length;

  const diagParts = [];
  if (snap.reachable) {
    diagParts.push(
      `Regional Hub Google Sheet (${hubTabCount || 6} tabs) is reachable but currently contains <strong>0 populated data rows</strong>.`
    );
  }
  if (unauthorizedNodes.length > 0) {
    const codes = unauthorizedNodes.map((n) => esc(n.code)).join(', ');
    diagParts.push(
      `<strong>${unauthorizedNodes.length}</strong> provincial sheet(s) (<code>${codes}</code>) returned <strong>HTTP 401 Unauthorized</strong> because they are not shared publicly and no GAS Web App URL is configured.`
    );
  }
  if (diagParts.length === 0) {
    diagParts.push('Workspace is currently empty (0 consolidated rows loaded).');
  }

  return `
    <div class="panel" style="border-color:#f59e0b;background:#fffbeb">
      <div class="panel-header" style="background:rgba(245,158,11,0.1);border-bottom-color:#fde68a">
        <div>
          <h3 class="panel-title" style="color:#92400e">No Consolidated Data Loaded Yet</h3>
          <p class="panel-subtitle" style="color:#78350f">${diagParts.join(' ')}</p>
        </div>
        <span class="badge badge-amber">0 ROWS LOADED</span>
      </div>
      <div class="panel-body" style="display:flex;flex-direction:column;gap:10px;font-size:12.5px;color:#451a03">
        <div>
          <strong>To populate live Region VIII provincial data:</strong>
          <ul style="margin:6px 0 0 18px;padding:0;line-height:1.55">
            <li>Share the active provincial Google Sheets as <em>"Anyone with the link → Viewer"</em>, then click <strong>Retry Sync All 7 Sheets</strong>; OR</li>
            <li>While signed into Google, download <code>.xlsx</code> from each provincial sheet and upload it in <strong>Google Sheets &amp; GAS ETL</strong> (Merge mode); OR</li>
            <li>Deploy <code>gas/Code.gs</code> inside the Regional Hub Google Sheet using the owner DAR Google account and paste its Web App <code>/exec</code> URL.</li>
          </ul>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-primary btn-sm" data-nav="sync">Open Google Sheets &amp; GAS ETL</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="sync-all">Retry Sync All 7 Sheets</button>
          <button type="button" class="btn btn-secondary btn-sm" data-action="load-sample">Load Sample Staging Data</button>
        </div>
      </div>
    </div>
  `;
}

function formatSignedCount(val) {
  const num = Number(val) || 0;
  return num > 0 ? `+${num.toLocaleString('en-US')}` : num.toLocaleString('en-US');
}

function formatSignedArea(val) {
  const num = Number(val) || 0;
  return num > 0 ? `+${fmtArea(num)}` : num < 0 ? `-${fmtArea(Math.abs(num))}` : fmtArea(0);
}

function formatNepMetricCell(count, areaHas, mode = 'both') {
  const safeCount = (Number(count) || 0).toLocaleString('en-US');
  const safeArea = fmtArea(areaHas);
  if (mode === 'count') {
    return `<span class="num"><strong>${safeCount}</strong></span>`;
  }
  if (mode === 'area') {
    return `<span class="num"><strong>${safeArea}</strong> <small class="muted">HAS</small></span>`;
  }
  return `<div class="num"><strong>${safeCount}</strong></div><div class="nep-sub-metric">${safeArea} HAS</div>`;
}

function formatNepRateCell(rateCountPct, rateAreaPct, mode = 'both') {
  const primary = mode === 'area' ? rateAreaPct : rateCountPct;
  const tone =
    primary >= 100 ? 'badge-green' : primary >= 50 ? 'badge-blue' : primary > 0 ? 'badge-amber' : 'badge-gray';
  const sub =
    mode === 'both'
      ? `<div class="nep-sub-metric">${Number(rateAreaPct || 0).toFixed(2)}%</div>`
      : '';
  return `<span class="badge ${tone} num">${Number(primary || 0).toFixed(2)}%</span>${sub}`;
}

function formatNepVarianceCell(varianceCount, varianceAreaHas, mode = 'both') {
  const primary = mode === 'area' ? varianceAreaHas : varianceCount;
  const cls = primary >= 0 ? 'variance-pos' : 'variance-neg';
  if (mode === 'count') {
    return `<span class="num ${cls}">${formatSignedCount(varianceCount)}</span>`;
  }
  if (mode === 'area') {
    return `<span class="num ${cls}">${formatSignedArea(varianceAreaHas)} HAS</span>`;
  }
  const areaCls = varianceAreaHas >= 0 ? 'variance-pos' : 'variance-neg';
  return `
    <div class="num ${cls}">${formatSignedCount(varianceCount)}</div>
    <div class="nep-sub-metric ${areaCls}">${formatSignedArea(varianceAreaHas)} HAS</div>
  `;
}

function renderMilestoneNepSection(ctx) {
  const {
    analytics,
    schemas,
    filters = {},
    provinceScope,
    nepMetricMode = 'both',
    nepShowMonths = false,
    nepExpandedQuarters = {},
    nepExpandedTargetSems = false,
    nepExpandedAccompSems = true,
    nepShowProvinces = false,
    nepExpandedMilestones = {},
    nepMilestoneTableFilter = 'ALL'
  } = ctx;
  const rows = analytics.milestoneNepBreakdown || [];
  const milestoneTableOptions = [
    { key: 'ALL', label: 'All Milestones' },
    { key: 'cf_doc', label: 'CF Documentation' },
    { key: 'land_survey', label: 'Land Survey' },
    { key: 'land_valuation', label: 'Land Valuation' },
    { key: 'ep_cloa_registration', label: 'EP CLOA Registration' },
    { key: 'ep_cloa_distribution', label: 'EP CLOA Distribution' },
    { key: 'installation', label: 'Installation' },
    { key: 'leasehold', label: 'Leasehold' }
  ];
  const activeMilestoneTable = nepMilestoneTableFilter || 'ALL';
  const displayRows = activeMilestoneTable === 'ALL'
    ? rows
    : rows.filter((r) => r.key === activeMilestoneTable);
  const yearsSet = new Set(analytics.availableMilestoneYears || []);
  yearsSet.add(new Date().getFullYear());
  for (const r of analytics.nepProvinceBreakdown || []) {
    const yr = Math.round(Number(r?.year) || 0);
    if (yr >= 2000 && yr <= 2099) yearsSet.add(yr);
  }
  for (const msMap of Object.values(analytics.nepMilestoneList || {})) {
    if (msMap && typeof msMap === 'object') {
      for (const r of Object.values(msMap)) {
        const yr = Math.round(Number(r?.year) || 0);
        if (yr >= 2000 && yr <= 2099) yearsSet.add(yr);
      }
    }
  }
  const years = Array.from(yearsSet).sort((a, b) => b - a);
  const activeYear = filters.milestoneYear || 'ALL';
  const activeProvince = filters.province || 'ALL';
  const provNodes = DEFAULT_CF_PROVINCES.map((p) => ({
    code: p.code,
    provinceName: p.name,
    name: p.name,
    role: 'Provincial Node'
  }));
  const canEditNepTargets = !provinceScope;
  const hasNepTargetFilters = activeMilestoneTable !== 'ALL' || (activeYear !== 'ALL' && activeYear !== '') || (activeProvince !== 'ALL' && activeProvince !== '');

  const quartersConfig = [
    {
      q: 1,
      label: 'Q1',
      months: [
        { num: 1, label: 'Jan' },
        { num: 2, label: 'Feb' },
        { num: 3, label: 'Mar' }
      ]
    },
    {
      q: 2,
      label: 'Q2',
      months: [
        { num: 4, label: 'Apr' },
        { num: 5, label: 'May' },
        { num: 6, label: 'Jun' }
      ]
    },
    {
      q: 3,
      label: 'Q3',
      months: [
        { num: 7, label: 'Jul' },
        { num: 8, label: 'Aug' },
        { num: 9, label: 'Sep' }
      ]
    },
    {
      q: 4,
      label: 'Q4',
      months: [
        { num: 10, label: 'Oct' },
        { num: 11, label: 'Nov' },
        { num: 12, label: 'Dec' }
      ]
    }
  ];

  const isQExpanded = (qNum) => nepShowMonths || Boolean(nepExpandedQuarters[qNum]);
  const hasAnyMonthExpanded = quartersConfig.some((q) => isQExpanded(q.q));
  const q1Cols = isQExpanded(1) ? 4 : 1;
  const q2Cols = isQExpanded(2) ? 4 : 1;
  const q3Cols = isQExpanded(3) ? 4 : 1;
  const q4Cols = isQExpanded(4) ? 4 : 1;
  const totalQuarterCols = q1Cols + q2Cols + q3Cols + q4Cols;
  const targetCols = nepExpandedTargetSems ? 3 : 1;
  const accompSemCols = nepExpandedAccompSems ? 2 : 0;
  const totalAccompCols = totalQuarterCols + accompSemCols;
  const totalTableCols = 1 + targetCols + totalAccompCols + 3;

  const formatNepTargetSmall = (count, areaHas, mode = 'both') => {
    const c = Math.round(count || 0);
    const a = Number(areaHas || 0).toFixed(4);
    if (mode === 'area') return `${a} HAS`;
    if (mode === 'count') return `${c.toLocaleString('en-US')}`;
    return `${c.toLocaleString('en-US')} / ${a} HAS`;
  };

  const renderTargetCells = (dataObj) => {
    const tCount = dataObj.targetCount ?? dataObj.nepTargetCount ?? 0;
    const tArea = dataObj.targetAreaHas ?? dataObj.nepTargetAreaHas ?? 0;
    const s1Count = dataObj.sem1?.targetCount ?? (tCount > 0 ? tCount / 2 : 0);
    const s1Area = dataObj.sem1?.targetAreaHas ?? (tArea > 0 ? tArea / 2 : 0);
    const s2Count = dataObj.sem2?.targetCount ?? Math.max(0, tCount - s1Count);
    const s2Area = dataObj.sem2?.targetAreaHas ?? Math.max(0, Number((tArea - s1Area).toFixed(4)));

    if (!nepExpandedTargetSems) {
      return `
        <td class="right nep-target-cell">
          <div class="nep-target-main">${formatNepMetricCell(tCount, tArea, nepMetricMode)}</div>
          <div class="nep-target-sem-breakdown" title="1st Sem Target: ${formatNepTargetSmall(s1Count, s1Area, 'both')} | 2nd Sem Target (Auto: NEP − 1st Sem): ${formatNepTargetSmall(s2Count, s2Area, 'both')}">
            <span class="nep-target-sem-tag sem1">1st Sem: ${formatNepTargetSmall(s1Count, s1Area, nepMetricMode)}</span>
            <span class="nep-target-sem-tag sem2">2nd Sem: ${formatNepTargetSmall(s2Count, s2Area, nepMetricMode)}</span>
          </div>
        </td>
      `;
    }

    return `
      <td class="right nep-target-sem-cell nep-sem1-target-cell" title="1st Semester NEP Target">
        ${formatNepMetricCell(s1Count, s1Area, nepMetricMode)}
      </td>
      <td class="right nep-target-sem-cell nep-sem2-target-cell" title="2nd Semester NEP Target (Auto: NEP − 1st Sem)">
        ${formatNepMetricCell(s2Count, s2Area, nepMetricMode)}
      </td>
      <td class="right nep-target-annual-cell font-semibold" title="Full Year NEP Target">
        ${formatNepMetricCell(tCount, tArea, nepMetricMode)}
      </td>
    `;
  };

  const renderQuarterCells = (dataObj, qNum) => {
    const qData = dataObj[`q${qNum}`] || { count: 0, areaHas: 0 };
    if (!isQExpanded(qNum)) {
      return `<td class="right">${formatNepMetricCell(qData.count, qData.areaHas, nepMetricMode)}</td>`;
    }
    const qCfg = quartersConfig.find((q) => q.q === qNum);
    const m1 = dataObj.months?.[qCfg.months[0].num] || { count: 0, areaHas: 0 };
    const m2 = dataObj.months?.[qCfg.months[1].num] || { count: 0, areaHas: 0 };
    const m3 = dataObj.months?.[qCfg.months[2].num] || { count: 0, areaHas: 0 };
    return `
      <td class="right nep-month-cell">${formatNepMetricCell(m1.count, m1.areaHas, nepMetricMode)}</td>
      <td class="right nep-month-cell">${formatNepMetricCell(m2.count, m2.areaHas, nepMetricMode)}</td>
      <td class="right nep-month-cell">${formatNepMetricCell(m3.count, m3.areaHas, nepMetricMode)}</td>
      <td class="right nep-q-total-cell">${formatNepMetricCell(qData.count, qData.areaHas, nepMetricMode)}</td>
    `;
  };

  const renderSemAccompCell = (dataObj, semNum) => {
    let semData = semNum === 1 ? dataObj.sem1 : dataObj.sem2;
    if (!semData) {
      const qA = semNum === 1 ? dataObj.q1 : dataObj.q3;
      const qB = semNum === 1 ? dataObj.q2 : dataObj.q4;
      const c = (qA?.count || 0) + (qB?.count || 0);
      const a = Number(((qA?.areaHas || 0) + (qB?.areaHas || 0)).toFixed(4));
      semData = { count: c, areaHas: a, rateAreaPct: 0, rateCountPct: 0 };
    }

    const c = semData.count || 0;
    const a = semData.areaHas || 0;
    const tc = semData.targetCount ?? (semNum === 1 ? dataObj.targetSem1Count : dataObj.targetSem2Count) ?? 0;
    const ta = semData.targetAreaHas ?? (semNum === 1 ? dataObj.targetSem1AreaHas : dataObj.targetSem2AreaHas) ?? 0;
    const rateVal = nepMetricMode === 'count'
      ? (tc > 0 ? (semData.rateCountPct ?? Number(((c / tc) * 100).toFixed(2))) : null)
      : (ta > 0 ? (semData.rateAreaPct ?? Number(((a / ta) * 100).toFixed(2))) : (tc > 0 ? (semData.rateCountPct ?? Number(((c / tc) * 100).toFixed(2))) : null));

    const cls = semNum === 1 ? 'nep-sem1-cell' : 'nep-sem2-cell';
    const tagCls = semNum === 1 ? 'sem1' : 'sem2';
    const semName = semNum === 1 ? '1st Sem' : '2nd Sem';

    return `
      <td class="right nep-sem-cell ${cls}" title="${semName} Accomp (Q${semNum === 1 ? '1+Q2' : '3+Q4'}): ${formatNepTargetSmall(c, a, 'both')}${rateVal !== null ? ` (${rateVal}% of ${semName} Target)` : ''}">
        <div class="nep-sem-main font-semibold">${formatNepMetricCell(c, a, nepMetricMode)}</div>
        <div class="nep-sem-sub" style="font-size:10.5px;display:flex;align-items:center;justify-content:flex-end;gap:4px;margin-top:2px;">
          <span class="nep-target-sem-tag ${tagCls}" style="font-size:9px;padding:0 3px;border-radius:2px;font-weight:700;">${semName}</span>
          ${rateVal !== null ? `<span style="font-weight:700;color:${semNum === 1 ? 'var(--dar-blue,#1d4ed8)' : 'var(--dar-amber,#b45309)'};">${rateVal}%</span>` : ''}
        </div>
      </td>
    `;
  };

  return `
    <div class="panel" id="panel-milestone-nep">
      <div class="panel-header nep-panel-header">
        <div>
          <h3 class="panel-title">Physical Accomplishment per Milestone (NEP Target &amp; Quarterly)</h3>
          <p class="panel-subtitle">
            CF Documentation, Land Survey, Land Valuation, EP CLOA Registration, EP CLOA Distribution &amp; Installation • Regional NEP Target List
          </p>
        </div>
        <div class="nep-header-controls">
          <div class="nep-metric-pills" role="group" aria-label="Milestone Metric Display">
            <button type="button" class="btn btn-sm ${nepMetricMode === 'both' ? 'btn-primary' : 'btn-secondary'}" data-nep-metric="both">Both</button>
            <button type="button" class="btn btn-sm ${nepMetricMode === 'count' ? 'btn-primary' : 'btn-secondary'}" data-nep-metric="count">LHs</button>
            <button type="button" class="btn btn-sm ${nepMetricMode === 'area' ? 'btn-primary' : 'btn-secondary'}" data-nep-metric="area">Area (HAS)</button>
          </div>
          <select class="form-control nep-filter-select" id="nep-province-filter" aria-label="Filter Milestones by Province">
            <option value="ALL" ${activeProvince === 'ALL' ? 'selected' : ''}>All Region VIII Provinces</option>
            ${provNodes
              .map(
                (p) =>
                  `<option value="${esc(p.code)}" ${activeProvince === p.code ? 'selected' : ''}>${esc(p.provinceName)} (${esc(p.code)})</option>`
              )
              .join('')}
          </select>
          <select class="form-control nep-filter-select" id="nep-milestone-table-filter" aria-label="Filter by Milestone">
            ${milestoneTableOptions
      .map(
        (m) =>
          `<option value="${esc(m.key)}" ${activeMilestoneTable === m.key ? 'selected' : ''}>${esc(m.label)}</option>`
      )
      .join('')}
          </select>
          <select class="form-control nep-filter-select" id="nep-year-select" aria-label="Filter Milestones by Year">
            <option value="ALL" ${activeYear === 'ALL' ? 'selected' : ''}>All Years</option>
            ${years
      .map(
        (y) =>
          `<option value="${esc(String(y))}" ${String(activeYear) === String(y) ? 'selected' : ''}>${esc(String(y))}${String(y) === '2027' ? ' (Active NEP Targets)' : ''}</option>`
      )
      .join('')}
          </select>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-nep-targets-filter" title="Clear all filters (Milestone, Province, Year)" style="display:inline-flex;align-items:center;gap:4px;font-weight:600;padding:5px 10px;${hasNepTargetFilters ? 'border-color:var(--dar-green,#15803d);color:var(--dar-green-dark,#166534);background:rgba(21,128,61,0.08);' : 'opacity:0.75;'}">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            <span>Clear Filter</span>
          </button>
          <button type="button" class="btn btn-sm ${hasAnyMonthExpanded ? 'btn-primary' : 'btn-secondary'}" id="btn-toggle-nep-months" title="Toggle monthly accomplishment in each quarter">
            <span class="fs-icon">📅</span> <span>${hasAnyMonthExpanded ? 'Hide Monthly' : 'Monthly Accomp.'}</span>
          </button>
          <button type="button" class="btn btn-sm ${nepExpandedTargetSems ? 'btn-primary' : 'btn-secondary'}" id="btn-toggle-nep-target-sems" title="Toggle 1st Sem &amp; 2nd Sem Target columns">
            <span class="fs-icon">🎯</span> <span>${nepExpandedTargetSems ? 'Hide Target Sems' : '1st &amp; 2nd Target'}</span>
          </button>
          <button type="button" class="btn btn-sm ${nepExpandedAccompSems ? 'btn-primary' : 'btn-secondary'}" id="btn-toggle-nep-accomp-sems" title="Toggle 1st Sem &amp; 2nd Sem Accomplishment columns">
            <span class="fs-icon">📊</span> <span>${nepExpandedAccompSems ? 'Hide Sem Accomp' : 'Semester Accomp'}</span>
          </button>
          ${canEditNepTargets
      ? `
          <button type="button" class="btn btn-sm btn-primary" id="btn-edit-nep-targets" title="Edit Regional NEP Targets and sync directly to Live Google Sheet">
            <span class="fs-icon">🎯</span> <span>Edit NEP Targets</span>
          </button>
          <button type="button" class="btn btn-sm btn-secondary" id="btn-sync-hub-nep" title="Sync live NEP targets directly from Regional Hub Google Sheet">
            <span class="fs-icon">🔄</span> <span>Sync Live Sheet</span>
          </button>
        `
      : ''
    }
          <button type="button" class="btn btn-secondary btn-sm btn-fullscreen" id="btn-fullscreen-nep" title="Full Screen Report / Table">
            <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
          </button>
        </div>
      </div>
      ${String(activeYear) === '2026' || (activeYear !== 'ALL' && activeYear !== '2027') ? `
        <div class="alert alert-info nep-year-alert" style="margin:8px 0 12px;padding:9px 14px;border-radius:6px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;background:#f0fdf4;border:1px solid #bbf7d0;color:#166534;font-size:12.5px;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="font-size:16px;">🎯</span>
            <span>Currently viewing Year <strong>${esc(String(activeYear))}</strong> NEP Targets (459.21 HAS CF • 1,610.82 HAS Survey • 151 LHs / 1,144.46 HAS Valuation • 2,613.17 HAS Reg • 2,633.58 HAS Dist • 1,688.00 HAS Leasehold).</span>
          </div>
          <button type="button" class="btn btn-xs btn-primary" id="btn-switch-to-active-nep-year" data-target-year="2027" style="font-size:11.5px;padding:4px 12px;font-weight:700;">
            Switch to 2027 Targets ➔
          </button>
        </div>
      ` : ''}
      <div class="table-wrap nep-milestone-table-wrap" id="nep-milestone-table-wrap">
        <table class="nep-milestone-table">
          <thead>
            ${!hasAnyMonthExpanded
      ? `
            <tr>
              <th rowspan="2" class="nep-th-milestone-col sticky-col-province">
                <div class="nep-th-milestone-flex">
                  <span>Milestone</span>
                  <select class="form-control nep-th-milestone-select" id="nep-th-milestone-filter" title="Filter by Milestone" aria-label="Filter by Milestone">
                    ${milestoneTableOptions
        .map(
          (m) =>
            `<option value="${esc(m.key)}" ${activeMilestoneTable === m.key ? 'selected' : ''}>${esc(m.label)}</option>`
        )
        .join('')}
                  </select>
                </div>
              </th>
              ${!nepExpandedTargetSems
        ? `<th rowspan="2" class="right nep-target-header" data-toggle-target-sems title="Click to show 1st &amp; 2nd Sem Target columns">NEP Target <span class="q-toggle-pill">+</span></th>`
        : `<th colspan="3" class="center nep-target-group-header" data-toggle-target-sems title="Click to collapse Target columns">NEP Target <span class="q-toggle-pill">Hide Sems ▴</span></th>`
      }
              <th colspan="${4 + (nepExpandedAccompSems ? 2 : 0)}" class="center nep-quarter-group" data-toggle-accomp-sems title="Click to toggle Semester Accomplishment columns" style="cursor:pointer;">
                Accomp. per Quarter ${nepExpandedAccompSems ? '&amp; Semester' : ''} <span class="q-toggle-pill">${nepExpandedAccompSems ? 'Hide Sems ▴' : '+ Sems'}</span>
              </th>
              <th rowspan="2" class="right">Total</th>
              <th rowspan="2" class="right">Rate of Accomp.</th>
              <th rowspan="2" class="right">Variance</th>
            </tr>
            <tr>
              ${nepExpandedTargetSems
        ? `
                <th class="center nep-target-sem-th" title="1st Semester NEP Target">1st Sem Target</th>
                <th class="center nep-target-sem-th" title="2nd Semester NEP Target (Auto: NEP − 1st Sem)">2nd Sem Target</th>
                <th class="center nep-target-annual-th" title="Full Year NEP Target">Annual Target</th>
              `
        : ''
      }
              <th class="right nep-q-col-header" data-toggle-q="1" title="Click to show months for Q1">Q1 <span class="q-toggle-pill">+</span></th>
              <th class="right nep-q-col-header" data-toggle-q="2" title="Click to show months for Q2">Q2 <span class="q-toggle-pill">+</span></th>
              ${nepExpandedAccompSems ? `<th class="center nep-sem-accomp-th nep-sem1-accomp-th" title="1st Semester Accomplishment (Q1 + Q2)">1st Sem Accomp</th>` : ''}
              <th class="right nep-q-col-header" data-toggle-q="3" title="Click to show months for Q3">Q3 <span class="q-toggle-pill">+</span></th>
              <th class="right nep-q-col-header" data-toggle-q="4" title="Click to show months for Q4">Q4 <span class="q-toggle-pill">+</span></th>
              ${nepExpandedAccompSems ? `<th class="center nep-sem-accomp-th nep-sem2-accomp-th" title="2nd Semester Accomplishment (Q3 + Q4)">2nd Sem Accomp</th>` : ''}
            </tr>
            `
      : `
            <tr>
              <th rowspan="3" class="nep-th-milestone-col sticky-col-province">
                <div class="nep-th-milestone-flex">
                  <span>Milestone</span>
                  <select class="form-control nep-th-milestone-select" id="nep-th-milestone-filter-m" title="Filter by Milestone" aria-label="Filter by Milestone">
                    ${milestoneTableOptions
        .map(
          (m) =>
            `<option value="${esc(m.key)}" ${activeMilestoneTable === m.key ? 'selected' : ''}>${esc(m.label)}</option>`
        )
        .join('')}
                  </select>
                </div>
              </th>
              ${!nepExpandedTargetSems
        ? `<th rowspan="3" class="right nep-target-header" data-toggle-target-sems title="Click to show 1st &amp; 2nd Sem Target columns">NEP Target <span class="q-toggle-pill">+</span></th>`
        : `<th colspan="3" class="center nep-target-group-header" data-toggle-target-sems title="Click to collapse Target columns">NEP Target <span class="q-toggle-pill">Hide Sems ▴</span></th>`
      }
              <th colspan="${totalQuarterCols + (nepExpandedAccompSems ? 2 : 0)}" class="center nep-quarter-group" data-toggle-accomp-sems title="Click to toggle Semester Accomplishment columns" style="cursor:pointer;">
                Accomp. per Quarter, Monthly &amp; Semester <span class="q-toggle-pill">${nepExpandedAccompSems ? 'Hide Sems ▴' : '+ Sems'}</span>
              </th>
              <th rowspan="3" class="right">Total</th>
              <th rowspan="3" class="right">Rate of Accomp.</th>
              <th rowspan="3" class="right">Variance</th>
            </tr>
            <tr>
              ${nepExpandedTargetSems
        ? `
                <th class="center nep-target-sem-th" rowspan="2" title="1st Semester NEP Target">1st Sem Target</th>
                <th class="center nep-target-sem-th" rowspan="2" title="2nd Semester NEP Target (Auto: NEP − 1st Sem)">2nd Sem Target</th>
                <th class="center nep-target-annual-th" rowspan="2" title="Full Year NEP Target">Annual Target</th>
              `
        : ''
      }
              ${quartersConfig
        .slice(0, 2)
        .map((q) => {
          if (isQExpanded(q.q)) {
            return `<th colspan="4" class="center nep-quarter-group nep-q-header expanded" data-toggle-q="${q.q}" title="Click to hide Q${q.q} months">Q${q.q} <span class="q-toggle-pill">Hide Months ▴</span></th>`;
          }
          return `<th rowspan="2" class="right nep-quarter-group nep-q-header collapsed" data-toggle-q="${q.q}" title="Click to show Q${q.q} months">Q${q.q} <span class="q-toggle-pill">+ Months ▾</span></th>`;
        })
        .join('')}
              ${nepExpandedAccompSems ? `<th rowspan="2" class="center nep-sem-accomp-th nep-sem1-accomp-th" title="1st Semester Accomplishment (Q1 + Q2)">1st Sem Accomp</th>` : ''}
              ${quartersConfig
        .slice(2, 4)
        .map((q) => {
          if (isQExpanded(q.q)) {
            return `<th colspan="4" class="center nep-quarter-group nep-q-header expanded" data-toggle-q="${q.q}" title="Click to hide Q${q.q} months">Q${q.q} <span class="q-toggle-pill">Hide Months ▴</span></th>`;
          }
          return `<th rowspan="2" class="right nep-quarter-group nep-q-header collapsed" data-toggle-q="${q.q}" title="Click to show Q${q.q} months">Q${q.q} <span class="q-toggle-pill">+ Months ▾</span></th>`;
        })
        .join('')}
              ${nepExpandedAccompSems ? `<th rowspan="2" class="center nep-sem-accomp-th nep-sem2-accomp-th" title="2nd Semester Accomplishment (Q3 + Q4)">2nd Sem Accomp</th>` : ''}
            </tr>
            <tr>
              ${quartersConfig
        .map((q) => {
          if (!isQExpanded(q.q)) return '';
          return `
                    <th class="right nep-month-header">${q.months[0].label}</th>
                    <th class="right nep-month-header">${q.months[1].label}</th>
                    <th class="right nep-month-header">${q.months[2].label}</th>
                    <th class="right nep-q-subtotal-header">Q${q.q} Total</th>
                  `;
        })
        .join('')}
            </tr>
            `
    }
          </thead>
          <tbody>
            ${displayRows
      .map((r) => {
        const isMsExpanded = nepShowProvinces
          ? nepExpandedMilestones[r.key] !== false
          : Boolean(nepExpandedMilestones[r.key]);
        let provEntries = Object.values(r.provinceBreakdown || {});
        if (provEntries.length < DEFAULT_CF_PROVINCES.length) {
          const existingMap = new Map(provEntries.map((p) => [p.code, p]));
          provEntries = DEFAULT_CF_PROVINCES.map((defP) => {
            if (existingMap.has(defP.code)) return existingMap.get(defP.code);
            return {
              code: defP.code,
              name: defP.name,
              count: 0,
              areaHas: 0,
              targetCount: 0,
              targetAreaHas: 0,
              hasAccomp: false,
              q1: { count: 0, areaHas: 0 },
              q2: { count: 0, areaHas: 0 },
              q3: { count: 0, areaHas: 0 },
              q4: { count: 0, areaHas: 0 }
            };
          });
        }
        // In Target Summary, always display all provinces so provincial and regional users can view all provinces
        const zeroList = (r.zeroAccompProvinces || []);

        return `
              <tr class="nep-milestone-main-row ${isMsExpanded ? 'nep-expanded-row' : ''}">
                <td class="sticky-col-province">
                  <button
                    type="button"
                    class="nep-milestone-link"
                    data-open-optool-tab="${esc(r.sourceTab)}"
                    title="Open ${esc(r.label)} in Optool Support List"
                  >
                    ${esc(r.label)}
                  </button>
                  <div class="nep-sub-metric">${esc(r.sourceTab)}</div>
                  <div class="nep-prov-toggle-wrap">
                    <button
                      type="button"
                      class="btn btn-xs nep-prov-toggle-btn ${isMsExpanded ? 'expanded' : 'collapsed'}"
                      data-toggle-prov-milestone="${esc(r.key)}"
                      title="${isMsExpanded ? 'Click (-) to hide provinces for ' + esc(r.label) : 'Click (+) to show provinces for ' + esc(r.label)}"
                      aria-label="${isMsExpanded ? 'Hide provinces for ' + esc(r.label) : 'Show provinces for ' + esc(r.label)}"
                    >
                      <span class="prov-sign-box">${isMsExpanded ? '−' : '+'}</span>
                      <span class="prov-btn-label">${isMsExpanded ? 'Hide Provinces' : 'Provinces'}</span>
                    </button>
                  </div>
                </td>
                ${renderTargetCells(r)}
                ${renderQuarterCells(r, 1)}
                ${renderQuarterCells(r, 2)}
                ${nepExpandedAccompSems ? renderSemAccompCell(r, 1) : ''}
                ${renderQuarterCells(r, 3)}
                ${renderQuarterCells(r, 4)}
                ${nepExpandedAccompSems ? renderSemAccompCell(r, 2) : ''}
                <td class="right">
                  ${formatNepMetricCell(r.total?.count || 0, r.total?.areaHas || 0, nepMetricMode)}
                  ${r.undated?.count > 0
            ? `<div class="nep-undated-note" title="Records without a reported month or completion date">${r.undated.count.toLocaleString('en-US')} undated</div>`
            : ''
          }
                </td>
                <td class="right">${formatNepRateCell(r.rateCountPct, r.rateAreaPct, nepMetricMode)}</td>
                <td class="right">${formatNepVarianceCell(r.varianceCount, r.varianceAreaHas, nepMetricMode)}</td>
              </tr>
              ${isMsExpanded
            ? `
                ${provEntries
              .map(
                (pd) => `
                <tr class="nep-prov-subrow ${pd.hasAccomp ? 'has-accomp' : 'no-accomp'}">
                  <td class="nep-prov-subcell sticky-col-province">
                    <div class="nep-prov-indent">
                      <span class="nep-prov-tree">└─</span>
                      <strong class="nep-prov-code-tag">${esc(pd.code)}</strong>
                      <span class="nep-prov-name-text">${esc(pd.name)}</span>
                      ${activeProvince !== 'ALL' && pd.code === activeProvince
                    ? `<span class="badge badge-blue badge-xs" style="font-weight:700;">Filtered Scope</span>`
                    : ''}
                      ${pd.hasAccomp
                    ? `<span class="badge badge-green badge-xs">Active</span>`
                    : `<span class="badge badge-danger badge-xs nep-zero-status">No Accomp (0)</span>`
                  }
                    </div>
                  </td>
                  ${renderTargetCells(pd)}
                  ${renderQuarterCells(pd, 1)}
                  ${renderQuarterCells(pd, 2)}
                  ${nepExpandedAccompSems ? renderSemAccompCell(pd, 1) : ''}
                  ${renderQuarterCells(pd, 3)}
                  ${renderQuarterCells(pd, 4)}
                  ${nepExpandedAccompSems ? renderSemAccompCell(pd, 2) : ''}
                  <td class="right font-semibold">${formatNepMetricCell(pd.count, pd.areaHas, nepMetricMode)}</td>
                  <td class="right">${formatNepRateCell(pd.rateCountPct, pd.rateAreaPct, nepMetricMode)}</td>
                  <td class="right">${formatNepVarianceCell(pd.varianceCount, pd.varianceAreaHas, nepMetricMode)}</td>
                </tr>
              `
              )
              .join('')}
                <tr class="nep-prov-subrow-footer">
                  <td colspan="${totalTableCols}" class="nep-prov-footer-cell">
                    <button
                      type="button"
                      class="btn btn-xs nep-prov-footer-btn"
                      data-toggle-prov-milestone="${esc(r.key)}"
                      title="Hide provinces for ${esc(r.label)}"
                    >
                      <span class="prov-sign-box">−</span> <span>Hide ${esc(r.label)} Provinces</span>
                    </button>
                  </td>
                </tr>
              `
            : ''
          }
            `;
      })
      .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderProvincialNepSheetSection(ctx) {
  const { analytics, schemas, provinceScope, currentUser, nepMilestoneFilter = 'overall' } = ctx;
  const activeMilestone = String(nepMilestoneFilter || 'overall');
  const milestoneOptions = schemas?.nepMilestoneOptions || [
    { key: 'overall', label: 'Overall NEP (All Milestones)' },
    { key: 'cf_doc', label: 'CF Documentation' },
    { key: 'land_survey', label: 'Land Survey' },
    { key: 'land_valuation', label: 'Land Valuation' },
    { key: 'ep_cloa_registration', label: 'EP CLOA Registration' },
    { key: 'ep_cloa_distribution', label: 'EP CLOA Distribution' },
    { key: 'installation', label: 'Installation' },
    { key: 'leasehold', label: 'Leasehold' }
  ];
  const activeMilestoneObj = milestoneOptions.find((m) => m.key === activeMilestone) || milestoneOptions[0];
  const milestoneLabel = activeMilestoneObj.label;

  const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  let rows = [];
  if (activeMilestone === 'overall') {
    rows = analytics.nepProvinceBreakdown || [];
  } else {
    const selectedYear = ctx.nepYearFilter || ctx.filters?.milestoneYear || ctx.filters?.year;
    const yearMsMap = selectedYear && selectedYear !== 'ALL'
      ? (state?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone] || analytics?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone])
      : null;
    const msMap = yearMsMap ||
                  (analytics?.nepMilestoneList && analytics.nepMilestoneList[activeMilestone]) ||
                  (state?.nepMilestoneList && state.nepMilestoneList[activeMilestone]) || {};
    rows = provNodes.map((n) => {
      const item = msMap[n.code] || { lhs: 0, area: 0, arbs: 0, year: 2026 };
      return {
        code: n.code,
        jurisdiction: n.jurisdiction,
        provinceName: n.provinceName,
        lhs: item.lhs || 0,
        sem1Lhs: item.sem1Lhs,
        sem2Lhs: item.sem2Lhs,
        area: item.area || 0,
        sem1Area: item.sem1Area,
        sem2Area: item.sem2Area,
        arbs: item.arbs || 0,
        year: item.year || 2026
      };
    });
  }
  if (provinceScope) {
    rows = rows.filter((r) => r.code === provinceScope.code);
  }

  const totals = {
    lhs: rows.reduce((s, r) => s + (Number(r.lhs) || 0), 0),
    area: Number(rows.reduce((s, r) => s + (Number(r.area) || 0), 0).toFixed(4)),
    arbs: rows.reduce((s, r) => s + (Number(r.arbs) || 0), 0)
  };
  const hubUrl = (schemas?.registry || []).find((n) => n.code === 'HUB')?.url || '';
  const canEditNepSheet = currentUser ? currentUser.role === 'admin' : !provinceScope;

  return `
    <div class="panel" style="margin-bottom: 18px;">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Regional Hub NEP Sheet — ${esc(milestoneLabel)} (Per Province)</h3>
          <p class="panel-subtitle">${provinceScope
      ? `Provincial NEP Sheet allocation for ${esc(provinceScope.provinceName)} (${esc(milestoneLabel)}) (read-only)`
      : `Region VIII Hub NEP tab — LHS, AREA (HAS), ARBs, and Year for ${esc(milestoneLabel)} across all 6 provinces`
    }</p>
        </div>
        <div class="panel-actions">
          ${hubUrl
      ? `<a href="${esc(hubUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open NEP Sheet ↗</a>`
      : ''
    }
          ${canEditNepSheet
      ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-sync-nep-sheet">Sync Hub NEP Sheet</button>
                 <button type="button" class="btn btn-primary btn-sm" id="btn-edit-nep-sheet" data-milestone="${esc(activeMilestone)}">Edit NEP Sheet</button>`
      : ''
    }
        </div>
      </div>
      <div class="table-wrap">
        <table class="nep-sheet-table nep-targets-table">
          <thead>
            <tr>
              <th rowspan="2" class="sticky-col-province nep-th-rowspan" style="vertical-align:middle;">Province</th>
              <th colspan="3" class="center nep-th-nep-group" style="background:#0a361d;color:#ffffff;font-size:12px;font-weight:800;letter-spacing:0.05em;text-transform:uppercase;border-bottom:1px solid rgba(255,255,255,0.2);padding:8px 10px;">
                <span style="display:inline-flex;align-items:center;justify-content:center;gap:6px;">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  NEP Targets (${esc(milestoneLabel)})
                </span>
              </th>
              <th rowspan="2" class="center nep-th-rowspan" style="vertical-align:middle;">Target Year</th>
            </tr>
            <tr>
              <th class="right" style="width:130px;">NEP Target (LHS)</th>
              <th class="right" style="width:165px;">NEP Target Area (HAS)</th>
              <th class="right" style="width:130px;">NEP Target (ARBs)</th>
            </tr>
          </thead>
          <tbody>
            ${rows
      .map(
        (r) => `
              <tr>
                <td class="sticky-col-province">
                  <strong>${esc(r.provinceName)}</strong>
                  <div class="nep-sub-metric">${esc(r.code)}</div>
                </td>
                <td class="right" style="font-weight:600;">
                  <div>${(Number(r.lhs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">LHS</span></div>
                  ${r.sem1Lhs !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);">1st: ${r.sem1Lhs} • 2nd: ${r.sem2Lhs ?? Math.max(0, (r.lhs || 0) - r.sem1Lhs)}</div>` : ''}
                </td>
                <td class="right" style="font-weight:700;color:var(--dar-green-dark);">
                  <div>${fmtArea(r.area || 0)} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">HAS</span></div>
                  ${r.sem1Area !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);font-weight:normal;">1st: ${fmtArea(r.sem1Area)} • 2nd: ${fmtArea(r.sem2Area ?? Math.max(0, (r.area || 0) - r.sem1Area))}</div>` : ''}
                </td>
                <td class="right" style="font-weight:600;">
                  <div>${(Number(r.arbs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">ARBs</span></div>
                  ${r.sem1Arbs !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);">1st: ${r.sem1Arbs} • 2nd: ${r.sem2Arbs ?? Math.max(0, (r.arbs || 0) - r.sem1Arbs)}</div>` : ''}
                </td>
                <td class="center"><span class="badge badge-gray" style="font-weight:700;">${esc(String(r.year || 2026))}</span></td>
              </tr>
            `
      )
      .join('')}
            ${rows.length > 1
      ? `
              <tr style="font-weight:700;background:var(--surface-alt, #f8faf9);border-top:2px solid var(--border);">
                <td class="sticky-col-province">Region VIII Total</td>
                <td class="right">${(Number(totals.lhs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">LHS</span></td>
                <td class="right" style="color:var(--dar-green-dark);">${fmtArea(totals.area || 0)} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">HAS</span></td>
                <td class="right">${(Number(totals.arbs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">ARBs</span></td>
                <td class="center">-</td>
              </tr>
            `
      : ''
    }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderProvincialAllocationSection(ctx, {
  milestoneKey = 'overall',
  milestoneLabel = 'Overall NEP (All Milestones)',
  yearFilter = 'ALL',
  panelId = 'panel-nep-provincial',
  customTitle = '',
  customSubtitle = ''
} = {}) {
  const {
    analytics = {},
    state = {},
    currentUser,
    provinceScope,
    nepDisplayMode = 'table',
    nepColVisibility = { lhs: true, area: true, arbs: true },
    schemas
  } = ctx;

  const activeMilestone = String(milestoneKey || 'overall');
  const label = milestoneLabel || (activeMilestone === 'overall' ? 'Overall NEP (All Milestones)' : activeMilestone);

  const regProvNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  const provNodes = regProvNodes.length > 0 ? regProvNodes : [
    { code: 'BIL', provinceName: 'Biliran', jurisdiction: 'Biliran', role: 'Provincial Node' },
    { code: 'ESA', provinceName: 'Eastern Samar', jurisdiction: 'Eastern Samar', role: 'Provincial Node' },
    { code: 'LEY', provinceName: 'Leyte', jurisdiction: 'Leyte', role: 'Provincial Node' },
    { code: 'NSA', provinceName: 'Northern Samar', jurisdiction: 'Northern Samar', role: 'Provincial Node' },
    { code: 'SAM', provinceName: 'Samar (Western Samar)', jurisdiction: 'Samar', role: 'Provincial Node' },
    { code: 'SLE', provinceName: 'Southern Leyte', jurisdiction: 'Southern Leyte', role: 'Provincial Node' }
  ];

  const selectedYear = yearFilter !== 'ALL' && yearFilter ? Number(yearFilter) : null;
  let rawRows = [];
  if (activeMilestone === 'overall') {
    const yearProvMap = selectedYear
      ? (state?.nepProvinceListByYear?.[selectedYear] || analytics?.nepProvinceListByYear?.[selectedYear])
      : null;
    if (yearProvMap) {
      rawRows = provNodes.map((n) => {
        const item = yearProvMap[n.code] || { lhs: 0, area: 0, arbs: 0, year: selectedYear };
        return {
          code: n.code,
          jurisdiction: n.jurisdiction || n.provinceName || n.code,
          provinceName: n.provinceName || n.jurisdiction || n.code,
          lhs: item.lhs || 0,
          sem1Lhs: item.sem1Lhs,
          sem2Lhs: item.sem2Lhs,
          area: item.area || 0,
          sem1Area: item.sem1Area,
          sem2Area: item.sem2Area,
          arbs: item.arbs || 0,
          sem1Arbs: item.sem1Arbs,
          sem2Arbs: item.sem2Arbs,
          year: item.year || selectedYear
        };
      });
    } else {
      rawRows = analytics?.nepProvinceBreakdown || [];
    }
  } else {
    const yearMsMap = selectedYear
      ? (state?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone] || analytics?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone])
      : null;
    const msMap = selectedYear
      ? (yearMsMap || {})
      : ((analytics?.nepMilestoneList && analytics.nepMilestoneList[activeMilestone]) ||
         (state?.nepMilestoneList && state.nepMilestoneList[activeMilestone]) || {});
    rawRows = provNodes.map((n) => {
      const item = msMap[n.code] || { lhs: 0, area: 0, arbs: 0, year: selectedYear || 2026 };
      return {
        code: n.code,
        jurisdiction: n.jurisdiction || n.provinceName || n.code,
        provinceName: n.provinceName || n.jurisdiction || n.code,
        lhs: item.lhs || 0,
        sem1Lhs: item.sem1Lhs,
        sem2Lhs: item.sem2Lhs,
        area: item.area || 0,
        sem1Area: item.sem1Area,
        sem2Area: item.sem2Area,
        arbs: item.arbs || 0,
        sem1Arbs: item.sem1Arbs,
        sem2Arbs: item.sem2Arbs,
        year: item.year || selectedYear || 2026
      };
    });
  }
  if (provinceScope) {
    rawRows = rawRows.filter((r) => r.code === provinceScope.code);
  }

  const canEditNep = currentUser ? (currentUser.role === 'admin' || currentUser.role === 'staff' || !provinceScope) : true;

  const availableYearsSet = new Set(rawRows.map((r) => r.year).filter(Boolean));
  availableYearsSet.add(new Date().getFullYear());
  if (state?.nepMilestoneListByYear) {
    for (const yr of Object.keys(state.nepMilestoneListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (state?.nepProvinceListByYear) {
    for (const yr of Object.keys(state.nepProvinceListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (analytics?.nepMilestoneListByYear) {
    for (const yr of Object.keys(analytics.nepMilestoneListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (analytics?.nepProvinceListByYear) {
    for (const yr of Object.keys(analytics.nepProvinceListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  for (const r of analytics?.nepProvinceBreakdown || []) {
    const yr = Math.round(Number(r?.year) || 0);
    if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
  }
  for (const msMap of Object.values(analytics?.nepMilestoneList || state?.nepMilestoneList || {})) {
    if (msMap && typeof msMap === 'object') {
      for (const r of Object.values(msMap)) {
        const yr = Math.round(Number(r?.year) || 0);
        if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
      }
    }
  }
  for (const yr of analytics?.availableMilestoneYears || []) {
    if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);

  const activeFilter = String(yearFilter || 'ALL');
  const filteredRows =
    activeFilter === 'ALL'
      ? rawRows
      : rawRows.filter((r) => String(r.year || 2026) === activeFilter);

  const totals = {
    lhs: filteredRows.reduce((s, r) => s + (Number(r.lhs) || 0), 0),
    area: Number(filteredRows.reduce((s, r) => s + (Number(r.area) || 0), 0).toFixed(4)),
    arbs: filteredRows.reduce((s, r) => s + (Number(r.arbs) || 0), 0)
  };

  const activeMetricCols = (nepColVisibility.lhs ? 1 : 0) + (nepColVisibility.area ? 1 : 0) + (nepColVisibility.arbs ? 1 : 0);
  const visibleColCount = 1 + (activeMetricCols || 1) + 1 + (canEditNep ? 1 : 0);
  const yearText = activeFilter === 'ALL' ? (availableYears.join(', ') || 'All Years') : activeFilter;

  const titleText = customTitle || (nepDisplayMode === 'cards' ? 'Provincial Allocation Cards' : 'Provincial Allocation Table');
  const subtitleText = customSubtitle || `Per-province breakdown displaying LHS, AREA (HAS), ARBs, and Target Year for <strong>${esc(label)}</strong>`;

  return `
    <div class="panel" id="${esc(panelId)}" style="margin-bottom: 22px;">
      <div class="panel-header" style="flex-wrap:wrap;gap:12px;">
        <div>
          <h3 class="panel-title">${titleText}</h3>
          <p class="panel-subtitle">${subtitleText}</p>
        </div>
        <div class="panel-actions" style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <!-- View Switcher Pills -->
          <div class="nep-metric-pills" role="group" aria-label="Provincial Allocation View Mode">
            <button type="button" class="btn btn-sm ${nepDisplayMode !== 'cards' ? 'btn-primary' : 'btn-secondary'}" data-nep-mode="table" title="Table View">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;vertical-align:-2px;"><path d="M3 3h18v18H3z"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/></svg>
              Table View
            </button>
            <button type="button" class="btn btn-sm ${nepDisplayMode === 'cards' ? 'btn-primary' : 'btn-secondary'}" data-nep-mode="cards" title="Card View">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;vertical-align:-2px;"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
              Card View
            </button>
          </div>

          <!-- Column Hide / Unhide Pills for LHS, AREA, ARBs -->
          <div class="nep-metric-pills nep-column-toggles" role="group" aria-label="Toggle Metric Columns" style="display:flex;align-items:center;gap:4px;background:var(--surface);padding:3px 6px;border-radius:6px;border:1px solid var(--border);">
            <span style="font-size:11.5px;font-weight:700;color:var(--text-muted);margin-right:2px;">Columns:</span>
            <button type="button" class="btn btn-xs ${nepColVisibility.lhs ? 'btn-primary' : 'btn-secondary'}" data-toggle-nep-col="lhs" title="${nepColVisibility.lhs ? 'Click to hide LHS' : 'Click to show LHS'}">
              ${nepColVisibility.lhs ? '✓ LHS' : '+ LHS'}
            </button>
            <button type="button" class="btn btn-xs ${nepColVisibility.area ? 'btn-primary' : 'btn-secondary'}" data-toggle-nep-col="area" title="${nepColVisibility.area ? 'Click to hide AREA' : 'Click to show AREA'}">
              ${nepColVisibility.area ? '✓ AREA' : '+ AREA'}
            </button>
            <button type="button" class="btn btn-xs ${nepColVisibility.arbs ? 'btn-primary' : 'btn-secondary'}" data-toggle-nep-col="arbs" title="${nepColVisibility.arbs ? 'Click to hide ARBs' : 'Click to show ARBs'}">
              ${nepColVisibility.arbs ? '✓ ARBs' : '+ ARBs'}
            </button>
          </div>

          ${canEditNep ? `
            <button type="button" class="btn btn-primary btn-sm btn-card-edit-nep" id="btn-card-edit-nep" data-milestone="${esc(activeMilestone)}" style="font-weight:700;" title="Put Data or Edit Figures for ${esc(label)}">
              <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;vertical-align:-2px;"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
              Put Data / Edit Figures
            </button>
          ` : ''}

          <button type="button" class="btn btn-secondary btn-sm btn-fullscreen" id="btn-fullscreen-${esc(panelId)}" title="Full Screen Table">
            <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
          </button>
        </div>
      </div>

      ${nepDisplayMode === 'cards'
      ? `
        <div class="grid-3 nep-province-cards-grid" style="padding:16px;">
          ${filteredRows
        .map(
          (r) => `
            <div class="nep-province-card">
              <div class="nep-province-card-header">
                <div class="nep-province-name">${esc(r.provinceName)}</div>
                <span class="nep-province-code">${esc(r.code)}</span>
              </div>
              <div class="nep-stats-row">
                ${nepColVisibility.lhs ? `
                <div class="nep-stat-box">
                  <span class="nep-stat-label">NEP Target (LHS)</span>
                  <span class="nep-stat-val">${(Number(r.lhs) || 0).toLocaleString('en-US')}</span>
                  ${r.sem1Lhs !== undefined ? `<span style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">1st: ${r.sem1Lhs} • 2nd: ${r.sem2Lhs ?? Math.max(0, (r.lhs || 0) - r.sem1Lhs)}</span>` : ''}
                </div>` : ''}
                ${nepColVisibility.area ? `
                <div class="nep-stat-box">
                  <span class="nep-stat-label">NEP Target Area (HAS)</span>
                  <span class="nep-stat-val">${fmtArea(r.area || 0)}</span>
                  ${r.sem1Area !== undefined ? `<span style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">1st: ${fmtArea(r.sem1Area)} • 2nd: ${fmtArea(r.sem2Area ?? Math.max(0, (r.area || 0) - r.sem1Area))}</span>` : ''}
                </div>` : ''}
                ${nepColVisibility.arbs ? `
                <div class="nep-stat-box">
                  <span class="nep-stat-label">NEP Target (ARBs)</span>
                  <span class="nep-stat-val">${(Number(r.arbs) || 0).toLocaleString('en-US')}</span>
                  ${r.sem1Arbs !== undefined ? `<span style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">1st: ${r.sem1Arbs} • 2nd: ${r.sem2Arbs ?? Math.max(0, (r.arbs || 0) - r.sem1Arbs)}</span>` : ''}
                </div>` : ''}
              </div>
              <div class="nep-card-footer">
                <span>Target Year: <strong>${esc(String(r.year || 2026))}</strong></span>
                ${canEditNep
              ? `<div style="display:flex;align-items:center;gap:4px;">
                   <button type="button" class="btn ${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'btn-ghost' : 'btn-primary'} btn-sm btn-edit-single-nep" data-prov="${esc(r.code)}" data-milestone="${esc(activeMilestone)}" data-year="${esc(String(r.year || 2026))}" style="padding:2px 8px;font-size:11.5px;font-weight:700;${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'color:var(--dar-green-dark);' : ''}">
                     ${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'Edit' : '+ Add'}
                   </button>
                   ${((r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0) ? `
                     <button type="button" class="btn btn-secondary btn-sm btn-del-single-nep" data-prov="${esc(r.code)}" data-milestone="${esc(activeMilestone)}" data-year="${esc(String(r.year || 2026))}" title="Delete this NEP target" style="padding:2px 6px;font-size:11.5px;color:#dc2626;border-color:#fca5a5;">
                       🗑
                     </button>
                   ` : ''}
                 </div>`
              : '<span class="badge badge-gray">Read-Only</span>'
            }
              </div>
            </div>
          `
        )
        .join('')}
        </div>
      `
      : `
        <div class="table-wrap nep-prov-table-wrap">
          <table class="nep-sheet-table nep-targets-table">
            <thead>
              <tr>
                <th class="sticky-col-province">Province</th>
                ${activeMetricCols === 0 ? '<th class="center" style="font-size:11px;font-weight:600;color:var(--text-muted);">(No Metric Selected)</th>' : ''}
                ${nepColVisibility.lhs ? '<th class="right" style="width:140px;">LHS</th>' : ''}
                ${nepColVisibility.area ? '<th class="right" style="width:170px;">AREA (HAS)</th>' : ''}
                ${nepColVisibility.arbs ? '<th class="right" style="width:140px;">ARBs</th>' : ''}
                <th class="center" style="width:130px;">Target Year</th>
                ${canEditNep ? '<th class="center" style="width:130px;">Action</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${filteredRows.length === 0 ? `
                <tr>
                  <td colspan="${visibleColCount}" class="center" style="padding:28px 16px;color:var(--text-muted);">
                    <div>No provincial records found for ${esc(label)}. Click <strong>Put Data / Edit Figures</strong> to set targets.</div>
                    ${canEditNep ? `<button type="button" class="btn btn-primary btn-sm btn-card-edit-nep" data-milestone="${esc(activeMilestone)}" style="margin-top:10px;font-weight:700;">+ Add Target</button>` : ''}
                  </td>
                </tr>
              ` : filteredRows
        .map(
          (r) => `
                <tr>
                  <td class="sticky-col-province">
                    <strong>${esc(r.provinceName)}</strong>
                    <div class="nep-sub-metric">${esc(r.code)}</div>
                  </td>
                  ${activeMetricCols === 0 ? '<td class="center" style="color:var(--text-muted);font-size:11px;">—</td>' : ''}
                  ${nepColVisibility.lhs ? `
                  <td class="right" style="font-weight:600;">
                    <div>${(Number(r.lhs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">LHS</span></div>
                    ${r.sem1Lhs !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);">1st: ${r.sem1Lhs} • 2nd: ${r.sem2Lhs ?? Math.max(0, (r.lhs || 0) - r.sem1Lhs)}</div>` : ''}
                  </td>` : ''}
                  ${nepColVisibility.area ? `
                  <td class="right" style="font-weight:700;color:var(--dar-green-dark);">
                    <div>${fmtArea(r.area || 0)} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">HAS</span></div>
                    ${r.sem1Area !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);font-weight:normal;">1st: ${fmtArea(r.sem1Area)} • 2nd: ${fmtArea(r.sem2Area ?? Math.max(0, (r.area || 0) - r.sem1Area))}</div>` : ''}
                  </td>` : ''}
                  ${nepColVisibility.arbs ? `
                  <td class="right" style="font-weight:600;">
                    <div>${(Number(r.arbs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:500;color:var(--text-muted);">ARBs</span></div>
                    ${r.sem1Arbs !== undefined ? `<div class="nep-sub-metric" style="font-size:11px;color:var(--text-muted);">1st: ${r.sem1Arbs} • 2nd: ${r.sem2Arbs ?? Math.max(0, (r.arbs || 0) - r.sem1Arbs)}</div>` : ''}
                  </td>` : ''}
                  <td class="center"><span class="badge badge-gray" style="font-weight:700;">${esc(String(r.year || 2026))}</span></td>
                  ${canEditNep
              ? `<td class="center">
                   <div style="display:flex;align-items:center;justify-content:center;gap:6px;">
                     <button type="button" class="btn ${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'btn-ghost' : 'btn-primary'} btn-sm btn-edit-single-nep" data-prov="${esc(r.code)}" data-milestone="${esc(activeMilestone)}" data-year="${esc(String(r.year || 2026))}" style="padding:3px 8px;font-size:11.5px;font-weight:700;${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'color:var(--dar-green-dark);' : ''}">
                       ${(r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0 ? 'Edit' : '+ Add'}
                     </button>
                     ${((r.area || 0) > 0 || (r.lhs || 0) > 0 || (r.arbs || 0) > 0) ? `
                       <button type="button" class="btn btn-secondary btn-sm btn-del-single-nep" data-prov="${esc(r.code)}" data-milestone="${esc(activeMilestone)}" data-year="${esc(String(r.year || 2026))}" title="Delete this NEP target" style="padding:3px 7px;font-size:11.5px;color:#dc2626;border-color:#fca5a5;">
                         🗑
                       </button>
                     ` : ''}
                   </div>
                 </td>`
              : ''
            }
                </tr>
              `
        )
        .join('')}
              ${filteredRows.length > 1
        ? `
                <tr style="font-weight:700;background:var(--surface-alt, #f8faf9);border-top:2px solid var(--border);">
                  <td class="sticky-col-province">Region VIII Total</td>
                  ${activeMetricCols === 0 ? '<td class="center" style="color:var(--text-muted);font-size:11px;">—</td>' : ''}
                  ${nepColVisibility.lhs ? `<td class="right">${(Number(totals.lhs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">LHS</span></td>` : ''}
                  ${nepColVisibility.area ? `<td class="right" style="color:var(--dar-green-dark);">${fmtArea(totals.area || 0)} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">HAS</span></td>` : ''}
                  ${nepColVisibility.arbs ? `<td class="right">${(Number(totals.arbs) || 0).toLocaleString('en-US')} <span style="font-size:11px;font-weight:normal;color:var(--text-muted);">ARBs</span></td>` : ''}
                  <td class="center"><span class="badge badge-green" style="font-weight:700;">${esc(yearText)}</span></td>
                  ${canEditNep ? '<td class="center">-</td>' : ''}
                </tr>
              `
        : ''
      }
            </tbody>
          </table>
        </div>
      `
    }
    </div>
  `;
}

export function renderNepView(ctx) {
  const { analytics, state = {}, currentUser, provinceScope, nepYearFilter = 'ALL', nepMilestoneFilter = 'overall', nepDisplayMode = 'table', nepColVisibility = { lhs: true, area: true, arbs: true }, schemas } = ctx;
  const activeMilestone = String(nepMilestoneFilter || 'overall');
  const milestoneOptions = schemas?.nepMilestoneOptions || [
    { key: 'overall', label: 'Overall NEP (All Milestones)' },
    { key: 'cf_doc', label: 'CF Documentation' },
    { key: 'land_survey', label: 'Land Survey' },
    { key: 'land_valuation', label: 'Land Valuation' },
    { key: 'ep_cloa_registration', label: 'EP CLOA Registration' },
    { key: 'ep_cloa_distribution', label: 'EP CLOA Distribution' },
    { key: 'installation', label: 'Installation' },
    { key: 'leasehold', label: 'Leasehold' }
  ];
  const activeMilestoneObj = milestoneOptions.find((m) => m.key === activeMilestone) || milestoneOptions[0];
  const milestoneLabel = activeMilestoneObj.label;

  const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  const selectedYear = nepYearFilter !== 'ALL' && nepYearFilter ? Number(nepYearFilter) : null;
  let rawRows = [];
  if (activeMilestone === 'overall') {
    const yearProvMap = selectedYear
      ? (state?.nepProvinceListByYear?.[selectedYear] || analytics?.nepProvinceListByYear?.[selectedYear])
      : null;
    if (yearProvMap) {
      rawRows = provNodes.map((n) => {
        const item = yearProvMap[n.code] || { lhs: 0, area: 0, arbs: 0, year: selectedYear };
        return {
          code: n.code,
          jurisdiction: n.jurisdiction,
          provinceName: n.provinceName,
          lhs: item.lhs || 0,
          sem1Lhs: item.sem1Lhs,
          sem2Lhs: item.sem2Lhs,
          area: item.area || 0,
          sem1Area: item.sem1Area,
          sem2Area: item.sem2Area,
          arbs: item.arbs || 0,
          sem1Arbs: item.sem1Arbs,
          sem2Arbs: item.sem2Arbs,
          year: item.year || selectedYear
        };
      });
    } else {
      rawRows = analytics.nepProvinceBreakdown || [];
    }
  } else {
    const yearMsMap = selectedYear
      ? (state?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone] || analytics?.nepMilestoneListByYear?.[selectedYear]?.[activeMilestone])
      : null;
    const msMap = selectedYear
      ? (yearMsMap || {})
      : ((analytics.nepMilestoneList && analytics.nepMilestoneList[activeMilestone]) ||
         (state?.nepMilestoneList && state.nepMilestoneList[activeMilestone]) || {});
    rawRows = provNodes.map((n) => {
      const item = msMap[n.code] || { lhs: 0, area: 0, arbs: 0, year: selectedYear || 2026 };
      return {
        code: n.code,
        jurisdiction: n.jurisdiction,
        provinceName: n.provinceName,
        lhs: item.lhs || 0,
        sem1Lhs: item.sem1Lhs,
        sem2Lhs: item.sem2Lhs,
        area: item.area || 0,
        sem1Area: item.sem1Area,
        sem2Area: item.sem2Area,
        arbs: item.arbs || 0,
        sem1Arbs: item.sem1Arbs,
        sem2Arbs: item.sem2Arbs,
        year: item.year || selectedYear || 2026
      };
    });
  }
  if (provinceScope) {
    rawRows = rawRows.filter((r) => r.code === provinceScope.code);
  }

  const hubUrl = (schemas?.registry || []).find((n) => n.code === 'HUB')?.url || '';
  const canEditNep = currentUser ? currentUser.role === 'admin' : !provinceScope;

  const availableYearsSet = new Set(rawRows.map((r) => r.year).filter(Boolean));
  availableYearsSet.add(new Date().getFullYear());
  if (state?.nepMilestoneListByYear) {
    for (const yr of Object.keys(state.nepMilestoneListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (state?.nepProvinceListByYear) {
    for (const yr of Object.keys(state.nepProvinceListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (analytics?.nepMilestoneListByYear) {
    for (const yr of Object.keys(analytics.nepMilestoneListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  if (analytics?.nepProvinceListByYear) {
    for (const yr of Object.keys(analytics.nepProvinceListByYear)) {
      const numYr = Math.round(Number(yr) || 0);
      if (numYr >= 2000 && numYr <= 2099) availableYearsSet.add(numYr);
    }
  }
  for (const r of analytics.nepProvinceBreakdown || []) {
    const yr = Math.round(Number(r?.year) || 0);
    if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
  }
  for (const msMap of Object.values(analytics.nepMilestoneList || {})) {
    if (msMap && typeof msMap === 'object') {
      for (const r of Object.values(msMap)) {
        const yr = Math.round(Number(r?.year) || 0);
        if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
      }
    }
  }
  for (const yr of analytics.availableMilestoneYears || []) {
    if (yr >= 2000 && yr <= 2099) availableYearsSet.add(yr);
  }
  const availableYears = Array.from(availableYearsSet).sort((a, b) => b - a);

  const activeFilter = String(nepYearFilter || 'ALL');
  const filteredRows =
    activeFilter === 'ALL'
      ? rawRows
      : rawRows.filter((r) => String(r.year || 2026) === activeFilter);

  const totals = {
    lhs: filteredRows.reduce((s, r) => s + (Number(r.lhs) || 0), 0),
    area: Number(filteredRows.reduce((s, r) => s + (Number(r.area) || 0), 0).toFixed(4)),
    arbs: filteredRows.reduce((s, r) => s + (Number(r.arbs) || 0), 0)
  };

  const activeMetricCols = (nepColVisibility.lhs ? 1 : 0) + (nepColVisibility.area ? 1 : 0) + (nepColVisibility.arbs ? 1 : 0);
  const visibleColCount = 1 + (activeMetricCols || 1) + 1 + (canEditNep ? 1 : 0);

  const yearText = activeFilter === 'ALL' ? (availableYears.join(', ') || 'All Years') : activeFilter;
  const isNepFiltered = activeMilestone !== 'overall' || (activeFilter !== 'ALL' && activeFilter !== '');

  return `
    <!-- Top Filter & Action Toolbar -->
    <div class="panel" style="margin-bottom: 18px; padding: 12px 16px;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;">
          <!-- Milestone Selector Filter -->
          <div style="display:flex;align-items:center;gap:8px;">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--dar-green);"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
            <span style="font-weight:700;font-size:13px;color:var(--text);">Milestone:</span>
            <select class="form-control nep-filter-select" id="nep-milestone-filter" aria-label="Select NEP Milestone" style="font-weight:700;min-width:210px;">
              ${milestoneOptions
      .map(
        (m) => `<option value="${esc(m.key)}" ${activeMilestone === m.key ? 'selected' : ''}>${esc(m.label)}</option>`
      )
      .join('')}
            </select>
          </div>

          <!-- Target Year Filter -->
          <div style="display:flex;align-items:center;gap:8px;">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--dar-green);"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
            <span style="font-weight:700;font-size:13px;color:var(--text);">Target Year:</span>
            <select class="form-control nep-filter-select" id="nep-year-filter" aria-label="Filter NEP by Year" style="font-weight:700;">
              <option value="ALL" ${activeFilter === 'ALL' ? 'selected' : ''}>All Years</option>
              ${availableYears
      .map(
        (y) => `<option value="${y}" ${String(activeFilter) === String(y) ? 'selected' : ''}>Year ${y}</option>`
      )
      .join('')}
            </select>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-nep-filters" title="Reset filters to Overall NEP and All Years" style="display:inline-flex;align-items:center;gap:5px;font-weight:600;padding:5px 12px;cursor:pointer;${isNepFiltered ? 'border-color:var(--dar-green,#15803d);color:var(--dar-green-dark,#166534);background:rgba(21,128,61,0.08);' : 'opacity:0.75;'}">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            <span>Clear Filter</span>
          </button>
          <span class="badge badge-green">${filteredRows.length} ${filteredRows.length === 1 ? 'Province' : 'Provinces'} Shown</span>
          <span class="badge badge-blue">${esc(milestoneLabel)}</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          ${hubUrl ? `<a href="${esc(hubUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary btn-sm">Open NEP Sheet ↗</a>` : ''}
          <button type="button" class="btn btn-secondary btn-sm" id="btn-sync-nep-sheet">Sync Hub NEP Sheet</button>
          ${canEditNep
      ? `<button type="button" class="btn btn-primary btn-sm" id="btn-edit-nep-sheet" data-milestone="${esc(activeMilestone)}" style="font-weight:700;">
                   <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" style="margin-right:5px;vertical-align:-2px;"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                   + Add NEP Target
                 </button>`
      : ''
    }
        </div>
      </div>
    </div>

    <!-- Top NEP Summary KPIs (Clean Grid-4 Cards) -->
    <section class="grid-4" style="margin-bottom: 22px;">
      <div class="kpi-card">
        <div class="kpi-label">NEP Total Landholdings</div>
        <div class="kpi-primary">${(totals.lhs || 0).toLocaleString('en-US')} LHS</div>
        <div class="kpi-secondary">${esc(milestoneLabel)}</div>
        <div class="kpi-meta">Allocated across 6 provinces (${esc(yearText)})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">NEP Total Area</div>
        <div class="kpi-primary">${fmtArea(totals.area || 0)} HAS</div>
        <div class="kpi-secondary">CARPable Hectares</div>
        <div class="kpi-meta">${esc(milestoneLabel)} (${esc(yearText)})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">NEP Total ARBs</div>
        <div class="kpi-primary">${(totals.arbs || 0).toLocaleString('en-US')} ARBs</div>
        <div class="kpi-secondary">Target Beneficiaries</div>
        <div class="kpi-meta">${esc(milestoneLabel)} (${esc(yearText)})</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Selected Milestone &amp; Year</div>
        <div class="kpi-primary" style="font-size:18px;line-height:1.3;">${esc(milestoneLabel)}</div>
        <div class="kpi-secondary">Target Year: <strong>${esc(yearText)}</strong></div>
        <div class="kpi-meta">${canEditNep ? 'Click "Put NEP Data" to modify' : 'Read-only access'}</div>
      </div>
    </section>

    <!-- Provincial Allocation Section (Table View by Default with View Switcher) -->
    ${renderProvincialAllocationSection(ctx, {
      milestoneKey: activeMilestone,
      milestoneLabel,
      yearFilter: activeFilter,
      panelId: 'panel-nep-provincial'
    })}
  `;
}

export function mapTargetSummaryMilestoneToMarpoKey(msKey) {
  const s = String(msKey || '').trim().toLowerCase();
  if (!s || s === 'all' || s === 'overall') return 'ALL';
  if (s === 'cf_doc' || s === 'cf(doc)' || s === 'cf') return 'CF(DOC)';
  if (s === 'land_survey' || s === 'survey') return 'Survey';
  if (s === 'land_valuation' || s === 'mov') return 'MOV';
  if (s === 'ep_cloa_registration' || s === 'ep_cloa_distribution' || s === 'registrationdistribution') return 'RegistrationDistribution';
  if (s === 'installation') return 'Installation';
  if (s === 'leasehold') return 'Leasehold';
  return 'ALL';
}

export function renderTargetSummaryView(ctx) {
  const effectiveProv = (ctx.execProvinceFilter && ctx.execProvinceFilter !== 'ALL')
    ? ctx.execProvinceFilter
    : ((ctx.filters?.province && ctx.filters.province !== 'ALL') ? ctx.filters.province : 'ALL');
  const effectiveYear = (ctx.filters?.milestoneYear && ctx.filters.milestoneYear !== 'ALL')
    ? String(ctx.filters.milestoneYear).trim()
    : 'ALL';
  const derivedMilestone = (ctx.execMilestoneFilter && ctx.execMilestoneFilter !== 'ALL')
    ? mapTargetSummaryMilestoneToMarpoKey(ctx.execMilestoneFilter)
    : ((ctx.nepMilestoneTableFilter && ctx.nepMilestoneTableFilter !== 'ALL')
      ? mapTargetSummaryMilestoneToMarpoKey(ctx.nepMilestoneTableFilter)
      : 'ALL');
  const effectiveMilestone = (ctx.marpoRankMilestone && ctx.marpoRankMilestone !== 'ALL')
    ? ctx.marpoRankMilestone
    : derivedMilestone;

  return `
    ${renderEmptyWorkspaceCallout(ctx.state)}
    ${renderMilestoneNepSection(ctx)}
    ${renderExecutiveLadDashboard(ctx)}
    <div id="target-summary-marpo-ranking-container">
      ${renderMarpoMilestoneRankingSectionHtml({
    state: ctx.state,
    schemas: ctx.schemas,
    selectedCode: effectiveProv,
    selectedMilestone: effectiveMilestone,
    selectedYear: effectiveYear,
    sortBy: ctx.marpoRankSort || 'area'
  })}
    </div>
  `;
}

export function renderExecutiveLadDashboard(ctx = {}) {
  const {
    analytics = {},
    nepMetricMode = 'both',
    filters = {},
    execMilestoneFilter = 'ALL',
    execProvinceFilter = 'ALL'
  } = ctx;
  const milestones = analytics.milestoneNepBreakdown || [];

  const fmt = (n) => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtInt = (n) => Math.round(Number(n || 0)).toLocaleString('en-US');

  // Authentic reference dataset matching the Executive Dashboard mockup in the reference design
  const refData = {
    totalTarget: 12000,
    totalAccomp: 8400,
    overallRate: 70.00,
    remainingBalance: 3600,
    provinces: [
      { code: 'BIL', name: 'Biliran', target: 1200, accomp: 900, pct: 75.00 },
      { code: 'ESA', name: 'Eastern Samar', target: 1800, accomp: 1260, pct: 70.00 },
      { code: 'LEY', name: 'Leyte', target: 2500, accomp: 1750, pct: 70.00 },
      { code: 'NSA', name: 'Northern Samar', target: 1800, accomp: 1260, pct: 70.00 },
      { code: 'SAM', name: 'Samar', target: 1800, accomp: 1350, pct: 75.00 },
      { code: 'SLE', name: 'Southern Leyte', target: 1900, accomp: 1330, pct: 70.00 }
    ],
    milestones: [
      { key: 'cf_doc', label: 'CF Documentation', target: 1300, accomp: 1200, pct: 92.31, balance: 100, color: '#0284c7', icon: 'cf' },
      { key: 'land_survey', label: 'Land Survey', target: 1800, accomp: 1260, pct: 70.00, balance: 540, color: '#10b981', icon: 'survey' },
      { key: 'land_valuation', label: 'Land Valuation', target: 1800, accomp: 1260, pct: 70.00, balance: 540, color: '#f59e0b', icon: 'val' },
      { key: 'ep_cloa_registration', label: 'EP CLOA Registration', target: 1500, accomp: 1050, pct: 70.00, balance: 450, color: '#8b5cf6', icon: 'reg' },
      { key: 'ep_cloa_distribution', label: 'EP CLOA Distribution', target: 1800, accomp: 1260, pct: 70.00, balance: 540, color: '#06b6d4', icon: 'dist' },
      { key: 'leasehold', label: 'Leasehold', target: 1800, accomp: 1260, pct: 70.00, balance: 540, color: '#059669', icon: 'lease' },
      { key: 'installation', label: 'Installation', target: 1800, accomp: 1260, pct: 70.00, balance: 540, color: '#1d4ed8', icon: 'inst' }
    ]
  };

  // Provinces list
  const provCodes = [
    { code: 'BIL', name: 'Biliran' },
    { code: 'ESA', name: 'Eastern Samar' },
    { code: 'LEY', name: 'Leyte' },
    { code: 'NSA', name: 'Northern Samar' },
    { code: 'SAM', name: 'Samar' },
    { code: 'SLE', name: 'Southern Leyte' }
  ];

  // Active filter metadata
  const activeMilestone = refData.milestones.find((m) => m.key === execMilestoneFilter) || null;
  const activeProvince = provCodes.find((p) => p.code === execProvinceFilter) || null;
  const isFiltered = execMilestoneFilter !== 'ALL' || execProvinceFilter !== 'ALL';

  // Determine if live data is populated
  let liveTarget = 0;
  let liveAccomp = 0;
  milestones.forEach((m) => {
    liveTarget += Number(m.nepTargetAreaHas || m.targetAreaHas || 0);
    liveAccomp += Number(m.total?.areaHas || 0);
  });

  const useLive = liveTarget > 0;

  // 1. Provincial breakdown (for bar chart and circular gauges)
  // If a milestone is selected, show provincial metrics for that specific milestone!
  const provData = provCodes.map((p) => {
    if (!useLive) {
      if (execMilestoneFilter !== 'ALL') {
        const refM = refData.milestones.find((rm) => rm.key === execMilestoneFilter) || refData.milestones[0];
        const refP = refData.provinces.find((rp) => rp.code === p.code) || { target: 1000, accomp: 700 };
        const share = refP.target / refData.totalTarget;
        const target = Number((refM.target * share).toFixed(2));
        const accomp = Number((refM.accomp * share).toFixed(2));
        const pct = target > 0 ? Number(((accomp / target) * 100).toFixed(2)) : 0;
        return { code: p.code, name: p.name, target, accomp, pct };
      }
      const refP = refData.provinces.find((rp) => rp.code === p.code);
      return refP || { code: p.code, name: p.name, target: 0, accomp: 0, pct: 0 };
    }

    if (execMilestoneFilter !== 'ALL') {
      const liveM = milestones.find((m) => m.key === execMilestoneFilter);
      const pb = liveM?.provinceBreakdown?.[p.code];
      const target = Number(pb?.targetAreaHas || 0);
      const accomp = Number(pb?.areaHas || 0);
      const pct = target > 0 ? Number(((accomp / target) * 100).toFixed(2)) : 0;
      return {
        code: p.code,
        name: p.name,
        target: Number(target.toFixed(2)),
        accomp: Number(accomp.toFixed(2)),
        pct
      };
    }

    let pTarget = 0;
    let pAccomp = 0;
    milestones.forEach((m) => {
      const pb = m.provinceBreakdown?.[p.code];
      if (pb) {
        pTarget += Number(pb.targetAreaHas || 0);
        pAccomp += Number(pb.areaHas || 0);
      }
    });
    const pct = pTarget > 0 ? Number(((pAccomp / pTarget) * 100).toFixed(2)) : 0;
    return {
      code: p.code,
      name: p.name,
      target: Number(pTarget.toFixed(2)),
      accomp: Number(pAccomp.toFixed(2)),
      pct
    };
  });

  // 2. Milestones list (for LAD Milestone Summary table)
  // If a province is selected, show milestone metrics for that specific province!
  const msDisplayList = refData.milestones.map((rm) => {
    if (!useLive) {
      if (execProvinceFilter !== 'ALL') {
        const refP = refData.provinces.find((rp) => rp.code === execProvinceFilter) || { target: 1000, accomp: 700 };
        const share = refP.target / refData.totalTarget;
        const target = Number((rm.target * share).toFixed(2));
        const accomp = Number((rm.accomp * share).toFixed(2));
        const pct = target > 0 ? Number(((accomp / target) * 100).toFixed(2)) : 0;
        const bal = Math.max(0, Number((target - accomp).toFixed(2)));
        return { ...rm, target, accomp, pct, balance: bal };
      }
      return rm;
    }

    const liveM = milestones.find((m) => m.key === rm.key);
    if (!liveM) return rm;

    if (execProvinceFilter !== 'ALL') {
      const pb = liveM.provinceBreakdown?.[execProvinceFilter];
      const t = Number(pb?.targetAreaHas || 0);
      const a = Number(pb?.areaHas || 0);
      const pct = t > 0 ? Number(((a / t) * 100).toFixed(2)) : 0;
      const bal = Math.max(0, Number((t - a).toFixed(2)));
      return {
        ...rm,
        label: liveM.label || rm.label,
        target: Number(t.toFixed(2)),
        accomp: Number(a.toFixed(2)),
        pct,
        balance: bal
      };
    }

    const t = Number(liveM.nepTargetAreaHas || liveM.targetAreaHas || 0);
    const a = Number(liveM.total?.areaHas || 0);
    const pct = t > 0 ? Number(((a / t) * 100).toFixed(2)) : 0;
    const bal = Math.max(0, Number((t - a).toFixed(2)));
    return {
      ...rm,
      label: liveM.label || rm.label,
      target: Number(t.toFixed(2)),
      accomp: Number(a.toFixed(2)),
      pct,
      balance: bal
    };
  });

  // 3. Top KPI Cards calculations (dynamically reflects milestone / province selection)
  let totalTarget = 0;
  let totalAccomp = 0;

  if (execMilestoneFilter !== 'ALL' && execProvinceFilter !== 'ALL') {
    const selMs = msDisplayList.find((m) => m.key === execMilestoneFilter);
    totalTarget = selMs ? selMs.target : 0;
    totalAccomp = selMs ? selMs.accomp : 0;
  } else if (execMilestoneFilter !== 'ALL') {
    const selMs = msDisplayList.find((m) => m.key === execMilestoneFilter);
    totalTarget = selMs ? selMs.target : 0;
    totalAccomp = selMs ? selMs.accomp : 0;
  } else if (execProvinceFilter !== 'ALL') {
    const selP = provData.find((p) => p.code === execProvinceFilter);
    totalTarget = selP ? selP.target : 0;
    totalAccomp = selP ? selP.accomp : 0;
  } else {
    totalTarget = useLive ? liveTarget : refData.totalTarget;
    totalAccomp = useLive ? liveAccomp : refData.totalAccomp;
  }

  const overallRate = totalTarget > 0 ? Number(((totalAccomp / totalTarget) * 100).toFixed(2)) : 0;
  const remainingBalance = Math.max(0, Number((totalTarget - totalAccomp).toFixed(2)));

  // KPI card dynamic labels
  let kpiTargetTitle = 'Regional Target';
  let kpiAccompTitle = 'Regional Accomplishment';
  let kpiSub = '(All Milestones)';

  if (execMilestoneFilter !== 'ALL' && execProvinceFilter !== 'ALL') {
    kpiTargetTitle = `${activeProvince?.name || 'Provincial'} Target`;
    kpiAccompTitle = `${activeProvince?.name || 'Provincial'} Accomp.`;
    kpiSub = `(${activeProvince?.name || execProvinceFilter} • ${activeMilestone?.label || execMilestoneFilter})`;
  } else if (execMilestoneFilter !== 'ALL') {
    kpiTargetTitle = 'Milestone Target';
    kpiAccompTitle = 'Milestone Accomp.';
    kpiSub = `(${activeMilestone?.label || execMilestoneFilter})`;
  } else if (execProvinceFilter !== 'ALL') {
    kpiTargetTitle = `${activeProvince?.name || 'Provincial'} Target`;
    kpiAccompTitle = `${activeProvince?.name || 'Provincial'} Accomp.`;
    kpiSub = `(${activeProvince?.name || execProvinceFilter} • All Milestones)`;
  }

  // Icon helper
  const renderMsIcon = (iconType) => {
    switch (iconType) {
      case 'cf':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
      case 'survey':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="5" r="3"/><path d="M12 8v4M6 21l6-9 6 9M9 16h6"/></svg>`;
      case 'val':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="16" y2="14"/><line x1="8" y1="18" x2="16" y2="18"/></svg>`;
      case 'reg':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><circle cx="11" cy="14" r="3"/><path d="M13.5 16.5L16 21l-2.5-.5L11 21l1-3.5"/></svg>`;
      case 'dist':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>`;
      case 'lease':
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
      case 'inst':
      default:
        return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>`;
    }
  };

  // Bar Chart calculations
  const rawMax = Math.max(10, ...provData.map((p) => Math.max(p.target, p.accomp)));
  const step = rawMax > 2000 ? 500 : (rawMax > 1000 ? 250 : (rawMax > 500 ? 100 : (rawMax > 100 ? 25 : 10)));
  const maxVal = Math.max(10, Math.ceil(rawMax / step) * step);
  const numSteps = Math.min(6, Math.max(1, Math.round(maxVal / step)));
  const chartHeight = 195;
  const chartBaseY = 220;

  let yTicksHtml = '';
  for (let s = 0; s <= numSteps; s++) {
    const val = Math.round((maxVal / numSteps) * s);
    const y = chartBaseY - (val / maxVal) * chartHeight;
    yTicksHtml += `
      <line x1="55" y1="${y}" x2="535" y2="${y}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="3 3"/>
      <text x="48" y="${y + 4}" text-anchor="end" font-size="10.5" font-weight="600" fill="#64748b">${val.toLocaleString()}</text>
    `;
  }

  const provBarsHtml = provData.map((p, i) => {
    const isSelected = p.code === execProvinceFilter;
    const groupCenter = 55 + (i * 80) + 40;
    const tX = groupCenter - 18;
    const tH = Math.max(2, (p.target / maxVal) * chartHeight);
    const tY = chartBaseY - tH;

    const aX = groupCenter + 2;
    const aH = Math.max(2, (p.accomp / maxVal) * chartHeight);
    const aY = chartBaseY - aH;

    return `
      <g class="exec-prov-bar-group ${isSelected ? 'is-selected' : ''}"
         data-exec-province="${p.code}"
         role="button"
         tabindex="0"
         title="Click to ${isSelected ? 'clear province filter' : 'filter dashboard by ' + p.name}"
         style="cursor: pointer;">
        ${isSelected ? `
          <rect x="${groupCenter - 22}" y="14" width="44" height="${chartBaseY - 12}" rx="6" fill="#e0f2fe" opacity="0.6" stroke="#0284c7" stroke-width="1.5" stroke-dasharray="3 3"/>
          <circle cx="${groupCenter}" cy="8" r="3.5" fill="#0284c7"/>
        ` : ''}
        <!-- Target Bar -->
        <rect x="${tX}" y="${tY}" width="16" height="${tH}" rx="3" fill="url(#exec-bar-blue)" class="exec-bar-rect" ${isSelected ? 'stroke="#003366" stroke-width="1.2"' : ''}/>
        <text x="${tX + 8}" y="${tY - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="#0369a1">${fmtInt(p.target)}</text>

        <!-- Accomplishment Bar -->
        <rect x="${aX}" y="${aY}" width="16" height="${aH}" rx="3" fill="url(#exec-bar-green)" class="exec-bar-rect" ${isSelected ? 'stroke="#004d20" stroke-width="1.2"' : ''}/>
        <text x="${aX + 8}" y="${aY - 5}" text-anchor="middle" font-size="10" font-weight="700" fill="#047857">${fmtInt(p.accomp)}</text>

        <!-- Province Label -->
        <text x="${groupCenter}" y="240" text-anchor="middle" font-size="11" font-weight="${isSelected ? '900' : '700'}" fill="${isSelected ? '#0284c7' : '#1e293b'}">${esc(p.name)}</text>
      </g>
    `;
  }).join('');

  // Top Province and Best Milestone calculations for Quick Insights
  const sortedProvs = [...provData].sort((a, b) => b.target - a.target);
  const topTargetProv = sortedProvs[0] || { name: 'Leyte', target: 2500 };
  const sortedByAccomp = [...provData].sort((a, b) => b.pct - a.pct);
  const bestAccompProv = sortedByAccomp[0] || { name: 'Biliran', pct: 75, accomp: 900 };
  const sortedMs = [...msDisplayList].sort((a, b) => b.pct - a.pct);
  const bestMs = sortedMs[0] || { label: 'CF Documentation', pct: 92.31 };
  const onTrackCount = msDisplayList.filter((m) => m.pct >= 70).length;

  let insightsListHtml = '';
  if (execMilestoneFilter !== 'ALL' && execProvinceFilter !== 'ALL') {
    insightsListHtml = `
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${esc(activeMilestone?.label || '')}</strong> in <strong>${esc(activeProvince?.name || '')}</strong>: <strong>${overallRate.toFixed(2)}%</strong> accomplishment rate</span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Target: <strong>${fmt(totalTarget)} ha</strong> | Accomplished: <strong>${fmt(totalAccomp)} ha</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Remaining balance to accomplish: <strong>${fmt(remainingBalance)} ha</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Status: <strong>${overallRate >= 100 ? 'Target fully surpassed! 🎉' : overallRate >= 70 ? 'On track towards annual target' : 'Ongoing implementation'}</strong></span>
      </div>
    `;
  } else if (execMilestoneFilter !== 'ALL') {
    insightsListHtml = `
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${esc(activeMilestone?.label || '')}</strong> regional accomplishment is at <strong>${overallRate.toFixed(2)}%</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${fmt(remainingBalance)} ha</strong> remaining to meet <strong>${esc(activeMilestone?.label || '')}</strong> target</span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${esc(topTargetProv.name)}</strong> has the largest target at <strong>${fmtInt(topTargetProv.target)} ha</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Top province: <strong>${esc(bestAccompProv.name)}</strong> leads with <strong>${bestAccompProv.pct.toFixed(2)}%</strong> (${fmtInt(bestAccompProv.accomp)} ha)</span>
      </div>
    `;
  } else if (execProvinceFilter !== 'ALL') {
    insightsListHtml = `
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${esc(activeProvince?.name || '')}</strong> overall accomplishment is at <strong>${overallRate.toFixed(2)}%</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${fmt(remainingBalance)} ha</strong> remaining balance for <strong>${esc(activeProvince?.name || '')}</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Leading milestone: <strong>${esc(bestMs.label)}</strong> at <strong>${bestMs.pct.toFixed(2)}%</strong> accomplishment</span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${onTrackCount} of ${msDisplayList.length}</strong> milestones are on track (≥70%) in ${esc(activeProvince?.name || '')}</span>
      </div>
    `;
  } else {
    insightsListHtml = `
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>Overall LAD accomplishment is at <strong>${overallRate.toFixed(2)}%</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${fmt(remainingBalance)} ha</strong> remaining to meet the target</span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span><strong>${esc(topTargetProv.name)}</strong> has the largest target at <strong>${fmtInt(topTargetProv.target)} ha</strong></span>
      </div>
      <div class="exec-insight-item">
        <span class="exec-insight-check">✔</span>
        <span>${esc(onTrackCount === msDisplayList.length ? 'All milestones are on track (≥70%)' : `${onTrackCount} of ${msDisplayList.length} milestones on track (≥70%)`)}</span>
      </div>
    `;
  }

  // Active filter banner HTML
  const filterBannerHtml = isFiltered ? `
    <div class="exec-filter-banner" id="exec-filter-banner">
      <div class="exec-filter-banner-left">
        <span class="exec-filter-badge">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg>
          Active Filter:
        </span>
        ${execMilestoneFilter !== 'ALL' ? `
          <button type="button" class="exec-filter-pill" data-exec-clear-milestone title="Click to clear milestone filter">
            Milestone: <strong>${esc(activeMilestone?.label || execMilestoneFilter)}</strong>
            <span class="exec-pill-x">✕</span>
          </button>
        ` : ''}
        ${execProvinceFilter !== 'ALL' ? `
          <button type="button" class="exec-filter-pill" data-exec-clear-province title="Click to clear province filter">
            Province: <strong>${esc(activeProvince?.name || execProvinceFilter)}</strong>
            <span class="exec-pill-x">✕</span>
          </button>
        ` : ''}
      </div>
      <div class="exec-filter-banner-right">
        <button type="button" class="btn btn-xs btn-outline" id="btn-exec-reset-filters" title="Reset all interactive filters">Clear Filter ✕</button>
        <button type="button" class="btn btn-xs btn-primary" id="btn-exec-view-landholdings" title="View individual landholding records for this selection">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          <span>View Support List Records ↗</span>
        </button>
      </div>
    </div>
  ` : `
    <div class="exec-filter-hint">
      <span class="exec-filter-hint-icon">💡</span>
      <span><strong>Interactive Analytics:</strong> Click any <strong>Milestone</strong> row in the summary table or <strong>Province</strong> in the chart / gauges to drill down.</span>
    </div>
  `;

  return `
    <section class="exec-lad-dashboard" id="exec-lad-dashboard" aria-label="Executive LAD Performance Overview">
      <!-- Interactive Filter Bar / Hint -->
      ${filterBannerHtml}

      <!-- 1. Top 4 KPI Cards -->
      <div class="exec-kpi-grid">
        <!-- Card 1: Target -->
        <div class="exec-kpi-card exec-kpi-target">
          <div class="exec-kpi-icon-wrap">
            <svg class="exec-kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"/>
              <circle cx="12" cy="9" r="2.5"/>
            </svg>
          </div>
          <div class="exec-kpi-content">
            <div class="exec-kpi-title">${kpiTargetTitle}<br><span class="exec-kpi-sub">${kpiSub}</span></div>
            <div class="exec-kpi-val">${fmt(totalTarget)} ha</div>
          </div>
        </div>

        <!-- Card 2: Accomplishment -->
        <div class="exec-kpi-card exec-kpi-accomp">
          <div class="exec-kpi-icon-wrap">
            <svg class="exec-kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
              <polyline points="22 4 12 14.01 9 11.01"/>
            </svg>
          </div>
          <div class="exec-kpi-content">
            <div class="exec-kpi-title">${kpiAccompTitle}<br><span class="exec-kpi-sub">${kpiSub}</span></div>
            <div class="exec-kpi-val">${fmt(totalAccomp)} ha</div>
          </div>
        </div>

        <!-- Card 3: Overall Accomplishment -->
        <div class="exec-kpi-card exec-kpi-rate">
          <div class="exec-kpi-donut-wrap">
            <svg viewBox="0 0 64 64" width="52" height="52">
              <circle cx="32" cy="32" r="25" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="7"/>
              <circle cx="32" cy="32" r="25" fill="none" stroke="#22d3ee" stroke-width="7"
                stroke-dasharray="157.08" stroke-dashoffset="${157.08 * (1 - Math.min(1, overallRate / 100))}"
                stroke-linecap="round" transform="rotate(-90 32 32)"/>
              <text x="32" y="36.5" text-anchor="middle" font-size="10.5" font-weight="800" fill="#ffffff">${overallRate.toFixed(1)}%</text>
            </svg>
          </div>
          <div class="exec-kpi-content">
            <div class="exec-kpi-title">Overall<br>Accomplishment</div>
            <div class="exec-kpi-val">${overallRate.toFixed(2)}%</div>
          </div>
        </div>

        <!-- Card 4: Remaining Balance -->
        <div class="exec-kpi-card exec-kpi-balance">
          <div class="exec-kpi-icon-wrap">
            <svg class="exec-kpi-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M12 3v18M3 7l4 8M21 7l-4 8M1 15h6M17 15h6M7 19h10"/>
            </svg>
          </div>
          <div class="exec-kpi-content">
            <div class="exec-kpi-title">Remaining Balance<br><span class="exec-kpi-sub">${kpiSub}</span></div>
            <div class="exec-kpi-val">${fmt(remainingBalance)} ha</div>
          </div>
        </div>
      </div>

      <!-- 2. Middle Row Grid (Provincial Bar Chart + Milestone Summary Table) -->
      <div class="exec-mid-grid">
        <!-- Provincial Performance Bar Chart -->
        <div class="exec-panel">
          <div class="exec-panel-header">
            <div class="exec-panel-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <rect x="2" y="10" width="5" height="12" rx="1"/>
                <rect x="9.5" y="4" width="5" height="18" rx="1"/>
                <rect x="17" y="14" width="5" height="8" rx="1"/>
              </svg>
              <span>Provincial Performance ${execMilestoneFilter !== 'ALL' ? `<small style="font-weight: normal; opacity: 0.9;">(${esc(activeMilestone?.label || '')})</small>` : ''}</span>
            </div>
            <div class="exec-panel-legend">
              <span class="exec-legend-item"><span class="exec-legend-dot exec-legend-blue"></span> Target</span>
              <span class="exec-legend-item"><span class="exec-legend-dot exec-legend-green"></span> Accomplishment</span>
            </div>
          </div>
          <div class="exec-panel-body">
            <div class="exec-chart-wrap">
              <svg viewBox="0 0 560 255">
                <defs>
                  <linearGradient id="exec-bar-blue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#0284c7"/>
                    <stop offset="100%" stop-color="#0060ba"/>
                  </linearGradient>
                  <linearGradient id="exec-bar-green" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="#10b981"/>
                    <stop offset="100%" stop-color="#00933d"/>
                  </linearGradient>
                </defs>
                ${yTicksHtml}
                <!-- Baseline -->
                <line x1="55" y1="${chartBaseY}" x2="535" y2="${chartBaseY}" stroke="#94a3b8" stroke-width="1.5"/>
                <!-- Y-axis Label -->
                <text transform="rotate(-90)" x="-120" y="16" text-anchor="middle" font-size="11" font-weight="700" fill="#64748b">Area (ha)</text>
                <!-- Provincial Bars -->
                ${provBarsHtml}
              </svg>
            </div>
          </div>
        </div>

        <!-- LAD Milestone Summary Table -->
        <div class="exec-panel">
          <div class="exec-panel-header">
            <div class="exec-panel-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5">
                <circle cx="12" cy="12" r="10"/>
                <circle cx="12" cy="12" r="6"/>
                <circle cx="12" cy="12" r="2"/>
              </svg>
              <span>LAD Milestone Summary ${execProvinceFilter !== 'ALL' ? `<small style="font-weight: normal; opacity: 0.9;">(${esc(activeProvince?.name || '')})</small>` : ''}</span>
            </div>
          </div>
          <div class="exec-panel-body" style="padding: 0;">
            <table class="exec-table">
              <thead>
                <tr>
                  <th style="width: 32%;">Milestone</th>
                  <th style="text-align: right; width: 17%;">Target (ha)</th>
                  <th style="text-align: right; width: 17%;">Accomplishment (ha)</th>
                  <th style="text-align: center; width: 20%;">% Accomplishment</th>
                  <th style="text-align: right; width: 14%;">Balance (ha)</th>
                </tr>
              </thead>
              <tbody>
                ${msDisplayList.map((m) => {
                  const isSelected = m.key === execMilestoneFilter;
                  return `
                    <tr class="exec-milestone-row ${isSelected ? 'is-selected' : ''}"
                        data-exec-milestone="${m.key}"
                        role="button"
                        tabindex="0"
                        title="Click to ${isSelected ? 'clear milestone filter' : 'filter dashboard by ' + m.label}"
                        style="cursor: pointer;">
                      <td>
                        <div class="exec-ms-cell">
                          <span class="exec-ms-icon" style="background: ${m.color};">${renderMsIcon(m.icon)}</span>
                          <span class="exec-ms-name">${esc(m.label)}</span>
                          ${isSelected ? '<span class="exec-ms-selected-badge">ACTIVE</span>' : ''}
                        </div>
                      </td>
                      <td style="text-align: right; font-weight: 600;">${fmt(m.target)}</td>
                      <td style="text-align: right; font-weight: 600; color: #047857;">${fmt(m.accomp)}</td>
                      <td>
                        <div class="exec-progress-track">
                          <div class="exec-progress-bar-bg">
                            <div class="exec-progress-bar-fill" style="width: ${Math.min(100, m.pct)}%;"></div>
                          </div>
                          <span class="exec-progress-pct">${m.pct.toFixed(2)}%</span>
                        </div>
                      </td>
                      <td style="text-align: right; font-weight: 600; color: #b45309;">${fmt(m.balance)}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- 3. Bottom Row Grid (Province Circular Gauges + Quick Insights) -->
      <div class="exec-bottom-grid">
        <!-- Performance by Province -->
        <div class="exec-panel">
          <div class="exec-panel-header">
            <div class="exec-panel-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <rect x="2" y="10" width="5" height="12" rx="1"/>
                <rect x="9.5" y="4" width="5" height="18" rx="1"/>
                <rect x="17" y="14" width="5" height="8" rx="1"/>
              </svg>
              <span>Performance by Province ${execMilestoneFilter !== 'ALL' ? `<small style="font-weight: normal; opacity: 0.9;">(${esc(activeMilestone?.label || '')})</small>` : ''}</span>
            </div>
          </div>
          <div class="exec-panel-body" style="padding: 12px 6px;">
            <div class="exec-gauge-container">
              ${provData.map((p) => {
                const isSelected = p.code === execProvinceFilter;
                const ringCircum = 188.5;
                const offset = ringCircum * (1 - Math.min(1, p.pct / 100));
                return `
                  <div class="exec-gauge-item ${isSelected ? 'is-selected' : ''}"
                       data-exec-province="${p.code}"
                       role="button"
                       tabindex="0"
                       title="Click to ${isSelected ? 'clear province filter' : 'filter dashboard by ' + p.name}"
                       style="cursor: pointer;">
                    <div class="exec-gauge-title">${esc(p.name)}</div>
                    <svg viewBox="0 0 76 76" width="70" height="70">
                      <circle cx="38" cy="38" r="30" fill="none" stroke="${isSelected ? '#bbf7d0' : '#e2e8f0'}" stroke-width="7"/>
                      <circle cx="38" cy="38" r="30" fill="none" stroke="${isSelected ? '#059669' : '#16a34a'}" stroke-width="${isSelected ? 8 : 7}"
                        stroke-dasharray="${ringCircum}" stroke-dashoffset="${offset}"
                        stroke-linecap="round" transform="rotate(-90 38 38)"/>
                      <text x="38" y="42.5" text-anchor="middle" font-size="11.5" font-weight="800" fill="#0f172a">${p.pct.toFixed(2)}%</text>
                    </svg>
                    <div class="exec-gauge-sub">${fmtInt(p.accomp)} / ${fmtInt(p.target)} ha</div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>

        <!-- Quick Insights & DAR Region VIII Branding -->
        <div class="exec-panel">
          <div class="exec-panel-header">
            <div class="exec-panel-title">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="#facc15" stroke="#ca8a04" stroke-width="1.5">
                <path d="M12 2a7 7 0 0 0-7 7c0 2.38 1.19 4.47 3 5.74V17a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2v-2.26c1.81-1.27 3-3.36 3-5.74a7 7 0 0 0-7-7z"/>
                <line x1="9" y1="21" x2="15" y2="21" stroke="#ca8a04" stroke-width="2"/>
              </svg>
              <span>Quick Insights</span>
            </div>
          </div>
          <div class="exec-panel-body" style="padding: 14px 16px;">
            <div class="exec-insights-body" style="padding: 0;">
              <div class="exec-insights-list">
                ${insightsListHtml}
              </div>
              <div class="exec-branding-box">
                <div class="exec-branding-text">
                  <div class="exec-brand-dar">DAR</div>
                  <div class="exec-brand-region">Region VIII</div>
                  <div class="exec-brand-swoosh"></div>
                </div>
                <div class="exec-branding-map">
                  <svg viewBox="20 15 210 350" width="85" height="110">
                    ${(EV_MAP_PROVINCES || []).map((p) => `<path d="${p.d}" fill="#004b93" stroke="#ffffff" stroke-width="1"/>`).join('')}
                  </svg>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

function formatReportedMonthDisplay(val) {
  if (!val || !String(val).trim()) return '—';
  const wordVal = formatReportedMonthWord(val);
  return wordVal || String(val).trim();
}

export const WHEREABOUTS_CONFIGS = {
  'leasehold': {
    tabName: 'Leasehold',
    viewKey: 'leasehold',
    badgeIcon: '📜',
    title: 'Leasehold Operations & Date Summary',
    subtitle: 'Agricultural Leasehold Tracking • Date Contract Registered • Date PLR Registered • Report Month',
    openTabName: 'Leasehold',
    dates: [
      { key: 'dateContractRegistered', label: 'DATE CONTRACT REGISTERED', shortLabel: 'Contract Reg.', badgeClass: 'badge-green', icon: '✔' },
      { key: 'datePlrRegistered', label: 'DATE PLR REGISTERED', shortLabel: 'PLR Reg.', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'reportMonth', label: 'REPORT MONTH', shortLabel: 'Report Month', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      if (row.datePlrRegistered) return { stage: 'PLR Registered', badge: 'badge-green' };
      if (row.dateContractRegistered) return { stage: 'Contract Registered', badge: 'badge-blue' };
      if (row.reportMonth) return { stage: 'Reported', badge: 'badge-amber' };
      return { stage: 'Pending Registration', badge: 'badge-gray' };
    },
    extraColHeader: 'Contract Status',
    extraColValue: (r) => `<span class="badge ${r.statusOfContract === 'New' ? 'badge-blue' : 'badge-gray'}">${esc(r.statusOfContract || 'New')}</span>`
  },
  'cf-whereabouts': {
    tabName: 'CF(DOC)',
    viewKey: 'cf-whereabouts',
    badgeIcon: '📄',
    title: 'CF Whereabouts & Date Summary',
    subtitle: 'Claim Folder (CF) Tracking • Date FI Conducted • Date Prepared & Signed • Reported Month',
    openTabName: 'CF(DOC)',
    dates: [
      { key: 'dateFiConducted', label: 'DATE FI CONDUCTED', shortLabel: 'Conducted FI', badgeClass: 'badge-green', icon: '✔' },
      { key: 'datePreparedSigned', label: 'DATE PREPARED & SIGNED', shortLabel: 'Prepared & Signed', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'reportedMonth', label: 'REPORTED MONTH', shortLabel: 'Reported Month', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      const hasFi = Boolean(row.dateFiConducted);
      const hasPrep = Boolean(row.datePreparedSigned);
      const hasMonth = Boolean(row.reportedMonth);
      if (hasFi && hasPrep && hasMonth) return { stage: 'Completed & Reported', badge: 'badge-green' };
      if (hasPrep) return { stage: 'Prepared & Signed', badge: 'badge-blue' };
      if (hasFi) return { stage: 'FI Conducted', badge: 'badge-amber' };
      if (hasMonth) return { stage: 'Reported (Pending Dates)', badge: 'badge-purple' };
      return { stage: 'Pending FI', badge: 'badge-gray' };
    },
    extraColHeader: 'Target',
    extraColValue: (r) => `<span class="badge ${r.target === 'Current' ? 'badge-blue' : 'badge-gray'}">${esc(r.target || 'Current')}</span>`
  },
  'survey-whereabouts': {
    tabName: 'Survey',
    viewKey: 'survey-whereabouts',
    badgeIcon: '📐',
    title: 'Survey Whereabouts & Date Summary',
    subtitle: 'Land Survey Milestone Tracking • Field Work Dates • SR Forwarded • DENR-SMD Acceptance • ASP Date • Reported Month',
    openTabName: 'Survey',
    dates: [
      { key: 'dateRss', label: 'DATE RSS', shortLabel: 'With RSS', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'fieldWorkStartDate', label: 'FIELD WORK STARTED', shortLabel: 'Ongoing FW', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'fieldWorkCompletionDate', label: 'FIELD WORK COMPLETED', shortLabel: 'FW Completed', badgeClass: 'badge-green', icon: '✔' },
      { key: 'finalizedSrDate', label: 'FINALIZED SR', shortLabel: 'Finalized SR', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'srForwardedToDarro', label: 'SR FORWARDED TO DARRO', shortLabel: 'SR to DARRO', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'srAcceptedByDarro', label: 'SR ACCEPTED BY DARRO', shortLabel: 'SR Accepted DARRO', badgeClass: 'badge-green', icon: '✔' },
      { key: 'srReturnedDarroToDarpoDate', label: 'SR RETURNED DARRO TO DARPO', shortLabel: 'Returned DARRO->DARPO', badgeClass: 'badge-amber', icon: '↩' },
      { key: 'srResubmittedDarroDate', label: 'SR RE-SUBMITTED TO DARRO', shortLabel: 'Re-submitted DARRO', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'dateAcceptedDenrSmd', label: 'ACCEPTED BY DENR-SMD (COL AC)', shortLabel: 'Accepted DENR-SMD', badgeClass: 'badge-purple', icon: '✔', isKeyMilestone: true },
      { key: 'srReturnedDenrToDarroDate', label: 'SR RETURNED DENR TO DARRO', shortLabel: 'Returned DENR->DARRO', badgeClass: 'badge-amber', icon: '↩' },
      { key: 'aspDate', label: 'ASP DATE', shortLabel: 'ASP Date', badgeClass: 'badge-green', icon: '✔' },
      { key: 'reportedMonth', label: 'REPORTED MONTH', shortLabel: 'Reported Month', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      if (row.aspDate) return { stage: 'ASP Approved', badge: 'badge-green' };
      if (row.srReturnedDenrToDarroDate) return { stage: 'Returned by DENR-SMD', badge: 'badge-amber' };
      if (row.dateAcceptedDenrSmd) return { stage: 'Accepted by DENR-SMD', badge: 'badge-purple' };
      if (row.srTransmittedDenrSmdDate) return { stage: 'Transmitted to DENR-SMD', badge: 'badge-blue' };
      if (row.srResubmittedDarroDate) return { stage: 'Re-submitted to DARRO', badge: 'badge-blue' };
      if (row.srReturnedDarroToDarpoDate) return { stage: 'Returned to DARPO', badge: 'badge-amber' };
      if (row.srAcceptedByDarro) return { stage: 'SR Accepted by DARRO', badge: 'badge-green' };
      if (row.srForwardedToDarro) return { stage: 'SR Forwarded to DARRO', badge: 'badge-purple' };
      if (row.finalizedSrDate) return { stage: 'Finalized SR', badge: 'badge-blue' };
      if (row.fieldWorkCompletionDate) return { stage: 'Field Work Completed', badge: 'badge-green' };
      if (row.fieldWorkStartDate) return { stage: 'Ongoing Field Work', badge: 'badge-amber' };
      if (row.dateRss) return { stage: 'With RSS', badge: 'badge-blue' };
      if (row.reportedMonth) return { stage: 'Reported (Pending Dates)', badge: 'badge-purple' };
      return { stage: 'Pending Survey', badge: 'badge-gray' };
    },
    extraColHeader: 'Survey Details',
    extraColValue: (r) => `<span class="badge badge-gray">${esc(r.aspNo ? `ASP: ${r.aspNo}` : (r.kindOfSurvey || '—'))}</span>`
  },
  'mov-whereabouts': {
    tabName: 'MOV',
    viewKey: 'mov-whereabouts',
    badgeIcon: '⚖️',
    title: 'Land Valuation Whereabouts & Date Summary',
    subtitle: 'Memorandum of Valuation Tracking • PPU Date • Received at DARPO • Date of MOV • Transmitted to LBP/AOC • Reported Month',
    openTabName: 'MOV',
    dates: [
      { key: 'ppuDate', label: 'PPU DATE', shortLabel: 'PPU Date', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateReceivedDarpo', label: 'RECEIVED DARPO', shortLabel: 'Received DARPO', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'dateOfMov', label: 'DATE OF MOV', shortLabel: 'Date of MOV', badgeClass: 'badge-amber', icon: '✔' },
      { key: 'dateTransLbpAoc', label: 'TRANS TO LBP/AOC', shortLabel: 'Trans to LBP/AOC', badgeClass: 'badge-green', icon: '✔', isKeyMilestone: true },
      { key: 'reportedMonth', label: 'REPORTED MONTH', shortLabel: 'Reported Month', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      if (row.dateTransLbpAoc) return { stage: 'Transmitted to LBP/AOC', badge: 'badge-green' };
      if (row.dateOfMov) return { stage: 'MOV Issued', badge: 'badge-blue' };
      if (row.dateReceivedDarpo) return { stage: 'Received at DARPO', badge: 'badge-purple' };
      if (row.ppuDate) return { stage: 'PPU Reviewed', badge: 'badge-amber' };
      return { stage: 'Pending Valuation', badge: 'badge-gray' };
    },
    extraColHeader: 'Claim / Comp.',
    extraColValue: (r) => `<span class="badge badge-gray">${esc(r.lbpClaimNumber ? `Claim: ${r.lbpClaimNumber}` : (r.compensationAmount ? `₱${r.compensationAmount}` : '—'))}</span>`
  },
  'regdist-whereabouts': {
    tabName: 'RegistrationDistribution',
    viewKey: 'regdist-whereabouts',
    badgeIcon: '📜',
    title: 'Registration & Distribution Whereabouts & Date Summary',
    subtitle: 'EP CLOA Registration & Distribution Tracking • Date Forwarded & Received at ROD • EPEB Status • Date Registered • Date of Distribution • Month Reported',
    openTabName: 'RegistrationDistribution',
    dates: [
      { key: 'dateDarpoGeneratedJf', label: 'DATE DARPO GENERATED JF', shortLabel: 'DARPO Gen JF', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateDarroReceivedSignedSealed', label: 'DATE DARRO REC REQ SIGNED/SEALED', shortLabel: 'DARRO Req Signed', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateForwardedDarpoRegistration', label: 'DATE FWD TO DARPO FOR REG', shortLabel: 'Fwd DARPO Reg', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateForwardedToRod', label: 'FORWARDED TO ROD', shortLabel: 'Forwarded ROD', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateRegistered', label: 'DATE REGISTERED', shortLabel: 'Date Registered', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'dateReceivedAtRod', label: 'RECEIVED AT ROD', shortLabel: 'Received ROD', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'dateOfDistribution', label: 'DATE OF DISTRIBUTION', shortLabel: 'Date Distributed', badgeClass: 'badge-green', icon: '✔', isKeyMilestone: true },
      { key: 'monthReported', label: 'MONTH REPORTED', shortLabel: 'Month Reported', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      if (row.dateOfDistribution) return { stage: 'Distributed to ARBs', badge: 'badge-green' };
      if (row.dateReceivedAtRod) return { stage: 'Received at ROD', badge: 'badge-blue' };
      if (row.dateRegistered) return { stage: 'Registered with ROD', badge: 'badge-blue' };
      if (row.epebStatus) return { stage: `EPEB: ${row.epebStatus}`, badge: 'badge-purple' };
      if (row.dateForwardedToRod) return { stage: 'Forwarded to ROD', badge: 'badge-amber' };
      if (row.dateForwardedDarpoRegistration) return { stage: 'Forwarded to DARPO Reg', badge: 'badge-amber' };
      if (row.dateDarroReceivedSignedSealed) return { stage: 'DARRO Received Request Signed/Sealed', badge: 'badge-amber' };
      if (row.dateDarpoGeneratedJf) return { stage: 'DARPO Generated JF', badge: 'badge-amber' };
      if (row.monthReported) return { stage: 'Reported (Pending Reg)', badge: 'badge-amber' };
      return { stage: 'Pending Registration', badge: 'badge-gray' };
    },
    extraColHeader: 'Titles / EPEB',
    extraColValue: (r) => `<span class="badge badge-gray">${esc(r.epebNumber ? `EPEB: ${r.epebNumber}${r.epebStatus ? ` (${r.epebStatus})` : ''}` : `${r.noOfTitles || 0} Titles • ${r.noOfArbs || 0} ARBs`)}</span>`
  },
  'installation-whereabouts': {
    tabName: 'Installation',
    viewKey: 'installation-whereabouts',
    badgeIcon: '🌱',
    title: 'Installation Whereabouts & Date Summary',
    subtitle: 'Physical Installation Tracking • Date Registered • Date Distributed • Date of Installation • Month Reported',
    openTabName: 'Installation',
    dates: [
      { key: 'dateRegistered', label: 'DATE REGISTERED', shortLabel: 'Date Registered', badgeClass: 'badge-blue', icon: '✔' },
      { key: 'dateDistributed', label: 'DATE DISTRIBUTED', shortLabel: 'Date Distributed', badgeClass: 'badge-purple', icon: '✔' },
      { key: 'dateOfInstallation', label: 'DATE OF INSTALLATION', shortLabel: 'Date Installed', badgeClass: 'badge-green', icon: '✔', isKeyMilestone: true },
      { key: 'monthReported', label: 'MONTH REPORTED', shortLabel: 'Month Reported', badgeClass: 'badge-amber', isMonth: true }
    ],
    resolveStage: (row) => {
      const isInst = String(row.installedStatus || '').trim().toLowerCase() === 'yes' || Boolean(row.dateOfInstallation);
      if (isInst) return { stage: 'Installed on Land', badge: 'badge-green' };
      if (row.dateDistributed) return { stage: 'Distributed', badge: 'badge-purple' };
      if (row.dateRegistered) return { stage: 'Registered', badge: 'badge-blue' };
      return { stage: 'Pending Installation', badge: 'badge-gray' };
    },
    extraColHeader: 'Installed Status',
    extraColValue: (r) => `<span class="badge ${String(r.installedStatus || '').toLowerCase() === 'yes' ? 'badge-green' : 'badge-gray'}">${esc(r.installedStatus ? `Installed: ${r.installedStatus}` : `${r.noOfArbs || 0} ARBs`)}</span>`
  }
};

export const DEFAULT_SURVEY_STATUS_BENCHMARKS = [
  { code: 'BIL', name: 'BILIRAN', targetLhs: 0, targetArea: 0, rssLhs: 70, rssArea: 185.4073, ongoingLhs: 61, ongoingArea: 163.6834, completedLhs: 61, completedArea: 163.6834 },
  { code: 'ESA', name: 'EASTERN SAMAR', targetLhs: 0, targetArea: 23.5124, rssLhs: 9, rssArea: 422.4387, ongoingLhs: 7, ongoingArea: 393.6630, completedLhs: 7, completedArea: 393.6630 },
  { code: 'LEY', name: 'LEYTE', targetLhs: 0, targetArea: 1056.7400, rssLhs: 299, rssArea: 3030.3574, ongoingLhs: 298, ongoingArea: 2905.6177, completedLhs: 299, completedArea: 2907.8833 },
  { code: 'NSA', name: 'NORTHERN SAMAR', targetLhs: 0, targetArea: 358.5037, rssLhs: 11, rssArea: 273.9706, ongoingLhs: 7, ongoingArea: 224.5231, completedLhs: 4, completedArea: 50.1193 },
  { code: 'SAM', name: 'SAMAR', targetLhs: 0, targetArea: 165.3974, rssLhs: 26, rssArea: 8551.3883, ongoingLhs: 25, ongoingArea: 7658.3322, completedLhs: 24, completedArea: 6443.2368 },
  { code: 'SLE', name: 'SOUTHERN LEYTE', targetLhs: 0, targetArea: 6.6628, rssLhs: 49, rssArea: 328.9620, ongoingLhs: 28, ongoingArea: 141.2464, completedLhs: 42, completedArea: 242.4080 }
];

export const DEFAULT_CF_PROVINCES = [
  { code: 'BIL', name: 'BILIRAN' },
  { code: 'ESA', name: 'EASTERN SAMAR' },
  { code: 'LEY', name: 'LEYTE' },
  { code: 'NSA', name: 'NORTHERN SAMAR' },
  { code: 'SAM', name: 'SAMAR' },
  { code: 'SLE', name: 'SOUTHERN LEYTE' }
];

export function getNepMilestoneKey(viewKey) {
  if (viewKey === 'cf-whereabouts') return 'cf_doc';
  if (viewKey === 'survey-whereabouts') return 'land_survey';
  if (viewKey === 'mov-whereabouts') return 'land_valuation';
  if (viewKey === 'regdist-whereabouts') return 'ep_cloa_registration';
  if (viewKey === 'installation-whereabouts') return 'installation';
  if (viewKey === 'leasehold') return 'leasehold';
  return 'overall';
}

export function matchesMilestoneDatabaseTag(dbRow, viewKey) {
  const mt = String(dbRow?.milestoneTarget || dbRow?.target || '').toLowerCase();
  if (viewKey === 'cf-whereabouts') return mt.includes('cf');
  if (viewKey === 'mov-whereabouts') return mt.includes('mov') || mt.includes('val');
  if (viewKey === 'regdist-whereabouts') return mt.includes('reg') || mt.includes('dist') || mt.includes('cloa');
  if (viewKey === 'installation-whereabouts') return mt.includes('install');
  if (viewKey === 'leasehold') return mt.includes('lease') || mt.includes('lh');
  return true;
}

export function getWhereaboutsNepTargetMap(nepMsKey, targetYearFilterVal, state = {}, analytics = {}) {
  const isTargetYearAll = !targetYearFilterVal || targetYearFilterVal === 'ALL';
  const aliasKeys = [nepMsKey];
  if (nepMsKey === 'cf_doc') aliasKeys.push('cf');
  if (nepMsKey === 'land_survey') aliasKeys.push('survey');
  if (nepMsKey === 'land_valuation') aliasKeys.push('mov', 'valuation');
  if (nepMsKey === 'ep_cloa_registration') aliasKeys.push('registration', 'regdist');
  if (nepMsKey === 'installation') aliasKeys.push('ep_cloa_distribution', 'dist', 'inst');
  if (nepMsKey === 'ep_cloa_distribution') aliasKeys.push('installation', 'dist', 'inst');
  if (nepMsKey === 'leasehold') aliasKeys.push('lh');

  if (!isTargetYearAll) {
    const yr = String(targetYearFilterVal).trim();
    const yearSources = [
      state?.nepMilestoneListByYear?.[yr],
      analytics?.nepMilestoneListByYear?.[yr]
    ];
    for (const src of yearSources) {
      if (!src || typeof src !== 'object') continue;
      for (const k of aliasKeys) {
        if (src[k] && typeof src[k] === 'object' && Object.keys(src[k]).length > 0) {
          return src[k];
        }
      }
    }
    const singleSources = [
      state?.nepMilestoneList,
      analytics?.nepMilestoneList
    ];
    for (const src of singleSources) {
      if (!src || typeof src !== 'object') continue;
      for (const k of aliasKeys) {
        if (src[k] && typeof src[k] === 'object' && Object.keys(src[k]).length > 0) {
          const firstItem = Object.values(src[k])[0];
          if (firstItem && String(firstItem.year || '') === yr) {
            return src[k];
          }
        }
      }
    }
    return null;
  }

  // When 'ALL': aggregate across all available years in nepMilestoneListByYear
  const allYears = Array.from(new Set([
    ...Object.keys(state?.nepMilestoneListByYear || {}),
    ...Object.keys(analytics?.nepMilestoneListByYear || {})
  ])).filter((y) => /^\d{4}$/.test(y));

  if (allYears.length > 0) {
    const aggregated = {};
    for (const yr of allYears) {
      const yearSources = [
        state?.nepMilestoneListByYear?.[yr],
        analytics?.nepMilestoneListByYear?.[yr]
      ];
      for (const src of yearSources) {
        if (!src || typeof src !== 'object') continue;
        let matchedMap = null;
        for (const k of aliasKeys) {
          if (src[k] && typeof src[k] === 'object' && Object.keys(src[k]).length > 0) {
            matchedMap = src[k];
            break;
          }
        }
        if (matchedMap) {
          for (const [pCode, pData] of Object.entries(matchedMap)) {
            if (!aggregated[pCode]) {
              aggregated[pCode] = { lhs: 0, area: 0, arbs: 0, year: 'ALL' };
            }
            aggregated[pCode].lhs += Math.max(0, Math.round(Number(pData.lhs) || 0));
            aggregated[pCode].area += Math.max(0, Number(pData.area) || 0);
            aggregated[pCode].arbs += Math.max(0, Math.round(Number(pData.arbs) || 0));
          }
          break;
        }
      }
    }
    if (Object.keys(aggregated).length > 0) {
      for (const pCode of Object.keys(aggregated)) {
        aggregated[pCode].area = Number(aggregated[pCode].area.toFixed(4));
      }
      return aggregated;
    }
  }

  const singleSources = [state?.nepMilestoneList, analytics?.nepMilestoneList];
  for (const src of singleSources) {
    if (!src || typeof src !== 'object') continue;
    for (const k of aliasKeys) {
      if (src[k] && typeof src[k] === 'object' && Object.keys(src[k]).length > 0) {
        return src[k];
      }
    }
  }
  return null;
}

export function matchesWhereaboutsTargetYear(r, selectedYear, currentYear = new Date().getFullYear()) {
  if (!selectedYear || selectedYear === 'ALL') return true;
  const s = String(selectedYear).trim();
  const sLower = s.toLowerCase();
  const curStr = String(currentYear);
  const prevStr = String(currentYear - 1);

  const isCurrentSelected = (sLower === curStr || sLower === 'current' || sLower === 'current year');
  const isPreviousSelected = (sLower === prevStr || sLower === 'previous' || sLower === 'previous year' || sLower.includes('prev'));

  // 1. Primary: Check targetYear or year column (base on current update year target column)
  const rYear = String(
    r.targetYear ||
    r['Year Target'] ||
    r['YEAR TARGET'] ||
    r['Target Year'] ||
    r['TARGET YEAR'] ||
    r.year ||
    r['Year'] ||
    ''
  ).trim();
  if (rYear) {
    const ym = rYear.match(/\b(20\d{2})\b/);
    if (ym) {
      if (ym[1] === s) return true;
      if (isCurrentSelected && ym[1] === curStr) return true;
      if (isPreviousSelected && ym[1] === prevStr) return true;
      return false;
    }
    const rYearLower = rYear.toLowerCase();
    if (isCurrentSelected && (rYearLower === curStr || rYearLower === 'current' || rYearLower === 'current year')) return true;
    if (isPreviousSelected && (rYearLower === prevStr || rYearLower === 'previous' || rYearLower === 'previous year' || rYearLower.includes('prev'))) return true;
    if (rYearLower === sLower || rYearLower.startsWith(sLower)) return true;
    return false;
  }

  // 2. Secondary: Check survey database TARGET column if targetYear not explicitly set
  const rTarget = String(r.target || '').trim();
  if (rTarget) {
    const tm = rTarget.match(/\b(20\d{2})\b/);
    if (tm) {
      if (tm[1] === s) return true;
      if (isCurrentSelected && tm[1] === curStr) return true;
      if (isPreviousSelected && tm[1] === prevStr) return true;
      return false;
    }
    const rTargetLower = rTarget.toLowerCase();
    const isRowCurrent = (rTargetLower === 'current' || rTargetLower === 'current year' || rTargetLower === curStr);
    const isRowPrevious = (rTargetLower === 'previous' || rTargetLower === 'previous year' || rTargetLower.includes('prev') || rTargetLower === prevStr);

    if (isCurrentSelected) {
      return isRowCurrent;
    }
    if (isPreviousSelected) {
      return isRowPrevious;
    }
    if (rTargetLower === sLower) return true;
    if (isRowCurrent || isRowPrevious) return false;
  }

  // 3. Fallback to record dates if neither target nor targetYear is explicitly set on the row
  const dates = [
    r.dateFiConducted,
    r.datePreparedSigned,
    r.reportedMonth,
    ...(r.datesMap ? Object.values(r.datesMap) : [])
  ].filter(Boolean);

  for (const dt of dates) {
    const dm = String(dt || '').match(/\b(20\d{2})\b/);
    if (dm) {
      if (dm[1] === s) return true;
      if (isCurrentSelected && dm[1] === curStr) return true;
      if (isPreviousSelected && dm[1] === prevStr) return true;
    }
  }

  return false;
}

export function isSurveyAccomplished(r, selectedYear = null) {
  if (!r) return false;
  const repMonth = String(
    r.reportedMonth ||
    r['Reported Month'] ||
    r.monthReported ||
    r['Month Reported'] ||
    r.reportMonth ||
    r['Report Month'] ||
    r['REPORT MONTH'] ||
    ''
  ).trim();

  if (
    !repMonth ||
    repMonth === '-' ||
    repMonth === '—' ||
    repMonth === 'N/A' ||
    repMonth.toLowerCase() === 'null' ||
    repMonth.toLowerCase() === 'undated' ||
    repMonth.toLowerCase() === 'pending'
  ) {
    return false;
  }

  const targetYearRaw = String(
    r.targetYear ||
    r['Target Year'] ||
    r['TARGET YEAR'] ||
    r.year ||
    r['Year'] ||
    ''
  ).trim();

  const ym = targetYearRaw.match(/\b(20\d{2})\b/);
  const targetYear = ym ? Number(ym[1]) : (selectedYear && selectedYear !== 'ALL' ? Number(selectedYear) : null);
  if (!targetYear) return false;

  let repYear = null;
  const wordMatch = repMonth.match(/\b([A-Za-z]+)\s*,?\s*(\d{4})\b/);
  if (wordMatch) {
    repYear = Number(wordMatch[2]);
  } else {
    const singleMonth = repMonth.match(/^[A-Za-z]+\.?$/);
    if (singleMonth) {
      repYear = targetYear;
    } else {
      const dt = new Date(repMonth);
      if (!Number.isNaN(dt.getTime())) repYear = dt.getFullYear();
    }
  }

  if (!repYear || repYear !== targetYear) return false;
  if (selectedYear && selectedYear !== 'ALL' && targetYear !== Number(selectedYear)) return false;

  return true;
}

export function isMilestoneDatePopulated(val) {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  if (
    !s ||
    s === '-' ||
    s === '—' ||
    s === 'N/A' ||
    s === 'n/a' ||
    s.toLowerCase() === 'null' ||
    s.toLowerCase() === 'undated' ||
    s.toLowerCase() === 'pending'
  ) {
    return false;
  }
  return true;
}

export function isMovAccomplished(r, selectedYear = null) {
  if (!r) return false;
  const targetYearRaw = String(
    (Array.isArray(r) ? r[12] : '') ||
    r.targetYear ||
    r['Year Target'] ||
    r['YEAR TARGET'] ||
    r['Target Year'] ||
    r['TARGET YEAR'] ||
    r.year ||
    r['Year'] ||
    ''
  ).trim();

  const targetYearMatch = targetYearRaw.match(/\b(20\d{2})\b/);
  let targetYear = targetYearMatch ? Number(targetYearMatch[1]) : null;
  if (!targetYear && selectedYear && selectedYear !== 'ALL') {
    targetYear = Number(selectedYear);
  }
  if (!targetYear) {
    const dateStr = [
      (Array.isArray(r) ? r[1] : '') || r.ppuDate || r['PPU Date'] || r['PPU DATE'] || r['WITH PPU DATE'],
      (Array.isArray(r) ? r[3] : '') || r.dateReceivedDarpo || r['Date Received at DARPO'] || r['Received DARPO'] || r['WITH RECEIVED DARPO'],
      (Array.isArray(r) ? r[5] : '') || r.dateOfMov || r['Date of MOV'] || r['DATE OF MOV'] || r['WITH DATE OF MOV'],
      (Array.isArray(r) ? r[6] : '') || r.dateTransLbpAoc || r['Date Trans to LBP/AOC'] || r['TRANS TO LBP/AOC'] || r['WITH TRANS TO LBP/AOC'],
      (Array.isArray(r) ? r[10] : '') || r.reportedMonth || r['Reported Month'] || r['REPORTED MONTH'] || r['WITH REPORTED MONTH']
    ].filter(isMilestoneDatePopulated).join(' ');
    const dm = dateStr.match(/\b(20\d{2})\b/);
    if (dm) targetYear = Number(dm[1]);
  }

  if (!targetYear) return false;
  if (selectedYear && selectedYear !== 'ALL' && targetYear !== Number(selectedYear)) {
    return false;
  }

  // Count if any of the Land Valuation milestone indicators are populated:
  // Column B: PPU Date
  // Column D: WITH RECEIVED DARPO
  // Column F: WITH DATE OF MOV
  // Column G: WITH TRANS TO LBP/AOC
  // Column K: WITH REPORTED MONTH
  const hasPpu = isMilestoneDatePopulated((Array.isArray(r) ? r[1] : '') || r.ppuDate || r['PPU Date'] || r['PPU DATE'] || r['WITH PPU DATE']);
  const hasDarpo = isMilestoneDatePopulated((Array.isArray(r) ? r[3] : '') || r.dateReceivedDarpo || r['Date Received at DARPO'] || r['Received DARPO'] || r['WITH RECEIVED DARPO']);
  const hasMov = isMilestoneDatePopulated((Array.isArray(r) ? r[5] : '') || r.dateOfMov || r['Date of MOV'] || r['DATE OF MOV'] || r['WITH DATE OF MOV']);
  const hasTrans = isMilestoneDatePopulated((Array.isArray(r) ? r[6] : '') || r.dateTransLbpAoc || r['Date Trans to LBP/AOC'] || r['TRANS TO LBP/AOC'] || r['WITH TRANS TO LBP/AOC']);
  const repMonth = String((Array.isArray(r) ? r[10] : '') || r.reportedMonth || r['Reported Month'] || r['REPORTED MONTH'] || r['WITH REPORTED MONTH'] || '').trim();
  const hasRepMonth = isMilestoneDatePopulated(repMonth);

  if (!hasPpu && !hasDarpo && !hasMov && !hasTrans && !hasRepMonth) {
    return false;
  }

  if (hasRepMonth) {
    const wordMatch = repMonth.match(/\b([A-Za-z]+)\s*,?\s*(\d{4})\b/);
    if (wordMatch && Number(wordMatch[2]) !== targetYear) {
      return false;
    }
  }

  return true;
}

export function matchProvinceName(rowProv, targetProv) {
  const p = String(rowProv || '').trim().toUpperCase();
  const t = String(targetProv || '').trim().toUpperCase();
  if (!p || !t || t === 'ALL') return true;
  if (p === t) return true;

  const isTargetSouthern = t.includes('SOUTHERN') || t === 'SLE';
  const isTargetNorthern = t.includes('NORTHERN') || t === 'NSA';
  const isTargetEastern = t.includes('EASTERN') || t === 'ESA';
  const isTargetWesternOrSamar = (t.includes('WESTERN') || t.includes('SAMAR') || t === 'SAM' || t === 'WSAM') && !isTargetNorthern && !isTargetEastern;
  const isTargetLeyte = (t.includes('LEYTE') || t === 'LEY') && !isTargetSouthern;
  const isTargetBiliran = t.includes('BILIRAN') || t === 'BIL';

  const isRowSouthern = p.includes('SOUTHERN') || p === 'SLE';
  const isRowNorthern = p.includes('NORTHERN') || p === 'NSA';
  const isRowEastern = p.includes('EASTERN') || p === 'ESA';
  const isRowWesternOrSamar = (p.includes('WESTERN') || p.includes('SAMAR') || p === 'SAM' || p === 'WSAM') && !p.includes('NORTHERN') && !p.includes('EASTERN');
  const isRowLeyte = (p.includes('LEYTE') || p === 'LEY') && !isRowSouthern;
  const isRowBiliran = p.includes('BILIRAN') || p === 'BIL';

  if (isTargetSouthern) return isRowSouthern;
  if (isTargetLeyte) return isRowLeyte;
  if (isTargetNorthern) return isRowNorthern;
  if (isTargetEastern) return isRowEastern;
  if (isTargetWesternOrSamar) return isRowWesternOrSamar;
  if (isTargetBiliran) return isRowBiliran;

  return p.includes(t) || t.includes(p);
}

export function resolveProvinceCode(provNameOrCode, schemas) {
  if (!provNameOrCode || provNameOrCode === 'ALL') return null;
  const pUpper = String(provNameOrCode).trim().toUpperCase();

  // 1. Direct code or exact name match
  if (pUpper === 'SLE' || pUpper === 'SOUTHERN LEYTE') return 'SLE';
  if (pUpper === 'NSA' || pUpper === 'NORTHERN SAMAR') return 'NSA';
  if (pUpper === 'ESA' || pUpper === 'EASTERN SAMAR') return 'ESA';
  if (pUpper === 'BIL' || pUpper === 'BILIRAN') return 'BIL';
  if (pUpper === 'LEY' || pUpper === 'LEYTE') return 'LEY';
  if (pUpper === 'SAM' || pUpper === 'WSAM' || pUpper === 'WESTERN SAMAR' || pUpper === 'SAMAR') return 'SAM';

  // 2. Specific multi-word compound checks first (prevent Leyte matching Southern Leyte, or Samar matching Eastern/Northern)
  if (pUpper.includes('SOUTHERN LEYTE') || pUpper.includes('SLE')) return 'SLE';
  if (pUpper.includes('NORTHERN SAMAR') || pUpper.includes('NSA')) return 'NSA';
  if (pUpper.includes('EASTERN SAMAR') || pUpper.includes('ESA')) return 'ESA';
  if (pUpper.includes('WESTERN SAMAR') || pUpper.includes('WSAM')) return 'SAM';
  if (pUpper.includes('BILIRAN') || pUpper.includes('BIL')) return 'BIL';

  // 3. Single-word checks with exclusion of compound provinces
  if (pUpper.includes('LEYTE') && !pUpper.includes('SOUTHERN')) return 'LEY';
  if (pUpper.includes('SAMAR') && !pUpper.includes('NORTHERN') && !pUpper.includes('EASTERN') && !pUpper.includes('WESTERN')) return 'SAM';

  // 4. Registry fallback if registry has exact custom matches
  const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  for (const n of provNodes) {
    if (n.code.toUpperCase() === pUpper) return n.code;
    const nName = n.provinceName.toUpperCase();
    if (pUpper === nName) return n.code;
  }

  return null;
}

export function getWhereaboutsRowDisplayValue(row, colKey, cfg) {
  if (!row) return '';
  if (colKey === 'province') return row.province || 'Unknown';
  if (colKey === 'municipality') return row.municipality || '—';
  if (colKey === 'barangay') return row.barangay || '—';
  if (colKey === 'landOwner') return row.landOwner || '—';
  if (colKey === 'titleNumber') return row.titleNumber || '—';
  if (colKey === 'lhid') return formatLhidDisplay(row.lhid) || '—';
  if (colKey === 'target') return row.target || 'Current';
  if (colKey === 'stage') return row.currentStatus || row.stage || '—';
  if (colKey === 'targetYear' || colKey === 'year' || colKey === 'pipelineYear' || colKey === 'reportYear') {
    return formatYearDisplay(row[colKey]) || '—';
  }
  if (isReportedMonthKey(colKey)) {
    return formatReportedMonthDisplay(row[colKey]);
  }
  if (row.datesMap && colKey in row.datesMap) {
    const raw = row.datesMap[colKey];
    if (raw && cfg?.dates?.find((d) => d.key === colKey)?.isMonth) {
      return formatReportedMonthDisplay(raw);
    }
    return raw || '';
  }
  return String(row[colKey] || '');
}

export function canonicalizeProvinceName(prov, schemas) {
  const p = String(prov || '').trim();
  if (!p) return '';
  const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  for (const node of provNodes) {
    if (matchProvinceName(p, node.provinceName)) {
      return node.provinceName;
    }
  }
  return p;
}

export function getWhereaboutsColFilterLabel(filterSpec, fallback = '') {
  if (!filterSpec) return fallback;
  if (Array.isArray(filterSpec.values)) {
    const valid = filterSpec.values.filter((v) => v && v !== 'ALL');
    if (valid.length === 0) return fallback;
    if (valid.length === 1) return valid[0] === '__BLANK__' ? '(Blank)' : valid[0];
    if (valid.length === 2) return valid.map((v) => (v === '__BLANK__' ? '(Blank)' : v)).join(', ');
    return `${valid.length} selected`;
  }
  const val = String(filterSpec.value ?? '').trim();
  if (!val || val === 'ALL') return fallback;
  if (val === '__BLANK__') return '(Blank)';
  return val;
}

export function matchesWhereaboutsColFilter(row, colKey, spec, cfg) {
  if (!spec) return true;
  if (Array.isArray(spec.values)) {
    if (spec.values.length === 0) return true;
    return spec.values.some((v) => matchesSingleWhereaboutsColVal(row, colKey, v, spec.mode || 'exact', cfg));
  }
  if (!spec.value || spec.value === 'ALL') return true;
  return matchesSingleWhereaboutsColVal(row, colKey, spec.value, spec.mode || 'exact', cfg);
}

function matchesSingleWhereaboutsColVal(row, colKey, val, mode = 'exact', cfg) {
  const v = String(val ?? '').trim();
  if (!v || v === 'ALL') return true;
  const rawCell = getWhereaboutsRowDisplayValue(row, colKey, cfg);
  const cellVal = String(rawCell ?? '').trim();

  if (v === '__BLANK__') {
    return !cellVal || cellVal === '—' || cellVal === 'Undated / Pending';
  }

  if (colKey === 'province') {
    return matchProvinceName(cellVal, v);
  }

  if (colKey === 'landOwner') {
    const combined = `${row.landOwner || ''} ${row.titleNumber || ''}`.toLowerCase();
    return combined.includes(v.toLowerCase());
  }

  if (mode === 'exact') {
    return cellVal.toLowerCase() === v.toLowerCase();
  }
  return cellVal.toLowerCase().includes(v.toLowerCase());
}

export function getWhereaboutsColumnFilterValues(ctx, viewKey, colKey) {
  const cfg = WHEREABOUTS_CONFIGS[viewKey];
  if (!cfg) return { col: null, blankCount: 0, totalRows: 0, values: [] };

  const {
    state,
    analytics = ctx.analytics || ctx.state?.analytics || {},
    schemas,
    provinceScope,
    whereaboutsColFilters = {},
    whereaboutsProvinceFilter = {},
    whereaboutsStatusFilter = {},
    whereaboutsTargetYearFilter = {},
    whereaboutsSearch = {}
  } = ctx;

  const rawRows = (state?.optool?.[cfg.tabName] || []).map((r, i) => ({ ...r, __originalIndex: i }));
  const dbRows = state?.optool?.Database || [];
  const dbMap = new Map();
  for (const db of dbRows) {
    const rawKey = String(db.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(db.lhid).toLowerCase();
    if (cleanKey && !dbMap.has(cleanKey)) dbMap.set(cleanKey, db);
    if (rawKey && !dbMap.has(rawKey)) dbMap.set(rawKey, db);
  }

  const enrichedRows = rawRows.map((row) => {
    const rawKey = String(row.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(row.lhid).toLowerCase();
    const db = (cleanKey ? dbMap.get(cleanKey) : null) || (rawKey ? dbMap.get(rawKey) : null) || {};
    const carpableNum = parseNumericValue(db.totalArea || row.totalArea || db.carpable || row.carpable || row.areaHas || row.areaHas1 || row.areaHas2 || row.computedArea || 0);
    const provName = db.province || row.province || (provinceScope ? provinceScope.provinceName : 'Unknown');
    const muniName = db.municipality || row.municipality || '—';
    const brgyName = db.barangay || row.barangay || '—';
    const titleNum = db.titleNumber || row.titleNumber || row.rodTitleNo || row.titleOrTaxDecNo || '—';
    const landOwner = db.landOwner || row.landOwner || (row.loLastName ? `${row.loLastName}, ${row.loFirstName || ''}` : '') || row.arbName || '—';
    const lotNum = db.lotNumber || row.lotNumber || row.lotNo || '—';
    const subLotNum = db.subLotNumber || row.subLotNumber || '—';
    const marpoConcerned = row.marpoConcerned || db.marpoConcerned || '—';

    const datesMap = {};
    let populatedDatesCount = 0;
    for (const d of cfg.dates) {
      let rawVal = String(row[d.key] || '').trim();
      if (!rawVal && viewKey === 'mov-whereabouts') {
        if (d.key === 'ppuDate') {
          rawVal = String(row['PPU Date'] || row['PPU DATE'] || row['WITH PPU DATE'] || row.ppu || row.B || '').trim();
        } else if (d.key === 'dateReceivedDarpo') {
          rawVal = String(row['Date Received at DARPO'] || row['Date Received DARPO'] || row['Received DARPO'] || row['WITH RECEIVED DARPO'] || row['RECEIVED DARPO'] || row.date_received_darpo || row.D || '').trim();
        } else if (d.key === 'dateOfMov') {
          rawVal = String(row['Date of MOV'] || row['DATE OF MOV'] || row['WITH DATE OF MOV'] || row['MOV Date'] || row.date_of_mov || row.F || '').trim();
        } else if (d.key === 'dateTransLbpAoc') {
          rawVal = String(row['Date Trans to LBP/AOC'] || row['Date Transmitted to LBP/AOC'] || row['TRANS TO LBP/AOC'] || row['WITH TRANS TO LBP/AOC'] || row['Trans to LBP/AOC'] || row.date_trans_lbp_aoc || row.G || '').trim();
        } else if (d.key === 'reportedMonth') {
          rawVal = String(row['Reported Month'] || row['REPORTED MONTH'] || row['WITH REPORTED MONTH'] || row['Month Reported'] || row.monthReported || row.K || '').trim();
        }
      }
      if (!rawVal && d.key === 'dateAcceptedDenrSmd') {
        rawVal = String(
          row['Date Accepted by DENR-SMD\nDATE'] ||
          row['Date Accepted by DENR-SMD DATE'] ||
          row['Date Accepted by DENR-SMD'] ||
          row['Date accepted by DENR-SMD'] ||
          row.date_accepted_denr_smd ||
          row.dateAcceptedDenr ||
          row.dateAccepted ||
          row.AC ||
          ''
        ).trim();
      }
      datesMap[d.key] = rawVal;
      if (isMilestoneDatePopulated(rawVal)) populatedDatesCount++;
    }
    const isAllDatesPopulated = populatedDatesCount === cfg.dates.length;
    let stage = '';
    let stageBadge = '';
    if (viewKey === 'survey-whereabouts') {
      const apStatus = String(row.currentStatus || '').trim();
      const derived = resolveSurveyCurrentStatus(row).currentStatus;
      stage = apStatus || derived || 'Pending Survey';
      stageBadge = getSurveyStatusBadgeClass(stage);
    } else {
      const resolved = cfg.resolveStage({ ...row, ...datesMap });
      stage = resolved.stage;
      stageBadge = resolved.badge;
    }

    let rowTargetYear = row.targetYear || row['Year Target'] || row['YEAR TARGET'] || row['Target Year'] || row['TARGET YEAR'] || row.year || '';
    if (!rowTargetYear && viewKey === 'mov-whereabouts' && row.M) {
      rowTargetYear = row.M;
    }
    if (!rowTargetYear) {
      rowTargetYear = db.targetYear || db.year || '';
    }
    const ymTarget = String(rowTargetYear).trim().replace(/\.0$/, '').match(/\b(20\d{2})\b/);
    const resolvedTargetYear = ymTarget ? ymTarget[1] : String(rowTargetYear).trim();

    return {
      ...row,
      lhid: formatLhidDisplay(row.lhid || db.lhid || '') || '—',
      province: provName,
      municipality: muniName,
      barangay: brgyName,
      titleNumber: titleNum,
      landOwner: landOwner,
      lotNumber: lotNum,
      subLotNumber: subLotNum,
      marpoConcerned,
      totalArea: carpableNum,
      carpable: carpableNum,
      areaHas: carpableNum,
      targetYear: resolvedTargetYear,
      currentStatus: row.currentStatus || stage,
      datesMap,
      populatedDatesCount,
      isAllDatesPopulated,
      stage,
      stageBadge
    };
  });

  const activeColFilters = { ...(whereaboutsColFilters[viewKey] || {}) };
  delete activeColFilters[colKey];

  const curYear = new Date().getFullYear();
  const searchVal = whereaboutsSearch[viewKey] || '';
  const provFilterSpec = colKey === 'province' ? null : activeColFilters.province;
  const provFilterVal = provFilterSpec?.value || whereaboutsProvinceFilter[viewKey] || 'ALL';
  let selectedProvs = [];
  if (provFilterSpec && Array.isArray(provFilterSpec.values) && provFilterSpec.values.length > 0) {
    selectedProvs = provFilterSpec.values.filter((v) => v && v !== 'ALL');
  } else if (provFilterVal && provFilterVal !== 'ALL') {
    selectedProvs = [provFilterVal];
  }
  const statusFilterVal = colKey === 'stage' ? 'ALL' : (activeColFilters.stage?.value || whereaboutsStatusFilter[viewKey] || 'ALL');
  const targetYearFilterVal = whereaboutsTargetYearFilter[viewKey] || 'ALL';

  let matching = enrichedRows.filter((r) => {
    if (provinceScope && r.province && !r.province.toUpperCase().includes(provinceScope.code)) {
      const pNorm = r.province.toUpperCase();
      if (!pNorm.includes(provinceScope.provinceName.toUpperCase())) return false;
    }
    if (selectedProvs.length > 0) {
      if (!selectedProvs.some((p) => matchProvinceName(r.province, p))) return false;
    }
    const isTargetYearFilterableView = viewKey === 'cf-whereabouts' || viewKey === 'mov-whereabouts' || viewKey === 'regdist-whereabouts' || viewKey === 'installation-whereabouts' || viewKey === 'survey-whereabouts';
    if (isTargetYearFilterableView && targetYearFilterVal !== 'ALL') {
      if (!matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear)) return false;
    }
    for (const [k, spec] of Object.entries(activeColFilters)) {
      if (k === colKey || k === 'province') continue;
      if (!matchesWhereaboutsColFilter(r, k, spec, cfg)) return false;
    }
    if (statusFilterVal !== 'ALL') {
      if (statusFilterVal === 'all_complete' && !r.isAllDatesPopulated) return false;
      if (statusFilterVal === 'pending' && r.isAllDatesPopulated) return false;
      if (statusFilterVal.startsWith('with_')) {
        const dKey = statusFilterVal.replace('with_', '');
        if (!r.datesMap[dKey]) return false;
      } else {
        const rowStatus = String(r.currentStatus || r.stage || '').trim().toLowerCase();
        const targetStatus = String(statusFilterVal).trim().toLowerCase();
        if (rowStatus !== targetStatus && !rowStatus.includes(targetStatus)) return false;
      }
    }
    if (searchVal) {
      const dateText = Object.values(r.datesMap).join(' ');
      const hay = `${r.lhid} ${r.province} ${r.municipality} ${r.barangay} ${r.landOwner} ${r.titleNumber} ${r.lotNumber} ${r.subLotNumber} ${r.marpoConcerned || ''} ${dateText} ${r.stage}`.toLowerCase();
      if (!hay.includes(searchVal.toLowerCase())) return false;
    }
    return true;
  });

  let colLabel = colKey;
  let colType = 'text';
  if (colKey === 'province') colLabel = 'Province';
  else if (colKey === 'municipality') colLabel = 'Municipality';
  else if (colKey === 'landOwner') colLabel = 'Landowner / Title';
  else if (colKey === 'lhid') colLabel = 'LHID';
  else if (colKey === 'target') colLabel = cfg.extraColHeader || 'Target';
  else if (colKey === 'stage') colLabel = 'Whereabouts Status';
  else {
    const dObj = cfg.dates.find((d) => d.key === colKey);
    if (dObj) {
      colLabel = dObj.label;
      colType = dObj.isMonth ? 'month' : 'date';
    }
  }

  const counts = new Map();
  let blankCount = 0;

  for (const r of matching) {
    let rawVal = '';
    if (colKey === 'province') {
      rawVal = canonicalizeProvinceName(r.province, schemas);
    } else if (colKey === 'municipality') {
      rawVal = r.municipality;
    } else if (colKey === 'landOwner') {
      rawVal = r.landOwner;
    } else if (colKey === 'lhid') {
      rawVal = formatLhidDisplay(r.lhid);
    } else if (colKey === 'target') {
      rawVal = r.target || 'Current';
    } else if (colKey === 'stage') {
      rawVal = r.stage;
    } else if (colKey === 'targetYear' || colKey === 'year' || colKey === 'pipelineYear' || colKey === 'reportYear') {
      rawVal = formatYearDisplay(r[colKey]);
    } else if (isReportedMonthKey(colKey)) {
      rawVal = formatReportedMonthDisplay(r[colKey]);
    } else if (r.datesMap && colKey in r.datesMap) {
      rawVal = r.datesMap[colKey];
      if (rawVal && cfg.dates.find((d) => d.key === colKey)?.isMonth) {
        rawVal = formatReportedMonthDisplay(rawVal);
      }
    } else {
      rawVal = String(r[colKey] || '');
    }

    const val = String(rawVal ?? '').trim();
    if (!val || val === '—' || val === 'Undated / Pending') {
      blankCount++;
    } else {
      counts.set(val, (counts.get(val) || 0) + 1);
    }
  }

  if (colKey === 'province') {
    const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
    for (const p of provNodes) {
      if (!counts.has(p.provinceName)) {
        counts.set(p.provinceName, 0);
      }
    }
  }

  const values = Array.from(counts.entries())
    .sort((a, b) => {
      if (a[1] > 0 && b[1] === 0) return -1;
      if (a[1] === 0 && b[1] > 0) return 1;
      return a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' });
    })
    .map(([value, count]) => ({ value, count }));

  return {
    col: { key: colKey, label: colLabel, type: colType },
    blankCount,
    totalRows: matching.length,
    values
  };
}

export function renderMilestoneWhereaboutsView(ctx, cfg) {
  const {
    state,
    analytics = ctx.analytics || ctx.state?.analytics || {},
    schemas,
    provinceScope,
    whereaboutsSearch = {},
    whereaboutsProvinceFilter = {},
    whereaboutsStatusFilter = {},
    whereaboutsTargetYearFilter = {},
    whereaboutsColFilters = {},
    whereaboutsShowGraph = {},
    whereaboutsGraphMode = {},
    whereaboutsPage = {},
    whereaboutsPageSize = {},
    surveyMetricMode = 'both',
    surveyIndicatorTab = 'all',
    cfMetricMode = 'both',
    cfTableLayout = 'standard'
  } = ctx;

  const viewKey = cfg.viewKey;
  const activeColFilters = whereaboutsColFilters[viewKey] || {};
  const searchVal = whereaboutsSearch[viewKey] || '';
  const provFilterVal = activeColFilters.province?.value || whereaboutsProvinceFilter[viewKey] || 'ALL';
  const statusFilterVal = activeColFilters.stage?.value || whereaboutsStatusFilter[viewKey] || 'ALL';
  const pageVal = whereaboutsPage[viewKey] || 1;
  const targetYearFilterVal = whereaboutsTargetYearFilter[viewKey] || 'ALL';
  const isCfWhereabouts = viewKey === 'cf-whereabouts';
  const isSurveyWhereabouts = viewKey === 'survey-whereabouts';
  const isMovWhereabouts = viewKey === 'mov-whereabouts';
  const isRegDistWhereabouts = viewKey === 'regdist-whereabouts';
  const isInstallationWhereabouts = viewKey === 'installation-whereabouts';
  const isMilestoneTrackingView = isCfWhereabouts || isMovWhereabouts || isRegDistWhereabouts || isInstallationWhereabouts;
  const showGraphVal = isMilestoneTrackingView || isSurveyWhereabouts
    ? Boolean(whereaboutsShowGraph[viewKey])
    : whereaboutsShowGraph[viewKey] !== false;
  const graphMode = whereaboutsGraphMode[viewKey] || 'graph';

  const unFilteredRawRows = state?.optool?.[cfg.tabName] || [];
  const seenWhereaboutsKeys = new Set();
  const rawRows = [];
  let originalIndexCounter = 0;
  for (const r of unFilteredRawRows) {
    if (!r || typeof r !== 'object') continue;
    const key = getOptoolRowKey(cfg.tabName, r);
    if (key) {
      if (seenWhereaboutsKeys.has(key)) {
        originalIndexCounter++;
        continue;
      }
      seenWhereaboutsKeys.add(key);
    }
    rawRows.push({ ...r, __originalIndex: originalIndexCounter++ });
  }
  const dbRows = state?.optool?.Database || [];
  const dbMap = new Map();
  for (const db of dbRows) {
    const rawKey = String(db.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(db.lhid).toLowerCase();
    if (cleanKey && !dbMap.has(cleanKey)) dbMap.set(cleanKey, db);
    if (rawKey && !dbMap.has(rawKey)) dbMap.set(rawKey, db);
  }

  // Enrich each row with Database parcel attributes
  const enrichedRows = rawRows.map((row) => {
    const rawKey = String(row.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(row.lhid).toLowerCase();
    const db = (cleanKey ? dbMap.get(cleanKey) : null) || (rawKey ? dbMap.get(rawKey) : null) || {};
    const carpableNum = parseNumericValue(db.totalArea || row.totalArea || db.carpable || row.carpable || row.areaHas || row.areaHas1 || row.areaHas2 || row.computedArea || 0);
    const provName = db.province || row.province || (provinceScope ? provinceScope.provinceName : 'Unknown');
    const muniName = db.municipality || row.municipality || '—';
    const brgyName = db.barangay || row.barangay || '—';
    const titleNum = db.titleNumber || row.titleNumber || row.rodTitleNo || row.titleOrTaxDecNo || '—';
    const landOwner = db.landOwner || row.landOwner || (row.loLastName ? `${row.loLastName}, ${row.loFirstName || ''}` : '') || row.arbName || '—';
    const lotNum = db.lotNumber || row.lotNumber || row.lotNo || '—';
    const subLotNum = db.subLotNumber || row.subLotNumber || '—';
    const marpoConcerned = row.marpoConcerned || db.marpoConcerned || '—';

    // Dates map
    const datesMap = {};
    let populatedDatesCount = 0;
    for (const d of cfg.dates) {
      let rawVal = String(row[d.key] || '').trim();
      if (!rawVal && viewKey === 'mov-whereabouts') {
        if (d.key === 'ppuDate') {
          rawVal = String(row['PPU Date'] || row['PPU DATE'] || row['WITH PPU DATE'] || row.ppu || row.B || '').trim();
        } else if (d.key === 'dateReceivedDarpo') {
          rawVal = String(row['Date Received at DARPO'] || row['Date Received DARPO'] || row['Received DARPO'] || row['WITH RECEIVED DARPO'] || row['RECEIVED DARPO'] || row.date_received_darpo || row.D || '').trim();
        } else if (d.key === 'dateOfMov') {
          rawVal = String(row['Date of MOV'] || row['DATE OF MOV'] || row['WITH DATE OF MOV'] || row['MOV Date'] || row.date_of_mov || row.F || '').trim();
        } else if (d.key === 'dateTransLbpAoc') {
          rawVal = String(row['Date Trans to LBP/AOC'] || row['Date Transmitted to LBP/AOC'] || row['TRANS TO LBP/AOC'] || row['WITH TRANS TO LBP/AOC'] || row['Trans to LBP/AOC'] || row.date_trans_lbp_aoc || row.G || '').trim();
        } else if (d.key === 'reportedMonth') {
          rawVal = String(row['Reported Month'] || row['REPORTED MONTH'] || row['WITH REPORTED MONTH'] || row['Month Reported'] || row.monthReported || row.K || '').trim();
        }
      }
      if (!rawVal && d.key === 'dateAcceptedDenrSmd') {
        rawVal = String(
          row['Date Accepted by DENR-SMD\nDATE'] ||
          row['Date Accepted by DENR-SMD DATE'] ||
          row['Date Accepted by DENR-SMD'] ||
          row['Date accepted by DENR-SMD'] ||
          row.date_accepted_denr_smd ||
          row.dateAcceptedDenr ||
          row.dateAccepted ||
          row.AC ||
          ''
        ).trim();
      }
      datesMap[d.key] = rawVal;
      if (isMilestoneDatePopulated(rawVal)) populatedDatesCount++;
    }
    const isAllDatesPopulated = populatedDatesCount === cfg.dates.length;
    let stage = '';
    let stageBadge = '';
    if (viewKey === 'survey-whereabouts') {
      const apStatus = String(row.currentStatus || '').trim();
      const derived = resolveSurveyCurrentStatus(row).currentStatus;
      stage = apStatus || derived || 'Pending Survey';
      stageBadge = getSurveyStatusBadgeClass(stage);
    } else {
      const resolved = cfg.resolveStage({ ...row, ...datesMap });
      stage = resolved.stage;
      stageBadge = resolved.badge;
    }

    let rowTargetYear = row.targetYear || row['Year Target'] || row['YEAR TARGET'] || row['Target Year'] || row['TARGET YEAR'] || row.year || '';
    if (!rowTargetYear && viewKey === 'mov-whereabouts' && row.M) {
      rowTargetYear = row.M;
    }
    if (!rowTargetYear) {
      rowTargetYear = db.targetYear || db.year || '';
    }
    const ymTarget = String(rowTargetYear).trim().replace(/\.0$/, '').match(/\b(20\d{2})\b/);
    const resolvedTargetYear = ymTarget ? ymTarget[1] : String(rowTargetYear).trim();

    return {
      ...row,
      lhid: formatLhidDisplay(row.lhid || db.lhid || '') || '—',
      province: provName,
      municipality: muniName,
      barangay: brgyName,
      titleNumber: titleNum,
      landOwner: landOwner,
      lotNumber: lotNum,
      subLotNumber: subLotNum,
      marpoConcerned,
      totalArea: carpableNum,
      carpable: carpableNum,
      areaHas: carpableNum,
      targetYear: resolvedTargetYear,
      currentStatus: row.currentStatus || stage,
      datesMap,
      populatedDatesCount,
      isAllDatesPopulated,
      stage,
      stageBadge
    };
  });

  const totalCount = enrichedRows.length;
  const totalArea = enrichedRows.reduce((sum, r) => sum + r.carpable, 0);
  const pct = (part, whole) => (whole > 0 ? ((part / whole) * 100).toFixed(1) : '0.0');

  // Filter scope rows by active province, search, status, and column filters
  const curYear = new Date().getFullYear();
  let scopeRows = enrichedRows;

  // 1. Province filter (from column dropdown or toolbar)
  const provFilterSpec = activeColFilters.province;
  let selectedProvs = [];
  if (provFilterSpec && Array.isArray(provFilterSpec.values) && provFilterSpec.values.length > 0) {
    selectedProvs = provFilterSpec.values.filter((v) => v && v !== 'ALL');
  } else if (provFilterVal && provFilterVal !== 'ALL') {
    selectedProvs = [provFilterVal];
  }

  if (selectedProvs.length > 0) {
    scopeRows = scopeRows.filter((r) => selectedProvs.some((p) => matchProvinceName(r.province, p)));
  }

  // 2. Additional column filters (municipality, landowner, dates, target, stage, lhid)
  for (const [k, spec] of Object.entries(activeColFilters)) {
    if (k === 'province') continue; // Handled above
    scopeRows = scopeRows.filter((r) => matchesWhereaboutsColFilter(r, k, spec, cfg));
  }

  // 3. Status filter (if set from toolbar and not overridden by column filter)
  if (statusFilterVal !== 'ALL' && !activeColFilters.stage) {
    if (statusFilterVal === 'all_complete') {
      scopeRows = scopeRows.filter((r) => r.isAllDatesPopulated);
    } else if (statusFilterVal === 'pending') {
      scopeRows = scopeRows.filter((r) => !r.isAllDatesPopulated);
    } else if (statusFilterVal.startsWith('with_')) {
      const dKey = statusFilterVal.replace('with_', '');
      scopeRows = scopeRows.filter((r) => Boolean(r.datesMap[dKey]));
    } else {
      scopeRows = scopeRows.filter((r) => {
        const rowStatus = String(r.currentStatus || r.stage || '').trim().toLowerCase();
        const targetStatus = String(statusFilterVal).trim().toLowerCase();
        return rowStatus === targetStatus || rowStatus.includes(targetStatus);
      });
    }
  }

  // 4. Search query
  const q = (searchVal || '').trim().toLowerCase();
  if (q) {
    scopeRows = scopeRows.filter((r) => {
      const dateText = Object.values(r.datesMap).join(' ');
      const hay = `${r.lhid} ${r.province} ${r.municipality} ${r.barangay} ${r.landOwner} ${r.titleNumber} ${r.lotNumber} ${r.subLotNumber} ${r.marpoConcerned || ''} ${dateText} ${r.stage}`.toLowerCase();
      return hay.includes(q);
    });
  }

  // Scope summary metrics (Filtered by Province & Column Filters!)
  const scopeCount = scopeRows.length;
  const scopeArea = scopeRows.reduce((s, r) => s + r.carpable, 0);
  const scopeDateMetrics = cfg.dates.map((d) => {
    const matched = scopeRows.filter((r) => Boolean(r.datesMap[d.key]));
    return {
      ...d,
      count: matched.length,
      area: matched.reduce((s, r) => s + r.carpable, 0),
      rate: pct(matched.length, scopeCount)
    };
  });
  const scopeAllCompleteRows = scopeRows.filter((r) => r.isAllDatesPopulated);
  const scopeAllCompleteCount = scopeAllCompleteRows.length;
  const scopeAllCompleteArea = scopeAllCompleteRows.reduce((s, r) => s + r.carpable, 0);
  const scopePendingCount = scopeCount - scopeAllCompleteCount;

  // Compute summary count & area for each configured date across all enrichedRows (for matrix)
  const dateMetrics = cfg.dates.map((d) => {
    const matched = enrichedRows.filter((r) => Boolean(r.datesMap[d.key]));
    return {
      ...d,
      count: matched.length,
      area: matched.reduce((s, r) => s + r.carpable, 0),
      rate: pct(matched.length, totalCount)
    };
  });

  const allCompleteRows = enrichedRows.filter((r) => r.isAllDatesPopulated);
  const allCompleteCount = allCompleteRows.length;
  const allCompleteArea = allCompleteRows.reduce((s, r) => s + r.carpable, 0);
  const pendingCount = totalCount - allCompleteCount;

  // Provincial Summary Matrix
  const provNodes = (schemas?.registry || []).filter((n) => n.role === 'Provincial Node');
  const provMap = new Map();
  for (const n of provNodes) {
    provMap.set(n.provinceName.toUpperCase(), {
      name: n.provinceName,
      code: n.code,
      total: 0,
      area: 0,
      dateCounts: {},
      completeCount: 0
    });
  }

  for (const r of enrichedRows) {
    const pKey = String(r.province || '').trim().toUpperCase();
    let pObj = provMap.get(pKey);
    if (!pObj) {
      for (const [k, v] of provMap.entries()) {
        if (pKey.includes(k) || k.includes(pKey)) {
          pObj = v;
          break;
        }
      }
    }
    if (!pObj) {
      pObj = {
        name: r.province || 'Other',
        code: 'OTHER',
        total: 0,
        area: 0,
        dateCounts: {},
        completeCount: 0
      };
      provMap.set(pKey, pObj);
    }
    pObj.total += 1;
    pObj.area += r.carpable;
    for (const d of cfg.dates) {
      if (r.datesMap[d.key]) {
        pObj.dateCounts[d.key] = (pObj.dateCounts[d.key] || 0) + 1;
      }
    }
    if (r.isAllDatesPopulated) pObj.completeCount += 1;
  }
  const provSummaryList = Array.from(provMap.values()).filter(
    (p) => !provinceScope || p.code === provinceScope.code
  );

  // Reported Month Summary Matrix
  const monthKeyObj = cfg.dates.find((d) => d.isMonth) || { key: 'reportedMonth' };
  const monthMap = new Map();
  for (const r of enrichedRows) {
    const rawM = r[monthKeyObj.key] || r.reportedMonth || r.monthReported || '';
    const mLabel = rawM ? formatReportedMonthDisplay(rawM) : 'Undated / Pending';
    if (!monthMap.has(mLabel)) {
      monthMap.set(mLabel, { label: mLabel, total: 0, area: 0, completeCount: 0 });
    }
    const mObj = monthMap.get(mLabel);
    mObj.total += 1;
    mObj.area += r.carpable;
    if (r.isAllDatesPopulated) mObj.completeCount += 1;
  }
  const monthSummaryList = Array.from(monthMap.values()).sort((a, b) => {
    if (a.label === 'Undated / Pending') return 1;
    if (b.label === 'Undated / Pending') return -1;
    return b.total - a.total;
  });

  // Table rows: filter scopeRows by target year (for CF, MOV, RegDist, Installation, and Survey Whereabouts)
  let filteredRows = scopeRows;
  if ((isMilestoneTrackingView || isSurveyWhereabouts) && targetYearFilterVal !== 'ALL') {
    filteredRows = filteredRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));
  }
  const cfSurveyFilterVal = String(ctx.cfSurveyFilter || 'ALL');
  if (cfg.tabName === 'CF(DOC)' && cfSurveyFilterVal !== 'ALL') {
    const filterNorm = cfSurveyFilterVal.toLowerCase();
    filteredRows = filteredRows.filter((r) => {
      const req = String(r.surveyRequirement || r['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
      if (filterNorm.includes('not needing')) return req.includes('not needing');
      if (filterNorm.includes('needing')) return req.includes('needing') && !req.includes('not needing');
      return true;
    });
  }

  // Pagination & Page Size
  const rawPageSizeVal = whereaboutsPageSize[viewKey] || 50;
  const isShowAllRows = String(rawPageSizeVal).toUpperCase() === 'ALL';
  const totalFiltered = filteredRows.length;
  const totalFilteredArea = Number(filteredRows.reduce((sum, r) => sum + parseNumericValue(r.carpable || 0), 0).toFixed(4));
  const pageSize = isShowAllRows ? (totalFiltered || 50) : (Number(rawPageSizeVal) || 50);
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const currentPage = Math.min(Math.max(1, Number(pageVal) || 1), totalPages);
  const showingFrom = totalFiltered === 0 ? 0 : (currentPage - 1) * pageSize + 1;
  const showingTo = Math.min(totalFiltered, currentPage * pageSize);
  const showingRange = totalFiltered === 0
    ? '0'
    : showingFrom === showingTo
      ? `${showingFrom.toLocaleString()}`
      : `${showingFrom.toLocaleString()}–${showingTo.toLocaleString()}`;
  const pagedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Top KPI Cards for Milestone Whereabouts (Dynamically filtered by Province & Column Filters!)
  let cfKpiHtml = '';
  let cfStatusTableHtml = '';
  let cfTargetYears = ['ALL'];
  if (isMilestoneTrackingView) {
    const nepMsKey = getNepMilestoneKey(viewKey);
    // 1. Available Target Years (4-digit calendar years only, based on target year column)
    const targetYearSet = new Set();
    targetYearSet.add(String(curYear));
    targetYearSet.add(String(curYear - 1));
    targetYearSet.add(String(curYear + 1));
    if (state?.nepMilestoneListByYear) {
      for (const y of Object.keys(state.nepMilestoneListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (analytics?.nepMilestoneListByYear) {
      for (const y of Object.keys(analytics.nepMilestoneListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (state?.nepTargetsByYear) {
      for (const y of Object.keys(state.nepTargetsByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (analytics?.nepTargetsByYear) {
      for (const y of Object.keys(analytics.nepTargetsByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (state?.nepProvinceListByYear) {
      for (const y of Object.keys(state.nepProvinceListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    for (const pData of Object.values(state?.nepMilestoneList?.[nepMsKey] || {})) {
      if (pData?.year) {
        const m = String(pData.year).match(/\b(20\d{2})\b/);
        if (m) targetYearSet.add(m[1]);
      }
    }
    for (const r of enrichedRows) {
      const yrVal = String(r.targetYear || r.year || '').trim();
      const m = yrVal.match(/\b(20\d{2})\b/);
      if (m) {
        targetYearSet.add(m[1]);
      } else if (r.target) {
        const tm = String(r.target).match(/\b(20\d{2})\b/);
        if (tm) targetYearSet.add(tm[1]);
      }
      for (const dt of Object.values(r.datesMap || {})) {
        const dm = String(dt || '').match(/\b(20\d{2})\b/);
        if (dm) targetYearSet.add(dm[1]);
      }
    }
    const numYears = Array.from(targetYearSet)
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => Number(b) - Number(a));
    cfTargetYears = ['ALL', ...numYears];
    const allTargetYears = cfTargetYears;

    // 2. Global Target: based strictly on LAD Balance records from the Database worksheet per province
    let dbScopeRows = dbRows;
    if (provinceScope) {
      dbScopeRows = dbScopeRows.filter((r) => matchProvinceName(r.province, provinceScope.provinceName));
    }
    if (selectedProvs.length > 0) {
      dbScopeRows = dbScopeRows.filter((r) => selectedProvs.some((p) => matchProvinceName(r.province, p)));
    }

    const dbLadRows = dbScopeRows.filter((r) => isLadBalance(r));
    let globalTargetLhs = dbLadRows.length;
    let globalTargetArea = dbLadRows.reduce((sum, r) => {
      return sum + parseNumericValue(r.totalArea || r.carpable || r.areaHas || r.computedArea || 0);
    }, 0);

    // Fallback to nepMilestoneList / nepTargets if Database worksheet has no records
    const targetProvCodes = selectedProvs.map((p) => resolveProvinceCode(p, schemas)).filter(Boolean);
    const nepTargetMap = getWhereaboutsNepTargetMap(nepMsKey, targetYearFilterVal, state, analytics);
    const msMap = nepTargetMap || state?.nepMilestoneList?.[nepMsKey] || {};
    if (globalTargetLhs === 0 && globalTargetArea === 0) {
      if (targetProvCodes.length > 0) {
        for (const pCode of targetProvCodes) {
          const pData = msMap[pCode];
          globalTargetLhs += Math.max(0, Math.round(Number(pData?.lhs) || 0));
          globalTargetArea += Math.max(0, Number(pData?.area) || 0);
        }
      } else {
        for (const [pCode, pData] of Object.entries(msMap)) {
          if (provinceScope && pCode !== provinceScope.code) continue;
          globalTargetLhs += Math.max(0, Math.round(Number(pData?.lhs) || 0));
          globalTargetArea += Math.max(0, Number(pData?.area) || 0);
        }
        if (globalTargetLhs === 0 && globalTargetArea === 0) {
          const regTarget = state?.nepTargets?.[nepMsKey] || {};
          globalTargetLhs = Math.max(0, Math.round(Number(regTarget.targetCount) || 0));
          globalTargetArea = Math.max(0, Number(regTarget.targetAreaHas) || 0);
        }
      }
    }

    let targetBadgeText = '';
    if (selectedProvs.length === 1) {
      targetBadgeText = selectedProvs[0];
    } else if (selectedProvs.length > 1) {
      targetBadgeText = selectedProvs.length <= 2 ? selectedProvs.join(', ') : `${selectedProvs.length} Provinces`;
    } else {
      targetBadgeText = provinceScope ? provinceScope.provinceName : 'Region VIII';
    }

    // 3. Global Accomplishment (Dynamic based on filtered scopeRows!)
    const globalAccompLhs = scopeCount;
    const globalAccompArea = scopeArea;
    const accompBadgeText = targetBadgeText;

    // 4. Selected Year Target (Dynamic based on selected province & year strictly from Regional Hub NEP sheet)
    let selectedYearTargetLhs = 0;
    let selectedYearTargetArea = 0;
    if (nepTargetMap) {
      if (targetProvCodes.length > 0) {
        for (const pCode of targetProvCodes) {
          const pData = nepTargetMap[pCode];
          selectedYearTargetLhs += Math.max(0, Math.round(Number(pData?.lhs) || 0));
          selectedYearTargetArea += Math.max(0, Number(pData?.area) || 0);
        }
      } else {
        for (const [pCode, pData] of Object.entries(nepTargetMap)) {
          if (provinceScope && pCode !== provinceScope.code) continue;
          selectedYearTargetLhs += Math.max(0, Math.round(Number(pData?.lhs) || 0));
          selectedYearTargetArea += Math.max(0, Number(pData?.area) || 0);
        }
      }
    } else {
      // If no milestone target entered in nepMilestoneListByYear, check fallback nepMilestoneList or freeze at 0 (never fallback to Database counts on specific Year)
      const fallbackMsMap = state?.nepMilestoneList?.[nepMsKey] || analytics?.nepMilestoneList?.[nepMsKey];
      if (fallbackMsMap) {
        for (const [pCode, pData] of Object.entries(fallbackMsMap)) {
          if (provinceScope && pCode !== provinceScope.code) continue;
          if (targetProvCodes.length > 0 && !targetProvCodes.includes(pCode)) continue;
          selectedYearTargetLhs += Math.max(0, Math.round(Number(pData?.lhs) || 0));
          selectedYearTargetArea += Math.max(0, Number(pData?.area) || 0);
        }
      } else if (targetYearFilterVal === 'ALL') {
        selectedYearTargetLhs = globalTargetLhs;
        selectedYearTargetArea = globalTargetArea;
      } else {
        selectedYearTargetLhs = 0;
        selectedYearTargetArea = 0;
      }
    }
    selectedYearTargetArea = Number(selectedYearTargetArea.toFixed(4));

    // 5. Selected Year Actual Milestones (Filtered by both Target Year AND the active scope)
    const yearMatchingRows = scopeRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));

    // For backward compatibility with CF
    const fiRows = yearMatchingRows.filter((r) => Boolean(r.datesMap?.dateFiConducted || r.dateFiConducted));
    const prepRows = yearMatchingRows.filter((r) => Boolean(r.datesMap?.datePreparedSigned || r.datePreparedSigned));
    const repRows = yearMatchingRows.filter((r) => Boolean(r.datesMap?.reportedMonth || r.reportedMonth));

    const fiLhs = fiRows.length;
    const fiArea = fiRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);
    const prepLhs = prepRows.length;
    const prepArea = prepRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);
    const repLhs = repRows.length;
    const repArea = repRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);

    const isMovWhereabouts = viewKey === 'mov-whereabouts';
    const gridCols = isMovWhereabouts ? 3 : (1 + cfg.dates.length);
    const movGridClass = isMovWhereabouts ? 'mov-kpi-grid' : '';

    const cfNeedingRows = scopeRows.filter((r) => {
      const req = String(r.surveyRequirement || r['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
      return req.includes('needing') && !req.includes('not needing');
    });
    const cfNeedingLhs = cfNeedingRows.length;
    const cfNeedingArea = cfNeedingRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);

    const cfNotNeedingRows = scopeRows.filter((r) => {
      const req = String(r.surveyRequirement || r['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
      return req.includes('not needing');
    });
    const cfNotNeedingLhs = cfNotNeedingRows.length;
    const cfNotNeedingArea = cfNotNeedingRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);

    cfKpiHtml = `
      <!-- Row 1: Global Target & Global Accomplishment -->
      <section class="cf-kpi-global-grid">
        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Global Target (LAD Balance)</span>
            <span class="cf-kpi-badge">${esc(targetBadgeText)}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${globalTargetLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(globalTargetArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Global Accomplishment</span>
            <span class="cf-kpi-badge">${esc(accompBadgeText)}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${globalAccompLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(globalAccompArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>
      </section>

      ${viewKey === 'cf-whereabouts' ? `
      <!-- CF(DOC) Interactive Survey Requirement Split -->
      <section class="cf-kpi-global-grid" style="grid-template-columns: 1fr 1fr; margin-bottom: 12px;" aria-label="Survey Requirement Interactive Filter">
        <div class="cf-kpi-card cf-kpi-card-sm ${cfSurveyFilterVal === 'Needing Survey' ? 'cf-kpi-card-active' : ''}" 
             style="cursor:pointer;border-left:4px solid #f59e0b;" 
             data-cf-survey-kpi="Needing Survey"
             title="${cfSurveyFilterVal === 'Needing Survey' ? 'Active filter: Click to clear' : 'Click to filter table by Needing Survey'}">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title" style="display:flex;align-items:center;gap:6px;">
              <span>🔍</span> <strong>LHs Needing Survey</strong>
            </span>
            <span class="badge ${cfSurveyFilterVal === 'Needing Survey' ? 'badge-green' : 'badge-amber'}" style="font-size:10px;">
              ${cfSurveyFilterVal === 'Needing Survey' ? '✓ Filter Active' : 'Click to Filter'}
            </span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${cfNeedingLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(cfNeedingArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub" style="color:#b45309;font-weight:600;">Requires Cadastral/Field Inspection</div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm ${cfSurveyFilterVal === 'Not Needing Survey' ? 'cf-kpi-card-active' : ''}" 
             style="cursor:pointer;border-left:4px solid #10b981;" 
             data-cf-survey-kpi="Not Needing Survey"
             title="${cfSurveyFilterVal === 'Not Needing Survey' ? 'Active filter: Click to clear' : 'Click to filter table by Not Needing Survey'}">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title" style="display:flex;align-items:center;gap:6px;">
              <span>📋</span> <strong>LHs Not Needing Survey</strong>
            </span>
            <span class="badge ${cfSurveyFilterVal === 'Not Needing Survey' ? 'badge-green' : 'badge-blue'}" style="font-size:10px;">
              ${cfSurveyFilterVal === 'Not Needing Survey' ? '✓ Filter Active' : 'Click to Filter'}
            </span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${cfNotNeedingLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(cfNotNeedingArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub" style="color:#059669;font-weight:600;">Ready for Direct Documentation & Valuation</div>
        </div>
      </section>
      ` : ''}

      <!-- Row 2: Target Year & Milestone Cards (${isMovWhereabouts ? 'Row 1: [Target Year, PPU Date, Received DARPO], Row 2: [Date of MOV, Trans to LBP/AOC, Reported Month]' : 'Milestone Cards'}) -->
      <section class="cf-kpi-year-grid ${movGridClass}" style="grid-template-columns: repeat(${gridCols}, minmax(0, 1fr));">
        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Target Year: ${esc(targetYearFilterVal)}</span>
            ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${selectedYearTargetLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(selectedYearTargetArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        ${cfg.dates.map((d) => {
      const matchingRows = yearMatchingRows.filter((r) => {
        const val = r.datesMap?.[d.key] || r[d.key];
        if (!isMilestoneDatePopulated(val)) return false;
        if (viewKey === 'mov-whereabouts') {
          if (targetYearFilterVal !== 'ALL') {
            const rowY = String(r.targetYear || r['Year Target'] || r['YEAR TARGET'] || r['Target Year'] || r['TARGET YEAR'] || '').trim();
            const ym = rowY.match(/\b(20\d{2})\b/);
            if (ym && ym[1] !== targetYearFilterVal) return false;
          }
          if (d.key === 'reportedMonth') {
            const repMonth = String(val).trim();
            const ym = String(r.targetYear || '').trim().match(/\b(20\d{2})\b/);
            const rowTargetYear = ym ? Number(ym[1]) : (targetYearFilterVal !== 'ALL' ? Number(targetYearFilterVal) : null);
            if (rowTargetYear) {
              const wordMatch = repMonth.match(/\b([A-Za-z]+)\s*,?\s*(\d{4})\b/);
              if (wordMatch && Number(wordMatch[2]) !== rowTargetYear) {
                return false;
              }
            }
          }
        }
        return true;
      });
      const dLhs = matchingRows.length;
      const dArea = matchingRows.reduce((s, r) => s + (Number(r.carpable) || 0), 0);
      return `
            <div class="cf-kpi-card cf-kpi-card-sm">
              <div class="cf-kpi-header">
                <span class="cf-kpi-title">Total with ${esc(d.shortLabel)}</span>
                ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
              </div>
              <div class="cf-kpi-body">
                <div class="cf-kpi-stat">
                  <span class="cf-kpi-label">LHs</span>
                  <span class="cf-kpi-val">${dLhs.toLocaleString()}</span>
                </div>
                <div class="cf-kpi-stat">
                  <span class="cf-kpi-label">Area</span>
                  <span class="cf-kpi-val area">${fmtArea(dArea)}<span class="cf-kpi-unit">HAS</span></span>
                </div>
              </div>
            </div>
          `;
    }).join('')}
      </section>
    `;

    // 6. Provincial Milestone Tracking Table for CF, MOV, RegDist, Installation (NEP Target strictly from Regional Hub NEP Sheet)
    const isTargetYearAll = !targetYearFilterVal || targetYearFilterVal === 'ALL';

    const cfTableRows = DEFAULT_CF_PROVINCES.map((p) => {
      let targetLhs = 0;
      let targetArea = 0;

      if (nepTargetMap && nepTargetMap[p.code]) {
        const nepOverride = nepTargetMap[p.code];
        targetLhs = Math.max(0, Math.round(Number(nepOverride.lhs) || 0));
        targetArea = Math.max(0, Number(nepOverride.area) || 0);
      } else if (nepTargetMap) {
        // Milestone NEP target exists for this year in Hub sheet, but this province is 0
        targetLhs = 0;
        targetArea = 0;
      } else {
        // If specific target year is selected, display strictly based on Regional Hub Sheet Name NEP (do NOT fallback to Database parcel count)
        const fallbackMsMap = state?.nepMilestoneList?.[nepMsKey] || analytics?.nepMilestoneList?.[nepMsKey];
        if (fallbackMsMap && fallbackMsMap[p.code]) {
          targetLhs = Math.max(0, Math.round(Number(fallbackMsMap[p.code]?.lhs) || 0));
          targetArea = Math.max(0, Number(fallbackMsMap[p.code]?.area) || 0);
        } else if (!isTargetYearAll) {
          targetLhs = 0;
          targetArea = 0;
        } else {
          // Only when ALL years selected and no NEP targets configured at all, fallback to Database
          let dbProvRows = dbRows.filter((r) => matchProvinceName(r.province, p.name) || matchProvinceName(r.province, p.code));
          const ladDbProv = dbProvRows.filter((r) => isLadBalance(r));
          const activePool = ladDbProv.length > 0 ? ladDbProv : dbProvRows;
          const taggedDb = activePool.filter((r) => matchesMilestoneDatabaseTag(r, viewKey));
          if (taggedDb.length > 0) {
            targetLhs = taggedDb.length;
            targetArea = taggedDb.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || r.areaHas || 0), 0);
          } else {
            targetLhs = activePool.length;
            targetArea = activePool.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || r.areaHas || 0), 0);
          }
        }
      }
      targetArea = Number(targetArea.toFixed(4));

      let provRows = enrichedRows.filter((r) => matchProvinceName(r.province, p.name) || matchProvinceName(r.province, p.code));
      if (!isTargetYearAll) {
        provRows = provRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));
      }

      const statusLhs = provRows.length;
      const statusArea = Number(provRows.reduce((s, r) => s + parseNumericValue(r.carpable || 0), 0).toFixed(4));

      const dateStats = {};
      for (const d of cfg.dates) {
        const dRows = provRows.filter((r) => {
          const val = r.datesMap?.[d.key] || r[d.key];
          if (!isMilestoneDatePopulated(val)) return false;
          if (viewKey === 'mov-whereabouts') {
            if (!isTargetYearAll) {
              const rowY = String(r.targetYear || r['Year Target'] || r['YEAR TARGET'] || r['Target Year'] || r['TARGET YEAR'] || '').trim();
              const ym = rowY.match(/\b(20\d{2})\b/);
              if (ym && ym[1] !== targetYearFilterVal) return false;
            }
            if (d.key === 'reportedMonth') {
              const repMonth = String(val).trim();
              const ym = String(r.targetYear || '').trim().match(/\b(20\d{2})\b/);
              const rowTargetYear = ym ? Number(ym[1]) : (!isTargetYearAll ? Number(targetYearFilterVal) : null);
              if (rowTargetYear) {
                const wordMatch = repMonth.match(/\b([A-Za-z]+)\s*,?\s*(\d{4})\b/);
                if (wordMatch && Number(wordMatch[2]) !== rowTargetYear) {
                  return false;
                }
              }
            }
          }
          return true;
        });
        const dLhs = dRows.length;
        const dArea = Number(dRows.reduce((s, r) => s + parseNumericValue(r.carpable || 0), 0).toFixed(4));
        const balLhs = Math.max(0, targetLhs - dLhs);
        const balArea = Math.max(0, Number((targetArea - dArea).toFixed(4)));
        dateStats[d.key] = { lhs: dLhs, area: dArea, balLhs, balArea };
      }

      // Backward compatibility fields for CF(DOC)
      const fiLhs = dateStats['dateFiConducted']?.lhs || 0;
      const fiArea = dateStats['dateFiConducted']?.area || 0;
      const balFiLhs = dateStats['dateFiConducted']?.balLhs || 0;
      const balFiArea = dateStats['dateFiConducted']?.balArea || 0;

      const prepLhs = dateStats['datePreparedSigned']?.lhs || 0;
      const prepArea = dateStats['datePreparedSigned']?.area || 0;
      const balPrepLhs = dateStats['datePreparedSigned']?.balLhs || 0;
      const balPrepArea = dateStats['datePreparedSigned']?.balArea || 0;

      const repLhs = dateStats['reportedMonth']?.lhs || 0;
      const repArea = dateStats['reportedMonth']?.area || 0;
      const balRepLhs = dateStats['reportedMonth']?.balLhs || 0;
      const balRepArea = dateStats['reportedMonth']?.balArea || 0;

      const isActive = selectedProvs.length === 0 || selectedProvs.some((sp) => matchProvinceName(p.name, sp) || matchProvinceName(p.code, sp));

      return {
        code: p.code,
        name: p.name,
        targetLhs,
        targetArea,
        statusLhs,
        statusArea,
        dateStats,
        fiLhs,
        fiArea,
        balFiLhs,
        balFiArea,
        prepLhs,
        prepArea,
        balPrepLhs,
        balPrepArea,
        repLhs,
        repArea,
        balRepLhs,
        balRepArea,
        isActive
      };
    });

    const cfTotals = {
      name: 'REGION VIII TOTAL',
      targetLhs: cfTableRows.reduce((s, r) => s + r.targetLhs, 0),
      targetArea: Number(cfTableRows.reduce((s, r) => s + r.targetArea, 0).toFixed(4)),
      statusLhs: cfTableRows.reduce((s, r) => s + r.statusLhs, 0),
      statusArea: Number(cfTableRows.reduce((s, r) => s + r.statusArea, 0).toFixed(4)),
      dateStats: {},
      fiLhs: cfTableRows.reduce((s, r) => s + r.fiLhs, 0),
      fiArea: Number(cfTableRows.reduce((s, r) => s + r.fiArea, 0).toFixed(4)),
      balFiLhs: cfTableRows.reduce((s, r) => s + r.balFiLhs, 0),
      balFiArea: Number(cfTableRows.reduce((s, r) => s + r.balFiArea, 0).toFixed(4)),
      prepLhs: cfTableRows.reduce((s, r) => s + r.prepLhs, 0),
      prepArea: Number(cfTableRows.reduce((s, r) => s + r.prepArea, 0).toFixed(4)),
      balPrepLhs: cfTableRows.reduce((s, r) => s + r.balPrepLhs, 0),
      balPrepArea: Number(cfTableRows.reduce((s, r) => s + r.balPrepArea, 0).toFixed(4)),
      repLhs: cfTableRows.reduce((s, r) => s + r.repLhs, 0),
      repArea: Number(cfTableRows.reduce((s, r) => s + r.repArea, 0).toFixed(4)),
      balRepLhs: cfTableRows.reduce((s, r) => s + r.balRepLhs, 0),
      balRepArea: Number(cfTableRows.reduce((s, r) => s + r.balRepArea, 0).toFixed(4))
    };

    for (const d of cfg.dates) {
      cfTotals.dateStats[d.key] = {
        lhs: cfTableRows.reduce((s, r) => s + (r.dateStats?.[d.key]?.lhs || 0), 0),
        area: Number(cfTableRows.reduce((s, r) => s + (r.dateStats?.[d.key]?.area || 0), 0).toFixed(4)),
        balLhs: cfTableRows.reduce((s, r) => s + (r.dateStats?.[d.key]?.balLhs || 0), 0),
        balArea: Number(cfTableRows.reduce((s, r) => s + (r.dateStats?.[d.key]?.balArea || 0), 0).toFixed(4))
      };
    }

    function renderCfFigureBtn({ val, isArea, province, indicator, balanceArea = '', isTotal = false }) {
      const displayVal = isArea ? fmtArea(val) : Number(val || 0).toLocaleString();
      const numVal = Number(val || 0);

      if (numVal <= 0) {
        return `<span style="color:${isTotal ? '#ffffff' : '#9ca3af'};${isTotal ? 'font-weight:700;' : ''}">${displayVal}</span>`;
      }

      const extraStyles = isTotal
        ? 'color:#ffffff;font-weight:800;text-decoration:underline;text-underline-offset:2px;text-decoration-color:rgba(255,255,255,0.7);'
        : indicator.isBal
          ? 'color:#b45309;font-weight:700;'
          : 'color:#15803d;font-weight:700;';
      const stageKeyAttr = indicator.stageKey ? `data-stage-key="${esc(indicator.stageKey)}"` : '';
      const stageLabelAttr = indicator.stageLabel ? `data-stage-label="${esc(indicator.stageLabel)}"` : '';
      const balAreaAttr = indicator.isBal && balanceArea ? `data-balance-area="${esc(balanceArea)}"` : '';
      const viewKeyAttr = `data-view-key="${esc(viewKey)}"`;
      const tabNameAttr = `data-tab-name="${esc(cfg.tabName)}"`;
      const title = `Click to view ${esc(indicator.label)} Support List for ${esc(province === 'ALL' ? 'Region VIII' : province)} (${displayVal}${isArea ? ' HAS' : ' LHs'})`;

      return `
        <button
          type="button"
          class="btn-figure-link"
          style="${extraStyles}"
          data-open-cf-support-list
          data-province="${esc(province)}"
          data-status="ALL"
          data-mode="${esc(indicator.mode)}"
          ${stageKeyAttr}
          ${stageLabelAttr}
          ${balAreaAttr}
          ${viewKeyAttr}
          ${tabNameAttr}
          title="${esc(title)}"
        >
          ${displayVal}
        </button>
      `;
    }

    function renderCfRateBadge(rateVal, isTotal = false, province = 'ALL', stageKey = '', stageLabel = '') {
      const rate = Number(rateVal || 0);
      const formatted = `${rate.toFixed(2)}%`;
      if (isTotal) {
        if (rate <= 0) {
          return `<span style="color:#ffffff;font-weight:700;">${formatted}</span>`;
        }
        const color = rate >= 100 ? '#86efac' : rate >= 50 ? '#93c5fd' : '#fde047';
        if (!stageKey) {
          return `<span style="color:${color};font-weight:800;">${formatted}</span>`;
        }
        return `
          <button
            type="button"
            class="btn-figure-link"
            style="color:${color};font-weight:800;text-decoration:underline;text-underline-offset:2px;background:none;border:none;padding:0;cursor:pointer;"
            data-open-cf-support-list
            data-province="ALL"
            data-status="ALL"
            data-mode="accomplished"
            data-stage-key="${esc(stageKey)}"
            data-stage-label="${esc(stageLabel)}"
            data-view-key="${esc(viewKey)}"
            data-tab-name="${esc(cfg.tabName)}"
            title="Click to view Accomplished Support List for Region VIII (${formatted})"
          >
            ${formatted}
          </button>
        `;
      }
      if (rate <= 0) {
        return `<span style="color:#9ca3af;font-size:12px;">0.00%</span>`;
      }
      const tone = rate >= 100 ? 'badge-green' : rate >= 50 ? 'badge-blue' : 'badge-amber';
      if (!stageKey) {
        return `<span class="badge ${tone} num" style="font-size:11px;font-weight:700;">${formatted}</span>`;
      }
      return `
        <button
          type="button"
          class="btn-figure-link"
          style="background:transparent;border:none;padding:0;cursor:pointer;line-height:1;"
          data-open-cf-support-list
          data-province="${esc(province)}"
          data-status="ALL"
          data-mode="accomplished"
          data-stage-key="${esc(stageKey)}"
          data-stage-label="${esc(stageLabel)}"
          data-view-key="${esc(viewKey)}"
          data-tab-name="${esc(cfg.tabName)}"
          title="Click to view Accomplished Support List for ${esc(province)} (${formatted})"
        >
          <span class="badge ${tone} num" style="font-size:11px;font-weight:700;">${formatted}</span>
        </button>
      `;
    }

    const cfIndicators = [
      {
        key: 'target',
        label: 'NEP Target',
        badge: '🎯 TARGET',
        badgeClass: 'badge-blue',
        desc: 'Annual Provincial NEP Target Quota',
        mode: 'target',
        getLhs: (r) => r.targetLhs,
        getArea: (r) => r.targetArea,
        isBal: false,
        isRate: false
      }
    ];

    for (const d of cfg.dates) {
      cfIndicators.push({
        key: d.key,
        label: `With ${d.shortLabel}`,
        badge: '✔ ACCOMPLISHED',
        badgeClass: 'badge-green',
        desc: `${d.label || d.shortLabel} Completed`,
        mode: 'accomplished',
        stageKey: d.key,
        stageLabel: d.label || d.shortLabel,
        getLhs: (r) => r.dateStats?.[d.key]?.lhs ?? 0,
        getArea: (r) => r.dateStats?.[d.key]?.area ?? 0,
        isBal: false,
        isRate: false
      });
      cfIndicators.push({
        key: `rate_${d.key}`,
        label: `Rate of Accomp. (${d.shortLabel})`,
        badge: '% RATE',
        badgeClass: 'badge-blue',
        desc: `Rate of Accomplishment for ${d.shortLabel} vs NEP Target`,
        mode: 'rate',
        stageKey: d.key,
        stageLabel: d.label || d.shortLabel,
        getLhs: (r) => (r.targetLhs > 0 ? Number((((r.dateStats?.[d.key]?.lhs || 0) / r.targetLhs) * 100).toFixed(2)) : 0),
        getArea: (r) => (r.targetArea > 0 ? Number((((r.dateStats?.[d.key]?.area || 0) / r.targetArea) * 100).toFixed(2)) : 0),
        isBal: false,
        isRate: true
      });
      cfIndicators.push({
        key: `bal_${d.key}`,
        label: `Balance (${d.shortLabel})`,
        badge: '⏳ BALANCE',
        badgeClass: 'badge-amber',
        desc: `Pending / Remaining ${d.shortLabel} Quota`,
        mode: 'balance',
        stageKey: d.key,
        stageLabel: d.label || d.shortLabel,
        getLhs: (r) => r.dateStats?.[d.key]?.balLhs ?? 0,
        getArea: (r) => r.dateStats?.[d.key]?.balArea ?? 0,
        isBal: true,
        isRate: false
      });
    }

    function renderCfTransposedTableHtml(rows, totals, metricMode) {
      return `
        <table class="nep-milestone-table survey-monitoring-table cf-monitoring-table">
          <thead>
            <tr class="survey-th-l1">
              <th rowspan="${metricMode === 'both' ? 2 : 1}" class="survey-th-unit" style="min-width:240px;background:#09341b;color:#ffffff;">
                INDICATOR / MILESTONE
              </th>
              ${rows.map((p) => `
                <th colspan="${metricMode === 'both' ? 2 : 1}" class="center survey-th-stage" style="background:#0d4424;color:#ffffff;font-size:12px;font-weight:800;">
                  ${esc(p.name)}
                </th>
              `).join('')}
              <th colspan="${metricMode === 'both' ? 2 : 1}" class="center survey-th-stage" style="background:#09341b;color:#fde047;font-size:12px;font-weight:800;">
                REGION VIII TOTAL
              </th>
            </tr>
            ${metricMode === 'both' ? `
              <tr class="survey-th-l2">
                ${rows.map(() => `
                  <th class="right" style="background:#135d33;color:#dcfce7;font-size:11px;">LHS</th>
                  <th class="right" style="background:#135d33;color:#dcfce7;font-size:11px;">AREA(HAS)</th>
                `).join('')}
                <th class="right" style="background:#0b381e;color:#fef08a;font-size:11px;">LHS</th>
                <th class="right" style="background:#0b381e;color:#fef08a;font-size:11px;">AREA(HAS)</th>
              </tr>
            ` : ''}
          </thead>
          <tbody>
            ${cfIndicators.map((ind) => `
              <tr style="background:${ind.isBal ? 'rgba(254, 243, 199, 0.25)' : ind.isRate ? 'rgba(239, 246, 255, 0.35)' : '#ffffff'};">
                <td style="padding:9px 12px;background:#f8fafc;border-right:2px solid #e2e8f0;">
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px;">
                    <strong style="color:var(--text-primary,#0f172a);font-size:12.5px;">${esc(ind.label)}</strong>
                    <span class="badge ${ind.badgeClass}" style="font-size:10px;padding:1px 6px;">${esc(ind.badge)}</span>
                  </div>
                  <div style="font-size:11px;color:var(--text-muted,#64748b);">${esc(ind.desc)}</div>
                </td>
                ${rows.map((p) => {
        if (ind.isRate) {
          if (metricMode === 'lhs') {
            return `
              <td class="right" style="padding:8px 10px;background:#f0f9ff;">
                ${renderCfRateBadge(ind.getLhs(p), false, p.name, ind.stageKey, ind.stageLabel)}
              </td>
            `;
          }
          if (metricMode === 'area') {
            return `
              <td class="right" style="padding:8px 10px;background:#f0f9ff;">
                ${renderCfRateBadge(ind.getArea(p), false, p.name, ind.stageKey, ind.stageLabel)}
              </td>
            `;
          }
          return `
            <td class="right" style="padding:8px 10px;background:#f0f9ff;">
              ${renderCfRateBadge(ind.getLhs(p), false, p.name, ind.stageKey, ind.stageLabel)}
            </td>
            <td class="right" style="padding:8px 10px;background:#f0f9ff;">
              ${renderCfRateBadge(ind.getArea(p), false, p.name, ind.stageKey, ind.stageLabel)}
            </td>
          `;
        }
        if (metricMode === 'lhs') {
          return `
                      <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fffbeb' : '#ffffff'};">
                        ${renderCfFigureBtn({ val: ind.getLhs(p), isArea: false, province: p.name, indicator: ind, balanceArea: fmtArea(ind.getArea(p)) })}
                      </td>
                    `;
        }
        if (metricMode === 'area') {
          return `
                      <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fffbeb' : '#ffffff'};">
                        ${renderCfFigureBtn({ val: ind.getArea(p), isArea: true, province: p.name, indicator: ind, balanceArea: fmtArea(ind.getArea(p)) })}
                      </td>
                    `;
        }
        return `
                    <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fffbeb' : '#ffffff'};">
                      ${renderCfFigureBtn({ val: ind.getLhs(p), isArea: false, province: p.name, indicator: ind, balanceArea: fmtArea(ind.getArea(p)) })}
                    </td>
                    <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fffbeb' : '#ffffff'};">
                      ${renderCfFigureBtn({ val: ind.getArea(p), isArea: true, province: p.name, indicator: ind, balanceArea: fmtArea(ind.getArea(p)) })}
                    </td>
                  `;
      }).join('')}
                ${ind.isRate ? (
          metricMode === 'lhs' ? `
                    <td class="right" style="padding:8px 10px;background:#09341b;font-weight:800;">
                      ${renderCfRateBadge(ind.getLhs(totals), true, 'ALL', ind.stageKey, ind.stageLabel)}
                    </td>
                  ` : metricMode === 'area' ? `
                    <td class="right" style="padding:8px 10px;background:#09341b;font-weight:800;">
                      ${renderCfRateBadge(ind.getArea(totals), true, 'ALL', ind.stageKey, ind.stageLabel)}
                    </td>
                  ` : `
                    <td class="right" style="padding:8px 10px;background:#09341b;font-weight:800;">
                      ${renderCfRateBadge(ind.getLhs(totals), true, 'ALL', ind.stageKey, ind.stageLabel)}
                    </td>
                    <td class="right" style="padding:8px 10px;background:#09341b;font-weight:800;">
                      ${renderCfRateBadge(ind.getArea(totals), true, 'ALL', ind.stageKey, ind.stageLabel)}
                    </td>
                  `
        ) : (
          metricMode === 'lhs' ? `
                  <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fef3c7' : '#f0fdf4'};font-weight:800;">
                    ${renderCfFigureBtn({ val: ind.getLhs(totals), isArea: false, province: 'ALL', indicator: ind, balanceArea: fmtArea(ind.getArea(totals)), isTotal: false })}
                  </td>
                ` : metricMode === 'area' ? `
                  <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fef3c7' : '#f0fdf4'};font-weight:800;">
                    ${renderCfFigureBtn({ val: ind.getArea(totals), isArea: true, province: 'ALL', indicator: ind, balanceArea: fmtArea(ind.getArea(totals)), isTotal: false })}
                  </td>
                ` : `
                  <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fef3c7' : '#f0fdf4'};font-weight:800;">
                    ${renderCfFigureBtn({ val: ind.getLhs(totals), isArea: false, province: 'ALL', indicator: ind, balanceArea: fmtArea(ind.getArea(totals)), isTotal: false })}
                  </td>
                  <td class="right" style="padding:8px 10px;background:${ind.isBal ? '#fef3c7' : '#f0fdf4'};font-weight:800;">
                    ${renderCfFigureBtn({ val: ind.getArea(totals), isArea: true, province: 'ALL', indicator: ind, balanceArea: fmtArea(ind.getArea(totals)), isTotal: false })}
                  </td>
                `
        )}
              </tr>
            `).join('')}
          </tbody>
        </table>
      `;
    }

    function renderCfStandardTableHtml(rows, totals, metricMode) {
      const indTarget = cfIndicators.find((i) => i.key === 'target');

      if (metricMode === 'lhs') {
        return `
          <table class="nep-milestone-table survey-monitoring-table cf-monitoring-table">
            <thead>
              <tr class="survey-th-l1">
                <th rowspan="2" class="survey-th-unit">PROVINCE</th>
                <th rowspan="2" class="survey-th-nep survey-th-nep-single right">NEP TARGET (LHS)</th>
                ${cfg.dates.map((d) => `
                  <th colspan="3" class="survey-th-stage center">WITH ${esc(d.shortLabel.toUpperCase())}</th>
                `).join('')}
              </tr>
              <tr class="survey-th-l2">
                ${cfg.dates.map(() => `
                  <th class="right">ACCOMPLISHMENT</th>
                  <th class="right">RATE OF ACCOMP.</th>
                  <th class="right">BALANCE</th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.map((p) => `
                <tr>
                  <td class="survey-td-unit font-bold">${esc(p.name)}</td>
                  <td class="right survey-td-nep-single">${renderCfFigureBtn({ val: p.targetLhs, isArea: false, province: p.name, indicator: indTarget, balanceArea: fmtArea(p.targetArea) })}</td>
                  ${cfg.dates.map((d) => {
          const indAcc = cfIndicators.find((i) => i.key === d.key);
          const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
          const st = p.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
          const rateLhs = p.targetLhs > 0 ? Number(((st.lhs / p.targetLhs) * 100).toFixed(2)) : 0;
          return `
                      <td class="right">${renderCfFigureBtn({ val: st.lhs, isArea: false, province: p.name, indicator: indAcc, balanceArea: fmtArea(st.area) })}</td>
                      <td class="right">${renderCfRateBadge(rateLhs, false, p.name, d.key, d.label || d.shortLabel)}</td>
                      <td class="right">${renderCfFigureBtn({ val: st.balLhs, isArea: false, province: p.name, indicator: indBal, balanceArea: fmtArea(st.balArea) })}</td>
                    `;
        }).join('')}
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="survey-tf-total" style="background:#09341b;color:#ffffff;font-weight:800;">
                <td class="survey-td-unit">REGION VIII TOTAL</td>
                <td class="right survey-td-nep-single">${renderCfFigureBtn({ val: totals.targetLhs, isArea: false, province: 'ALL', indicator: indTarget, balanceArea: fmtArea(totals.targetArea), isTotal: true })}</td>
                ${cfg.dates.map((d) => {
          const indAcc = cfIndicators.find((i) => i.key === d.key);
          const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
          const st = totals.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
          const totRateLhs = totals.targetLhs > 0 ? Number(((st.lhs / totals.targetLhs) * 100).toFixed(2)) : 0;
          return `
                    <td class="right">${renderCfFigureBtn({ val: st.lhs, isArea: false, province: 'ALL', indicator: indAcc, balanceArea: fmtArea(st.area), isTotal: true })}</td>
                    <td class="right">${renderCfRateBadge(totRateLhs, true, 'ALL', d.key, d.label || d.shortLabel)}</td>
                    <td class="right">${renderCfFigureBtn({ val: st.balLhs, isArea: false, province: 'ALL', indicator: indBal, balanceArea: fmtArea(st.balArea), isTotal: true })}</td>
                  `;
        }).join('')}
              </tr>
            </tfoot>
          </table>
        `;
      }

      if (metricMode === 'area') {
        return `
          <table class="nep-milestone-table survey-monitoring-table cf-monitoring-table">
            <thead>
              <tr class="survey-th-l1">
                <th rowspan="2" class="survey-th-unit">PROVINCE</th>
                <th rowspan="2" class="survey-th-nep survey-th-nep-single right">NEP TARGET (AREA HAS)</th>
                ${cfg.dates.map((d) => `
                  <th colspan="3" class="survey-th-stage center">WITH ${esc(d.shortLabel.toUpperCase())}</th>
                `).join('')}
              </tr>
              <tr class="survey-th-l2">
                ${cfg.dates.map(() => `
                  <th class="right">ACCOMPLISHMENT (HAS)</th>
                  <th class="right">RATE OF ACCOMP.</th>
                  <th class="right">BALANCE (HAS)</th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.map((p) => `
                <tr>
                  <td class="survey-td-unit font-bold">${esc(p.name)}</td>
                  <td class="right survey-td-nep-single">${renderCfFigureBtn({ val: p.targetArea, isArea: true, province: p.name, indicator: indTarget, balanceArea: fmtArea(p.targetArea) })}</td>
                  ${cfg.dates.map((d) => {
          const indAcc = cfIndicators.find((i) => i.key === d.key);
          const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
          const st = p.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
          const rateArea = p.targetArea > 0 ? Number(((st.area / p.targetArea) * 100).toFixed(2)) : 0;
          return `
                      <td class="right">${renderCfFigureBtn({ val: st.area, isArea: true, province: p.name, indicator: indAcc, balanceArea: fmtArea(st.area) })}</td>
                      <td class="right">${renderCfRateBadge(rateArea, false, p.name, d.key, d.label || d.shortLabel)}</td>
                      <td class="right">${renderCfFigureBtn({ val: st.balArea, isArea: true, province: p.name, indicator: indBal, balanceArea: fmtArea(st.balArea) })}</td>
                    `;
        }).join('')}
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr class="survey-tf-total" style="background:#09341b;color:#ffffff;font-weight:800;">
                <td class="survey-td-unit">REGION VIII TOTAL</td>
                <td class="right survey-td-nep-single">${renderCfFigureBtn({ val: totals.targetArea, isArea: true, province: 'ALL', indicator: indTarget, balanceArea: fmtArea(totals.targetArea), isTotal: true })}</td>
                ${cfg.dates.map((d) => {
          const indAcc = cfIndicators.find((i) => i.key === d.key);
          const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
          const st = totals.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
          const totRateArea = totals.targetArea > 0 ? Number(((st.area / totals.targetArea) * 100).toFixed(2)) : 0;
          return `
                    <td class="right">${renderCfFigureBtn({ val: st.area, isArea: true, province: 'ALL', indicator: indAcc, balanceArea: fmtArea(st.area), isTotal: true })}</td>
                    <td class="right">${renderCfRateBadge(totRateArea, true, 'ALL', d.key, d.label || d.shortLabel)}</td>
                    <td class="right">${renderCfFigureBtn({ val: st.balArea, isArea: true, province: 'ALL', indicator: indBal, balanceArea: fmtArea(st.balArea), isTotal: true })}</td>
                  `;
        }).join('')}
              </tr>
            </tfoot>
          </table>
        `;
      }

      // Default: 'both'
      return `
        <table class="nep-milestone-table survey-monitoring-table cf-monitoring-table">
          <thead>
            <tr class="survey-th-l1">
              <th rowspan="3" class="survey-th-unit">PROVINCE</th>
              <th colspan="2" class="center survey-th-nep">NEP TARGET</th>
              ${cfg.dates.map((d) => `
                <th colspan="6" class="center survey-th-stage">WITH ${esc(d.shortLabel.toUpperCase())}</th>
              `).join('')}
            </tr>
            <tr class="survey-th-l2">
              <th rowspan="2" class="right survey-th-nep-lhs">LHS</th>
              <th rowspan="2" class="right survey-th-nep-area">AREA(HAS)</th>
              ${cfg.dates.map(() => `
                <th colspan="2" class="center">ACCOMPLISHMENT</th>
                <th colspan="2" class="center">RATE OF ACCOMP.</th>
                <th colspan="2" class="center">BALANCE</th>
              `).join('')}
            </tr>
            <tr class="survey-th-l3">
              ${cfg.dates.map(() => `
                <th class="right">LHS</th>
                <th class="right">AREA(HAS)</th>
                <th class="right">LHS</th>
                <th class="right">AREA(HAS)</th>
                <th class="right">LHS</th>
                <th class="right">AREA(HAS)</th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map((p) => `
              <tr>
                <td class="survey-td-unit font-bold">${esc(p.name)}</td>
                <td class="right survey-td-nep-lhs">${renderCfFigureBtn({ val: p.targetLhs, isArea: false, province: p.name, indicator: indTarget, balanceArea: fmtArea(p.targetArea) })}</td>
                <td class="right survey-td-nep-area">${renderCfFigureBtn({ val: p.targetArea, isArea: true, province: p.name, indicator: indTarget, balanceArea: fmtArea(p.targetArea) })}</td>
                ${cfg.dates.map((d) => {
        const indAcc = cfIndicators.find((i) => i.key === d.key);
        const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
        const st = p.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
        const rateLhs = p.targetLhs > 0 ? Number(((st.lhs / p.targetLhs) * 100).toFixed(2)) : 0;
        const rateArea = p.targetArea > 0 ? Number(((st.area / p.targetArea) * 100).toFixed(2)) : 0;
        return `
                    <td class="right">${renderCfFigureBtn({ val: st.lhs, isArea: false, province: p.name, indicator: indAcc, balanceArea: fmtArea(st.area) })}</td>
                    <td class="right">${renderCfFigureBtn({ val: st.area, isArea: true, province: p.name, indicator: indAcc, balanceArea: fmtArea(st.area) })}</td>
                    <td class="right">${renderCfRateBadge(rateLhs, false, p.name, d.key, d.label || d.shortLabel)}</td>
                    <td class="right">${renderCfRateBadge(rateArea, false, p.name, d.key, d.label || d.shortLabel)}</td>
                    <td class="right">${renderCfFigureBtn({ val: st.balLhs, isArea: false, province: p.name, indicator: indBal, balanceArea: fmtArea(st.balArea) })}</td>
                    <td class="right">${renderCfFigureBtn({ val: st.balArea, isArea: true, province: p.name, indicator: indBal, balanceArea: fmtArea(st.balArea) })}</td>
                  `;
      }).join('')}
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr class="survey-tf-total" style="background:#09341b;color:#ffffff;font-weight:800;">
              <td class="survey-td-unit">REGION VIII TOTAL</td>
              <td class="right survey-td-nep-lhs">${renderCfFigureBtn({ val: totals.targetLhs, isArea: false, province: 'ALL', indicator: indTarget, balanceArea: fmtArea(totals.targetArea), isTotal: true })}</td>
              <td class="right survey-td-nep-area">${renderCfFigureBtn({ val: totals.targetArea, isArea: true, province: 'ALL', indicator: indTarget, balanceArea: fmtArea(totals.targetArea), isTotal: true })}</td>
              ${cfg.dates.map((d) => {
        const indAcc = cfIndicators.find((i) => i.key === d.key);
        const indBal = cfIndicators.find((i) => i.key === `bal_${d.key}`);
        const st = totals.dateStats?.[d.key] || { lhs: 0, area: 0, balLhs: 0, balArea: 0 };
        const totRateLhs = totals.targetLhs > 0 ? Number(((st.lhs / totals.targetLhs) * 100).toFixed(2)) : 0;
        const totRateArea = totals.targetArea > 0 ? Number(((st.area / totals.targetArea) * 100).toFixed(2)) : 0;
        return `
                  <td class="right">${renderCfFigureBtn({ val: st.lhs, isArea: false, province: 'ALL', indicator: indAcc, balanceArea: fmtArea(st.area), isTotal: true })}</td>
                  <td class="right">${renderCfFigureBtn({ val: st.area, isArea: true, province: 'ALL', indicator: indAcc, balanceArea: fmtArea(st.area), isTotal: true })}</td>
                  <td class="right">${renderCfRateBadge(totRateLhs, true, 'ALL', d.key, d.label || d.shortLabel)}</td>
                  <td class="right">${renderCfRateBadge(totRateArea, true, 'ALL', d.key, d.label || d.shortLabel)}</td>
                  <td class="right">${renderCfFigureBtn({ val: st.balLhs, isArea: false, province: 'ALL', indicator: indBal, balanceArea: fmtArea(st.balArea), isTotal: true })}</td>
                  <td class="right">${renderCfFigureBtn({ val: st.balArea, isArea: true, province: 'ALL', indicator: indBal, balanceArea: fmtArea(st.balArea), isTotal: true })}</td>
                `;
      }).join('')}
            </tr>
          </tfoot>
        </table>
      `;
    }

    const displayTabName = cfg.tabName === 'RegistrationDistribution' ? 'Registration / Distribution' : cfg.tabName;

    cfStatusTableHtml = `
      <div class="panel" id="panel-cf-status-table" style="margin-bottom: 22px;">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="panel-icon" style="background:#0f4d2a;color:#ffffff;border-radius:6px;padding:4px 8px;font-size:14px;">${esc(cfg.badgeIcon || '📄')}</span>
              <h3 class="panel-title" style="margin:0;font-size:16px;font-weight:800;color:var(--text-primary,#111827);">
                ${esc(displayTabName)} Milestone Status &amp; Accomplishment Summary
              </h3>
              <span class="badge badge-green" style="font-size:11px;font-weight:700;">Target Year: ${esc(targetYearFilterVal)}</span>
            </div>
            <p class="panel-subtitle" style="margin:4px 0 0;font-size:12.5px;color:var(--text-muted,#6b7280);">
              Provincial tracking matrix • NEP Target and ${esc(cfg.dates.map((d) => d.shortLabel).join(', '))} with Rates &amp; Balances
            </p>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${cfg.tabName === 'CF(DOC)' ? `
            <select
              class="form-control whereabouts-target-year-select cf-survey-matrix-filter"
              id="cf-status-survey-filter"
              aria-label="Filter by Survey Requirement"
              title="Filter CF Milestones by Survey Requirement"
            >
              <option value="ALL" ${cfSurveyFilterVal === 'ALL' ? 'selected' : ''}>All LHs</option>
              <option value="Needing Survey" ${cfSurveyFilterVal === 'Needing Survey' ? 'selected' : ''}>Needing Survey</option>
              <option value="Not Needing Survey" ${cfSurveyFilterVal === 'Not Needing Survey' ? 'selected' : ''}>Not Needing Survey</option>
            </select>
            ` : ''}
            <select
              class="form-control whereabouts-target-year-select cf-target-year-select"
              id="cf-status-target-year-filter"
              aria-label="Filter by Target Year"
              title="Filter ${esc(displayTabName)} Milestones by Target Year"
            >
              <option value="ALL" ${targetYearFilterVal === 'ALL' ? 'selected' : ''}>Target Year: ALL</option>
              ${cfTargetYears
        .filter((yr) => yr !== 'ALL')
        .map(
          (yr) =>
            `<option value="${esc(yr)}" ${String(targetYearFilterVal) === String(yr) ? 'selected' : ''}>Target Year: ${esc(yr)}</option>`
        )
        .join('')}
            </select>
            <div class="btn-group" role="group" aria-label="Table Layout">
              <button type="button" class="btn btn-xs ${cfTableLayout === 'standard' ? 'btn-primary' : 'btn-secondary'}" data-cf-layout="standard" title="Rows: Province • Columns: Milestones">
                ▦ Rows: Province
              </button>
              <button type="button" class="btn btn-xs ${cfTableLayout === 'transposed' ? 'btn-primary' : 'btn-secondary'}" data-cf-layout="transposed" title="Columns: Province • Rows: Milestones">
                📋 Columns: Province
              </button>
            </div>
            <div class="btn-group" role="group" aria-label="Metric Toggle">
              <button type="button" class="btn btn-xs ${cfMetricMode === 'both' ? 'btn-primary' : 'btn-secondary'}" data-cf-metric="both" title="Show both LHs and Area (HAS)">LHS &amp; Area (HAS)</button>
              <button type="button" class="btn btn-xs ${cfMetricMode === 'lhs' ? 'btn-primary' : 'btn-secondary'}" data-cf-metric="lhs" title="Show Landholdings (LHS) only">LHS</button>
              <button type="button" class="btn btn-xs ${cfMetricMode === 'area' ? 'btn-primary' : 'btn-secondary'}" data-cf-metric="area" title="Show Area (HAS) only">Area (HAS)</button>
            </div>
            <button type="button" class="btn btn-secondary btn-xs btn-fullscreen" id="btn-fullscreen-cf-status" title="Full Screen Table">
              <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
            </button>
            <button type="button" class="btn btn-secondary btn-xs" id="btn-cf-status-refresh" title="Refresh Table">
              🔄 Refresh
            </button>
          </div>
        </div>
        <div class="panel-body" style="padding:0;">
          <div class="table-wrap survey-matrix-wrap">
            ${cfTableLayout === 'standard'
        ? renderCfStandardTableHtml(cfTableRows, cfTotals, cfMetricMode)
        : renderCfTransposedTableHtml(cfTableRows, cfTotals, cfMetricMode)
      }
          </div>
        </div>
      </div>
    `;
  }

  const hasAnyActiveFilter =
    provFilterVal !== 'ALL' ||
    ((isMilestoneTrackingView || isSurveyWhereabouts) && targetYearFilterVal !== 'ALL') ||
    statusFilterVal !== 'ALL' ||
    Boolean(q) ||
    Object.values(activeColFilters).some((s) => s && s.value && s.value !== 'ALL');

  const whereaboutsControlsHtml = `
    <div class="nep-header-controls">
      <input
        type="search"
        class="form-control"
        id="whereabouts-search"
        placeholder="Search LHID, Landowner, Title, LGU…"
        value="${esc(searchVal)}"
        style="min-width:210px;font-size:13px;"
      />
      ${!provinceScope
      ? `
        <select class="form-control nep-filter-select" id="whereabouts-province-filter" aria-label="Filter by Province">
          <option value="ALL" ${provFilterVal === 'ALL' ? 'selected' : ''}>All Region VIII Provinces</option>
          ${provNodes
        .map(
          (p) =>
            `<option value="${esc(p.provinceName)}" ${provFilterVal.toUpperCase() === p.provinceName.toUpperCase() ? 'selected' : ''}>${esc(p.provinceName)} (${esc(p.code)})</option>`
        )
        .join('')}
        </select>
      `
      : `<span class="badge badge-green">${esc(provinceScope.provinceName)} (${esc(provinceScope.code)})</span>`
    }
      <select class="form-control nep-filter-select" id="whereabouts-status-filter" aria-label="${isSurveyWhereabouts ? 'Filter by Current Status' : 'Filter by Date Status'}">
        <option value="ALL" ${statusFilterVal === 'ALL' ? 'selected' : ''}>All Records (${totalCount})</option>
        ${isSurveyWhereabouts
      ? (() => {
        const statusCounts = new Map();
        for (const r of enrichedRows) {
          const st = String(r.currentStatus || r.stage || '').trim() || 'Pending Survey';
          statusCounts.set(st, (statusCounts.get(st) || 0) + 1);
        }
        return Array.from(statusCounts.entries())
          .sort(([a], [b]) => {
            if (a.startsWith('Pending')) return 1;
            if (b.startsWith('Pending')) return -1;
            return a.localeCompare(b);
          })
          .map(([st, count]) => {
            return `<option value="${esc(st)}" ${statusFilterVal === st ? 'selected' : ''}>${esc(st)} (${count})</option>`;
          })
          .join('');
      })()
      : cfg.dates
        .map((d) => {
          const matchCount = enrichedRows.filter((r) => Boolean(r.datesMap[d.key])).length;
          return `<option value="with_${esc(d.key)}" ${statusFilterVal === `with_${d.key}` ? 'selected' : ''}>With ${esc(d.shortLabel)} (${matchCount})</option>`;
        })
        .join('') +
      `<option value="all_complete" ${statusFilterVal === 'all_complete' ? 'selected' : ''}>All Dates Complete (${allCompleteCount})</option>
               <option value="pending" ${statusFilterVal === 'pending' ? 'selected' : ''}>Pending Dates (${pendingCount})</option>`
    }
      </select>
      ${isMilestoneTrackingView
      ? `
      <select class="form-control nep-filter-select whereabouts-target-year-select" id="whereabouts-target-year-filter" aria-label="Filter by Target Year">
        <option value="ALL" ${targetYearFilterVal === 'ALL' ? 'selected' : ''}>Target Year: ALL</option>
        ${cfTargetYears
        .filter((yr) => yr !== 'ALL')
        .map(
          (yr) =>
            `<option value="${esc(yr)}" ${String(targetYearFilterVal) === String(yr) ? 'selected' : ''}>Target Year: ${esc(yr)}</option>`
        )
        .join('')}
      </select>
      `
      : ''
    }
      <button type="button" class="btn btn-secondary btn-sm" id="btn-whereabouts-export-csv" title="Export this list to CSV">
        ⬇ Export CSV
      </button>
      <button type="button" class="btn btn-primary btn-sm" data-open-optool-tab="${esc(cfg.openTabName)}" title="Switch to Optool ${esc(cfg.openTabName)} worksheet">
        Open in ${esc(cfg.openTabName)}
      </button>
      <button type="button" class="btn btn-secondary btn-sm btn-fullscreen" id="btn-fullscreen-whereabouts" title="Full Screen Report / Table">
        <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
      </button>
      <button type="button" class="btn ${showGraphVal ? 'btn-primary active' : 'btn-secondary'} btn-sm btn-graph-toggle" id="btn-whereabouts-toggle-graph" title="Toggle Provincial &amp; Monthly Summary Matrices">
        <span class="icon">📊</span> <span class="label">Graph</span>
      </button>
    </div>
  `;

  // Top KPI Cards and Monitoring Table for Survey Whereabouts
  let surveyKpiHtml = '';
  let surveyStatusTableHtml = '';
  let surveyCurrentStatusMatrixHtml = '';
  if (isSurveyWhereabouts) {
    // 1. Available Target Years (4-digit calendar years only, based on target year column)
    const targetYearSet = new Set();
    targetYearSet.add(String(curYear));
    targetYearSet.add(String(curYear - 1));
    targetYearSet.add(String(curYear + 1));
    if (state?.nepMilestoneListByYear) {
      for (const y of Object.keys(state.nepMilestoneListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (analytics?.nepMilestoneListByYear) {
      for (const y of Object.keys(analytics.nepMilestoneListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (state?.nepTargetsByYear) {
      for (const y of Object.keys(state.nepTargetsByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (analytics?.nepTargetsByYear) {
      for (const y of Object.keys(analytics.nepTargetsByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    if (state?.nepProvinceListByYear) {
      for (const y of Object.keys(state.nepProvinceListByYear)) {
        if (/^\d{4}$/.test(y)) targetYearSet.add(y);
      }
    }
    for (const pData of Object.values(state?.nepMilestoneList?.land_survey || state?.nepMilestoneList?.survey || {})) {
      if (pData?.year) {
        const m = String(pData.year).match(/\b(20\d{2})\b/);
        if (m) targetYearSet.add(m[1]);
      }
    }
    for (const r of enrichedRows) {
      const yrVal = String(r.targetYear || r.year || '').trim();
      const m = yrVal.match(/\b(20\d{2})\b/);
      if (m) {
        targetYearSet.add(m[1]);
      } else if (r.target) {
        const tm = String(r.target).match(/\b(20\d{2})\b/);
        if (tm) targetYearSet.add(tm[1]);
      }
      for (const dt of Object.values(r.datesMap || {})) {
        const dm = String(dt || '').match(/\b(20\d{2})\b/);
        if (dm) targetYearSet.add(dm[1]);
      }
    }
    const numYears = Array.from(targetYearSet)
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => Number(b) - Number(a));
    const allTargetYears = ['ALL', ...numYears];

    // 2. Stage definitions and table calculations based on DEFAULT_SURVEY_STATUS_BENCHMARKS
    const SURVEY_GROUPS = [
      {
        id: 'group1',
        name: '1st Group',
        title: '1st Group: With RSS • Ongoing Field Work • Field Work Completed',
        stages: [
          { key: 'rss', label: 'With RSS', dKey: 'dateRss' },
          { key: 'ongoing', label: 'ONGOING FIELD WORK', dKey: 'fieldWorkStartDate' },
          { key: 'completed', label: 'FIELD WORK COMPLETED', dKey: 'fieldWorkCompletionDate' }
        ]
      },
      {
        id: 'group2',
        name: '2nd Group',
        title: '2nd Group: Finalized SR • SR Forwarded to DARRO • SR Accepted by DARRO',
        stages: [
          { key: 'finalizedSr', label: 'FINALIZED SR', dKey: 'finalizedSrDate' },
          { key: 'srForwarded', label: 'SR FORWARDED TO DARRO', dKey: 'srForwardedToDarro' },
          { key: 'srAcceptedDarro', label: 'SR ACCEPTED BY DARRO', dKey: 'srAcceptedByDarro' }
        ]
      },
      {
        id: 'group3',
        name: '3rd Group',
        title: '3rd Group: Survey Returns Returned DARRO to DARPO • SR Re-submitted to DARRO • Accepted by DENR-SMD',
        stages: [
          { key: 'srReturnedDarro', label: 'SURVEY RETURNS RETURNED DARRO TO DARPO', dKey: 'srReturnedDarroToDarpoDate' },
          { key: 'srResubmitted', label: 'SR RE-SUBMITTED TO DARRO', dKey: 'srResubmittedDarroDate' },
          { key: 'acceptedDenr', label: 'ACCEPTED BY DENR-SMD', dKey: 'dateAcceptedDenrSmd' }
        ]
      },
      {
        id: 'group4',
        name: '4th Group',
        title: '4th Group: SR Returned by DENR-SMD to DARRO • ASP Date',
        stages: [
          { key: 'srReturnedDenr', label: 'SR RETURNED BY DENR-SMD TO DARRO', dKey: 'srReturnedDenrToDarroDate' },
          { key: 'asp', label: 'ASP DATE', dKey: 'aspDate' }
        ]
      }
    ];

    const ALL_SURVEY_STAGES = SURVEY_GROUPS.flatMap((g) => g.stages);
    const activeGroups =
      surveyIndicatorTab === 'all' || !surveyIndicatorTab
        ? SURVEY_GROUPS
        : SURVEY_GROUPS.filter(
          (g) =>
            g.id === surveyIndicatorTab ||
            g.name.toLowerCase().replace(/\s+/g, '') === String(surveyIndicatorTab).toLowerCase().replace(/\s+/g, '')
        );
    const groupsToRender = activeGroups.length > 0 ? activeGroups : SURVEY_GROUPS;

    const isTargetYearAll = !targetYearFilterVal || targetYearFilterVal === 'ALL';
    const isTargetYearPrev = targetYearFilterVal === '2025' || targetYearFilterVal === String(curYear - 1) || String(targetYearFilterVal).toLowerCase().includes('prev');
    const isTargetYearCurr = targetYearFilterVal === String(curYear) || String(targetYearFilterVal).toLowerCase().includes('curr');

    const surveyNepMap = getWhereaboutsNepTargetMap('land_survey', targetYearFilterVal, state, analytics);

    const surveyTableRows = DEFAULT_SURVEY_STATUS_BENCHMARKS.map((b) => {
      let targetLhs = 0;
      let targetArea = 0;

      if (surveyNepMap && surveyNepMap[b.code]) {
        const nepOverride = surveyNepMap[b.code];
        targetLhs = Math.max(0, Math.round(Number(nepOverride.lhs) || 0));
        targetArea = Math.max(0, Number(nepOverride.area) || 0);
      } else if (surveyNepMap) {
        // Milestone NEP target exists for this year in Hub sheet, but this province has 0
        targetLhs = 0;
        targetArea = 0;
      } else if (b.targetLhs || b.targetArea) {
        targetLhs = b.targetLhs || 0;
        targetArea = b.targetArea || 0;
      }
      targetArea = Number(targetArea.toFixed(4));

      let provRows = enrichedRows.filter((r) => matchProvinceName(r.province, b.name) || matchProvinceName(r.province, b.code));
      if (!isTargetYearAll) {
        provRows = provRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));
      }

      const stages = {};

      for (const st of ALL_SURVEY_STAGES) {
        const liveRows = provRows.filter((r) => Boolean(r.datesMap?.[st.dKey]) || Boolean(r[st.dKey]));
        const lhs = liveRows.length;
        const area = Number(liveRows.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || r.areaHas || 0), 0).toFixed(4));

        const balLhs = Math.max(0, targetLhs - lhs);
        const balArea = Math.max(0, Number((targetArea - area).toFixed(4)));

        stages[st.key] = { lhs, area, balLhs, balArea };
      }

      const accompRows = provRows.filter((r) => isSurveyAccomplished(r, targetYearFilterVal));
      const accompLhs = accompRows.length;
      const accompArea = Number(accompRows.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || r.areaHas || 0), 0).toFixed(4));

      const isActive = selectedProvs.some((p) => matchProvinceName(b.name, p) || matchProvinceName(b.code, p));

      return {
        ...b,
        targetLhs,
        targetArea,
        stages,
        accompLhs,
        accompArea,
        isActive
      };
    });

    const surveyTotals = {
      targetLhs: surveyTableRows.reduce((s, r) => s + r.targetLhs, 0),
      targetArea: Number(surveyTableRows.reduce((s, r) => s + r.targetArea, 0).toFixed(4)),
      stages: {}
    };

    for (const st of ALL_SURVEY_STAGES) {
      surveyTotals.stages[st.key] = {
        lhs: surveyTableRows.reduce((s, r) => s + r.stages[st.key].lhs, 0),
        area: Number(surveyTableRows.reduce((s, r) => s + r.stages[st.key].area, 0).toFixed(4)),
        balLhs: surveyTableRows.reduce((s, r) => s + r.stages[st.key].balLhs, 0),
        balArea: Number(surveyTableRows.reduce((s, r) => s + r.stages[st.key].balArea, 0).toFixed(4))
      };
    }

    let targetBadgeText = '';
    if (selectedProvs.length === 1) {
      targetBadgeText = selectedProvs[0];
    } else if (selectedProvs.length > 1) {
      targetBadgeText = selectedProvs.length <= 2 ? selectedProvs.join(', ') : `${selectedProvs.length} Provinces`;
    } else {
      targetBadgeText = provinceScope ? provinceScope.provinceName : 'Region VIII';
    }

    const activeBenchmarkRows = selectedProvs.length > 0
      ? surveyTableRows.filter((r) => r.isActive)
      : surveyTableRows;

    let surveyDbScopeRows = dbRows;
    if (provinceScope) {
      surveyDbScopeRows = surveyDbScopeRows.filter((r) => matchProvinceName(r.province, provinceScope.provinceName));
    }
    if (selectedProvs.length > 0) {
      surveyDbScopeRows = surveyDbScopeRows.filter((r) => selectedProvs.some((p) => matchProvinceName(r.province, p)));
    }
    const surveyDbLadRows = surveyDbScopeRows.filter((r) => isLadBalance(r));
    const surveyDbLadLhs = surveyDbLadRows.length;
    const surveyDbLadArea = surveyDbLadRows.reduce((sum, r) => sum + parseNumericValue(r.totalArea || r.carpable || r.areaHas || r.computedArea || 0), 0);

    const surveyGlobalTargetLhs = activeBenchmarkRows.reduce((s, r) => s + r.targetLhs, 0);
    const surveyGlobalTargetArea = Number(activeBenchmarkRows.reduce((s, r) => s + r.targetArea, 0).toFixed(4));

    const finalSurveyGlobalTargetLhs = surveyDbLadLhs > 0 ? surveyDbLadLhs : surveyGlobalTargetLhs;
    const finalSurveyGlobalTargetArea = surveyDbLadLhs > 0 ? surveyDbLadArea : surveyGlobalTargetArea;

    // Survey Accomplishment: count if the LHs have Reported Month is equal to the year Target in Column AR
    const surveyGlobalAccompLhs = activeBenchmarkRows.reduce((s, r) => s + (r.accompLhs !== undefined ? r.accompLhs : 0), 0);
    const surveyGlobalAccompArea = Number(activeBenchmarkRows.reduce((s, r) => s + (r.accompArea !== undefined ? r.accompArea : 0), 0).toFixed(4));

    const surveyTargetYearLhs = surveyGlobalTargetLhs;
    const surveyTargetYearArea = surveyGlobalTargetArea;

    const surveyRssLhs = activeBenchmarkRows.reduce((s, r) => s + r.stages.rss.lhs, 0);
    const surveyRssArea = Number(activeBenchmarkRows.reduce((s, r) => s + r.stages.rss.area, 0).toFixed(4));

    const surveyCompletedLhs = surveyGlobalAccompLhs;
    const surveyCompletedArea = surveyGlobalAccompArea;

    let surveyScopeRows = scopeRows;
    if (!isTargetYearAll) {
      surveyScopeRows = surveyScopeRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));
    }

    // LMS landholdings
    const lmsRows = surveyScopeRows.filter((r) => {
      return Boolean(
        r.datesMap?.dateAcceptedDenrSmd ||
        r.datesMap?.srReturnedDenrToDarroDate ||
        r.datesMap?.aspDate ||
        r.datesMap?.srTransmittedDenrSmdDate ||
        r.dateAcceptedDenrSmd ||
        r.srReturnedDenrToDarroDate ||
        r.aspDate ||
        r.srTransmittedDenrSmdDate ||
        (r.stage && r.stage.toLowerCase().includes('denr')) ||
        (r.stage && r.stage.toLowerCase().includes('asp'))
      );
    });
    const surveyAtLmsLhs = lmsRows.length;
    const surveyAtLmsArea = Number(lmsRows.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || 0), 0).toFixed(4));

    const now = new Date();
    const curDateFormatted =
      now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) +
      ' | ' +
      now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

    const surveyGlobalRateArea = finalSurveyGlobalTargetArea > 0 ? Number(((surveyGlobalAccompArea / finalSurveyGlobalTargetArea) * 100).toFixed(2)) : 0;

    surveyKpiHtml = `
      <!-- Row 1: Global Target & Global Accomplishment -->
      <section class="cf-kpi-global-grid">
        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Global Target (LAD Balance)</span>
            <span class="cf-kpi-badge">${esc(targetBadgeText)}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${finalSurveyGlobalTargetLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(finalSurveyGlobalTargetArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Global Accomplishment</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="badge ${surveyGlobalRateArea >= 100 ? 'badge-green' : surveyGlobalRateArea >= 50 ? 'badge-blue' : surveyGlobalRateArea > 0 ? 'badge-amber' : 'badge-gray'}" style="font-size:10.5px;font-weight:700;">Rate: ${surveyGlobalRateArea.toFixed(2)}%</span>
              <span class="cf-kpi-badge">${esc(targetBadgeText)}</span>
            </div>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${surveyGlobalAccompLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(surveyGlobalAccompArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>
      </section>

      <!-- Row 2: 4 Filtered Cards -->
      <section class="cf-kpi-year-grid" style="grid-template-columns: repeat(4, minmax(0, 1fr));">
        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Target Year: ${esc(targetYearFilterVal)}</span>
            ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${surveyTargetYearLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(surveyTargetYearArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Total With RSS</span>
            ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${surveyRssLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(surveyRssArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Total Field Work Completed</span>
            ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${surveyCompletedLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(surveyCompletedArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>

        <div class="cf-kpi-card cf-kpi-card-sm">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Total AT LMS</span>
            ${targetBadgeText ? `<span class="cf-kpi-badge">${esc(targetBadgeText)}</span>` : ''}
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${surveyAtLmsLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(surveyAtLmsArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
        </div>
      </section>
    `;

    function renderSurveyRateBadge(rateVal, isTotal = false, province = 'ALL', stageKey = '', stageLabel = '') {
      const rate = Number(rateVal || 0);
      const formatted = `${rate.toFixed(2)}%`;
      if (isTotal) {
        if (rate <= 0) {
          return `<span style="color:#ffffff !important;font-weight:700;">${formatted}</span>`;
        }
        const color = rate >= 100 ? '#86efac' : rate >= 50 ? '#93c5fd' : '#fde047';
        if (!stageKey) {
          return `<span style="color:${color} !important;font-weight:800;">${formatted}</span>`;
        }
        return `
          <button
            type="button"
            class="btn-figure-link font-bold text-white"
            style="color:${color} !important;text-decoration:underline !important;text-underline-offset:2px;background:none;border:none;padding:0;cursor:pointer;"
            data-open-survey-support-list
            data-province="ALL"
            data-status="ALL"
            data-stage-key="${esc(stageKey)}"
            data-stage-label="${esc(stageLabel)}"
            title="Click to view Accomplished Survey Support List across Region VIII (${formatted})"
          >
            ${formatted}
          </button>
        `;
      }
      if (rate <= 0) {
        return `<span style="color:#9ca3af;font-size:12px;">0.00%</span>`;
      }
      const tone = rate >= 100 ? 'badge-green' : rate >= 50 ? 'badge-blue' : 'badge-amber';
      if (!stageKey) {
        return `<span class="badge ${tone} num" style="font-size:11px;font-weight:700;">${formatted}</span>`;
      }
      return `
        <button
          type="button"
          class="btn-figure-link"
          style="background:transparent;border:none;padding:0;cursor:pointer;line-height:1;"
          data-open-survey-support-list
          data-province="${esc(province)}"
          data-status="ALL"
          data-stage-key="${esc(stageKey)}"
          data-stage-label="${esc(stageLabel)}"
          title="Click to view Accomplished Survey Support List for ${esc(province)} (${formatted})"
        >
          <span class="badge ${tone} num" style="font-size:11px;font-weight:700;">${formatted}</span>
        </button>
      `;
    }

    function renderGroupThead(stages, metricMode) {
      if (metricMode === 'lhs') {
        return `
          <tr class="survey-th-l1">
            <th rowspan="2" class="survey-th-unit">OPERATING UNIT</th>
            <th rowspan="2" class="survey-th-nep survey-th-nep-single right">NEP TARGET (LHS)</th>
            ${stages.map((st) => `<th colspan="3" class="survey-th-stage center">${esc(st.label)}</th>`).join('')}
          </tr>
          <tr class="survey-th-l2">
            ${stages.map(() => `
              <th class="right">ACCOMPLISHMENT</th>
              <th class="right">RATE OF ACCOMP.</th>
              <th class="right">BALANCE</th>
            `).join('')}
          </tr>
        `;
      }
      if (metricMode === 'area') {
        return `
          <tr class="survey-th-l1">
            <th rowspan="2" class="survey-th-unit">OPERATING UNIT</th>
            <th rowspan="2" class="survey-th-nep survey-th-nep-single right">NEP TARGET (AREA HAS)</th>
            ${stages.map((st) => `<th colspan="3" class="survey-th-stage center">${esc(st.label)}</th>`).join('')}
          </tr>
          <tr class="survey-th-l2">
            ${stages.map(() => `
              <th class="right">ACCOMPLISHMENT (HAS)</th>
              <th class="right">RATE OF ACCOMP.</th>
              <th class="right">BALANCE (HAS)</th>
            `).join('')}
          </tr>
        `;
      }
      // Default: 'both'
      return `
        <tr class="survey-th-l1">
          <th rowspan="3" class="survey-th-unit">OPERATING UNIT</th>
          <th colspan="2" class="survey-th-nep center">NEP TARGET</th>
          ${stages.map((st) => `<th colspan="6" class="survey-th-stage center">${esc(st.label)}</th>`).join('')}
        </tr>
        <tr class="survey-th-l2">
          <th rowspan="2" class="right survey-th-nep-lhs">LHS</th>
          <th rowspan="2" class="right survey-th-nep-area">AREA(HAS)</th>
          ${stages.map(() => `
            <th colspan="2" class="center">ACCOMPLISHMENT</th>
            <th colspan="2" class="center">RATE OF ACCOMP.</th>
            <th colspan="2" class="center">BALANCE</th>
          `).join('')}
        </tr>
        <tr class="survey-th-l3">
          ${stages.map(() => `
            <th class="right">LHS</th>
            <th class="right">AREA(HAS)</th>
            <th class="right">LHS</th>
            <th class="right">AREA(HAS)</th>
            <th class="right">LHS</th>
            <th class="right">AREA(HAS)</th>
          `).join('')}
        </tr>
      `;
    }

    function renderGroupRowCells(r, stages, metricMode) {
      if (metricMode === 'lhs') {
        return `
          <td class="survey-td-unit font-bold">${esc(r.name)}</td>
          <td class="right survey-td-nep-single">${r.targetLhs.toLocaleString()}</td>
          ${stages.map((st) => {
          const s = r.stages[st.key];
          const rateLhs = r.targetLhs > 0 ? Number(((s.lhs / r.targetLhs) * 100).toFixed(2)) : 0;
          return `
              <td class="right">${s.lhs > 0 ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List (${s.lhs} LHs)">${s.lhs.toLocaleString()}</button>` : '0'}</td>
              <td class="right">${renderSurveyRateBadge(rateLhs, false, r.name, st.dKey, st.label)}</td>
              <td class="right">${s.balLhs > 0
              ? `<button type="button" class="btn-figure-link font-bold" style="color:#b45309;" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List for ${esc(r.name)} (${s.balLhs} LHs)">${s.balLhs.toLocaleString()}</button>`
              : s.balLhs.toLocaleString()
            }</td>
            `;
        }).join('')}
        `;
      }
      if (metricMode === 'area') {
        return `
          <td class="survey-td-unit font-bold">${esc(r.name)}</td>
          <td class="right survey-td-nep-single">${fmtArea(r.targetArea)}</td>
          ${stages.map((st) => {
          const s = r.stages[st.key];
          const rateArea = r.targetArea > 0 ? Number(((s.area / r.targetArea) * 100).toFixed(2)) : 0;
          return `
              <td class="right">${s.area > 0 ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List (${fmtArea(s.area)} HAS)">${fmtArea(s.area)}</button>` : '0.0000'}</td>
              <td class="right">${renderSurveyRateBadge(rateArea, false, r.name, st.dKey, st.label)}</td>
              <td class="right">${s.balArea > 0
              ? `<button type="button" class="btn-figure-link font-bold" style="color:#b45309;" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List for ${esc(r.name)} (${fmtArea(s.balArea)} HAS)">${fmtArea(s.balArea)}</button>`
              : fmtArea(s.balArea)
            }</td>
            `;
        }).join('')}
        `;
      }
      // Both:
      return `
        <td class="survey-td-unit font-bold">${esc(r.name)}</td>
        <td class="right survey-td-nep-lhs">${r.targetLhs.toLocaleString()}</td>
        <td class="right survey-td-nep-area">${fmtArea(r.targetArea)}</td>
        ${stages.map((st) => {
        const s = r.stages[st.key];
        const rateLhs = r.targetLhs > 0 ? Number(((s.lhs / r.targetLhs) * 100).toFixed(2)) : 0;
        const rateArea = r.targetArea > 0 ? Number(((s.area / r.targetArea) * 100).toFixed(2)) : 0;
        return `
            <td class="right">${s.lhs > 0 ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List (${s.lhs} LHs)">${s.lhs.toLocaleString()}</button>` : '0'}</td>
            <td class="right">${s.area > 0 ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List (${fmtArea(s.area)} HAS)">${fmtArea(s.area)}</button>` : '0.0000'}</td>
            <td class="right">${renderSurveyRateBadge(rateLhs, false, r.name, st.dKey, st.label)}</td>
            <td class="right">${renderSurveyRateBadge(rateArea, false, r.name, st.dKey, st.label)}</td>
            <td class="right">${s.balLhs > 0
            ? `<button type="button" class="btn-figure-link font-bold" style="color:#b45309;" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List for ${esc(r.name)} (${s.balLhs} LHs)">${s.balLhs.toLocaleString()}</button>`
            : s.balLhs.toLocaleString()
          }</td>
            <td class="right">${s.balArea > 0
            ? `<button type="button" class="btn-figure-link font-bold" style="color:#b45309;" data-open-survey-support-list data-province="${esc(r.name)}" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List for ${esc(r.name)} (${fmtArea(s.balArea)} HAS)">${fmtArea(s.balArea)}</button>`
            : fmtArea(s.balArea)
          }</td>
          `;
      }).join('')}
      `;
    }

    function renderGroupTotalCells(totals, stages, metricMode) {
      if (metricMode === 'lhs') {
        return `
          <td class="survey-td-unit">REGION VIII</td>
          <td class="right survey-td-nep-single">${totals.targetLhs.toLocaleString()}</td>
          ${stages.map((st) => {
          const s = totals.stages[st.key];
          const totRateLhs = totals.targetLhs > 0 ? Number(((s.lhs / totals.targetLhs) * 100).toFixed(2)) : 0;
          return `
              <td class="right">${s.lhs > 0 ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List across Region VIII (${s.lhs} LHs)">${s.lhs.toLocaleString()}</button>` : '0'}</td>
              <td class="right">${renderSurveyRateBadge(totRateLhs, true, 'ALL', st.dKey, st.label)}</td>
              <td class="right">${s.balLhs > 0
              ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List across Region VIII (${s.balLhs} LHs)">${s.balLhs.toLocaleString()}</button>`
              : s.balLhs.toLocaleString()
            }</td>
            `;
        }).join('')}
        `;
      }
      if (metricMode === 'area') {
        return `
          <td class="survey-td-unit">REGION VIII</td>
          <td class="right survey-td-nep-single">${fmtArea(totals.targetArea)}</td>
          ${stages.map((st) => {
          const s = totals.stages[st.key];
          const totRateArea = totals.targetArea > 0 ? Number(((s.area / totals.targetArea) * 100).toFixed(2)) : 0;
          return `
              <td class="right">${s.area > 0 ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List across Region VIII (${fmtArea(s.area)} HAS)">${fmtArea(s.area)}</button>` : '0.0000'}</td>
              <td class="right">${renderSurveyRateBadge(totRateArea, true, 'ALL', st.dKey, st.label)}</td>
              <td class="right">${s.balArea > 0
              ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List across Region VIII (${fmtArea(s.balArea)} HAS)">${fmtArea(s.balArea)}</button>`
              : fmtArea(s.balArea)
            }</td>
            `;
        }).join('')}
        `;
      }
      // Both:
      return `
        <td class="survey-td-unit">REGION VIII</td>
        <td class="right survey-td-nep-lhs">${totals.targetLhs.toLocaleString()}</td>
        <td class="right survey-td-nep-area">${fmtArea(totals.targetArea)}</td>
        ${stages.map((st) => {
        const s = totals.stages[st.key];
        const totRateLhs = totals.targetLhs > 0 ? Number(((s.lhs / totals.targetLhs) * 100).toFixed(2)) : 0;
        const totRateArea = totals.targetArea > 0 ? Number(((s.area / totals.targetArea) * 100).toFixed(2)) : 0;
        return `
            <td class="right">${s.lhs > 0 ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List across Region VIII (${s.lhs} LHs)">${s.lhs.toLocaleString()}</button>` : '0'}</td>
            <td class="right">${s.area > 0 ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" title="Click to view Support List across Region VIII (${fmtArea(s.area)} HAS)">${fmtArea(s.area)}</button>` : '0.0000'}</td>
            <td class="right">${renderSurveyRateBadge(totRateLhs, true, 'ALL', st.dKey, st.label)}</td>
            <td class="right">${renderSurveyRateBadge(totRateArea, true, 'ALL', st.dKey, st.label)}</td>
            <td class="right">${s.balLhs > 0
            ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List across Region VIII (${s.balLhs} LHs)">${s.balLhs.toLocaleString()}</button>`
            : s.balLhs.toLocaleString()
          }</td>
            <td class="right">${s.balArea > 0
            ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" data-stage-key="${esc(st.dKey)}" data-stage-label="${esc(st.label)}" data-mode="balance" data-balance-area="${fmtArea(s.balArea)}" title="Click to view Balance / Pending List across Region VIII (${fmtArea(s.balArea)} HAS)">${fmtArea(s.balArea)}</button>`
            : fmtArea(s.balArea)
          }</td>
          `;
      }).join('')}
      `;
    }

    surveyStatusTableHtml = `
      <!-- DAR Survey Status Monitoring Tables Grouped -->
      <div class="panel survey-status-panel" id="panel-survey-status-monitoring" style="margin-bottom: 20px;">
        <div class="survey-monitoring-header">
          <div class="survey-monitoring-brand">
            <div class="survey-dar-emblem">
              <svg width="34" height="34" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="20" cy="20" r="18" fill="#15803d" />
                <circle cx="20" cy="20" r="14" fill="#facc15" />
                <path d="M20 14 C14 14 11 23 11 27 C15 27 20 24 20 19 Z" fill="#166534" />
                <path d="M20 14 C26 14 29 23 29 27 C25 27 20 24 20 19 Z" fill="#15803d" />
                <path d="M20 16 L20 28" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
              </svg>
            </div>
            <div class="survey-brand-info">
              <h3 class="survey-status-heading">Survey status</h3>
              <p class="survey-status-subheading">Region VIII - Monitoring &amp; accomplishment per indicator group</p>
            </div>
          </div>
          <div class="survey-monitoring-asof">
            As of ${curDateFormatted}
          </div>
          <div class="survey-monitoring-controls">
            <!-- 3 Metric Indicator Buttons -->
            <div class="btn-group" role="group" aria-label="Survey Metric Selector">
              <button type="button" class="btn btn-sm ${surveyMetricMode === 'both' ? 'btn-primary' : 'btn-secondary'}" data-survey-metric="both" title="Display Both LHS and Area (HAS)">Both</button>
              <button type="button" class="btn btn-sm ${surveyMetricMode === 'lhs' ? 'btn-primary' : 'btn-secondary'}" data-survey-metric="lhs" title="Display LHS Only">LHS</button>
              <button type="button" class="btn btn-sm ${surveyMetricMode === 'area' ? 'btn-primary' : 'btn-secondary'}" data-survey-metric="area" title="Display Area (HAS) Only">Area (HAS)</button>
            </div>

            <!-- Group Selector Tabs: All Groups | 1st Group | 2nd Group | 3rd Group | 4th Group -->
            <div class="btn-group" role="group" aria-label="Survey Indicator Groups">
              <button type="button" class="btn btn-sm ${surveyIndicatorTab === 'all' ? 'btn-primary' : 'btn-secondary'}" data-survey-indicator-tab="all" title="Show All 4 Indicator Groups Stacked">All Groups</button>
              <button type="button" class="btn btn-sm ${surveyIndicatorTab === 'group1' ? 'btn-primary' : 'btn-secondary'}" data-survey-indicator-tab="group1" title="1st Group: With RSS, Ongoing Field Work, Field Work Completed">1st Group</button>
              <button type="button" class="btn btn-sm ${surveyIndicatorTab === 'group2' ? 'btn-primary' : 'btn-secondary'}" data-survey-indicator-tab="group2" title="2nd Group: Finalized SR, SR Forwarded to DARRO, SR Accepted by DARRO">2nd Group</button>
              <button type="button" class="btn btn-sm ${surveyIndicatorTab === 'group3' ? 'btn-primary' : 'btn-secondary'}" data-survey-indicator-tab="group3" title="3rd Group: Returns DARRO->DARPO, Re-submitted to DARRO, Accepted DENR-SMD">3rd Group</button>
              <button type="button" class="btn btn-sm ${surveyIndicatorTab === 'group4' ? 'btn-primary' : 'btn-secondary'}" data-survey-indicator-tab="group4" title="4th Group: Returns DENR->DARRO, ASP Date">4th Group</button>
            </div>

            <select class="form-control whereabouts-target-year-select survey-target-year-select" aria-label="Select Target Year">
              <option value="ALL" ${targetYearFilterVal === 'ALL' ? 'selected' : ''}>Target Year: ALL</option>
              ${allTargetYears.filter((y) => y !== 'ALL').map((y) => `<option value="${esc(y)}" ${String(targetYearFilterVal) === String(y) ? 'selected' : ''}>Target Year: ${esc(y)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-secondary btn-fullscreen" id="btn-fullscreen-survey-status" title="Full Screen Survey Status Table">
              <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
            </button>
            <button type="button" class="btn btn-sm btn-outline-success btn-survey-refresh" id="btn-survey-status-refresh" title="Refresh DAR Survey Status">
              <span class="refresh-icon">🔄</span> Refresh
            </button>
          </div>
        </div>

        <div class="survey-monitoring-body" style="padding: 16px;">
          ${groupsToRender
        .map(
          (group, gIdx) => `
            <div class="survey-group-card" id="survey-group-${esc(group.id)}" style="margin-bottom: ${gIdx === groupsToRender.length - 1 ? '0' : '20px'};">
              <div class="survey-group-titlebar" style="display: flex; align-items: center; justify-content: space-between; padding: 10px 16px; background: #0f4d2a; color: #ffffff; border-radius: 8px 8px 0 0; font-weight: 700; font-size: 13px; letter-spacing: 0.02em;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span class="badge" style="background: rgba(255,255,255,0.22); color: #ffffff; font-weight: 800; padding: 2px 8px; border-radius: 4px; font-size: 11px;">${esc(group.name)}</span>
                  <span>${esc(group.title)}</span>
                </div>
                <span style="font-size: 11.5px; opacity: 0.85; font-weight: 500;">${group.stages.length} Indicator${group.stages.length > 1 ? 's' : ''}</span>
              </div>
              <div class="table-wrap survey-table-wrap" style="border: 1px solid #166534; border-top: none; border-radius: 0 0 8px 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.04);">
                <table class="survey-monitoring-table" style="margin-bottom: 0;">
                  <thead>
                    ${renderGroupThead(group.stages, surveyMetricMode)}
                  </thead>
                  <tbody>
                    ${surveyTableRows
              .map(
                (r) => `
                      <tr class="${r.isActive ? 'survey-row-active' : ''}" data-survey-filter-province="${esc(r.name)}" style="cursor:pointer;" title="Click to filter by ${esc(r.name)}">
                        ${renderGroupRowCells(r, group.stages, surveyMetricMode)}
                      </tr>
                    `
              )
              .join('')}
                  </tbody>
                  <tfoot>
                    <tr class="survey-tf-total">
                      ${renderGroupTotalCells(surveyTotals, group.stages, surveyMetricMode)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          `
        )
        .join('')}
        </div>
      </div>
    `;

    // 3. Survey Current Status by Province (Column AP) Cross-Tabulation Matrix Table
    const matrixMode = ctx.surveyMatrixMode || 'active'; // 'active' | 'all'

    // Status columns to include
    let statusCols = [];
    if (matrixMode === 'all') {
      const set = new Set(SURVEY_STATUS_STAGES.map((s) => s.status));
      for (const r of enrichedRows) {
        const st = String(r.currentStatus || r.stage || '').trim();
        if (st) set.add(st);
      }
      set.add('Pending Survey');
      statusCols = Array.from(set);
    } else {
      const set = new Set();
      for (const r of enrichedRows) {
        const st = String(r.currentStatus || r.stage || '').trim();
        if (st) set.add(st);
      }
      if (set.size === 0) set.add('Pending Survey');
      statusCols = Array.from(set);
    }

    // Sort statusCols: numbered stages (01..12), custom ones, then Pending Survey
    statusCols.sort((a, b) => {
      const aPending = a.toLowerCase().includes('pending');
      const bPending = b.toLowerCase().includes('pending');
      if (aPending && !bPending) return 1;
      if (!aPending && bPending) return -1;
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      return a.localeCompare(b);
    });

    // Scope rows for matrix (respects Target Year and search query, showing all 6 provinces)
    let matrixScopeRows = enrichedRows;
    if (targetYearFilterVal !== 'ALL') {
      matrixScopeRows = matrixScopeRows.filter((r) => matchesWhereaboutsTargetYear(r, targetYearFilterVal, curYear));
    }
    if (q) {
      matrixScopeRows = matrixScopeRows.filter((r) => {
        const dateText = Object.values(r.datesMap || {}).join(' ');
        const hay = `${r.lhid} ${r.province} ${r.municipality} ${r.barangay} ${r.landOwner} ${r.titleNumber} ${r.lotNumber} ${r.subLotNumber} ${r.marpoConcerned || ''} ${dateText} ${r.stage}`.toLowerCase();
        return hay.includes(q);
      });
    }

    // Initialize aggregation matrix
    const matrixData = {};
    for (const b of DEFAULT_SURVEY_STATUS_BENCHMARKS) {
      matrixData[b.name] = { totalLhs: 0, totalArea: 0, byStatus: {} };
      for (const st of statusCols) {
        matrixData[b.name].byStatus[st] = { lhs: 0, area: 0 };
      }
    }

    const colTotals = {};
    for (const st of statusCols) {
      colTotals[st] = { lhs: 0, area: 0 };
    }
    let grandTotalLhs = 0;
    let grandTotalArea = 0;

    for (const r of matrixScopeRows) {
      const rowProv = r.province || '';
      const rowStatus = String(r.currentStatus || r.stage || '').trim() || 'Pending Survey';
      const carp = parseNumericValue(r.totalArea || r.carpable || 0);

      for (const b of DEFAULT_SURVEY_STATUS_BENCHMARKS) {
        if (matchProvinceName(rowProv, b.name)) {
          if (!matrixData[b.name].byStatus[rowStatus]) {
            matrixData[b.name].byStatus[rowStatus] = { lhs: 0, area: 0 };
          }
          matrixData[b.name].byStatus[rowStatus].lhs += 1;
          matrixData[b.name].byStatus[rowStatus].area += carp;
          matrixData[b.name].totalLhs += 1;
          matrixData[b.name].totalArea += carp;

          if (!colTotals[rowStatus]) {
            colTotals[rowStatus] = { lhs: 0, area: 0 };
          }
          colTotals[rowStatus].lhs += 1;
          colTotals[rowStatus].area += carp;
          grandTotalLhs += 1;
          grandTotalArea += carp;
          break;
        }
      }
    }

    function renderMatrixThead(cols, metricMode) {
      if (metricMode === 'lhs') {
        return `
          <tr class="survey-th-l1">
            <th class="survey-th-unit" style="min-width:140px;">PROVINCE</th>
            ${cols
            .map(
              (st) => `
              <th class="right survey-th-stage ${statusFilterVal === st ? 'survey-col-highlight' : ''}" data-survey-matrix-filter-status="${esc(st)}" style="min-width:110px;cursor:pointer;" title="Click to filter by ${esc(st)}">
                ${esc(st)} (LHS)
              </th>
            `
            )
            .join('')}
            <th class="right survey-th-nep" style="min-width:90px;">TOTAL (LHS)</th>
          </tr>
        `;
      }
      if (metricMode === 'area') {
        return `
          <tr class="survey-th-l1">
            <th class="survey-th-unit" style="min-width:140px;">PROVINCE</th>
            ${cols
            .map(
              (st) => `
              <th class="right survey-th-stage ${statusFilterVal === st ? 'survey-col-highlight' : ''}" data-survey-matrix-filter-status="${esc(st)}" style="min-width:120px;cursor:pointer;" title="Click to filter by ${esc(st)}">
                ${esc(st)} (HAS)
              </th>
            `
            )
            .join('')}
            <th class="right survey-th-nep" style="min-width:110px;">TOTAL (HAS)</th>
          </tr>
        `;
      }
      // 'both'
      return `
        <tr class="survey-th-l1">
          <th rowspan="2" class="survey-th-unit" style="min-width:140px;vertical-align:middle;">PROVINCE</th>
          ${cols
          .map(
            (st) => `
            <th colspan="2" class="center survey-th-stage ${statusFilterVal === st ? 'survey-col-highlight' : ''}" data-survey-matrix-filter-status="${esc(st)}" style="cursor:pointer;" title="Click to filter by ${esc(st)}">
              ${esc(st)}
            </th>
          `
          )
          .join('')}
          <th colspan="2" class="center survey-th-nep">TOTAL</th>
        </tr>
        <tr class="survey-th-l2">
          ${cols
          .map(
            () => `
            <th class="right" style="min-width:55px;">LHS</th>
            <th class="right" style="min-width:95px;">AREA(HAS)</th>
          `
          )
          .join('')}
          <th class="right" style="min-width:55px;">LHS</th>
          <th class="right" style="min-width:95px;">AREA(HAS)</th>
        </tr>
      `;
    }

    function renderMatrixRowCells(b, cols, metricMode) {
      const d = matrixData[b.name] || { totalLhs: 0, totalArea: 0, byStatus: {} };
      if (metricMode === 'lhs') {
        return `
          <td class="survey-td-unit font-bold">${esc(b.name)}</td>
          ${cols
            .map((st) => {
              const cell = d.byStatus[st] || { lhs: 0, area: 0 };
              return `<td class="right ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${cell.lhs > 0
                ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="${esc(st)}" title="Click to view Support List (${cell.lhs} LHs)">${cell.lhs.toLocaleString()}</button>`
                : `<span class="text-muted">0</span>`
                }</td>`;
            })
            .join('')}
          <td class="right font-bold" style="background:#f0fdf4;">${d.totalLhs > 0
            ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="ALL" title="Click to view all Support List for ${esc(b.name)} (${d.totalLhs} LHs)">${d.totalLhs.toLocaleString()}</button>`
            : `<span class="text-muted">0</span>`
          }</td>
        `;
      }
      if (metricMode === 'area') {
        return `
          <td class="survey-td-unit font-bold">${esc(b.name)}</td>
          ${cols
            .map((st) => {
              const cell = d.byStatus[st] || { lhs: 0, area: 0 };
              return `<td class="right ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${cell.area > 0
                ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="${esc(st)}" title="Click to view Support List (${fmtArea(cell.area)} HAS)">${fmtArea(cell.area)}</button>`
                : `<span class="text-muted">0.0000</span>`
                }</td>`;
            })
            .join('')}
          <td class="right font-bold" style="background:#f0fdf4;">${d.totalArea > 0
            ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="ALL" title="Click to view all Support List for ${esc(b.name)} (${fmtArea(d.totalArea)} HAS)">${fmtArea(d.totalArea)}</button>`
            : `<span class="text-muted">0.0000</span>`
          }</td>
        `;
      }
      // 'both'
      return `
        <td class="survey-td-unit font-bold">${esc(b.name)}</td>
        ${cols
          .map((st) => {
            const cell = d.byStatus[st] || { lhs: 0, area: 0 };
            return `
              <td class="right ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${cell.lhs > 0
                ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="${esc(st)}" title="Click to view Support List (${cell.lhs} LHs)">${cell.lhs.toLocaleString()}</button>`
                : `<span class="text-muted">0</span>`
              }</td>
              <td class="right ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${cell.area > 0
                ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="${esc(st)}" title="Click to view Support List (${fmtArea(cell.area)} HAS)">${fmtArea(cell.area)}</button>`
                : `<span class="text-muted">0.0000</span>`
              }</td>
            `;
          })
          .join('')}
        <td class="right font-bold" style="background:#f0fdf4;">${d.totalLhs > 0
          ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="ALL" title="Click to view all Support List for ${esc(b.name)} (${d.totalLhs} LHs)">${d.totalLhs.toLocaleString()}</button>`
          : `<span class="text-muted">0</span>`
        }</td>
        <td class="right font-bold" style="background:#f0fdf4;">${d.totalArea > 0
          ? `<button type="button" class="btn-figure-link font-bold" data-open-survey-support-list data-province="${esc(b.name)}" data-status="ALL" title="Click to view all Support List for ${esc(b.name)} (${fmtArea(d.totalArea)} HAS)">${fmtArea(d.totalArea)}</button>`
          : `<span class="text-muted">0.0000</span>`
        }</td>
      `;
    }

    function renderMatrixTotalCells(cols, metricMode) {
      if (metricMode === 'lhs') {
        return `
          <td class="survey-td-unit">REGION VIII TOTAL</td>
          ${cols
            .map((st) => {
              const tot = colTotals[st]?.lhs || 0;
              return `<td class="right font-bold ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${tot > 0
                ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="${esc(st)}" title="Click to view Region VIII Support List (${tot} LHs)">${tot.toLocaleString()}</button>`
                : '0'
                }</td>`;
            })
            .join('')}
          <td class="right font-bold" style="background:#052e16;">${grandTotalLhs > 0
            ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" title="Click to view all Region VIII Support List (${grandTotalLhs} LHs)">${grandTotalLhs.toLocaleString()}</button>`
            : '0'
          }</td>
        `;
      }
      if (metricMode === 'area') {
        return `
          <td class="survey-td-unit">REGION VIII TOTAL</td>
          ${cols
            .map((st) => {
              const tot = colTotals[st]?.area || 0;
              return `<td class="right font-bold ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${tot > 0
                ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="${esc(st)}" title="Click to view Region VIII Support List (${fmtArea(tot)} HAS)">${fmtArea(tot)}</button>`
                : '0.0000'
                }</td>`;
            })
            .join('')}
          <td class="right font-bold" style="background:#052e16;">${grandTotalArea > 0
            ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" title="Click to view all Region VIII Support List (${fmtArea(grandTotalArea)} HAS)">${fmtArea(grandTotalArea)}</button>`
            : '0.0000'
          }</td>
        `;
      }
      // 'both'
      return `
        <td class="survey-td-unit">REGION VIII TOTAL</td>
        ${cols
          .map((st) => {
            const lhsTot = colTotals[st]?.lhs || 0;
            const areaTot = colTotals[st]?.area || 0;
            return `
              <td class="right font-bold ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${lhsTot > 0
                ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="${esc(st)}" title="Click to view Region VIII Support List (${lhsTot} LHs)">${lhsTot.toLocaleString()}</button>`
                : '0'
              }</td>
              <td class="right font-bold ${statusFilterVal === st ? 'survey-cell-highlight' : ''}">${areaTot > 0
                ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="${esc(st)}" title="Click to view Region VIII Support List (${fmtArea(areaTot)} HAS)">${fmtArea(areaTot)}</button>`
                : '0.0000'
              }</td>
            `;
          })
          .join('')}
        <td class="right font-bold" style="background:#052e16;">${grandTotalLhs > 0
          ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" title="Click to view all Region VIII Support List (${grandTotalLhs} LHs)">${grandTotalLhs.toLocaleString()}</button>`
          : '0'
        }</td>
        <td class="right font-bold" style="background:#052e16;">${grandTotalArea > 0
          ? `<button type="button" class="btn-figure-link font-bold text-white" data-open-survey-support-list data-province="ALL" data-status="ALL" title="Click to view all Region VIII Support List (${fmtArea(grandTotalArea)} HAS)">${fmtArea(grandTotalArea)}</button>`
          : '0.0000'
        }</td>
      `;
    }

    surveyCurrentStatusMatrixHtml = `
      <!-- Survey Current Status by Province Cross-Tabulation Matrix -->
      <div class="panel survey-matrix-panel" id="panel-survey-current-status-matrix" style="margin-bottom: 20px;">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:12px 16px;background:#ffffff;border-bottom:1px solid var(--border);">
          <div style="display:flex;align-items:center;gap:10px;">
            <div style="width:32px;height:32px;border-radius:6px;background:#0f4d2a;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;">
              📊
            </div>
            <div>
              <h3 class="panel-title" style="margin:0;font-size:15px;font-weight:800;color:#0f4d2a;letter-spacing:-0.01em;">
                Survey Current Status by Operating Unit
              </h3>
              <p class="panel-subtitle" style="margin:2px 0 0;font-size:12px;color:var(--text-muted);">
                Cross-tabulation matrix: <strong>Row</strong> = Province • <strong>Column</strong> = Current Status (Column AP)
                ${targetYearFilterVal !== 'ALL' ? ` • <span class="badge badge-gray" style="font-size:11px;">Target Year: ${esc(targetYearFilterVal)}</span>` : ''}
              </p>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <div class="btn-group" role="group" aria-label="Toggle Active vs All Statuses">
              <button
                type="button"
                class="btn btn-xs ${matrixMode === 'active' ? 'btn-primary' : 'btn-secondary'}"
                data-survey-matrix-mode="active"
                title="Show only statuses present in the dataset"
                style="font-size:11.5px;padding:3px 9px;"
              >
                Active Statuses (${statusCols.length})
              </button>
              <button
                type="button"
                class="btn btn-xs ${matrixMode === 'all' ? 'btn-primary' : 'btn-secondary'}"
                data-survey-matrix-mode="all"
                title="Show all 12 workflow stages across the region"
                style="font-size:11.5px;padding:3px 9px;"
              >
                All 12 Stages
              </button>
            </div>
            <span class="badge ${surveyMetricMode === 'both' ? 'badge-green' : surveyMetricMode === 'lhs' ? 'badge-blue' : 'badge-amber'}" style="font-size:11px;padding:3px 8px;">
              ${surveyMetricMode === 'both' ? 'LHS & Area (HAS)' : surveyMetricMode === 'lhs' ? 'LHS Only' : 'Area (HAS) Only'}
            </span>
          </div>
        </div>

        <!-- Merged Integrated Toolbar inside Matrix Panel -->
        <div class="survey-matrix-toolbar whereabouts-toolbar-panel" style="padding:10px 16px;background:#f9fafb;border-bottom:1px solid var(--border);">
          ${whereaboutsControlsHtml}
        </div>

        <div class="panel-body" style="padding:14px 16px;">
          <div class="table-wrap survey-table-wrap" style="border: 1px solid #166534; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.04);">
            <table class="survey-monitoring-table" style="margin-bottom: 0;">
              <thead>
                ${renderMatrixThead(statusCols, surveyMetricMode)}
              </thead>
              <tbody>
                ${DEFAULT_SURVEY_STATUS_BENCHMARKS.map((b) => {
      const isRowActive = provFilterVal !== 'ALL' && matchProvinceName(b.name, provFilterVal);
      return `
                    <tr class="${isRowActive ? 'survey-row-active' : ''}" data-survey-filter-province="${esc(b.name)}" style="cursor:pointer;" title="Click to filter by ${esc(b.name)}">
                      ${renderMatrixRowCells(b, statusCols, surveyMetricMode)}
                    </tr>
                  `;
    }).join('')}
              </tbody>
              <tfoot>
                <tr class="survey-tf-total">
                  ${renderMatrixTotalCells(statusCols, surveyMetricMode)}
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  const standardKpiHtml = `
    <!-- KPI Grid -->
    <section class="kpi-grid">
      <div class="kpi-card highlight">
        <div class="kpi-label">Total ${esc(cfg.tabName)} Parcels</div>
        <div class="kpi-primary">${scopeCount.toLocaleString()} Parcels</div>
        <div class="kpi-secondary">${fmtArea(scopeArea)} CARPable HAS</div>
        <div class="kpi-meta">Active records in ${esc(cfg.tabName)}${provFilterVal !== 'ALL' ? ` (${esc(provFilterVal)})` : ''}</div>
      </div>

      ${scopeDateMetrics
      .map(
        (d) => `
        <div class="kpi-card ${d.badgeClass.replace('badge-', '')}">
          <div class="kpi-label">${esc(d.shortLabel)}</div>
          <div class="kpi-primary">${d.count.toLocaleString()} Parcels</div>
          <div class="kpi-secondary">${fmtArea(d.area)} HAS (${d.rate}%)</div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${d.rate}%;"></div>
          </div>
          <div class="kpi-meta">${esc(d.label)} completed</div>
        </div>
      `
      )
      .join('')}

      <div class="kpi-card">
        <div class="kpi-label">All Milestone Dates Complete</div>
        <div class="kpi-primary">${scopeAllCompleteCount.toLocaleString()} Parcels</div>
        <div class="kpi-secondary">${fmtArea(scopeAllCompleteArea)} HAS (${pct(scopeAllCompleteCount, scopeCount)}%)</div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct(scopeAllCompleteCount, scopeCount)}%;"></div>
        </div>
        <div class="kpi-meta">${scopePendingCount} Parcels with pending dates</div>
      </div>
    </section>
  `;

  const activeNepMsKey = getNepMilestoneKey(viewKey);
  const milestoneLabelMap = {
    'cf_doc': 'CF Documentation',
    'land_survey': 'Land Survey',
    'land_valuation': 'Land Valuation',
    'ep_cloa_registration': 'EP CLOA Registration / Distribution',
    'installation': 'Installation',
    'leasehold': 'Leasehold'
  };
  const displayTabName = cfg.tabName === 'RegistrationDistribution' ? 'Registration / Distribution' : cfg.tabName;
  const milestoneOptoolCtx = {
    ...ctx,
    activeOptoolTab: cfg.tabName,
    cfSurveyFilter: ctx.cfSurveyFilter || 'ALL',
    searchTerm: ctx.optoolSearch || ctx.whereaboutsSearch?.[viewKey] || ctx.searchTerm || '',
    optoolColMode: ctx.optoolColMode || 'preview',
    optoolPage: ctx.optoolPage || 1,
    optoolPageSize: ctx.optoolPageSize || 50,
    optoolColPage: ctx.optoolColPage || 1,
    optoolColFilters: ctx.optoolColFilters || {}
  };
  const optoolTableHtml = renderOptoolTablePanelHtml(milestoneOptoolCtx, {
    showTabStrip: false,
    panelTitle: `${displayTabName} Operational Support List`,
    panelSubtitle: `Active records in ${esc(cfg.tabName)} worksheet • Standardized Operational Columns • Google Sheets Live Sync`
  });

  return `
    ${renderEmptyWorkspaceCallout(state)}

    ${isMilestoneTrackingView ? cfKpiHtml : isSurveyWhereabouts ? surveyKpiHtml : standardKpiHtml}

    ${optoolTableHtml}

    ${isMilestoneTrackingView ? cfStatusTableHtml : ''}

    ${isSurveyWhereabouts ? surveyStatusTableHtml : ''}

    ${isSurveyWhereabouts ? surveyCurrentStatusMatrixHtml : ''}

    <!-- Provincial & Monthly Summary Matrices / Graphs -->
    <div id="whereabouts-graph-container" style="display: ${showGraphVal ? 'block' : 'none'}; margin-bottom: 18px;">
    <section class="grid-2">
      <!-- Panel 1: Provincial Summary Matrix / Graph -->
      <div class="panel">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div>
            <h3 class="panel-title">${esc(cfg.tabName)} Whereabouts by Province ${graphMode === 'graph' ? '(Graph)' : ''}</h3>
            <p class="panel-subtitle">Regional breakdown of ${esc(cfg.dates.map((d) => d.shortLabel).join(', '))}</p>
          </div>
          <div class="btn-group" role="group" aria-label="Toggle Graph or Table view for Province">
            <button type="button" class="btn btn-xs ${graphMode === 'graph' ? 'btn-primary' : 'btn-secondary'}" data-whereabouts-view-mode="graph" title="Show visual comparison graph">📊 Graph</button>
            <button type="button" class="btn btn-xs ${graphMode === 'table' ? 'btn-primary' : 'btn-secondary'}" data-whereabouts-view-mode="table" title="Show data table">▦ Table</button>
          </div>
        </div>
        <div class="panel-body" style="padding:14px 16px;">
          ${graphMode === 'graph'
      ? renderWhereaboutsProvincialGraphSvg(provSummaryList, cfg)
      : `
            <div class="table-wrap">
              <table class="nep-milestone-table">
                <thead>
                  <tr>
                    <th>Province</th>
                    <th class="right">Total</th>
                    <th class="right">Area (HAS)</th>
                    ${cfg.dates.map((d) => `<th class="right">${esc(d.shortLabel)}</th>`).join('')}
                    <th class="right">Complete</th>
                  </tr>
                </thead>
                <tbody>
                  ${provSummaryList.length === 0
        ? `<tr><td colspan="${4 + cfg.dates.length}" class="text-center" style="padding:16px;color:var(--text-muted)">No provincial records found</td></tr>`
        : provSummaryList
          .map(
            (p) => `
                        <tr>
                          <td style="font-weight:700;">
                            <span class="badge badge-gray" style="margin-right:6px;">${esc(p.code)}</span>
                            ${esc(p.name)}
                          </td>
                          <td class="right"><strong>${p.total}</strong></td>
                          <td class="right">${fmtArea(p.area)} HAS</td>
                          ${cfg.dates
                .map((d) => {
                  const cnt = p.dateCounts[d.key] || 0;
                  return `<td class="right">${cnt > 0 ? `<span class="badge ${d.badgeClass}">${cnt}</span>` : `<span style="color:var(--text-muted)">0</span>`}</td>`;
                })
                .join('')}
                          <td class="right">
                            <span class="badge ${p.completeCount === p.total && p.total > 0 ? 'badge-green' : 'badge-gray'}">
                              ${p.completeCount} (${pct(p.completeCount, p.total)}%)
                            </span>
                          </td>
                        </tr>
                      `
          )
          .join('')
      }
                </tbody>
                <tfoot>
                  <tr style="font-weight:700;background:var(--bg-light);border-top:2px solid var(--border);">
                    <td>Region VIII Total</td>
                    <td class="right">${totalCount}</td>
                    <td class="right">${fmtArea(totalArea)} HAS</td>
                    ${dateMetrics.map((d) => `<td class="right"><span class="badge ${d.badgeClass}">${d.count}</span></td>`).join('')}
                    <td class="right"><span class="badge badge-green">${allCompleteCount} (${pct(allCompleteCount, totalCount)}%)</span></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          `
    }
        </div>
      </div>

      <!-- Panel 2: Monthly / Timeline Summary Matrix / Graph -->
      <div class="panel">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div>
            <h3 class="panel-title">${esc(cfg.tabName)} Summary by Reporting Month ${graphMode === 'graph' ? '(Graph)' : ''}</h3>
            <p class="panel-subtitle">Distribution of landholdings across monthly reporting cycles</p>
          </div>
          <div class="btn-group" role="group" aria-label="Toggle Graph or Table view for Month">
            <button type="button" class="btn btn-xs ${graphMode === 'graph' ? 'btn-primary' : 'btn-secondary'}" data-whereabouts-view-mode="graph" title="Show visual trend graph">📊 Graph</button>
            <button type="button" class="btn btn-xs ${graphMode === 'table' ? 'btn-primary' : 'btn-secondary'}" data-whereabouts-view-mode="table" title="Show data table">▦ Table</button>
          </div>
        </div>
        <div class="panel-body" style="padding:14px 16px;">
          ${graphMode === 'graph'
      ? renderWhereaboutsMonthlyGraphSvg(monthSummaryList, cfg)
      : `
            <div class="table-wrap">
              <table class="nep-milestone-table">
                <thead>
                  <tr>
                    <th>Reporting Month</th>
                    <th class="right">Parcels</th>
                    <th class="right">Area (HAS)</th>
                    <th class="right">Dates Populated</th>
                  </tr>
                </thead>
                <tbody>
                  ${monthSummaryList.length === 0
        ? `<tr><td colspan="4" class="text-center" style="padding:16px;color:var(--text-muted)">No monthly records</td></tr>`
        : monthSummaryList
          .map(
            (m) => `
                        <tr>
                          <td style="font-weight:700;">
                            <span class="badge ${m.label.includes('Undated') ? 'badge-gray' : 'badge-amber'}">
                              ${esc(m.label)}
                            </span>
                          </td>
                          <td class="right"><strong>${m.total}</strong></td>
                          <td class="right">${fmtArea(m.area)} HAS</td>
                          <td class="right"><span class="badge ${m.completeCount > 0 ? 'badge-green' : 'badge-gray'}">${m.completeCount} (${pct(m.completeCount, m.total)}%)</span></td>
                        </tr>
                      `
          )
          .join('')
      }
                </tbody>
                <tfoot>
                  <tr style="font-weight:700;background:var(--bg-light);border-top:2px solid var(--border);">
                    <td>Total Monthly Cycles</td>
                    <td class="right">${totalCount}</td>
                    <td class="right">${fmtArea(totalArea)} HAS</td>
                    <td class="right">${allCompleteCount}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          `
    }
        </div>
      </div>
    </section>
    </div>

    ${!isSurveyWhereabouts
      ? `
    <!-- Master Ledger Panel -->
    <div class="panel" id="panel-whereabouts-master">
      <div class="panel-header nep-panel-header">
        <div>
          <h3 class="panel-title">${esc(cfg.tabName)} Whereabouts Master Ledger</h3>
          <p class="panel-subtitle">Individual landholdings showing ${esc(cfg.dates.map((d) => d.label).join(' • '))}</p>
        </div>
        ${whereaboutsControlsHtml}
      </div>

      <div style="padding:8px 16px;background:var(--bg-light);border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12.5px;">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
          <span>
            Showing <strong>${showingRange}</strong> of <strong>${totalFiltered.toLocaleString()}</strong> matching ${esc(cfg.tabName)} records
            • <strong style="color:var(--dar-green-dark,#09341b);">${fmtArea(totalFilteredArea)} HAS</strong>
          </span>
          <span style="display:inline-flex;align-items:center;gap:4px;margin-left:4px;">
            <label for="whereabouts-page-size" style="color:var(--text-muted,#6b7280);font-size:12px;margin:0;">Rows:</label>
            <select
              id="whereabouts-page-size"
              class="toolbar-select whereabouts-page-size-select"
              style="height:26px;font-size:12px;padding:2px 6px;border-radius:4px;border:1px solid var(--border,#d1d5db);background:#ffffff;cursor:pointer;"
              aria-label="Rows per page"
            >
              <option value="25" ${String(rawPageSizeVal) === '25' ? 'selected' : ''}>25</option>
              <option value="50" ${String(rawPageSizeVal) === '50' ? 'selected' : ''}>50</option>
              <option value="100" ${String(rawPageSizeVal) === '100' ? 'selected' : ''}>100</option>
              <option value="250" ${String(rawPageSizeVal) === '250' ? 'selected' : ''}>250</option>
              <option value="ALL" ${isShowAllRows ? 'selected' : ''}>All</option>
            </select>
          </span>
          <button type="button" class="page-btn" data-whereabouts-hscroll="-360" data-hscroll="-360" title="Scroll table left" style="height:26px;font-size:11.5px;padding:0 8px;display:inline-flex;align-items:center;gap:2px;">◀ Left</button>
          <button type="button" class="page-btn" data-whereabouts-hscroll="360" data-hscroll="360" title="Scroll table right" style="height:26px;font-size:11.5px;padding:0 8px;display:inline-flex;align-items:center;gap:2px;">Right ▶</button>
          ${(isMilestoneTrackingView || isSurveyWhereabouts) && targetYearFilterVal !== 'ALL' ? `<span class="badge badge-gray">Target Year: ${esc(targetYearFilterVal)}</span>` : ''}
          ${provFilterVal !== 'ALL' ? `<span class="badge badge-green">Province: ${esc(provFilterVal)}</span>` : ''}
          ${Object.entries(activeColFilters)
        .map(([k, s]) => {
          if (k === 'province' || !s || !s.value || s.value === 'ALL') return '';
          return `<span class="badge badge-blue">${esc(k)}: ${esc(s.value)}</span>`;
        })
        .join(' ')}
          ${statusFilterVal !== 'ALL' && !activeColFilters.stage ? `<span class="badge badge-amber">Filter: ${esc(statusFilterVal)}</span>` : ''}
          ${q ? `<span class="badge badge-gray">Search: "${esc(q)}"</span>` : ''}
          ${hasAnyActiveFilter
        ? `
            <button type="button" class="btn btn-secondary btn-xs" id="btn-whereabouts-clear-all-filters" style="font-size:11.5px;padding:2px 8px;margin-left:4px;" title="Reset all column and toolbar filters">
              ✕ Clear Filters
            </button>
          `
        : ''
      }
        </div>
        ${totalPages > 1
        ? `
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="btn btn-secondary btn-xs" data-whereabouts-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}>« Prev</button>
            <span style="font-weight:600;">Page ${currentPage} of ${totalPages}</span>
            <button type="button" class="btn btn-secondary btn-xs" data-whereabouts-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}>Next »</button>
          </div>
        `
        : ''
      }
      </div>

      <div class="table-wrap whereabouts-table-wrap" id="whereabouts-table-wrap">
        <table class="nep-milestone-table" style="min-width:1280px;width:100%;">
          <thead>
            <tr>
              <th style="width:36px;" class="center">#</th>
              ${(() => {
        const lhidLabel = getWhereaboutsColFilterLabel(activeColFilters.lhid);
        const provLabel = getWhereaboutsColFilterLabel(
          activeColFilters.province,
          selectedProvs.length > 0
            ? (selectedProvs.length <= 2 ? selectedProvs.join(', ') : `${selectedProvs.length} selected`)
            : ''
        );
        const muniLabel = getWhereaboutsColFilterLabel(activeColFilters.municipality);
        const loLabel = getWhereaboutsColFilterLabel(activeColFilters.landOwner);
        const targetColLabel = getWhereaboutsColFilterLabel(activeColFilters.target);
        const stageLabel = getWhereaboutsColFilterLabel(
          activeColFilters.stage,
          statusFilterVal !== 'ALL' && !statusFilterVal.startsWith('with_') && statusFilterVal !== 'all_complete' && statusFilterVal !== 'pending'
            ? statusFilterVal
            : ''
        );
        return `
              <th>
                <button
                  type="button"
                  class="col-filter-btn ${lhidLabel ? 'active-filter' : ''}"
                  data-whereabouts-col-dropdown="lhid"
                  data-col-label="LHID"
                  aria-haspopup="listbox"
                  aria-label="Filter LHID"
                  title="${lhidLabel ? `LHID: ${esc(lhidLabel)}` : 'Filter LHID'}"
                >
                  <span class="col-filter-col-title">LHID</span>
                  <span class="col-filter-btn-text" ${lhidLabel ? '' : 'hidden'}>${lhidLabel ? esc(lhidLabel) : ''}</span>
                  <span class="col-filter-caret">▾</span>
                </button>
              </th>
              <th>
                <button
                  type="button"
                  class="col-filter-btn ${provLabel ? 'active-filter' : ''}"
                  data-whereabouts-col-dropdown="province"
                  data-col-label="Province"
                  aria-haspopup="listbox"
                  aria-label="Filter Province"
                  title="${provLabel ? `Province: ${esc(provLabel)}` : 'Filter Province'}"
                >
                  <span class="col-filter-col-title">PROVINCE</span>
                  <span class="col-filter-btn-text" ${provLabel ? '' : 'hidden'}>${provLabel ? esc(provLabel) : ''}</span>
                  <span class="col-filter-caret">▾</span>
                </button>
              </th>
              <th>
                <button
                  type="button"
                  class="col-filter-btn ${muniLabel ? 'active-filter' : ''}"
                  data-whereabouts-col-dropdown="municipality"
                  data-col-label="Municipality"
                  aria-haspopup="listbox"
                  aria-label="Filter Municipality"
                  title="${muniLabel ? `Municipality: ${esc(muniLabel)}` : 'Filter Municipality'}"
                >
                  <span class="col-filter-col-title">MUNICIPALITY</span>
                  <span class="col-filter-btn-text" ${muniLabel ? '' : 'hidden'}>${muniLabel ? esc(muniLabel) : ''}</span>
                  <span class="col-filter-caret">▾</span>
                </button>
              </th>
              <th>
                <button
                  type="button"
                  class="col-filter-btn ${loLabel ? 'active-filter' : ''}"
                  data-whereabouts-col-dropdown="landOwner"
                  data-col-label="Landowner / Title"
                  aria-haspopup="listbox"
                  aria-label="Filter Landowner / Title"
                  title="${loLabel ? `Landowner: ${esc(loLabel)}` : 'Filter Landowner / Title'}"
                >
                  <span class="col-filter-col-title">LANDOWNER / TITLE</span>
                  <span class="col-filter-btn-text" ${loLabel ? '' : 'hidden'}>${loLabel ? esc(loLabel) : ''}</span>
                  <span class="col-filter-caret">▾</span>
                </button>
              </th>
              <th>MARPO Concerned</th>
              <th class="right">Total Area (HAS)</th>
              <th class="right">CARPable Area (HAS)</th>
              ${cfg.dates
            .map((d) => {
              const dLabel = getWhereaboutsColFilterLabel(activeColFilters[d.key]);
              return `
                    <th>
                      <button
                        type="button"
                        class="col-filter-btn ${dLabel ? 'active-filter' : ''}"
                        data-whereabouts-col-dropdown="${esc(d.key)}"
                        data-col-label="${esc(d.label)}"
                        aria-haspopup="listbox"
                        aria-label="Filter ${esc(d.label)}"
                        title="${dLabel ? `${esc(d.label)}: ${esc(dLabel)}` : `Filter ${esc(d.label)}`}"
                      >
                        <span class="col-filter-col-title">${esc(d.label)}</span>
                        <span class="col-filter-btn-text" ${dLabel ? '' : 'hidden'}>${dLabel ? esc(dLabel) : ''}</span>
                        <span class="col-filter-caret">▾</span>
                      </button>
                    </th>
                  `;
            })
            .join('')}
              ${cfg.extraColHeader
            ? `
                <th>
                  <button
                    type="button"
                    class="col-filter-btn ${targetColLabel ? 'active-filter' : ''}"
                    data-whereabouts-col-dropdown="target"
                    data-col-label="${esc(cfg.extraColHeader)}"
                    aria-haspopup="listbox"
                    aria-label="Filter ${esc(cfg.extraColHeader)}"
                    title="${targetColLabel ? `${esc(cfg.extraColHeader)}: ${esc(targetColLabel)}` : `Filter ${esc(cfg.extraColHeader)}`}"
                  >
                    <span class="col-filter-col-title">${esc(cfg.extraColHeader.toUpperCase())}</span>
                    <span class="col-filter-btn-text" ${targetColLabel ? '' : 'hidden'}>${targetColLabel ? esc(targetColLabel) : ''}</span>
                    <span class="col-filter-caret">▾</span>
                  </button>
                </th>
              `
            : ''
          }
              <th>TARGET YEAR</th>
              <th>
                <button
                  type="button"
                  class="col-filter-btn ${stageLabel ? 'active-filter' : ''}"
                  data-whereabouts-col-dropdown="stage"
                  data-col-label="Whereabouts Status"
                  aria-haspopup="listbox"
                  aria-label="Filter Whereabouts Status"
                  title="${stageLabel ? `Status: ${esc(stageLabel)}` : 'Filter Whereabouts Status'}"
                >
                  <span class="col-filter-col-title">WHEREABOUTS STATUS</span>
                  <span class="col-filter-btn-text" ${stageLabel ? '' : 'hidden'}>${stageLabel ? esc(stageLabel) : ''}</span>
                  <span class="col-filter-caret">▾</span>
                </button>
              </th>
                `;
      })()}
              <th class="right" style="width:110px;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${pagedRows.length === 0
        ? `
              <tr>
                <td colspan="${11 + cfg.dates.length}" class="text-center" style="padding:28px 14px;color:var(--text-muted);">
                  <div style="font-size:15px;font-weight:700;margin-bottom:4px;">No ${esc(cfg.tabName)} records match the selected filters</div>
                  <div style="font-size:12px;">Try clearing search or changing the province / date status filters.</div>
                </td>
              </tr>
            `
        : pagedRows
          .map((r, idx) => {
            const rowNum = (currentPage - 1) * pageSize + idx + 1;
            return `
                  <tr>
                    <td class="text-muted" style="font-size:11px;">${rowNum}</td>
                    <td>
                      <button
                        type="button"
                        class="link-btn lhid-chip"
                        data-lhid="${esc(formatLhidDisplay(r.lhid))}"
                        title="Click to view Landholding Profile &amp; Milestones"
                      >
                        ${esc(formatLhidDisplay(r.lhid))}
                      </button>
                    </td>
                    <td>
                      <span class="badge badge-gray" style="font-weight:600;">${esc(r.province)}</span>
                    </td>
                    <td style="font-size:12px;">
                      <div><strong>${esc(r.municipality)}</strong></div>
                      <div class="text-muted">${esc(r.barangay)}</div>
                    </td>
                    <td style="font-size:12px;">
                      <div><strong>${esc(r.landOwner)}</strong></div>
                      <div class="text-muted">Title: ${esc(r.titleNumber)}</div>
                    </td>
                    <td style="font-size:12px;">${esc(r.marpoConcerned || '—')}</td>
                    <td class="right" style="font-weight:600;font-variant-numeric:tabular-nums;">
                      ${fmtArea(r.totalArea || r.areaHas || r.carpable)} <span style="font-size:10.5px;color:var(--text-muted)">HAS</span>
                    </td>
                    <td class="right" style="font-weight:600;font-variant-numeric:tabular-nums;color:var(--dar-green,#0f4d2a);">
                      ${fmtArea(r.carpable || r.totalArea)} <span style="font-size:10.5px;color:var(--text-muted)">HAS</span>
                    </td>
                    ${cfg.dates
                .map((d) => {
                  const val = r.datesMap[d.key];
                  if (!val) {
                    return `<td><span class="badge badge-gray" style="opacity:0.75;">Pending</span></td>`;
                  }
                  const displayVal = d.isMonth ? formatReportedMonthDisplay(val) : val;
                  return `<td><span class="badge ${d.badgeClass}" style="font-weight:700;"><span style="margin-right:3px;">${d.icon || ''}</span>${esc(displayVal)}</span></td>`;
                })
                .join('')}
                    ${cfg.extraColValue ? `<td style="font-size:11.5px;">${cfg.extraColValue(r)}</td>` : ''}
                    <td>
                      ${r.targetYear ? `<span class="badge badge-gray">${esc(formatYearDisplay(r.targetYear))}</span>` : '<span class="text-muted">—</span>'}
                    </td>
                    <td>
                      <span class="badge ${esc(r.stageBadge)}" style="font-weight:700;">${esc(r.stage)}</span>
                    </td>
                    <td class="right" style="white-space:nowrap;">
                      ${(r.pdfFile || r.transmittalSrPdf || r.row?.pdfFile || r.row?.transmittalSrPdf) ? `<a href="${esc(normalizePdfUrl(r.pdfFile || r.transmittalSrPdf || r.row?.pdfFile || r.row?.transmittalSrPdf))}" target="_blank" rel="noopener noreferrer" class="badge badge-success pdf-link" style="text-decoration:none;display:inline-flex;align-items:center;gap:3px;padding:3px 7px;font-weight:600;margin-right:6px;" title="${esc(r.pdfFile || r.transmittalSrPdf || r.row?.pdfFile || r.row?.transmittalSrPdf)}"><span style="font-size:11px;">📄</span> ${isMovWhereabouts ? 'MOV Scanned File' : 'PDF'}</a>` : ''}
                      <button
                        type="button"
                        class="btn btn-secondary btn-xs btn-whereabouts-edit-record"
                        data-open-optool-tab="${esc(cfg.openTabName)}"
                        data-edit-tab="${esc(cfg.tabName)}"
                        data-edit-row-index="${r.__originalIndex !== undefined ? r.__originalIndex : ''}"
                        data-edit-lhid="${esc(formatLhidDisplay(r.lhid))}"
                        title="Directly edit this ${esc(cfg.tabName)} record"
                      >
                        Open in ${esc(cfg.openTabName)} (Edit)
                      </button>
                    </td>
                  </tr>
                `;
          })
          .join('')
      }
          </tbody>
        </table>
      </div>
      <div class="whereabouts-bottom-bar" style="padding:8px 16px;background:var(--bg-light);border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12.5px;">
        <div style="display:flex;align-items:center;flex-wrap:wrap;gap:8px;">
          <span>
            Showing <strong>${showingRange}</strong> of <strong>${totalFiltered.toLocaleString()}</strong> matching ${esc(cfg.tabName)} records
            • <strong style="color:var(--dar-green-dark,#09341b);">${fmtArea(totalFilteredArea)} HAS</strong>
          </span>
          <button type="button" class="page-btn" data-whereabouts-hscroll="-360" data-hscroll="-360" title="Scroll table left" style="height:26px;font-size:11.5px;padding:0 8px;display:inline-flex;align-items:center;gap:2px;">◀ Left</button>
          <button type="button" class="page-btn" data-whereabouts-hscroll="360" data-hscroll="360" title="Scroll table right" style="height:26px;font-size:11.5px;padding:0 8px;display:inline-flex;align-items:center;gap:2px;">Right ▶</button>
        </div>
        ${totalPages > 1
        ? `
          <div style="display:flex;align-items:center;gap:6px;">
            <button type="button" class="btn btn-secondary btn-xs" data-whereabouts-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}>« Prev</button>
            <span style="font-weight:600;">Page ${currentPage} of ${totalPages}</span>
            <button type="button" class="btn btn-secondary btn-xs" data-whereabouts-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}>Next »</button>
          </div>
        `
        : ''
      }
      </div>
    </div>
    `
      : ''
    }
  `;
}

export function renderCfWhereaboutsView(ctx) {
  return renderMilestoneWhereaboutsView(ctx, WHEREABOUTS_CONFIGS['cf-whereabouts']);
}

export function renderSurveyWhereaboutsView(ctx) {
  return renderMilestoneWhereaboutsView(ctx, WHEREABOUTS_CONFIGS['survey-whereabouts']);
}

export function renderMovWhereaboutsView(ctx) {
  return renderMilestoneWhereaboutsView(ctx, WHEREABOUTS_CONFIGS['mov-whereabouts']);
}

export function renderRegDistWhereaboutsView(ctx) {
  return renderMilestoneWhereaboutsView(ctx, WHEREABOUTS_CONFIGS['regdist-whereabouts']);
}

export function renderInstallationWhereaboutsView(ctx) {
  return renderMilestoneWhereaboutsView(ctx, WHEREABOUTS_CONFIGS['installation-whereabouts']);
}

/**
 * Extracts Area Tenanted (Column M, 13th column) from any Leasehold record.
 */
export function getLeaseholdAreaTenanted(r) {
  if (!r || typeof r !== 'object') return 0;
  const direct =
    r.areaTenanted ??
    r['AREA TENANTED (Has)'] ??
    r['Area Tenanted (Has)'] ??
    r['AREA TENANTED (HAS)'] ??
    r['area tenanted (has)'] ??
    r['AREA TENANTED'] ??
    r['Area Tenanted'] ??
    r['area_tenanted'] ??
    r['areaTenantedHas'];
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
    const val = parseNumericValue(direct);
    if (Number.isFinite(val) && val > 0) return val;
  }
  for (const k of Object.keys(r)) {
    const kNorm = k.toLowerCase().replace(/[^a-z]/g, '');
    if (kNorm.includes('tenanted') || (kNorm.includes('area') && kNorm.includes('tenant'))) {
      const val = parseNumericValue(r[k]);
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  const fallback = r.areaPerTitle ?? r['AREA PER TITLE (Has)'] ?? r['Area Per Title (Has)'] ?? r.area ?? 0;
  const fbVal = parseNumericValue(fallback);
  return Number.isFinite(fbVal) && fbVal >= 0 ? fbVal : 0;
}

/**
 * Extracts Target Year (Column AF, 32nd column) from any Leasehold record.
 */
export function getLeaseholdTargetYear(r) {
  if (!r || typeof r !== 'object') return '';
  const direct =
    r.targetYear ??
    r['TARGET YEAR'] ??
    r['Target Year'] ??
    r['TargetYear'] ??
    r['TARGET_YEAR'] ??
    r['target_year'] ??
    r['TARGET'] ??
    r['Target'] ??
    r['targetYearAF'];
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
    const str = String(direct).trim().replace(/\.0$/, '');
    const m = str.match(/\b(20[1-3]\d)\b/);
    if (m) return m[1];
  }
  for (const k of Object.keys(r)) {
    const kNorm = k.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (kNorm.includes('targetyear') || (kNorm.includes('target') && kNorm.includes('year'))) {
      const str = String(r[k] || '').trim().replace(/\.0$/, '');
      const m = str.match(/\b(20[1-3]\d)\b/);
      if (m) return m[1];
    }
  }
  const dateVal = r.dateContractRegistered || r['*DATE CONTRACT REGISTERED (mm/dd/yyyy)'] || r.datePlrRegistered || r['*DATE PLR REGISTERED (mm/dd/yyyy)'] || '';
  if (dateVal) {
    const dm = String(dateVal).match(/\b(20[1-3]\d)\b/);
    if (dm) return dm[1];
  }
  return '';
}

export function computeMilestoneWhereaboutsBreakdown(state, schemas, selectedCode = 'ALL') {
  const isAll = !selectedCode || selectedCode === 'ALL';
  const optoolObj = state?.allOptool || state?.optool || {};
  const allDbRows = (state?.allDatabase && state.allDatabase.length > 0)
    ? state.allDatabase
    : (optoolObj.Database || []);
  const dbMap = new Map();
  for (const db of allDbRows) {
    const rawKey = String(db.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(db.lhid).toLowerCase();
    if (cleanKey && !dbMap.has(cleanKey)) dbMap.set(cleanKey, db);
    if (rawKey && !dbMap.has(rawKey)) dbMap.set(rawKey, db);
  }

  const matchesCode = (r) => {
    if (isAll) return true;
    const cleanKey = formatLhidDisplay(r.lhid || '').toLowerCase();
    const rawKey = String(r.lhid || '').trim().toLowerCase();
    const db = (cleanKey ? dbMap.get(cleanKey) : null) || (rawKey ? dbMap.get(rawKey) : null) || {};
    const prov =
      r.provs ||
      r.Provs ||
      r.PROVS ||
      r.province ||
      r.provincename ||
      r.prov ||
      r.PROVINCE ||
      r.Province ||
      r.ProvinceName ||
      db.province ||
      db.provincename ||
      db.Province ||
      db.ProvinceName ||
      '';
    if (!prov) return false;
    const code = resolveProvinceCode(prov, schemas);
    return code ? code === selectedCode : matchProvinceName(prov, selectedCode);
  };

  const getArea = (r) => {
    const cleanKey = formatLhidDisplay(r.lhid || '').toLowerCase();
    const rawKey = String(r.lhid || '').trim().toLowerCase();
    const db = (cleanKey ? dbMap.get(cleanKey) : null) || (rawKey ? dbMap.get(rawKey) : null) || {};
    return parseNumericValue(
      r.areaTenanted ||
      r['AREA TENANTED (Has)'] ||
      r['Area Tenanted (Has)'] ||
      r['AREA TENANTED (HAS)'] ||
      r['area tenanted (has)'] ||
      r['AREA TENANTED'] ||
      r['Area Tenanted'] ||
      r['area_tenanted'] ||
      r['areaTenantedHas'] ||
      r.areaPerTitle ||
      r['AREA PER TITLE (Has)'] ||
      r['Area Per Title (Has)'] ||
      r.totalArea ||
      r.carpable ||
      r.areaHas ||
      r.areaHas1 ||
      r.areaHas2 ||
      r.computedArea ||
      db.totalArea ||
      db.carpable ||
      0
    );
  };

  // 1. CF(DOC)
  const allCfRows = (optoolObj['CF(DOC)'] || []).filter(matchesCode);
  const cfCount = allCfRows.length;
  const cfArea = allCfRows.reduce((s, r) => s + getArea(r), 0);

  const cfNeedingRows = allCfRows.filter((r) => {
    const req = String(r.surveyRequirement || r['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
    return req.includes('needing') && !req.includes('not needing');
  });
  const cfNeedingCount = cfNeedingRows.length;
  const cfNeedingArea = cfNeedingRows.reduce((s, r) => s + getArea(r), 0);

  const cfNotNeedingRows = allCfRows.filter((r) => {
    const req = String(r.surveyRequirement || r['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
    return req.includes('not needing');
  });
  const cfNotNeedingCount = cfNotNeedingRows.length;
  const cfNotNeedingArea = cfNotNeedingRows.reduce((s, r) => s + getArea(r), 0);

  const cfUnspecifiedCount = Math.max(0, cfCount - (cfNeedingCount + cfNotNeedingCount));
  const cfUnspecifiedArea = Math.max(0, cfArea - (cfNeedingArea + cfNotNeedingArea));

  // 2. Survey
  const allSurveyRows = (optoolObj.Survey || []).filter(matchesCode);
  const surveyCount = allSurveyRows.length;
  const surveyArea = allSurveyRows.reduce((s, r) => s + getArea(r), 0);

  // 3. MOV (Land Valuation)
  const allMovRows = (optoolObj.MOV || []).filter(matchesCode);
  const movCount = allMovRows.length;
  const movArea = allMovRows.reduce((s, r) => s + getArea(r), 0);

  // 4. RegistrationDistribution
  const regDistRaw = (state?.allRegDist && state.allRegDist.length > 0)
    ? state.allRegDist
    : (optoolObj.RegistrationDistribution || optoolObj['Registration/Distribution'] || []);
  const allRegRows = regDistRaw.filter(matchesCode);
  const regCount = allRegRows.length;
  const regArea = allRegRows.reduce((s, r) => s + getArea(r), 0);

  // 5. Installation
  const allInstRows = (optoolObj.Installation || []).filter(matchesCode);
  const instCount = allInstRows.length;
  const instArea = allInstRows.reduce((s, r) => s + getArea(r), 0);

  // 6. Leasehold (Uses Column M: Area Tenanted)
  const leaseRowsRaw = (state?.allLeasehold && state.allLeasehold.length)
    ? state.allLeasehold
    : ((state?.leasehold && state.leasehold.length) ? state.leasehold : (optoolObj.Leasehold || []));
  const allLeaseRows = leaseRowsRaw.filter(matchesCode);
  const leaseCount = allLeaseRows.length;
  const leaseArea = allLeaseRows.reduce((s, r) => s + (getLeaseholdAreaTenanted(r) || 0), 0);

  // Targets from Database LAD Balance
  const scopedDb = allDbRows.filter(matchesCode);
  const ladDb = scopedDb.filter(isLadBalance);
  const targetLhs = ladDb.length;
  const targetArea = ladDb.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || 0), 0);

  return {
    selectedCode,
    isAll,
    targetLhs,
    targetArea,
    cf: {
      count: cfCount,
      area: cfArea,
      needingCount: cfNeedingCount,
      needingArea: cfNeedingArea,
      notNeedingCount: cfNotNeedingCount,
      notNeedingArea: cfNotNeedingArea,
      unspecifiedCount: cfUnspecifiedCount,
      unspecifiedArea: cfUnspecifiedArea
    },
    survey: { count: surveyCount, area: surveyArea },
    mov: { count: movCount, area: movArea },
    regdist: { count: regCount, area: regArea },
    installation: { count: instCount, area: instArea },
    leasehold: { count: leaseCount, area: leaseArea }
  };
}

export function renderMapDetailCardInner(selectedCode, provRows = [], provTotals = {}, mb = null) {
  const isAll = !selectedCode || selectedCode === 'ALL';
  const p = isAll ? null : (provRows || []).find((r) => r.code === selectedCode);

  const title = p ? `${p.name} (${p.code})` : 'Region VIII Consolidated';
  const subtitle = p ? 'Provincial LAD Target & Park Breakdown' : 'All 6 Provincial Nodes Active Portfolio';
  const ladLhs = p ? (p.ladLhs || 0) : (provTotals.ladLhs || 0);
  const ladArea = p ? (p.ladArea || 0) : (provTotals.ladArea || 0);
  const tempLhs = p ? (p.tempLhs || 0) : (provTotals.tempLhs || 0);
  const tempArea = p ? (p.tempArea || 0) : (provTotals.tempArea || 0);
  const dbLhs = p ? (p.dbLhs || 0) : (provTotals.totalLhs || 0);
  const dbArea = p ? (p.dbArea || 0) : (provTotals.totalArea || 0);
  const regArea = p ? (p.regArea || 0) : (provTotals.regArea || 0);
  const pct = p ? p.pct : (provTotals.pct || '0.0');

  const badgeClass = isAll ? 'badge-blue' : 'badge-green';
  const badgeText = isAll ? 'Region Wide' : `${p.code} Active`;
  const pctBadgeClass = Number(pct) >= 50 ? 'badge-green' : Number(pct) > 0 ? 'badge-blue' : 'badge-gray';

  const {
    cf = { count: 0, area: 0, needingCount: 0, needingArea: 0, notNeedingCount: 0, notNeedingArea: 0, unspecifiedCount: 0 },
    survey = { count: 0, area: 0 },
    mov = { count: 0, area: 0 },
    regdist = { count: 0, area: 0 },
    installation = { count: 0, area: 0 },
    leasehold = { count: 0, area: 0 }
  } = mb || {};

  return `
    <div style="background:var(--surface,#ffffff);border:1px solid var(--border);border-radius:8px;padding:12px;box-shadow:0 1px 4px rgba(0,0,0,0.04);">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border);">
        <div style="display:flex;align-items:center;gap:6px;">
          <span style="font-size:16px;">📍</span>
          <div>
            <h4 style="margin:0;font-size:13px;font-weight:800;color:var(--dar-green-dark,#0a361d);">${esc(title)}</h4>
            <span style="font-size:10.5px;color:var(--text-muted);">${esc(subtitle)}</span>
          </div>
        </div>
        <span class="badge ${badgeClass}" style="font-size:10.5px;">${esc(badgeText)}</span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px;">
        <!-- LAD Balance Box -->
        <div style="background:rgba(16,185,129,0.06);border:1px solid rgba(16,185,129,0.22);border-radius:6px;padding:8px 10px;">
          <div style="font-size:10px;font-weight:800;color:var(--dar-green,#059669);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:2px;">
            🎯 LAD Balance
          </div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;line-height:1.2;">
            ${ladLhs.toLocaleString()} <span style="font-size:10.5px;font-weight:600;color:var(--text-muted);">LHs</span>
          </div>
          <div style="font-size:11.5px;font-weight:700;color:var(--dar-green,#059669);margin-top:2px;">
            ${fmtArea(ladArea)} <span style="font-size:9.5px;font-weight:600;">HAS</span>
          </div>
        </div>

        <!-- Temp. Park Box -->
        <div style="background:rgba(245,158,11,0.06);border:1px solid rgba(245,158,11,0.25);border-radius:6px;padding:8px 10px;">
          <div style="font-size:10px;font-weight:800;color:#b45309;text-transform:uppercase;letter-spacing:0.04em;margin-bottom:2px;">
            ⏳ Temp. Park
          </div>
          <div style="font-size:15px;font-weight:800;color:#0f172a;line-height:1.2;">
            ${tempLhs.toLocaleString()} <span style="font-size:10.5px;font-weight:600;color:var(--text-muted);">LHs</span>
          </div>
          <div style="font-size:11.5px;font-weight:700;color:#b45309;margin-top:2px;">
            ${fmtArea(tempArea)} <span style="font-size:9.5px;font-weight:600;">HAS</span>
          </div>
        </div>
      </div>

      <div style="padding-top:8px;border-top:1px dashed var(--border);display:flex;flex-direction:column;gap:4px;font-size:11px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="color:var(--text-muted);">Total Master Database:</span>
          <strong>${dbLhs.toLocaleString()} LHs (${fmtArea(dbArea)} HAS)</strong>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="color:var(--text-muted);">Registered Accomplishment:</span>
          <div>
            <strong style="color:var(--dar-blue,#1e40af);">${fmtArea(regArea)} HAS</strong>
            <span class="badge ${pctBadgeClass}" style="margin-left:4px;font-size:10px;">${pct}%</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderProvTableDetailHtml({ breakdown, selectedCode, provRows = [] } = {}) {
  const isAll = !selectedCode || selectedCode === 'ALL';
  const node = DEFAULT_CF_PROVINCES.find((p) => p.code === selectedCode);
  const provName = node ? node.name : (selectedCode || 'Region VIII');
  const scopeBadge = isAll ? 'Region VIII Consolidated' : `${node ? node.name : selectedCode} (${selectedCode})`;
  const statusBadgeClass = isAll ? 'badge-blue' : 'badge-green';

  const {
    cf = { count: 0, area: 0, needingCount: 0, needingArea: 0, notNeedingCount: 0, notNeedingArea: 0, unspecifiedCount: 0, unspecifiedArea: 0 },
    survey = { count: 0, area: 0 },
    mov = { count: 0, area: 0 },
    regdist = { count: 0, area: 0 },
    installation = { count: 0, area: 0 },
    leasehold = { count: 0, area: 0 }
  } = breakdown || {};

  // Donut chart calculations for CF Survey Requirement
  const totalCfLhs = (cf.needingCount || 0) + (cf.notNeedingCount || 0) + (cf.unspecifiedCount || 0);
  const needingPct = totalCfLhs > 0 ? ((cf.needingCount / totalCfLhs) * 100).toFixed(1) : '0.0';
  const notNeedingPct = totalCfLhs > 0 ? ((cf.notNeedingCount / totalCfLhs) * 100).toFixed(1) : '0.0';
  const unspecifiedPct = totalCfLhs > 0 ? ((cf.unspecifiedCount / totalCfLhs) * 100).toFixed(1) : '0.0';

  // Build SVG Donut for CF Survey Requirement
  const cx = 65;
  const cy = 65;
  const r = 52;
  const r0 = 30;

  const donutSlices = [
    { label: 'Needing Survey', count: cf.needingCount || 0, color: '#f59e0b', navSurvey: 'Needing Survey' },
    { label: 'Not Needing Survey', count: cf.notNeedingCount || 0, color: '#10b981', navSurvey: 'Not Needing Survey' },
    { label: 'Pending Classification', count: cf.unspecifiedCount || 0, color: '#94a3b8', navSurvey: '' }
  ].filter((s) => s.count > 0);

  let donutPaths = '';
  if (totalCfLhs <= 0) {
    donutPaths = `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#e2e8f0" />
      <circle cx="${cx}" cy="${cy}" r="${r0}" fill="#ffffff" />
      <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#94a3b8">No CF Data</text>
    `;
  } else if (donutSlices.length === 1) {
    const s = donutSlices[0];
    donutPaths = `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="${s.color}" />
      <circle cx="${cx}" cy="${cy}" r="${r0}" fill="#ffffff" />
    `;
  } else {
    let curAngle = -Math.PI / 2;
    donutPaths = donutSlices
      .map((s) => {
        const fraction = s.count / totalCfLhs;
        const angle = fraction * 2 * Math.PI;
        const startAngle = curAngle;
        const endAngle = startAngle + angle;
        curAngle = endAngle;

        const x1 = cx + r * Math.cos(startAngle);
        const y1 = cy + r * Math.sin(startAngle);
        const x2 = cx + r * Math.cos(endAngle);
        const y2 = cy + r * Math.sin(endAngle);
        const x3 = cx + r0 * Math.cos(endAngle);
        const y3 = cy + r0 * Math.sin(endAngle);
        const x4 = cx + r0 * Math.cos(startAngle);
        const y4 = cy + r0 * Math.sin(startAngle);
        const largeArc = angle > Math.PI ? 1 : 0;

        return `
          <path d="M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${r0} ${r0} 0 ${largeArc} 0 ${x4} ${y4} Z"
                fill="${s.color}"
                stroke="#ffffff"
                stroke-width="1.5"
                style="cursor:pointer;"
                ${s.navSurvey ? `data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="${esc(s.navSurvey)}"` : ''}>
            <title>${esc(s.label)}: ${s.count} LHs (${((s.count / totalCfLhs) * 100).toFixed(1)}%)</title>
          </path>
        `;
      })
      .join('');
  }

  // Calculate Milestone bar comparisons
  const milestoneList = [
    { label: 'Survey', count: survey.count || 0, area: survey.area || 0, color: '#3b82f6', nav: 'survey-whereabouts' },
    { label: 'Reg / Dist', count: regdist.count || 0, area: regdist.area || 0, color: '#8b5cf6', nav: 'regdist-whereabouts' },
    { label: 'CF(DOC)', count: cf.count || 0, area: cf.area || 0, color: '#10b981', nav: 'cf-whereabouts' },
    { label: 'Valuation', count: mov.count || 0, area: mov.area || 0, color: '#f59e0b', nav: 'mov-whereabouts' },
    { label: 'Installation', count: installation.count || 0, area: installation.area || 0, color: '#06b6d4', nav: 'installation-whereabouts' },
    { label: 'Leasehold', count: leasehold.count || 0, area: leasehold.area || 0, color: '#ec4899', nav: 'leasehold' }
  ];
  const maxMilestoneCount = Math.max(1, ...milestoneList.map((m) => m.count));

  const milestoneCards = [
    {
      label: 'Survey',
      icon: '📐',
      count: survey.count || 0,
      area: survey.area || 0,
      color: '#2563eb',
      topBorder: '#3b82f6',
      badgeBg: '#eff6ff',
      badgeBorder: '#bfdbfe',
      nav: 'survey-whereabouts'
    },
    {
      label: 'Valuation',
      icon: '⚖️',
      count: mov.count || 0,
      area: mov.area || 0,
      color: '#d97706',
      topBorder: '#f59e0b',
      badgeBg: '#fffbeb',
      badgeBorder: '#fde68a',
      nav: 'mov-whereabouts'
    },
    {
      label: 'Reg / Dist',
      icon: '📜',
      count: regdist.count || 0,
      area: regdist.area || 0,
      color: '#7c3aed',
      topBorder: '#8b5cf6',
      badgeBg: '#f5f3ff',
      badgeBorder: '#ddd6fe',
      nav: 'regdist-whereabouts'
    },
    {
      label: 'Installation',
      icon: '🌾',
      count: installation.count || 0,
      area: installation.area || 0,
      color: '#0891b2',
      topBorder: '#06b6d4',
      badgeBg: '#ecfeff',
      badgeBorder: '#a5f3fc',
      nav: 'installation-whereabouts'
    },
    {
      label: 'Leasehold',
      icon: '📑',
      count: leasehold.count || 0,
      area: leasehold.area || 0,
      color: '#db2777',
      topBorder: '#ec4899',
      badgeBg: '#fdf2f8',
      badgeBorder: '#fbcfe8',
      nav: 'leasehold'
    }
  ];

  return `
    <section class="panel dash-prov-detail-panel" aria-label="Milestone Whereabouts and CF Survey Breakdown">
      <!-- Header -->
      <div class="dash-prov-detail-header-flex" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--border);">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="font-size:18px;">📍</span>
          <div>
            <div style="font-size:13.5px;font-weight:800;color:var(--dar-green-dark,#0a361d);">${esc(scopeBadge)} — Milestone Whereabouts &amp; CF Survey Breakdown</div>
            <div style="font-size:11px;color:var(--text-muted);">${isAll ? 'Showing active records across all Region VIII provinces' : `Active whereabouts and survey requirements for ${esc(provName)}`}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge ${statusBadgeClass}" style="font-size:10.5px;">${esc(isAll ? 'Region Wide' : `${selectedCode} Active`)}</span>
          ${!isAll ? `
            <button type="button" class="btn btn-secondary btn-xs" data-dash-reset-prov="ALL" style="font-size:10.5px;padding:3px 10px;" title="Reset filter to all Region VIII provinces">🌐 Show All Region VIII</button>
          ` : ''}
        </div>
      </div>

      <!-- Main Body: 2 Columns stretching until the end of the container, auto-adjusts to 1 col on small screens -->
      <div class="dash-prov-detail-grid">
        <!-- LEFT COLUMN: CF Breakdown & Other Milestones Cards -->
        <div style="display:flex;flex-direction:column;gap:14px;min-width:0;">
          <!-- CF(DOC) Survey Requirement Interactive Split (Needing vs Not Needing Survey) -->
          <div>
            <div style="font-size:10.5px;font-weight:800;color:var(--dar-green-dark,#0a361d);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:7px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
              <span style="display:flex;align-items:center;gap:5px;">
                <span>📋</span>
                <span>CF(DOC) Survey Requirement Breakdown <span style="font-weight:600;color:var(--text-muted);font-size:10px;">(${(cf.count || 0).toLocaleString()} Active LHs • ${fmtArea(cf.area || 0)} HAS)</span></span>
              </span>
              <button type="button" class="btn btn-secondary btn-xs" data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" style="font-size:9.5px;padding:2px 8px;font-weight:600;">View CF Whereabouts ➔</button>
            </div>
            <div class="dash-prov-detail-cf-grid">
              <!-- Needing Survey Card -->
              <div style="background:linear-gradient(135deg, #fffdfa 0%, #fffbeb 100%);border:1px solid #fde68a;border-left:4px solid #f59e0b;border-radius:8px;padding:10px 14px;cursor:pointer;transition:transform 0.15s ease, box-shadow 0.15s ease;box-shadow:0 1px 3px rgba(245,158,11,0.08);min-width:0;"
                   onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 4px 10px rgba(245,158,11,0.15)';"
                   onmouseout="this.style.transform='none';this.style.boxShadow='0 1px 3px rgba(245,158,11,0.08)';"
                   data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Needing Survey"
                   title="Click to open CF Whereabouts filtered to Needing Survey for ${esc(provName)}">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;flex-wrap:wrap;gap:4px;">
                  <span style="font-size:10.5px;font-weight:800;color:#92400e;text-transform:uppercase;letter-spacing:0.04em;display:flex;align-items:center;gap:4px;">
                    <span>🔍</span> <span>LHs Needing Survey</span>
                  </span>
                  <span class="badge badge-amber" style="font-size:9.5px;padding:2px 7px;">Click to Filter</span>
                </div>
                <div style="display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:5px 0 3px 0;">
                  <div style="font-size:20px;font-weight:800;color:#78350f;line-height:1.1;">
                    ${(cf.needingCount || 0).toLocaleString()} <span style="font-size:11px;font-weight:600;color:#92400e;">LHs</span>
                  </div>
                  <div style="font-size:12px;font-weight:700;color:#92400e;background:#fef3c7;border:1px solid #fde68a;padding:2px 7px;border-radius:4px;">
                    ${fmtArea(cf.needingArea || 0)} HAS
                  </div>
                </div>
                <div style="font-size:9.5px;color:#b45309;font-weight:500;margin-top:2px;">Requires field survey / cadastral inspection</div>
              </div>

              <!-- Not Needing Survey Card -->
              <div style="background:linear-gradient(135deg, #fbfdfc 0%, #f0fdf4 100%);border:1px solid #bbf7d0;border-left:4px solid #10b981;border-radius:8px;padding:10px 14px;cursor:pointer;transition:transform 0.15s ease, box-shadow 0.15s ease;box-shadow:0 1px 3px rgba(16,185,129,0.08);min-width:0;"
                   onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 4px 10px rgba(16,185,129,0.15)';"
                   onmouseout="this.style.transform='none';this.style.boxShadow='0 1px 3px rgba(16,185,129,0.08)';"
                   data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Not Needing Survey"
                   title="Click to open CF Whereabouts filtered to Not Needing Survey for ${esc(provName)}">
                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;flex-wrap:wrap;gap:4px;">
                  <span style="font-size:10.5px;font-weight:800;color:#166534;text-transform:uppercase;letter-spacing:0.04em;display:flex;align-items:center;gap:4px;">
                    <span>📋</span> <span>LHs Not Needing Survey</span>
                  </span>
                  <span class="badge badge-green" style="font-size:9.5px;padding:2px 7px;">Click to Filter</span>
                </div>
                <div style="display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px;margin:5px 0 3px 0;">
                  <div style="font-size:20px;font-weight:800;color:#14532d;line-height:1.1;">
                    ${(cf.notNeedingCount || 0).toLocaleString()} <span style="font-size:11px;font-weight:600;color:#166534;">LHs</span>
                  </div>
                  <div style="font-size:12px;font-weight:700;color:#15803d;background:#dcfce7;border:1px solid #bbf7d0;padding:2px 7px;border-radius:4px;">
                    ${fmtArea(cf.notNeedingArea || 0)} HAS
                  </div>
                </div>
                <div style="font-size:9.5px;color:#15803d;font-weight:500;margin-top:2px;">Ready for direct documentation &amp; valuation</div>
              </div>
            </div>
            ${(cf.unspecifiedCount || 0) > 0 ? `
              <div style="font-size:10px;color:var(--text-muted);margin-top:6px;display:flex;justify-content:flex-end;align-items:center;gap:4px;flex-wrap:wrap;">
                <span>⏳ Pending Survey Classification:</span>
                <strong>${(cf.unspecifiedCount || 0).toLocaleString()} LHs</strong>
                <span>(${fmtArea(cf.unspecifiedArea || 0)} HAS)</span>
              </div>
            ` : ''}
          </div>

          <!-- Other Operational Milestones Summary Grid -->
          <div>
            <div style="font-size:10.5px;font-weight:800;color:var(--dar-green-dark,#0a361d);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:7px;display:flex;align-items:center;gap:5px;">
              <span>⚡</span>
              <span>Other Operational Milestones Active Whereabouts</span>
            </div>
            <div class="dash-prov-detail-milestones-grid">
              ${milestoneCards.map((m) => `
                <div class="dash-milestone-card" style="background:#ffffff;border:1px solid #e2e8f0;border-top:3.5px solid ${m.topBorder};border-radius:8px;padding:9px 10px;cursor:pointer;transition:transform 0.15s ease, box-shadow 0.15s ease;box-shadow:0 1px 3px rgba(0,0,0,0.04);display:flex;flex-direction:column;justify-content:space-between;"
                     onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 4px 10px rgba(0,0,0,0.08)';"
                     onmouseout="this.style.transform='none';this.style.boxShadow='0 1px 3px rgba(0,0,0,0.04)';"
                     data-nav="${esc(m.nav)}" data-nav-province="${esc(selectedCode)}"
                     title="Open ${esc(m.label)} Whereabouts for ${esc(provName)}">
                  <div>
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px;">
                      <span style="font-size:10px;font-weight:800;color:#475569;text-transform:uppercase;letter-spacing:0.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${m.icon} ${esc(m.label)}</span>
                    </div>
                    <div style="font-size:17px;font-weight:800;color:#0f172a;line-height:1.15;margin-top:2px;">
                      ${(m.count || 0).toLocaleString()} <span style="font-size:10px;font-weight:600;color:#64748b;">LHs</span>
                    </div>
                  </div>
                  <div style="margin-top:6px;">
                    <div style="font-size:10px;font-weight:700;color:${m.color};background:${m.badgeBg};border:1px solid ${m.badgeBorder};border-radius:4px;padding:2px 5px;display:inline-block;white-space:nowrap;line-height:1.2;max-width:100%;overflow:hidden;text-overflow:ellipsis;">
                      ${fmtArea(m.area || 0)} HAS
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: Interactive Visual Graph Beside -->
        <div class="dash-prov-detail-graph-card" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:11px 13px;display:flex;flex-direction:column;justify-content:space-between;box-shadow:0 1px 3px rgba(0,0,0,0.03);min-width:0;">
          <!-- Graph Header -->
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--border);">
            <div style="font-size:10.5px;font-weight:800;color:var(--dar-green-dark,#0a361d);text-transform:uppercase;letter-spacing:0.04em;display:flex;align-items:center;gap:4px;">
              <span>📈</span> <span>Survey &amp; Milestone Graph</span>
            </div>
            <span class="badge badge-green" style="font-size:9.5px;">Live Ratios</span>
          </div>

          <!-- Donut Chart & Legend for CF Survey Requirement -->
          <div class="dash-prov-detail-donut-row">
            <div class="dash-prov-detail-donut-chart">
              <svg viewBox="0 0 130 130" width="130" height="130" style="display:block;">
                ${donutPaths}
                <text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="14" font-weight="800" fill="#0f172a">${totalCfLhs.toLocaleString()}</text>
                <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#64748b" text-transform="uppercase">CF LHs</text>
              </svg>
            </div>

            <!-- Legend with percentages & deep links -->
            <div class="dash-prov-detail-legend">
              <div style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:3px 6px;border-radius:4px;background:#fffbeb;border:1px solid #fde68a;"
                   data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Needing Survey"
                   title="Click to filter CF Whereabouts to Needing Survey">
                <div style="display:flex;align-items:center;gap:4px;">
                  <span style="width:8px;height:8px;border-radius:50%;background:#f59e0b;display:inline-block;"></span>
                  <span style="font-weight:700;color:#92400e;">Needing:</span>
                </div>
                <div style="text-align:right;">
                  <strong style="color:#78350f;">${(cf.needingCount || 0).toLocaleString()}</strong>
                  <span style="font-size:9px;color:#92400e;margin-left:2px;">(${needingPct}%)</span>
                </div>
              </div>

              <div style="display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:3px 6px;border-radius:4px;background:#f0fdf4;border:1px solid #bbf7d0;"
                   data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Not Needing Survey"
                   title="Click to filter CF Whereabouts to Not Needing Survey">
                <div style="display:flex;align-items:center;gap:4px;">
                  <span style="width:8px;height:8px;border-radius:50%;background:#10b981;display:inline-block;"></span>
                  <span style="font-weight:700;color:#166534;">Not Needing:</span>
                </div>
                <div style="text-align:right;">
                  <strong style="color:#14532d;">${(cf.notNeedingCount || 0).toLocaleString()}</strong>
                  <span style="font-size:9px;color:#16a34a;margin-left:2px;">(${notNeedingPct}%)</span>
                </div>
              </div>

              ${(cf.unspecifiedCount || 0) > 0 ? `
                <div style="display:flex;align-items:center;justify-content:space-between;padding:3px 6px;border-radius:4px;background:#f8fafc;border:1px solid #e2e8f0;">
                  <div style="display:flex;align-items:center;gap:4px;">
                    <span style="width:8px;height:8px;border-radius:50%;background:#94a3b8;display:inline-block;"></span>
                    <span style="font-weight:600;color:#64748b;">Pending:</span>
                  </div>
                  <div style="text-align:right;">
                    <strong style="color:#475569;">${(cf.unspecifiedCount || 0).toLocaleString()}</strong>
                    <span style="font-size:9px;color:#64748b;margin-left:2px;">(${unspecifiedPct}%)</span>
                  </div>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- Milestone Comparative Bars (Active Volume) -->
          <div style="border-top:1px dashed var(--border);padding-top:6px;">
            <div style="display:flex;justify-content:space-between;font-size:9px;font-weight:800;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:4px;">
              <span>Milestone Comparison</span>
              <span>Active LHs</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:3px;">
              ${milestoneList.map((m) => {
    const barPct = maxMilestoneCount > 0 ? Math.max(3, Math.round((m.count / maxMilestoneCount) * 100)) : 0;
    return `
                  <div style="display:flex;align-items:center;gap:6px;font-size:9.5px;cursor:pointer;"
                       data-nav="${esc(m.nav)}" data-nav-province="${esc(selectedCode)}"
                       title="Open ${esc(m.label)} Whereabouts for ${esc(provName)}">
                    <span style="width:58px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:#334155;">${esc(m.label)}</span>
                    <div style="flex:1;background:#f1f5f9;height:6px;border-radius:3px;overflow:hidden;">
                      <div style="width:${barPct}%;height:100%;background:${m.color};border-radius:3px;"></div>
                    </div>
                    <span style="width:36px;text-align:right;font-weight:700;color:#0f172a;">${m.count.toLocaleString()}</span>
                  </div>
                `;
  }).join('')}
            </div>
          </div>
        </div>
      </div>
    </section>
  `;
}

export function renderEasternVisayasMapPanelHtml({ provRows = [], provTotals = {}, selectedCode = 'ALL' } = {}) {
  const isAll = !selectedCode || selectedCode === 'ALL';

  const pillButtons = [
    { code: 'ALL', label: '🌐 All Region VIII' },
    ...DEFAULT_CF_PROVINCES.map((p) => ({ code: p.code, label: p.name }))
  ].map((pill) => {
    const activeClass = (selectedCode === pill.code || (isAll && pill.code === 'ALL')) ? 'active' : '';
    return `<button type="button" class="ev-map-pill ${activeClass}" data-map-province-pill="${pill.code}">${esc(pill.label)}</button>`;
  }).join('');

  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      <!-- Quick Filter Pills & 3D HD Badge -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
        <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
          ${pillButtons}
        </div>
        <span style="font-size:10.5px;font-weight:700;color:#0369a1;background:#e0f2fe;padding:2px 8px;border-radius:999px;border:1px solid #bae6fd;display:inline-flex;align-items:center;gap:4px;letter-spacing:0.02em;">
          ✨ 3D Relief • Ultra HD
        </span>
      </div>

      <!-- Map + Detail Card Body -->
      <div class="dash-ev-map-body" style="align-items:center;min-height:260px;">
        <!-- Left: 3D HD SVG Map -->
        <div style="display:flex;justify-content:center;align-items:center;">
          ${renderEasternVisayasMapSvg({ provRows, selectedCode })}
        </div>

        <!-- Right: Target Detail Card -->
        <div id="dash-map-detail-card" style="display:flex;flex-direction:column;justify-content:center;">
          ${renderMapDetailCardInner(selectedCode, provRows, provTotals)}
        </div>
      </div>
    </div>
  `;
}

export function getOrderedOptoolModalCols(tabName, schemaCols = []) {
  if (!Array.isArray(schemaCols)) return [];
  const marpoCol = schemaCols.find((c) => c && c.key === 'marpoConcerned');
  if (!marpoCol || tabName === 'Database') return schemaCols;
  const without = schemaCols.filter((c) => c && c.key !== 'marpoConcerned');
  let insertBeforeKey = null;
  if (tabName === 'CF(DOC)') insertBeforeKey = 'dateFiConducted';
  else if (tabName === 'Survey') insertBeforeKey = 'kindOfSurvey';
  else if (tabName === 'MOV') insertBeforeKey = 'ppuDate';
  else if (tabName === 'RegistrationDistribution') insertBeforeKey = 'arbName';
  else if (tabName === 'Installation') insertBeforeKey = 'lhid';
  const targetIdx = insertBeforeKey ? without.findIndex((c) => c.key === insertBeforeKey) : -1;
  if (targetIdx < 0) return [marpoCol, ...without];
  const positionedMarpo = { ...marpoCol, group: without[targetIdx].group || marpoCol.group };
  return [...without.slice(0, targetIdx), positionedMarpo, ...without.slice(targetIdx)];
}

export function getEncodedMarpoNames(state) {
  const optool = state?.optool || {};
  const allRows = [
    ...(optool.Database || []),
    ...(state?.allDatabase || []),
    ...(optool['CF(DOC)'] || []),
    ...(optool.Survey || []),
    ...(optool.MOV || []),
    ...(optool.RegistrationDistribution || []),
    ...(optool.Installation || []),
    ...(optool.Leasehold || [])
  ];
  const seen = new Map();
  for (const r of allRows) {
    const raw = String(r?.marpoConcerned || '').trim().replace(/\s+/g, ' ');
    if (!raw || raw === '—' || raw === '-') continue;
    const norm = raw.toLowerCase();
    if (!seen.has(norm)) seen.set(norm, raw);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

export function renderMarpoMilestoneRankingSectionHtml({
  state,
  schemas,
  selectedCode = 'ALL',
  selectedMilestone = 'ALL',
  selectedYear = 'ALL',
  sortBy = 'area'
} = {}) {
  const isAllProv = !selectedCode || selectedCode === 'ALL';
  const isAllYear = !selectedYear || selectedYear === 'ALL';
  const optoolObj = state?.allOptool || state?.optool || {};
  const allDbRows = (state?.allDatabase && state.allDatabase.length > 0)
    ? state.allDatabase
    : (optoolObj.Database || []);
  const dbMap = new Map();
  for (const db of allDbRows) {
    const rawKey = String(db.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(db.lhid).toLowerCase();
    if (cleanKey && !dbMap.has(cleanKey)) dbMap.set(cleanKey, db);
    if (rawKey && !dbMap.has(rawKey)) dbMap.set(rawKey, db);
  }

  const milestones = [
    { key: 'ALL', label: 'All Milestones', short: 'All' },
    { key: 'CF(DOC)', label: 'CF Documentation', short: 'CF' },
    { key: 'Survey', label: 'Land Survey', short: 'Survey' },
    { key: 'MOV', label: 'Land Valuation (MOV)', short: 'MOV' },
    { key: 'RegistrationDistribution', label: 'Reg. & Distribution', short: 'Reg/Dist' },
    { key: 'Installation', label: 'Installation', short: 'Inst' },
    { key: 'Leasehold', label: 'Leasehold', short: 'LH' }
  ];

  const activeMilestone = milestones.some((m) => m.key === selectedMilestone) ? selectedMilestone : 'ALL';
  const tabsToScan = activeMilestone === 'ALL'
    ? ['CF(DOC)', 'Survey', 'MOV', 'RegistrationDistribution', 'Installation']
    : [activeMilestone];

  const getLinkedDb = (r) => {
    const cleanKey = formatLhidDisplay(r?.lhid || '').toLowerCase();
    const rawKey = String(r?.lhid || '').trim().toLowerCase();
    return (cleanKey ? dbMap.get(cleanKey) : null) || (rawKey ? dbMap.get(rawKey) : null) || {};
  };

  const getProvName = (r, db) => (
    r.provs || r.Provs || r.PROVS || r.province || r.provincename || r.prov ||
    r.PROVINCE || r.Province || r.ProvinceName ||
    db.province || db.provincename || db.Province || db.ProvinceName || ''
  );

  const matchesProv = (prov) => {
    if (isAllProv) return true;
    if (!prov) return false;
    const code = resolveProvinceCode(prov, schemas);
    return code ? code === selectedCode : matchProvinceName(prov, selectedCode);
  };

  const matchesYear = (r, db) => {
    if (isAllYear) return true;
    const rawYr = String(r?.targetYear || r?.['Target Year'] || r?.['Year Target'] || r?.year || db?.targetYear || db?.year || '').trim();
    const ym = rawYr.replace(/\.0+$/, '').match(/\b(20\d{2})\b/);
    return ym ? ym[1] === String(selectedYear).trim() : rawYr === String(selectedYear).trim();
  };

  const getArea = (r, db) => parseNumericValue(
    r.areaTenanted || r['AREA TENANTED (Has)'] || r['Area Tenanted (Has)'] ||
    r.areaPerTitle || r['AREA PER TITLE (Has)'] || r.totalArea || r.carpable ||
    r.areaHas || r.areaHas1 || r.areaHas2 || r.computedArea ||
    db.totalArea || db.carpable || 0
  );

  const normalizeMilestoneKey = (rawVal) => {
    const s = String(rawVal || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!s) return '';
    if (s === 'cf' || s === 'cfdoc' || s.includes('claimfolder')) return 'CF(DOC)';
    if (s === 'survey' || s.includes('landsurvey')) return 'Survey';
    if (s === 'mov' || s.includes('landvaluation')) return 'MOV';
    if (s.includes('registration') || s.includes('regdist') || s === 'epcloa') return 'RegistrationDistribution';
    if (s.includes('install')) return 'Installation';
    if (s.includes('leasehold')) return 'Leasehold';
    return '';
  };

  const isRowAccomplishedForMarpo = (tab, r) => {
    if (!r || typeof r !== 'object') return false;
    const hasVal = (v) => {
      const s = String(v ?? '').trim();
      return s !== '' && s !== '-' && s !== '—' && s.toLowerCase() !== 'null';
    };
    if (tab === 'CF(DOC)') {
      return hasVal(r.reportedMonth || r['Reported Month']) || (hasVal(r.dateFiConducted) && hasVal(r.datePreparedSigned));
    }
    if (tab === 'Survey') {
      return hasVal(r.reportedMonth || r['Reported Month']) || hasVal(r.aspDate);
    }
    if (tab === 'MOV') {
      return hasVal(r.reportedMonth || r['Reported Month']) || hasVal(r.dateTransLbpAoc);
    }
    if (tab === 'RegistrationDistribution') {
      return hasVal(r.monthReported || r['MONTH REPORTED']) || hasVal(r.dateOfDistribution) || hasVal(r.dateRegistered);
    }
    if (tab === 'Installation') {
      return hasVal(r.monthReported || r['MONTH REPORTED']) || hasVal(r.dateOfInstallation) || String(r.installedStatus || '').trim().toLowerCase() === 'yes';
    }
    if (tab === 'Leasehold') {
      return hasVal(r.reportMonth || r['Report Month (Words)']) || hasVal(r.datePlrRegistered) || hasVal(r.dateContractRegistered);
    }
    return false;
  };

  const marpoMap = new Map();
  let unassignedLhs = 0;
  let unassignedArea = 0;

  const ensureMarpoEntry = (rawMarpo, prov) => {
    const normKey = rawMarpo.toLowerCase().replace(/\s+/g, ' ');
    let entry = marpoMap.get(normKey);
    if (!entry) {
      entry = {
        name: rawMarpo,
        province: prov || '—',
        targetLhs: 0,
        targetArea: 0,
        accompLhs: 0,
        accompArea: 0,
        byMilestone: {
          'CF(DOC)': { targetLhs: 0, accompLhs: 0 },
          Survey: { targetLhs: 0, accompLhs: 0 },
          MOV: { targetLhs: 0, accompLhs: 0 },
          RegistrationDistribution: { targetLhs: 0, accompLhs: 0 },
          Installation: { targetLhs: 0, accompLhs: 0 },
          Leasehold: { targetLhs: 0, accompLhs: 0 }
        }
      };
      marpoMap.set(normKey, entry);
    }
    return entry;
  };

  for (const tab of tabsToScan) {
    const tabRows = tab === 'RegistrationDistribution'
      ? (optoolObj.RegistrationDistribution || optoolObj['Registration/Distribution'] || [])
      : tab === 'Leasehold'
        ? (state?.leasehold || optoolObj.Leasehold || [])
        : (optoolObj[tab] || []);
    const seenTargetLhids = new Set();

    // 1. Scan Milestone tab rows (counts both Target and Accomplishment)
    for (const r of tabRows) {
      if (!r || typeof r !== 'object') continue;
      const db = getLinkedDb(r);
      const prov = getProvName(r, db);
      if (!matchesProv(prov) || !matchesYear(r, db)) continue;
      const area = getArea(r, db);
      const cleanLhid = formatLhidDisplay(r.lhid || '').toLowerCase();
      if (cleanLhid) seenTargetLhids.add(cleanLhid);

      const rawMarpo = String(r.marpoConcerned || db.marpoConcerned || '').trim();
      if (!rawMarpo || rawMarpo === '—' || rawMarpo === '-') {
        unassignedLhs += 1;
        unassignedArea += area;
        continue;
      }
      const entry = ensureMarpoEntry(rawMarpo, prov);
      entry.targetLhs += 1;
      entry.targetArea += area;
      entry.byMilestone[tab].targetLhs += 1;
      if (isRowAccomplishedForMarpo(tab, r)) {
        entry.accompLhs += 1;
        entry.accompArea += area;
        entry.byMilestone[tab].accompLhs += 1;
      }
    }

    // 2. Scan Database rows tagged to this milestoneTarget that aren't already in tabRows (adds to Target)
    for (const db of allDbRows) {
      if (!db || typeof db !== 'object') continue;
      if (normalizeMilestoneKey(db.milestoneTarget) !== tab) continue;
      const cleanLhid = formatLhidDisplay(db.lhid || '').toLowerCase();
      if (cleanLhid && seenTargetLhids.has(cleanLhid)) continue;
      const prov = getProvName(db, db);
      if (!matchesProv(prov) || !matchesYear(db, db)) continue;
      const area = getArea(db, db);
      const rawMarpo = String(db.marpoConcerned || '').trim();
      if (!rawMarpo || rawMarpo === '—' || rawMarpo === '-') {
        unassignedLhs += 1;
        unassignedArea += area;
        continue;
      }
      if (cleanLhid) seenTargetLhids.add(cleanLhid);
      const entry = ensureMarpoEntry(rawMarpo, prov);
      entry.targetLhs += 1;
      entry.targetArea += area;
      entry.byMilestone[tab].targetLhs += 1;
    }
  }

  const ranked = Array.from(marpoMap.values()).sort((a, b) => {
    if (sortBy === 'lhs') {
      return (b.accompLhs - a.accompLhs) || (b.targetLhs - a.targetLhs) || (b.accompArea - a.accompArea) || a.name.localeCompare(b.name);
    }
    return (b.accompArea - a.accompArea) || (b.targetArea - a.targetArea) || (b.accompLhs - a.accompLhs) || a.name.localeCompare(b.name);
  });

  const totalTargetLhs = ranked.reduce((s, m) => s + m.targetLhs, 0);
  const totalTargetArea = ranked.reduce((s, m) => s + m.targetArea, 0);
  const totalAccompLhs = ranked.reduce((s, m) => s + m.accompLhs, 0);
  const totalAccompArea = ranked.reduce((s, m) => s + m.accompArea, 0);
  const provBadge = isAllProv ? 'Region VIII' : selectedCode;
  const yearBadge = isAllYear ? '' : ` • ${selectedYear}`;
  const activeLabel = milestones.find((m) => m.key === activeMilestone)?.label || 'All Milestones';

  return `
    <div class="panel" id="dash-marpo-ranking-panel" style="margin-top: 16px;">
      <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div>
          <h3 class="panel-title">🏆 MARPO Concerned Ranking per Milestone</h3>
          <p class="panel-subtitle">
            ${esc(activeLabel)} • ${esc(provBadge)}${esc(yearBadge)} • <strong>${ranked.length}</strong> ranked MARPO(s) • Target: <strong>${totalTargetLhs.toLocaleString()}</strong> LHs (${fmtArea(totalTargetArea)} HAS) • Accomp.: <strong>${totalAccompLhs.toLocaleString()}</strong> LHs (${fmtArea(totalAccompArea)} HAS)${unassignedLhs > 0 ? ` • ${unassignedLhs.toLocaleString()} unassigned` : ''}
          </p>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            ${milestones.map((m) => `
              <button
                type="button"
                class="btn btn-xs ${activeMilestone === m.key ? 'btn-primary' : 'btn-secondary'}"
                data-marpo-rank-milestone="${esc(m.key)}"
              >${esc(m.label)}</button>
            `).join('')}
          </div>
          <button
            type="button"
            class="btn btn-xs btn-secondary"
            data-marpo-rank-sort="${sortBy === 'area' ? 'lhs' : 'area'}"
            title="Toggle ranking metric between Area (HAS) and Landholdings (LHs)"
          >Sort: ${sortBy === 'area' ? 'Area (HAS)' : 'LHs Count'}</button>
        </div>
      </div>
      ${ranked.length > 0
      ? `<div id="marpo-top5-ribbon" style="padding:12px 16px;background:linear-gradient(90deg, #0a361d 0%, #14532d 55%, #0f4d2a 100%);border-bottom:2px solid #f59e0b;color:#ffffff;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <span style="display:inline-flex;align-items:center;gap:6px;background:linear-gradient(90deg,#f59e0b,#fbbf24);color:#111827;font-size:11.5px;font-weight:800;padding:3px 12px;border-radius:999px;letter-spacing:0.4px;text-transform:uppercase;box-shadow:0 2px 6px rgba(0,0,0,0.2);">
              🎀 Top 5 MARPOs — ${esc(activeLabel)}
            </span>
            <span style="font-size:11.5px;color:#d1fae5;">Ranked by Accomplishment (${sortBy === 'area' ? 'Area HAS' : 'LHs Count'})</span>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(185px, 1fr));gap:10px;">
            ${ranked.slice(0, 5).map((m, idx) => {
              const rank = idx + 1;
              const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : '⭐';
              const accent = rank === 1 ? '#fbbf24' : rank === 2 ? '#e5e7eb' : rank === 3 ? '#fdba74' : '#86efac';
              const ratePct = sortBy === 'lhs'
                ? (m.targetLhs > 0 ? ((m.accompLhs / m.targetLhs) * 100).toFixed(1) : '0.0')
                : (m.targetArea > 0 ? ((m.accompArea / m.targetArea) * 100).toFixed(1) : '0.0');
              return `
                <div style="background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.22);border-top:3px solid ${accent};border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <span style="font-size:12px;font-weight:800;color:${accent};">${medal} TOP #${rank}</span>
                    <span style="font-size:10.5px;background:rgba(255,255,255,0.15);padding:1px 6px;border-radius:4px;color:#ecfdf5;">${esc(m.province)}</span>
                  </div>
                  <div style="font-size:12.5px;font-weight:700;color:#ffffff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${esc(m.name)}">${esc(m.name)}</div>
                  <div style="font-size:10.5px;color:#d1fae5;display:flex;justify-content:space-between;">
                    <span>Target: <strong>${m.targetLhs}</strong> LHs</span>
                    <span class="mono">${fmtArea(m.targetArea)} HAS</span>
                  </div>
                  <div style="font-size:10.5px;color:#86efac;display:flex;justify-content:space-between;">
                    <span>Accomp: <strong>${m.accompLhs}</strong> LHs (${ratePct}%)</span>
                    <span class="mono"><strong>${fmtArea(m.accompArea)}</strong> HAS</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>`
      : ''}
      <div class="table-wrap">
        <table class="prov-breakdown-table" id="marpo-ranking-table">
          <thead>
            <tr style="background:var(--dar-green-dark, #0a361d);">
              <th style="width:72px;color:#ffffff;" class="center">Rank</th>
              <th style="color:#ffffff;">MARPO Concerned (First Name, Middle Name, Last Name)</th>
              <th style="color:#ffffff;">Province</th>
              <th class="right" style="color:#ffffff;">Target (LHs / HAS)</th>
              <th class="right" style="color:#ffffff;">Accomplishment (LHs / HAS)</th>
              ${activeMilestone === 'ALL' ? '<th style="color:#ffffff;">Milestone (Accomp / Target)</th>' : ''}
              <th class="right" style="width:140px;color:#ffffff;">% Accomp.</th>
            </tr>
          </thead>
          <tbody>
            ${ranked.length === 0
      ? `
              <tr>
                <td colspan="${activeMilestone === 'ALL' ? 7 : 6}" class="text-center" style="padding:24px;color:var(--text-muted);">
                  No MARPO Concerned records found for <strong>${esc(activeLabel)}</strong>${isAllProv ? '' : ` in <strong>${esc(selectedCode)}</strong>`}. Encode <strong>MARPO Concerned</strong> in <em>Optool Support List(tagging of Target)</em> to populate rankings.
                </td>
              </tr>
            `
      : ranked.map((m, idx) => {
        const rank = idx + 1;
        const medal = rank === 1 ? '🥇 ' : rank === 2 ? '🥈 ' : rank === 3 ? '🥉 ' : '';
        const rateBase = sortBy === 'lhs' ? m.targetLhs : m.targetArea;
        const rateVal = sortBy === 'lhs' ? m.accompLhs : m.accompArea;
        const ratePct = rateBase > 0 ? ((rateVal / rateBase) * 100).toFixed(1) : (rateVal > 0 ? '100.0' : '0.0');
        return `
                  <tr>
                    <td class="center" style="font-weight:800;">
                      <span class="badge ${rank <= 3 ? 'badge-green' : 'badge-gray'}">${medal}#${rank}</span>
                    </td>
                    <td style="font-weight:700;">${esc(m.name)}</td>
                    <td><span class="badge badge-gray">${esc(m.province)}</span></td>
                    <td class="right">
                      <div class="num" style="font-weight:700;">${m.targetLhs.toLocaleString()} LHs</div>
                      <div class="mono" style="font-size:11px;color:var(--text-muted);">${fmtArea(m.targetArea)} HAS</div>
                    </td>
                    <td class="right">
                      <div class="num" style="font-weight:700;color:var(--dar-green, #0f4d2a);">${m.accompLhs.toLocaleString()} LHs</div>
                      <div class="mono" style="font-size:11px;font-weight:700;color:var(--dar-green, #0f4d2a);">${fmtArea(m.accompArea)} HAS</div>
                    </td>
                    ${activeMilestone === 'ALL'
            ? `<td style="font-size:11px;white-space:nowrap;">
                        <span class="badge badge-gray" title="CF Documentation">CF: ${m.byMilestone['CF(DOC)'].accompLhs}/${m.byMilestone['CF(DOC)'].targetLhs}</span>
                        <span class="badge badge-gray" title="Land Survey">Srv: ${m.byMilestone.Survey.accompLhs}/${m.byMilestone.Survey.targetLhs}</span>
                        <span class="badge badge-gray" title="Land Valuation">MOV: ${m.byMilestone.MOV.accompLhs}/${m.byMilestone.MOV.targetLhs}</span>
                        <span class="badge badge-gray" title="Reg. & Distribution">Reg: ${m.byMilestone.RegistrationDistribution.accompLhs}/${m.byMilestone.RegistrationDistribution.targetLhs}</span>
                        <span class="badge badge-gray" title="Installation">Inst: ${m.byMilestone.Installation.accompLhs}/${m.byMilestone.Installation.targetLhs}</span>
                      </td>`
            : ''}
                    <td class="right">
                      <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px;">
                        <div style="width:64px;height:6px;background:#e5e7eb;border-radius:999px;overflow:hidden;">
                          <div style="width:${Math.min(100, Number(ratePct))}%;height:100%;background:var(--dar-green, #0f4d2a);"></div>
                        </div>
                        <span class="mono" style="font-size:11px;font-weight:700;">${ratePct}%</span>
                      </div>
                    </td>
                  </tr>
                `;
      }).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderMilestoneWhereaboutsSectionHtml({ breakdown, selectedCode, provRows = [] } = {}) {
  const isAll = !selectedCode || selectedCode === 'ALL';
  const node = DEFAULT_CF_PROVINCES.find((p) => p.code === selectedCode);
  const provName = node ? node.name : (selectedCode || 'Region VIII');
  const scopeBadge = isAll ? 'Region VIII' : `${node ? node.name : selectedCode} (${selectedCode})`;
  const statusBadgeClass = isAll ? 'badge-blue' : 'badge-green';

  const {
    targetLhs = 0,
    targetArea = 0,
    cf = { count: 0, area: 0, needingCount: 0, needingArea: 0, notNeedingCount: 0, notNeedingArea: 0, unspecifiedCount: 0 },
    survey = { count: 0, area: 0 },
    mov = { count: 0, area: 0 },
    regdist = { count: 0, area: 0 },
    installation = { count: 0, area: 0 },
    leasehold = { count: 0, area: 0 }
  } = breakdown || {};

  const milestoneCards = [
    {
      key: 'cf-whereabouts',
      tabName: 'CF(DOC)',
      label: 'CF(DOC)',
      navKey: 'cf-whereabouts',
      count: cf.count,
      area: cf.area,
      stageLabel: 'FI Conducted & Prepared',
      subtext: 'Field Investigation & Documentation',
      isCf: true
    },
    {
      key: 'survey-whereabouts',
      tabName: 'Survey',
      label: 'Survey',
      navKey: 'survey-whereabouts',
      count: survey.count,
      area: survey.area,
      stageLabel: 'RSS & Field Survey Return',
      subtext: 'Survey Verification & DARRO/DENR'
    },
    {
      key: 'mov-whereabouts',
      tabName: 'MOV',
      label: 'Land Valuation',
      navKey: 'mov-whereabouts',
      count: mov.count,
      area: mov.area,
      stageLabel: 'Land Valuation & LBP/AOC',
      subtext: 'Memorandum of Valuation'
    },
    {
      key: 'regdist-whereabouts',
      tabName: 'RegistrationDistribution',
      label: 'Registration / Distribution',
      navKey: 'regdist-whereabouts',
      count: regdist.count,
      area: regdist.area,
      stageLabel: 'ROD Registration & ARB Distribution',
      subtext: 'eTitles & ARB Distribution'
    },
    {
      key: 'installation-whereabouts',
      tabName: 'Installation',
      label: 'Installation',
      navKey: 'installation-whereabouts',
      count: installation.count,
      area: installation.area,
      stageLabel: 'On-Ground Physical Installation',
      subtext: 'Agrarian Reform Beneficiaries Installed'
    },
    {
      key: 'leasehold',
      tabName: 'Leasehold',
      label: 'Leasehold',
      navKey: 'leasehold',
      count: leasehold.count,
      area: leasehold.area,
      stageLabel: 'Agricultural Leasehold Contracts',
      subtext: 'Registered Leasehold Contracts & Profiles'
    }
  ];

  return `
    <section class="panel" style="margin-bottom: 16px;" aria-label="Whereabouts per Milestone">
      <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div>
          <h3 class="panel-title">Whereabouts per Milestone</h3>
          <p class="panel-subtitle">Tracking documentation, surveys, valuations, and registration for <strong>${esc(isAll ? 'All Region VIII Provinces' : provName + ' (' + selectedCode + ')')}</strong></p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge ${statusBadgeClass}">📍 ${esc(isAll ? 'Region VIII Consolidated' : `${scopeBadge} Active`)}</span>
          ${!isAll ? `
            <button type="button" class="btn btn-secondary btn-xs" data-dash-reset-prov="ALL" title="Reset filter to all Region VIII provinces">🌐 Show All Region VIII</button>
          ` : ''}
          <span class="badge badge-green">6 Operational Milestones</span>
        </div>
      </div>
      <div class="panel-body" style="padding: 16px;">
        <!-- 6 Milestone Cards across the grid -->
        <div class="kpi-grid kpi-grid-targets" style="margin-bottom: 16px;" aria-label="Milestone Whereabouts Summary Cards">
          ${milestoneCards.map((m) => `
            <div class="cf-kpi-card cf-kpi-card-sm kpi-card" style="cursor:pointer;" data-nav="${esc(m.navKey)}" data-nav-province="${esc(selectedCode)}" title="Click to view full ${esc(m.label)} Whereabouts ledger for ${esc(scopeBadge)}">
              <div class="cf-kpi-header">
                <span class="cf-kpi-title">${esc(m.label)}</span>
                <span class="cf-kpi-badge">${esc(scopeBadge)}</span>
              </div>
              <div class="cf-kpi-body">
                <div class="cf-kpi-stat">
                  <span class="cf-kpi-label">LHs</span>
                  <span class="cf-kpi-val">${m.count.toLocaleString()}</span>
                </div>
                <div class="cf-kpi-stat">
                  <span class="cf-kpi-label">Area</span>
                  <span class="cf-kpi-val area">${fmtArea(m.area)}<span class="cf-kpi-unit">HAS</span></span>
                </div>
              </div>
              ${m.isCf ? `
                <div style="display:flex;gap:4px;margin-top:8px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.2);flex-wrap:wrap;">
                  <span class="badge badge-amber" data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Needing Survey" style="font-size:9.5px;cursor:pointer;" title="Click to open CF Whereabouts filtered to Needing Survey">
                    🔍 Needing: <strong>${cf.needingCount}</strong> (${fmtArea(cf.needingArea)})
                  </span>
                  <span class="badge badge-green" data-nav="cf-whereabouts" data-nav-province="${esc(selectedCode)}" data-nav-survey="Not Needing Survey" style="font-size:9.5px;cursor:pointer;" title="Click to open CF Whereabouts filtered to Not Needing Survey">
                    📋 Not Needing: <strong>${cf.notNeedingCount}</strong> (${fmtArea(cf.notNeedingArea)})
                  </span>
                </div>
              ` : `
                <div class="cf-kpi-meta-sub">${esc(m.stageLabel)}</div>
              `}
            </div>
          `).join('')}
        </div>

        <!-- Consolidated Milestone Performance Table -->
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Operational Milestone</th>
                <th class="right">Database Target (LHs)</th>
                <th class="right">Target Area (HAS)</th>
                <th class="right">Active in Milestone</th>
                <th class="right">Milestone Area (HAS)</th>
                <th>Workflow Focus</th>
                <th class="center">Action</th>
              </tr>
            </thead>
            <tbody>
              ${milestoneCards.map((m) => `
                <tr>
                  <td><strong>${esc(m.label)}</strong></td>
                  <td class="right num">${targetLhs.toLocaleString()}</td>
                  <td class="right mono num">${fmtArea(targetArea)}</td>
                  <td class="right num"><span class="badge ${m.count > 0 ? 'badge-green' : 'badge-gray'}">${m.count.toLocaleString()} LHs</span></td>
                  <td class="right mono num">${fmtArea(m.area)}</td>
                  <td>
                    ${m.isCf ? `
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                        <span style="font-size:12px;color:var(--text-muted);">${esc(m.subtext)}</span>
                        <span class="badge badge-amber" style="font-size:10px;padding:2px 6px;">Needing: ${cf.needingCount} (${fmtArea(cf.needingArea)} HAS)</span>
                        <span class="badge badge-green" style="font-size:10px;padding:2px 6px;">Not Needing: ${cf.notNeedingCount} (${fmtArea(cf.notNeedingArea)} HAS)</span>
                      </div>
                    ` : `
                      <span style="font-size:12px;color:var(--text-muted);">${esc(m.subtext)}</span>
                    `}
                  </td>
                  <td class="center">
                    <button type="button" class="btn btn-secondary btn-xs" data-nav="${esc(m.navKey)}" data-nav-province="${esc(selectedCode)}">Open Whereabouts</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

export function renderDashboardView(ctx) {
  const { state, analytics, provinceScope, schemas } = ctx;
  const { kpis = {}, provincialBreakdown = [] } = analytics || {};

  // 1. Calculate Top 3 Cards from Master Database matching attached layout
  // Always display all Region VIII records across the dashboard regardless of admin or provincial user account
  const allDbRows = (state?.allDatabase && state.allDatabase.length > 0)
    ? state.allDatabase
    : (state?.optool?.Database || []);
  const dbScopeRows = allDbRows;

  const ladRows = dbScopeRows.filter((r) => isLadBalance(r));
  const tempRows = dbScopeRows.filter((r) => isTempPark(r));

  const totalLadLhs = ladRows.length;
  const totalLadArea = ladRows.reduce((sum, r) => sum + parseNumericValue(r.totalArea || r.carpable || 0), 0);
  const totalTempLhs = tempRows.length;
  const totalTempArea = tempRows.reduce((sum, r) => sum + parseNumericValue(r.totalArea || r.carpable || 0), 0);
  const totalDbLhs = dbScopeRows.length;
  const totalDbArea = dbScopeRows.reduce((sum, r) => sum + parseNumericValue(r.totalArea || r.carpable || 0), 0);

  const pctLadLhs = totalDbLhs > 0 ? ((totalLadLhs / totalDbLhs) * 100).toFixed(1) : '0.0';
  const pctTempLhs = totalDbLhs > 0 ? ((totalTempLhs / totalDbLhs) * 100).toFixed(1) : '0.0';
  const scopeBadge = 'Region VIII';

  // 2. Provincial Breakdown Table
  // Registered calculation: Exclusively and strictly from Google Sheets Registration/Distribution per province
  // Column M: Date Registered (if empty, count and area must be strictly zero)
  // Column J: Area (HAS) (summed for rows with non-empty Date Registered)
  const regDistRows = (state?.allRegDist && state.allRegDist.length > 0)
    ? state.allRegDist
    : (state?.optool?.RegistrationDistribution || state?.optool?.['Registration/Distribution'] || []);

  const provBreakdownRows = DEFAULT_CF_PROVINCES.map((p) => {
    const provDb = allDbRows.filter((r) => {
      const code = resolveProvinceCode(r.provinceCode || r.province, schemas);
      return code ? code === p.code : (matchProvinceName(r.province, p.name) || matchProvinceName(r.province, p.code));
    });
    const pLad = provDb.filter((r) => isLadBalance(r));
    const pTemp = provDb.filter((r) => isTempPark(r));

    const ladLhs = pLad.length;
    const ladArea = pLad.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || 0), 0);
    const tempLhs = pTemp.length;
    const tempArea = pTemp.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || 0), 0);
    const dbLhs = provDb.length;
    const dbArea = provDb.reduce((s, r) => s + parseNumericValue(r.totalArea || r.carpable || 0), 0);

    // Direct count of records with Column M Date Registered and sum of Column J Area (HAS) from Google Sheets
    // If Column M is empty or there are no rows in Registration/Distribution, values are strictly zero.
    const pReg = regDistRows.filter((r) => {
      const code = resolveProvinceCode(r.provinceCode || r.province, schemas);
      const matchCode = code ? code === p.code : (matchProvinceName(r.province, p.name) || matchProvinceName(r.province, p.code));
      if (!matchCode) return false;
      const d = String(r.dateRegistered || r['DATE REGISTERED'] || r['Date Registered'] || r.date_registered || '').trim();
      return d !== '' && d !== '-' && d !== 'N/A' && d.toLowerCase() !== 'null';
    });
    const regTitles = pReg.length;
    const regArea = pReg.reduce((s, r) => {
      const a = r.areaHas ?? r['AREA\n(HAs)'] ?? r['AREA (HAs)'] ?? r['AREA(HAS)'] ?? r['Area (HAs)'] ?? r.totalArea ?? r.carpable ?? 0;
      return s + parseNumericValue(a);
    }, 0);

    const pct = ladArea > 0 ? ((regArea / ladArea) * 100).toFixed(1) : (ladLhs > 0 ? ((regTitles / ladLhs) * 100).toFixed(1) : '0.0');

    return {
      code: p.code,
      name: p.name,
      ladLhs,
      ladArea,
      tempLhs,
      tempArea,
      dbLhs,
      dbArea,
      regTitles,
      regArea,
      pct
    };
  });

  const provTotals = {
    ladLhs: provBreakdownRows.reduce((s, p) => s + p.ladLhs, 0),
    ladArea: provBreakdownRows.reduce((s, p) => s + p.ladArea, 0),
    tempLhs: provBreakdownRows.reduce((s, p) => s + p.tempLhs, 0),
    tempArea: provBreakdownRows.reduce((s, p) => s + p.tempArea, 0),
    totalLhs: provBreakdownRows.reduce((s, p) => s + p.dbLhs, 0),
    totalArea: provBreakdownRows.reduce((s, p) => s + p.dbArea, 0),
    regTitles: provBreakdownRows.reduce((s, p) => s + p.regTitles, 0),
    regArea: provBreakdownRows.reduce((s, p) => s + p.regArea, 0)
  };
  provTotals.pct = provTotals.ladArea > 0 ? ((provTotals.regArea / provTotals.ladArea) * 100).toFixed(1) : '0.0';

  const totalRegLhs = provTotals.regTitles;
  const totalRegArea = provTotals.regArea;

  const activeMapCode = ctx.dashboardMapProvince || 'ALL';
  const dashRightTab = ctx.dashboardRightPanelTab || 'map';
  const marpoRankMilestone = ctx.marpoRankMilestone || 'ALL';
  const marpoRankSort = ctx.marpoRankSort || 'area';

  const activeMilestoneBreakdown = computeMilestoneWhereaboutsBreakdown(state, schemas, activeMapCode);

  if (typeof window !== 'undefined') {
    window.__DASHBOARD_PROV_DATA__ = {
      rows: provBreakdownRows,
      totals: provTotals,
      scopeBadge,
      state,
      schemas
    };
  }

  return `
    ${renderEmptyWorkspaceCallout(state)}

    <!-- TOP SECTION: Global Target Breakdown (The 3 Dark Green Cards from screenshot) -->
    <section class="kpi-grid kpi-grid-3" aria-label="Global Target Breakdown" style="margin-bottom: 16px;">
      <!-- Card 1: Global Target (LAD Balance) -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Global Target (LAD Balance)</span>
          <span class="cf-kpi-badge">${esc(scopeBadge)}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${totalLadLhs.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(totalLadArea)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          Active LAD Balance landholdings (${pctLadLhs}% of Database)
        </div>
      </div>

      <!-- Card 2: Temp. Park -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Temp. Park</span>
          <span class="cf-kpi-badge">${esc(scopeBadge)}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${totalTempLhs.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(totalTempArea)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          Temporarily parked landholdings (${pctTempLhs}% of Database)
        </div>
      </div>

      <!-- Card 3: Total Database (All Records) -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Total Database (All Records)</span>
          <span class="cf-kpi-badge">${esc(scopeBadge)}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${totalDbLhs.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(totalDbArea)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          Master Database Portfolio across Region VIII
        </div>
      </div>
    </section>

    <!-- MIDDLE SECTION: Provincial Breakdown Table + Eastern Visayas Map & Target Explorer -->
    <section class="dash-prov-map-grid">
      <!-- Panel 1: Table with Provincial Breakdown -->
      <div class="panel">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div>
            <h3 class="panel-title">Region VIII Provincial Breakdown</h3>
            <p class="panel-subtitle">LAD Balance target, Temp. Park, master parcels &amp; registered titles per province</p>
          </div>
          <button type="button" class="btn btn-secondary btn-xs" data-nav="optool">Open Optool Support List(tagging of Target)</button>
        </div>
        <div class="table-wrap">
          <table class="prov-breakdown-table">
            <thead>
              <tr style="background:var(--dar-green-dark, #0a361d);">
                <th rowspan="2" style="vertical-align:middle;background:var(--dar-green-dark, #0a361d);color:#ffffff;border-right:1px solid rgba(255,255,255,0.15);">Province / Node</th>
                <th colspan="2" class="center" style="background:var(--dar-green-dark, #0a361d);color:#ffffff;border-bottom:1px solid rgba(255,255,255,0.15);border-right:1px solid rgba(255,255,255,0.15);font-weight:700;">LAD Balance</th>
                <th colspan="2" class="center" style="background:var(--dar-green-dark, #0a361d);color:#ffffff;border-bottom:1px solid rgba(255,255,255,0.15);border-right:1px solid rgba(255,255,255,0.15);font-weight:700;">Temp. Park</th>
                <th colspan="2" class="center" style="background:var(--dar-green-dark, #0a361d);color:#ffffff;border-bottom:1px solid rgba(255,255,255,0.15);border-right:1px solid rgba(255,255,255,0.15);font-weight:700;">Total Database</th>
                <th rowspan="2" class="right" style="vertical-align:middle;background:var(--dar-green-dark, #0a361d);color:#ffffff;border-right:1px solid rgba(255,255,255,0.15);">Registered (HAS)</th>
                <th rowspan="2" class="right" style="vertical-align:middle;background:var(--dar-green-dark, #0a361d);color:#ffffff;">% Attained</th>
              </tr>
              <tr style="background:#0d4324;font-size:11px;">
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.12);">LHs</th>
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.15);">Area (HAS)</th>
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.12);">LHs</th>
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.15);">Area (HAS)</th>
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.12);">LHs</th>
                <th class="right" style="background:#0d4324;color:#ffffff;font-size:11px;border-right:1px solid rgba(255,255,255,0.15);">Area (HAS)</th>
              </tr>
            </thead>
            <tbody>
              ${provBreakdownRows.map((p) => `
                <tr data-prov-code="${esc(p.code)}" class="${activeMapCode === p.code ? 'tr-highlighted' : ''}" style="cursor:pointer;" title="Click to display ${esc(p.name)} target breakdown on the map">
                  <td>
                    <strong>${esc(p.name)}</strong>
                    <span class="mono" style="font-size:11px;color:var(--text-muted);margin-left:4px;">(${esc(p.code)})</span>
                    ${provinceScope && (p.code === provinceScope.code || matchProvinceName(p.name, provinceScope.provinceName || provinceScope.code)) ? '<span class="badge badge-blue badge-xs" style="margin-left:6px;font-size:10px;">Your Province</span>' : ''}
                  </td>
                  <td class="right num"><strong>${p.ladLhs.toLocaleString()}</strong></td>
                  <td class="right mono num">${fmtArea(p.ladArea)}</td>
                  <td class="right num"><span class="badge badge-amber">${p.tempLhs.toLocaleString()}</span></td>
                  <td class="right mono num" style="color:#b45309;">${fmtArea(p.tempArea)}</td>
                  <td class="right num"><span class="badge badge-gray">${p.dbLhs.toLocaleString()}</span></td>
                  <td class="right mono num">${fmtArea(p.dbArea)}</td>
                  <td class="right mono num" style="color:var(--dar-blue);font-weight:700;">${fmtArea(p.regArea)}</td>
                  <td class="right num">
                    <span class="badge ${p.pct >= 50 ? 'badge-green' : p.pct > 0 ? 'badge-blue' : 'badge-gray'}">
                      ${p.pct}%
                    </span>
                  </td>
                </tr>
              `).join('')}
            </tbody>
            <tfoot>
              <tr style="font-weight:700;background:var(--bg-light,#f8fafc);border-top:2px solid var(--border);">
                <td>Region VIII Total</td>
                <td class="right num">${provTotals.ladLhs.toLocaleString()}</td>
                <td class="right mono num">${fmtArea(provTotals.ladArea)}</td>
                <td class="right num"><span class="badge badge-amber">${provTotals.tempLhs.toLocaleString()}</span></td>
                <td class="right mono num" style="color:#b45309;">${fmtArea(provTotals.tempArea)}</td>
                <td class="right num"><span class="badge badge-gray">${provTotals.totalLhs.toLocaleString()}</span></td>
                <td class="right mono num">${fmtArea(provTotals.totalArea)}</td>
                <td class="right mono num" style="color:var(--dar-blue);font-weight:800;">${fmtArea(provTotals.regArea)}</td>
                <td class="right num"><span class="badge badge-green">${provTotals.pct}%</span></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <!-- Panel 2: Eastern Visayas Map & Target Explorer + Portfolio Pie -->
      <div class="panel" id="dash-map-container">
        <div class="panel-header" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <div>
            <h3 class="panel-title">Eastern Visayas Map &amp; Target Explorer</h3>
            <p class="panel-subtitle">Interactive Region VIII Map • LAD Balance vs. Registered Titles</p>
          </div>
          <div style="display:flex;gap:4px;">
            <button type="button" class="btn btn-xs ${dashRightTab === 'map' ? 'btn-primary' : 'btn-secondary'}" data-dash-right-tab="map" title="Interactive Eastern Visayas Map">🗺️ Map</button>
            <button type="button" class="btn btn-xs ${dashRightTab === 'pie' ? 'btn-primary' : 'btn-secondary'}" data-dash-right-tab="pie" title="LAD Balance vs Registered Titles Donut Chart">🍩 Portfolio Pie</button>
          </div>
        </div>
        <div class="panel-body" style="padding: 12px 16px;">
          ${dashRightTab === 'pie'
      ? renderLadBalanceVsRegisteredPieSvg({
        ladArea: totalLadArea,
        registeredArea: totalRegArea,
        tempArea: totalTempArea,
        ladLhs: totalLadLhs,
        registeredLhs: totalRegLhs,
        tempLhs: totalTempLhs
      })
      : renderEasternVisayasMapPanelHtml({
        provRows: provBreakdownRows,
        provTotals,
        selectedCode: activeMapCode,
        milestoneBreakdown: activeMilestoneBreakdown
      })
    }
        </div>
      </div>
    </section>

    <!-- FULL WIDTH SECTION DIRECTLY BELOW TABLE & MAP: Milestone Whereabouts & CF Survey Breakdown + Graph Beside (Until the End) -->
    <div id="dash-prov-table-detail" style="width: 100%; margin-bottom: 16px;">
      ${renderProvTableDetailHtml({
      breakdown: activeMilestoneBreakdown,
      selectedCode: activeMapCode,
      provRows: provBreakdownRows
    })}
    </div>

    <!-- BOTTOM SECTION: Whereabouts per Milestone -->
    <div id="dash-milestone-whereabouts-container">
      ${renderMilestoneWhereaboutsSectionHtml({
      breakdown: activeMilestoneBreakdown,
      selectedCode: activeMapCode,
      provRows: provBreakdownRows
    })}
    </div>
    <div id="dash-marpo-ranking-container">
      ${renderMarpoMilestoneRankingSectionHtml({
      state,
      schemas,
      selectedCode: activeMapCode,
      selectedMilestone: marpoRankMilestone,
      sortBy: marpoRankSort
    })}
    </div>
  `;
}

export function renderMilestonesView(ctx) {
  const { state, schemas, filters, searchTerm } = ctx;
  const q = (searchTerm || '').trim().toLowerCase();

  const rows = state.milestoneData.filter((r) => {
    if (filters.province !== 'ALL' && r.Province_Code !== filters.province) return false;
    if (filters.batch !== 'ALL' && r.Batch_Category !== filters.batch) return false;
    if (filters.periodMonth !== 'LATEST' && filters.periodMonth !== 'ALL') {
      if (!String(r.Milestone_Date || '').startsWith(filters.periodMonth)) return false;
    }
    if (q) {
      const hay = Object.values(r).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const totalArea = rows.reduce((s, r) => s + (Number(r.Area_HAS) || 0), 0);

  return `
    ${renderEmptyWorkspaceCallout(state)}
    <div class="panel">
      <div class="toolbar">
        <div class="toolbar-left">
          <input
            type="search"
            class="search-input"
            id="ms-search"
            placeholder="Search Record_ID, Municipality, LA ID, eTitle, LHID…"
            value="${esc(searchTerm)}"
          />
          <span class="badge badge-green num">${rows.length} record(s)</span>
          <span class="badge badge-blue num">${fmtArea(totalArea)} HAS</span>
        </div>
        <div class="toolbar-left">
          <label class="btn btn-secondary btn-sm" style="margin:0">
            Import CSV
            <input type="file" accept=".csv" id="ms-csv-upload" class="hidden" />
          </label>
          <button class="btn btn-secondary btn-sm" id="btn-ms-export-csv">Export CSV</button>
          <button class="btn btn-primary btn-sm" id="btn-ms-add">+ Add Milestone Entry</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Record_ID</th>
              <th>Prov</th>
              <th>Municipality</th>
              <th>Land_Allocation_ID</th>
              <th>eTitle_No</th>
              <th class="right">Area_HAS</th>
              <th>Milestone_Stage</th>
              <th>Milestone_Date</th>
              <th>Batch_Category</th>
              <th>LHID</th>
              <th class="center col-actions-sticky">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
      ? `<tr><td colspan="11" style="text-align:center;padding:28px;color:var(--text-muted)">No matching records in Milestone_Data ledger. Click <strong>+ Add Milestone Entry</strong> or sync/import from Google Sheets.</td></tr>`
      : rows
        .map(
          (r) => `
                  <tr>
                    <td class="mono" style="font-weight:700">${esc(r.Record_ID)}</td>
                    <td><span class="badge badge-gray">${esc(r.Province_Code)}</span></td>
                    <td>${esc(r.Municipality)}</td>
                    <td class="mono">${esc(r.Land_Allocation_ID)}</td>
                    <td class="mono" style="font-weight:600">${esc(r.eTitle_No)}</td>
                    <td class="right mono num">${fmtArea(r.Area_HAS)}</td>
                    <td><span class="badge ${stageBadgeClass(r.Milestone_Stage)}">${esc(r.Milestone_Stage)}</span></td>
                    <td class="mono">${esc(r.Milestone_Date)}</td>
                    <td><span class="badge badge-gray">${esc(r.Batch_Category)}</span></td>
                    <td>
                      ${r.LHID
              ? `<button type="button" class="link-btn" data-lhid="${esc(formatLhidDisplay(r.LHID))}">${esc(formatLhidDisplay(r.LHID))}</button>`
              : '<span style="color:var(--text-light)">—</span>'
            }
                    </td>
                    <td class="center col-actions-sticky" style="white-space:nowrap">
                      <button class="btn btn-secondary btn-sm" data-edit-ms="${esc(r.Record_ID)}">Edit</button>
                      <button class="btn btn-danger btn-sm" data-del-ms="${esc(r.Record_ID)}">Delete</button>
                    </td>
                  </tr>
                `
        )
        .join('')
    }
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Standardized Schema Reference (Milestone_Data)</h3>
          <p class="panel-subtitle">Matches Section 3 of the SPLIT Region VIII Technical Implementation Guide</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Field Name</th>
              <th>Data Type</th>
              <th>Validation / Rule</th>
            </tr>
          </thead>
          <tbody>
            ${schemas.milestoneColumns
      .map(
        (c) => `
              <tr>
                <td class="mono" style="font-weight:700">${esc(c.header)}</td>
                <td>${esc(c.type)}</td>
                <td>${c.key === 'Record_ID'
            ? 'Auto Index (PROV-YYYYMM-XXXX)'
            : c.key === 'Municipality'
              ? 'Region VIII LGU Master List Dropdown'
              : c.key === 'Area_HAS'
                ? 'Decimal (4 decimal places)'
                : c.key === 'Milestone_Date'
                  ? 'YYYY-MM-DD ISO Standard'
                  : esc(c.label)
          }</td>
              </tr>
            `
      )
      .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function buildPageList(currentPage, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);
  if (left > 2) pages.push('...');
  for (let p = left; p <= right; p++) pages.push(p);
  if (right < totalPages - 1) pages.push('...');
  pages.push(totalPages);
  return pages;
}

const BLANK_FILTER_TOKEN = '__BLANK__';

const UNCHECKED_CHECKLIST_VALUES = new Set([
  '',
  'false',
  '0',
  'no',
  'n',
  'unchecked',
  'uncheck',
  'none',
  'null',
  'undefined',
  'n/a',
  'na',
  'ut',
  'untitled',
  'without',
  'w/out',
  'w/o',
  'out',
  'not applicable',
  '-',
  '—',
  '[]'
]);

export function isChecklistChecked(value) {
  if (value === true) return true;
  if (value === false || value === null || value === undefined) return false;
  return !UNCHECKED_CHECKLIST_VALUES.has(String(value).trim().toLowerCase());
}

export function normalizeFilterSpec(filterSpec) {
  if (filterSpec === null || filterSpec === undefined) return { mode: 'auto', value: '', values: [] };
  if (typeof filterSpec === 'object') {
    const values = Array.isArray(filterSpec.values) ? filterSpec.values : [];
    let value = String(filterSpec.value ?? '').trim();
    if (!value && values.length > 0) {
      value = values.join(', ');
    }
    return {
      mode: filterSpec.mode || (values.length > 0 ? 'multi' : 'auto'),
      value,
      values
    };
  }
  return { mode: 'auto', value: String(filterSpec).trim(), values: [] };
}

export function getColumnFilterLabel(filterSpec, colType = 'text') {
  const spec = normalizeFilterSpec(filterSpec);
  if (spec.values && spec.values.length > 0) {
    const valid = spec.values.filter((v) => v !== '' && v !== 'ALL');
    if (valid.length === 0) return 'All';
    if (valid.length === 1) {
      const v = valid[0];
      return v === BLANK_FILTER_TOKEN || v === '__BLANK__' ? (colType === 'checkbox' ? '(Unchecked)' : '(Blank)') : v;
    }
    if (valid.length === 2) {
      return valid.map((v) => (v === BLANK_FILTER_TOKEN || v === '__BLANK__' ? '(Blank)' : v)).join(', ');
    }
    return `${valid.length} selected`;
  }
  const { mode, value } = spec;
  if (!value) return 'All';
  if (value === BLANK_FILTER_TOKEN || value === '__BLANK__') return colType === 'checkbox' ? '(Unchecked)' : '(Blank)';
  return mode === 'contains' ? `~ ${value}` : value;
}

function matchesColumnFilter(cellValue, filterSpec, colType) {
  const spec = normalizeFilterSpec(filterSpec);
  if (spec.values && spec.values.length > 0) {
    return spec.values.some((v) => matchesSingleOptoolColVal(cellValue, v, spec.mode || 'exact', colType));
  }
  if (!spec.value) return true;
  return matchesSingleOptoolColVal(cellValue, spec.value, spec.mode, colType);
}

function matchesSingleOptoolColVal(cellValue, q, mode, colType) {
  if (colType === 'checkbox') {
    const checked = isChecklistChecked(cellValue);
    if (q === BLANK_FILTER_TOKEN || q === '__BLANK__') return !checked;
    const qLower = String(q).toLowerCase();
    if (mode === 'exact') {
      if (qLower === 'checked' || qLower === 'yes' || qLower === 'true' || qLower === '1') return checked;
      if (qLower === 'unchecked' || qLower === 'no' || qLower === 'false' || qLower === '0') return !checked;
      return (checked ? 'checked' : 'unchecked') === qLower;
    }
    const hay = checked ? 'checked yes true' : 'unchecked no false blank';
    return hay.includes(qLower);
  }

  const raw = String(cellValue ?? '').trim();

  if (q === BLANK_FILTER_TOKEN || q === '__BLANK__') return raw === '';
  if (mode === 'exact') return raw.toLowerCase() === String(q).toLowerCase();

  // Support optional numeric comparisons (>10, >=5, <20, <=5) on decimal/integer columns
  if (colType === 'decimal' || colType === 'integer') {
    const numMatch = String(q).match(/^(>=|<=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/);
    if (numMatch) {
      const numVal = Number(raw);
      const targetNum = Number(numMatch[2]);
      if (!Number.isFinite(numVal) || raw === '') return false;
      const op = numMatch[1];
      if (op === '>') return numVal > targetNum;
      if (op === '>=') return numVal >= targetNum;
      if (op === '<') return numVal < targetNum;
      if (op === '<=') return numVal <= targetNum;
      return numVal === targetNum;
    }
  }

  return raw.toLowerCase().includes(String(q).toLowerCase());
}

export const LINKED_DB_PROFILE_FIELDS = [
  { key: 'titleNumber', label: 'TitleNumber', type: 'text' },
  { key: 'landOwner', label: 'LOName', type: 'text' },
  { key: 'moa', label: 'MOA', type: 'text' },
  { key: 'regionName', label: 'RegionName', type: 'text' },
  { key: 'province', label: 'ProvinceName', type: 'text' },
  { key: 'municipality', label: 'MCDName', type: 'text' },
  { key: 'barangay', label: 'BarangayName', type: 'text' },
  { key: 'surveyNumber', label: 'SurveyNumber', type: 'text' },
  { key: 'lotNumber', label: 'LotNumber', type: 'text' },
  { key: 'subLotNumber', label: 'SubLotNumber', type: 'text' },
  { key: 'totalArea', label: 'Total Area (HAS)', type: 'decimal', isArea: true },
  { key: 'carpable', label: 'CARPable', type: 'decimal', isArea: true }
];

const LINKED_DB_TABLE_TABS = new Set(['CF(DOC)', 'Survey', 'MOV', 'RegistrationDistribution']);
const LINKED_DB_TABLE_COLUMNS = LINKED_DB_PROFILE_FIELDS.map((f) => ({
  key: `__db_${f.key}`,
  dbKey: f.key,
  label: f.label,
  type: f.type,
  linkedFromDb: true
}));

export const DEFAULT_OPTOOL_CF_SCHEMA = [
  { key: 'lhid', header: 'LHID', label: 'LHID', group: 'Identification', type: 'text' },
  { key: 'denrCertification', header: 'DENR Certification', label: 'DENR Certification', group: 'Legal & Land Docs', type: 'checkbox' },
  { key: 'asp', header: 'ASP', label: 'ASP', group: 'Technical Plans', type: 'checkbox' },
  { key: 'marpoCert', header: 'MARPO Cert.', label: 'MARPO Certification', group: 'Legal & Land Docs', type: 'checkbox' },
  { key: 'firCarperLadForm46', header: 'FIR Carper LAD Form 46', label: 'FIR CARPER LAD Form 46', group: 'CARPER Forms', type: 'checkbox' },
  { key: 'copyOfAdvSp', header: 'Copy of the AdvSP', label: 'Copy of AdvSP', group: 'Technical Plans', type: 'checkbox' },
  { key: 'carperLadNo37', header: 'Carper LAD No. 37/oathe of ARB', label: 'CARPER LAD No. 37 / Oath of ARB', group: 'CARPER Forms', type: 'checkbox' },
  { key: 'carperLadForm42', header: 'Carper LAD Form 42', label: 'CARPER LAD Form 42', group: 'CARPER Forms', type: 'checkbox' },
  { key: 'certificateOfTitle', header: 'Upload Certificate of Titles', label: 'Upload Certificate of Titles', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'taxDeclaration', header: 'Upload Tax Declaration', label: 'Upload Tax Declaration', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'carperLadForm1And2', header: 'Upload CARPER LAD Form 1 & 2', label: 'Upload CARPER LAD Form 1 & 2', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'carperLadForm3', header: 'Upload CARPER LAD Form 3', label: 'Upload CARPER LAD Form 3', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'landUsePerFi', header: 'Upload Land Use per FI', label: 'Upload Land Use per FI', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'pdfFile', header: 'Upload CARPER LAD Form 46', label: 'Upload CARPER LAD Form 46', group: 'Attached PDF Documents', type: 'pdfFile' },
  { key: 'dateFiConducted', header: 'DATE FI CONDUCTED', label: 'Date FI Conducted', group: 'Dates & Reporting', type: 'date' },
  { key: 'datePreparedSigned', header: 'DATE PREPARED & SIGNED', label: 'Date Prepared & Signed', group: 'Dates & Reporting', type: 'date' },
  { key: 'target', header: 'TARGET\n (Current/ Previous)', label: 'Target (Current / Previous)', group: 'Dates & Reporting', type: 'select', options: ['Current', 'Previous Year'] },
  { key: 'reportedMonth', header: 'Reported Month', label: 'Reported Month', group: 'Dates & Reporting', type: 'select' },
  { key: 'surveyRequirement', header: 'LHs (Needing/Not Needing Survey)', label: 'LHs (Needing / Not Needing Survey)', group: 'Dates & Reporting', type: 'select', options: ['Needing Survey', 'Not Needing Survey'] },
  { key: 'remarks', header: 'REMARKS', label: 'Remarks', group: 'Dates & Reporting', type: 'text' },
  { key: 'targetYear', header: 'Target Year', label: 'Target Year', group: 'Dates & Reporting', type: 'text' },
  { key: 'marpoConcerned', header: 'MARPO Concerned', label: 'MARPO Concerned (First Name, Middle Name, Last Name)', group: 'Dates & Reporting', type: 'text', placeholder: 'First Name, Middle Name, Last Name', required: true }
];

export const DEFAULT_OPTOOL_SURVEY_SCHEMA = [
  { key: 'lhid', header: 'LHID', label: 'LHID', group: 'Identification', type: 'text' },
  { key: 'kindOfSurvey', header: 'Kind of Survey', label: 'Kind of Survey', group: 'DARPO Compliance', type: 'select', options: ['By Admin', 'By Contract'] },
  { key: 'dateRss', header: 'Date RSS', label: 'Date RSS', group: 'DARPO Compliance', type: 'date' },
  { key: 'fieldWorkStartDate', header: 'Field Work Start Date', label: 'Field Work Start Date', group: 'DARPO Compliance', type: 'date' },
  { key: 'fieldWorkCompletionDate', header: 'Field Work Completion Date', label: 'Field Work Completion Date', group: 'DARPO Compliance', type: 'date' },
  { key: 'finalizedSrDate', header: 'Finalized Survey Return \nDate', label: 'Finalized Survey Return Date', group: 'DARPO Compliance', type: 'date' },
  { key: 'srForwardedToDarro', header: 'SR Forwarded to DARRO', label: 'SR Forwarded to DARRO', group: 'DARPO Compliance', type: 'date' },
  { key: 'srAcceptedByDarro', header: 'SR Accepted by DARRO', label: 'SR Accepted by DARRO', group: 'DARRO Compliance', type: 'date' },
  { key: 'plan', header: 'Plan\n(With/Out)', label: 'Plan (With/Out)', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'fieldNotes', header: 'Field Notes W/Cover\n(With/Out)', label: 'Field Notes w/ Cover', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'traverseComputation', header: 'Traverse Computation\n(With/Out)', label: 'Traverse Computation', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'lotDataComputation', header: 'Lot Data Computation\n(With/Out)', label: 'Lot Data Computation', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'dlsdFile', header: 'DLSD File', label: 'DLSD File', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'transmittalSrPdf', header: 'Transmittal of Survey Returned PDF File\n(With/Out)', label: 'Transmittal PDF File', group: 'DARRO Compliance', type: 'pdfFile' },
  { key: 'refBoundaryComp', header: 'Reference Boundary Computation\n(With/Out)', label: 'Reference Boundary Comp.', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'noticeOfCoverage', header: 'Notice of Coverage\n(With/Out)', label: 'Notice of Coverage', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'taxDeclaration', header: 'Tax Declaration\n(With/Out)', label: 'Tax Declaration', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'certifiedCopyTitle', header: 'Certified Copy of Title\n(With/Out)', label: 'Certified Copy of Title', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'marpoCert', header: 'MARPO Certification', label: 'MARPO Certification', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'surveyAuthority', header: 'Survey Authority\nIF APPLICABLE', label: 'Survey Authority (If Applicable)', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'cenroCert', header: 'CENRO Certification\nIF APPLICABLE', label: 'CENRO Cert. (If Applicable)', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'orderOfCancellation', header: 'Order of Cancellation\nIF APPLICABLE \n', label: 'Order of Cancellation', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'orderOfCorrection', header: 'Order of Correction\nIF APPLICABLE', label: 'Order of Correction', group: 'DARRO Compliance', type: 'checkbox' },
  { key: 'remarksDarroToDarpo', header: 'Remarks\n(SR Returned by DARRO to DARPO', label: 'Remarks (DARRO -> DARPO)', group: 'DARRO Compliance', type: 'text', fullWidth: true },
  { key: 'srReturnedDarroToDarpoDate', header: 'Survey Returns Returned DARRO to DARPO\nDATE', label: 'SR Returned DARRO -> DARPO Date', group: 'DARRO Compliance', type: 'date' },
  { key: 'srResubmittedDarroDate', header: 'Sruvey Returns Re-Submitted to DARRO\nDATE', label: 'SR Re-submitted to DARRO Date', group: 'DARPO Compliance', type: 'date' },
  { key: 'srTransmittedDenrSmdDate', header: 'Surver Returns Trasmitted to DENR-SMD DATE', label: 'SR Transmitted to DENR-SMD Date', group: 'DARRO Compliance', type: 'date' },
  { key: 'transactionNumber', header: 'Transaction Number', label: 'DENR Transaction Number', group: 'DARRO Compliance', type: 'text' },
  { key: 'dateAcceptedDenrSmd', header: 'Date Accepted by DENR-SMD\nDATE', label: 'Date Accepted by DENR-SMD', group: 'DARRO Compliance', type: 'date' },
  { key: 'withSubmittedDlsd', header: 'With Submitted DLSD', label: 'With Submitted DLSD', group: 'DARRO Compliance', type: 'text' },
  { key: 'srReturnedDenrToDarroDate', header: 'SR Returned by DENR-SMD to DARRO\nDATE', label: 'SR Returned DENR-SMD -> DARRO Date', group: 'DARRO Compliance', type: 'date' },
  { key: 'srReturnedDenrDarroToDarpoDate', header: 'SR Returned DENR-SMD -> DARRO - DARPO', label: 'SR Returned DENR-SMD -> DARRO - DARPO', group: 'DARRO Compliance', type: 'date' },
  { key: 'remarksReturnedDenr', header: 'Remarks\n(Returned SRs from DENR)', label: 'Remarks (Returned from DENR)', group: 'DARRO Compliance', type: 'text', fullWidth: true },
  { key: 'srReturnedDarpoToDarroDate', header: 'SR Returned by DARPO to DARRO\nDATE', label: 'SR Returned DARPO -> DARRO Date', group: 'DARRO Compliance', type: 'date' },
  { key: 'darroResubmittedDenrDate', header: 'DARRO Re-submitted survey to DENR-SMD\nDATE', label: 'DARRO Re-submitted to DENR-SMD', group: 'DARRO Compliance', type: 'date' },
  { key: 'aspDate', header: 'ASP Date', label: 'ASP Approval Date', group: 'DARRO Compliance', type: 'date' },
  { key: 'aspNo', header: 'ASP No.', label: 'ASP Number', group: 'DARRO Compliance', type: 'text' },
  { key: 'receivedBy', header: 'Received By', label: 'Received By', group: 'Reporting', type: 'text' },
  { key: 'target', header: 'TARGET\n (Current/ Previous)', label: 'Target (Current / Previous)', group: 'Reporting', type: 'select', options: ['Current', 'Previous Year'] },
  { key: 'reportedMonth', header: 'Reported Month', label: 'Reported Month', group: 'Reporting', type: 'select' },
  { key: 'pdfFile', header: 'PDF File', label: 'PDF File Link', group: 'Reporting', type: 'text' },
  { key: 'currentStatus', header: 'Current Status', label: 'Current Status', group: 'Reporting', type: 'text' },
  { key: 'currentDate', header: 'Current Date', label: 'Current Date', group: 'Reporting', type: 'date' },
  { key: 'targetYear', header: 'Target Year', label: 'Target Year', group: 'Reporting', type: 'text' },
  { key: 'marpoConcerned', header: 'MARPO Concerned', label: 'MARPO Concerned (First Name, Middle Name, Last Name)', group: 'Reporting', type: 'text', placeholder: 'First Name, Middle Name, Last Name', required: true }
];

export const DEFAULT_OPTOOL_MOV_SCHEMA = [
  { key: 'lhid', header: 'LHID', label: 'LHID', group: 'Valuation & PPU', type: 'text' },
  { key: 'ppuDate', header: 'PPU Date', label: 'PPU Date', group: 'Valuation & PPU', type: 'date' },
  { key: 'ppuReviewResult', header: 'PPU Review Result\n(PASSED/FAILED)', label: 'PPU Review Result', group: 'Valuation & PPU', type: 'select', options: ['PASSED', 'FAILED'] },
  { key: 'dateReceivedDarpo', header: 'Date Received at DARPO', label: 'Date Received at DARPO', group: 'Valuation & PPU', type: 'date' },
  { key: 'compensationAmount', header: 'Compensation Amount', label: 'Compensation Amount (PHP)', group: 'Compensation & LBP', type: 'decimal' },
  { key: 'dateOfMov', header: 'Date of MOV', label: 'Date of MOV', group: 'Compensation & LBP', type: 'date' },
  { key: 'lotNumber', header: 'Lot Number', label: 'Lot Number', group: 'Compensation & LBP', type: 'text' },
  { key: 'subLotNumber', header: 'Sub Lot Number', label: 'Sub Lot Number', group: 'Compensation & LBP', type: 'text' },
  { key: 'areaAcquisition', header: 'Area Acquisition', label: 'Area Acquisition (HAS)', group: 'Compensation & LBP', type: 'decimal' },
  { key: 'dateTransLbpAoc', header: 'Date Trans to LBP/AOC', label: 'Date Transmitted to LBP/AOC', group: 'Compensation & LBP', type: 'date' },
  { key: 'lbpClaimNumber', header: 'LBP Claim Number', label: 'LBP Claim Number', group: 'Compensation & LBP', type: 'text' },
  { key: 'aocNumber', header: 'AOC Number', label: 'AOC Number', group: 'Compensation & LBP', type: 'text' },
  { key: 'target', header: 'TARGET\n (Current/ Previous)', label: 'Target (Current / Previous)', group: 'Reporting', type: 'select', options: ['Current', 'Previous Year'] },
  { key: 'reportedMonth', header: 'Reported Month', label: 'Reported Month', group: 'Reporting', type: 'select' },
  { key: 'pdfFile', header: 'MOV Scanned File', label: 'Upload MOV Scanned File', group: 'Reporting', type: 'pdfFile' },
  { key: 'targetYear', header: 'Target Year', label: 'Target Year', group: 'Reporting', type: 'text' },
  { key: 'marpoConcerned', header: 'MARPO Concerned', label: 'MARPO Concerned (First Name, Middle Name, Last Name)', group: 'Reporting', type: 'text', placeholder: 'First Name, Middle Name, Last Name', required: true }
];

export const DEFAULT_OPTOOL_REGDIST_SCHEMA = [
  { key: 'lhid', header: 'LHID/ Sequence No.', label: 'LHID / Sequence No.', group: 'Identification', type: 'text' },
  { key: 'originSource', header: 'Origin/\nSource:\n(New Land, REDOC & DNYD)', label: 'Origin / Source', group: 'Identification', type: 'text' },
  { key: 'cloaType', header: 'CLOA TYPE (EP/CLOA OR COLLECTIVE)', label: 'CLOA Type', group: 'Identification', type: 'text' },
  { key: 'region', header: 'REGION', label: 'Region', group: 'Location', type: 'text' },
  { key: 'province', header: 'PROVINCE', label: 'Province', group: 'Location', type: 'text' },
  { key: 'municipality', header: 'MUNICIPALITY', label: 'Municipality', group: 'Location', type: 'text' },
  { key: 'barangay', header: 'BARANGAY', label: 'Barangay', group: 'Location', type: 'text' },
  { key: 'arbName', header: 'NAME OF ARB (LN, FN, MI)', label: 'Name of ARB (LN, FN, MI)', group: 'ARB & Title Details', type: 'text' },
  { key: 'epOrCloaSerialNo', header: 'EP or CLOA \nSERIAL No.', label: 'EP or CLOA Serial No.', group: 'ARB & Title Details', type: 'text' },
  { key: 'areaHas', header: 'AREA\n(HAs)', label: 'Area (HAS)', group: 'ARB & Title Details', type: 'decimal' },
  { key: 'moa', header: 'MOA', label: 'MOA', group: 'ARB & Title Details', type: 'text' },
  { key: 'dateDarpoGeneratedJf', header: 'DATE DARPO GENERATED Judicial form(JF)', label: 'DATE DARPO GENERATED Judicial form(JF)', group: 'Generation of Judicial', type: 'date' },
  { key: 'dateDarroReceivedSignedSealed', header: 'Date DARRO Received Request for Signed and Sealed', label: 'Date DARRO Received Request for Signed and Sealed', group: 'Generation of Judicial', type: 'date' },
  { key: 'dateForwardedDarpoRegistration', header: 'Date FORWARDED TO DARPO for Registration Process', label: 'Date FORWARDED TO DARPO for Registration Process', group: 'Generation of Judicial', type: 'date' },
  { key: 'dateForwardedToRod', header: 'DATE FORWARDED TO ROD', label: 'Date Forwarded to ROD', group: 'Registration & Distribution', type: 'date' },
  { key: 'epebNumber', header: 'EPEB NUMBER', label: 'EPEB Number', group: 'Registration & Distribution', type: 'text' },
  { key: 'epebDate', header: 'EPEB DATE', label: 'EPEB Date', group: 'Registration & Distribution', type: 'date' },
  { key: 'epebStatus', header: 'EPEB STATUS', label: 'EPEB Status', group: 'Registration & Distribution', type: 'select', options: EPEB_STATUS_OPTIONS },
  { key: 'rodTitleNo', header: 'ROD TITLE NO.', label: 'ROD Title No.', group: 'Registration & Distribution', type: 'text' },
  { key: 'dateRegistered', header: 'DATE REGISTERED', label: 'Date Registered', group: 'Registration & Distribution', type: 'date' },
  { key: 'dateReceivedAtRod', header: 'DATE RECEIVED AT ROD', label: 'Date Received at ROD', group: 'Registration & Distribution', type: 'date' },
  { key: 'dateOfDistribution', header: 'DATE OF DISTRIBUTION (mm/dd/yyyy)', label: 'Date of Distribution', group: 'Registration & Distribution', type: 'text' },
  { key: 'noOfArbs', header: 'Total Number of ARB', label: 'Total Number of ARB', group: 'Reporting', type: 'integer' },
  { key: 'maleArbs', header: 'Male', label: 'Male', group: 'Reporting', type: 'integer' },
  { key: 'femaleArbs', header: 'Female', label: 'Female', group: 'Reporting', type: 'integer' },
  { key: 'noOfTitles', header: 'NO. OF TITLES', label: 'No. of Titles', group: 'Reporting', type: 'integer' },
  { key: 'target', header: 'TARGET YEAR\n (Current/ Previous)', label: 'Target Year', group: 'Reporting', type: 'select', options: ['Current', 'Previous Year'] },
  { key: 'monthReported', header: 'MONTH REPORTED', label: 'Month Reported', group: 'Reporting', type: 'select' },
  { key: 'remarks', header: 'REMARKS', label: 'Remarks', group: 'Reporting', type: 'text' },
  { key: 'pdfFile', header: 'PDF File', label: 'PDF File Link', group: 'Reporting', type: 'text' },
  { key: 'targetYear', header: 'Target Year', label: 'Target Year', group: 'Reporting', type: 'text' },
  { key: 'marpoConcerned', header: 'MARPO Concerned', label: 'MARPO Concerned (First Name, Middle Name, Last Name)', group: 'Reporting', type: 'text', placeholder: 'First Name, Middle Name, Last Name', required: true }
];

export const DEFAULT_OPTOOL_INSTALLATION_SCHEMA = [
  { key: 'lhid', header: 'LHID \n (From OPTool, \n if New Land)', label: 'LHID (From OPTool)', group: 'Location & Cross-Ref', type: 'text' },
  { key: 'region', header: 'REGION', label: 'Region', group: 'Location & Cross-Ref', type: 'text' },
  { key: 'province', header: 'PROVINCE', label: 'Province', group: 'Location & Cross-Ref', type: 'text' },
  { key: 'municipality', header: 'MUNICIPALITY', label: 'Municipality', group: 'Location & Cross-Ref', type: 'text' },
  { key: 'barangay', header: 'BARANGAY', label: 'Barangay', group: 'Location & Cross-Ref', type: 'text' },
  { key: 'loLastName', header: 'LAST NAME', label: 'Landowner Last Name', group: 'Landholding / Original Title', type: 'text' },
  { key: 'loFirstName', header: 'FIRST NAME', label: 'Landowner First Name', group: 'Landholding / Original Title', type: 'text' },
  { key: 'loMiddleName', header: 'MIDDLE NAME', label: 'Landowner Middle Name', group: 'Landholding / Original Title', type: 'text' },
  { key: 'titleOrTaxDecNo', header: 'TITLE NO. OR TAX DEC. NO.', label: 'Title No. or Tax Dec. No.', group: 'Landholding / Original Title', type: 'text' },
  { key: 'lotNo', header: 'LOT No.', label: 'Lot No.', group: 'Landholding / Original Title', type: 'text' },
  { key: 'areaHas1', header: 'AREA (Has.)', label: 'Landholding Area (HAS)', group: 'Landholding / Original Title', type: 'decimal' },
  { key: 'arbLastName', header: 'LAST NAME', label: 'ARB Last Name', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'arbFirstName', header: 'FIRST NAME', label: 'ARB First Name', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'arbMiddleName', header: 'MIDDLE NAME', label: 'ARB Middle Name', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'gender', header: 'GENDER (M/F)', label: 'Gender (M/F)', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'rodTitleNo', header: 'ROD TITLE No.', label: 'ROD Title No.', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'epOrCloaSerialNo', header: 'EP OR CLOA \n SERIAL No.', label: 'EP or CLOA Serial No.', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'surveyNo', header: 'SURVEY No.', label: 'Survey No.', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'lotNo2', header: 'LOT No.2', label: 'Lot No. 2', group: 'Installed ARB & eTitle', type: 'text' },
  { key: 'areaHas2', header: 'AREA\n (HAs) 2', label: 'Installed Area (HAS)', group: 'Installed ARB & eTitle', type: 'decimal' },
  { key: 'dateRegistered', header: 'DATE REGISTERED', label: 'Date Registered', group: 'Dates & Accomplishment', type: 'date' },
  { key: 'dateDistributed', header: 'DATE DISTRIBUTED', label: 'Date Distributed', group: 'Dates & Accomplishment', type: 'date' },
  { key: 'dateOfInstallation', header: 'DATE OF INSTALLATION (mm/dd/yyyy)', label: 'Date of Installation', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'installedStatus', header: 'REMARKS (Installed - Yes/No)', label: 'Installed (Yes/No)', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'noOfArbs', header: 'No. OF ARBs', label: 'No. of ARBs', group: 'Dates & Accomplishment', type: 'integer' },
  { key: 'noOfTitles', header: 'No. OF TITLES', label: 'No. of Titles', group: 'Dates & Accomplishment', type: 'integer' },
  { key: 'remarks', header: 'REMARKS', label: 'Remarks', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'yearAccomp', header: 'YEAR ACCOMP', label: 'Year Accomplished', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'target', header: 'TARGET YEAR\n (Current/ Previous)', label: 'Target Year', group: 'Dates & Accomplishment', type: 'select', options: ['Current', 'Previous Year'] },
  { key: 'monthReported', header: 'MONTH REPORTED', label: 'Month Reported', group: 'Dates & Accomplishment', type: 'select' },
  { key: 'pdfFile', header: 'PDF File', label: 'PDF File Link', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'targetYear', header: 'Target Year', label: 'Target Year', group: 'Dates & Accomplishment', type: 'text' },
  { key: 'marpoConcerned', header: 'MARPO Concerned', label: 'MARPO Concerned (First Name, Middle Name, Last Name)', group: 'Dates & Accomplishment', type: 'text', placeholder: 'First Name, Middle Name, Last Name', required: true }
];

export const DEFAULT_OPTOOL_SCHEMAS = {
  'CF(DOC)': DEFAULT_OPTOOL_CF_SCHEMA,
  Survey: DEFAULT_OPTOOL_SURVEY_SCHEMA,
  MOV: DEFAULT_OPTOOL_MOV_SCHEMA,
  RegistrationDistribution: DEFAULT_OPTOOL_REGDIST_SCHEMA,
  Installation: DEFAULT_OPTOOL_INSTALLATION_SCHEMA
};

export const DEFAULT_OPTOOL_CF_PREVIEW_KEYS = [
  'lhid',
  'certificateOfTitle',
  'taxDeclaration',
  'carperLadForm1And2',
  'carperLadForm3',
  'landUsePerFi',
  'pdfFile',
  'denrCertification',
  'asp',
  'marpoCert',
  'carperLadForm42',
  'marpoConcerned',
  'dateFiConducted',
  'datePreparedSigned',
  'target',
  'surveyRequirement',
  'targetYear',
  'reportedMonth',
  'remarks'
];

export const DEFAULT_OPTOOL_PREVIEW_KEYS = {
  Database: [
    'lhid',
    'titleNumber',
    'landOwner',
    'moa',
    'regionName',
    'province',
    'municipality',
    'barangay',
    'lotNumber',
    'subLotNumber',
    'computedArea',
    'totalArea',
    'carpable',
    'ladStatus',
    'workability',
    'year',
    'marpoConcerned'
  ],
  'CF(DOC)': DEFAULT_OPTOOL_CF_PREVIEW_KEYS,
  Survey: [
    'lhid',
    'marpoConcerned',
    'kindOfSurvey',
    'dateRss',
    'fieldWorkStartDate',
    'fieldWorkCompletionDate',
    'finalizedSrDate',
    'srForwardedToDarro',
    'srAcceptedByDarro',
    'transmittalSrPdf',
    'srTransmittedDenrSmdDate',
    'transactionNumber',
    'dateAcceptedDenrSmd',
    'aspDate',
    'aspNo',
    'target',
    'targetYear',
    'reportedMonth',
    'pdfFile'
  ],
  MOV: [
    'lhid',
    'marpoConcerned',
    'ppuDate',
    'ppuReviewResult',
    'dateReceivedDarpo',
    'compensationAmount',
    'dateOfMov',
    'lotNumber',
    'subLotNumber',
    'areaAcquisition',
    'dateTransLbpAoc',
    'lbpClaimNumber',
    'aocNumber',
    'target',
    'targetYear',
    'reportedMonth',
    'pdfFile'
  ],
  RegistrationDistribution: [
    'lhid',
    'originSource',
    'cloaType',
    'province',
    'municipality',
    'barangay',
    'marpoConcerned',
    'arbName',
    'epOrCloaSerialNo',
    'areaHas',
    'moa',
    'dateDarpoGeneratedJf',
    'dateDarroReceivedSignedSealed',
    'dateForwardedDarpoRegistration',
    'dateForwardedToRod',
    'epebNumber',
    'epebDate',
    'epebStatus',
    'rodTitleNo',
    'dateRegistered',
    'dateReceivedAtRod',
    'dateOfDistribution',
    'noOfArbs',
    'maleArbs',
    'femaleArbs',
    'noOfTitles',
    'target',
    'targetYear',
    'monthReported',
    'pdfFile',
    'remarks'
  ],
  Installation: [
    'marpoConcerned',
    'lhid',
    'province',
    'municipality',
    'barangay',
    'loLastName',
    'arbLastName',
    'arbFirstName',
    'epOrCloaSerialNo',
    'rodTitleNo',
    'areaHas2',
    'dateOfInstallation',
    'installedStatus',
    'noOfArbs',
    'noOfTitles',
    'yearAccomp',
    'target',
    'targetYear',
    'monthReported',
    'pdfFile'
  ]
};

export function getGroupVariantClass(groupName) {
  const norm = String(groupName || '').trim().toLowerCase();
  if (norm === 'darpo compliance') return 'group-darpo-compliance';
  if (norm === 'darpo') return 'group-darpo';
  if (norm === 'darro compliance' || norm === 'darro') return 'group-darro';
  if (norm === 'database parcel details' || norm === 'database parcel details (linked by lhid)') {
    return 'group-linked';
  }
  if (norm === 'reporting') return 'group-reporting';
  return 'group-neutral';
}

function buildOptoolGroupSpans(displayCols, showMoreCol) {
  const spans = [];
  for (const col of displayCols) {
    const label = col.linkedFromDb ? 'Database Parcel Details' : col.group || 'General';
    const last = spans[spans.length - 1];
    if (last && last.label === label) {
      last.span++;
    } else {
      spans.push({ label, span: 1, variant: getGroupVariantClass(label) });
    }
  }
  if (showMoreCol) {
    spans.push({ label: 'Other', span: 1, variant: 'group-neutral' });
  }
  return spans;
}

function buildDbByLhidMap(state) {
  const dbRows = state?.optool?.Database || [];
  const dbByLhid = new Map();
  let dbTotalCarpableArea = 0;
  for (const r of dbRows) {
    dbTotalCarpableArea += parseNumericValue(r.carpable) || 0;
    const rawKey = String(r.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(r.lhid).toLowerCase();
    if (cleanKey && !dbByLhid.has(cleanKey)) {
      dbByLhid.set(cleanKey, r);
    }
    if (rawKey && !dbByLhid.has(rawKey)) {
      dbByLhid.set(rawKey, r);
    }
  }
  return { dbRows, dbByLhid, dbTotalCarpableArea };
}

function insertLinkedColsAfterLhid(baseCols) {
  if (!Array.isArray(baseCols)) return [...LINKED_DB_TABLE_COLUMNS];
  const lhidIdx = baseCols.findIndex((c) => c && c.key === 'lhid');
  if (lhidIdx < 0) return [...LINKED_DB_TABLE_COLUMNS, ...baseCols];
  return [
    ...baseCols.slice(0, lhidIdx + 1),
    ...LINKED_DB_TABLE_COLUMNS,
    ...baseCols.slice(lhidIdx + 1)
  ];
}

function getOptoolTableColumns(schemas, tabName) {
  let rawCols = schemas?.optoolTabs?.[tabName];
  if (!Array.isArray(rawCols) && DEFAULT_OPTOOL_SCHEMAS[tabName]) {
    rawCols = DEFAULT_OPTOOL_SCHEMAS[tabName];
  } else if (!Array.isArray(rawCols) && tabName === 'CF(DOC)') {
    rawCols = DEFAULT_OPTOOL_CF_SCHEMA;
  } else if (!Array.isArray(rawCols)) {
    rawCols = [];
  }
  let previewKeys = schemas?.optoolPreviewCols?.[tabName];
  if ((!Array.isArray(previewKeys) || previewKeys.length === 0) && DEFAULT_OPTOOL_PREVIEW_KEYS[tabName]) {
    previewKeys = DEFAULT_OPTOOL_PREVIEW_KEYS[tabName];
  } else if ((!Array.isArray(previewKeys) || previewKeys.length === 0) && tabName === 'CF(DOC)') {
    previewKeys = DEFAULT_OPTOOL_CF_PREVIEW_KEYS;
  }
  const rawPreviewCols = Array.isArray(previewKeys)
    ? previewKeys.map((k) => rawCols.find((c) => c && c.key === k)).filter(Boolean)
    : rawCols.slice(0, 10);

  if (!LINKED_DB_TABLE_TABS.has(tabName)) {
    return { cols: rawCols, previewCols: rawPreviewCols };
  }
  return {
    cols: insertLinkedColsAfterLhid(rawCols),
    previewCols: insertLinkedColsAfterLhid(rawPreviewCols)
  };
}

export function getOptoolCellValue(row, col, dbByLhid) {
  if (col?.dbKey) {
    const rawKey = String(row?.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(row?.lhid).toLowerCase();
    const dbRow = (cleanKey && dbByLhid ? dbByLhid.get(cleanKey) : null) || (rawKey && dbByLhid ? dbByLhid.get(rawKey) : null);
    return dbRow?.[col.dbKey] ?? '';
  }
  if (col?.key === 'marpoConcerned') {
    const direct = row?.marpoConcerned;
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return direct;
    }
    const rawKey = String(row?.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(row?.lhid).toLowerCase();
    const dbRow = (cleanKey && dbByLhid ? dbByLhid.get(cleanKey) : null) || (rawKey && dbByLhid ? dbByLhid.get(rawKey) : null);
    return dbRow?.marpoConcerned ?? '';
  }
  if (col?.key === 'lhid') {
    return formatLhidDisplay(row?.[col.key]);
  }
  if (['targetYear', 'year', 'pipelineYear', 'reportYear'].includes(col?.key)) {
    const direct = row?.[col.key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return formatYearDisplay(direct);
    }
    const rawKey = String(row?.lhid || '').trim().toLowerCase();
    const cleanKey = formatLhidDisplay(row?.lhid).toLowerCase();
    const dbRow = (cleanKey && dbByLhid ? dbByLhid.get(cleanKey) : null) || (rawKey && dbByLhid ? dbByLhid.get(rawKey) : null);
    const dbYr = dbRow?.year ?? dbRow?.targetYear ?? '';
    return formatYearDisplay(dbYr);
  }
  if (isReportedMonthKey(col?.key)) {
    const direct = row?.[col.key];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '') {
      return formatReportedMonthWord(direct) || String(direct);
    }
    return '';
  }
  return row?.[col?.key] ?? '';
}

function filterOptoolRows(rows, ctx, skipColKey = null, dbByLhidOverride = null) {
  const {
    state,
    analytics = ctx.analytics || ctx.state?.analytics || {},
    schemas,
    activeOptoolTab,
    searchTerm,
    optoolTargetFilter = 'ALL',
    optoolColFilters = {},
    filters
  } = ctx;

  const tabNames = Object.keys(schemas?.optoolTabs || {});
  if (tabNames.length === 0) {
    if (activeOptoolTab) {
      tabNames.push(activeOptoolTab);
    } else {
      tabNames.push('CF(DOC)');
    }
  }
  const currentTab = tabNames.includes(activeOptoolTab) ? activeOptoolTab : (activeOptoolTab || tabNames[0] || 'CF(DOC)');
  const { cols } = getOptoolTableColumns(schemas, currentTab);
  const colByKey = new Map(cols.map((c) => [c.key, c]));
  const dbByLhid = dbByLhidOverride || buildDbByLhidMap(state).dbByLhid;
  const includeLinkedSearch = LINKED_DB_TABLE_TABS.has(currentTab);
  const activeColEntries = Object.entries(optoolColFilters || {}).filter(
    ([key, val]) => key !== skipColKey && normalizeFilterSpec(val).value !== ''
  );

  const q = (searchTerm || '').trim().toLowerCase();
  const targetFilter = String(optoolTargetFilter || 'ALL');
  const codeMap = {
    BIL: 'biliran',
    ESA: 'eastern samar',
    LEY: 'leyte',
    NSA: 'northern samar',
    SAM: 'samar',
    SLE: 'southern leyte'
  };

  return rows
    .map((row, idx) => ({ row, idx }))
    .filter(({ row }) => {
      const activeFilterProv = (filters && filters.province) || 'ALL';
      if (activeFilterProv !== 'ALL' && row.province !== undefined && row.province !== '') {
        const provText = String(row.province).toLowerCase();
        const target = codeMap[activeFilterProv];
        if (activeFilterProv === 'LEY' && provText.includes('southern')) return false;
        if (activeFilterProv === 'SAM' && (provText.includes('eastern') || provText.includes('northern'))) return false;
        if (target && !provText.includes(target)) return false;
      }
      if (currentTab === 'Database' && targetFilter !== 'ALL') {
        const rowTarget = String(row.milestoneTarget || '').trim();
        if (targetFilter === 'ASSIGNED' && !rowTarget) return false;
        if (targetFilter === 'UNASSIGNED' && rowTarget) return false;
        if (
          targetFilter !== 'ASSIGNED' &&
          targetFilter !== 'UNASSIGNED'
        ) {
          const normFilter = targetFilter.toLowerCase();
          const normRow = rowTarget.toLowerCase();
          const isMatch = normRow === normFilter ||
            ((normFilter === 'land valuation' || normFilter === 'mov') && (normRow === 'land valuation' || normRow === 'mov'));
          if (!isMatch) return false;
        }
      }
      if (currentTab === 'CF(DOC)') {
        const cfSurveyFilter = String(ctx.cfSurveyFilter || 'ALL');
        if (cfSurveyFilter !== 'ALL') {
          const req = String(row.surveyRequirement || row['LHs (Needing/Not Needing Survey)'] || '').trim().toLowerCase();
          const filterNorm = cfSurveyFilter.toLowerCase();
          if (filterNorm.includes('not needing')) {
            if (!req.includes('not needing')) return false;
          } else if (filterNorm.includes('needing')) {
            if (!req.includes('needing') || req.includes('not needing')) return false;
          }
        }
      }
      for (const [colKey, filterSpec] of activeColEntries) {
        const col = colByKey.get(colKey);
        const cellVal = getOptoolCellValue(row, col, dbByLhid);
        if (!matchesColumnFilter(cellVal, filterSpec, col?.type)) {
          return false;
        }
      }
      if (q) {
        let hay = Object.values(row).join(' ');
        if (includeLinkedSearch) {
          const lhidKey = String(row.lhid || '').trim().toLowerCase();
          const dbRow = lhidKey ? dbByLhid.get(lhidKey) : null;
          if (dbRow) {
            hay +=
              ' ' +
              LINKED_DB_PROFILE_FIELDS.map((f) => dbRow[f.key] ?? '').join(' ');
          }
        }
        if (!hay.toLowerCase().includes(q)) return false;
      }
      return true;
    });
}

export function getColumnFilterValues(ctx, colKey) {
  const { state, schemas, activeOptoolTab } = ctx;
  const tabNames = Object.keys(schemas?.optoolTabs || {});
  if (tabNames.length === 0) {
    if (activeOptoolTab) {
      tabNames.push(activeOptoolTab);
    } else {
      tabNames.push('CF(DOC)');
    }
  }
  const currentTab = tabNames.includes(activeOptoolTab) ? activeOptoolTab : (activeOptoolTab || tabNames[0] || 'CF(DOC)');
  const { cols } = getOptoolTableColumns(schemas, currentTab);
  const col = cols.find((c) => c.key === colKey);
  const allRows = state?.optool?.[currentTab] || [];
  const { dbByLhid } = buildDbByLhidMap(state);
  const matching = filterOptoolRows(allRows, ctx, colKey, dbByLhid);

  const counts = new Map();
  let blankCount = 0;
  for (const { row } of matching) {
    const rawCell = getOptoolCellValue(row, col, dbByLhid);
    if (col?.type === 'checkbox') {
      if (isChecklistChecked(rawCell)) {
        counts.set('Checked', (counts.get('Checked') || 0) + 1);
      } else {
        blankCount++;
      }
      continue;
    }
    const val = String(rawCell ?? '').trim();
    if (!val) {
      blankCount++;
    } else {
      counts.set(val, (counts.get(val) || 0) + 1);
    }
  }

  const values = Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true, sensitivity: 'base' }))
    .map(([value, count]) => ({ value, count }));

  return { col, blankCount, totalRows: matching.length, values };
}

export function buildOptoolViewModel(ctx) {
  const {
    state,
    analytics = ctx.analytics || ctx.state?.analytics || {},
    schemas,
    activeOptoolTab,
    searchTerm,
    optoolTargetFilter = 'ALL',
    optoolColFilters = {},
    optoolPage = 1,
    optoolPageSize = 50,
    optoolColMode = 'preview',
    optoolColPage = 1
  } = ctx;

  const tabNames = Object.keys(schemas?.optoolTabs || {});
  if (tabNames.length === 0) {
    if (activeOptoolTab) {
      tabNames.push(activeOptoolTab);
    } else {
      tabNames.push('CF(DOC)');
    }
  }
  const currentTab = tabNames.includes(activeOptoolTab) ? activeOptoolTab : (activeOptoolTab || tabNames[0] || 'CF(DOC)');
  const { cols, previewCols } = getOptoolTableColumns(schemas, currentTab);
  const rawAllRows = state?.optool?.[currentTab] || [];
  const seenOptoolKeys = new Set();
  const allRows = [];
  for (const r of rawAllRows) {
    if (!r || typeof r !== 'object') continue;
    const key = getOptoolRowKey(currentTab, r);
    if (key) {
      if (seenOptoolKeys.has(key)) continue;
      seenOptoolKeys.add(key);
    }
    allRows.push(r);
  }
  const targetTabs = schemas?.milestoneTargetTabs || [
    'CF(DOC)',
    'Survey',
    'Land Valuation',
    'RegistrationDistribution',
    'Installation',
    'Leasehold'
  ];

  const anchorCol = cols[0]?.key === 'lhid' ? cols[0] : null;
  const extraCols = anchorCol ? cols.slice(1) : cols;
  const colPageSize = 7;
  const totalColPages = Math.max(1, Math.ceil(extraCols.length / colPageSize));
  const safeColPage = Math.min(Math.max(1, Number(optoolColPage) || 1), totalColPages);

  let displayCols = previewCols;
  if (optoolColMode === 'all') {
    displayCols = cols;
  } else if (optoolColMode === 'paged') {
    const cStart = (safeColPage - 1) * colPageSize;
    const slice = extraCols.slice(cStart, cStart + colPageSize);
    displayCols = anchorCol ? [anchorCol, ...slice] : slice;
  }

  const activeColEntries = Object.entries(optoolColFilters || {}).filter(
    ([, val]) => normalizeFilterSpec(val).value !== ''
  );

  const { dbRows, dbByLhid, dbTotalCarpableArea } = buildDbByLhidMap(state);
  const q = (searchTerm || '').trim();
  const targetFilter = String(optoolTargetFilter || 'ALL');
  const indexedRows = filterOptoolRows(allRows, ctx, null, dbByLhid);

  // Vertical (row) pagination
  const totalRows = indexedRows.length;
  const isShowAllRows = String(optoolPageSize) === 'ALL';
  const rowPageSize = isShowAllRows ? Math.max(1, totalRows) : Math.max(1, Number(optoolPageSize) || 50);
  const totalRowPages = isShowAllRows ? 1 : Math.max(1, Math.ceil(totalRows / rowPageSize));
  const safeRowPage = Math.min(Math.max(1, Number(optoolPage) || 1), totalRowPages);
  const rowStartIdx = (safeRowPage - 1) * rowPageSize;
  const pagedRows = isShowAllRows ? indexedRows : indexedRows.slice(rowStartIdx, rowStartIdx + rowPageSize);
  const showingFrom = totalRows === 0 ? 0 : rowStartIdx + 1;
  const showingTo = Math.min(totalRows, rowStartIdx + pagedRows.length);

  const showMoreCol = optoolColMode !== 'all' && displayCols.length < cols.length;
  const hiddenColsCount = Math.max(0, cols.length - displayCols.length);
  const totalColSpan = displayCols.length + (showMoreCol ? 1 : 0) + 1;
  const cfSurveyFilter = String(ctx.cfSurveyFilter || 'ALL');
  const hasAnyFilter = activeColEntries.length > 0 || Boolean(q) || targetFilter !== 'ALL' || (currentTab === 'CF(DOC)' && cfSurveyFilter !== 'ALL');
  const isFilteredScope =
    hasAnyFilter || String(ctx.filters?.province || 'ALL') !== 'ALL' || totalRows !== allRows.length;

  const tabAllStats = sumOptoolCarpableMetrics(allRows, dbByLhid, currentTab);
  const filteredRowsOnly = indexedRows.map((entry) => entry.row);
  const tabFilteredStats = sumOptoolCarpableMetrics(filteredRowsOnly, dbByLhid, currentTab);

  // Global Target breakdown: LAD Balance vs Temp. Park
  let scopedDbRows = dbRows;
  const activeFilterProv = (ctx.filters && ctx.filters.province) || 'ALL';
  const codeMap = {
    BIL: 'biliran',
    ESA: 'eastern samar',
    LEY: 'leyte',
    NSA: 'northern samar',
    SAM: 'samar',
    SLE: 'southern leyte'
  };
  if (ctx.provinceScope) {
    scopedDbRows = scopedDbRows.filter((r) => matchProvinceName(r.province, ctx.provinceScope.provinceName));
  } else if (activeFilterProv !== 'ALL') {
    const target = codeMap[activeFilterProv];
    if (target) {
      scopedDbRows = scopedDbRows.filter((r) => {
        const provText = String(r.province || '').toLowerCase();
        if (activeFilterProv === 'LEY' && provText.includes('southern')) return false;
        if (activeFilterProv === 'SAM' && (provText.includes('eastern') || provText.includes('northern'))) return false;
        return provText.includes(target);
      });
    }
  }

  const scopedLadRows = scopedDbRows.filter(isLadBalance);
  const scopedLadLhs = scopedLadRows.length;
  const scopedLadArea = scopedLadRows.reduce((s, r) => s + (parseNumericValue(r.totalArea || r.carpable) || 0), 0);

  const scopedTempRows = scopedDbRows.filter(isTempPark);
  const scopedTempLhs = scopedTempRows.length;
  const scopedTempArea = scopedTempRows.reduce((s, r) => s + (parseNumericValue(r.totalArea || r.carpable) || 0), 0);

  const scopedDbCarpableArea = scopedDbRows.reduce((s, r) => s + (parseNumericValue(r.totalArea || r.carpable) || 0), 0);

  let filteredLadLhs = scopedLadLhs;
  let filteredLadArea = scopedLadArea;
  let filteredTempLhs = scopedTempLhs;
  let filteredTempArea = scopedTempArea;

  if (currentTab === 'Database') {
    const dbLadRowsFiltered = filteredRowsOnly.filter(isLadBalance);
    filteredLadLhs = dbLadRowsFiltered.length;
    filteredLadArea = dbLadRowsFiltered.reduce((s, r) => s + (parseNumericValue(r.totalArea || r.carpable) || 0), 0);

    const dbTempRowsFiltered = filteredRowsOnly.filter(isTempPark);
    filteredTempLhs = dbTempRowsFiltered.length;
    filteredTempArea = dbTempRowsFiltered.reduce((s, r) => s + (parseNumericValue(r.totalArea || r.carpable) || 0), 0);
  }

  let scopeBadgeText = 'Region VIII';
  if (ctx.provinceScope) {
    scopeBadgeText = ctx.provinceScope.provinceName;
  } else if (activeFilterProv !== 'ALL') {
    const reg = (schemas.registry || []).find((p) => p.code === activeFilterProv);
    scopeBadgeText = reg?.provinceName || activeFilterProv;
  }

  let dbFilteredAssignedCount = 0;
  const dbTargetStats = {};
  for (const t of targetTabs) {
    dbTargetStats[t] = { lhs: 0, carpableArea: 0 };
  }
  if (currentTab === 'Database') {
    for (const row of filteredRowsOnly) {
      if (String(row.milestoneTarget || '').trim() !== '') {
        dbFilteredAssignedCount++;
      }
    }
    const targetScopedRows = filterOptoolRows(allRows, { ...ctx, optoolTargetFilter: 'ALL' }, 'milestoneTarget', dbByLhid);
    const targetLookup = new Map(targetTabs.map((t) => [t.toLowerCase(), t]));
    targetLookup.set('mov', targetTabs.find((t) => t.toLowerCase() === 'land valuation') || 'Land Valuation');
    for (const { row } of targetScopedRows) {
      const canonical = targetLookup.get(String(row.milestoneTarget || '').trim().toLowerCase());
      if (canonical) {
        dbTargetStats[canonical].lhs++;
        dbTargetStats[canonical].carpableArea += Number(row.totalArea || row.carpable) || 0;
      }
    }
  }

  return {
    tabNames,
    currentTab,
    cols,
    previewCols,
    displayCols,
    dbByLhid,
    targetTabs,
    targetFilter,
    cfSurveyFilter,
    optoolColFilters: optoolColFilters || {},
    hasAnyFilter,
    isFilteredScope,
    dbAllRowsCount: dbRows.length,
    dbTotalCarpableArea,
    scopedDbRowsCount: scopedDbRows.length,
    scopedDbCarpableArea,
    scopedLadLhs,
    scopedLadArea,
    scopedTempLhs,
    scopedTempArea,
    filteredLadLhs,
    filteredLadArea,
    filteredTempLhs,
    filteredTempArea,
    scopeBadgeText,
    dbFilteredAssignedCount,
    dbTargetStats,
    tabAllStats,
    tabFilteredStats,
    indexedRows,
    pagedRows,
    totalRows,
    isShowAllRows,
    optoolPageSize,
    totalRowPages,
    safeRowPage,
    showingFrom,
    showingTo,
    pageButtons: buildPageList(safeRowPage, totalRowPages),
    optoolColMode,
    safeColPage,
    totalColPages,
    showMoreCol,
    hiddenColsCount,
    totalColSpan
  };
}

function sumOptoolCarpableMetrics(rows, dbByLhid, currentTab) {
  const isDb = currentTab === 'Database';
  const seenLhids = new Set();
  let carpableArea = 0;
  let matchedCount = 0;
  let totalArbs = 0;
  let totalTitles = 0;
  let totalCompensation = 0;

  for (const row of rows) {
    if (isDb) {
      carpableArea += parseNumericValue(row.totalArea || row.carpable) || 0;
    } else {
      const lhidKey = String(row.lhid || '').trim().toLowerCase();
      const dbRow = lhidKey ? dbByLhid.get(lhidKey) : null;
      if (dbRow) matchedCount++;
      if (!lhidKey || !seenLhids.has(lhidKey)) {
        if (lhidKey) seenLhids.add(lhidKey);
        if (dbRow) carpableArea += parseNumericValue(dbRow.totalArea || dbRow.carpable || row.totalArea || row.areaHas || 0) || 0;
        else carpableArea += parseNumericValue(row.totalArea || row.areaHas || row.areaHas1 || row.areaHas2 || row.carpable || 0) || 0;
      }
      totalArbs += parseNumericValue(row.noOfArbs) || 0;
      totalTitles += parseNumericValue(row.noOfTitles) || 0;
      totalCompensation += parseNumericValue(row.compensationAmount) || 0;
    }
  }

  return {
    count: rows.length,
    carpableArea,
    matchedCount,
    totalArbs,
    totalTitles,
    totalCompensation
  };
}

const TARGET_CARD_META = {
  'CF(DOC)': { label: 'CF(DOC)', variantClass: 'highlight' },
  Survey: { label: 'Survey', variantClass: 'blue' },
  'Land Valuation': { label: 'Land Valuation', variantClass: 'amber' },
  MOV: { label: 'Land Valuation', variantClass: 'amber' },
  RegistrationDistribution: { label: 'Registration / Distribution', variantClass: 'highlight' },
  Installation: { label: 'Installation', variantClass: 'highlight' },
  Leasehold: { label: 'Leasehold', variantClass: 'highlight' }
};

function renderOptoolKpiCardsHtml(vm) {
  const {
    currentTab,
    totalRows,
    dbAllRowsCount,
    dbTotalCarpableArea,
    dbFilteredAssignedCount,
    dbTargetStats,
    tabAllStats,
    tabFilteredStats,
    targetTabs,
    targetFilter,
    isFilteredScope,
    scopedDbRowsCount,
    scopedDbCarpableArea,
    scopedLadLhs,
    scopedLadArea,
    scopedTempLhs,
    scopedTempArea,
    filteredLadLhs,
    filteredLadArea,
    filteredTempLhs,
    filteredTempArea,
    scopeBadgeText
  } = vm;

  if (currentTab !== 'Database') {
    const meta = TARGET_CARD_META[currentTab] || { label: currentTab, variantClass: 'highlight' };
    const pctTabLhs = tabAllStats.count > 0 ? ((totalRows / tabAllStats.count) * 100).toFixed(1) : '0.0';
    const pctTabArea =
      tabAllStats.carpableArea > 0
        ? ((tabFilteredStats.carpableArea / tabAllStats.carpableArea) * 100).toFixed(1)
        : '0.0';
    const pctDbLhs = dbAllRowsCount > 0 ? ((totalRows / dbAllRowsCount) * 100).toFixed(1) : '0.0';
    const pctDbArea =
      dbTotalCarpableArea > 0 ? ((tabFilteredStats.carpableArea / dbTotalCarpableArea) * 100).toFixed(1) : '0.0';

    let lhsMeta = isFilteredScope ? `Filtered ${meta.label} landholdings` : `Active records in ${meta.label} tab`;
    if (currentTab === 'MOV') {
      lhsMeta = `Total Compensation: PHP ${tabFilteredStats.totalCompensation.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;
    } else if (currentTab === 'RegistrationDistribution' || currentTab === 'Installation') {
      lhsMeta = `${tabFilteredStats.totalArbs.toLocaleString()} ARBs • ${tabFilteredStats.totalTitles.toLocaleString()} Titles`;
    }

    return `
      <section class="kpi-grid kpi-grid-2">
        <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">${esc(meta.label)} — Total LHs</span>
            <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${totalRows.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Share</span>
              <span class="cf-kpi-val">${isFilteredScope ? `${pctTabLhs}%` : `${pctDbLhs}%`}</span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub">${lhsMeta}</div>
        </div>
        <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">${esc(meta.label)} — Area (CARPable)</span>
            <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(tabFilteredStats.carpableArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Share</span>
              <span class="cf-kpi-val">${isFilteredScope ? `${pctTabArea}%` : `${pctDbArea}%`}</span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub">CARPable matched from Database by LHID (${tabFilteredStats.matchedCount}/${tabFilteredStats.count} row(s))</div>
        </div>
      </section>

      <!-- Companion Global Target Breakdown (LAD Balance vs Temp. Park) -->
      <section class="kpi-grid kpi-grid-2" style="margin-top: 10px;" aria-label="Global Target Breakdown">
        <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Global Target (LAD Balance)</span>
            <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${scopedLadLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(scopedLadArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub">Active LAD Balance target for ${esc(scopeBadgeText || 'Region VIII')}</div>
        </div>
        <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
          <div class="cf-kpi-header">
            <span class="cf-kpi-title">Temp. Park</span>
            <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
          </div>
          <div class="cf-kpi-body">
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">LHs</span>
              <span class="cf-kpi-val">${scopedTempLhs.toLocaleString()}</span>
            </div>
            <div class="cf-kpi-stat">
              <span class="cf-kpi-label">Area</span>
              <span class="cf-kpi-val area">${fmtArea(scopedTempArea)}<span class="cf-kpi-unit">HAS</span></span>
            </div>
          </div>
          <div class="cf-kpi-meta-sub">Temporarily parked parcels in Database</div>
        </div>
      </section>
    `;
  }

  const pctLhs = (scopedDbRowsCount || dbAllRowsCount) > 0
    ? ((totalRows / (scopedDbRowsCount || dbAllRowsCount)) * 100).toFixed(1)
    : '0.0';
  const pctArea =
    (scopedDbCarpableArea || dbTotalCarpableArea) > 0
      ? ((tabFilteredStats.carpableArea / (scopedDbCarpableArea || dbTotalCarpableArea)) * 100).toFixed(1)
      : '0.0';

  const ladLhsToDisplay = isFilteredScope ? filteredLadLhs : scopedLadLhs;
  const ladAreaToDisplay = isFilteredScope ? filteredLadArea : scopedLadArea;
  const tempLhsToDisplay = isFilteredScope ? filteredTempLhs : scopedTempLhs;
  const tempAreaToDisplay = isFilteredScope ? filteredTempArea : scopedTempArea;

  const summaryRowHtml = `
    <section class="kpi-grid kpi-grid-3" aria-label="Global Target Breakdown">
      <!-- Card 1: Global Target (LAD Balance) -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Global Target (LAD Balance)</span>
          <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${ladLhsToDisplay.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(ladAreaToDisplay)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          ${isFilteredScope
      ? `of ${scopedLadLhs.toLocaleString()} LAD Balance LHs (${scopedLadLhs > 0 ? ((ladLhsToDisplay / scopedLadLhs) * 100).toFixed(1) : '0.0'}%)`
      : `Active LAD Balance landholdings (${scopedDbRowsCount > 0 ? ((ladLhsToDisplay / scopedDbRowsCount) * 100).toFixed(1) : '0.0'}% of Database)`}
        </div>
      </div>

      <!-- Card 2: Temp. Park -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Temp. Park</span>
          <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${tempLhsToDisplay.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(tempAreaToDisplay)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          ${isFilteredScope
      ? `of ${scopedTempLhs.toLocaleString()} Temp. Park LHs (${scopedTempLhs > 0 ? ((tempLhsToDisplay / scopedTempLhs) * 100).toFixed(1) : '0.0'}%)`
      : `Temporarily parked landholdings (${scopedDbRowsCount > 0 ? ((tempLhsToDisplay / scopedDbRowsCount) * 100).toFixed(1) : '0.0'}% of Database)`}
        </div>
      </div>

      <!-- Card 3: Total Database (All Records) -->
      <div class="cf-kpi-card cf-kpi-card-sm kpi-card">
        <div class="cf-kpi-header">
          <span class="cf-kpi-title">Total Database (All Records)</span>
          <span class="cf-kpi-badge">${esc(scopeBadgeText || 'Region VIII')}</span>
        </div>
        <div class="cf-kpi-body">
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">LHs</span>
            <span class="cf-kpi-val">${totalRows.toLocaleString()}</span>
          </div>
          <div class="cf-kpi-stat">
            <span class="cf-kpi-label">Area</span>
            <span class="cf-kpi-val area">${fmtArea(tabFilteredStats.carpableArea)}<span class="cf-kpi-unit">HAS</span></span>
          </div>
        </div>
        <div class="cf-kpi-meta-sub">
          ${isFilteredScope
      ? `of ${(scopedDbRowsCount || dbAllRowsCount).toLocaleString()} total LHs (${pctLhs}%)`
      : `${dbFilteredAssignedCount.toLocaleString()} assigned to Milestone Target`}
        </div>
      </div>
    </section>
  `;

  const targetsRowHtml = `
    <section class="kpi-targets-section" aria-labelledby="kpi-targets-heading">
      <div class="kpi-section-header">
        <h3 id="kpi-targets-heading" class="kpi-section-title">Target per Milestone</h3>
        <span class="kpi-section-hint">${targetFilter ? `Filtered: ${esc((TARGET_CARD_META[targetFilter] || { label: targetFilter }).label)} • Click active card to clear` : 'Click a card to filter Database by Target'}</span>
      </div>
      <div class="kpi-grid kpi-grid-targets" aria-label="Milestone Target summary cards">
        ${targetTabs
      .map((t) => {
        const stat = dbTargetStats[t] || { lhs: 0, carpableArea: 0 };
        const meta = TARGET_CARD_META[t] || { label: t, variantClass: 'highlight' };
        const isSelected = targetFilter.toLowerCase() === t.toLowerCase();
        return `
              <button
                type="button"
                class="cf-kpi-card cf-kpi-card-sm kpi-card kpi-target-card ${isSelected ? 'active-target-card' : ''}"
                data-kpi-target="${esc(t)}"
                title="${isSelected ? `Showing ${meta.label} — click to clear target filter` : `Filter Database by ${meta.label}`}"
              >
                <div class="cf-kpi-header">
                  <span class="cf-kpi-title">${esc(meta.label)}</span>
                  ${isSelected ? '<span class="cf-kpi-badge">FILTERED</span>' : ''}
                </div>
                <div class="cf-kpi-body">
                  <div class="cf-kpi-stat">
                    <span class="cf-kpi-label">LHs</span>
                    <span class="cf-kpi-val">${stat.lhs.toLocaleString()}</span>
                  </div>
                  <div class="cf-kpi-stat">
                    <span class="cf-kpi-label">Area</span>
                    <span class="cf-kpi-val area">${fmtArea(stat.carpableArea)}<span class="cf-kpi-unit">HAS</span></span>
                  </div>
                </div>
                <div class="cf-kpi-meta-sub">${isSelected ? 'Active filter (click to clear)' : 'Target CARPable • Click to filter'}</div>
              </button>
            `;
      })
      .join('')}
      </div>
    </section>
  `;

  return `${summaryRowHtml}${targetsRowHtml}`;
}

function renderOptoolBodyRowsHtml(vm) {
  const { currentTab, pagedRows, displayCols, targetTabs, showMoreCol, hiddenColsCount, totalColSpan, dbByLhid } = vm;
  if (pagedRows.length === 0) {
    return `<tr><td colspan="${totalColSpan}" style="text-align:center;padding:28px;color:var(--text-muted)">No matching rows in <strong>${esc(currentTab)}</strong>. Adjust filters or click <strong>+ Add ${esc(currentTab)} Row</strong>.</td></tr>`;
  }
  return pagedRows
    .map(({ row, idx }) => {
      const rowLhidClean = formatLhidDisplay(row.lhid);
      return `
        <tr>
          ${displayCols
          .map((c) => {
            let val = getOptoolCellValue(row, c, dbByLhid);
            const linkedCls = c.linkedFromDb ? 'cell-linked-db' : '';
            if (c.key === 'lhid' && val) {
              const displayLhid = formatLhidDisplay(val);
              return `<td><button type="button" class="link-btn" data-lhid="${esc(displayLhid)}">${esc(displayLhid)}</button></td>`;
            }
            if (c.key === 'pdfFile' || c.key === 'transmittalSrPdf' || c.type === 'pdfFile') {
              const isPdfAttached = val && typeof val === 'string' && (val.startsWith('http') || val.startsWith('/api/pdf/') || val.startsWith('/uploads/') || val.startsWith('data:application/pdf') || val.toLowerCase().endsWith('.pdf'));
              if (isPdfAttached) {
                return `<td style="white-space:nowrap">
                    <div style="display:inline-flex;gap:4px;align-items:center;">
                      <a href="${esc(normalizePdfUrl(val))}" target="_blank" rel="noopener noreferrer" class="badge badge-success pdf-link" style="text-decoration:none;display:inline-flex;align-items:center;gap:3px;padding:3px 8px;font-weight:600;" title="${esc(val)}"><span style="font-size:12px;">📄</span> View PDF</a>
                      <button type="button" class="btn btn-secondary btn-xs btn-upload-pdf" data-upload-pdf-tab="${esc(currentTab)}" data-upload-pdf-col="${esc(c.key)}" data-upload-pdf-idx="${idx}" data-upload-pdf-lhid="${esc(rowLhidClean || '')}" data-upload-pdf-province="${esc(row.province || '')}" title="Replace or re-upload PDF" style="padding:2px 6px;font-size:11px;">⬆</button>
                    </div>
                  </td>`;
              }
              const isMarkedYes = val === 'Yes' || val === true || val === 'true';
              return `<td style="white-space:nowrap">
                  <div style="display:inline-flex;gap:4px;align-items:center;">
                    ${isMarkedYes ? `<span class="badge badge-blue" style="font-size:10px;padding:2px 5px;" title="Marked in checklist">✔ Marked</span>` : ''}
                    <button type="button" class="btn btn-primary btn-xs btn-upload-pdf" data-upload-pdf-tab="${esc(currentTab)}" data-upload-pdf-col="${esc(c.key)}" data-upload-pdf-idx="${idx}" data-upload-pdf-lhid="${esc(rowLhidClean || '')}" data-upload-pdf-province="${esc(row.province || '')}" style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;font-size:11px;font-weight:600;"><span>📎</span> Upload PDF</button>
                  </div>
                </td>`;
            }
            if (c.type === 'checkbox') {
              const checked = isChecklistChecked(val);
              return `<td class="cell-check"><input type="checkbox" class="table-check-input" data-optool-check-idx="${idx}" data-optool-check-key="${esc(
                c.key
              )}" ${checked ? 'checked' : ''} aria-label="${esc(c.label)} for ${esc(
                rowLhidClean || `row ${idx + 1}`
              )}" title="${esc(c.label)}: ${checked ? 'Checked' : 'Unchecked'}" /></td>`;
            }
            if (
              c.type === 'select' &&
              Array.isArray(c.options) &&
              !(currentTab === 'Database' && c.key === 'milestoneTarget')
            ) {
              const isMonth = isReportedMonthKey(c.key);
              if (isMonth && val) {
                const wordVal = formatReportedMonthWord(val);
                if (wordVal) val = wordVal;
              }
              const opts = isMonth ? getReportedMonthOptions() : [...c.options];
              if (val && !opts.includes(val)) opts.push(val);
              return `<td><select class="table-cell-select ${val ? 'has-value' : ''}" data-optool-select-idx="${idx}" data-optool-select-key="${esc(
                c.key
              )}" aria-label="${esc(c.label)} for ${esc(rowLhidClean || `row ${idx + 1}`)}"><option value="">-- Select --</option>${opts
                .map((opt) => `<option value="${esc(opt)}" ${val === opt ? 'selected' : ''}>${esc(opt)}</option>`)
                .join('')}</select></td>`;
            }
            if (c.type === 'decimal' && val !== '') {
              return `<td class="${linkedCls ? `${linkedCls} ` : ''}mono num">${fmtArea(val)}</td>`;
            }
            return `<td${linkedCls ? ` class="${linkedCls}"` : ''}>${esc(val || '—')}</td>`;
          })
          .join('')}
          ${showMoreCol
          ? `<td><span class="badge badge-gray">+${hiddenColsCount} cols</span></td>`
          : ''
        }
          <td class="center col-actions-sticky" style="white-space:nowrap">
            <button class="btn btn-secondary btn-sm" data-edit-optool="${idx}">Edit / View All</button>
            <button class="btn btn-danger btn-sm" data-del-optool="${idx}">Delete</button>
          </td>
        </tr>
      `;
    })
    .join('');
}

function renderOptoolPaginationHtml(vm) {
  const {
    showingFrom,
    showingTo,
    totalRows,
    optoolPageSize,
    isShowAllRows,
    optoolColMode,
    safeColPage,
    totalColPages,
    pageButtons,
    safeRowPage,
    totalRowPages
  } = vm;
  return `
    <div class="pagination-group">
      <span class="num" style="color:var(--text-muted)">
        Showing <strong>${showingFrom.toLocaleString()}–${showingTo.toLocaleString()}</strong> of <strong>${totalRows.toLocaleString()}</strong>
      </span>
      <label for="optool-page-size" style="color:var(--text-muted);margin-left:6px">Rows:</label>
      <select id="optool-page-size" class="toolbar-select" style="height:28px;font-size:12px" aria-label="Rows per page">
        <option value="25" ${String(optoolPageSize) === '25' ? 'selected' : ''}>25</option>
        <option value="50" ${String(optoolPageSize) === '50' ? 'selected' : ''}>50</option>
        <option value="100" ${String(optoolPageSize) === '100' ? 'selected' : ''}>100</option>
        <option value="250" ${String(optoolPageSize) === '250' ? 'selected' : ''}>250</option>
        <option value="ALL" ${isShowAllRows ? 'selected' : ''}>All</option>
      </select>
      <button type="button" class="page-btn" data-hscroll="-360" title="Scroll table left">◀ Left</button>
      <button type="button" class="page-btn" data-hscroll="360" title="Scroll table right">Right ▶</button>
      ${optoolColMode === 'paged'
      ? `
        <span class="page-ellipsis">|</span>
        <button type="button" class="page-btn" data-optool-col-page="${safeColPage - 1}" ${safeColPage <= 1 ? 'disabled' : ''}>◀ Cols</button>
        <span class="num" style="font-weight:600">Cols ${safeColPage}/${totalColPages}</span>
        <button type="button" class="page-btn" data-optool-col-page="${safeColPage + 1}" ${safeColPage >= totalColPages ? 'disabled' : ''}>Cols ▶</button>
      `
      : ''
    }
    </div>

    <div class="pagination-group" aria-label="Row pagination">
      <button type="button" class="page-btn" data-optool-page="1" ${safeRowPage <= 1 ? 'disabled' : ''} title="First page">⟪</button>
      <button type="button" class="page-btn" data-optool-page="${safeRowPage - 1}" ${safeRowPage <= 1 ? 'disabled' : ''}>‹ Prev</button>
      ${pageButtons
      .map((p) =>
        p === '...'
          ? '<span class="page-ellipsis">…</span>'
          : `<button type="button" class="page-btn ${p === safeRowPage ? 'active' : ''}" data-optool-page="${p}">${p}</button>`
      )
      .join('')}
      <button type="button" class="page-btn" data-optool-page="${safeRowPage + 1}" ${safeRowPage >= totalRowPages ? 'disabled' : ''}>Next ›</button>
      <button type="button" class="page-btn" data-optool-page="${totalRowPages}" ${safeRowPage >= totalRowPages ? 'disabled' : ''} title="Last page">⟫</button>
    </div>
  `;
}

export function renderOptoolPartial(ctx) {
  const vm = buildOptoolViewModel(ctx);
  return {
    kpiCardsHtml: renderOptoolKpiCardsHtml(vm),
    tbodyHtml: renderOptoolBodyRowsHtml(vm),
    paginationHtml: renderOptoolPaginationHtml(vm),
    badgeText: `${vm.indexedRows.length} row(s) • ${vm.displayCols.length}/${vm.cols.length} cols`,
    hasAnyFilter: vm.hasAnyFilter
  };
}

export function renderOptoolTablePanelHtml(ctx, options = {}) {
  const vm = options.vm || buildOptoolViewModel(ctx);
  const {
    tabNames,
    currentTab,
    cols,
    previewCols,
    displayCols,
    targetTabs,
    targetFilter,
    cfSurveyFilter = 'ALL',
    optoolColFilters,
    hasAnyFilter,
    indexedRows,
    optoolColMode,
    showMoreCol
  } = vm;
  const { state } = ctx;
  const searchTerm = ctx.searchTerm || ctx.optoolSearch || '';
  const hasGroupHeader = currentTab === 'Survey';
  const groupSpans = hasGroupHeader ? buildOptoolGroupSpans(displayCols, showMoreCol) : [];
  const showTabStrip = options.showTabStrip !== false;
  const panelId = options.panelId || 'panel-optool';
  const panelTitle = options.panelTitle || `${currentTab} Operational Support List`;
  const panelSubtitle = options.panelSubtitle || `Active records in ${currentTab} worksheet • Live synchronization with Provincial Google Sheets`;

  return `
    <div class="panel" id="${esc(panelId)}">
      ${showTabStrip
      ? `
      <div class="tab-strip">
        ${tabNames
        .map(
          (t) => `
          <button type="button" class="tab-btn ${t === currentTab ? 'active' : ''}" data-optool-tab="${esc(t)}">
            <span>${esc(t)}</span>
            <span class="tab-count">${t === currentTab ? (vm.totalRows ?? (state?.optool?.[t] || []).length) : (state?.optool?.[t] || []).length}</span>
          </button>
        `
        )
        .join('')}
      </div>
      `
      : `
      <div class="panel-header nep-panel-header" style="padding:12px 16px;background:#ffffff;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:32px;height:32px;border-radius:6px;background:#0f4d2a;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;">
            📄
          </div>
          <div>
            <h3 class="panel-title" style="margin:0;font-size:15px;font-weight:800;color:#0f4d2a;letter-spacing:-0.01em;">
              ${esc(panelTitle)}
            </h3>
            <p class="panel-subtitle" style="margin:2px 0 0;font-size:12px;color:var(--text-muted);">
              ${esc(panelSubtitle)}
            </p>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="badge badge-green" style="font-size:11px;padding:3px 8px;">
            ${vm.totalRows ?? (state?.optool?.[currentTab] || []).length} Active Records in ${esc(currentTab)}
          </span>
        </div>
      </div>
      `
    }

      <div class="toolbar">
        <div class="toolbar-left">
          <input
            type="search"
            class="search-input"
            id="optool-search"
            placeholder="Search LHID, Title, Landowner, Municipality…"
            value="${esc(searchTerm)}"
          />
          ${currentTab === 'Database'
      ? `
            <select id="optool-target-filter" class="toolbar-select" aria-label="Filter by Milestone Target">
              <option value="ALL" ${targetFilter === 'ALL' ? 'selected' : ''}>All Milestone Targets</option>
              <option value="ASSIGNED" ${targetFilter === 'ASSIGNED' ? 'selected' : ''}>Assigned Only</option>
              <option value="UNASSIGNED" ${targetFilter === 'UNASSIGNED' ? 'selected' : ''}>Unassigned</option>
              ${targetTabs
        .map(
          (t) => `<option value="${esc(t)}" ${targetFilter === t ? 'selected' : ''}>${esc((TARGET_CARD_META[t] || {}).label || t)}</option>`
        )
        .join('')}
            </select>
          `
      : currentTab === 'CF(DOC)'
        ? `
            <select id="optool-cf-survey-filter" class="toolbar-select" aria-label="Filter LHs Needing or Not Needing Survey" title="Filter LHs Needing or Not Needing Survey">
              <option value="ALL" ${cfSurveyFilter === 'ALL' ? 'selected' : ''}>All LHs</option>
              <option value="Needing Survey" ${cfSurveyFilter === 'Needing Survey' ? 'selected' : ''}>Needing Survey</option>
              <option value="Not Needing Survey" ${cfSurveyFilter === 'Not Needing Survey' ? 'selected' : ''}>Not Needing Survey</option>
            </select>
          `
        : ''
    }
          <select id="optool-col-mode" class="toolbar-select" aria-label="Horizontal column mode">
            <option value="preview" ${optoolColMode === 'preview' ? 'selected' : ''}>Key Columns (${previewCols.length})</option>
            <option value="paged" ${optoolColMode === 'paged' ? 'selected' : ''}>Horizontal Col Pages (${cols.length})</option>
            <option value="all" ${optoolColMode === 'all' ? 'selected' : ''}>All Columns (${cols.length})</option>
          </select>
          <span class="badge badge-blue num" id="optool-count-badge">${indexedRows.length} row(s) • ${displayCols.length}/${cols.length} cols</span>
          <button type="button" class="page-btn" id="btn-clear-col-filters" ${hasAnyFilter ? '' : 'disabled'} title="Clear all table filters">
            Clear Filters
          </button>
        </div>
        <div class="toolbar-left">
          <span class="badge badge-success" id="live-sheet-db-badge" style="display:inline-flex;align-items:center;gap:5px;font-size:11px;padding:4px 8px;" title="Connected directly to Google Sheets per province. Auto-sync is active."><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 6px #10b981;"></span> Live Sheet DB</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-sync-provincial-optool" title="Pull &amp; sync ${esc(currentTab)} directly from all Provincial Google Sheets (Biliran, Eastern Samar, Leyte, Northern Samar, Samar, Southern Leyte)">
            🔄 Sync Provincial Sheets
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-optool-export-csv" data-tab="${esc(currentTab)}" title="Export ${esc(currentTab)} Supportlist to CSV">
            ⬇ Export Supportlist
          </button>
          <button class="btn btn-primary btn-sm" id="btn-optool-add">+ Add ${esc(currentTab)} Row</button>
          <button type="button" class="btn btn-secondary btn-sm btn-fullscreen" id="btn-fullscreen-optool" title="Full Screen Table">
            <span class="fs-icon">⛶</span> <span class="fs-label">Full Screen</span>
          </button>
        </div>
      </div>

      <div class="table-wrap table-scroll-xy" id="optool-table-wrap">
        <table id="optool-table"${hasGroupHeader ? ' class="has-col-groups"' : ''}>
          <thead id="optool-thead">
            ${hasGroupHeader
      ? `
            <tr class="optool-head-groups">
              ${groupSpans
        .map((g) => `<th colspan="${g.span}" class="col-group-th ${g.variant}">${esc(g.label)}</th>`)
        .join('')}
              <th rowspan="2" class="center col-actions-sticky optool-actions-rowspan">Actions</th>
            </tr>
            `
      : ''
    }
            <tr class="optool-head-titles">
              ${displayCols
      .map((c) => {
        const spec = optoolColFilters[c.key];
        const label = getColumnFilterLabel(spec, c.type);
        const isActive = label !== 'All';
        return `
                    <th${c.linkedFromDb ? ' class="th-linked-db"' : ''}>
                      <button
                        type="button"
                        class="col-filter-btn ${isActive ? 'active-filter' : ''}"
                        data-col-dropdown="${esc(c.key)}"
                        data-col-label="${esc(c.label)}"
                        data-col-type="${esc(c.type || 'text')}"
                        aria-haspopup="listbox"
                        aria-label="Filter ${esc(c.label)}"
                        title="${isActive ? `${esc(c.label)}: ${esc(label)}` : `Filter ${esc(c.label)}`}${c.linkedFromDb ? ' (Database linked by LHID)' : ''
          }"
                      >
                        <span class="col-filter-col-title">${esc(c.label)}</span>
                        <span class="col-filter-btn-text" ${isActive ? '' : 'hidden'}>${isActive ? esc(label) : ''}</span>
                        <span class="col-filter-caret">▾</span>
                      </button>
                    </th>
                  `;
      })
      .join('')}
              ${showMoreCol ? '<th>More Fields</th>' : ''}
              ${hasGroupHeader ? '' : '<th class="center col-actions-sticky">Actions</th>'}
            </tr>
          </thead>
          <tbody id="optool-tbody">
            ${renderOptoolBodyRowsHtml(vm)}
          </tbody>
        </table>
      </div>

      <div class="pagination-bar" id="optool-pagination-bar">
        ${renderOptoolPaginationHtml(vm)}
      </div>
    </div>
    `;
}

export function renderOptoolView(ctx) {
  const { state } = ctx;
  const activeTab = ctx.view === 'optool' || !ctx.activeOptoolTab ? 'Database' : ctx.activeOptoolTab;
  const vm = buildOptoolViewModel({ ...ctx, activeOptoolTab: activeTab });

  return `
    ${renderEmptyWorkspaceCallout(state)}
    <div class="optool-kpi-stack" id="optool-kpi-cards">${renderOptoolKpiCardsHtml(vm)}</div>
    ${renderOptoolTablePanelHtml(ctx, {
    showTabStrip: false,
    panelTitle: 'Optool Support List(tagging of Target)',
    panelSubtitle: 'Active records in Database worksheet (All Provinces) • Tagging of Milestone Targets • Google Sheets Live Sync',
    vm
  })}
  `;
}

export function generateOptoolSupportListCsv(ctx) {
  const vm = buildOptoolViewModel(ctx);
  const { currentTab, cols, indexedRows, dbByLhid } = vm;

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };

  const headers = cols.map((c) => c.label || c.header || c.key);
  const csvLines = [headers.map(escapeCsv).join(',')];

  indexedRows.forEach(({ row }) => {
    const rowVals = [];
    for (const c of cols) {
      let val = getOptoolCellValue(row, c, dbByLhid);
      if (val === null || val === undefined || val === '—') val = '';
      if (c.type === 'decimal' && val !== '') {
        const num = parseFloat(String(val).replace(/,/g, ''));
        val = !isNaN(num) ? num.toFixed(4) : val;
      }
      if (c.key === 'lhid' && val) {
        val = formatLhidDisplay(val);
      }
      rowVals.push(val);
    }
    csvLines.push(rowVals.map(escapeCsv).join(','));
  });

  const safeTab = currentTab.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `Supportlist_${safeTab}_${new Date().toISOString().slice(0, 10)}.csv`;
  return {
    csvText: csvLines.join('\r\n'),
    filename,
    rowCount: indexedRows.length,
    currentTab
  };
}

export function renderSyncView(ctx) {
  const { state, schemas, gasScript, gasHtml, provinceScope } = ctx;
  const snap = state.liveHubSnapshot || {};
  const nodeStatuses = state.nodeStatuses || {};
  const isScoped = Boolean(provinceScope?.code);

  return `
    <!-- Section 1: Regional Google Sheets Data Source Repository -->
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">1. ${isScoped
      ? `${esc(provinceScope.provinceName)} Google Sheet Node`
      : 'Regional Google Sheets Data Source Repository'
    }</h3>
          <p class="panel-subtitle">${isScoped
      ? `Assigned Provincial Ledger: ${esc(provinceScope.provinceName)} (${esc(provinceScope.code)})`
      : 'Central Aggregator Hub + 6 Provincial Nodes (DAR Region VIII Active Registry)'
    }</p>
        </div>
        <div class="toolbar-left">
          ${isScoped
      ? ''
      : `
                <button class="btn btn-secondary btn-sm" id="btn-sync-probe">Verify Live Hub Connection</button>
                <button class="btn btn-secondary btn-sm" id="btn-sync-pull-hub">Sync &amp; Merge Live Hub Sheet</button>
              `
    }
          <button class="btn btn-primary btn-sm" id="btn-sync-all-nodes">${isScoped
      ? `Sync ${esc(provinceScope.provinceName)} Sheet`
      : 'Sync All 7 Google Sheets'
    }</button>
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Code</th>
              <th>Jurisdiction / Office</th>
              <th>Role</th>
              <th>Google Sheet ID</th>
              <th>Live Status</th>
              <th class="center col-actions-sticky">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${schemas.registry
      .map((node) => {
        const isHub = node.role === 'Central Aggregator';
        const ns = nodeStatuses[node.code];
        let statusBadge = '';
        if (ns) {
          if (ns.status === 'synced') {
            statusBadge = `<span class="badge badge-green">Synced (${ns.importedRows} rows)</span>`;
          } else if (ns.status === 'unauthorized') {
            statusBadge = '<span class="badge badge-amber">401 Restricted (Share Link or GAS)</span>';
          } else {
            statusBadge = '<span class="badge badge-red">Connection Error</span>';
          }
        } else {
          statusBadge = isHub
            ? snap.reachable === true
              ? '<span class="badge badge-green">Public XLSX Reachable</span>'
              : snap.reachable === false
                ? '<span class="badge badge-red">Connection Error</span>'
                : '<span class="badge badge-gray">Not Checked Yet</span>'
            : '<span class="badge badge-amber">DAR Private / GAS ETL Node</span>';
        }

        return `
                  <tr>
                    <td class="mono" style="font-weight:800">${esc(node.code)}</td>
                    <td style="font-weight:600">${esc(node.jurisdiction)}</td>
                    <td>
                      <span class="badge ${isHub ? 'badge-blue' : 'badge-gray'}">${esc(node.role)}</span>
                    </td>
                    <td class="mono" style="font-size:11.5px">${esc(node.spreadsheetId)}</td>
                    <td>${statusBadge}</td>
                    <td class="center col-actions-sticky" style="white-space:nowrap">
                      <button class="btn btn-secondary btn-sm" data-sync-node="${esc(node.spreadsheetId)}" data-sync-label="${esc(node.jurisdiction)}">
                        Test / Pull
                      </button>
                      <a class="btn btn-secondary btn-sm" href="${esc(node.url)}" target="_blank" rel="noopener noreferrer">
                        Open Sheet ↗
                      </a>
                    </td>
                  </tr>
                `;
      })
      .join('')}
          </tbody>
        </table>
      </div>
      ${snap.checkedAt
      ? `
        <div class="panel-body" style="border-top:1px solid var(--border);background:var(--surface-alt)">
          <strong>Last Live Regional Hub Probe (${esc(new Date(snap.checkedAt).toLocaleString())}):</strong>
          ${snap.reachable
        ? `Detected tabs: ${Object.entries(snap.tabRowCounts || {})
          .map(([tab, cnt]) => `<span class="badge badge-blue" style="margin-left:6px">${esc(tab)}: ${cnt} rows</span>`)
          .join('')}`
        : `<span class="badge badge-red">${esc(snap.error)}</span>`
      }
        </div>
      `
      : ''
    }
    </div>

    <!-- Section 2: Workbook Import & GAS Web App Endpoint -->
    <section class="grid-2">
      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Import Provincial / Regional Workbook (.XLSX)</h3>
            <p class="panel-subtitle">Consolidate exported Google Sheets directly into the Hub</p>
          </div>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:12px">
          <p style="margin:0;color:var(--text-muted);font-size:13px">
            Upload any <code>.xlsx</code> export from the Regional Hub or the 6 Provincial Nodes.
            Automatically recognizes <strong>Milestone_Data</strong>, all 6 OPTool tabs
            (<code>Database</code>, <code>CF(DOC)</code>, <code>Survey</code>, <code>MOV</code>, <code>RegistrationDistribution</code>, <code>Installation</code>), and <strong>Leasehold</strong>.
          </p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
            <select id="xlsx-import-mode" class="form-control" style="max-width:240px">
              <option value="merge">Merge / Upsert with Existing Data</option>
              ${isScoped ? '' : '<option value="replace">Replace All Data with Workbook</option>'}
            </select>
            <label class="btn btn-primary btn-sm" style="margin:0">
              Upload .XLSX Workbook
              <input type="file" accept=".xlsx" id="xlsx-file-upload" class="hidden" />
            </label>
          </div>
          ${isScoped
      ? `<p style="margin:0;font-size:12px;color:var(--text-muted)">Imports are automatically filtered to <strong>${esc(
        provinceScope.provinceName
      )} (${esc(provinceScope.code)})</strong> records.</p>`
      : `
                <div style="border-top:1px solid var(--border);padding-top:12px;display:flex;gap:8px;flex-wrap:wrap">
                  <button class="btn btn-secondary btn-sm" id="btn-reset-sample">Restore Sample Staging Data</button>
                  <button class="btn btn-danger btn-sm" id="btn-clear-workspace">Clear to Empty Live Workspace</button>
                </div>
              `
    }
        </div>
      </div>

      ${isScoped
      ? ''
      : `
      <div class="panel">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Google Apps Script (GAS) Two-Way Web App Bridge</h3>
            <p class="panel-subtitle">Connect private provincial &amp; hub sheets for live read/write sync</p>
          </div>
        </div>
        <div class="panel-body" style="display:flex;flex-direction:column;gap:10px">
          <label for="gas-url-input" style="font-size:12px;font-weight:700;color:var(--text-muted)">Deployed GAS Web App URL (<code>/exec</code>)</label>
          <input
            type="url"
            id="gas-url-input"
            class="form-control mono"
            placeholder="https://script.google.com/macros/s/.../exec"
            value="${esc(state.gasWebAppUrl || '')}"
          />
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-secondary btn-sm" id="btn-save-gas-url">Save Endpoint</button>
            <button class="btn btn-primary btn-sm" id="btn-pull-gas-url">Pull Snapshot via GAS</button>
            <button class="btn btn-secondary btn-sm" id="btn-sync-gas-headers">Sync Column Headers to Google Sheets</button>
          </div>
          <p style="margin:0;font-size:12px;color:var(--text-muted)">
            When configured (or set via Vercel <code>GAS_WEB_APP_URL</code> env var), edits across all <strong>OPTool tabs</strong>, <strong>Leasehold</strong>, <strong>Milestone_Data</strong>, and <strong>Regional_Baselines</strong> automatically push live to your Google Sheet, while active spreadsheets auto-sync in the background.
          </p>
        </div>
      </div>
      `
    }
    </section>

    <!-- Section 2b: Google Drive Provincial Milestone Storage -->
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Google Drive Provincial Milestone Cloud Folders</h3>
          <p class="panel-subtitle">Dedicated folders for every province &amp; milestone to upload and store PDF files</p>
        </div>
        <div class="toolbar-left">
          <a class="btn btn-secondary btn-sm" href="https://drive.google.com/drive/folders/1z7SycuDvk9M5pPDZ2IvhwebQDsGHOhsJ" target="_blank" rel="noopener noreferrer">
            Open Regional Drive Folder ↗
          </a>
          <button class="btn btn-primary btn-sm" id="btn-setup-drive-folders">
            📁 Setup / Verify Province Milestone Folders
          </button>
        </div>
      </div>
      <div class="panel-body" id="drive-folders-summary">
        <p style="margin:0 0 12px 0;font-size:13px;color:var(--text-muted)">
          Target Google Drive Root: <a href="https://drive.google.com/drive/folders/1z7SycuDvk9M5pPDZ2IvhwebQDsGHOhsJ" target="_blank" rel="noopener noreferrer" class="mono font-semibold">1z7SycuDvk9M5pPDZ2IvhwebQDsGHOhsJ</a>
          <span style="margin-left:8px;" class="badge badge-blue">Owner: ltsdarregion08@gmail.com</span>.
          All 6 provinces (<strong>BILIRAN, EASTERN SAMAR, LEYTE, NORTHERN SAMAR, SAMAR, SOUTHERN LEYTE</strong>) each contain subfolders for all 6 milestones (<strong>CF(DOC), Survey, MOV, RegistrationDistribution, Installation, Leasehold</strong>).
        </p>
        <div class="grid-3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;">
          ${['BILIRAN', 'EASTERN SAMAR', 'LEYTE', 'NORTHERN SAMAR', 'SAMAR', 'SOUTHERN LEYTE'].map(p => `
            <div style="border:1px solid var(--border);border-radius:6px;padding:10px;background:var(--surface);">
              <div style="font-weight:700;color:var(--dar-green-dark,#09341b);display:flex;align-items:center;gap:6px;margin-bottom:6px;">
                <span>📁</span> ${esc(p)}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;font-size:11px;">
                <span class="badge badge-gray">CF(DOC)</span>
                <span class="badge badge-gray">Survey</span>
                <span class="badge badge-gray">MOV</span>
                <span class="badge badge-gray">RegistrationDistribution</span>
                <span class="badge badge-gray">Installation</span>
                <span class="badge badge-gray">Leasehold</span>
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>

    ${isScoped
      ? ''
      : `
    <!-- Section 3: Ready-to-Deploy GAS ETL Pipeline Code -->
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">2. Automated Google Apps Script (GAS) ETL Pipeline (<code>gas/Code.gs</code>)</h3>
          <p class="panel-subtitle">Extracts all 6 provincial sub-ledgers, normalizes Area (4-dec) &amp; Record_IDs, and loads into Regional Hub</p>
        </div>
        <div class="toolbar-left">
          <button class="btn btn-primary btn-sm" id="btn-copy-gas">Copy Code.gs</button>
        </div>
      </div>
      <div class="panel-body">
        <pre class="code-pre">${esc(gasScript)}</pre>
      </div>
    </div>

    <!-- Section 3b: Optional Hosted GAS Web App UI -->
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">3. Standalone GAS Web App Frontend (<code>gas/Index.html</code>)</h3>
          <p class="panel-subtitle">Paste as "Index" HTML file inside Google Apps Script to host the UI directly on script.google.com</p>
        </div>
        <div class="toolbar-left">
          <button class="btn btn-secondary btn-sm" id="btn-copy-gas-html">Copy Index.html</button>
        </div>
      </div>
      <div class="panel-body">
        <pre class="code-pre" style="max-height:240px">${esc(gasHtml || '')}</pre>
      </div>
    </div>
    `
    }

    <!-- Section 4: Sync & Consolidation Audit Log -->
    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">ETL &amp; Consolidation Sync Activity Log</h3>
          <p class="panel-subtitle">Recent Google Sheet probes, imports, and GAS events</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Source</th>
              <th>Status</th>
              <th>Message</th>
            </tr>
          </thead>
          <tbody>
            ${(state.syncLogs || [])
      .map(
        (log) => `
              <tr>
                <td class="mono" style="white-space:nowrap;font-size:11.5px">${esc(new Date(log.timestamp).toLocaleString())}</td>
                <td style="font-weight:600">${esc(log.source)}</td>
                <td>
                  <span class="badge ${log.status === 'success'
            ? 'badge-green'
            : log.status === 'error'
              ? 'badge-red'
              : 'badge-blue'
          }">${esc(log.status.toUpperCase())}</span>
                </td>
                <td>${esc(log.message)}</td>
              </tr>
            `
      )
      .join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

/** Render Administrator Account Confirmation & User Directory view. */
export function renderUsersView({ users = [], currentUser = null }) {
  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const approvedCount = users.filter((u) => u.status === 'approved').length;
  const rejectedCount = users.filter((u) => u.status === 'rejected').length;

  const statusBadge = (status) => {
    if (status === 'approved') return '<span class="badge badge-green">CONFIRMED</span>';
    if (status === 'rejected') return '<span class="badge badge-red">DECLINED</span>';
    return '<span class="badge badge-amber">PENDING CONFIRMATION</span>';
  };

  return `
    <div class="view-header">
      <div>
        <h2>Account Confirmations &amp; User Access</h2>
        <p class="view-subtitle">Confirm pending Sign-Up registrations before provincial users can access SALIG</p>
      </div>
      <div class="view-header-actions" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
        <span class="badge badge-green" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;padding:6px 12px;background:#f0fdf4;color:#15803d;border:1px solid #bbf7d0;" title="User accounts automatically synchronize directly with Google Sheet User_Accounts tab">
          <span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#22c55e;"></span> Live Google Sheet Connected (Direct Sync)
        </span>
        <button class="btn btn-secondary btn-sm" id="btn-refresh-users">↻ Refresh Accounts</button>
        <button class="btn btn-danger btn-sm" id="btn-delete-mock-milestones" style="background:#dc2626;color:#ffffff;border:1px solid #b91c1c;display:inline-flex;align-items:center;gap:6px;" title="Permanently delete all sample/mock data across every milestone stage and every province">
          <span>🗑</span> Delete Mock Data in Every Milestone
        </button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Pending Confirmation</div>
        <div class="kpi-value" style="color: var(--amber)">${pendingCount}</div>
        <div class="kpi-sub">Awaiting administrator approval</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Confirmed Users</div>
        <div class="kpi-value" style="color: var(--accent)">${approvedCount}</div>
        <div class="kpi-sub">Active Region VIII accounts</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Declined Accounts</div>
        <div class="kpi-value">${rejectedCount}</div>
        <div class="kpi-sub">Rejected registrations</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Total Registered</div>
        <div class="kpi-value">${users.length}</div>
        <div class="kpi-sub">All regional accounts</div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header">
        <div>
          <h3 class="panel-title">Registered Accounts (${users.length})</h3>
          <p class="panel-subtitle">Pending registrations appear first so Administrators can verify provincial details and confirm access</p>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Full Name</th>
              <th>Email</th>
              <th>Province</th>
              <th>Contact Number</th>
              <th>Role</th>
              <th>Status</th>
              <th>Requested</th>
              <th style="text-align:right">Administrator Actions</th>
            </tr>
          </thead>
          <tbody>
            ${users.length === 0
      ? '<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted)">No user accounts found.</td></tr>'
      : users
        .map((u) => {
          const isSelf = currentUser && currentUser.id === u.id;
          const createdText = u.createdAt
            ? new Date(u.createdAt).toLocaleString()
            : '—';
          return `
                        <tr>
                          <td>
                            <strong>${esc(u.name)}</strong>
                            ${isSelf ? '<span class="badge badge-blue" style="margin-left:6px">YOU</span>' : ''}
                          </td>
                          <td class="mono" style="font-size:12px">${esc(u.email)}</td>
                          <td>${esc(u.province || '—')}</td>
                          <td class="mono" style="font-size:12px">${esc(u.contactNumber || '—')}</td>
                          <td>
                            <span class="badge ${u.role === 'admin' ? 'badge-blue' : 'badge-gray'}">${esc(String(u.role || 'user').toUpperCase())}</span>
                          </td>
                          <td>${statusBadge(u.status)}</td>
                          <td class="mono" style="font-size:11.5px;white-space:nowrap">${esc(createdText)}</td>
                          <td style="text-align:right;white-space:nowrap">
                            ${u.status !== 'approved'
              ? `<button class="btn btn-primary btn-sm" data-user-action="approve" data-user-id="${esc(u.id)}" data-user-email="${esc(u.email)}">✓ Confirm</button>`
              : ''
            }
                            ${u.status !== 'rejected' && !isSelf
              ? `<button class="btn btn-danger btn-sm" style="margin-left:4px" data-user-action="reject" data-user-id="${esc(u.id)}" data-user-email="${esc(u.email)}">Decline</button>`
              : ''
            }
                            ${u.status === 'approved' && !isSelf
              ? `<button class="btn btn-secondary btn-sm" style="margin-left:4px" data-user-action="${u.role === 'admin' ? 'demote' : 'promote'
              }" data-user-id="${esc(u.id)}" data-user-email="${esc(u.email)}">${u.role === 'admin' ? 'Set User' : 'Make Admin'
              }</button>`
              : ''
            }
                            ${!isSelf
              ? `<button class="btn btn-danger btn-sm" style="margin-left:4px" data-user-action="delete" data-user-id="${esc(
                u.id
              )}" data-user-email="${esc(u.email)}" data-user-name="${esc(u.name || u.email)}">Delete</button>`
              : ''
            }
                          </td>
                        </tr>
                      `;
        })
        .join('')
    }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderSurveySupportListModalHtml({
  rows = [],
  province = 'ALL',
  status = 'ALL',
  stageKey = '',
  stageLabel = '',
  targetYear = 'ALL',
  totalArea = 0,
  mode = 'accomplished',
  balanceArea = ''
}) {
  const isBalanceMode = mode === 'balance' || mode === 'pending';
  const provLabel = province === 'ALL' ? 'Region VIII (All Provinces)' : province;
  let statusDisplay = '';
  if (isBalanceMode) {
    statusDisplay = stageLabel ? `Balance / Pending: ${stageLabel}` : 'Balance / Pending Milestones';
  } else {
    statusDisplay = status === 'ALL' ? (stageLabel || (stageKey ? 'Accomplished Milestones' : 'All Current Statuses')) : status;
  }
  const totalCount = rows.length;

  return `
    <div class="survey-support-list-modal" style="display:flex;flex-direction:column;gap:14px;max-height:80vh;">
      <!-- Summary Header Banner -->
      <div style="background:${isBalanceMode ? '#fefce8' : '#f0fdf4'};border:1px solid ${isBalanceMode ? '#fde047' : '#bbf7d0'};border-radius:8px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="badge ${isBalanceMode ? 'badge-amber' : 'badge-green'}" style="font-size:12px;font-weight:700;padding:4px 10px;">
            🏛️ ${esc(provLabel)}
          </span>
          <span class="badge ${isBalanceMode ? 'badge-amber' : 'badge-blue'}" style="font-size:12px;font-weight:700;padding:4px 10px;">
            ${isBalanceMode ? '⏳' : '📌'} ${esc(statusDisplay)}
          </span>
          ${targetYear && targetYear !== 'ALL' ? `
            <span class="badge badge-gray" style="font-size:12px;font-weight:700;padding:4px 10px;">
              🗓️ Target Year: ${esc(formatYearDisplay(targetYear))}
            </span>
          ` : ''}
          ${isBalanceMode && balanceArea ? `
            <span class="badge badge-red" style="font-size:12px;font-weight:700;padding:4px 10px;" title="Quota Balance Needed to Reach Target">
              🎯 NEP Quota Balance: ${esc(balanceArea)} HAS
            </span>
          ` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div style="font-size:13px;color:${isBalanceMode ? '#854d0e' : '#166534'};font-weight:700;">
            <strong>${totalCount.toLocaleString()}</strong> ${isBalanceMode ? 'Pending ' : ''}Landholding${totalCount === 1 ? '' : 's'} • <strong>${fmtArea(totalArea)}</strong> HAS
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-export-support-list-csv" style="font-size:12px;padding:4px 10px;" title="Export this Support List to CSV">
            ⬇ Export CSV
          </button>
          ${isBalanceMode ? `
            <button type="button" class="btn btn-primary btn-sm" id="btn-open-database-balance" data-province="${esc(province)}" style="font-size:12px;padding:4px 10px;" title="View workable parcels in Database to assign to Survey">
              ➕ View Database Workable Pool
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Filter & Search Bar inside modal -->
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <input
          type="search"
          class="form-control"
          id="support-list-search"
          placeholder="Search within this support list (LHID, Landowner, Title, Municipality...)"
          style="font-size:12.5px;min-width:280px;flex:1;max-width:440px;"
        />
        <div style="font-size:12px;color:var(--text-muted);" id="support-list-count-label">
          Showing <strong>${totalCount}</strong> records
        </div>
      </div>

      <!-- Scrollable Table -->
      <div class="table-wrap" style="max-height:52vh;overflow-y:auto;border:1px solid var(--border);border-radius:6px;">
        <table class="nep-milestone-table" id="support-list-table">
          <thead style="position:sticky;top:0;z-index:2;background:#0f4d2a;color:#ffffff;">
            <tr>
              <th style="width:36px;color:#ffffff;" class="center">#</th>
              <th style="color:#ffffff;">LHID</th>
              <th style="color:#ffffff;">PROVINCE</th>
              <th style="color:#ffffff;">MUNICIPALITY</th>
              <th style="color:#ffffff;">BARANGAY</th>
              <th style="color:#ffffff;">LANDOWNER / TITLE</th>
              <th style="color:#ffffff;">MARPO CONCERNED</th>
              <th class="right" style="color:#ffffff;">TOTAL AREA (HAS)</th>
              <th class="right" style="color:#ffffff;">CARPABLE AREA (HAS)</th>
              <th style="color:#ffffff;">CURRENT STATUS</th>
              <th style="color:#ffffff;">DATE RSS</th>
              <th style="color:#ffffff;">FIELD WORK START</th>
              <th style="color:#ffffff;">FIELD WORK DONE</th>
              <th style="color:#ffffff;">ASP DATE</th>
              <th style="color:#ffffff;">TARGET YEAR</th>
              <th class="right" style="color:#ffffff;">ACTION</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
      ? `
              <tr>
                <td colspan="16" class="text-center" style="padding:28px 14px;color:var(--text-muted);">
                  <div style="font-size:14px;font-weight:700;color:var(--text);">${isBalanceMode
        ? `All current Survey records for ${esc(provLabel)} have completed this milestone!`
        : 'No landholdings found for this selection'
      }</div>
                  ${isBalanceMode && balanceArea
        ? `<div style="font-size:12.5px;margin-top:6px;color:var(--text-muted);">To fulfill the remaining quota balance (<strong>${esc(balanceArea)} HAS</strong>), assign more workable parcels from the Database into Survey.</div>`
        : ''
      }
                </td>
              </tr>
            `
      : rows
        .map((r, i) => `
              <tr>
                <td class="text-muted center" style="font-size:11px;">${i + 1}</td>
                <td>
                  <button type="button" class="link-btn lhid-chip" data-lhid="${esc(formatLhidDisplay(r.lhid))}" title="Click to view 360 Landholding Profile">
                    ${esc(formatLhidDisplay(r.lhid))}
                  </button>
                </td>
                <td><strong>${esc(r.province)}</strong></td>
                <td>${esc(r.municipality)}</td>
                <td>${esc(r.barangay)}</td>
                <td>
                  <div style="font-weight:600;font-size:12px;">${esc(r.landOwner)}</div>
                  <div style="font-size:11px;color:var(--text-muted);">Title: ${esc(r.titleNumber)}</div>
                </td>
                <td style="font-size:12px;">${esc(r.marpoConcerned || '—')}</td>
                <td class="right font-bold" style="color:#ffffff;opacity:0.95;">${fmtArea(r.totalArea || r.areaHas || r.carpable)} HAS</td>
                <td class="right font-bold" style="color:#86efac;">${fmtArea(r.carpable || r.totalArea)} HAS</td>
                <td>
                  <span class="badge ${r.stageBadge || 'badge-gray'}">${esc(r.currentStatus || r.stage || '—')}</span>
                </td>
                <td>${esc(r.datesMap?.dateRss || r.dateRss || '—')}</td>
                <td>${esc(r.datesMap?.fieldWorkStartDate || r.fieldWorkStartDate || '—')}</td>
                <td>${esc(r.datesMap?.fieldWorkCompletionDate || r.fieldWorkCompletionDate || '—')}</td>
                <td>${esc(r.datesMap?.aspDate || r.aspDate || '—')}</td>
                <td>${esc(formatYearDisplay(r.targetYear || r.year) || r.target || '—')}</td>
                <td class="right">
                  <button type="button" class="btn btn-xs btn-primary" data-open-optool-tab="Survey" data-filter-lhid="${esc(formatLhidDisplay(r.lhid))}" title="Switch to Survey tab for this LHID">
                    Open in Survey
                  </button>
                </td>
              </tr>
            `)
        .join('')
    }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderCfSupportListModalHtml({
  rows = [],
  province = 'ALL',
  status = 'ALL',
  stageKey = '',
  stageLabel = '',
  targetYear = 'ALL',
  totalArea = 0,
  mode = 'accomplished',
  balanceArea = '',
  tabName = 'CF(DOC)',
  dates = null
}) {
  const isBalanceMode = mode === 'balance' || mode === 'pending';
  const isTargetMode = mode === 'target';
  const provLabel = province === 'ALL' ? 'Region VIII (All Provinces)' : province;
  let statusDisplay = '';
  if (isTargetMode) {
    statusDisplay = 'NEP Target Workable Pool';
  } else if (isBalanceMode) {
    statusDisplay = stageLabel ? `Balance / Pending: ${stageLabel}` : 'Balance / Pending Milestones';
  } else {
    statusDisplay = status === 'ALL' ? (stageLabel || (stageKey ? 'Accomplished Milestones' : `All ${tabName} Records`)) : status;
  }
  const totalCount = rows.length;

  const effectiveDates = Array.isArray(dates) && dates.length > 0
    ? dates
    : [
      { key: 'dateFiConducted', shortLabel: 'Date FI Conducted' },
      { key: 'datePreparedSigned', shortLabel: 'Date Prepared & Signed' },
      { key: 'reportedMonth', shortLabel: 'Reported Month' }
    ];

  const colSpanCount = 11 + effectiveDates.length + 1;

  return `
    <div class="cf-support-list-modal" style="display:flex;flex-direction:column;gap:14px;max-height:80vh;">
      <!-- Summary Header Banner -->
      <div style="background:${isBalanceMode ? '#fefce8' : isTargetMode ? '#eff6ff' : '#f0fdf4'};border:1px solid ${isBalanceMode ? '#fde047' : isTargetMode ? '#93c5fd' : '#bbf7d0'};border-radius:8px;padding:12px 16px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <span class="badge ${isBalanceMode ? 'badge-amber' : isTargetMode ? 'badge-blue' : 'badge-green'}" style="font-size:12px;font-weight:700;padding:4px 10px;">
            🏛️ ${esc(provLabel)}
          </span>
          <span class="badge ${isBalanceMode ? 'badge-amber' : isTargetMode ? 'badge-blue' : 'badge-green'}" style="font-size:12px;font-weight:700;padding:4px 10px;">
            ${isTargetMode ? '🎯' : isBalanceMode ? '⏳' : '📌'} ${esc(statusDisplay)}
          </span>
          ${targetYear && targetYear !== 'ALL' ? `
            <span class="badge badge-gray" style="font-size:12px;font-weight:700;padding:4px 10px;">
              🗓️ Target Year: ${esc(formatYearDisplay(targetYear))}
            </span>
          ` : ''}
          ${isBalanceMode && balanceArea ? `
            <span class="badge badge-red" style="font-size:12px;font-weight:700;padding:4px 10px;" title="Quota Balance Needed to Reach Target">
              🎯 NEP Quota Balance: ${esc(balanceArea)} HAS
            </span>
          ` : ''}
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
          <div style="font-size:13px;color:${isBalanceMode ? '#854d0e' : isTargetMode ? '#1e40af' : '#166534'};font-weight:700;">
            <strong>${totalCount.toLocaleString()}</strong> ${isBalanceMode ? 'Pending ' : ''}${tabName ? `${esc(tabName)} ` : ''}Landholding${totalCount === 1 ? '' : 's'} • <strong>${fmtArea(totalArea)}</strong> HAS
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-export-support-list-csv" style="font-size:12px;padding:4px 10px;" title="Export this Support List to CSV">
            ⬇ Export CSV
          </button>
          ${isBalanceMode ? `
            <button type="button" class="btn btn-primary btn-sm" id="btn-open-database-balance" data-province="${esc(province)}" style="font-size:12px;padding:4px 10px;" title="View workable parcels in Database to assign to ${esc(tabName)}">
              ➕ View Database Workable Pool
            </button>
          ` : ''}
        </div>
      </div>

      <!-- Filter & Search Bar inside modal -->
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
        <input
          type="search"
          class="form-control"
          id="support-list-search"
          placeholder="Search within this support list (LHID, Landowner, Title, Municipality...)"
          style="font-size:12.5px;min-width:280px;flex:1;max-width:440px;"
        />
        <div style="font-size:12px;color:var(--text-muted);" id="support-list-count-label">
          Showing <strong>${totalCount}</strong> records
        </div>
      </div>

      <!-- Scrollable Table -->
      <div class="table-wrap" style="max-height:52vh;overflow-y:auto;border:1px solid var(--border);border-radius:6px;">
        <table class="nep-milestone-table" id="support-list-table">
          <thead style="position:sticky;top:0;z-index:2;background:#0f4d2a;color:#ffffff;">
            <tr>
              <th style="width:36px;color:#ffffff;" class="center">#</th>
              <th style="color:#ffffff;">LHID</th>
              <th style="color:#ffffff;">PROVINCE</th>
              <th style="color:#ffffff;">MUNICIPALITY</th>
              <th style="color:#ffffff;">BARANGAY</th>
              <th style="color:#ffffff;">LANDOWNER / TITLE</th>
              <th style="color:#ffffff;">MARPO CONCERNED</th>
              <th class="right" style="color:#ffffff;">TOTAL AREA (HAS)</th>
              <th class="right" style="color:#ffffff;">CARPABLE AREA (HAS)</th>
              <th style="color:#ffffff;">STAGE / STATUS</th>
              ${effectiveDates.map((d) => `<th style="color:#ffffff;">${esc(d.shortLabel || d.label || d.key).toUpperCase()}</th>`).join('')}
              <th style="color:#ffffff;">TARGET YEAR</th>
              <th class="right" style="color:#ffffff;">ACTION</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0
      ? `
              <tr>
                <td colspan="${colSpanCount}" class="center" style="padding:28px 16px;color:var(--text-muted);">
                  No matching landholdings found for this selection.
                </td>
              </tr>
            `
      : rows
        .map((r, idx) => {
          return `
                <tr>
                  <td class="center font-mono" style="font-size:11px;color:var(--text-muted);">${idx + 1}</td>
                  <td>
                    <button type="button" class="btn-lhid-drawer" data-lhid="${esc(formatLhidDisplay(r.lhid))}" title="Open Landholding Details Drawer">
                      ${esc(formatLhidDisplay(r.lhid))}
                    </button>
                  </td>
                  <td><span class="badge badge-gray" style="font-size:11px;">${esc(r.province || '—')}</span></td>
                  <td>${esc(r.municipality || '—')}</td>
                  <td>${esc(r.barangay || '—')}</td>
                  <td>
                    <div style="font-weight:600;font-size:12px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                      <span>${esc(r.landOwner || '—')}</span>
                      ${r.surveyRequirement ? `<span class="badge ${r.surveyRequirement === 'Needing Survey' ? 'badge-amber' : 'badge-green'}" style="font-size:10px;padding:1px 6px;">${esc(r.surveyRequirement)}</span>` : ''}
                    </div>
                    <div style="font-size:11px;color:var(--text-muted);">Title: ${esc(r.titleNumber || '—')}${r.lotNumber && r.lotNumber !== '—' ? ` • Lot: ${esc(r.lotNumber)}` : ''}${r.subLotNumber && r.subLotNumber !== '—' ? ` • Sub-Lot: ${esc(r.subLotNumber)}` : ''}</div>
                  </td>
                  <td style="font-size:12px;">${esc(r.marpoConcerned || '—')}</td>
                  <td class="right font-mono font-bold" style="color:var(--text-muted);">${fmtArea(r.totalArea || r.areaHas || r.carpable || 0)} HAS</td>
                  <td class="right font-mono font-bold" style="color:var(--dar-green,#0f4d2a);">${fmtArea(r.carpable || r.totalArea || 0)} HAS</td>
                  <td>
                    <span class="badge ${r.stage?.includes('Completed') ? 'badge-green' : r.stage?.includes('Prepared') || r.stage?.includes('Distributed') ? 'badge-blue' : r.stage?.includes('FI') || r.stage?.includes('MOV') || r.stage?.includes('PPU') ? 'badge-amber' : 'badge-gray'}" style="font-size:11px;">
                      ${esc(r.currentStatus || r.stage || '—')}
                    </span>
                  </td>
                  ${effectiveDates.map((d) => {
            const dVal = r[d.key] || r.datesMap?.[d.key];
            const displayVal = d.key === 'reportedMonth' || d.key === 'monthReported' ? formatReportedMonthDisplay(dVal) : dVal;
            return `<td>${displayVal && displayVal !== '—' ? `<span class="badge badge-green">✔ ${esc(displayVal)}</span>` : '<span style="color:#9ca3af;">—</span>'}</td>`;
          }).join('')}
                  <td>${r.targetYear ? `<span class="badge badge-gray">${esc(formatYearDisplay(r.targetYear))}</span>` : '<span style="color:#9ca3af;">—</span>'}</td>
                  <td class="right">
                    <button type="button" class="btn btn-secondary btn-xs" data-lhid="${esc(formatLhidDisplay(r.lhid))}" style="font-size:11px;padding:2px 8px;" title="View Landholding Drawer">
                      View Drawer
                    </button>
                  </td>
                </tr>
              `;
        })
        .join('')
    }
          </tbody>
        </table>
      </div>
    </div>
  `;
}

export function renderLeaseholdView(ctx) {
  const {
    state,
    analytics = ctx.analytics || ctx.state?.analytics || {},
    schemas,
    currentUser,
    provinceScope,
    leaseholdSearch = '',
    leaseholdProvinceFilter = 'ALL',
    leaseholdStatusFilter = 'ALL',
    leaseholdTargetYearFilter = 'ALL',
    leaseholdPage = 1,
    leaseholdPageSize = 25
  } = ctx;

  const rawRows = (Array.isArray(state?.leasehold) && state.leasehold.length > 0)
    ? state.leasehold
    : (Array.isArray(state?.optool?.Leasehold) ? state.optool.Leasehold : []);
  const q = String(leaseholdSearch || '').trim().toLowerCase();
  const isAdmin = currentUser?.role === 'admin';

  // Province restriction: provincial accounts only see their province
  const effectiveScopeCode = provinceScope?.code || null;
  const effectiveScopeName = provinceScope?.provinceName || null;

  const rows = rawRows.filter((r) => {
    // 1. Provincial Scope check
    if (effectiveScopeCode) {
      const rowProv = String(r.provs || r.PROVS || r.province || '').trim().toLowerCase();
      const scopeLower = effectiveScopeName ? effectiveScopeName.toLowerCase() : '';
      const codeLower = effectiveScopeCode.toLowerCase();
      const matchesScope = rowProv.includes(codeLower) || (scopeLower && rowProv.includes(scopeLower));
      if (!matchesScope) {
        const rowMun = String(r.mun || r.MUN || r.municipality || '').trim();
        const munProv = resolveProvinceCode(rowMun);
        if (munProv !== effectiveScopeCode) return false;
      }
    }

    // 2. Toolbar Province filter (for Regional Admin)
    if (leaseholdProvinceFilter !== 'ALL') {
      const filterLower = leaseholdProvinceFilter.toLowerCase();
      const rProv = String(r.provs || r.PROVS || r.province || '').toLowerCase();
      if (!rProv.includes(filterLower)) return false;
    }

    // 3. Contract Status filter
    if (leaseholdStatusFilter !== 'ALL') {
      const rStatus = String(r.statusOfContract || r['STATUS OF CONTRACT (New, Amended, Renewal)'] || '').trim().toLowerCase();
      if (rStatus !== leaseholdStatusFilter.toLowerCase()) return false;
    }

    // 4. Target Year filter (Column AF)
    if (leaseholdTargetYearFilter !== 'ALL') {
      const rYear = getLeaseholdTargetYear(r);
      if (rYear !== String(leaseholdTargetYearFilter).trim()) return false;
    }

    // 5. Text Search filter across all 34 fields
    if (q) {
      const searchable = [
        r.provs, r.mun, r.brgy,
        r.loSurname, r.loFirstname, r.loMi,
        r.titleNo, r.taxDecNo, r.surveyNo, r.lotNo,
        r.leaseholderSurname, r.leaseholderFirstname, r.leaseholderMi,
        r.newLesseeName, r.mainCrops, r.auxilliaryCrops,
        r.statusOfContract, getLeaseholdTargetYear(r), r.reportMonth, r.remarks
      ].filter(Boolean).join(' ').toLowerCase();
      if (!searchable.includes(q)) return false;
    }

    return true;
  });

  // Calculate KPIs (Column M: Area Tenanted)
  const totalCount = rows.length;
  const totalTenantedArea = rows.reduce((sum, r) => sum + getLeaseholdAreaTenanted(r), 0);
  const totalTitleArea = rows.reduce((sum, r) => sum + (parseNumericValue(r.areaPerTitle || r['AREA PER TITLE (Has)']) || 0), 0);
  const totalArbs = rows.reduce((sum, r) => sum + (parseInt(r.noOfArbs || r['Number of ARBs'], 10) || 0), 0);
  const totalLeasePesos = rows.reduce((sum, r) => sum + (parseNumericValue(r.leaseInPesos || r['LEASE IN PESOS']) || 0), 0);

  // Distinct target years for filter dropdown (Column AF) - strictly valid 4-digit years (e.g. 2025, 2026)
  const uniqueYears = Array.from(
    new Set(
      rawRows
        .map(getLeaseholdTargetYear)
        .filter((y) => /^20[1-3]\d$/.test(String(y || '').trim()))
    )
  ).sort();

  // Pagination
  const pageSize = leaseholdPageSize === 'ALL' ? totalCount || 1 : Math.max(1, parseInt(leaseholdPageSize, 10) || 25);
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(Math.max(1, parseInt(leaseholdPage), 1), totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const endIndex = leaseholdPageSize === 'ALL' ? totalCount : Math.min(startIndex + pageSize, totalCount);
  const pageRows = rows.slice(startIndex, endIndex);

  return `
    <div class="panel" id="leasehold-panel">
      <!-- Header & KPIs -->
      <div class="panel-header" style="flex-wrap:wrap;gap:12px;margin-bottom:14px;">
        <div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="badge badge-green" style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;">DAR Region VIII</span>
            <span class="badge badge-blue" style="font-size:11px;font-weight:700;">Agricultural Leasehold</span>
            ${effectiveScopeName ? `<span class="badge badge-amber" style="font-size:11px;font-weight:700;">${esc(effectiveScopeName)}</span>` : ''}
          </div>
          <h2 class="panel-title" style="font-size:20px;font-weight:700;margin-top:4px;color:var(--dar-green-dark,#0a361d);">
            Leasehold Master Ledger &amp; Encoding Operations
          </h2>
          <p class="panel-subtitle" style="font-size:13px;color:var(--text-muted);margin-top:2px;">
            Standardized 34-Field Agricultural Leasehold Registry • Landholdings, Leaseholder Profiles, Contracts &amp; Tenurial Arrangements
          </p>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-leasehold-sync-sheets" title="Synchronize Leasehold ledger with Provincial Google Sheets">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
            Sync to Google Sheets
          </button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-leasehold-export-csv" title="Export matching Leasehold records to CSV">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Export CSV
          </button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-leasehold-add" title="Encode new Leasehold record">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="margin-right:4px;"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            + Encode Leasehold Record
          </button>
          <button type="button" class="btn btn-secondary btn-sm btn-fullscreen" id="btn-leasehold-fullscreen" data-panel-fullscreen="leasehold-panel" title="Toggle Fullscreen">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" class="icon-expand"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
            <span>Full Screen</span>
          </button>
        </div>
      </div>

      <!-- Metric KPI Cards -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:16px;">
        <div style="background:linear-gradient(135deg,#f0fdf4,#dcfce7);border:1px solid #bbf7d0;border-radius:8px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#166534;text-transform:uppercase;letter-spacing:0.5px;">Total Contracts</div>
          <div style="font-size:24px;font-weight:800;color:#14532d;margin-top:2px;">${totalCount.toLocaleString()}</div>
          <div style="font-size:11px;color:#15803d;margin-top:2px;">Registered Leasehold Contracts</div>
        </div>
        <div style="background:linear-gradient(135deg,#eff6ff,#dbeafe);border:1px solid #bfdbfe;border-radius:8px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#1e40af;text-transform:uppercase;letter-spacing:0.5px;">Area Tenanted</div>
          <div style="font-size:24px;font-weight:800;color:#1e3a8a;margin-top:2px;">${fmtArea(totalTenantedArea)} <span style="font-size:13px;font-weight:600;">HAS</span></div>
          <div style="font-size:11px;color:#2563eb;margin-top:2px;">Agricultural Tenanted Land</div>
        </div>
        <div style="background:linear-gradient(135deg,#fefce8,#fef08a);border:1px solid #fef08a;border-radius:8px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#854d0e;text-transform:uppercase;letter-spacing:0.5px;">Area Per Title</div>
          <div style="font-size:24px;font-weight:800;color:#713f12;margin-top:2px;">${fmtArea(totalTitleArea)} <span style="font-size:13px;font-weight:600;">HAS</span></div>
          <div style="font-size:11px;color:#a16207;margin-top:2px;">Total Title Parcel Coverage</div>
        </div>
        <div style="background:linear-gradient(135deg,#faf5ff,#f3e8ff);border:1px solid #e9d5ff;border-radius:8px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#6b21a8;text-transform:uppercase;letter-spacing:0.5px;">Beneficiaries / ARBs</div>
          <div style="font-size:24px;font-weight:800;color:#581c87;margin-top:2px;">${totalArbs.toLocaleString()}</div>
          <div style="font-size:11px;color:#7e22ce;margin-top:2px;">Covered Agrarian Beneficiaries</div>
        </div>
        <div style="background:linear-gradient(135deg,#fef2f2,#fee2e2);border:1px solid #fecaca;border-radius:8px;padding:12px 14px;">
          <div style="font-size:11px;font-weight:700;color:#991b1b;text-transform:uppercase;letter-spacing:0.5px;">Lease in Pesos</div>
          <div style="font-size:22px;font-weight:800;color:#7f1d1d;margin-top:2px;">₱${totalLeasePesos.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
          <div style="font-size:11px;color:#b91c1c;margin-top:2px;">Total Monetary Lease Rental</div>
        </div>
      </div>

      <!-- Toolbar & Filters -->
      <div class="toolbar" style="margin-bottom:12px;flex-wrap:wrap;gap:8px;">
        <div class="toolbar-left" style="flex:1;min-width:280px;">
          <input
            type="search"
            class="search-input"
            id="leasehold-search"
            placeholder="Search Landowner, Leaseholder, Title No, Mun, Brgy, Crops, Remarks…"
            value="${esc(leaseholdSearch)}"
            style="min-width:260px;flex:1;"
          />
        </div>
        <div class="toolbar-right" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          ${!effectiveScopeCode ? `
            <select class="form-control" id="leasehold-province-filter" style="width:auto;font-size:12.5px;padding:4px 8px;">
              <option value="ALL" ${leaseholdProvinceFilter === 'ALL' ? 'selected' : ''}>All Region VIII Provinces</option>
              <option value="Biliran" ${leaseholdProvinceFilter === 'Biliran' ? 'selected' : ''}>Biliran</option>
              <option value="Eastern Samar" ${leaseholdProvinceFilter === 'Eastern Samar' ? 'selected' : ''}>Eastern Samar</option>
              <option value="Leyte" ${leaseholdProvinceFilter === 'Leyte' ? 'selected' : ''}>Leyte</option>
              <option value="Northern Samar" ${leaseholdProvinceFilter === 'Northern Samar' ? 'selected' : ''}>Northern Samar</option>
              <option value="Samar" ${leaseholdProvinceFilter === 'Samar' ? 'selected' : ''}>Samar</option>
              <option value="Southern Leyte" ${leaseholdProvinceFilter === 'Southern Leyte' ? 'selected' : ''}>Southern Leyte</option>
            </select>
          ` : `
            <span class="badge badge-gray" style="font-size:12px;">Prov: <strong>${esc(effectiveScopeName)}</strong></span>
          `}

          <select class="form-control" id="leasehold-status-filter" style="width:auto;font-size:12.5px;padding:4px 8px;">
            <option value="ALL" ${leaseholdStatusFilter === 'ALL' ? 'selected' : ''}>Contract Status: All</option>
            <option value="New" ${leaseholdStatusFilter === 'New' ? 'selected' : ''}>New</option>
            <option value="Amended" ${leaseholdStatusFilter === 'Amended' ? 'selected' : ''}>Amended</option>
            <option value="Renewal" ${leaseholdStatusFilter === 'Renewal' ? 'selected' : ''}>Renewal</option>
          </select>

          <select class="form-control" id="leasehold-year-filter" style="width:auto;font-size:12.5px;padding:4px 8px;">
            <option value="ALL" ${leaseholdTargetYearFilter === 'ALL' ? 'selected' : ''}>Target Year: All</option>
            ${uniqueYears.map((yr) => `<option value="${esc(yr)}" ${String(leaseholdTargetYearFilter) === yr ? 'selected' : ''}>${esc(yr)}</option>`).join('')}
          </select>

          <div style="display:flex;align-items:center;gap:4px;font-size:12px;color:var(--text-muted);">
            <span>Rows:</span>
            <select class="form-control" id="leasehold-page-size" style="width:auto;font-size:12px;padding:3px 6px;">
              <option value="10" ${String(leaseholdPageSize) === '10' ? 'selected' : ''}>10</option>
              <option value="25" ${String(leaseholdPageSize) === '25' ? 'selected' : ''}>25</option>
              <option value="50" ${String(leaseholdPageSize) === '50' ? 'selected' : ''}>50</option>
              <option value="100" ${String(leaseholdPageSize) === '100' ? 'selected' : ''}>100</option>
              <option value="ALL" ${String(leaseholdPageSize) === 'ALL' ? 'selected' : ''}>All</option>
            </select>
          </div>
        </div>
      </div>

      <!-- Pagination count banner -->
      <div style="display:flex;align-items:center;justify-content:space-between;padding:4px 2px;margin-bottom:8px;font-size:12px;color:var(--text-muted);">
        <div>
          Showing <strong>${totalCount === 0 ? 0 : startIndex + 1}</strong> to <strong>${endIndex}</strong> of <strong>${totalCount}</strong> matching Leasehold records
          • <strong>${fmtArea(totalTenantedArea)} HAS</strong> tenanted
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-secondary btn-xs" id="btn-leasehold-prev" ${currentPage <= 1 ? 'disabled' : ''} style="padding:2px 8px;">◀ Prev</button>
          <span>Page <strong>${currentPage}</strong> of <strong>${totalPages}</strong></span>
          <button type="button" class="btn btn-secondary btn-xs" id="btn-leasehold-next" ${currentPage >= totalPages ? 'disabled' : ''} style="padding:2px 8px;">Next ▶</button>
        </div>
      </div>

      <!-- Master Ledger Table with Vertical & Horizontal Scroll and Sticky Header -->
      <div class="table-wrap" id="leasehold-table-wrap" style="max-height:clamp(380px,68vh,760px);overflow:auto;border:1px solid var(--border);border-radius:6px;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;white-space:nowrap;">
          <thead style="position:sticky;top:0;z-index:10;background:var(--dar-green-dark,#0a361d);color:#ffffff;">
            <tr>
              <th style="width:38px;padding:9px 8px;text-align:center;color:#ffffff;">#</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">PROVINCE</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">MUNICIPALITY / BARANGAY</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">LANDOWNER / TITLE</th>
              <th style="padding:9px 10px;text-align:right;color:#ffffff;">AREA TENANTED (HAS)</th>
              <th style="padding:9px 10px;text-align:right;color:#ffffff;">AREA PER TITLE (HAS)</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">RETAINED AREA?</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">LEASEHOLDER / TENANT</th>
              <th style="padding:9px 10px;text-align:center;color:#ffffff;">STATUS</th>
              <th style="padding:9px 10px;text-align:center;color:#ffffff;">GENDER</th>
              <th style="padding:9px 10px;text-align:center;color:#ffffff;">ARBs</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">CROPS &amp; TENURIAL TERMS</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">LEASE RENTAL</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">CONTRACT STATUS</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">REGISTRATION DATES</th>
              <th style="padding:9px 10px;text-align:center;color:#ffffff;">TARGET YR / MONTH</th>
              <th style="padding:9px 10px;text-align:left;color:#ffffff;">REMARKS</th>
              <th class="col-actions-sticky" style="padding:9px 12px;text-align:center;color:#ffffff;position:sticky;right:0;background:var(--dar-green-dark,#0a361d);z-index:11;">ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            ${pageRows.length === 0 ? `
              <tr>
                <td colspan="18" style="text-align:center;padding:36px 16px;color:var(--text-muted);background:#fcfdfd;">
                  <div style="font-size:15px;font-weight:600;color:var(--dar-green-dark,#0a361d);margin-bottom:4px;">No Leasehold records found.</div>
                  <div style="font-size:12.5px;margin-bottom:12px;">Click below to encode your first Agricultural Leasehold contract.</div>
                  <button type="button" class="btn btn-primary btn-sm" id="btn-leasehold-empty-add">+ Encode Leasehold Record</button>
                </td>
              </tr>
            ` : pageRows.map((r, i) => {
    const rowNum = startIndex + i + 1;
    const globalIndex = rawRows.indexOf(r);
    const rowId = r.id || `idx-${globalIndex}`;
    const loFull = [r.loSurname, r.loFirstname, r.loMi].filter(Boolean).join(', ');
    const lhFull = [r.leaseholderSurname, r.leaseholderFirstname, r.leaseholderMi].filter(Boolean).join(', ');
    const status = String(r.statusOfContract || 'New').trim();
    const isAlive = String(r.tenantStatus || 'Alive').toLowerCase().includes('alive');

    return `
                <tr style="border-bottom:1px solid var(--border,#e2e8f0);transition:background 0.15s ease;" onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='transparent'">
                  <td style="text-align:center;font-weight:700;color:var(--text-muted);padding:8px;">${rowNum}</td>
                  <td style="padding:8px 10px;"><span class="badge badge-gray" style="font-weight:600;">${esc(r.provs || '—')}</span></td>
                  <td style="padding:8px 10px;">
                    <div style="font-weight:600;color:var(--dar-green-dark,#0a361d);">${esc(r.mun || '—')}</div>
                    <div style="font-size:11px;color:var(--text-muted);">${esc(r.brgy || '—')}</div>
                  </td>
                  <td style="padding:8px 10px;">
                    <div style="font-weight:600;">${esc(loFull || '—')}</div>
                    <div style="font-size:11px;color:var(--text-muted);">
                      Title: ${esc(r.titleNo || '—')}${r.taxDecNo ? ` • Tax Dec: ${esc(r.taxDecNo)}` : ''}${r.lotNo ? ` • Lot: ${esc(r.lotNo)}` : ''}${r.surveyNo ? ` • Sur: ${esc(r.surveyNo)}` : ''}
                    </div>
                  </td>
                  <td style="padding:8px 10px;text-align:right;">
                    <span class="badge badge-blue num font-bold" style="font-size:12px;">${fmtArea(getLeaseholdAreaTenanted(r))} HAS</span>
                  </td>
                  <td style="padding:8px 10px;text-align:right;font-family:monospace;">${fmtArea(r.areaPerTitle || r['AREA PER TITLE (Has)'])}</td>
                  <td style="padding:8px 10px;text-align:center;">
                    <span class="badge ${String(r.withinRetainedArea).toUpperCase() === 'Y' ? 'badge-green' : 'badge-gray'}">${esc(r.withinRetainedArea || '—')}</span>
                  </td>
                  <td style="padding:8px 10px;">
                    <div style="font-weight:700;color:var(--dar-green,#135d34);">${esc(lhFull || '—')}</div>
                    ${!isAlive && r.newLesseeName ? `<div style="font-size:10.5px;color:#b91c1c;">New: ${esc(r.newLesseeName)}${r.relationshipToTenant ? ` (${esc(r.relationshipToTenant)})` : ''}</div>` : ''}
                  </td>
                  <td style="padding:8px 10px;text-align:center;">
                    <span class="badge ${isAlive ? 'badge-green' : 'badge-amber'}" style="font-size:10.5px;">${esc(r.tenantStatus || 'Alive')}</span>
                  </td>
                  <td style="padding:8px 10px;text-align:center;">
                    <span class="badge badge-gray" style="font-size:10.5px;">${esc(r.gender || '—')}</span>
                  </td>
                  <td style="padding:8px 10px;text-align:center;font-weight:700;">
                    ${esc(r.noOfArbs || '1')}
                  </td>
                  <td style="padding:8px 10px;">
                    <div><strong>Main:</strong> ${esc(r.mainCrops || '—')}${r.auxilliaryCrops ? ` • Aux: ${esc(r.auxilliaryCrops)}` : ''}</div>
                    <div style="font-size:11px;color:var(--text-muted);">${esc(r.tenurialArrangement || r.sharingArrangement || 'Leasehold')}</div>
                  </td>
                  <td style="padding:8px 10px;">
                    <div>${r.leaseInPesos ? `₱${parseNumericValue(r.leaseInPesos).toLocaleString()}` : '—'}</div>
                    <div style="font-size:11px;color:var(--text-muted);">${esc(r.leaseRentalUnit || '—')}</div>
                  </td>
                  <td style="padding:8px 10px;">
                    <span class="badge ${status === 'New' ? 'badge-green' : status === 'Amended' ? 'badge-amber' : 'badge-blue'}">${esc(status)}</span>
                  </td>
                  <td style="padding:8px 10px;font-size:11px;">
                    <div>Contract: ${esc(r.dateContractRegistered || '—')}</div>
                    <div>PLR: ${esc(r.datePlrRegistered || '—')}</div>
                  </td>
                  <td style="padding:8px 10px;text-align:center;">
                    <div><span class="badge badge-gray">${esc(getLeaseholdTargetYear(r) || '—')}</span></div>
                    <div style="font-size:10.5px;color:var(--text-muted);margin-top:2px;">${esc(r.reportMonth || '—')}</div>
                  </td>
                  <td style="padding:8px 10px;max-width:180px;overflow:hidden;text-overflow:ellipsis;" title="${esc(r.remarks)}">
                    ${esc(r.remarks || '—')}
                  </td>
                  <td class="col-actions-sticky" style="padding:8px 10px;text-align:center;white-space:nowrap;position:sticky;right:0;background:#ffffff;box-shadow:-2px 0 4px rgba(0,0,0,0.04);">
                    <button type="button" class="btn btn-secondary btn-xs" data-edit-leasehold="${esc(rowId)}" data-index="${globalIndex}" title="Edit this record">
                      Edit
                    </button>
                    ${isAdmin ? `
                      <button type="button" class="btn btn-danger btn-xs" data-del-leasehold="${esc(rowId)}" data-index="${globalIndex}" title="Delete this record (Admin only)">
                        Delete
                      </button>
                    ` : `
                      <span style="font-size:11px;color:var(--text-muted);margin-left:4px;" title="Users are permitted to encode only. Contact administrator to delete.">🔒</span>
                    `}
                  </td>
                </tr>
              `;
  }).join('')}
          </tbody>
        </table>
      </div>

      <!-- Pagination bottom bar -->
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 4px 4px;font-size:12px;color:var(--text-muted);border-top:1px solid var(--border,#e2e8f0);margin-top:8px;">
        <div>
          Showing <strong>${totalCount === 0 ? 0 : startIndex + 1}</strong> to <strong>${endIndex}</strong> of <strong>${totalCount}</strong> records
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-secondary btn-xs" id="btn-leasehold-bottom-prev" ${currentPage <= 1 ? 'disabled' : ''} style="padding:2px 8px;">◀ Prev</button>
          <span>Page <strong>${currentPage}</strong> of <strong>${totalPages}</strong></span>
          <button type="button" class="btn btn-secondary btn-xs" id="btn-leasehold-bottom-next" ${currentPage >= totalPages ? 'disabled' : ''} style="padding:2px 8px;">Next ▶</button>
        </div>
      </div>
    </div>
  `;
}

export function renderLeaseholdModalHtml(existingRow, rowIndex, ctx) {
  const isEdit = existingRow !== null && existingRow !== undefined;
  const { provinceScope } = ctx || {};
  const effectiveScopeName = provinceScope?.provinceName || null;

  const row = existingRow || {};
  const currentYear = new Date().getFullYear();
  const currentMonthName = new Date().toLocaleString('en-US', { month: 'long' });

  // Default values
  const regVal = row.reg || 'Region VIII';
  const provVal = effectiveScopeName || row.provs || 'Leyte';
  const targetYearVal = row.targetYear || String(currentYear);
  const reportMonthVal = row.reportMonth || currentMonthName;

  return `
    <div style="font-size:12.5px;">
      <!-- Section 1: Location & Jurisdiction -->
      <div class="form-section-title" style="margin-top:0;">1. Location &amp; Jurisdiction</div>
      <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;align-items:end;">
        <div class="form-field">
          <label for="lh-reg">Region (REG)</label>
          <input type="text" id="lh-reg" name="reg" class="form-control" value="${esc(regVal)}" required />
        </div>
        <div class="form-field">
          <label for="lh-provs">Province (PROVS) <span style="color:red">*</span></label>
          ${effectiveScopeName ? `
            <input type="text" id="lh-provs" name="provs" class="form-control form-control-readonly" value="${esc(effectiveScopeName)}" readonly required />
          ` : `
            <select id="lh-provs" name="provs" class="form-control" required>
              <option value="Biliran" ${provVal === 'Biliran' ? 'selected' : ''}>Biliran</option>
              <option value="Eastern Samar" ${provVal === 'Eastern Samar' ? 'selected' : ''}>Eastern Samar</option>
              <option value="Leyte" ${provVal === 'Leyte' ? 'selected' : ''}>Leyte</option>
              <option value="Northern Samar" ${provVal === 'Northern Samar' ? 'selected' : ''}>Northern Samar</option>
              <option value="Samar" ${provVal === 'Samar' ? 'selected' : ''}>Samar</option>
              <option value="Southern Leyte" ${provVal === 'Southern Leyte' ? 'selected' : ''}>Southern Leyte</option>
            </select>
          `}
        </div>
        <div class="form-field">
          <label for="lh-mun">Municipality (MUN) <span style="color:red">*</span></label>
          <input type="text" id="lh-mun" name="mun" class="form-control" value="${esc(row.mun || '')}" placeholder="e.g. Palo, Lawaan, Basey" required />
        </div>
        <div class="form-field">
          <label for="lh-brgy">Barangay (BRGY)</label>
          <input type="text" id="lh-brgy" name="brgy" class="form-control" value="${esc(row.brgy || '')}" placeholder="Barangay name" />
        </div>
        <div class="form-field" style="grid-column:span 2;">
          <label for="lh-marpoConcerned">MARPO Concerned (First Name, Middle Name, Last Name) <span style="color:red">*</span></label>
          <input type="text" id="lh-marpoConcerned" name="marpoConcerned" class="form-control" value="${esc(row.marpoConcerned || '')}" placeholder="First Name, Middle Name, Last Name" list="lh-marpo-concerned-datalist" autocomplete="off" required />
          <datalist id="lh-marpo-concerned-datalist">${(ctx.marpoSuggestions || []).map((n) => `<option value="${esc(n)}"></option>`).join('')}</datalist>
        </div>
      </div>

      <!-- Section 2: Landowner & Landholding Information -->
      <div class="form-section-title" style="margin-top:16px;">2. Landowner &amp; Landholding Details</div>
      <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
        <div class="form-field">
          <label for="lh-loSurname">LO Surname <span style="color:red">*</span></label>
          <input type="text" id="lh-loSurname" name="loSurname" class="form-control" value="${esc(row.loSurname || '')}" placeholder="Landowner Surname" required />
        </div>
        <div class="form-field">
          <label for="lh-loFirstname">LO Firstname</label>
          <input type="text" id="lh-loFirstname" name="loFirstname" class="form-control" value="${esc(row.loFirstname || '')}" placeholder="Landowner First Name" />
        </div>
        <div class="form-field">
          <label for="lh-loMi">LO M.I.</label>
          <input type="text" id="lh-loMi" name="loMi" class="form-control" value="${esc(row.loMi || '')}" placeholder="M.I." maxlength="5" />
        </div>
        <div class="form-field">
          <label for="lh-titleNo">Title No. (TITLE NO.)</label>
          <input type="text" id="lh-titleNo" name="titleNo" class="form-control" value="${esc(row.titleNo || '')}" placeholder="OCT/TCT No." />
        </div>
        <div class="form-field">
          <label for="lh-taxDecNo">Tax Dec No. (TAX DEC NO.)</label>
          <input type="text" id="lh-taxDecNo" name="taxDecNo" class="form-control" value="${esc(row.taxDecNo || '')}" placeholder="Tax Declaration No." />
        </div>
        <div class="form-field">
          <label for="lh-surveyNo">Survey No. (SURVEY NO.)</label>
          <input type="text" id="lh-surveyNo" name="surveyNo" class="form-control" value="${esc(row.surveyNo || '')}" placeholder="Survey Plan No." />
        </div>
        <div class="form-field">
          <label for="lh-lotNo">Lot No. (LOT NO.)</label>
          <input type="text" id="lh-lotNo" name="lotNo" class="form-control" value="${esc(row.lotNo || '')}" placeholder="Lot No." />
        </div>
        <div class="form-field">
          <label for="lh-areaPerTitle">Area Per Title (Has)</label>
          <input type="number" step="0.0001" min="0" id="lh-areaPerTitle" name="areaPerTitle" class="form-control" value="${esc(row.areaPerTitle || '')}" placeholder="0.0000" />
        </div>
        <div class="form-field">
          <label for="lh-areaTenanted">Area Tenanted (Has) <span style="color:red">*</span></label>
          <input type="number" step="0.0001" min="0" id="lh-areaTenanted" name="areaTenanted" class="form-control" value="${esc(row.areaTenanted || '')}" placeholder="0.0000" required />
        </div>
        <div class="form-field">
          <label for="lh-withinRetainedArea">Within Retained Area? (Y,N)</label>
          <select id="lh-withinRetainedArea" name="withinRetainedArea" class="form-control">
            <option value="N" ${String(row.withinRetainedArea).toUpperCase() === 'N' ? 'selected' : ''}>N (No)</option>
            <option value="Y" ${String(row.withinRetainedArea).toUpperCase() === 'Y' ? 'selected' : ''}>Y (Yes)</option>
          </select>
        </div>
      </div>

      <!-- Section 3: Leaseholder / Tenant Profile -->
      <div class="form-section-title" style="margin-top:16px;">3. Leaseholder / Tenant Profile</div>
      <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
        <div class="form-field">
          <label for="lh-leaseholderSurname">Leaseholder Surname <span style="color:red">*</span></label>
          <input type="text" id="lh-leaseholderSurname" name="leaseholderSurname" class="form-control" value="${esc(row.leaseholderSurname || '')}" placeholder="Surname" required />
        </div>
        <div class="form-field">
          <label for="lh-leaseholderFirstname">Leaseholder Firstname <span style="color:red">*</span></label>
          <input type="text" id="lh-leaseholderFirstname" name="leaseholderFirstname" class="form-control" value="${esc(row.leaseholderFirstname || '')}" placeholder="First Name" required />
        </div>
        <div class="form-field">
          <label for="lh-leaseholderMi">Leaseholder M.I.</label>
          <input type="text" id="lh-leaseholderMi" name="leaseholderMi" class="form-control" value="${esc(row.leaseholderMi || '')}" placeholder="M.I." maxlength="5" />
        </div>
        <div class="form-field">
          <label for="lh-tenantStatus">Tenant Status (alive, deceased)</label>
          <select id="lh-tenantStatus" name="tenantStatus" class="form-control">
            <option value="Alive" ${!row.tenantStatus || String(row.tenantStatus).toLowerCase().includes('alive') ? 'selected' : ''}>Alive</option>
            <option value="Deceased" ${row.tenantStatus && String(row.tenantStatus).toLowerCase().includes('deceased') ? 'selected' : ''}>Deceased</option>
          </select>
        </div>
        <div class="form-field">
          <label for="lh-newLesseeName">New Lessee Name (if deceased)</label>
          <input type="text" id="lh-newLesseeName" name="newLesseeName" class="form-control" value="${esc(row.newLesseeName || '')}" placeholder="Surname, First Name, MI" />
        </div>
        <div class="form-field">
          <label for="lh-relationshipToTenant">Relationship to Tenant/Lessee</label>
          <input type="text" id="lh-relationshipToTenant" name="relationshipToTenant" class="form-control" value="${esc(row.relationshipToTenant || '')}" placeholder="e.g. Surviving Spouse, Child" />
        </div>
        <div class="form-field">
          <label for="lh-gender">Gender (M, F)</label>
          <select id="lh-gender" name="gender" class="form-control">
            <option value="M" ${!row.gender || String(row.gender).toUpperCase() === 'M' ? 'selected' : ''}>M (Male)</option>
            <option value="F" ${String(row.gender).toUpperCase() === 'F' ? 'selected' : ''}>F (Female)</option>
          </select>
        </div>
        <div class="form-field">
          <label for="lh-noOfArbs">Number of ARBs</label>
          <input type="number" min="1" step="1" id="lh-noOfArbs" name="noOfArbs" class="form-control" value="${esc(row.noOfArbs || '1')}" />
        </div>
      </div>

      <!-- Section 4: Crops & Tenurial Terms -->
      <div class="form-section-title" style="margin-top:16px;">4. Crops &amp; Tenurial Terms</div>
      <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
        <div class="form-field">
          <label for="lh-mainCrops">Main Crops</label>
          <input type="text" id="lh-mainCrops" name="mainCrops" class="form-control" value="${esc(row.mainCrops || '')}" placeholder="e.g. Palay, Coconut, Corn" />
        </div>
        <div class="form-field">
          <label for="lh-auxilliaryCrops">Auxilliary Crops</label>
          <input type="text" id="lh-auxilliaryCrops" name="auxilliaryCrops" class="form-control" value="${esc(row.auxilliaryCrops || '')}" placeholder="e.g. Banana, Root crops" />
        </div>
        <div class="form-field">
          <label for="lh-sharingArrangement">Sharing Arrangement</label>
          <input type="text" id="lh-sharingArrangement" name="sharingArrangement" class="form-control" value="${esc(row.sharingArrangement || '')}" placeholder="e.g. 75-25, 25% net" />
        </div>
        <div class="form-field">
          <label for="lh-tenurialArrangement">Tenurial Arrangement</label>
          <input type="text" id="lh-tenurialArrangement" name="tenurialArrangement" class="form-control" value="${esc(row.tenurialArrangement || 'Agricultural Leasehold')}" placeholder="Agricultural Leasehold" />
        </div>
        <div class="form-field">
          <label for="lh-leaseRentalUnit">Lease Rental Unit</label>
          <input type="text" id="lh-leaseRentalUnit" name="leaseRentalUnit" class="form-control" value="${esc(row.leaseRentalUnit || '')}" placeholder="e.g. cavans / year, sacks" />
        </div>
        <div class="form-field">
          <label for="lh-leaseInPesos">Lease in Pesos (₱)</label>
          <input type="number" step="0.01" min="0" id="lh-leaseInPesos" name="leaseInPesos" class="form-control" value="${esc(row.leaseInPesos || '')}" placeholder="0.00" />
        </div>
      </div>

      <!-- Section 5: Contract Registration & Reporting -->
      <div class="form-section-title" style="margin-top:16px;">5. Contract Registration &amp; Reporting</div>
      <div class="form-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
        <div class="form-field">
          <label for="lh-statusOfContract">Status of Contract</label>
          <select id="lh-statusOfContract" name="statusOfContract" class="form-control">
            <option value="New" ${!row.statusOfContract || row.statusOfContract === 'New' ? 'selected' : ''}>New</option>
            <option value="Amended" ${row.statusOfContract === 'Amended' ? 'selected' : ''}>Amended</option>
            <option value="Renewal" ${row.statusOfContract === 'Renewal' ? 'selected' : ''}>Renewal</option>
          </select>
        </div>
        <div class="form-field">
          <label for="lh-dateContractRegistered">*Date Contract Registered (mm/dd/yyyy)</label>
          <input type="date" id="lh-dateContractRegistered" name="dateContractRegistered" class="form-control" value="${esc(row.dateContractRegistered || '')}" />
        </div>
        <div class="form-field">
          <label for="lh-datePlrRegistered">*Date PLR Registered (mm/dd/yyyy)</label>
          <input type="date" id="lh-datePlrRegistered" name="datePlrRegistered" class="form-control" value="${esc(row.datePlrRegistered || '')}" />
        </div>
        <div class="form-field">
          <label for="lh-targetYear">Target Year</label>
          <input type="text" id="lh-targetYear" name="targetYear" class="form-control" value="${esc(targetYearVal)}" placeholder="${currentYear}" />
        </div>
        <div class="form-field">
          <label for="lh-reportMonth">Report Month (Words)</label>
          <select id="lh-reportMonth" name="reportMonth" class="form-control">
            ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map(
    (m) => `<option value="${m}" ${reportMonthVal === m ? 'selected' : ''}>${m}</option>`
  ).join('')}
          </select>
        </div>
      </div>

      <div class="form-field" style="margin-top:12px;">
        <label for="lh-remarks">Remarks</label>
        <textarea id="lh-remarks" name="remarks" class="form-control" rows="2" placeholder="Operational notes, status of contract registration, MARPO validation remarks…">${esc(row.remarks || '')}</textarea>
      </div>

      <input type="hidden" id="lh-id" name="id" value="${esc(row.id || '')}" />
      <input type="hidden" id="lh-index" name="index" value="${rowIndex !== null && rowIndex !== undefined ? rowIndex : ''}" />
    </div>
  `;
}

export function generateLeaseholdCsv(rows = []) {
  const headers = [
    'REG',
    'PROVS',
    'MUN',
    'BRGY',
    'LO SURNAME',
    'LO FIRSTNAME',
    'LO MI',
    'TITLE NO.',
    'TAX DEC NO.',
    'SURVEY NO.',
    'LOT NO.',
    'AREA PER TITLE (Has)',
    'AREA TENANTED (Has)',
    'WITHIN RETAINED AREA (Y,N)',
    'LEASEHOLDER SURNAME',
    'LEASEHOLDER FIRSTNAME',
    'LEASEHOLDER MI',
    'TENANT/LESSEE STATUS (alive, deceased)',
    'NEW LESSEE NAME (for deceased Tenant/Lessee) _Surname, First Name, MI',
    'RELATIONSHIP TO TENANT/LESSEE (relationship to original leaseholder)',
    'GENDER (M, F)',
    'Number of ARBs',
    'MAIN CROPS',
    'AUXILLIARY CROPS',
    'SHARING ARRANGEMENT',
    'TENURIAL ARRANGEMENT',
    'STATUS OF CONTRACT (New, Amended, Renewal)',
    '*DATE CONTRACT REGISTERED (mm/dd/yyyy)',
    '*DATE PLR REGISTERED (mm/dd/yyyy)',
    'LEASE RENTAL UNIT',
    'LEASE IN PESOS',
    'TARGET YEAR',
    'Report Month (Words)',
    'REMARKS'
  ];

  const escapeCsv = (val) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };

  const lines = [headers.map(escapeCsv).join(',')];

  for (const r of rows) {
    const values = [
      r.reg || 'Region VIII',
      r.provs || '',
      r.mun || '',
      r.brgy || '',
      r.loSurname || '',
      r.loFirstname || '',
      r.loMi || '',
      r.titleNo || '',
      r.taxDecNo || '',
      r.surveyNo || '',
      r.lotNo || '',
      r.areaPerTitle || '',
      r.areaTenanted || '',
      r.withinRetainedArea || 'N',
      r.leaseholderSurname || '',
      r.leaseholderFirstname || '',
      r.leaseholderMi || '',
      r.tenantStatus || 'Alive',
      r.newLesseeName || '',
      r.relationshipToTenant || '',
      r.gender || 'M',
      r.noOfArbs || '1',
      r.mainCrops || '',
      r.auxilliaryCrops || '',
      r.sharingArrangement || '',
      r.tenurialArrangement || 'Agricultural Leasehold',
      r.statusOfContract || 'New',
      r.dateContractRegistered || '',
      r.datePlrRegistered || '',
      r.leaseRentalUnit || '',
      r.leaseInPesos || '',
      r.targetYear || '',
      r.reportMonth || '',
      r.remarks || ''
    ];
    lines.push(values.map(escapeCsv).join(','));
  }

  return lines.join('\r\n');
}

/**
 * Render the dedicated User Audit & Revision Log History view.
 * Enables staff and administrators to track who edited what LH, previous vs current values,
 * timestamp, province, and milestone tab.
 */
export function renderAuditLogsView({
  logs = [],
  total = 0,
  filters = {},
  page = 1,
  pageSize = 25,
  currentUser = null
}) {
  if (currentUser && currentUser.role !== 'admin') {
    return `
      <div class="view-header">
        <div>
          <h1 class="view-title">📜 User Edit & Revision Log History</h1>
        </div>
      </div>
      <div class="card" style="padding:40px;text-align:center;max-width:540px;margin:40px auto;border-radius:12px;background:var(--bg-surface,#ffffff);border:1px solid var(--border,#e2e8f0);box-shadow:0 4px 12px rgba(0,0,0,0.05);">
        <div style="font-size:42px;margin-bottom:12px;">🔒</div>
        <h2 style="font-size:18px;margin-bottom:8px;color:var(--text-main,#1a202c);">Administrator Access Required</h2>
        <p style="color:var(--text-muted,#718096);font-size:13px;margin:0;">The User Revision and LHID Edit Log History is restricted to administrators only.</p>
      </div>
    `;
  }

  const currentSearch = String(filters.search || '').trim();
  const currentProvince = String(filters.province || 'all').trim();
  const currentTab = String(filters.tabName || 'all').trim();
  const currentAction = String(filters.action || 'all').trim();
  const currentDateRange = String(filters.dateRange || 'all').trim();
  const currentDateFrom = String(filters.dateFrom || '').trim();
  const currentDateTo = String(filters.dateTo || '').trim();

  const totalLogs = total || logs.length;
  const pageNum = Math.max(1, Number(page) || 1);
  const sizeNum = Math.max(10, Number(pageSize) || 25);
  const totalPages = Math.max(1, Math.ceil(totalLogs / sizeNum));
  const startNum = totalLogs === 0 ? 0 : (pageNum - 1) * sizeNum + 1;
  const endNum = Math.min(totalLogs, pageNum * sizeNum);

  const uniqueLhs = new Set(logs.map((l) => l.lhid).filter(Boolean)).size;
  const uniqueUsers = new Set(logs.map((l) => l.user?.email || l.user?.name).filter(Boolean)).size;
  const todayCount = logs.filter((l) => {
    const d = new Date(l.timestamp);
    const today = new Date();
    return d.toDateString() === today.toDateString();
  }).length;

  return `
    <div class="view-header">
      <div>
        <h1 class="view-title">📜 User Edit & Revision Log History</h1>
        <p class="view-subtitle">Audit trail of Landholding (LH) modifications: determine who edited each LHID, previous update vs current update, and exact field diffs.</p>
      </div>
      <div class="view-actions" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" id="btn-export-audit-csv" title="Export filtered audit logs to CSV / Excel">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span>Export Audit Log (CSV)</span>
        </button>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-refresh-audit-logs">
          🔄 Refresh Logs
        </button>
      </div>
    </div>

    <!-- Summary KPI Cards -->
    <div class="kpi-grid" style="margin-bottom:20px;">
      <div class="kpi-card">
        <div class="kpi-label">TOTAL EDITS LOGGED</div>
        <div class="kpi-value text-primary">${totalLogs.toLocaleString()}</div>
        <div class="kpi-caption">Cross-milestone updates</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">LANDHOLDINGS MODIFIED</div>
        <div class="kpi-value text-success">${uniqueLhs.toLocaleString()}</div>
        <div class="kpi-caption">Unique LHIDs with revisions</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">ACTIVE EDITORS</div>
        <div class="kpi-value text-info">${uniqueUsers.toLocaleString()}</div>
        <div class="kpi-caption">Regional & provincial users</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">TODAY'S REVISIONS</div>
        <div class="kpi-value text-warning">${todayCount.toLocaleString()}</div>
        <div class="kpi-caption">Updates recorded today</div>
      </div>
    </div>

    <!-- Filter Toolbar -->
    <div class="card" style="margin-bottom:20px;padding:14px;">
      <div class="audit-filter-bar" style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
        <!-- Search Input -->
        <div style="flex:1;min-width:200px;">
          <input
            id="audit-filter-search"
            type="text"
            class="form-control"
            placeholder="🔍 Search by LHID or User name/email…"
            value="${esc(currentSearch)}"
          />
        </div>

        <!-- Province Filter -->
        <div style="min-width:150px;">
          <select id="audit-filter-province" class="form-control">
            <option value="all" ${currentProvince === 'all' ? 'selected' : ''}>All Provinces</option>
            <option value="Biliran" ${currentProvince === 'Biliran' ? 'selected' : ''}>Biliran</option>
            <option value="Eastern Samar" ${currentProvince === 'Eastern Samar' ? 'selected' : ''}>Eastern Samar</option>
            <option value="Leyte" ${currentProvince === 'Leyte' ? 'selected' : ''}>Leyte</option>
            <option value="Northern Samar" ${currentProvince === 'Northern Samar' ? 'selected' : ''}>Northern Samar</option>
            <option value="Samar" ${currentProvince === 'Samar' ? 'selected' : ''}>Samar (Western)</option>
            <option value="Southern Leyte" ${currentProvince === 'Southern Leyte' ? 'selected' : ''}>Southern Leyte</option>
          </select>
        </div>

        <!-- Milestone / Tab Filter -->
        <div style="min-width:150px;">
          <select id="audit-filter-tab" class="form-control">
            <option value="all" ${currentTab === 'all' ? 'selected' : ''}>All Milestones / Tabs</option>
            <option value="Survey" ${currentTab === 'Survey' ? 'selected' : ''}>Land Survey (Survey)</option>
            <option value="CF(DOC)" ${currentTab === 'CF(DOC)' ? 'selected' : ''}>CF Documentation (CF(DOC))</option>
            <option value="MOV" ${currentTab === 'MOV' ? 'selected' : ''}>Land Valuation (MOV)</option>
            <option value="RegistrationDistribution" ${currentTab === 'RegistrationDistribution' ? 'selected' : ''}>Registration/Distribution</option>
            <option value="Installation" ${currentTab === 'Installation' ? 'selected' : ''}>Installation</option>
            <option value="Leasehold" ${currentTab === 'Leasehold' ? 'selected' : ''}>Agricultural Leasehold</option>
            <option value="Database" ${currentTab === 'Database' ? 'selected' : ''}>Master Database</option>
          </select>
        </div>

        <!-- Action Filter -->
        <div style="min-width:125px;">
          <select id="audit-filter-action" class="form-control">
            <option value="all" ${currentAction === 'all' ? 'selected' : ''}>All Actions</option>
            <option value="update" ${currentAction === 'update' ? 'selected' : ''}>Updates Only</option>
            <option value="create" ${currentAction === 'create' ? 'selected' : ''}>New Records (Create)</option>
            <option value="delete" ${currentAction === 'delete' ? 'selected' : ''}>Deletions Only</option>
          </select>
        </div>

        <!-- Date Range Filter -->
        <div style="min-width:130px;">
          <select id="audit-filter-date" class="form-control">
            <option value="all" ${currentDateRange === 'all' ? 'selected' : ''}>All Time</option>
            <option value="today" ${currentDateRange === 'today' ? 'selected' : ''}>Today</option>
            <option value="week" ${currentDateRange === 'week' ? 'selected' : ''}>Past 7 Days</option>
            <option value="month" ${currentDateRange === 'month' ? 'selected' : ''}>Past 30 Days</option>
            <option value="custom" ${currentDateRange === 'custom' ? 'selected' : ''}>Custom Dates…</option>
          </select>
        </div>

        ${currentDateRange === 'custom' ? `
          <div style="display:flex;gap:6px;align-items:center;">
            <input type="date" id="audit-filter-date-from" class="form-control" style="font-size:12px;padding:4px 8px;width:130px;" value="${esc(currentDateFrom)}"/>
            <span style="font-size:12px;color:var(--text-muted);">to</span>
            <input type="date" id="audit-filter-date-to" class="form-control" style="font-size:12px;padding:4px 8px;width:130px;" value="${esc(currentDateTo)}"/>
            <button type="button" class="btn btn-primary btn-xs" id="btn-apply-custom-dates">Apply</button>
          </div>
        ` : ''}

        <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-audit-filters">
          Clear Filters
        </button>
      </div>
    </div>

    <!-- Audit Log Entries Timeline -->
    <div class="card" style="padding:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;border-bottom:1px solid var(--border);padding-bottom:10px;">
        <h3 style="margin:0;font-size:16px;font-weight:700;">Revisions Feed (${logs.length} displayed of ${totalLogs.toLocaleString()})</h3>
        <span style="font-size:12px;color:var(--text-muted);">Sorted newest first • Instant diff tracking</span>
      </div>

      ${logs.length === 0 ? `
        <div class="empty-state" style="padding:40px 20px;text-align:center;color:var(--text-muted);">
          <div style="font-size:36px;margin-bottom:10px;">📜</div>
          <div style="font-size:16px;font-weight:600;margin-bottom:4px;">No Revision Logs Found</div>
          <div>Edits made to Landholdings will automatically appear here with exact previous vs current field comparisons.</div>
        </div>
      ` : `
        <div class="audit-feed-list" style="display:flex;flex-direction:column;gap:14px;">
          ${logs.map((log) => {
            const dateStr = new Date(log.timestamp).toLocaleString('en-US', {
              dateStyle: 'medium',
              timeStyle: 'short'
            });
            const actionBadgeClass =
              log.action === 'create'
                ? 'badge-blue'
                : log.action === 'delete'
                ? 'badge-danger'
                : 'badge-green';

            return `
              <div class="card audit-entry-card" style="padding:14px;border-left:4px solid var(--accent);background:var(--bg-surface,#ffffff);">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="badge ${actionBadgeClass}" style="text-transform:uppercase;font-size:11px;font-weight:700;padding:2px 8px;">
                      ${esc(log.action)}
                    </span>
                    <span class="badge badge-teal" style="font-size:11px;font-weight:600;">
                      ${esc(log.tabName)}
                    </span>
                    ${log.lhid ? `
                      <button type="button" class="btn btn-ghost btn-sm btn-drawer-link" data-lhid="${esc(log.lhid)}" style="padding:2px 8px;font-family:var(--font-mono);font-size:12px;font-weight:700;color:var(--accent);">
                        LHID: ${esc(formatLhidDisplay(log.lhid))} ↗
                      </button>
                    ` : ''}
                  </div>
                  <div style="font-size:12px;color:var(--text-muted);display:flex;align-items:center;gap:6px;">
                    <span>🕒 ${esc(dateStr)}</span>
                  </div>
                </div>

                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:13px;">
                  <div>
                    <strong style="color:var(--text);">${esc(log.user?.name || 'Staff')}</strong>
                    <span style="color:var(--text-muted);font-size:12px;"> (${esc(log.user?.email || 'user@dar8.gov.ph')})</span>
                    <span class="badge badge-gray" style="font-size:10px;margin-left:4px;">${esc(log.user?.province || 'Region VIII')}</span>
                    <span class="badge badge-outline" style="font-size:10px;margin-left:4px;text-transform:capitalize;">${esc(log.user?.role || 'staff')}</span>
                  </div>
                  <div style="font-size:12px;color:var(--text-muted);">
                    ${log.changes ? `${log.changes.length} field(s) changed` : ''}
                  </div>
                </div>

                ${log.changes && log.changes.length > 0 ? `
                  <div style="overflow-x:auto;border-radius:6px;border:1px solid var(--border);">
                    <table class="table" style="margin:0;font-size:12px;">
                      <thead>
                        <tr style="background:var(--bg-subtle,#f8fafc);">
                          <th style="width:28%;padding:6px 10px;">Field Name</th>
                          <th style="width:36%;padding:6px 10px;color:#c53030;">Previous Value</th>
                          <th style="width:36%;padding:6px 10px;color:#276749;">Current / Updated Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        ${log.changes.map((ch) => `
                          <tr>
                            <td style="padding:6px 10px;font-weight:600;">${esc(ch.label || ch.field)}</td>
                            <td style="padding:6px 10px;background:#fff5f5;color:#c53030;font-family:var(--font-mono);word-break:break-word;">
                              ${esc(ch.oldValue || '— (empty)')}
                            </td>
                            <td style="padding:6px 10px;background:#f0fff4;color:#276749;font-weight:600;font-family:var(--font-mono);word-break:break-word;">
                              ${esc(ch.newValue || '— (empty)')}
                            </td>
                          </tr>
                        `).join('')}
                      </tbody>
                    </table>
                  </div>
                ` : `
                  <div style="font-size:12px;color:var(--text-muted);font-style:italic;">
                    ${esc(log.summary || 'Record modified')}
                  </div>
                `}
              </div>
            `;
          }).join('')}
        </div>
      `}

      <!-- Pagination Controls -->
      <div class="audit-pagination" style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;padding-top:14px;border-top:1px solid var(--border);flex-wrap:wrap;gap:10px;">
        <div style="font-size:13px;color:var(--text-muted);">
          Showing <strong>${startNum}</strong> to <strong>${endNum}</strong> of <strong>${totalLogs.toLocaleString()}</strong> edits logged
        </div>
        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn btn-secondary btn-sm" id="btn-audit-prev-page" ${pageNum <= 1 ? 'disabled' : ''}>
            ◀ Previous
          </button>
          <span style="font-size:12px;font-weight:600;padding:0 6px;">Page ${pageNum} of ${totalPages}</span>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-audit-next-page" ${pageNum >= totalPages ? 'disabled' : ''}>
            Next ▶
          </button>
          <select id="audit-page-size" class="form-control" style="font-size:12px;padding:3px 6px;width:auto;margin-left:8px;">
            <option value="25" ${sizeNum === 25 ? 'selected' : ''}>25 per page</option>
            <option value="50" ${sizeNum === 50 ? 'selected' : ''}>50 per page</option>
            <option value="100" ${sizeNum === 100 ? 'selected' : ''}>100 per page</option>
          </select>
        </div>
      </div>
    </div>
  `;
}


