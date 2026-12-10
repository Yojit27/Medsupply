/**
 * Pure SVG visualizations and accessible text table builders for MedSupply.
 * Avoids inline styles so strict Helmet CSP (`style-src 'self'`) is respected.
 * @module public/js/charts
 */

/**
 * Escape HTML special characters for safe template interpolation.
 * @param {unknown} value - Value to escape.
 * @returns {string} Escaped string.
 */
export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Select up to 3 representative forecast series to display on the chart:
 * prioritize Medicine X at Facility A, plus next most critical and a surplus comparison.
 * @param {Array<object>} forecasts - Full forecasts list.
 * @returns {Array<{ forecast: object, lineClass: string, swatchClass: string }>} Selected chart series.
 */
export function selectForecastChartSeries(forecasts) {
  const medXA = forecasts.find((f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x');
  const otherCritical = forecasts.find(
    (f) =>
      f.id !== medXA?.id &&
      f.effectiveDaysToStockout !== null &&
      f.effectiveDaysToStockout > 0 &&
      f.effectiveDaysToStockout <= 7
  );
  const surplus = forecasts.find(
    (f) => f.facilityId === 'fac-b' && f.medicineId === 'med-x'
  ) || forecasts.find((f) => f.usableUnits >= 40);

  const chosen = [medXA, otherCritical, surplus].filter(Boolean);
  // Deduplicate if needed
  const unique = [];
  const seen = new Set();
  for (const item of chosen) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      unique.push(item);
    }
  }
  for (const item of forecasts) {
    if (unique.length >= 3) break;
    if (!seen.has(item.id) && item.dailyDemand > 0) {
      seen.add(item.id);
      unique.push(item);
    }
  }

  const classes = [
    { lineClass: 'chart-line-critical', swatchClass: 'swatch-critical' },
    { lineClass: 'chart-line-secondary', swatchClass: 'swatch-secondary' },
    { lineClass: 'chart-line-tertiary', swatchClass: 'swatch-tertiary' }
  ];

  return unique.map((forecast, index) => ({
    forecast,
    lineClass: classes[index].lineClass,
    swatchClass: classes[index].swatchClass
  }));
}

/**
 * Render the 14-day Predictive Stockout Forecast SVG chart + accessible text table alternative.
 * @param {Array<object>} forecasts - Forecast items.
 * @param {boolean} showTable - Whether the text table alternative is active.
 * @returns {string} HTML string containing legend, SVG chart, and text table alternative.
 */
export function renderForecastChartAndTable(forecasts, showTable) {
  const series = selectForecastChartSeries(forecasts);
  if (series.length === 0) {
    return '<p class="panel-subtitle">No forecast series available.</p>';
  }

  const maxStock = Math.max(
    20,
    ...series.flatMap((s) => s.forecast.projectionSeries.map((pt) => pt.projectedStock))
  );
  const yMax = Math.ceil(maxStock / 25) * 25;

  const width = 460;
  const height = 210;
  const padLeft = 38;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const toX = (day) => padLeft + (day / 14) * plotW;
  const toY = (val) => padTop + plotH - (Math.min(yMax, Math.max(0, val)) / yMax) * plotH;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(yMax * ratio));
  const xTicks = [0, 3, 7, 10, 14];

  const gridLines = yTicks
    .map((tick) => {
      const y = toY(tick).toFixed(1);
      return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" class="chart-grid-line" />
              <text x="${padLeft - 6}" y="${Number(y) + 4}" text-anchor="end" class="chart-axis-label">${tick}</text>`;
    })
    .join('');

  const xLabels = xTicks
    .map((day) => {
      const x = toX(day).toFixed(1);
      const label = day === 0 ? 'Today' : `Day ${day}`;
      return `<text x="${x}" y="${height - 8}" text-anchor="middle" class="chart-axis-label">${label}</text>`;
    })
    .join('');

  const paths = series
    .map(({ forecast, lineClass }) => {
      const points = forecast.projectionSeries
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.day).toFixed(1)} ${toY(pt.projectedStock).toFixed(1)}`)
        .join(' ');
      return `<path d="${points}" class="${lineClass}" />`;
    })
    .join('');

  // Callout badge on first critical series hitting 0 within 14 days
  let callout = '';
  const leadSeries = series[0]?.forecast;
  if (
    leadSeries &&
    leadSeries.effectiveDaysToStockout !== null &&
    leadSeries.effectiveDaysToStockout > 0 &&
    leadSeries.effectiveDaysToStockout <= 14
  ) {
    const cx = Math.min(width - 135, Math.max(padLeft + 10, toX(leadSeries.effectiveDaysToStockout) - 48));
    const cy = Math.max(padTop + 4, toY(0) - 42);
    callout = `
      <g>
        <rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="128" height="26" rx="6" class="chart-callout-bg" />
        <text x="${(cx + 64).toFixed(1)}" y="${(cy + 17).toFixed(1)}" text-anchor="middle" class="chart-callout-text">
          Stockout in ${escapeHtml(leadSeries.effectiveDaysToStockout)}d
        </text>
      </g>
    `;
  }

  const legendHtml = series
    .map(
      ({ forecast, swatchClass }) => `
      <span class="legend-item">
        <span class="legend-swatch ${swatchClass}" aria-hidden="true"></span>
        <span>${escapeHtml(forecast.medicineName)} (${escapeHtml(forecast.facilityName)})</span>
      </span>`
    )
    .join('');

  const tableRows = [0, 2, 4, 7, 10, 14]
    .map((day) => {
      const cells = series
        .map(({ forecast }) => {
          const pt = forecast.projectionSeries.find((p) => p.day === day);
          return `<td>${pt ? escapeHtml(pt.projectedStock) : '0'} ${escapeHtml(forecast.unit)}</td>`;
        })
        .join('');
      return `<tr><th scope="row">${day === 0 ? 'Today (Day 0)' : `Day ${day}`}</th>${cells}</tr>`;
    })
    .join('');

  const tableHeaders = series
    .map(
      ({ forecast }) =>
        `<th scope="col">${escapeHtml(forecast.medicineName)} (${escapeHtml(forecast.facilityName)})</th>`
    )
    .join('');

  return `
    <div class="chart-legend">${legendHtml}</div>
    <div id="forecast-chart-visual" class="${showTable ? 'hidden' : ''}">
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="14-day projected medicine stockout forecast chart. Switch to the text table alternative for exact numbers.">
        <title>14-Day Predictive Stockout Forecast</title>
        ${gridLines}
        ${xLabels}
        ${paths}
        ${callout}
      </svg>
    </div>
    <div id="forecast-chart-table-wrap" class="table-wrap ${showTable ? '' : 'hidden'}">
      <table class="data-table">
        <caption class="sr-only">14-day projected remaining stock quantities by day</caption>
        <thead>
          <tr>
            <th scope="col">Horizon</th>
            ${tableHeaders}
          </tr>
        </thead>
        <tbody>
          ${tableRows}
        </tbody>
      </table>
    </div>
  `;
}

