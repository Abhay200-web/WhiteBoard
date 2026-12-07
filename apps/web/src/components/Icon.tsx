import { cn } from '@whiteboard/ui';

/** Our own line icons (20 px, stroke only), drawn in Milanote's top-bar style. */
const ICON_PATHS = {
  tasks: 'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm-3-7 2 2 4-4',
  projects: 'M3 5h5l2 2h7v9H3z',
  search: 'M9 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm5-1 3.5 3.5',
  review: 'M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5zm8-2.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  members: 'M10 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM4 17c.8-3 3-4.5 6-4.5s5.2 1.5 6 4.5',
  settings:
    'M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4',
  bell: 'M5 14V9a5 5 0 0 1 10 0v5l1.5 1.5h-13zM8.5 17.5h3',
} as const;

export type IconName = keyof typeof ICON_PATHS;

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className={cn('size-5 shrink-0 fill-none stroke-current', className)}
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}
