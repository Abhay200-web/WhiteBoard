import { Card } from '@whiteboard/ui';
import type { ReactNode } from 'react';

/** Centered card used by setup, sign-in and forced password change. */
export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <main className="grid min-h-screen place-items-center bg-bg p-6">
      <Card className="w-full max-w-md p-8">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden="true" className="size-3.5 rounded-sm bg-accent" />
          Whiteboard
        </p>
        <h1 className="mt-1 text-xl font-semibold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </Card>
    </main>
  );
}

export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
    >
      {message}
    </p>
  );
}
