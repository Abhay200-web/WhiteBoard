import type { ComponentProps } from 'react';

import { cn } from './cn';

/** Text input. Takes every `<input>` prop, including `ref` (React 19 passes it as a prop). */
export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(
        'h-8 rounded-[5.4px] border border-line bg-surface px-2.5 text-text',
        // Full width unless the caller sets a width (cn does not merge conflicting classes).
        !/(^|\s)w-/.test(className ?? '') && 'w-full',
        'placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent',
        'disabled:opacity-50 aria-[invalid=true]:border-danger',
        className,
      )}
      {...rest}
    />
  );
}
