import { z } from 'zod';

/** `GET /host/info` — public; used by Host discovery and the version check (spec §8). */
export const hostInfoSchema = z.object({
  /** `null` until `/setup` has created the workspace. */
  workspaceName: z.string().nullable(),
  serverVersion: z.string(),
  setupDone: z.boolean(),
  /** The encrypted listener's port, or `null` when HTTPS is off. */
  httpsPort: z.number().int().nullable(),
  /** The Host certificate's fingerprint (`sha256:<hex>` of the DER certificate), or `null`. Desktop apps pin it. */
  certFingerprint: z.string().nullable(),
});
export type HostInfo = z.infer<typeof hostInfoSchema>;
