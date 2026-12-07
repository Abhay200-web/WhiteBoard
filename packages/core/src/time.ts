import { z } from 'zod';

/** One timer run on a task. `endedAt` is null while it is running. Times are epoch milliseconds. */
export const timeEntrySchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  startedAt: z.number().int(),
  endedAt: z.number().int().nullable(),
});
export type TimeEntry = z.infer<typeof timeEntrySchema>;

/** The time log of one task: every run (newest first) and the total of the finished runs. */
export const timeLogSchema = z.object({
  entries: z.array(timeEntrySchema),
  totalMs: z.number().int(),
});
export type TimeLog = z.infer<typeof timeLogSchema>;
