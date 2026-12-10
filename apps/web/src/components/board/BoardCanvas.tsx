import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  BOARD_ITEM_SIZE,
  EMPTY_RICH_TEXT_DOC,
  linkPreviewSchema,
  MAX_NOTE_TEXT,
  documentLines,
  richTextDocSchema,
  type BoardItem,
  type Card,
  type DriveItem,
  type LinkPreview,
} from '@whiteboard/core';
import {
  ALIGNMENTS,
  alignItems,
  boardToScreen,
  itemsInRect,
  moveItems,
  panBy,
  resizeItem,
  screenToBoard,
  fitRect,
  selectIds,
  visibleRect,
  zoomAt,
  type Alignment,
  type CanvasItem,
  type Corner,
  type Viewport,
} from '@whiteboard/canvas';
import { cn } from '@whiteboard/ui';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useNavigate } from 'react-router';
import type * as Y from 'yjs';

import { useAuth } from '../../auth/AuthProvider';
import { TopBarRow } from '../../layouts/TopBarTrail';
import { api, errorText } from '../../lib/api';
import { boardPng, pictureBounds, type PictureTask } from '../../lib/boardPicture';
import { useDocVersion } from '../../lib/boardSync';
import {
  CARDS_TYPE,
  clipText,
  copyCards,
  parseClip,
  pasteCards,
  recallClip,
  rememberClip,
  type Clip,
} from '../../lib/clipboard';
import { PROJECT_COLORS } from '../../pages/projects/ProjectForm';
import { attachToProject, fetchFileBlob, uploadFile } from '../../lib/files';
import { initials, paleFor } from '../../lib/tiles';
import { videoEmbedUrl } from '../../lib/video';
import { taskQuery, useStatuses } from '../../pages/projects/tasks/queries';
import { saveBlob } from '../FilePreview';
import { MenuButton, MenuCommand } from '../MenuButton';
import { BoardToolbar, TOOL_DRAG_TYPE } from './BoardTools';
import { taskSchema, type Task } from '@whiteboard/core';
import {
  canStack,
  columnAt,
  columnMembers,
  connectCards,
  shiftCards,
  setLabel,
  unheld,
  createUndoManager,
  detach,
  dropCards,
  duplicateCard,
  emptyTrash,
  readTrash,
  restoreCard,
  lineEnds,
  linePatch,
  movedCards,
  moveLineEnd,
  stackSpot,
  STACK,
  type LineEnd,
  editField,
  orderCard,
  toggleReaction,
  patchCard,
  todoHeight,
  readCards,
  readGrid,
  readPlacement,
  removeCard,
  writeCard,
  writeGrid,
  writePlacement,
} from '../../lib/cards';
import { CardBody } from './CardBody';
import { DrivePicker } from './DrivePicker';
import { FilePickDialog, LinkDialog } from './AddDialogs';
import { ApplyTemplateDialog, NewBoardDialog, SaveTemplateDialog } from './TemplateDialogs';
import { DocumentDialog } from './DocumentDialog';
import { DEFAULT_PRESENTATION, PresentationBar, type PresentationOptions } from './PresentationBar';
import { ReactionChips, ReactionPicker } from './Reactions';
import { LabelsDialog, LabelTags } from './Labels';
import { ShortcutsDialog } from './ShortcutsDialog';
import { TaskPickDialog } from './TaskPickDialog';
import { TrashedBoards, trashedBoardsKey } from './TrashedBoards';
import { TRASH_DRAG_TYPE, TrashPanel } from './TrashPanel';
import { UNSORTED_DRAG_TYPE, UnsortedPanel } from './UnsortedPanel';

/** Positions snap to this grid, in board units. */
const GRID = 8;

const SIZE = {
  note: { width: 220, height: 140 },
  heading: { width: 320, height: 56 },
  swatch: { width: 180, height: 150 },
  sketch: { width: 240, height: 180 },
  drive: { width: 240, height: 180 },
  comment: { width: 280, height: 240 },
  image: { width: 240, height: 180 },
  file: { width: 240, height: 88 },
  link: { width: 260, height: 120 },
  column: { width: 260, height: 320 },
  line: { width: 160, height: 80 },
  task: { width: 220, height: 110 },
  table: { width: 360, height: 160 },
  document: { width: 260, height: 160 },
  todo: { width: 260, height: 120 },
} as const;

/** A picture file's height over its width, or nothing when the browser cannot read it. */
async function aspectOf(file: File): Promise<number | undefined> {
  try {
    const bitmap = await createImageBitmap(file);
    const aspect = bitmap.height / bitmap.width;
    bitmap.close();
    return aspect;
  } catch {
    return undefined;
  }
}

/** A link with its page's picture: as wide as Milanote's, the site and title under the picture. */
const LINK_PICTURE_WIDTH = 304;
const LINK_TEXT_HEIGHT = 64;

/** A link that plays as a video: a 16:9 player under the card's title bar. */
const VIDEO_SIZE = { width: 400, height: 264 };

/** How far a duplicate is offset from its original, in board units. */
const DUPLICATE_OFFSET = 24;

/** Room around a line's ends on screen, in pixels; the line's drawing leaves the same (`p-2`). */
const LINE_PAD = 8;

/** Dots on the board are this far apart, in board units. */
/** Milanote's dot grid: a dot every 9 px at full size. */
const DOT_SPACING = 9;

/** Files dropped or pasted together are laid out this far apart, in board units. */
const FILE_STEP = 32;

/** Two presses on the empty board closer than this, in pixels, are at the same spot. */
const SAME_SPOT = 6;

/** Two presses on one card this close together count as a double-click. */
const DOUBLE_CLICK_MS = 500;

function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 800, height: 600 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

type Drag =
  | { mode: 'pan'; start: { x: number; y: number }; view: Viewport }
  | { mode: 'end'; id: string; end: LineEnd }
  | {
      mode: 'move' | 'resize';
      start: { x: number; y: number };
      base: CanvasItem[];
      ids: Set<string>;
      corner?: Corner;
    };

/** The right-click menu: open at a point on the surface, for one item or for the board itself. */
interface MenuState {
  x: number;
  y: number;
  id?: string;
}

type Point = { x: number; y: number };

/**
 * The board surface: cards and child boards placed on it, panned, zoomed, selected, dragged,
 * resized, edited and undone. Every change is written to the live document, so everyone else sees it.
 */
const HEADER_ICON =
  'flex size-7 items-center justify-center rounded-md text-muted hover:bg-black/5 disabled:opacity-30';
const HEADER_TEXT = 'rounded-md px-2 py-1 font-medium text-text hover:bg-black/5';

function HeaderIcon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-[18px] fill-none stroke-current"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

