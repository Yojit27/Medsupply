/**
 * Main client controller: hash navigation, event delegation, Why? dialog, and Reset.
 * Never blocks initial page render on Gemini; /api/explain is fetched asynchronously
 * only when the user opens a "Why?" explanation panel.
 * @module public/js/main
 */

import {
  approveTransfer,
  fetchAllSupplyData,
  fetchExplanation,
  rejectTransfer,
  resetSimulation
} from './api.js?v=20261210-1';
import { escapeHtml } from './charts.js?v=20261210-1';
import { renderDashboardView } from './views/dashboardView.js?v=20261210-1';
import { renderExpiryView } from './views/expiryView.js?v=20261210-1';
import { renderInventoryView } from './views/inventoryView.js?v=20261210-1';
import { renderPredictionsView } from './views/predictionsView.js?v=20261210-1';
import { renderProcurementView } from './views/procurementView.js?v=20261210-1';
import { renderRedistributionView } from './views/redistributionView.js?v=20261210-1';

const ROUTE_RENDERERS = {
  dashboard: { title: 'Dashboard', render: renderDashboardView },
  inventory: { title: 'Inventory', render: renderInventoryView },
  expiry: { title: 'Expiry Actions', render: renderExpiryView },
  predictions: { title: 'Predictions', render: renderPredictionsView },
  redistribution: { title: 'Redistribution', render: renderRedistributionView },
  procurement: { title: 'Procurement', render: renderProcurementView }
};

const appState = {
  route: 'dashboard',
  inventoryData: null,
  predictionsData: null,
  transfersData: null,
  inventoryFacilityFilter: 'all',
  inventoryStatusFilter: 'all',
  forecastChartAsTable: false
};

const viewRoot = document.getElementById('view-root');
const statusBanner = document.getElementById('status-banner');
const resetBtn = document.getElementById('reset-btn');
const whyDialog = document.getElementById('why-dialog');
const whyCloseBtn = document.getElementById('why-close-btn');
const whyTitleEl = document.getElementById('why-dialog-title');
const whySourceBadge = document.getElementById('why-source-badge');
const whyExplanationText = document.getElementById('why-explanation-text');
const whyEvidenceGrid = document.getElementById('why-evidence-grid');

let lastFocusedTrigger = null;

function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.classList.toggle('visible', Boolean(message));
  statusBanner.classList.toggle('error', isError);
}

function parseRouteFromHash() {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  return Object.hasOwn(ROUTE_RENDERERS, raw) ? raw : 'dashboard';
}

