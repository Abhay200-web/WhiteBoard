import { cn } from '@whiteboard/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A button that opens a small Milanote-style menu under it (or beside it, `side="right"`).
 * The menu closes on Escape, on a click outside, and when one of its commands calls `close`.
 */
export function MenuButton({
  label,
  title,
  className,
  side = 'below',
  children,
}: {
  /** What the button shows; when it is not text, give `title` for its name. */
  label: ReactNode;
  title?: string;
  className?: string;
  side?: 'below' | 'right';
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={title}
        title={title}
        onClick={() => setOpen(!open)}
        className={className}
      >
        {label}
      </button>
      {open && (
        <div
          className={cn(
            'absolute z-40 min-w-44 rounded-[10.8px] bg-surface px-[5.4px] py-[3.6px] shadow-menu',
            side === 'below' ? 'top-full right-0 mt-1.5' : 'top-0 left-full ml-2',
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** One command in a MenuButton's menu. */
export function MenuCommand({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-[5.4px] px-[9px] py-[3.6px] text-left font-medium whitespace-nowrap text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40"
    >
      {children}
    </button>
  );
}
