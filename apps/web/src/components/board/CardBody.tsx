import { useQuery } from '@tanstack/react-query';
import {
  colourName,
  documentWordCount,
  HEX_COLOUR,
  textToDocument,
  MAX_TODO_TITLE,
  wordsLabel,
  type Card,
  type CardReply,
  type TodoItem,
  SKETCH_MAX_POINTS,
  SKETCH_MAX_STROKES,
  type SketchStroke,
} from '@whiteboard/core';
import { RichTextEditor, RichTextView, type RichTextDoc } from '@whiteboard/editor';
import { Button, cn } from '@whiteboard/ui';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  headerOf,
  lineEnds,
  STACK,
  addTableColumn,
  addTableRow,
  addTodoItem,
  setTableCell,
  tableColumns,
} from '../../lib/cards';
import { fetchFileBlob } from '../../lib/files';
import { videoEmbedUrl } from '../../lib/video';
import { saveBlob, useFileLink, useObjectUrl } from '../FilePreview';
import { CommentBody } from './CommentBody';
import { DriveBody } from './DriveBody';
import { TaskBody } from './TaskBody';

/** What is inside a card, by kind. The place and size are drawn by the board around it. */
export function CardBody({
  card,
  boardId,
  projectId,
  editing,
  linkedStatus,
  stacked = 0,
  onText,
  onThread,
  onCells,
  onTodo,
  onNote,
  onStrokes,
  onDoneEditing,
  textTools,
}: {
  card: Card;
  boardId: string;
  projectId: string;
  editing: boolean;
  /** The name of the task status a column is linked to, if any. */
  linkedStatus?: string;
  /** How many cards a column holds. */
  stacked?: number;
  /** The new formatted text of a note. */
  onNote: (doc: RichTextDoc) => void;
  /** The new text of a heading or colour, or the new title of a column. */
  onText: (text: string) => void;
  /** The new thread of a comment card. */
  onThread: (thread: CardReply[]) => void;
  /** The new cells of a table card. */
  onCells: (cells: string[][]) => void;
  /** The new title and items of a to-do card. */
  onTodo: (title: string, items: TodoItem[]) => void;
  /** The new strokes of a sketch card. */
  onStrokes: (strokes: SketchStroke[]) => void;
  onDoneEditing: () => void;
  /** Where a note being written draws its text tools (the board's left toolbar). */
  textTools?: HTMLElement | null;
}) {
  switch (card.kind) {
    case 'document':
      // A double-click opens the text in a dialog (see BoardCanvas); the card shows a summary.
      return (
        <div className="flex h-full w-full flex-col justify-between gap-2 p-3">
          <span className="flex min-w-0 items-start gap-2 font-medium">
            <span aria-hidden="true">▤</span>
            <span className="truncate">{card.title || 'Untitled document'}</span>
          </span>
          <span className="text-[10.8px] text-muted">
            {wordsLabel(documentWordCount(card.doc))}
          </span>
        </div>
      );
    case 'table':
      if (editing) {
        return (
          <TableEditor
            cells={card.cells}
            onCommit={(cells) => {
              onCells(cells);
              onDoneEditing();
            }}
          />
        );
      }
      return <TableView cells={card.cells} />;
    case 'todo':
      if (editing) {
        return (
          <TodoEditor
            title={card.title}
            items={card.items}
            onCommit={(title, items) => {
              onTodo(title, items);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <TodoView
          title={card.title}
          items={card.items}
          onToggle={(index) => onTodo(card.title, toggled(card.items, index))}
        />
      );
    case 'comment':
      return (
        <CommentBody card={card} boardId={boardId} projectId={projectId} onThread={onThread} />
      );
    case 'note': {
      const written = card.doc ?? textToDocument(card.text);
      if (editing) {
        return (
          <NoteEditor
            doc={written}
            tools={textTools}
            onCommit={(doc) => {
              if (doc) onNote(doc);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <div className="h-full w-full overflow-hidden pt-[22px] pr-[17.7px] pb-3 pl-[21.6px]">
          {card.text ? (
            <RichTextView value={written} />
          ) : (
            <p className="text-faint">Double-click to write</p>
          )}
        </div>
      );
    }
    case 'heading':
      if (editing) {
        return (
          <TextEditor
            label="Heading text"
            value={card.text}
            heading
            onCommit={(value) => {
              onText(value);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <p className="flex h-full w-full items-center overflow-hidden whitespace-pre-wrap px-2 font-serif text-2xl font-semibold">
          {card.text || <span className="text-muted">Double-click to write a heading</span>}
        </p>
      );
    case 'drive':
      return <DriveBody fileId={card.fileId} name={card.name} mimeType={card.mimeType} />;
    case 'sketch':
      if (editing) {
        return (
          <SketchEditor
            strokes={card.strokes}
            width={card.width}
            height={card.height}
            onChange={onStrokes}
            onDone={onDoneEditing}
          />
        );
      }
      return <SketchView strokes={card.strokes} width={card.width} height={card.height} />;
    case 'swatch':
      if (editing) {
        return (
          <SwatchEditor
            color={card.color}
            onCommit={(value) => {
              onText(value);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <div className="flex h-full w-full flex-col">
          <div className="min-h-0 flex-1" style={{ backgroundColor: card.color }} />
          <div className="px-3 py-2">
            <p className="font-semibold">{card.color}</p>
            <p className="text-muted">{colourName(card.color)}</p>
          </div>
        </div>
      );
    case 'column':
      if (editing) {
        return (
          <TextEditor
            label="Column title"
            value={card.title}
            onCommit={(value) => {
              onText(value);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <div className="relative h-full w-full pt-[17px] text-center">
          {/* Where its cards sit, as in Milanote: a light grey area under the title. */}
          <div
            aria-hidden="true"
            style={{ top: headerOf(card), left: STACK.pad, right: STACK.pad, bottom: STACK.pad }}
            className="absolute bg-surface-2"
          />
          <p className="truncate px-3 font-serif lining-nums text-[15.3px] leading-5 font-semibold tracking-[-0.18px]">
            {card.title || 'Untitled column'}
          </p>
          <p className="px-3 text-[10.8px] text-faint">
            {stacked} {stacked === 1 ? 'card' : 'cards'}
          </p>
          {linkedStatus && (
            <p className="px-3 pt-1 text-[10.8px] text-faint">
              Tasks dropped here become: {linkedStatus}
            </p>
          )}
        </div>
      );
    case 'line':
      return <LineBody card={card} />;
    case 'task':
      return <TaskBody taskId={card.taskId} projectId={projectId} />;
    case 'image':
      return <ImageBody fileId={card.fileId} name={card.name} />;
    case 'file':
      return <FileBody fileId={card.fileId} name={card.name} />;
    case 'link': {
      const player = videoEmbedUrl(card.url);
      if (player) {
        return <VideoBody player={player} title={card.title || card.url} url={card.url} />;
      }
      return <LinkBody card={card} boardId={boardId} />;
    }
  }
}

/** The site's address without "www.", for the grey line on a link card. */
function hostOf(url: string) {
  return URL.canParse(url) ? new URL(url).hostname.replace(/^www\./, '') : url;
}

/**
 * A link, as in Milanote: the page's picture (kept on the Host) across the top, then the site in
 * grey and the title. Without a picture the description shows under the title.
 */
function LinkBody({ card, boardId }: { card: Extract<Card, { kind: 'link' }>; boardId: string }) {
  const key = card.picture?.key;
  const blob = useQuery({
    queryKey: ['link-picture', key],
    queryFn: ({ signal }) => fetchFileBlob(`/boards/${boardId}/link-pictures/${key}`, signal),
    enabled: !!key,
    staleTime: Infinity,
  });
  const src = useObjectUrl(blob.data);
  return (
    <a
      href={card.url}
      target="_blank"
      rel="noopener noreferrer"
      onPointerDown={(e) => e.stopPropagation()}
      className="flex h-full flex-col overflow-hidden"
    >
      {key && (
        <span className="block min-h-0 flex-1 bg-surface-2">
          {src && <img src={src} alt="" draggable={false} className="size-full object-cover" />}
        </span>
      )}
      <span className="block shrink-0 px-[17px] py-3.5">
        <span className="block truncate text-[10.8px] text-faint">{hostOf(card.url)}</span>
        <span className={`mt-1 block font-semibold text-accent underline ${key ? 'truncate' : ''}`}>
          {card.title || card.url}
        </span>
        {!key && card.description && (
          <span className="mt-1 block text-muted">{card.description}</span>
        )}
      </span>
    </a>
  );
}

/**
 * A video link, as in Milanote: the player, then the site and the title (the card is dragged by
 * them once the player has the pointer). Nothing is loaded from the video site until Play is
 * pressed.
 */
function VideoBody({ player, title, url }: { player: string; title: string; url: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1 bg-[#1b2536]">
        {playing ? (
          <iframe
            title={title}
            src={`${player}?autoplay=1`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            aria-label={`Play ${title}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => setPlaying(true)}
            className="absolute inset-0 m-auto flex size-14 items-center justify-center rounded-full bg-black/70 text-xl text-white hover:bg-black/85"
          >
            <span aria-hidden="true">▶</span>
          </button>
        )}
      </div>
      <div className="px-[17px] py-2.5">
        <p className="truncate text-[10.8px] text-faint">{hostOf(url)}</p>
        <p className="truncate font-semibold text-accent underline">{title}</p>
      </div>
    </div>
  );
}

const toggled = (items: readonly TodoItem[], index: number) =>
  items.map((item, i) => (i === index ? { ...item, done: !item.done } : item));

/** A button, not an input, so the board's keys (undo, delete) still work after a tick. */
function TickBox({ item, onToggle }: { item: TodoItem; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={item.done}
      aria-label={item.text || 'New item'}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onToggle}
      className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border text-[10.8px] leading-none ${
        item.done ? 'border-accent bg-accent text-white' : 'border-muted'
      }`}
    >
      {item.done && <span aria-hidden="true">✓</span>}
    </button>
  );
}

function TodoView({
  title,
  items,
  onToggle,
}: {
  title: string;
  items: TodoItem[];
  onToggle: (index: number) => void;
}) {
  return (
    <div className="h-full w-full overflow-hidden pt-[18px] pr-[17.7px] pb-3 pl-[21.6px]">
      {title && <p className="truncate pb-2 font-semibold">{title}</p>}
      {items.length === 0 && <p className="text-faint">Double-click to add to-dos</p>}
      <ul className="flex flex-col gap-2">
        {items.map((item, i) => (
          <li key={i} className="flex items-start gap-2">
            <TickBox item={item} onToggle={() => onToggle(i)} />
            <span className={`min-w-0 break-words ${item.done ? 'text-muted line-through' : ''}`}>
              {item.text}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Edits a to-do list. Enter adds an item below; Backspace in an empty item removes it. The list is
 * saved once, without its empty items, when focus leaves it; Escape leaves it too.
 */
function TodoEditor({
  title,
  items,
  onCommit,
}: {
  title: string;
  items: TodoItem[];
  onCommit: (title: string, items: TodoItem[]) => void;
}) {
  const [name, setName] = useState(title);
  const [draft, setDraft] = useState(items.length > 0 ? items : [{ text: '', done: false }]);
  const [focus, setFocus] = useState(0);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  // Runs after a new item is on screen, so it can take the focus.
  useEffect(() => inputs.current[focus]?.focus(), [focus, draft.length]);

  return (
    <div
      className="flex h-full w-full flex-col gap-2 overflow-y-auto p-3"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        onCommit(
          name.trim(),
          draft.filter((item) => item.text.trim()),
        );
      }}
    >
      <input
        aria-label="List title"
        placeholder="Title (optional)"
        maxLength={MAX_TODO_TITLE}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full bg-transparent font-semibold outline-none"
      />
      {draft.map((item, i) => (
        <div key={i} className="flex items-start gap-2">
          <TickBox item={item} onToggle={() => setDraft(toggled(draft, i))} />
          <input
            ref={(el) => {
              inputs.current[i] = el;
            }}
            aria-label={`Item ${i + 1}`}
            placeholder="To-do"
            maxLength={500}
            value={item.text}
            onFocus={() => setFocus(i)}
            onChange={(e) =>
              setDraft(draft.map((d, n) => (n === i ? { ...d, text: e.target.value } : d)))
            }
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                const next = addTodoItem(draft, i);
                if (!next) return;
                setDraft(next);
                setFocus(i + 1);
              } else if (e.key === 'Backspace' && !item.text && draft.length > 1) {
                e.preventDefault();
                // Move first: removing the focused box would look like leaving the list.
                inputs.current[i === 0 ? 1 : i - 1]?.focus();
                setDraft(draft.toSpliced(i, 1));
                setFocus(Math.max(0, i - 1));
              }
            }}
            className={`min-w-0 flex-1 bg-transparent outline-none ${
              item.done ? 'text-muted line-through' : ''
            }`}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * A note's rich-text box. Saved once, when focus leaves it (and only if changed); Escape leaves
 * it. Given `tools`, its text tools are drawn there, and focus there still counts as inside.
 */
function NoteEditor({
  doc,
  tools,
  onCommit,
}: {
  doc: RichTextDoc;
  tools?: HTMLElement | null;
  onCommit: (doc: RichTextDoc | null) => void;
}) {
  const [draft, setDraft] = useState<RichTextDoc | null>(null);
  return (
    <div
      className={cn(
        'h-full w-full overflow-y-auto',
        tools !== undefined && 'pt-[22px] pr-[17.7px] pb-3 pl-[21.6px]',
      )}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
      }}
      onBlur={(e) => {
        const to = e.relatedTarget as Node | null;
        if (!e.currentTarget.contains(to) && !tools?.contains(to)) onCommit(draft);
      }}
    >
      <RichTextEditor
        label="Note text"
        value={doc}
        onChange={setDraft}
        autoFocus
        placeToolbar={
          tools === undefined ? undefined : (toolbar) => tools && createPortal(toolbar, tools)
        }
      />
    </div>
  );
}

function TableView({ cells }: { cells: string[][] }) {
  const columns = tableColumns(cells);
  return (
    <table className="h-full w-full border-collapse">
      <tbody>
        {cells.map((row, r) => (
          <tr key={r}>
            {Array.from({ length: columns }, (_, c) => (
              <td key={c} className="border border-line px-1.5 py-1 align-top whitespace-pre-wrap">
                {row[c] ?? ''}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Edits every cell of a table. The whole table is saved once, when focus leaves it (so Tab moves
 * between cells without saving each time); Escape leaves it too.
 */
function TableEditor({
  cells,
  onCommit,
}: {
  cells: string[][];
  onCommit: (cells: string[][]) => void;
}) {
  const [draft, setDraft] = useState(cells);
  const columns = tableColumns(draft);
  const grow = (next: string[][] | null) => {
    if (next) setDraft(next);
  };
  return (
    <div
      className="flex h-full w-full flex-col gap-2 p-2"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // The focused cell is the target; the wrapper itself never has focus.
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onCommit(draft);
      }}
    >
      <table className="w-full border-collapse">
        <tbody>
          {draft.map((row, r) => (
            <tr key={r}>
              {Array.from({ length: columns }, (_, c) => (
                <td key={c} className="border border-line p-0">
                  <input
                    aria-label={`Row ${r + 1}, column ${c + 1}`}
                    value={row[c] ?? ''}
                    onChange={(e) => setDraft(setTableCell(draft, r, c, e.target.value))}
                    className="w-full bg-transparent px-1.5 py-1 outline-none"
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => grow(addTableRow(draft))}>
          Add row
        </Button>
        <Button variant="ghost" onClick={() => grow(addTableColumn(draft))}>
          Add column
        </Button>
      </div>
    </div>
  );
}

/**
 * Edits a colour's hex code: typed, or picked with the native colour input. Both show the same
 * value. Saves when focus leaves both, so opening the picker does not close the editor. A typed
 * code that is not a hex colour is refused when it is saved (`editField` in `lib/cards.ts`).
 */
const SKETCH_COLOURS = ['#1e1e1e', '#e53935', '#1e88e5', '#43a047'] as const;
const SKETCH_WIDTH = 3;

/** An SVG path through a stroke's points. A single point is drawn as a dot. */
function sketchPath(points: [number, number][]) {
  const [first] = points;
  const pts = points.length === 1 && first ? [first, first] : points;
  return pts.map(([x, y], i) => (i === 0 ? 'M' : 'L') + x + ' ' + y).join(' ');
}

function roundUnit(value: number) {
  return Math.round(value * 10) / 10;
}

/** A sketch as it reads on the board: the strokes only. */
function SketchView({
  strokes,
  width,
  height,
}: {
  strokes: SketchStroke[];
  width: number;
  height: number;
}) {
  if (strokes.length === 0) {
    return (
      <p className="flex h-full w-full items-center justify-center text-muted">
        Double-click to draw
      </p>
    );
  }
  return (
    <svg aria-label="Sketch" viewBox={'0 0 ' + width + ' ' + height} className="h-full w-full">
      {strokes.map((s, i) => (
        <path
          key={i}
          d={sketchPath(s.points)}
          fill="none"
          stroke={s.color}
          strokeWidth={SKETCH_WIDTH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

/** Drawing on a sketch card: drag with the pen, pick a colour, clear, or finish. */
function SketchEditor({
  strokes,
  width,
  height,
  onChange,
  onDone,
}: {
  strokes: SketchStroke[];
  width: number;
  height: number;
  onChange: (strokes: SketchStroke[]) => void;
  onDone: () => void;
}) {
  const [colour, setColour] = useState<string>(SKETCH_COLOURS[0]);
  const [current, setCurrent] = useState<[number, number][] | null>(null);
  // While erasing, a click on a stroke removes that stroke.
  const [erasing, setErasing] = useState(false);
  // The strokes as this editor has drawn them. Kept here, not read back from the card, so a save
  // that has not reached the card yet is not written over by the next stroke.
  const [drawn, setDrawn] = useState(strokes);
  const surface = useRef<SVGSVGElement>(null);
  const full = drawn.length >= SKETCH_MAX_STROKES;

  // A point in the card's own units. The screen transform of the drawing area also covers the
  // letterboxing and any board zoom, so the pen lands where it is drawn.
  function at(clientX: number, clientY: number): [number, number] {
    const matrix = surface.current?.getScreenCTM();
    if (!matrix) return [0, 0];
    const p = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
    return [roundUnit(p.x), roundUnit(p.y)];
  }

  function removeStroke(index: number) {
    const next = drawn.filter((_, i) => i !== index);
    setDrawn(next);
    onChange(next);
  }

  function finish() {
    if (!current) return;
    const next = [...drawn, { color: colour, points: current }];
    setDrawn(next);
    setCurrent(null);
    onChange(next);
  }

  return (
    <div className="flex h-full w-full flex-col" onPointerDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5 px-2 py-1">
        {SKETCH_COLOURS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={'Pen ' + c}
            aria-pressed={colour === c}
            onClick={() => setColour(c)}
            className="h-5 w-5 rounded-full border border-line"
            style={{
              backgroundColor: c,
              outline: colour === c ? '2px solid currentColor' : 'none',
              outlineOffset: 1,
            }}
          />
        ))}
        <span className="flex-1" />
        <Button
          variant={erasing ? 'secondary' : 'ghost'}
          aria-pressed={erasing}
          onClick={() => setErasing((on) => !on)}
        >
          Erase
        </Button>
        <Button
          variant="ghost"
          disabled={drawn.length === 0}
          onClick={() => {
            setDrawn([]);
            onChange([]);
          }}
        >
          Clear
        </Button>
        <Button variant="secondary" onClick={onDone}>
          Done
        </Button>
      </div>
      <svg
        ref={surface}
        aria-label="Sketch surface"
        viewBox={'0 0 ' + width + ' ' + height}
        className="min-h-0 flex-1 touch-none cursor-crosshair"
        onPointerDown={(e) => {
          if (full || erasing || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setCurrent([at(e.clientX, e.clientY)]);
        }}
        onPointerMove={(e) => {
          if (!current) return;
          const p = at(e.clientX, e.clientY);
          setCurrent((c) => (c && c.length < SKETCH_MAX_POINTS ? [...c, p] : c));
        }}
        onPointerUp={finish}
        onPointerCancel={() => setCurrent(null)}
      >
        {drawn.map((s, i) => (
          <path
            key={i}
            d={sketchPath(s.points)}
            fill="none"
            stroke={s.color}
            strokeWidth={SKETCH_WIDTH}
            style={erasing ? { pointerEvents: 'stroke', cursor: 'pointer' } : undefined}
            onPointerDown={erasing ? () => removeStroke(i) : undefined}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {current && (
          <path
            d={sketchPath(current)}
            fill="none"
            stroke={colour}
            strokeWidth={SKETCH_WIDTH}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
      </svg>
      {full && <p className="px-2 pb-1 text-[10.8px] text-muted">This sketch is full.</p>}
    </div>
  );
}

function SwatchEditor({ color, onCommit }: { color: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState(color);
  return (
    <div
      className="flex h-full w-full items-center gap-2 p-2"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // The focused input is the target; the wrapper itself never has focus.
        if (e.key === 'Escape') (e.target as HTMLElement).blur();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) onCommit(draft);
      }}
    >
      <input
        type="color"
        aria-label="Pick colour"
        value={HEX_COLOUR.test(draft) ? draft : color}
        onChange={(e) => setDraft(e.target.value)}
        className="h-9 w-10 shrink-0 cursor-pointer rounded border border-line bg-transparent"
      />
      <input
        aria-label="Colour code"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="w-full bg-transparent px-1 py-2 font-semibold outline-none"
      />
    </div>
  );
}

/** A text box that saves when it loses focus; Escape leaves it. */
function TextEditor({
  label,
  value,
  heading = false,
  onCommit,
}: {
  label: string;
  value: string;
  heading?: boolean;
  onCommit: (value: string) => void;
}) {
  const common = {
    autoFocus: true,
    'aria-label': label,
    defaultValue: value,
    onBlur: (e: { currentTarget: { value: string } }) => onCommit(e.currentTarget.value),
    onKeyDown: (e: { key: string; currentTarget: HTMLElement }) => {
      if (e.key === 'Escape') e.currentTarget.blur();
    },
    onPointerDown: (e: { stopPropagation: () => void }) => e.stopPropagation(),
  };
  return (
    <input
      {...common}
      className={
        heading
          ? 'h-full w-full bg-transparent px-2 font-serif text-2xl font-semibold outline-none'
          : 'w-full bg-transparent px-3 py-2 font-semibold outline-none'
      }
    />
  );
}

/**
 * A straight line, drawn inside the room the board leaves around its ends. Only the stroke (and a
 * wider invisible one over it) takes the pointer.
 */
function LineBody({ card }: { card: Extract<Card, { kind: 'line' }> }) {
  const marker = `arrow-${card.id}`;
  const [start, end] = lineEnds(card);
  // The ends as shares of the line's own box, so the drawing follows the zoom.
  const share = (value: number, from: number, length: number) =>
    `${((value - from) / length) * 100}%`;
  const ends = {
    x1: share(start.x, card.x, card.width),
    y1: share(start.y, card.y, card.height),
    x2: share(end.x, card.x, card.width),
    y2: share(end.y, card.y, card.height),
  };
  return (
    <div className="h-full w-full p-2">
      <svg width="100%" height="100%" aria-hidden="true" className="overflow-visible text-text">
        {card.arrow && (
          <defs>
            <marker
              id={marker}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="8"
              markerHeight="8"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
        )}
        <line
          {...ends}
          stroke="currentColor"
          strokeWidth={2}
          markerEnd={card.arrow ? `url(#${marker})` : undefined}
        />
        <line {...ends} stroke="transparent" strokeWidth={14} className="[pointer-events:stroke]" />
      </svg>
    </div>
  );
}

function ImageBody({ fileId, name }: { fileId: string; name: string }) {
  const link = useFileLink(fileId, true);
  // As in Milanote: the picture is the whole card; a grey block stands in while it loads.
  if (!link.data) return <div role="img" aria-label={name} className="size-full bg-surface-2" />;
  return (
    <img src={link.data.url} alt={name} draggable={false} className="size-full object-contain" />
  );
}

function FileBody({ fileId, name }: { fileId: string; name: string }) {
  return (
    <div className="flex h-full flex-col justify-between gap-2 p-3">
      <span className="truncate font-medium">{name}</span>
      <Button
        variant="secondary"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={async () => saveBlob(await fetchFileBlob(`/files/${fileId}/content`), name)}
      >
        Download
      </Button>
    </div>
  );
}
