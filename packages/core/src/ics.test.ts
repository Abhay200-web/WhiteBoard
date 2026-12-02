import { describe, expect, it } from 'vitest';

import { foldLine, icsDateTime, icsText, taskCalendar, type CalendarTask } from './ics';

const task = (over: Partial<CalendarTask> = {}): CalendarTask => ({
  id: 't1',
  title: 'Logo concepts',
  startAt: null,
  dueAt: Date.UTC(2026, 11, 2, 17),
  priority: 'high',
  statusName: 'In progress',
  projectName: 'Logo for Client X',
  assignees: ['Ada', 'Mia'],
  ...over,
});

const octets = (line: string) => new TextEncoder().encode(line).length;

describe('iCalendar text', () => {
  it('writes date-times in UTC without separators', () => {
    expect(icsDateTime(Date.UTC(2026, 11, 2, 17))).toBe('20261202T170000Z');
  });

  it('escapes backslash, semicolon, comma and line breaks', () => {
    const input = 'a,b;c\\d' + '\n' + 'e';
    const escaped = 'a\\,b\\;c\\\\d' + '\\n' + 'e';
    expect(icsText(input)).toBe(escaped);
  });

  it('folds long lines at 75 octets and never splits a character', () => {
    const ascii = 'x'.repeat(200);
    const folded = foldLine(ascii);
    const lines = folded.split('\r\n');
    expect(lines.every((line) => octets(line) <= 75)).toBe(true);
    expect(lines.slice(1).every((line) => line.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe(ascii);

    const accents = 'é'.repeat(80); // two octets each
    const parts = foldLine(accents).split('\r\n');
    expect(parts.every((line) => octets(line) <= 75)).toBe(true);
    expect(foldLine(accents).replace(/\r\n /g, '')).toBe(accents);
  });
});

describe('the calendar file', () => {
  it('holds one event per task with a due date, starting at its start time', () => {
    const start = Date.UTC(2026, 11, 1, 9);
    const ics = taskCalendar(
      'Whiteboard tasks',
      [task({ startAt: start }), task({ id: 't2', dueAt: null })],
      Date.UTC(2026, 11, 1, 8),
    );
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics).toContain('UID:t1@whiteboard');
    expect(ics).toContain('DTSTART:20261201T090000Z');
    expect(ics).toContain('DTEND:20261202T170000Z');
    expect(ics).toContain('SUMMARY:Logo concepts');
    // Long lines are folded; compare the unfolded text.
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain(
      'DESCRIPTION:Project: Logo for Client X\\nStatus: In progress\\nPriority: high\\nAssigned to: Ada\\, Mia',
    );
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('gives a task due at its start a block of at least 30 minutes', () => {
    const due = Date.UTC(2026, 11, 2, 17);
    const ics = taskCalendar('x', [task({ startAt: due, dueAt: due })], due);
    expect(ics).toContain('DTEND:20261202T173000Z');
  });
});
