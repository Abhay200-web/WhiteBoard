import {
  colourName,
  documentWordCount,
  HEX_COLOUR,
  wordsLabel,
  type Card,
  type CardReply,
} from '@whiteboard/core';
import { Button } from '@whiteboard/ui';
import { useState } from 'react';

import { addTableColumn, addTableRow, setTableCell, tableColumns } from '../../lib/cards';
import { fetchFileBlob } from '../../lib/files';
import { saveBlob, useFileLink } from '../FilePreview';
import { CommentBody } from './CommentBody';
import { TaskBody } from './TaskBody';

/** What is inside a card, by kind. The place and size are drawn by the board around it. */
export function CardBody({
  card,
  boardId,
  projectId,
  editing,
  linkedStatus,
  onText,
  onThread,
  onCells,
  onDoneEditing,
}: {
  card: Card;
  boardId: string;
  projectId: string;
  editing: boolean;
  /** The name of the task status a column is linked to, if any. */
  linkedStatus?: string;
  /** The new text of a note, or the new title of a column. */
  onText: (text: string) => void;
  /** The new thread of a comment card. */
  onThread: (thread: CardReply[]) => void;
  /** The new cells of a table card. */
  onCells: (cells: string[][]) => void;
  onDoneEditing: () => void;
}) {
  switch (card.kind) {
    case 'document':
      // A double-click opens the text in a dialog (see BoardCanvas); the card shows a summary.
      return (
        <div className="flex h-full w-full flex-col justify-between gap-2 p-3 text-sm">
          <span className="flex min-w-0 items-start gap-2 font-medium">
            <span aria-hidden="true">▤</span>
            <span className="truncate">{card.title || 'Untitled document'}</span>
          </span>
          <span className="text-xs text-muted">{wordsLabel(documentWordCount(card.doc))}</span>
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
    case 'comment':
      return (
        <CommentBody card={card} boardId={boardId} projectId={projectId} onThread={onThread} />
      );
    case 'note':
      if (editing) {
        return (
          <TextEditor
            label="Note text"
            value={card.text}
            multiline
            onCommit={(value) => {
              onText(value);
              onDoneEditing();
            }}
          />
        );
      }
      return (
        <p className="h-full w-full overflow-hidden whitespace-pre-wrap p-2 text-sm">
          {card.text || <span className="text-muted">Double-click to write</span>}
        </p>
      );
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
          {card.text || <span className="text-sm text-muted">Double-click to write a heading</span>}
        </p>
      );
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
          <div className="px-3 py-2 text-sm">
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
        <div className="h-full w-full">
          <p className="border-b border-line px-3 py-2 text-sm font-semibold">
            {card.title || 'Untitled column'}
          </p>
          {linkedStatus && (
            <p className="px-3 pt-2 text-xs text-muted">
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
    case 'link':
      return (
        <a
          href={card.url}
          target="_blank"
          rel="noopener noreferrer"
          onPointerDown={(e) => e.stopPropagation()}
          className="block h-full overflow-hidden p-3 text-sm"
        >
          <span className="block font-medium">{card.title || card.url}</span>
          {card.description && <span className="mt-1 block text-muted">{card.description}</span>}
        </a>
      );
  }
}

function TableView({ cells }: { cells: string[][] }) {
  const columns = tableColumns(cells);
  return (
    <table className="h-full w-full border-collapse text-sm">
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
      <table className="w-full border-collapse text-sm">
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
        className="w-full bg-transparent px-1 py-2 text-sm font-semibold outline-none"
      />
    </div>
  );
}

/** A text box that saves when it loses focus; Escape leaves it. */
function TextEditor({
  label,
  value,
  multiline = false,
  heading = false,
  onCommit,
}: {
  label: string;
  value: string;
  multiline?: boolean;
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
  return multiline ? (
    <textarea
      {...common}
      className="h-full w-full resize-none bg-transparent p-2 text-sm outline-none"
    />
  ) : (
    <input
      {...common}
      className={
        heading
          ? 'h-full w-full bg-transparent px-2 font-serif text-2xl font-semibold outline-none'
          : 'w-full bg-transparent px-3 py-2 text-sm font-semibold outline-none'
      }
    />
  );
}

/** A straight line across its box; the arrow head sits at the end, which is the bottom-right unless reversed. */
function LineBody({ card }: { card: Extract<Card, { kind: 'line' }> }) {
  const marker = `arrow-${card.id}`;
  const [x1, y1, x2, y2] = card.reversed
    ? [0, card.height, card.width, 0]
    : [0, 0, card.width, card.height];
  return (
    <svg width="100%" height="100%" aria-hidden="true" className="text-text">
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
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke="currentColor"
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        markerEnd={card.arrow ? `url(#${marker})` : undefined}
      />
    </svg>
  );
}

function ImageBody({ fileId, name }: { fileId: string; name: string }) {
  const link = useFileLink(fileId, true);
  if (!link.data) return <p className="p-2 text-sm text-muted">Loading picture…</p>;
  return (
    <img
      src={link.data.url}
      alt={name}
      draggable={false}
      className="h-full w-full object-contain"
    />
  );
}

function FileBody({ fileId, name }: { fileId: string; name: string }) {
  return (
    <div className="flex h-full flex-col justify-between gap-2 p-3 text-sm">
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
