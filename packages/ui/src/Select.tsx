import type { SelectHTMLAttributes } from 'react';

import { cn } from './cn';

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'h-8 rounded-[5.4px] border border-line bg-surface px-2 text-text',
        // Full width unless the caller sets a width (cn does not merge conflicting classes).
        !/(^|\s)w-/.test(className ?? '') && 'w-full',
        'focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}
