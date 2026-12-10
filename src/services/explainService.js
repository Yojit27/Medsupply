/**
 * Recommendation explainability service with bounded LRU+TTL caching.
 * Uses Gemini REST API with timeout when GEMINI_API_KEY is set, falling back
 * to the deterministic engine template on any failure.
 * @module services/explainService
 */

import {
  DEFAULT_GEMINI_MODEL,
  EXPLAIN_CACHE_MAX_ENTRIES,
  EXPLAIN_CACHE_TTL_MS,
  GEMINI_MAX_OUTPUT_TOKENS,
  GEMINI_TEMPERATURE,
  GEMINI_TIMEOUT_MS
} from '../constants.js';
import { buildEngineTemplate } from './explainTemplates.js';
import { createLruTtlCache } from './lruCache.js';

const defaultExplainCache = createLruTtlCache({
  maxEntries: EXPLAIN_CACHE_MAX_ENTRIES,
  ttlMs: EXPLAIN_CACHE_TTL_MS
});

async function rephraseWithGemini(
  templateText,
  { apiKey, model, fetchImpl = fetch, timeoutMs = GEMINI_TIMEOUT_MS }
) {
  if (!apiKey) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text:
                'Rephrase the healthcare supply recommendation in 2-3 clear sentences. ' +
                'Always preserve the facility name, cause, suggested action, and every number verbatim.'
            }
          ]
        },
        contents: [{ role: 'user', parts: [{ text: templateText }] }],
        generationConfig: {
          temperature: GEMINI_TEMPERATURE,
          maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS
        }
      })
    });

    if (!response.ok) return null;
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === 'string' && text.trim() ? text.trim() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Generate or serve a cached explanation for a recommendation or forecast.
 * @param {{ type: string, id: string }} request - Recommendation selector.
 * @param {object} snapshot - Current supply store snapshot.
 * @param {object} [config] - Gemini, cache, and fetch overrides.
 * @returns {Promise<object>} Explanation payload.
 */
export async function explainRecommendation(request, snapshot, config = {}) {
  const bundle = buildEngineTemplate(request, snapshot);
  const model = config.geminiModel || DEFAULT_GEMINI_MODEL;
  const cache = config.cache ?? defaultExplainCache;
  const cacheKey = `${snapshot.version ?? 1}:${request.type}:${request.id}:${model}:${Boolean(config.geminiApiKey)}`;

  const cached = cache.get(cacheKey);
  if (cached) {
    return { ...cached, cached: true };
  }

  let explanation = bundle.templateText;
  let source = 'template';

  if (config.geminiApiKey) {
    const rephrased = await rephraseWithGemini(bundle.templateText, {
      apiKey: config.geminiApiKey,
      model,
      fetchImpl: config.fetchImpl,
      timeoutMs: config.timeoutMs ?? config.geminiTimeoutMs ?? GEMINI_TIMEOUT_MS
    });
    if (rephrased) {
      explanation = rephrased;
      source = 'gemini';
    }
  }

  const payload = {
    title: bundle.title,
    explanation,
    template: bundle.templateText,
    source,
    cached: false,
    evidence: bundle.evidence
  };

  if (source === 'gemini' || !config.geminiApiKey) {
    cache.set(cacheKey, payload);
  }
  return payload;
}