function updateSidebarNav(route) {
  const entry = ROUTE_RENDERERS[route] || ROUTE_RENDERERS.dashboard;
  document.title = `MedSupply — ${entry.title}`;
  for (const link of document.querySelectorAll('.nav-link[data-route]')) {
    const isActive = link.dataset.route === route;
    link.classList.toggle('active', isActive);
    if (isActive) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function renderCurrentView() {
  if (!appState.inventoryData || !appState.predictionsData || !appState.transfersData) return;
  updateSidebarNav(appState.route);
  const entry = ROUTE_RENDERERS[appState.route] || ROUTE_RENDERERS.dashboard;
  viewRoot.innerHTML = entry.render(appState);
}

function applyDecisionUpdate(res) {
  appState.inventoryData = {
    ...appState.inventoryData,
    kpis: res.kpis,
    inventory: res.inventory,
    expiryActions: res.expiryActions
  };
  appState.predictionsData = {
    ...appState.predictionsData,
    kpis: res.kpis,
    forecasts: res.forecasts,
    procurement: res.procurement,
    expiryActions: res.expiryActions
  };
  appState.transfersData = {
    ...appState.transfersData,
    transfers: res.transfers,
    history: res.history
  };
  renderCurrentView();
}

async function loadAndRender() {
  try {
    const data = await fetchAllSupplyData();
    appState.inventoryData = data.inventoryData;
    appState.predictionsData = data.predictionsData;
    appState.transfersData = data.transfersData;
    renderCurrentView();
  } catch (err) {
    showStatus(err.message || 'Unable to load MedSupply data.', true);
  }
}

async function openWhyModal(type, id, triggerEl) {
  lastFocusedTrigger = triggerEl;
  whyTitleEl.textContent = 'Loading explanation...';
  whySourceBadge.textContent = 'Analyzing';
  whySourceBadge.className = 'badge badge-info';
  whyExplanationText.textContent = 'Gathering engine metrics and generating explanation...';
  whyEvidenceGrid.innerHTML = '';
  if (typeof whyDialog.showModal === 'function') whyDialog.showModal();

  try {
    const result = await fetchExplanation(type, id);
    whyTitleEl.textContent = result.title;
    whyExplanationText.textContent = result.explanation;
    whySourceBadge.textContent =
      result.source === 'gemini' ? 'AI Rephrased (Gemini)' : 'Engine Template';
    whySourceBadge.className =
      result.source === 'gemini' ? 'badge badge-healthy' : 'badge badge-info';
    whyEvidenceGrid.innerHTML = result.evidence
      .map(
        (ev) =>
          `<div class="evidence-item"><dt>${escapeHtml(ev.label)}</dt><dd>${escapeHtml(ev.value)}</dd></div>`
      )
      .join('');
  } catch (err) {
    whyTitleEl.textContent = 'Explanation unavailable';
    whyExplanationText.textContent = err.message || 'Could not load explanation.';
    whySourceBadge.textContent = 'Error';
    whySourceBadge.className = 'badge badge-critical';
  }
}

function closeWhyModal() {
  if (whyDialog.open) whyDialog.close();
  if (lastFocusedTrigger?.focus) lastFocusedTrigger.focus();
}

async function handleTransferAction(btn, action) {
  btn.disabled = true;
  try {
    const fn = action === 'approve-transfer' ? approveTransfer : rejectTransfer;
    const res = await fn(btn.dataset.transferId);
    applyDecisionUpdate(res);
    const verb = action === 'approve-transfer' ? 'Approved' : 'Rejected';
    showStatus(
      `${verb} transfer of ${res.transfer.quantity} ${res.transfer.unit} of ${res.transfer.medicineName}. Stock and forecasts updated.`
    );
  } catch (err) {
    showStatus(err.message || 'Transfer action failed.', true);
    btn.disabled = false;
  }
}

window.addEventListener('hashchange', () => {
  appState.route = parseRouteFromHash();
  renderCurrentView();
});

resetBtn.addEventListener('click', async () => {
  resetBtn.disabled = true;
  try {
    await resetSimulation();
    appState.inventoryFacilityFilter = 'all';
    appState.inventoryStatusFilter = 'all';
    await loadAndRender();
    showStatus('Simulation reset to fixed baseline seed.');
  } catch (err) {
    showStatus(err.message || 'Failed to reset simulation.', true);
  } finally {
    resetBtn.disabled = false;
  }
});

whyCloseBtn.addEventListener('click', closeWhyModal);
whyDialog.addEventListener('cancel', () => {
  if (lastFocusedTrigger?.focus) lastFocusedTrigger.focus();
});

viewRoot.addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === 'toggle-chart-table') {
    appState.forecastChartAsTable = !appState.forecastChartAsTable;
    renderCurrentView();
  } else if (action === 'explain') {
    await openWhyModal(btn.dataset.explainType, btn.dataset.explainId, btn);
  } else if (action === 'approve-transfer' || action === 'reject-transfer') {
    await handleTransferAction(btn, action);
  }
});

viewRoot.addEventListener('change', (event) => {
  const target = event.target;
  if (target.dataset.action === 'filter-facility') {
    appState.inventoryFacilityFilter = target.value;
    renderCurrentView();
  } else if (target.dataset.action === 'filter-status') {
    appState.inventoryStatusFilter = target.value;
    renderCurrentView();
  }
});

appState.route = parseRouteFromHash();
loadAndRender();
