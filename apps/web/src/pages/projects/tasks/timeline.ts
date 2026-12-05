import type { DependencyEdge, Task } from '@whiteboard/core';

const DAY = 86_400_000;
/** The shortest timeline shown, in days. */
const MIN_DAYS = 7;

/** Where one task's bar sits: `left` and `width` in percent of the timeline, `row` from 0. */
export interface TimelineBar {
  task: Task;
  row: number;
  left: number;
  width: number;
}

/** One "waits for" arrow: from the end of the prerequisite's bar to the start of the dependent's. */
export interface TimelineArrow {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface TimelineLayout {
  bars: TimelineBar[];
  arrows: TimelineArrow[];
  /** Position of today's line in percent, or null when today is outside the range. */
  todayLeft: number | null;
  rangeStart: number;
  rangeEnd: number;
  /** Tasks without a due date, which cannot be placed. */
  undated: number;
}

/** Local midnight of the day a timestamp falls on. */
const startOfDay = (time: number) => {
  const d = new Date(time);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/**
 * Places the dated tasks on a timeline: one row per task, sorted by start. A bar runs from the
 * start date (or the due date, if there is none) to the due date, at least one day wide. The
 * range covers every bar with a day either side and at least a week in all. Arrows join each
 * prerequisite to the task that waits for it, when both are on the timeline.
 */
export function timelineLayout(
  tasks: Task[],
  edges: DependencyEdge[],
  now: number,
): TimelineLayout {
  const dated = tasks
    .filter((t) => t.dueAt !== null)
    .map((task) => {
      const start = task.startAt ?? task.dueAt!;
      return { task, start, end: Math.max(task.dueAt!, start) };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end || a.task.title.localeCompare(b.task.title));
  const undated = tasks.length - dated.length;

  if (dated.length === 0) {
    const rangeStart = startOfDay(now);
    return {
      bars: [],
      arrows: [],
      todayLeft: null,
      rangeStart,
      rangeEnd: rangeStart + MIN_DAYS * DAY,
      undated,
    };
  }

  const rangeStart = startOfDay(Math.min(...dated.map((d) => d.start))) - DAY;
  const latestEnd = Math.max(...dated.map((d) => d.end));
  const rangeEnd = Math.max(startOfDay(latestEnd) + 2 * DAY, rangeStart + MIN_DAYS * DAY);
  const span = rangeEnd - rangeStart;
  const pct = (time: number) => ((time - rangeStart) / span) * 100;

  const bars: TimelineBar[] = dated.map(({ task, start, end }, row) => {
    const left = pct(start);
    return { task, row, left, width: Math.max(pct(end) - left, pct(start + DAY) - left) };
  });
  const rowOf = new Map(bars.map((bar) => [bar.task.id, bar]));

  const arrows: TimelineArrow[] = [];
  for (const edge of edges) {
    const before = rowOf.get(edge.dependsOnId);
    const after = rowOf.get(edge.taskId);
    if (!before || !after) continue;
    arrows.push({
      x1: before.left + before.width,
      y1: before.row + 0.5,
      x2: after.left,
      y2: after.row + 0.5,
    });
  }

  const todayLeft = now >= rangeStart && now <= rangeEnd ? pct(now) : null;
  return { bars, arrows, todayLeft, rangeStart, rangeEnd, undated };
}
