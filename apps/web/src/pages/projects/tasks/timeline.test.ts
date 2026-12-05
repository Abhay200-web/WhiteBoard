import type { DependencyEdge, Task } from '@whiteboard/core';
import { describe, expect, it } from 'vitest';

import { timelineLayout } from './timeline';

const DAY = 86_400_000;
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const task = (id: string, title: string, startAt: number | null, dueAt: number | null) =>
  ({ id, title, startAt, dueAt }) as unknown as Task;

const NOW = day(2027, 3, 10);

describe('timelineLayout', () => {
  it('places each dated task on its own row, sorted by start, with bars inside the range', () => {
    const layout = timelineLayout(
      [
        task('b', 'Ink', day(2027, 3, 12), day(2027, 3, 15)),
        task('a', 'Sketch', day(2027, 3, 8), day(2027, 3, 11)),
      ],
      [],
      NOW,
    );
    expect(layout.bars.map((b) => b.task.id)).toEqual(['a', 'b']);
    expect(layout.bars.map((b) => b.row)).toEqual([0, 1]);
    for (const bar of layout.bars) {
      expect(bar.left).toBeGreaterThanOrEqual(0);
      expect(bar.left + bar.width).toBeLessThanOrEqual(100);
      expect(bar.width).toBeGreaterThan(0);
    }
    expect(layout.bars[0]!.left).toBeLessThan(layout.bars[1]!.left);
  });

  it('uses the due date as a one-day bar when the task has no start date', () => {
    const layout = timelineLayout([task('a', 'Sketch', null, day(2027, 3, 11))], [], NOW);
    const bar = layout.bars[0]!;
    const oneDay = (DAY / (layout.rangeEnd - layout.rangeStart)) * 100;
    expect(bar.width).toBeCloseTo(oneDay, 5);
  });

  it('counts tasks without a due date instead of placing them', () => {
    const layout = timelineLayout(
      [task('a', 'Sketch', null, day(2027, 3, 11)), task('b', 'Someday', null, null)],
      [],
      NOW,
    );
    expect(layout.bars).toHaveLength(1);
    expect(layout.undated).toBe(1);
  });

  it('spans at least a week, and today is marked only when it is in range', () => {
    const inside = timelineLayout([task('a', 'Sketch', null, day(2027, 3, 11))], [], NOW);
    expect(inside.rangeEnd - inside.rangeStart).toBeGreaterThanOrEqual(7 * DAY);
    expect(inside.todayLeft).not.toBeNull();

    const later = timelineLayout([task('a', 'Sketch', null, day(2027, 9, 1))], [], NOW);
    expect(later.todayLeft).toBeNull();
  });

  it('draws an arrow from each prerequisite to the task that waits, when both are shown', () => {
    const tasks = [
      task('a', 'Sketch', day(2027, 3, 8), day(2027, 3, 10)),
      task('b', 'Ink', day(2027, 3, 11), day(2027, 3, 14)),
      task('x', 'Not dated', null, null),
    ];
    const edges: DependencyEdge[] = [
      { taskId: 'b', dependsOnId: 'a' },
      { taskId: 'b', dependsOnId: 'x' }, // x is not on the timeline: no arrow
    ];
    const layout = timelineLayout(tasks, edges, NOW);
    expect(layout.arrows).toHaveLength(1);
    const arrow = layout.arrows[0]!;
    const a = layout.bars[0]!;
    const b = layout.bars[1]!;
    expect(arrow.x1).toBeCloseTo(a.left + a.width, 5);
    expect(arrow.y1).toBe(0.5);
    expect(arrow.x2).toBeCloseTo(b.left, 5);
    expect(arrow.y2).toBe(1.5);
  });

  it('is empty, with a week-long range, when nothing has a due date', () => {
    const layout = timelineLayout([task('a', 'Someday', null, null)], [], NOW);
    expect(layout.bars).toEqual([]);
    expect(layout.undated).toBe(1);
    expect(layout.rangeEnd - layout.rangeStart).toBe(7 * DAY);
  });
});
