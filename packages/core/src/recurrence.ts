import { z } from 'zod';

/** How often a task repeats once it is done. `null` on a task means it does not repeat. */
export const RECURRENCES = ['daily', 'weekly', 'monthly'] as const;
export type Recurrence = (typeof RECURRENCES)[number];
export const recurrenceSchema = z.enum(RECURRENCES).nullable();

/**
 * The same time one period later, in this computer's time zone: a day, a week or a calendar
 * month. Month ends follow JavaScript's rule (31 January plus one month is early March).
 */
export function nextOccurrence(time: number, rule: Recurrence): number {
  const d = new Date(time);
  if (rule === 'daily') d.setDate(d.getDate() + 1);
  else if (rule === 'weekly') d.setDate(d.getDate() + 7);
  else d.setMonth(d.getMonth() + 1);
  return d.getTime();
}
