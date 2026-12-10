import type { DragEvent, ReactNode, Ref } from 'react';

/**
 * The Unsorted panel's frame, as Milanote's (measured 2026-12-10): 341 px of canvas grey with a
 * hairline on its left, a 45 px header with a hairline under it, the title centred, Close on the
 * right.
 */
export function SidePanel({
  label,
  onClose,
  ref,
  children,
}: {
  label: string;
  onClose: () => void;
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <aside
      ref={ref}
      aria-label={label}
      className="flex w-[341px] shrink-0 flex-col overflow-y-auto bg-bg shadow-[inset_1px_0_0_rgba(0,0,0,0.08)]"
    >
      <div className="sticky top-0 z-10 flex h-[45px] shrink-0 items-center justify-center bg-bg shadow-[inset_1px_-1px_0_rgba(0,0,0,0.08)]">
        <h2 className="text-[14.4px] font-semibold text-muted">{label}</h2>
        <button
          type="button"
          onClick={onClose}
          className="absolute right-[18px] text-[10.8px] text-muted hover:text-text"
        >
          Close
        </button>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">{children}</div>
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
