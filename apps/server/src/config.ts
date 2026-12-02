import path from 'node:path';

import { HOST_HTTPS_PORT, HOST_PORT } from '@whiteboard/core';

export interface ServerConfig {
  host: string;
  port: number;
  /** The encrypted listener; 0 turns it off. */
  httpsPort: number;
  dataDir: string;
  /** Sign-in attempts per address per minute. Tests raise it: they sign in many people from one address. */
  authRateMax: number;
}

/** Reads dev/runtime settings from the environment (see `.env.example`). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env.WB_PORT ?? HOST_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`WB_PORT must be a port number, got "${env.WB_PORT}"`);
  }
  const httpsPort = Number(env.WB_HTTPS_PORT ?? HOST_HTTPS_PORT);
  if (!Number.isInteger(httpsPort) || httpsPort < 0 || httpsPort > 65535) {
    throw new Error(
      `WB_HTTPS_PORT must be a port number (0 turns HTTPS off), got "${env.WB_HTTPS_PORT}"`,
    );
  }
  const authRateMax = Number(env.WB_AUTH_RATE_MAX ?? 10);
  if (!Number.isInteger(authRateMax) || authRateMax < 1) {
    throw new Error(
      `WB_AUTH_RATE_MAX must be a whole number above 0, got "${env.WB_AUTH_RATE_MAX}"`,
    );
  }
  return {
    authRateMax,
    // Listen on the LAN so other office PCs can reach the Host.
    host: env.WB_HOST ?? '0.0.0.0',
    port,
    httpsPort,
    dataDir: path.resolve(env.WB_DATA_DIR ?? '.data'),
  };
}
