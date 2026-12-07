import { z } from 'zod';

/** Whether the Host is connected to Google Drive, and the account to share folders with. */
export const driveConnectionSchema = z.object({
  connected: z.boolean(),
  serviceAccountEmail: z.string().nullable(),
});
export type DriveConnection = z.infer<typeof driveConnectionSchema>;

/** One file or folder in Google Drive. Sizes are in bytes; Google Docs have no size. */
export const driveItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  size: z.number().nullable(),
  modifiedAt: z.string().nullable(),
});
export type DriveItem = z.infer<typeof driveItemSchema>;

/** The items in one folder, or at the top (shared with the Host) when `folderId` is null. */
export const driveItemListSchema = z.object({
  folderId: z.string().nullable(),
  items: z.array(driveItemSchema),
});
export type DriveItemList = z.infer<typeof driveItemListSchema>;

/** The fields of a Google service account key file that the Host uses. Other fields are ignored. */
export const driveKeySchema = z.object({
  type: z.literal('service_account'),
  client_email: z.string().email(),
  private_key: z.string().includes('PRIVATE KEY'),
  token_uri: z.string().url(),
});
export type DriveKey = z.infer<typeof driveKeySchema>;

/** The number of items shared with the service account, from the owner's connection test. */
export const driveTestSchema = z.object({ sharedItems: z.number().int() });

/** A new folder inside a Drive folder the person can see. */
export const driveCreateFolderSchema = z.object({
  parentId: z.string().min(1).max(200),
  name: z.string().trim().min(1).max(200),
});
export type DriveCreateFolder = z.infer<typeof driveCreateFolderSchema>;
