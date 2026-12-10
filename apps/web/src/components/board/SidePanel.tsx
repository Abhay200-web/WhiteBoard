import type { DragEvent, ReactNode, Ref } from 'react';

/**
 * A panel at the board's right edge (Unsorted, Trash), as in Milanote: the canvas grey with a
 * hairline on its left, a serif title with a count, Close on the right, and the cards below.
 */
export function SidePanel({
  label,
  count,
  onClose,
  ref,
  children,
}: {
  label: string;
  count?: number;
  onClose: () => void;
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <aside
      ref={ref}
      aria-label={label}
      className="flex w-[272px] shrink-0 flex-col gap-3 overflow-y-auto bg-bg px-4 pb-4 shadow-[-1px_0_0_rgba(0,0,0,0.08)]"
    >
      <div className="sticky top-0 z-10 -mx-4 flex items-baseline gap-2 bg-bg px-4 pt-4 pb-1">
        <h2 className="font-serif text-[15.3px] font-semibold tracking-[-0.18px]">{label}</h2>
        {count !== undefined && <span className="text-[10.8px] text-faint">{count}</span>}
        <button
          type="button"
          onClick={onClose}
          className="ml-auto text-[10.8px] font-semibold text-muted hover:text-text"
        >
          Close
        </button>
      </div>
      {children}
    </aside>
  );
}

/** A card shown small and inactive in a side panel; drag it out, or press the action under it. */
export function PanelCard({
  height,
  onDragStart,
  action,
  onAction,
  children,
}: {
  height: number;
  onDragStart: (e: DragEvent) => void;
  action: string;
  onAction: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <div
        draggable
        onDragStart={onDragStart}
        className="cursor-grab overflow-hidden bg-surface shadow-card"
        style={{ height: Math.max(32, Math.min(height, 140)) }}
      >
        <div inert className="h-full w-full">
          {children}
        </div>
      </div>
      <button
        type="button"
        onClick={onAction}
        className="self-end text-[10.8px] font-semibold text-muted hover:text-text"
      >
        {action}
      </button>
    </>
  );
}