export function BoardCanvas({
  boardId,
  projectId,
  title,
  doc,
  items,
  parent,
  status,
  aside,
}: {
  boardId: string;
  projectId: string;
  /** The board's name, for the downloaded picture's file name. */
  title: string;
  doc: Y.Doc;
  items: BoardItem[];
  /** The board this one sits on, if any. */
  parent?: { id: string; title: string };
  /** Left of the title row: whether the board is live. */
  status?: ReactNode;
  /** Right of the title row, before undo and redo: who else is here, project links. */
  aside?: ReactNode;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const version = useDocVersion(doc);
  const surface = useRef<HTMLDivElement>(null);
  const size = useElementSize(surface);
  // Not destroyed on unmount: development builds run effects twice, which would switch it off.
  // It belongs to the document, so it goes when the document does.
  const undo = useMemo(() => createUndoManager(doc), [doc]);
  // The undo / redo buttons follow the undo history itself, not only the document's changes.
  const [, setHistoryTick] = useState(0);
  useEffect(() => {
    const changed = () => setHistoryTick((t) => t + 1);
    const events = ['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const;
    events.forEach((name) => undo.on(name, changed));
    return () => events.forEach((name) => undo.off(name, changed));
  }, [undo]);

  const [view, setView] = useState<Viewport>({ x: 0, y: 0, zoom: 1 });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  /** The place in the left toolbar where a note being written draws its text tools. */
  const [textTools, setTextTools] = useState<HTMLElement | null>(null);
  const [openDocument, setOpenDocument] = useState<string | null>(null);
  const [preview, setPreview] = useState<Map<string, CanvasItem>>(new Map());
  const [dialog, setDialog] = useState<
    | null
    | 'link'
    | 'image'
    | 'file'
    | 'drive'
    | 'task'
    | 'board'
    | 'template'
    | 'apply'
    | 'shortcuts'
    | 'labels'
  >(null);
  const { user } = useAuth();
  const [menu, setMenu] = useState<MenuState | null>(null);
  /** Set while the board is presented: the view to return to, and the cards selected at the start. */
  const [presenting, setPresenting] = useState<null | {
    previous: Viewport;
    focus: ReadonlySet<string>;
    options: PresentationOptions;
  }>(null);
  const locked = presenting?.options.preventEditing ?? false;
  const drag = useRef<Drag | null>(null);
  /** The last press: on a card (its id), or on the empty board (where it was). */
  const lastPress = useRef<{ id: string; at: number; point?: Point } | null>(null);
  /** The pointer's place on the surface while it is over it: where a paste goes. */
  const hover = useRef<Point | null>(null);
  /** Something about the last paste worth telling. */
  const [notice, setNotice] = useState<string | null>(null);
  /** The cards whose labels are being edited. */
  const [labelling, setLabelling] = useState<string[]>([]);
  /** Where a card asked for through a dialog goes; the middle of the view when not set. */
  const [dialogAt, setDialogAt] = useState<Point>();
  const previewRef = useRef(preview);
  const viewRef = useRef(view);
  viewRef.current = view;

  const allCards = useMemo(() => readCards(doc), [doc, version]);
  /** The cards on the canvas; the others wait in the Unsorted inbox. */
  const cards = useMemo(() => allCards.filter((c) => !c.unsorted), [allCards]);
  const unsorted = useMemo(() => allCards.filter((c) => c.unsorted), [allCards]);
  /** The panel open beside the canvas. */
  const [panel, setPanel] = useState<null | 'unsorted' | 'trash'>(null);
  const trash = useMemo(() => readTrash(doc), [doc, version]);
  const inbox = useRef<HTMLElement>(null);
  /** The child board a dragged card is over, which it would move into. */
  const [dropBoard, setDropBoard] = useState<string | null>(null);
  /** The line showing where a dragged card would land in a column, in board units. */
  const [dropLine, setDropLine] = useState<null | { x: number; y: number; width: number }>(null);
  const placements = useMemo(
    () =>
      items.map((item) => ({
        item,
        geometry: readPlacement(doc, item.id) ?? {
          childBoardId: item.childBoardId,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        },
      })),
    [doc, items, version],
  );

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  /** A line whose end is being dragged, as it would be if let go now. */
  const [endPreview, setEndPreview] = useState<Extract<Card, { kind: 'line' }> | null>(null);
  const endRef = useRef(endPreview);
  /** The cards as a drag in progress would leave them. */
  const drawnById = useMemo(() => {
    if (endPreview) return new Map(cardsById).set(endPreview.id, endPreview);
    if (preview.size === 0) return cardsById;
    return new Map(movedCards(cards, preview).map((c) => [c.id, c]));
  }, [cards, cardsById, preview, endPreview]);
  const openedDocument = openDocument ? cardsById.get(openDocument) : undefined;
  const placementsById = useMemo(
    () => new Map(placements.map((p) => [p.item.id, p])),
    [placements],
  );
  const everything: CanvasItem[] = useMemo(
    () => [
      ...cards.map((c) => ({ id: c.id, x: c.x, y: c.y, width: c.width, height: c.height })),
      ...placements.map((p) => ({ id: p.item.id, ...p.geometry })),
    ],
    [cards, placements],
  );
  const shown = useMemo(
    () =>
      everything.map((shape) => {
        const card = drawnById.get(shape.id);
        if (card?.kind !== 'line') return preview.get(shape.id) ?? shape;
        return { id: card.id, x: card.x, y: card.y, width: card.width, height: card.height };
      }),
    [everything, preview, drawnById],
  );
  const onScreen = itemsInRect(shown, visibleRect(view, size)).filter(
    (s) => !(presenting?.options.hideComments && cardsById.get(s.id)?.kind === 'comment'),
  );

  /** Fits the whole window to the focused cards, or to the whole board; never past actual size. */
  function frame(focus: ReadonlySet<string>, options: PresentationOptions) {
    const chosen = options.focusSelected ? everything.filter((s) => focus.has(s.id)) : [];
    const window_ = { width: window.innerWidth, height: window.innerHeight };
    const fitted = fitRect(pictureBounds(chosen.length > 0 ? chosen : everything), window_);
    // Card text does not grow with the zoom, so zooming past actual size would only add space.
    const middle = { x: window_.width / 2, y: window_.height / 2 };
    setView(fitted.zoom > 1 ? zoomAt(fitted, middle, 1 / fitted.zoom) : fitted);
  }

  function startPresenting() {
    setPresenting({ previous: view, focus: selected, options: DEFAULT_PRESENTATION });
    setSelected(new Set());
    setMenu(null);
    frame(selected, DEFAULT_PRESENTATION);
  }

  function changePresentation(options: PresentationOptions) {
    if (!presenting) return;
    if (options.focusSelected !== presenting.options.focusSelected)
      frame(presenting.focus, options);
    if (options.preventEditing) setSelected(new Set());
    setPresenting({ ...presenting, options });
  }

  function stopPresenting() {
    if (!presenting) return;
    setView(presenting.previous);
    setSelected(presenting.focus);
    setPresenting(null);
  }

  function setEndBoth(next: typeof endPreview) {
    endRef.current = next;
    setEndPreview(next);
  }

  function setPreviewBoth(next: Map<string, CanvasItem>) {
    previewRef.current = next;
    setPreview(next);
  }

  // Wheel zooms around the pointer. Native listener, so the page itself does not scroll.
  useEffect(() => {
    const el = surface.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      // A menu too tall for the canvas scrolls instead.
      if ((e.target as Element).closest('[role=menu]')) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const at = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      setView((v) => zoomAt(v, at, e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keys: Delete removes the selected cards; Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) undo and redo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Quiet while something else has the keys: a card or a document being written, or a dialog.
      const typing =
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLInputElement && e.target.type !== 'checkbox');
      if (editing || openDocument || dialog || typing) return;
      if (e.ctrlKey && e.altKey && e.code === 'KeyP') {
        e.preventDefault();
        if (presenting) stopPresenting();
        else startPresenting();
        return;
      }
      if (e.key === 'Escape' && presenting) {
        stopPresenting();
        return;
      }
      if (locked) return;
      if (e.altKey && !e.ctrlKey && e.code === 'KeyU') {
        e.preventDefault();
        park(selected);
        return;
      }
      if (e.key === '?') setDialog('shortcuts');
      if (e.key === 'Escape') {
        setSelected(new Set());
        setMenu(null);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        selectAll();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) undo.redo();
        else undo.undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        undo.redo();
      } else if (e.key.startsWith('Arrow') && selected.size > 0) {
        e.preventDefault();
        const step = e.shiftKey ? 5 * GRID : GRID;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        move(
          everything
            .filter((s) => selected.has(s.id))
            .map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })),
        );
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        remove(selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Cut, copy and paste with the system clipboard. Quiet while something is being written.
  useEffect(() => {
    const busy = (e: ClipboardEvent) =>
      !!(editing || openDocument || dialog) ||
      (e.target instanceof HTMLElement &&
        (e.target.isContentEditable || e.target.closest('input, textarea, [contenteditable]')));
    const onCopy = (e: ClipboardEvent) => {
      // Words marked on the page are copied as usual.
      if (busy(e) || window.getSelection()?.toString()) return;
      const clip = clipOf(selected);
      if (!clip || !e.clipboardData) return;
      e.preventDefault();
      rememberClip(clip);
      e.clipboardData.setData(CARDS_TYPE, JSON.stringify(clip));
      e.clipboardData.setData('text/plain', clipText(clip.cards));
      if (e.type === 'cut' && !locked) remove(selected);
    };
    const onPaste = (e: ClipboardEvent) => {
      const data = e.clipboardData;
      if (busy(e) || locked || !data) return;
      const at = screenToBoard(
        viewRef.current,
        hover.current ?? { x: size.width / 2, y: size.height / 2 },
      );
      const clip = parseClip(data.getData(CARDS_TYPE));
      const files = [...data.files];
      const text = data.getData('text/plain').trim();
      if (!clip && files.length === 0 && !text) return;
      e.preventDefault();
      if (clip) paste(clip, at);
      else if (files.length > 0) addFiles.mutate({ files, at });
      else if (/^https?:\/\/\S+$/i.test(text)) addPastedLink.mutate({ url: text, at });
      else addPastedNote(text, at);
    };
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
      window.removeEventListener('paste', onPaste);
    };
  });

  /** The chosen cards as they would go on the clipboard, or null when none is a card. */
  function clipOf(ids: Iterable<string>): Clip | null {
    const copied = copyCards(cards, ids);
    return copied.length > 0 ? { projectId, cards: copied } : null;
  }

  /** Copy or cut from a menu: kept for the menu's Paste, and put on the system clipboard too. */
  function copyFromMenu(ids: string[], cut: boolean) {
    const clip = clipOf(ids);
    if (!clip) return;
    rememberClip(clip);
    // The browser then asks the listener above for what to copy.
    document.execCommand?.('copy');
    if (cut) remove(ids);
  }

  function paste(clip: Clip, at: Point) {
    undo.stopCapturing();
    const { ids, left } = pasteCards(doc, clip, projectId, at);
    setSelected(new Set(ids));
    setNotice(
      left > 0 ? `Pictures, files and tasks stay in their own project: ${left} not pasted.` : null,
    );
  }

  function addPastedNote(text: string, at: Point) {
    const { width, height } = SIZE.note;
    const id = crypto.randomUUID();
    undo.stopCapturing();
    writeCard(doc, {
      id,
      kind: 'note',
      ...centreFor(width, height, at),
      width,
      height,
      text: text.slice(0, MAX_NOTE_TEXT),
    });
    setSelected(new Set([id]));
  }

  function pointIn(e: { clientX: number; clientY: number }) {
    const rect = surface.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  /** A double-click: open a child board, a document's dialog, or edit a card's text in place. */
  function openCard(id: string) {
    const placement = placementsById.get(id);
    const card = cardsById.get(id);
    if (placement) navigate(`/boards/${placement.item.childBoardId}`);
    else if (card?.kind === 'document') setOpenDocument(id);
    else if (
      card?.kind === 'note' ||
      card?.kind === 'column' ||
      card?.kind === 'heading' ||
      card?.kind === 'swatch' ||
      card?.kind === 'sketch' ||
      card?.kind === 'table' ||
      card?.kind === 'todo'
    )
      setEditing(id);
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    setMenu(null);
    if (editing || e.button !== 0) return;
    const el = e.target as HTMLElement;
    const handle = el.closest<HTMLElement>('[data-handle]');
    const item = el.closest<HTMLElement>('[data-item]');
    const start = pointIn(e);
    const lineEnd = el.closest<HTMLElement>('[data-end]');

    if (lineEnd && selected.size === 1) {
      drag.current = { mode: 'end', id: [...selected][0]!, end: lineEnd.dataset.end as LineEnd };
    } else if (handle && selected.size === 1) {
      const ids = new Set(selected);
      drag.current = {
        mode: 'resize',
        start,
        base: everything.filter((s) => ids.has(s.id)),
        ids,
        corner: handle.dataset.handle as Corner,
      };
    } else if (item) {
      const id = item.dataset.item!;
      // The surface captures the pointer, so the browser's double-click event never reaches the
      // card; a second press on the same card soon after is the double-click instead.
      const last = lastPress.current;
      const now = Date.now();
      if (last?.id === id && now - last.at < DOUBLE_CLICK_MS) {
        lastPress.current = null;
        // Stops the browser's mousedown focus change, which would blur the editor opened here.
        e.preventDefault();
        openCard(id);
      } else {
        lastPress.current = { id, at: now };
      }
      const next = selected.has(id)
        ? selected
        : selectIds(selected, [id], e.shiftKey ? 'add' : 'replace');
      setSelected(next);
      // Locked cards stay selected but are not dragged.
      const free = new Set([...next].filter((id) => !cardsById.get(id)?.locked));
      drag.current = {
        mode: 'move',
        start,
        base: everything.filter((s) => free.has(s.id)),
        ids: free,
      };
    } else {
      if (e.target === e.currentTarget && !locked) {
        const last = lastPress.current;
        const now = Date.now();
        const again =
          last?.point &&
          now - last.at < DOUBLE_CLICK_MS &&
          Math.hypot(start.x - last.point.x, start.y - last.point.y) < SAME_SPOT;
        if (again) {
          lastPress.current = null;
          // Keeps the browser's focus change on this press from closing the new note at once.
          e.preventDefault();
          addNote(screenToBoard(viewRef.current, start));
          return;
        }
        lastPress.current = { id: '', at: now, point: start };
      }
      if (!e.shiftKey) setSelected(new Set());
      drag.current = { mode: 'pan', start, view: viewRef.current };
    }
    surface.current!.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    hover.current = pointIn(e);
    const d = drag.current;
    if (!d) return;
    const p = pointIn(e);
    if (d.mode === 'end') {
      const at = screenToBoard(viewRef.current, p);
      const onGrid = { x: Math.round(at.x / GRID) * GRID, y: Math.round(at.y / GRID) * GRID };
      setEndBoth(moveLineEnd(cards, d.id, d.end, onGrid));
      return;
    }
    const dx = p.x - d.start.x;
    const dy = p.y - d.start.y;
    if (d.mode === 'pan') {
      if (Math.hypot(dx, dy) >= SAME_SPOT) lastPress.current = null;
      setView(panBy(d.view, dx, dy));
      return;
    }
    const zoom = viewRef.current.zoom;
    const boardDx = dx / zoom;
    const boardDy = dy / zoom;
    const next = new Map<string, CanvasItem>();
    if (d.mode === 'move') {
      for (const s of moveItems(d.base, d.ids, boardDx, boardDy, GRID)) {
        if (d.ids.has(s.id)) next.set(s.id, s);
      }
      // A column takes its cards along.
      for (const column of d.base) {
        const moved = next.get(column.id);
        if (!moved) continue;
        for (const member of columnMembers(cards, column.id)) {
          next.set(member.id, {
            id: member.id,
            x: member.x + moved.x - column.x,
            y: member.y + moved.y - column.y,
            width: member.width,
            height: member.height,
          });
        }
      }
    } else {
      const shape = resizeItem(d.base[0]!, d.corner!, boardDx, boardDy, 16, GRID);
      next.set(shape.id, shape);
    }
    setPreviewBoth(next);
    const holdsCards = d.mode === 'move' && [...d.ids].some((id) => cardsById.has(id));
    const board = holdsCards ? boardUnder(e, d.ids) : undefined;
    setDropBoard(board?.item.id ?? null);
    setDropLine(d.mode === 'move' && !board ? spotFor(d.ids, next) : null);
  }

  /** Where the first dragged card that is over a column would land in it. */
  function spotFor(ids: ReadonlySet<string>, moved: ReadonlyMap<string, CanvasItem>) {
    for (const id of ids) {
      const card = cardsById.get(id);
      const shape = moved.get(id);
      if (!card || !shape || !canStack(card) || (card.columnId && ids.has(card.columnId))) continue;
      const middle = { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 };
      const column = columnAt(cards, middle, id);
      if (column) {
        const { lineY } = stackSpot(cards, column, middle.y, ids);
        return { x: column.x + STACK.pad, y: lineY, width: column.width - 2 * STACK.pad };
      }
    }
    return null;
  }

  /** The child board under the pointer that is not itself being dragged. */
  function boardUnder(e: ReactPointerEvent, dragged: ReadonlySet<string>) {
    const at = screenToBoard(viewRef.current, pointIn(e));
    return placements.find(
      ({ item, geometry: g }) =>
        !dragged.has(item.id) &&
        at.x >= g.x &&
        at.x <= g.x + g.width &&
        at.y >= g.y &&
        at.y <= g.y + g.height,
    );
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    drag.current = null;
    setDropBoard(null);
    setDropLine(null);
    if (surface.current?.hasPointerCapture(e.pointerId)) {
      surface.current.releasePointerCapture(e.pointerId);
    }
    if (!d || d.mode === 'pan') return;
    if (d.mode === 'end') {
      if (endRef.current) {
        undo.stopCapturing();
        patchCard(doc, d.id, linePatch(endRef.current));
      }
      setEndBoth(null);
      return;
    }
    // A press that turned into a drag is not the first half of a double-click.
    if (previewRef.current.size > 0) lastPress.current = null;
    // Cards let go over the open Unsorted panel are parked instead of moved.
    const panel = inbox.current?.getBoundingClientRect();
    if (
      d.mode === 'move' &&
      previewRef.current.size > 0 &&
      panel &&
      e.clientX >= panel.left &&
      e.clientX <= panel.right &&
      e.clientY >= panel.top &&
      e.clientY <= panel.bottom
    ) {
      park(d.ids);
      setPreviewBoth(new Map());
      return;
    }
    // Cards let go over a child board move into that board's Unsorted inbox.
    const into = d.mode === 'move' && previewRef.current.size > 0 && boardUnder(e, d.ids);
    const moving = unheld(cards, d.ids).filter((id) => cardsById.has(id));
    if (into && moving.length > 0) {
      detach(doc, moving);
      moveCards.mutate({ ids: moving, to: into.item.childBoardId });
      setPreviewBoth(new Map());
      return;
    }
    // Commit what the drag changed, then drop the preview. The drag is one undo step.
    const changed = [...previewRef.current.values()].filter((s) => d.ids.has(s.id));
    if (changed.length > 0) undo.stopCapturing();
    doc.transact(() => {
      for (const { id, x, y, width, height } of changed) {
        const placement = placementsById.get(id);
        if (placement) {
          const { childBoardId } = placement.item;
          writePlacement(doc, id, { childBoardId, x, y, width, height });
        } else if (d.mode === 'resize') {
          // A stacked card's place and width are the column's: only its height is its own.
          const stacked = cardsById.get(id)?.columnId;
          patchCard(doc, id, stacked ? { height } : { x, y, width, height });
        }
      }
      if (d.mode === 'move')
        dropCards(
          doc,
          changed.filter((s) => cardsById.has(s.id)),
        );
    }, null);
    // A task card dropped on a column linked to a status moves the task to that status.
    for (const shape of changed) {
      const { id } = shape;
      const card = cardsById.get(id);
      if (card?.kind !== 'task') continue;
      const over = columnAt(
        cards,
        { x: shape.x + shape.width / 2, y: shape.y + shape.height / 2 },
        id,
      );
      // A column linked to a status that was deleted since then is treated as not linked.
      if (over?.statusId && statusName.has(over.statusId)) {
        dropOnStatus(card.taskId, over.statusId);
      }
    }
    setPreviewBoth(new Map());
  }

  /** The top-left corner for a new card centred on a board point, or else on the view. */
  function centreFor(width: number, height: number, at?: Point) {
    const c = at ?? screenToBoard(view, { x: size.width / 2, y: size.height / 2 });
    const corner = { x: c.x - width / 2, y: c.y - height / 2 };
    if (!at) return corner;
    return { x: Math.round(corner.x / GRID) * GRID, y: Math.round(corner.y / GRID) * GRID };
  }

  function openDialog(kind: 'link' | 'board', at?: Point) {
    setDialogAt(at);
    setDialog(kind);
  }

  /** A tool dragged from the toolbar and dropped at a board point. */
  function dropTool(tool: string, at: Point) {
    if (tool === 'note') addNote(at);
    else if (tool === 'todo') addTodo(at);
    else if (tool === 'line') addLine(false, at);
    else if (tool === 'column') addColumn(at);
    else if (tool === 'comment') addComment(at);
    else if (tool === 'table') addTable(at);
    else if (tool === 'link' || tool === 'board') openDialog(tool, at);
  }

  function selectAll() {
    setSelected(new Set(everything.map((s) => s.id)));
  }

  /**
   * Writes a new card, as its own undo step; one dropped from the toolbar onto a column joins it,
   * as a moved card does.
   */
  function writeNew(card: Card, dropped: boolean) {
    undo.stopCapturing();
    doc.transact(() => {
      writeCard(doc, card);
      if (dropped) dropCards(doc, [card]);
    });
  }

  function addNote(at?: Point) {
    const { width, height } = SIZE.note;
    const id = crypto.randomUUID();
    writeNew({ id, kind: 'note', ...centreFor(width, height, at), width, height, text: '' }, !!at);
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addHeading() {
    const { width, height } = SIZE.heading;
    const id = crypto.randomUUID();
    writeCard(doc, { id, kind: 'heading', ...centreFor(width, height), width, height, text: '' });
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addDriveCard(item: DriveItem) {
    const { width, height } = SIZE.drive;
    const id = crypto.randomUUID();
    writeCard(doc, {
      id,
      kind: 'drive',
      ...centreFor(width, height),
      width,
      height,
      fileId: item.id,
      name: item.name,
      mimeType: item.mimeType,
    });
    setSelected(new Set([id]));
  }

  function addSketch() {
    const { width, height } = SIZE.sketch;
    const id = crypto.randomUUID();
    writeCard(doc, { id, kind: 'sketch', ...centreFor(width, height), width, height, strokes: [] });
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addSwatch() {
    const { width, height } = SIZE.swatch;
    const id = crypto.randomUUID();
    writeCard(doc, {
      id,
      kind: 'swatch',
      ...centreFor(width, height),
      width,
      height,
      color: '#1e88e5',
    });
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addComment(at?: Point) {
    const { width, height } = SIZE.comment;
    const id = crypto.randomUUID();
    writeNew(
      { id, kind: 'comment', ...centreFor(width, height, at), width, height, thread: [] },
      !!at,
    );
    setSelected(new Set([id]));
  }

  function addColumn(at?: Point) {
    const { width, height } = SIZE.column;
    const id = crypto.randomUUID();
    writeCard(doc, {
      id,
      kind: 'column',
      ...centreFor(width, height, at),
      width,
      height,
      title: '',
    });
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addTable(at?: Point) {
    const { width, height } = SIZE.table;
    const id = crypto.randomUUID();
    const cells = Array.from({ length: 3 }, () => ['', '', '']);
    writeNew({ id, kind: 'table', ...centreFor(width, height, at), width, height, cells }, !!at);
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addTodo(at?: Point) {
    const { width, height } = SIZE.todo;
    const id = crypto.randomUUID();
    writeNew(
      { id, kind: 'todo', ...centreFor(width, height, at), width, height, title: '', items: [] },
      !!at,
    );
    setSelected(new Set([id]));
    setEditing(id);
  }

  function addDocument() {
    const { width, height } = SIZE.document;
    const id = crypto.randomUUID();
    writeCard(doc, {
      id,
      kind: 'document',
      ...centreFor(width, height),
      width,
      height,
      title: '',
      doc: EMPTY_RICH_TEXT_DOC,
    });
    setSelected(new Set([id]));
    setOpenDocument(id);
  }

  function addLine(arrow: boolean, at?: Point) {
    const { width, height } = SIZE.line;
    const id = crypto.randomUUID();
    writeCard(doc, {
      id,
      kind: 'line',
      ...centreFor(width, height, at),
      width,
      height,
      reversed: false,
      arrow,
    });
    setSelected(new Set([id]));
  }

  function addFileCard(
    kind: 'image' | 'file',
    file: { fileId: string; name: string; mimeType: string },
    at?: Point,
    /** A picture's height over its width: its card takes the picture's shape. */
    aspect?: number,
  ) {
    const { width } = SIZE[kind];
    const height = aspect
      ? Math.round(Math.min(Math.max(width * aspect, 48), width * 2))
      : SIZE[kind].height;
    const id = crypto.randomUUID();
    const card: Card =
      kind === 'image'
        ? {
            id,
            kind,
            ...centreFor(width, height, at),
            width,
            height,
            fileId: file.fileId,
            name: file.name,
          }
        : {
            id,
            kind,
            ...centreFor(width, height, at),
            width,
            height,
            fileId: file.fileId,
            name: file.name,
            mimeType: file.mimeType,
          };
    writeCard(doc, card);
    // Like any card put down there, it joins a column it lands on.
    if (at) dropCards(doc, [card]);
    setDialog(null);
  }

  function addLinkCard(preview: LinkPreview, at = dialogAt) {
    const { picture } = preview;
    const { width, height } = videoEmbedUrl(preview.url)
      ? VIDEO_SIZE
      : picture
        ? {
            width: LINK_PICTURE_WIDTH,
            height:
              Math.round((LINK_PICTURE_WIDTH * picture.height) / picture.width) + LINK_TEXT_HEIGHT,
          }
        : SIZE.link;
    writeNew(
      {
        id: crypto.randomUUID(),
        kind: 'link',
        ...centreFor(width, height, at),
        width,
        height,
        url: preview.url,
        title: preview.title,
        description: preview.description,
        picture,
      },
      !!at,
    );
    setDialog(null);
  }

  function react(cardId: string, emoji: string) {
    if (!user) return;
    undo.stopCapturing();
    toggleReaction(doc, cardId, { emoji, userId: user.id, name: user.name });
  }

  /** Puts cards and child boards at new places, as one change; none of them joins a column. */
  function move(shapes: readonly CanvasItem[]) {
    doc.transact(() => {
      for (const { id, x, y, width, height } of shapes) {
        const placement = placementsById.get(id);
        if (!placement) continue;
        const { childBoardId } = placement.item;
        writePlacement(doc, id, { childBoardId, x, y, width, height });
      }
      shiftCards(
        doc,
        shapes.filter((s) => cardsById.has(s.id)),
      );
    });
  }

  /** The selected items that can be lined up: lines and stacked cards have their place already. */
  const alignable = everything.filter((s) => {
    const card = cardsById.get(s.id);
    return selected.has(s.id) && card?.kind !== 'line' && !card?.columnId && !card?.locked;
  });

  function align(to: Alignment) {
    undo.stopCapturing();
    move(alignItems(alignable, to));
    setMenu(null);
  }

  function connect() {
    undo.stopCapturing();
    connectCards(doc, selected);
    setMenu(null);
  }

  /** Gives cards the same colour or lock, as one undo step. */
  function patchAll(ids: string[], patch: { tint: string | null } | { locked: boolean }) {
    undo.stopCapturing();
    doc.transact(() => {
      for (const id of ids) patchCard(doc, id, patch);
    });
    setMenu(null);
  }

  /** Moves cards to the trash, as one undo step. */
  function remove(ids: Iterable<string>) {
    const going = new Set(unheld(cards, ids));
    undo.stopCapturing();
    doc.transact(() => {
      for (const id of going) {
        const card = cardsById.get(id);
        // A card whose column is going too goes with it, and so comes back with it.
        if (card && !going.has(card.columnId ?? '')) removeCard(doc, id);
      }
    });
    setSelected(new Set());
  }

  /** Brings a card back from the trash: to where it was, or to a point on the board. */
  function restore(id: string, at?: { x: number; y: number }) {
    const snap = (v: number) => Math.round(v / GRID) * GRID;
    undo.stopCapturing();
    restoreCard(doc, id, at && { x: snap(at.x), y: snap(at.y) });
    setSelected(new Set([id]));
  }

  /** How a card looks in a side panel: nothing on it can be changed there. */
  function sideCard(card: Card, stacked = 0) {
    return (
      <CardBody
        card={card}
        boardId={boardId}
        projectId={projectId}
        stacked={stacked}
        editing={false}
        onText={() => {}}
        onThread={() => {}}
        onCells={() => {}}
        onTodo={() => {}}
        onNote={() => {}}
        onStrokes={() => {}}
        onDoneEditing={() => {}}
      />
    );
  }

  /** Moves cards off the canvas into the Unsorted inbox, as one undo step. */
  function park(ids: Iterable<string>) {
    const parked = unheld(cards, ids).filter((id) => cardsById.has(id));
    undo.stopCapturing();
    doc.transact(() => {
      detach(doc, parked);
      for (const id of parked) patchCard(doc, id, { unsorted: true });
    });
    setSelected(new Set());
  }

  /** Puts a parked card on the canvas with its top-left corner at a board point. */
  function place(id: string, at: { x: number; y: number }) {
    const snap = (v: number) => Math.round(v / GRID) * GRID;
    undo.stopCapturing();
    const spot = { id, x: snap(at.x), y: snap(at.y) };
    doc.transact(() => {
      patchCard(doc, id, { unsorted: false });
      dropCards(doc, [spot]);
    });
    setSelected(new Set([id]));
  }

  function placeInView(id: string) {
    const card = unsorted.find((c) => c.id === id);
    if (card) place(id, centreFor(card.width, card.height));
  }

  function duplicate(card: Card) {
    undo.stopCapturing();
    const id = duplicateCard(doc, card.id, DUPLICATE_OFFSET);
    if (id) setSelected(new Set([id]));
  }

  // Moving a child board to the trash is for managers; the Host refuses others and says so.
  const trashBoard = useMutation({
    mutationFn: (childId: string) => api(`/boards/${childId}/trash`, { method: 'POST' }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['board', boardId] }),
        queryClient.invalidateQueries({ queryKey: trashedBoardsKey(projectId) }),
      ]),
  });

  // Done by the Host, which saves the card on the other board before removing it here. It is not
  // part of this board's undo history.
  const moveCards = useMutation({
    mutationFn: async ({ ids, to }: { ids: string[]; to: string }) => {
      for (const id of ids) {
        await api(`/boards/${boardId}/cards/${id}/move`, { method: 'POST', body: { boardId: to } });
      }
    },
    onSuccess: () => setSelected(new Set()),
  });

  // Files dropped or pasted onto the board are uploaded one by one and added to the project.
  const addFiles = useMutation({
    mutationFn: async ({ files, at }: { files: File[]; at: Point }) => {
      for (const [i, file] of files.entries()) {
        const info = await uploadFile(file, {
          onProgress: () => {},
          signal: new AbortController().signal,
        });
        await attachToProject(projectId, info.id);
        const image = info.mimeType.startsWith('image/');
        addFileCard(
          image ? 'image' : 'file',
          { fileId: info.id, name: info.name, mimeType: info.mimeType },
          { x: at.x + i * FILE_STEP, y: at.y + i * FILE_STEP },
          image ? await aspectOf(file) : undefined,
        );
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['project-files', projectId] }),
  });

  // A pasted web address becomes a link card, with the page's title if the Host can read it.
  const addPastedLink = useMutation({
    mutationFn: async ({ url, at }: { url: string; at: Point }) => {
      const preview = await api(`/boards/${boardId}/link-preview`, {
        method: 'POST',
        body: { url },
        schema: linkPreviewSchema,
      }).catch(() => null);
      if (preview) addLinkCard(preview, at);
      else if (URL.canParse(url))
        addLinkCard({ url, title: '', description: '', picture: null }, at);
    },
  });

  const statuses = useStatuses(projectId);
  const statusName = new Map((statuses.data ?? []).map((s) => [s.id, s.name]));

  // A task dropped on a column linked to a status moves to that status (the Host checks the move).
  const moveTask = useMutation({
    mutationFn: ({ taskId, statusId }: { taskId: string; statusId: string }) =>
      api(`/tasks/${taskId}`, { method: 'PATCH', body: { statusId }, schema: taskSchema }),
    onSuccess: (task: Task) => {
      queryClient.setQueryData(['task', task.id], task);
      void queryClient.invalidateQueries({ queryKey: ['tasks', projectId] });
    },
  });
  function dropOnStatus(taskId: string, statusId: string) {
    const current = queryClient.getQueryData<Task>(['task', taskId]);
    if (current?.statusId !== statusId) moveTask.mutate({ taskId, statusId });
  }

  // The whole board as a PNG. Pictures and tasks that cannot be read are drawn as their names.
  const picture = useMutation({
    mutationFn: async () => {
      const images = new Map<string, ImageBitmap>();
      const tasks = new Map<string, PictureTask>();
      await Promise.all([
        ...cards.map(async (c) => {
          if (c.kind !== 'image' || images.has(c.fileId)) return;
          const blob = await fetchFileBlob(`/files/${c.fileId}/content`).catch(() => null);
          const bitmap = blob && (await createImageBitmap(blob).catch(() => null));
          if (bitmap) images.set(c.fileId, bitmap);
        }),
        ...cards.map(async (c) => {
          if (c.kind !== 'task') return;
          const task = await queryClient.fetchQuery(taskQuery(c.taskId)).catch(() => null);
          if (task)
            tasks.set(c.taskId, { title: task.title, status: statusName.get(task.statusId) ?? '' });
        }),
      ]);
      const blob = await boardPng({
        cards,
        boards: placements.map((p) => ({ title: p.item.title, ...p.geometry })),
        images,
        tasks,
        statusNames: statusName,
      });
      images.forEach((bitmap) => bitmap.close());
      saveBlob(blob, `${title} - board.png`);
    },
  });

  function addTaskCard(taskId: string) {
    const { width, height } = SIZE.task;
    writeCard(doc, {
      id: crypto.randomUUID(),
      kind: 'task',
      ...centreFor(width, height),
      width,
      height,
      taskId,
    });
    setDialog(null);
  }

  /** Board units between dots: doubled while they would sit closer than 6 px on screen. */
  let dotStep = DOT_SPACING;
  while (dotStep * view.zoom < 6) dotStep *= 2;
  /** Where the dot grid's tiles start, so that a dot falls on the board's own corner. */
  const dots = boardToScreen(view, { x: -dotStep / 2, y: -dotStep / 2 });
  const selectedCard = selected.size === 1 ? [...selected][0]! : null;
  const selectedShape = selectedCard ? shown.find((s) => s.id === selectedCard) : undefined;
  const selectedDrawn = selectedCard ? drawnById.get(selectedCard) : undefined;
  const selectedLine = selectedDrawn?.kind === 'line' ? selectedDrawn : null;
  /** The cards a dragged line end is attached to right now, to be marked. */
  const attaching = endPreview ? [endPreview.from, endPreview.to] : [];
  const menuCard = menu?.id ? cardsById.get(menu.id) : undefined;
  const menuPlacement = menu?.id ? placementsById.get(menu.id) : undefined;
  const boardMenu = menu && !menu.id ? menu : null;
  const several = selected.size > 1;
  /** The cards a menu command is for: all the selected ones when it was opened on one of them. */
  const targets = [...selected].filter((id) => cardsById.has(id));
  /** Those of them that may be taken off their place. */
  const leaving = unheld(cards, targets);
  const lockAll = targets.some((id) => !cardsById.get(id)!.locked);
  const labelable = targets.some((id) => cardsById.get(id)!.kind !== 'line');
  const renameable = !several && (menuCard?.kind === 'note' || menuCard?.kind === 'column');

  return (
    <div
      className={cn('relative flex min-h-0 flex-1', presenting && 'fixed inset-0 z-40 bg-surface')}
    >
      {!presenting && (
        <BoardToolbar
          tools={[
            { label: 'Note', icon: 'note', onAdd: () => addNote(), drop: 'note' },
            { label: 'Link', icon: 'link', onAdd: () => openDialog('link'), drop: 'link' },
            { label: 'To-do', icon: 'todo', onAdd: () => addTodo(), drop: 'todo' },
            { label: 'Line', icon: 'line', onAdd: () => addLine(false), drop: 'line' },
            { label: 'Board', icon: 'board', onAdd: () => openDialog('board'), drop: 'board' },
            { label: 'Column', icon: 'column', onAdd: () => addColumn(), drop: 'column' },
            { label: 'Comment', icon: 'comment', onAdd: () => addComment(), drop: 'comment' },
            { label: 'Table', icon: 'table', onAdd: () => addTable(), drop: 'table' },
            { label: 'Draw', icon: 'draw', onAdd: addSketch },
            { label: 'Add image', icon: 'image', onAdd: () => setDialog('image') },
            { label: 'Upload', icon: 'upload', onAdd: () => setDialog('file') },
          ]}
          more={[
            { label: 'Heading', icon: 'heading', onAdd: addHeading },
            { label: 'Colour', icon: 'colour', onAdd: addSwatch },
            { label: 'Arrow', icon: 'arrow', onAdd: () => addLine(true) },
            { label: 'Document', icon: 'document', onAdd: addDocument },
            { label: 'Task', icon: 'task', onAdd: () => setDialog('task') },
            { label: 'Drive', icon: 'drive', onAdd: () => setDialog('drive') },
            { label: 'Apply template', icon: 'template', onAdd: () => setDialog('apply') },
          ]}
          trash={{
            count: trash.length,
            open: panel === 'trash',
            onToggle: () => setPanel((open) => (open === 'trash' ? null : 'trash')),
          }}
          text={
            editing && cardsById.get(editing)?.kind === 'note'
              ? {
                  slot: setTextTools,
                  // Focus leaving the note saves it and ends the writing.
                  onBack: () => (document.activeElement as HTMLElement | null)?.blur(),
                }
              : undefined
          }
        />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {!presenting && (
          <TopBarRow>
            <div className="relative flex h-[41px] shrink-0 items-center gap-3 px-4">
              <div className="flex min-w-0 items-center gap-3">{status}</div>
              <h1 className="pointer-events-none absolute inset-x-0 mx-auto w-fit max-w-[40%] truncate text-center font-serif text-[19.8px] lining-nums font-semibold">
                {title}
              </h1>
              <div className="ml-auto flex items-center gap-1 text-[10.8px]">
                {aside}
                <button
                  type="button"
                  aria-label="Undo"
                  title="Undo"
                  disabled={undo.undoStack.length === 0}
                  onClick={() => undo.undo()}
                  className={HEADER_ICON}
                >
                  <HeaderIcon d="M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 10h-2" />
                </button>
                <button
                  type="button"
                  aria-label="Redo"
                  title="Redo"
                  disabled={undo.redoStack.length === 0}
                  onClick={() => undo.redo()}
                  className={HEADER_ICON}
                >
                  <HeaderIcon d="M15 7l4 4-4 4M19 11h-9a5 5 0 0 0 0 10h2" />
                </button>
                <MenuButton label="Export ▾" className={HEADER_TEXT}>
                  {(close) => (
                    <>
                      <MenuCommand
                        disabled={picture.isPending}
                        onClick={() => {
                          close();
                          picture.mutate();
                        }}
                      >
                        Download PNG
                      </MenuCommand>
                      {user?.role !== 'guest' && (
                        <MenuCommand
                          onClick={() => {
                            close();
                            setDialog('template');
                          }}
                        >
                          Save as template
                        </MenuCommand>
                      )}
                    </>
                  )}
                </MenuButton>
                <MenuButton label="View ▾" className={HEADER_TEXT}>
                  {(close) => (
                    <>
                      <MenuCommand
                        onClick={() => {
                          close();
                          startPresenting();
                        }}
                      >
                        Present
                      </MenuCommand>
                      <MenuCommand
                        onClick={() => {
                          close();
                          setDialog('shortcuts');
                        }}
                      >
                        Shortcuts
                      </MenuCommand>
                    </>
                  )}
                </MenuButton>
              </div>
            </div>
          </TopBarRow>
        )}
        {errorText(moveTask.error) && (
          <p role="alert" className="text-danger">
            {errorText(moveTask.error)}
          </p>
        )}
        {errorText(moveCards.error) && (
          <p role="alert" className="text-danger">
            {errorText(moveCards.error)}
          </p>
        )}
        {picture.error && (
          <p role="alert" className="text-danger">
            {picture.error.message}
          </p>
        )}
        {addFiles.isPending && <p className="text-muted">Uploading…</p>}
        {errorText(addFiles.error) && (
          <p role="alert" className="text-danger">
            {errorText(addFiles.error)}
          </p>
        )}
        {notice && (
          <p role="status" className="text-muted">
            {notice}
          </p>
        )}
        {errorText(trashBoard.error) && (
          <p role="alert" className="text-danger">
            {errorText(trashBoard.error)}
          </p>
        )}

        <div className="flex min-h-0 flex-1">
          <div className="relative flex min-w-0 flex-1">
            <div
              ref={surface}
              role="region"
              aria-label="Board canvas"
              onDragOver={(e) => {
                const { types } = e.dataTransfer;
                const takes = [UNSORTED_DRAG_TYPE, TRASH_DRAG_TYPE, TOOL_DRAG_TYPE, 'Files'];
                if (takes.some((t) => types.includes(t))) e.preventDefault();
              }}
              onDrop={(e) => {
                const files = [...e.dataTransfer.files];
                if (files.length > 0) {
                  e.preventDefault();
                  if (!locked) addFiles.mutate({ files, at: screenToBoard(view, pointIn(e)) });
                  return;
                }
                const tool = e.dataTransfer.getData(TOOL_DRAG_TYPE);
                if (tool) {
                  e.preventDefault();
                  if (!locked) dropTool(tool, screenToBoard(view, pointIn(e)));
                  return;
                }
                const parked = e.dataTransfer.getData(UNSORTED_DRAG_TYPE);
                const deleted = e.dataTransfer.getData(TRASH_DRAG_TYPE);
                if (!parked && !deleted) return;
                e.preventDefault();
                const at = screenToBoard(view, pointIn(e));
                if (parked) place(parked, at);
                else restore(deleted, at);
              }}
              onContextMenu={(e) => {
                if (e.target !== e.currentTarget || locked) return;
                e.preventDefault();
                setSelected(new Set());
                setMenu(pointIn(e));
              }}
              style={
                readGrid(doc) && !presenting
                  ? {
                      backgroundImage: 'var(--wb-dots)',
                      backgroundSize: `${dotStep * view.zoom}px ${dotStep * view.zoom}px`,
                      // The dots move with the board.
                      backgroundPosition: `${dots.x}px ${dots.y}px`,
                    }
                  : undefined
              }
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerLeave={() => (hover.current = null)}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="relative min-h-0 flex-1 touch-none overflow-hidden bg-bg"
            >
              {onScreen.map((shape) => {
                const at = boardToScreen(view, shape);
                const card = drawnById.get(shape.id);
                const isLine = card?.kind === 'line';
                // A line is drawn with room around its ends, so that a level one is not cut off.
                const around = isLine ? LINE_PAD : 0;
                const placement = placementsById.get(shape.id);
                const isSelected = selected.has(shape.id);
                const writing = card?.kind === 'note' && editing === card.id;
                return (
                  <Fragment key={shape.id}>
                    <div
                      data-item={shape.id}
                      // Presented with editing prevented: nothing on the card can be pressed or focused.
                      inert={locked}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        // A press on one of several selected items acts on all of them.
                        if (!selected.has(shape.id)) setSelected(new Set([shape.id]));
                        const rect = surface.current!.getBoundingClientRect();
                        setMenu({
                          x: e.clientX - rect.left,
                          y: e.clientY - rect.top,
                          id: shape.id,
                        });
                      }}
                      style={{
                        left: at.x - around,
                        top: at.y - around,
                        width: shape.width * view.zoom + 2 * around,
                        // A note being written is given room to write in.
                        height: Math.max(shape.height * view.zoom + 2 * around, writing ? 240 : 0),
                        // A card being dragged passes over the columns, not under them.
                        zIndex: writing ? 10 : preview.has(shape.id) ? 5 : undefined,
                      }}
                      className={cn(
                        'absolute select-none',
                        // A line has no box: only its stroke can be pressed.
                        isLine ? 'pointer-events-none' : 'overflow-hidden',
                        // A heading is plain text until it is selected, and a board is a tile:
                        // no box, no fill. Every other card is a square white card, as in Milanote.
                        !isLine &&
                          !placement &&
                          !(card?.kind === 'heading' && !isSelected) &&
                          'bg-surface shadow-card',
                        !isLine && isSelected && !writing && 'ring-2 ring-select',
                        // A note being written has a dark outline, as in Milanote.
                        writing && 'ring-2 ring-text',
                        attaching.includes(shape.id) && 'ring-4 ring-select',
                        dropBoard === shape.id && 'ring-4 ring-select',
                      )}
                    >
                      {card?.kind === 'column' && card.tint && (
                        <span
                          data-column-tint={card.tint}
                          style={{ background: card.tint + '26' }}
                          className="pointer-events-none absolute inset-0"
                        />
                      )}
                      {card?.tint && !isLine && (
                        <span
                          data-tint={card.tint}
                          style={{ background: card.tint }}
                          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-1.5"
                        />
                      )}
                      {card?.locked && (
                        <span
                          role="img"
                          aria-label="Locked"
                          className="pointer-events-none absolute right-1 top-1.5 z-10 text-[10.8px]"
                        >
                          🔒
                        </span>
                      )}
                      {card && (
                        <CardBody
                          card={card}
                          boardId={boardId}
                          projectId={projectId}
                          linkedStatus={
                            card.kind === 'column' && card.statusId
                              ? statusName.get(card.statusId)
                              : undefined
                          }
                          stacked={
                            card.kind === 'column' ? columnMembers(cards, card.id).length : 0
                          }
                          editing={editing === card.id}
                          textTools={writing ? textTools : undefined}
                          onText={(value) => {
                            const patch = editField(card, value);
                            if (patch) patchCard(doc, card.id, patch);
                          }}
                          onThread={(thread) => patchCard(doc, card.id, { thread })}
                          onNote={(written) => {
                            // Too long to keep formatted: the words are kept rather than the card lost.
                            const fits = richTextDocSchema.safeParse(written).success;
                            patchCard(doc, card.id, {
                              text: documentLines(written).slice(0, MAX_NOTE_TEXT),
                              doc: fits ? written : null,
                            });
                          }}
                          onCells={(cells) => patchCard(doc, card.id, { cells })}
                          onStrokes={(strokes) => patchCard(doc, card.id, { strokes })}
                          onTodo={(title, items) => {
                            // Each save or tick is its own undo step, however quickly it follows the last one.
                            undo.stopCapturing();
                            // The card grows to show every item; it never shrinks by itself.
                            const height = Math.max(card.height, todoHeight(title, items.length));
                            patchCard(doc, card.id, { title, items, height });
                          }}
                          onDoneEditing={() => setEditing(null)}
                        />
                      )}
                      {placement && (
                        <div className="flex h-full flex-col items-center justify-center gap-2 p-2 text-center">
                          <span
                            aria-hidden="true"
                            style={{ background: paleFor(placement.item.childBoardId) }}
                            className="flex size-[65px] items-center justify-center rounded-[14.4px] text-lg font-semibold"
                          >
                            {initials(placement.item.title)}
                          </span>
                          <span className="max-w-full truncate text-[13.5px] leading-4 font-semibold">
                            {placement.item.title}
                          </span>
                        </div>
                      )}
                    </div>
                    {card && (card.labels?.length || card.reactions?.length) ? (
                      <div
                        style={{ left: at.x, top: at.y + shape.height * view.zoom + 4 }}
                        className="pointer-events-none absolute flex items-center gap-1"
                      >
                        <LabelTags labels={card.labels ?? []} />
                        {card.reactions && card.reactions.length > 0 && (
                          <div
                            aria-label="Reactions"
                            role="group"
                            inert={locked}
                            onPointerDown={(e) => e.stopPropagation()}
                            className="pointer-events-auto flex gap-1"
                          >
                            <ReactionChips
                              reactions={card.reactions}
                              userId={user?.id ?? ''}
                              onToggle={(emoji) => react(card.id, emoji)}
                            />
                          </div>
                        )}
                      </div>
                    ) : null}
                  </Fragment>
                );
              })}

              {presenting && (
                <PresentationBar
                  options={presenting.options}
                  onChange={changePresentation}
                  onStop={stopPresenting}
                />
              )}

              {dropLine && (
                <div
                  data-testid="drop-line"
                  aria-hidden="true"
                  style={{
                    left: boardToScreen(view, dropLine).x,
                    top: boardToScreen(view, dropLine).y - 2,
                    width: dropLine.width * view.zoom,
                  }}
                  className="pointer-events-none absolute z-10 h-1 rounded bg-select"
                />
              )}

              {selectedLine &&
                !selectedLine.locked &&
                !locked &&
                lineEnds(selectedLine).map((point, i) => {
                  const at = boardToScreen(view, point);
                  return (
                    <div
                      key={i}
                      data-end={i === 0 ? 'from' : 'to'}
                      aria-label={i === 0 ? 'Line start' : 'Line end'}
                      style={{ left: at.x - 7, top: at.y - 7 }}
                      className="absolute z-10 size-3.5 cursor-crosshair rounded-full border-2 border-select bg-surface"
                    />
                  );
                })}

              {selectedShape && !selectedLine && !cardsById.get(selectedShape.id)?.locked && (
                <div
                  data-handle="se"
                  aria-label="Resize"
                  style={{
                    left:
                      boardToScreen(view, selectedShape).x + selectedShape.width * view.zoom - 6,
                    top:
                      boardToScreen(view, selectedShape).y + selectedShape.height * view.zoom - 6,
                  }}
                  className="absolute size-3 cursor-nwse-resize rounded-sm bg-select"
                />
              )}

              {menu && (boardMenu || menuCard || menuPlacement) && (
                <ul
                  role="menu"
                  aria-label={boardMenu ? 'Board actions' : 'Item actions'}
                  // Opened inside the canvas, however close to its edge the press was.
                  ref={(el) => {
                    if (!el) return;
                    const area = el.parentElement!;
                    const fit = (at: number, room: number) =>
                      `${Math.max(0, Math.min(at, room))}px`;
                    el.style.left = fit(menu.x, area.clientWidth - el.offsetWidth);
                    el.style.top = fit(menu.y, area.clientHeight - el.offsetHeight);
                  }}
                  className="absolute z-10 max-h-full w-[218px] overflow-y-auto rounded-[10.8px] bg-surface px-[5.4px] py-[3.6px] shadow-menu"
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {boardMenu && (
                    <MenuSection>
                      {(
                        [
                          ['New note', addNote],
                          ['New to-do list', addTodo],
                          ['New link', (at: Point) => openDialog('link', at)],
                          ['New line', (at: Point) => addLine(false, at)],
                          ['New board', (at: Point) => openDialog('board', at)],
                          ['New comment', addComment],
                          ['New column', addColumn],
                          ['New table', addTable],
                        ] as const
                      ).map(([label, run]) => (
                        <MenuItem
                          key={label}
                          label={label}
                          onSelect={() => {
                            setMenu(null);
                            run(screenToBoard(view, boardMenu));
                          }}
                        />
                      ))}
                    </MenuSection>
                  )}
                  {boardMenu && (
                    <MenuSection>
                      <MenuItem
                        label="Paste"
                        keys="Control+V"
                        disabled={!recallClip()}
                        onSelect={() => {
                          setMenu(null);
                          const clip = recallClip();
                          if (clip) paste(clip, screenToBoard(view, boardMenu));
                        }}
                      />
                      <MenuItem
                        label="Select all"
                        keys="Control+A"
                        onSelect={() => {
                          setMenu(null);
                          selectAll();
                        }}
                      />
                      <MenuItem
                        label={readGrid(doc) ? 'Hide grid' : 'Show grid'}
                        onSelect={() => {
                          setMenu(null);
                          writeGrid(doc, !readGrid(doc));
                        }}
                      />
                    </MenuSection>
                  )}
                  {!boardMenu && several && (
                    <MenuSection>
                      <li role="none">
                        <p className="px-[9px] py-[3.6px] text-[10.8px] text-faint">Align</p>
                        <ul role="none" className="grid grid-cols-3">
                          {ALIGNMENTS.map((to) => (
                            <li key={to} role="none">
                              <button
                                type="button"
                                role="menuitem"
                                aria-label={`Align ${to}`}
                                disabled={alignable.length < 2}
                                onClick={() => align(to)}
                                className="w-full rounded-[5.4px] px-2 py-[3.6px] font-medium text-muted capitalize hover:bg-surface-2 hover:text-text disabled:opacity-40"
                              >
                                {to}
                              </button>
                            </li>
                          ))}
                        </ul>
                      </li>
                      <MenuItem
                        label="Connect with arrows"
                        disabled={targets.length < 2}
                        onSelect={connect}
                      />
                    </MenuSection>
                  )}
                  {menuCard && (
                    <MenuSection>
                      {(['Cut', 'Copy'] as const).map((label) => (
                        <MenuItem
                          key={label}
                          label={label}
                          keys={label === 'Cut' ? 'Control+X' : 'Control+C'}
                          disabled={label === 'Cut' && leaving.length === 0}
                          onSelect={() => {
                            copyFromMenu(targets, label === 'Cut');
                            setMenu(null);
                          }}
                        />
                      ))}
                      {!several && (
                        <MenuItem
                          label="Duplicate"
                          onSelect={() => {
                            duplicate(menuCard);
                            setMenu(null);
                          }}
                        />
                      )}
                      {[
                        ...placements.map((p) => ({
                          id: p.item.childBoardId,
                          title: p.item.title,
                        })),
                        ...(parent ? [parent] : []),
                      ].map((target) => (
                        <MenuItem
                          key={target.id}
                          label={`Move to ${target.title}`}
                          disabled={leaving.length === 0}
                          onSelect={() => {
                            detach(doc, leaving);
                            moveCards.mutate({ ids: leaving, to: target.id });
                            setMenu(null);
                          }}
                        />
                      ))}
                      <MenuItem
                        label="Move to Unsorted"
                        disabled={leaving.length === 0}
                        onSelect={() => {
                          park(targets);
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Move to trash"
                        keys="Delete"
                        disabled={leaving.length === 0}
                        onSelect={() => {
                          remove(targets);
                          setMenu(null);
                        }}
                      />
                    </MenuSection>
                  )}
                  {menuCard && (renameable || labelable) && (
                    <MenuSection>
                      {renameable && (
                        <MenuItem
                          label="Rename"
                          onSelect={() => {
                            setEditing(menuCard.id);
                            setMenu(null);
                          }}
                        />
                      )}
                      {!several &&
                        menuCard.kind === 'column' &&
                        (statuses.data ?? []).map((s) => (
                          <MenuItem
                            key={s.id}
                            label={`Link to ${s.name}`}
                            onSelect={() => {
                              patchCard(doc, menuCard.id, { statusId: s.id });
                              setMenu(null);
                            }}
                          />
                        ))}
                      {!several && menuCard.kind === 'column' && menuCard.statusId && (
                        <MenuItem
                          label="Unlink status"
                          onSelect={() => {
                            patchCard(doc, menuCard.id, { statusId: null });
                            setMenu(null);
                          }}
                        />
                      )}
                      {!several && menuCard.kind === 'column' && (
                        <MenuItem
                          label={menuCard.collapsed ? 'Expand column' : 'Collapse column'}
                          onSelect={() => {
                            patchCard(doc, menuCard.id, { collapsed: !menuCard.collapsed });
                            setMenu(null);
                          }}
                        />
                      )}
                      {labelable && (
                        <MenuItem
                          label="Labels"
                          onSelect={() => {
                            setLabelling(
                              targets.filter((id) => cardsById.get(id)!.kind !== 'line'),
                            );
                            setDialog('labels');
                            setMenu(null);
                          }}
                        />
                      )}
                    </MenuSection>
                  )}
                  {menuCard && (
                    <MenuSection>
                      <MenuItem
                        label={lockAll ? 'Lock position' : 'Unlock position'}
                        onSelect={() => patchAll(targets, { locked: lockAll })}
                      />
                    </MenuSection>
                  )}
                  {/* A stacked card's order is its place in the column. */}
                  {menuCard && !several && !menuCard.columnId && (
                    <MenuSection>
                      <MenuItem
                        label="Bring to front"
                        onSelect={() => {
                          undo.stopCapturing();
                          orderCard(doc, menuCard.id, 'front');
                          setMenu(null);
                        }}
                      />
                      <MenuItem
                        label="Send to back"
                        onSelect={() => {
                          undo.stopCapturing();
                          orderCard(doc, menuCard.id, 'back');
                          setMenu(null);
                        }}
                      />
                    </MenuSection>
                  )}
                  {menuCard && (
                    <MenuSection>
                      {labelable && <ColourPicker onPick={(tint) => patchAll(targets, { tint })} />}
                      <ReactionPicker
                        onPick={(emoji) => {
                          react(menuCard.id, emoji);
                          setMenu(null);
                        }}
                      />
                    </MenuSection>
                  )}
                  {menuPlacement && (
                    <MenuSection>
                      <MenuItem
                        label="Open board"
                        onSelect={() => navigate(`/boards/${menuPlacement.item.childBoardId}`)}
                      />
                      <MenuItem
                        label="Move board to trash"
                        onSelect={() => {
                          trashBoard.mutate(menuPlacement.item.childBoardId);
                          setMenu(null);
                        }}
                      />
                    </MenuSection>
                  )}
                  <MenuSection>
                    <MenuItem
                      label="Undo"
                      keys="Control+Z"
                      disabled={undo.undoStack.length === 0}
                      onSelect={() => {
                        undo.undo();
                        setMenu(null);
                      }}
                    />
                    <MenuItem
                      label="Redo"
                      keys="Control+Y"
                      disabled={undo.redoStack.length === 0}
                      onSelect={() => {
                        undo.redo();
                        setMenu(null);
                      }}
                    />
                  </MenuSection>
                </ul>
              )}
            </div>
            {!presenting && (
              <button
                type="button"
                aria-label={`Unsorted (${unsorted.length})`}
                aria-pressed={panel === 'unsorted'}
                onClick={() => setPanel((open) => (open === 'unsorted' ? null : 'unsorted'))}
                className="absolute top-[19px] right-[19px] z-10 rounded-[3px] bg-bg py-1 pr-2.5 pl-2 text-[10.8px] text-muted shadow-[inset_0_0_0_1px_rgba(0,0,0,0.1)] hover:text-text"
              >
                <span className="font-semibold">{unsorted.length}</span> Unsorted
              </button>
            )}
          </div>

          {openedDocument?.kind === 'document' && (
            <DocumentDialog
              card={openedDocument}
              boardId={boardId}
              projectId={projectId}
              onChange={(patch) => patchCard(doc, openedDocument.id, patch)}
              onClose={() => setOpenDocument(null)}
            />
          )}
          {panel === 'unsorted' && !presenting && (
            <UnsortedPanel
              ref={inbox}
              cards={unsorted}
              onPlace={placeInView}
              onClose={() => setPanel(null)}
              preview={sideCard}
            />
          )}
          {panel === 'trash' && !presenting && (
            <TrashPanel
              trash={trash}
              boards={<TrashedBoards projectId={projectId} />}
              onRestore={restore}
              onClose={() => setPanel(null)}
              onEmpty={() => {
                undo.stopCapturing();
                emptyTrash(doc);
              }}
              preview={sideCard}
            />
          )}
        </div>
      </div>

      {dialog === 'board' && (
        <NewBoardDialog
          boardId={boardId}
          at={centreFor(BOARD_ITEM_SIZE.width, BOARD_ITEM_SIZE.height, dialogAt)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'drive' && (
        <DrivePicker
          onClose={() => setDialog(null)}
          onPick={(item) => {
            addDriveCard(item);
            setDialog(null);
          }}
        />
      )}
      {dialog === 'template' && (
        <SaveTemplateDialog title={title} cards={cards} onClose={() => setDialog(null)} />
      )}
      {dialog === 'apply' && (
        <ApplyTemplateDialog boardId={boardId} onClose={() => setDialog(null)} />
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === 'labels' && (
        <LabelsDialog
          cards={cards}
          ids={labelling}
          onSet={(name, on) => {
            undo.stopCapturing();
            setLabel(doc, labelling, name, on);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'task' && (
        <TaskPickDialog
          projectId={projectId}
          onPick={addTaskCard}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'link' && (
        <LinkDialog boardId={boardId} onPreview={addLinkCard} onClose={() => setDialog(null)} />
      )}
      {(dialog === 'image' || dialog === 'file') && (
        <FilePickDialog
          projectId={projectId}
          kind={dialog}
          onPick={(file) => addFileCard(dialog, file)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

/** The row of colours in a card's right-click menu, for the strip along its top. */
function ColourPicker({ onPick }: { onPick: (tint: string | null) => void }) {
  return (
    <li role="none" className="flex gap-1 px-[9px] py-[3.6px]">
      {[{ name: 'None', value: null }, ...PROJECT_COLORS].map(({ name, value }) => (
        <button
          key={name}
          type="button"
          role="menuitem"
          aria-label={value ? `Colour ${name}` : 'No colour'}
          title={name}
          onClick={() => onPick(value)}
          style={{ background: value ?? undefined }}
          className="size-5 rounded border border-line text-[10.8px] leading-none text-muted"
        >
          {value ? '' : '✕'}
        </button>
      ))}
    </li>
  );
}

function MenuItem({
  label,
  keys,
  disabled = false,
  onSelect,
}: {
  label: string;
  /** The key that does the same (`aria-keyshortcuts` form), shown as a small chip on the right. */
  keys?: string;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <li role="none">
      <button
        type="button"
        role="menuitem"
        disabled={disabled}
        aria-keyshortcuts={keys}
        onClick={onSelect}
        className="flex w-full items-center justify-between gap-2 rounded-[5.4px] px-[9px] py-[3.6px] text-left font-medium text-muted hover:bg-surface-2 hover:text-text disabled:opacity-40"
      >
        {label}
        {keys && (
          // One chip per key, as in Milanote: "Ctrl" "X".
          <span aria-hidden="true" className="flex gap-[3px]">
            {keys.split('+').map((key) => (
              <kbd
                key={key}
                className="rounded-[3.6px] bg-black/6 px-1 font-sans text-[9.9px] font-medium"
              >
                {key === 'Control' ? 'Ctrl' : key === 'Delete' ? 'Del' : key}
              </kbd>
            ))}
          </span>
        )}
      </button>
    </li>
  );
}

/** A group of menu commands; groups after the first have a line above them, as in Milanote. */
function MenuSection({ children }: { children: ReactNode }) {
  return (
    <li
      role="none"
      className="not-first:mt-[3.6px] not-first:border-t not-first:border-black/10 not-first:pt-[3.6px]"
    >
      <ul role="group">{children}</ul>
    </li>
  );
}
