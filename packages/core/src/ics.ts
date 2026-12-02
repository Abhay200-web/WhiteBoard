// Calendar export (Phase D): tasks with a due date as an iCalendar (RFC 5545) file, which Outlook,
// Google Calendar and Apple Calendar can open or import.

/** A task as the calendar needs it. Dates are epoch milliseconds. */
export interface CalendarTask {
  id: string;
  title: string;
  startAt: number | null;
  dueAt: number | null;
  priority: string;
  statusName: string;
  projectName: string;
  /** Names of the people assigned to the task. */
  assignees: string[];
}

/** A task without a due date has no place in a calendar and is left out. */
const MIN_LENGTH_MS = 30 * 60 * 1000;

/** `20261202T170000Z`, the UTC form iCalendar uses for date-times. */
export function icsDateTime(ms: number): string {
  return new Date(ms)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');
}

/** Escapes a text value: backslash, semicolon, comma and line breaks, as RFC 5545 requires. */
export function icsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r\n|\r|\n/g, '\\n');
}

/**
 * Lines are at most 75 octets; a longer line continues on the next line, which starts with a
 * space. A character is never split in the middle.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let size = 0;
  let limit = 75;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > limit) {
      parts.push(current);
      current = '';
      size = 0;
      limit = 74; // the continuation starts with a space, which counts too
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** The calendar file for `tasks`; `name` is the calendar's name, `now` the time it was made. */
export function taskCalendar(name: string, tasks: CalendarTask[], now: number): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Whiteboard//Tasks//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
  ];
  for (const task of tasks) {
    if (task.dueAt === null) continue;
    const start = task.startAt ?? task.dueAt;
    // A task due at its start still needs a visible block of time.
    const end = Math.max(task.dueAt, start + MIN_LENGTH_MS);
    const who = task.assignees.length ? task.assignees.join(', ') : 'nobody';
    lines.push(
      'BEGIN:VEVENT',
      `UID:${task.id}@whiteboard`,
      `DTSTAMP:${icsDateTime(now)}`,
      `DTSTART:${icsDateTime(start)}`,
      `DTEND:${icsDateTime(end)}`,
      `SUMMARY:${icsText(task.title)}`,
      `DESCRIPTION:${icsText(
        `Project: ${task.projectName}\nStatus: ${task.statusName}\nPriority: ${task.priority}\nAssigned to: ${who}`,
      )}`,
      `CATEGORIES:${icsText(task.projectName)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
