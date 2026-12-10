/**
 * Pure SVG visualizations and accessible text table builders for MedSupply.
 * Uses external CSS classes only (strict CSP compliant).
 * @module public/js/charts
 */

const CHART_W = 460;
const CHART_H = 210;
const PAD = { left: 38, right: 16, top: 18, bottom: 28 };
const SERIES_STYLES = [
  { lineClass: 'chart-line-critical', swatchClass: 'swatch-critical' },
  { lineClass: 'chart-line-secondary', swatchClass: 'swatch-secondary' },
  { lineClass: 'chart-line-tertiary', swatchClass: 'swatch-tertiary' }
];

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
 * Select up to 3 representative forecast series for the chart.
 * @param {Array<object>} forecasts - Full forecasts list.
 * @returns {Array<{ forecast: object, lineClass: string, swatchClass: string }>} Chart series.
 */
function selectForecastChartSeries(forecasts) {
  const medXA = forecasts.find((f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x');
  const otherCritical = forecasts.find(
    (f) =>
      f.id !== medXA?.id &&
      f.effectiveDaysToStockout !== null &&
      f.effectiveDaysToStockout > 0 &&
      f.effectiveDaysToStockout <= 7
  );
  const surplus =
    forecasts.find((f) => f.facilityId === 'fac-b' && f.medicineId === 'med-x') ||
    forecasts.find((f) => f.usableUnits >= 40);

  const unique = [];
  const seen = new Set();
  for (const candidate of [medXA, otherCritical, surplus, ...forecasts]) {
    if (unique.length >= 3) break;
    if (
      candidate &&
      !seen.has(candidate.id) &&
      unique.length < 3 &&
      (candidate.dailyDemand > 0 || candidate === medXA)
    ) {
      seen.add(candidate.id);
      unique.push(candidate);
    }
  }

  return unique.map((forecast, index) => ({ forecast, ...SERIES_STYLES[index] }));
}

function buildForecastSvgMarkup(series) {
  const maxStock = Math.max(
    20,
    ...series.flatMap((s) => s.forecast.projectionSeries.map((pt) => pt.projectedStock))
  );
  const yMax = Math.ceil(maxStock / 25) * 25;
  const plotW = CHART_W - PAD.left - PAD.right;
  const plotH = CHART_H - PAD.top - PAD.bottom;
  const toX = (day) => PAD.left + (day / 14) * plotW;
  const toY = (val) => PAD.top + plotH - (Math.min(yMax, Math.max(0, val)) / yMax) * plotH;

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => Math.round(yMax * ratio))
    .map((tick) => {
      const y = toY(tick).toFixed(1);
      return `<line x1="${PAD.left}" y1="${y}" x2="${CHART_W - PAD.right}" y2="${y}" class="chart-grid-line" /><text x="${PAD.left - 6}" y="${Number(y) + 4}" text-anchor="end" class="chart-axis-label">${tick}</text>`;
    })
    .join('');

  const xLabels = [0, 3, 7, 10, 14]
    .map((day) => {
      const x = toX(day).toFixed(1);
      return `<text x="${x}" y="${CHART_H - 8}" text-anchor="middle" class="chart-axis-label">${day === 0 ? 'Today' : `Day ${day}`}</text>`;
    })
    .join('');

  const paths = series
    .map(({ forecast, lineClass }) => {
      const d = forecast.projectionSeries
        .map(
          (pt, idx) =>
            `${idx === 0 ? 'M' : 'L'} ${toX(pt.day).toFixed(1)} ${toY(pt.projectedStock).toFixed(1)}`
        )
        .join(' ');
      return `<path d="${d}" class="${lineClass}" />`;
    })
    .join('');

  const lead = series[0]?.forecast;
  let callout = '';
  if (lead?.effectiveDaysToStockout > 0 && lead.effectiveDaysToStockout <= 14) {
    const cx = Math.min(
      CHART_W - 135,
      Math.max(PAD.left + 10, toX(lead.effectiveDaysToStockout) - 48)
    );
    const cy = Math.max(PAD.top + 4, toY(0) - 42);
    callout = `<g><rect x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" width="128" height="26" rx="6" class="chart-callout-bg" /><text x="${(cx + 64).toFixed(1)}" y="${(cy + 17).toFixed(1)}" text-anchor="middle" class="chart-callout-text">Stockout in ${escapeHtml(lead.effectiveDaysToStockout)}d</text></g>`;
  }

  return `<svg class="chart-svg" viewBox="0 0 ${CHART_W} ${CHART_H}" role="img" aria-label="14-day projected medicine stockout forecast chart. Switch to the text table alternative for exact numbers."><title>14-Day Predictive Stockout Forecast</title>${gridLines}${xLabels}${paths}${callout}</svg>`;
}

function buildForecastTableMarkup(series) {
  const headers = series
    .map(
      ({ forecast }) =>
        `<th scope="col">${escapeHtml(forecast.medicineName)} (${escapeHtml(forecast.facilityName)})</th>`
    )
    .join('');
  const rows = [0, 2, 4, 7, 10, 14]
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

  return `<table class="data-table"><caption class="sr-only">14-day projected remaining stock quantities by day</caption><thead><tr><th scope="col">Horizon</th>${headers}</tr></thead><tbody>${rows}</tbody></table>`;
}

/**
 * Render the 14-day Predictive Stockout Forecast SVG chart + text table alternative.
 * @param {Array<object>} forecasts - Forecast items.
 * @param {boolean} showTable - Whether the text table alternative is active.
 * @returns {string} HTML string.
 */
export function renderForecastChartAndTable(forecasts, showTable) {
  const series = selectForecastChartSeries(forecasts);
  if (series.length === 0)
    return '<p class="panel-subtitle">No forecast series available.</p>';

  const legend = series
    .map(
      ({ forecast, swatchClass }) =>
        `<span class="legend-item"><span class="legend-swatch ${swatchClass}" aria-hidden="true"></span><span>${escapeHtml(forecast.medicineName)} (${escapeHtml(forecast.facilityName)})</span></span>`
    )
    .join('');

  return `
    <div class="chart-legend">${legend}</div>
    <div id="forecast-chart-visual" class="${showTable ? 'hidden' : ''}">${buildForecastSvgMarkup(series)}</div>
    <div id="forecast-chart-table-wrap" class="table-wrap ${showTable ? '' : 'hidden'}">${buildForecastTableMarkup(series)}</div>
  `;
}

/**
 * Render the Facility Inventory Overview SVG network map.
 * @param {Array<object>} facilities - Facilities list.
 * @param {Array<object>} forecasts - Forecasts list.
 * @param {Array<object>} transfers - Recommended transfers.
 * @returns {string} HTML string.
 */
export function renderFacilityNetworkMap(facilities, forecasts, transfers) {
  const facilityMap = new Map(facilities.map((f) => [f.id, f]));
  const arcs = transfers
    .slice(0, 4)
    .map((t) => {
      const from = facilityMap.get(t.fromFacilityId);
      const to = facilityMap.get(t.toFacilityId);
      if (!from || !to) return '';
      const [x1, y1, x2, y2] = [
        from.coords.x * 3.6,
        from.coords.y * 2.0,
        to.coords.x * 3.6,
        to.coords.y * 2.0
      ];
      return `<path d="M ${x1} ${y1} Q ${(x1 + x2) / 2} ${Math.min(y1, y2) - 24} ${x2} ${y2}" class="network-arc" />`;
    })
    .join('');

  const nodes = facilities
    .map((f) => {
      const list = forecasts.filter((fc) => fc.facilityId === f.id);
      const crit = list.filter((fc) => fc.riskStatus === 'critical').length;
      const total = list.reduce((sum, fc) => sum + fc.usableUnits, 0);
      const cls =
        crit > 0
          ? 'network-node-critical'
          : list.some((fc) => fc.riskStatus === 'warning')
            ? 'network-node-warning'
            : 'network-node-healthy';
      const [cx, cy] = [f.coords.x * 3.6, f.coords.y * 2.0];
      const [labelY, subY] = cy > 110 ? [cy + 22, cy + 35] : [cy - 16, cy - 3];
      return `<g><circle cx="${cx}" cy="${cy}" r="11" class="${cls}" /><text x="${cx}" y="${labelY}" text-anchor="middle" class="network-label">${escapeHtml(f.shortName)}</text><text x="${cx}" y="${subY}" text-anchor="middle" class="network-sublabel">${total} units · ${crit} critical</text></g>`;
    })
    .join('');

  const summary = facilities
    .map((f) => {
      const list = forecasts.filter((fc) => fc.facilityId === f.id);
      const total = list.reduce((sum, fc) => sum + fc.usableUnits, 0);
      const crit = list.filter((fc) => fc.riskStatus === 'critical').length;
      return `<li><strong>${escapeHtml(f.shortName)}</strong> (${escapeHtml(f.region)}): ${total} usable units, ${crit} critical item(s)</li>`;
    })
    .join('');

  return `<svg class="chart-svg" viewBox="0 0 360 190" role="img" aria-label="Facility inventory network showing stock status across Facility A, B, and C and active transfer routes."><title>Facility Network Overview</title>${arcs}${nodes}</svg><ul class="sr-only">${summary}</ul>`;
}
