/**
 * Shared UI helpers for MedSupply views.
 * @module public/js/views/shared
 */

import { escapeHtml } from '../charts.js?v=20261210-1';

/**
 * Format effective days to stockout for display.
 * @param {number | null} days - Days to stockout.
 * @returns {string} Display string.
 */
export function formatRunway(days) {
  if (days === null || days === undefined) return 'No demand';
  if (days === 0) return '0 days (Out)';
  return `${days} days`;
}

/**
 * Render a semantic status badge.
 * @param {string} status - CSS status key.
 * @param {string} [label] - Custom text label.
 * @returns {string} Badge HTML.
 */
export function renderBadge(status, label) {
  return `<span class="badge badge-${escapeHtml(status)}">${escapeHtml(label || status)}</span>`;
}

/**
 * Render an accessible "Why?" explanation button.
 * @param {'transfer' | 'procurement' | 'forecast' | 'expiry'} type - Recommendation category.
 * @param {string} id - Recommendation identifier.
 * @param {string} label - Accessible context label.
 * @returns {string} Button HTML.
 */
export function renderWhyButton(type, id, label) {
  return `<button type="button" class="btn btn-ghost btn-sm" data-action="explain" data-explain-type="${escapeHtml(type)}" data-explain-id="${escapeHtml(id)}" aria-label="Why? Explain ${escapeHtml(label)}">Why?</button>`;
}

/**
 * Render the top 4 KPI summary cards.
 * @param {object} kpis - KPI metrics from API.
 * @returns {string} HTML string.
 */
export function renderKpiRow(kpis) {
  return `
    <section class="kpi-grid" aria-label="Key supply metrics">
      <article class="kpi-card">
        <div class="kpi-icon kpi-icon-blue" aria-hidden="true">Rx</div>
        <div>
          <p class="kpi-label">Medicines Tracked</p>
          <p class="kpi-value">${escapeHtml(kpis.totalMedicinesTracked)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.totalUsableUnits)} total usable units</p>
        </div>
      </article>
      <article class="kpi-card kpi-card-critical">
        <div class="kpi-icon kpi-icon-critical" aria-hidden="true">!</div>
        <div>
          <p class="kpi-label">At Risk of Stockout</p>
          <p class="kpi-value">${escapeHtml(kpis.atRiskWithin7Days)}</p>
          <p class="kpi-sub">Within 7 days across facilities</p>
        </div>
      </article>
      <article class="kpi-card kpi-card-warning">
        <div class="kpi-icon kpi-icon-warning" aria-hidden="true">◷</div>
        <div>
          <p class="kpi-label">Expiring Soon</p>
          <p class="kpi-value">${escapeHtml(kpis.expiringSoonItems)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.totalExpiringUnused)} units projected unused</p>
        </div>
      </article>
      <article class="kpi-card kpi-card-info">
        <div class="kpi-icon kpi-icon-cyan" aria-hidden="true">⇄</div>
        <div>
          <p class="kpi-label">Suggested Transfers</p>
          <p class="kpi-value">${escapeHtml(kpis.suggestedTransfers)}</p>
          <p class="kpi-sub">${escapeHtml(kpis.procurementOrdersNeeded)} procurement gaps</p>
        </div>
      </article>
    </section>
  `;
}