/**
 * Render the Facility Inventory Overview SVG network map showing facility risk
 * status and active recommended transfer paths.
 * @param {Array<object>} facilities - Facilities list.
 * @param {Array<object>} forecasts - Forecasts list.
 * @param {Array<object>} transfers - Recommended transfers.
 * @returns {string} HTML string with SVG network and accessible summary.
 */
export function renderFacilityNetworkMap(facilities, forecasts, transfers) {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));

  const arcs = transfers
    .slice(0, 4)
    .map((t) => {
      const from = facilityMap.get(t.fromFacilityId);
      const to = facilityMap.get(t.toFacilityId);
      if (!from || !to) return '';
      const x1 = from.coords.x * 3.6;
      const y1 = from.coords.y * 2.0;
      const x2 = to.coords.x * 3.6;
      const y2 = to.coords.y * 2.0;
      const mx = (x1 + x2) / 2;
      const my = Math.min(y1, y2) - 24;
      return `<path d="M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}" class="network-arc" />`;
    })
    .join('');

  const nodes = facilities
    .map((f) => {
      const facForecasts = forecasts.filter((fc) => fc.facilityId === f.id);
      const criticalCount = facForecasts.filter((fc) => fc.riskStatus === 'critical').length;
      const totalUnits = facForecasts.reduce((sum, fc) => sum + fc.usableUnits, 0);
      const nodeClass =
        criticalCount > 0
          ? 'network-node-critical'
          : facForecasts.some((fc) => fc.riskStatus === 'warning')
            ? 'network-node-warning'
            : 'network-node-healthy';

      const cx = f.coords.x * 3.6;
      const cy = f.coords.y * 2.0;
      const labelY = cy > 110 ? cy + 22 : cy - 16;
      const subY = cy > 110 ? cy + 35 : cy - 3;

      return `
        <g>
          <circle cx="${cx}" cy="${cy}" r="11" class="${nodeClass}" />
          <text x="${cx}" y="${labelY}" text-anchor="middle" class="network-label">${escapeHtml(f.shortName)}</text>
          <text x="${cx}" y="${subY}" text-anchor="middle" class="network-sublabel">${totalUnits} units · ${criticalCount} critical</text>
        </g>
      `;
    })
    .join('');

  const summaryList = facilities
    .map((f) => {
      const facForecasts = forecasts.filter((fc) => fc.facilityId === f.id);
      const totalUnits = facForecasts.reduce((sum, fc) => sum + fc.usableUnits, 0);
      const criticalCount = facForecasts.filter((fc) => fc.riskStatus === 'critical').length;
      return `<li><strong>${escapeHtml(f.shortName)}</strong> (${escapeHtml(f.region)}): ${totalUnits} usable units, ${criticalCount} critical item(s)</li>`;
    })
    .join('');

  return `
    <svg class="chart-svg" viewBox="0 0 360 190" role="img" aria-label="Facility inventory network showing stock status across Facility A, B, and C and active transfer routes.">
      <title>Facility Network Overview</title>
      ${arcs}
      ${nodes}
    </svg>
    <ul class="sr-only">${summaryList}</ul>
  `;
}
