import { Button } from '@whiteboard/ui';

export interface PresentationOptions {
  /** Fit the screen to the cards that were selected when presenting began. */
  focusSelected: boolean;
  hideComments: boolean;
  preventEditing: boolean;
}

export const DEFAULT_PRESENTATION: PresentationOptions = {
  focusSelected: true,
  hideComments: false,
  preventEditing: false,
};

const LABELS: [key: keyof PresentationOptions, label: string][] = [
  ['focusSelected', 'Focus on selected cards'],
  ['hideComments', 'Hide comments'],
  ['preventEditing', 'Prevent editing'],
];

/** The only controls left on screen while a board is presented. */
export function PresentationBar({
  options,
  onChange,
  onStop,
}: {
  options: PresentationOptions;
  onChange: (options: PresentationOptions) => void;
  onStop: () => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Presentation"
      className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-wrap items-center gap-4 rounded-lg border border-line bg-surface px-4 py-2 text-sm shadow-lg"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {LABELS.map(([key, label]) => (
        <label key={key} className="flex items-center gap-2 whitespace-nowrap">
          <input
            type="checkbox"
            checked={options[key]}
            onChange={(e) => onChange({ ...options, [key]: e.target.checked })}
          />
          {label}
        </label>
      ))}
      <Button variant="secondary" onClick={onStop}>
        Stop presenting
      </Button>
    </div>
  );
}
