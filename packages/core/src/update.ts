import { z } from 'zod';

/** A release version as the Host reports it: `major.minor.patch`. */
export const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;

/**
 * The installer the Host offers to its desktop apps (`GET /host/update`). `null` when the owner
 * has not uploaded one.
 */
export const updateManifestSchema = z.object({
  version: z.string().regex(RELEASE_VERSION),
  /** SHA-256 of the installer file, lower-case hex. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  size: z.number().int().positive(),
  fileName: z.string(),
  uploadedAt: z.number().int(),
});
export type UpdateManifest = z.infer<typeof updateManifestSchema>;
