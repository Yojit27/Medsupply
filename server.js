/**
 * MedSupply HTTP server entry point.
 * Serves both the JSON API and static frontend from a single Express process.
 * @module server
 */

import { loadConfig, loadDotEnvIfPresent } from './src/config.js';
import { createApp } from './src/app.js';

loadDotEnvIfPresent();
const config = loadConfig();
const app = createApp({ config });

app.listen(config.port, () => {
  console.log(`MedSupply listening on port ${config.port} (${config.nodeEnv})`);
});
