import type { HTMLAttributes } from 'react';

import { cn } from './cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-[10.8px] bg-surface p-6 shadow-card', className)} {...rest} />;
}
