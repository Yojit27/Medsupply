/**
 * Main client controller: hash navigation, event delegation, Why? dialog, and Reset.
 * @module public/js/main
 */

import {
  approveTransfer,
  fetchAllSupplyData,
  fetchExplanation,
  rejectTransfer,
  resetSimulation
} from './api.js';
import { escapeHtml } from './charts.js';
import {
  renderDashboardView,
  renderInventoryView,
  renderPredictionsView,
  renderProcurementView,
  renderRedistributionView
} from './views.js';

const VALID_ROUTES = new Set([
  'dashboard',
  'inventory',
  'predictions',
  'redistribution',
  'procurement'
]);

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

/**
 * Show an accessible status notification banner.
 * @param {string} message - Message text.
 * @param {boolean} [isError=false] - Whether this is an error notice.
 */
function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.classList.toggle('visible', Boolean(message));
  statusBanner.classList.toggle('error', isError);
}

/**
 * Parse route name from location hash.
 * @returns {string} Active route key.
 */
function parseRouteFromHash() {
  const raw = window.location.hash.replace(/^#/, '').toLowerCase();
  return VALID_ROUTES.has(raw) ? raw : 'dashboard';
}

const ROUTE_TITLES = {
  dashboard: 'Dashboard',
  inventory: 'Inventory',
  predictions: 'Predictions',
  redistribution: 'Redistribution',
  procurement: 'Procurement'
};

/**
 * Synchronize sidebar active styles, aria-current attributes, and document title.
 * @param {string} route - Active route.
 */
function updateSidebarNav(route) {
  document.title = `MedSupply — ${ROUTE_TITLES[route] || 'Dashboard'}`;
  const links = document.querySelectorAll('.nav-link[data-route]');
  for (const link of links) {
    const isActive = link.dataset.route === route;
    link.classList.toggle('active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  }
}

/**
 * Apply updated evaluation data from a transfer decision without extra GET round trips.
 * @param {object} res - Response payload from /approve or /reject.
 */
function applyDecisionUpdate(res) {
  appState.inventoryData = {
    ...appState.inventoryData,
    kpis: res.kpis,
    inventory: res.inventory
  };
  appState.predictionsData = {
    ...appState.predictionsData,
    kpis: res.kpis,
    forecasts: res.forecasts,
    procurement: res.procurement
  };
  appState.transfersData = {
    ...appState.transfersData,
    transfers: res.transfers,
    history: res.history
  };
  renderCurrentView();
}

/**
 * Render the active page into `#view-root`.
 */
function renderCurrentView() {
  if (!appState.inventoryData || !appState.predictionsData || !appState.transfersData) {
    return;
  }

  updateSidebarNav(appState.route);

  switch (appState.route) {
    case 'inventory':
      viewRoot.innerHTML = renderInventoryView(appState);
      break;
    case 'predictions':
      viewRoot.innerHTML = renderPredictionsView(appState);
      break;
    case 'redistribution':
      viewRoot.innerHTML = renderRedistributionView(appState);
      break;
    case 'procurement':
      viewRoot.innerHTML = renderProcurementView(appState);
      break;
    case 'dashboard':
    default:
      viewRoot.innerHTML = renderDashboardView(appState);
      break;
  }
}

/**
 * Refresh all supply state from the API and re-render.
 */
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

/**
 * Open the accessible "Why?" dialog for a recommendation.
 * @param {'transfer' | 'procurement' | 'forecast' | 'expiry'} type - Recommendation type.
 * @param {string} id - Recommendation ID.
 * @param {HTMLElement | null} triggerEl - Element to restore focus to on close.
 */
async function openWhyModal(type, id, triggerEl) {
  lastFocusedTrigger = triggerEl;
  whyTitleEl.textContent = 'Loading explanation...';
  whySourceBadge.textContent = 'Analyzing';
  whySourceBadge.className = 'badge badge-info';
  whyExplanationText.textContent = 'Gathering engine metrics and generating explanation...';
  whyEvidenceGrid.innerHTML = '';

  if (typeof whyDialog.showModal === 'function') {
    whyDialog.showModal();
  }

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
        (ev) => `
        <div class="evidence-item">
          <dt>${escapeHtml(ev.label)}</dt>
          <dd>${escapeHtml(ev.value)}</dd>
        </div>`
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
  if (whyDialog.open) {
    whyDialog.close();
  }
  if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') {
    lastFocusedTrigger.focus();
  }
}

// Event listeners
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
  if (lastFocusedTrigger && typeof lastFocusedTrigger.focus === 'function') {
    lastFocusedTrigger.focus();
  }
});

viewRoot.addEventListener('click', async (event) => {
  const btn = event.target.closest('[data-action]');
  if (!btn) return;

  const action = btn.dataset.action;

  if (action === 'toggle-chart-table') {
    appState.forecastChartAsTable = !appState.forecastChartAsTable;
    renderCurrentView();
    return;
  }

  if (action === 'explain') {
    await openWhyModal(btn.dataset.explainType, btn.dataset.explainId, btn);
    return;
  }

  if (action === 'approve-transfer') {
    btn.disabled = true;
    try {
      const res = await approveTransfer(btn.dataset.transferId);
      applyDecisionUpdate(res);
      showStatus(
        `Approved transfer of ${res.transfer.quantity} ${res.transfer.unit} of ${res.transfer.medicineName} to ${res.transfer.toFacilityName}. Stock and forecasts updated.`
      );
    } catch (err) {
      showStatus(err.message || 'Failed to approve transfer.', true);
      btn.disabled = false;
    }
    return;
  }

  if (action === 'reject-transfer') {
    btn.disabled = true;
    try {
      const res = await rejectTransfer(btn.dataset.transferId);
      applyDecisionUpdate(res);
      showStatus(
        `Rejected transfer ${res.transfer.id}. Recommendations updated.`
      );
    } catch (err) {
      showStatus(err.message || 'Failed to reject transfer.', true);
      btn.disabled = false;
    }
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

// Boot
appState.route = parseRouteFromHash();
loadAndRender();
