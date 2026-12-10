/**
 * Client-side API helper for MedSupply.
 * @module public/js/api
 */

/**
 * Execute a JSON request against the MedSupply API.
 * @param {string} url - Endpoint URL.
 * @param {RequestInit} [options] - Fetch options.
 * @returns {Promise<any>} Parsed JSON response.
 */
async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

/**
 * Fetch all data needed to render the MedSupply views.
 * @returns {Promise<{ inventoryData: object, predictionsData: object, transfersData: object }>} Combined API snapshot.
 */
export async function fetchAllSupplyData() {
  const [inventoryData, predictionsData, transfersData] = await Promise.all([
    requestJson('/api/inventory'),
    requestJson('/api/predictions'),
    requestJson('/api/transfers')
  ]);
  return { inventoryData, predictionsData, transfersData };
}

/**
 * Approve a recommended transfer.
 * @param {string} transferId - Transfer ID.
 * @returns {Promise<object>} Updated state response.
 */
export function approveTransfer(transferId) {
  return requestJson(`/api/transfers/${encodeURIComponent(transferId)}/approve`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

/**
 * Reject a recommended transfer.
 * @param {string} transferId - Transfer ID.
 * @returns {Promise<object>} Updated state response.
 */
export function rejectTransfer(transferId) {
  return requestJson(`/api/transfers/${encodeURIComponent(transferId)}/reject`, {
    method: 'POST',
    body: JSON.stringify({})
  });
}

/**
 * Reset simulation back to fixed-seed baseline.
 * @returns {Promise<object>} Reset confirmation.
 */
export function resetSimulation() {
  return requestJson('/api/reset', {
    method: 'POST',
    body: JSON.stringify({})
  });
}

/**
 * Request a plain-English explanation for a recommendation or forecast.
 * @param {'transfer' | 'procurement' | 'forecast' | 'expiry'} type - Recommendation category.
 * @param {string} id - Recommendation identifier.
 * @returns {Promise<object>} Explanation payload.
 */
export function fetchExplanation(type, id) {
  return requestJson('/api/explain', {
    method: 'POST',
    body: JSON.stringify({ type, id })
  });
}
