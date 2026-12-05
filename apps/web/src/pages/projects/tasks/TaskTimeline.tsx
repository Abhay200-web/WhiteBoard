import type { DependencyEdge, Task } from '@whiteboard/core';

import { timelineLayout } from './timeline';

/** Height of one task row in pixels (the arrows use the same rows). */
const ROW = 32;

const formatDay = (time: number) =>
  new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

/**
 * Tasks as bars from their start to their due date, one row each, with an arrow from every
 * prerequisite to the task waiting for it and a line for today. Tasks without a due date are
 * counted under the chart; clicking a bar or a name opens the task.
 */
export function TaskTimeline({
  tasks,
  edges,
  onOpen,
}: {
  tasks: Task[];
  edges: DependencyEdge[];
  onOpen: (task: Task) => void;
}) {
  const layout = timelineLayout(tasks, edges, Date.now());
  const height = layout.bars.length * ROW;
  const dates = `${formatDay(layout.rangeStart)} to ${formatDay(layout.rangeEnd)}`;

  if (layout.bars.length === 0) {
    return (
      <p className="mt-2 text-sm text-muted">
        No tasks with a due date to show on the timeline.
        {layout.undated > 0 && ` ${layout.undated} without a due date are not shown.`}
      </p>
    );
  }

  return (
    <div className="mt-4">
      <p className="mb-2 text-xs text-muted">{dates}</p>
      <div className="grid grid-cols-[minmax(0,14rem)_1fr] gap-x-3">
        <ul>
          {layout.bars.map((bar) => (
            <li key={bar.task.id} className="flex h-8 items-center">
              <button
                type="button"
                className="truncate text-left text-sm text-accent underline"
                onClick={() => onOpen(bar.task)}
              >
                {bar.task.title}
              </button>
            </li>
          ))}
        </ul>
        <div className="relative" style={{ height }}>
          {layout.bars.map((bar) => (
            <button
              key={bar.task.id}
              type="button"
              aria-label={`${bar.task.title}, ${formatDay(bar.task.startAt ?? bar.task.dueAt!)} to ${formatDay(bar.task.dueAt!)}`}
              className="absolute h-5 min-w-2 rounded bg-accent/70 hover:bg-accent focus-visible:outline-2"
              style={{ top: bar.row * ROW + 6, left: `${bar.left}%`, width: `${bar.width}%` }}
              onClick={() => onOpen(bar.task)}
            />
          ))}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible"
            viewBox={`0 0 100 ${layout.bars.length}`}
            preserveAspectRatio="none"
          >
            {layout.arrows.map((arrow, i) => (
              <line
                key={i}
                x1={arrow.x1}
                y1={arrow.y1}
                x2={arrow.x2}
                y2={arrow.y2}
                vectorEffect="non-scaling-stroke"
                strokeWidth={1.5}
                className="stroke-muted"
              />
            ))}
          </svg>
          {layout.todayLeft !== null && (
            <div
              title="Today"
              className="pointer-events-none absolute top-0 bottom-0 w-px bg-danger"
              style={{ left: `${layout.todayLeft}%` }}
            />
          )}
        </div>
      </div>
      {layout.undated > 0 && (
        <p className="mt-3 text-xs text-muted">
          {layout.undated} without a due date are not shown.
        </p>
      )}
    </div>
  );
}
