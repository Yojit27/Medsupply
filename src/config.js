/**
 * Runtime configuration loader.
 * Supports optional local `.env` loading without external dependencies,
 * validates model identifiers, and never logs secrets.
 * @module config
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_PORT,
  DEFAULT_RATE_LIMIT_MAX,
  DEFAULT_RATE_LIMIT_WINDOW_MS,
  GEMINI_TIMEOUT_MS
} from './constants.js';

const SAFE_MODEL_RE = /^[A-Za-z0-9._-]+$/;

/**
 * Load key=value pairs from `.env` in CWD into `process.env` without
 * overriding variables already set in the environment.
 * @param {string} [envPath] - Optional explicit path to `.env`.
 */
export function loadDotEnvIfPresent(envPath = path.resolve(process.cwd(), '.env')) {
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || Object.hasOwn(process.env, key)) continue;

    let value = line.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

/**
 * Parse a positive integer from an environment variable string.
 * @param {string | undefined} rawValue - Raw environment variable value.
 * @param {number} fallback - Default value when invalid or unset.
 * @returns {number} Positive integer configuration value.
 */
function parsePositiveInt(rawValue, fallback) {
  if (!rawValue) return fallback;
  const parsed = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Validate Gemini model name against safe identifier characters.
 * @param {string | undefined} rawModel - Raw GEMINI_MODEL value.
 * @returns {string} Safe model identifier.
 */
function parseGeminiModel(rawModel) {
  const trimmed = (rawModel || '').trim();
  return SAFE_MODEL_RE.test(trimmed) ? trimmed : DEFAULT_GEMINI_MODEL;
}

/**
 * Build runtime configuration object from environment variables.
 * @param {NodeJS.ProcessEnv} [env=process.env] - Environment object.
 * @returns {{
 *   port: number,
 *   nodeEnv: string,
 *   geminiApiKey: string,
 *   geminiModel: string,
 *   geminiTimeoutMs: number,
 *   rateLimitWindowMs: number,
 *   rateLimitMax: number
 * }} Configuration object.
 */
export function loadConfig(env = process.env) {
  return {
    port: parsePositiveInt(env.PORT, DEFAULT_PORT),
    nodeEnv: env.NODE_ENV || 'development',
    geminiApiKey: (env.GEMINI_API_KEY || '').trim(),
    geminiModel: parseGeminiModel(env.GEMINI_MODEL),
    geminiTimeoutMs: parsePositiveInt(env.GEMINI_TIMEOUT_MS, GEMINI_TIMEOUT_MS),
    rateLimitWindowMs: parsePositiveInt(
      env.RATE_LIMIT_WINDOW_MS,
      DEFAULT_RATE_LIMIT_WINDOW_MS
    ),
    rateLimitMax: parsePositiveInt(env.RATE_LIMIT_MAX, DEFAULT_RATE_LIMIT_MAX)
  };
}
