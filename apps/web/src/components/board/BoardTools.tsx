import { cn } from '@whiteboard/ui';

import { MenuButton, MenuCommand } from '../MenuButton';

/** Our own tool pictograms (24 px, stroke only), laid out like Milanote's toolbar. */
const TOOL_PATHS = {
  note: 'M6 4h12v16H6zM9 9h6M9 12h6M9 15h4',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  todo: 'M5 6h3v3H5zM11 7.5h8M5 14h3v3H5zM11 15.5h8',
  line: 'M5 19 19 5',
  arrow: 'M5 19 19 5M11 5h8v8',
  board: 'M4 4h16v16H4zM7 7h4v4H7zM13 7h4v4h-4zM7 13h4v4H7z',
  column: 'M7 3h10v18H7zM9.5 6.5h5M9.5 10h5M9.5 13.5h5',
  comment: 'M4 5h16v11H10l-4 4v-4H4z',
  table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
  draw: 'M15 4l5 5L9 20H4v-5zM13 6l5 5',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9.5h.01',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  more: 'M6 12h.01M12 12h.01M18 12h.01',
  trash: 'M5 7h14M10 4h4M7 7l1 13h8l1-13',
  heading: 'M6 5v14M18 5v14M6 12h12',
  colour:
    'M12 4a8 8 0 0 0 0 16c1 0 1.5-.7 1.5-1.5S13 17 13 16s.7-1.5 1.5-1.5H17a3 3 0 0 0 3-3A7.5 7.5 0 0 0 12 4z',
  drive: 'M8 4h8l5 9-4 7H7l-4-7z',
  document: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15h6',
  task: 'M4 4h16v16H4zM8 12l3 3 5-6',
  template: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  back: 'M19 12H5M11 6l-6 6 6 6',
} as const;

export type ToolIconName = keyof typeof TOOL_PATHS;

export function ToolIcon({ name, className }: { name: ToolIconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn('size-[22px] shrink-0 fill-none stroke-current', className)}
      strokeWidth={name === 'more' ? 3 : 1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={TOOL_PATHS[name]} />
    </svg>
  );
}

/** Tools that can be dragged onto the canvas, as in Milanote, as well as clicked. */
export const TOOL_DRAG_TYPE = 'application/x-whiteboard-tool';

export interface BoardTool {
  /** The label under the icon, which is also the button's name. */
  label: string;
  icon: ToolIconName;
  onAdd: () => void;
  /** Set when the tool can be dropped at a place on the canvas. */
  drop?: string;
}

const TOOL_CLASS =
  'flex w-full flex-col items-center gap-0.5 rounded-md py-1 text-[10px] leading-3 whitespace-nowrap text-text hover:bg-black/5';

function ToolButton({ tool }: { tool: BoardTool }) {
  return (
    <button
      type="button"
      onClick={tool.onAdd}
      draggable={!!tool.drop}
      onDragStart={(e) => {
        if (!tool.drop) return;
        e.dataTransfer.setData(TOOL_DRAG_TYPE, tool.drop);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      className={TOOL_CLASS}
    >
      <ToolIcon name={tool.icon} />
      {tool.label}
    </button>
  );
}

const BAR_CLASS =
  'flex w-[63px] shrink-0 flex-col items-center gap-0.5 bg-bg px-1 py-2 shadow-[1px_0_0_rgba(0,0,0,0.08)]';

/**
 * The board's left toolbar, as in Milanote: 63 px wide in the canvas colour, one icon over a
 * small label per tool, the less used ones under "More", and the board's trash at the bottom.
 * While a note is written (`text`), it holds Back and the note's text tools instead, which the
 * note's editor draws into the `slot` element.
 */
export function BoardToolbar({
  tools,
  more,
  trash,
  text,
}: {
  tools: BoardTool[];
  more: BoardTool[];
  trash: { count: number; open: boolean; onToggle: () => void };
  text?: { slot: (el: HTMLElement | null) => void; onBack: () => void };
}) {
  if (text) {
    return (
      <div className={BAR_CLASS}>
        <button type="button" onClick={text.onBack} className={TOOL_CLASS}>
          <ToolIcon name="back" />
          Back
        </button>
        <div ref={text.slot} className="w-full" />
      </div>
    );
  }
  return (
    <div
      role="toolbar"
      aria-label="Add to board"
      aria-orientation="vertical"
      className={cn(BAR_CLASS, 'overflow-y-auto [scrollbar-width:none]')}
    >
      {tools.map((tool) => (
        <ToolButton key={tool.label} tool={tool} />
      ))}
      <MenuButton
        side="right"
        title="More tools"
        className={TOOL_CLASS + ' w-[55px]'}
        label={
          <>
            <ToolIcon name="more" />
            More
          </>
        }
      >
        {(close) =>
          more.map((tool) => (
            <MenuCommand
              key={tool.label}
              onClick={() => {
                close();
                tool.onAdd();
              }}
            >
              <ToolIcon name={tool.icon} className="size-4" />
              {tool.label}
            </MenuCommand>
          ))
        }
      </MenuButton>
      <button
        type="button"
        aria-label={`Trash (${trash.count})`}
        aria-pressed={trash.open}
        data-trash-toggle
        onClick={trash.onToggle}
        className={cn(TOOL_CLASS, 'mt-auto', trash.open && 'bg-black/5')}
      >
        <ToolIcon name="trash" />
        Trash
      </button>
    </div>
  );
}
