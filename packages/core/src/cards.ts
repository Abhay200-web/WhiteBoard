import { z } from 'zod';

import { HEX_COLOUR } from './colour';
import { MAX_DOCUMENT_TITLE, richTextDocSchema } from './documents';

/**
 * Cards live in a board's live document (`cards` map, one Y.Map per card), not in the database.
 * Every card has a place and size on its board. Values are checked when read, so a card that does
 * not match its kind is skipped rather than shown broken.
 */
export const CARD_KINDS = [
  'note',
  'heading',
  'swatch',
  'sketch',
  'drive',
  'comment',
  'image',
  'file',
  'link',
  'column',
  'line',
  'task',
  'table',
  'document',
  'todo',
] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** The emoji offered on a card. Any short text is read back, so the list can grow later. */
export const REACTION_EMOJI = ['👍', '❤️', '😄', '🎉', '👀', '✅'] as const;

/** One person's reaction to a card. The name is kept as written at the time. */
export const reactionSchema = z.object({
  emoji: z.string().min(1).max(16),
  userId: z.string().min(1),
  name: z.string().max(200),
});
export type Reaction = z.infer<typeof reactionSchema>;

/** The most labels on one card, and the longest a label's name may be. */
export const MAX_LABELS = 10;
export const MAX_LABEL = 40;

const place = {
  id: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  width: z.number().finite().positive(),
  height: z.number().finite().positive(),
  /** Stacking order: higher is drawn on top. Missing means 0; equal cards keep the order they were added. */
  z: z.number().finite().optional(),
  reactions: z.array(reactionSchema).max(300).optional(),
  /** Short names tagged onto the card; boards offer the ones already on them. */
  labels: z.array(z.string().min(1).max(MAX_LABEL)).max(MAX_LABELS).optional(),
  /** The colour of the strip along the card's top. */
  tint: z.string().regex(HEX_COLOUR).nullish(),
  /** Held where it is: it cannot be moved, resized or taken off the board. */
  locked: z.boolean().optional(),
  /** Parked in the board's Unsorted inbox: not drawn on the canvas until it is placed. */
  unsorted: z.boolean().optional(),
  /** The column the card is stacked in; its place and width then come from the column. */
  columnId: z.string().min(1).nullish(),
  /** Its order in that column: lower is higher up. */
  slot: z.number().finite().optional(),
};

export const MAX_NOTE_TEXT = 5000;

export const noteCardSchema = z.object({
  ...place,
  kind: z.literal('note'),
  /** The note's plain words, one block per line: what search, the picture and old notes use. */
  text: z.string().max(MAX_NOTE_TEXT),
  /** The formatted text, once the note has been written in the rich-text box. */
  doc: richTextDocSchema.nullish(),
});

/** Large text with no box: a section title on a board. */
export const headingCardSchema = z.object({
  ...place,
  kind: z.literal('heading'),
  text: z.string().max(300),
});

/** A colour block showing its code; the nearest plain name is shown under it. */
export const swatchCardSchema = z.object({
  ...place,
  kind: z.literal('swatch'),
  color: z.string().regex(HEX_COLOUR),
});

/** Limits on a sketch: strokes per card and points per stroke. Checked when the card is read. */
export const SKETCH_MAX_STROKES = 500;
export const SKETCH_MAX_POINTS = 5000;

/** One pen stroke of a sketch card. Points are in the card's own coordinates (0 to its width and height). */
export const sketchStrokeSchema = z.object({
  color: z.string().regex(HEX_COLOUR),
  points: z
    .array(z.tuple([z.number(), z.number()]))
    .min(1)
    .max(SKETCH_MAX_POINTS),
});
export type SketchStroke = z.infer<typeof sketchStrokeSchema>;

/** A free drawing: the strokes drawn on it, each one a colour and its points. */
export const sketchCardSchema = z.object({
  ...place,
  kind: z.literal('sketch'),
  strokes: z.array(sketchStrokeSchema).max(SKETCH_MAX_STROKES),
});

/** A file in Google Drive, shown on the board. The bytes stay in Drive; the Host streams them. */
export const driveCardSchema = z.object({
  ...place,
  kind: z.literal('drive'),
  fileId: z.string().min(1).max(200),
  name: z.string().max(300),
  mimeType: z.string().max(200),
});

/** One reply in a comment card's thread. The author's name is kept as written at the time. */
export const cardReplySchema = z.object({
  id: z.string().min(1),
  authorId: z.string().min(1),
  authorName: z.string().max(200),
  body: z.string().trim().min(1).max(5000),
  /** Project members @-mentioned in it. */
  mentions: z.array(z.string()).max(50),
  createdAt: z.number().int(),
  editedAt: z.number().int().nullable(),
});
export type CardReply = z.infer<typeof cardReplySchema>;

/** A floating thread of replies, kept in the board's live document with the other cards. */
export const commentCardSchema = z.object({
  ...place,
  kind: z.literal('comment'),
  thread: z.array(cardReplySchema).max(200),
});

export const imageCardSchema = z.object({
  ...place,
  kind: z.literal('image'),
  fileId: z.string().min(1),
  name: z.string().max(255),
});

export const fileCardSchema = z.object({
  ...place,
  kind: z.literal('file'),
  fileId: z.string().min(1),
  name: z.string().max(255),
  mimeType: z.string().max(255),
});

/** A link's page picture, kept on the Host under `key`; its size in pixels gives the card's shape. */
export const linkPictureSchema = z.object({
  key: z.string().regex(/^[0-9a-f]{64}$/),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
});
export type LinkPicture = z.infer<typeof linkPictureSchema>;

export const linkCardSchema = z.object({
  ...place,
  kind: z.literal('link'),
  url: z.string().url().max(2048),
  title: z.string().max(300),
  description: z.string().max(1000),
  picture: linkPictureSchema.nullish(),
});

/** A titled container: cards dropped in it stack under its title and move with it. */
export const columnCardSchema = z.object({
  ...place,
  kind: z.literal('column'),
  title: z.string().max(120),
  /** A task status this column stands for: a task dropped here moves to that status. Optional. */
  statusId: z.string().min(1).nullish(),
  /** Collapsed: only its title shows, and the cards stacked in it are hidden. */
  collapsed: z.boolean().optional(),
});

/** A task from the project, shown on the board. Its details are read from the task itself. */
export const taskCardSchema = z.object({
  ...place,
  kind: z.literal('task'),
  taskId: z.string().min(1),
});

/** A table card's size limits: a grid of short text cells. */
export const MAX_TABLE_ROWS = 20;
export const MAX_TABLE_COLUMNS = 10;

/** A grid of text cells, `cells[row][column]`. Rows may differ in length; missing cells read as empty. */
export const tableCardSchema = z.object({
  ...place,
  kind: z.literal('table'),
  cells: z
    .array(z.array(z.string().max(300)).max(MAX_TABLE_COLUMNS))
    .min(1)
    .max(MAX_TABLE_ROWS),
});

/**
 * A titled rich-text page. The card shows its title and word count; a double-click opens the text.
 */
export const documentCardSchema = z.object({
  ...place,
  kind: z.literal('document'),
  title: z.string().max(MAX_DOCUMENT_TITLE),
  doc: richTextDocSchema,
});

/** A to-do card's size limits. */
export const MAX_TODO_ITEMS = 100;
export const MAX_TODO_TITLE = 120;

/** A checklist with an optional title (empty = none). */
export const todoCardSchema = z.object({
  ...place,
  kind: z.literal('todo'),
  title: z.string().max(MAX_TODO_TITLE),
  items: z.array(z.object({ text: z.string().max(500), done: z.boolean() })).max(MAX_TODO_ITEMS),
});
export type TodoItem = z.infer<typeof todoCardSchema>['items'][number];

/**
 * A straight line between two opposite corners of its box. It starts at the top, or at the bottom
 * when `reversed`; it starts on the left, or on the right when `backward`. `arrow` adds a head at
 * the end.
 */
export const lineCardSchema = z.object({
  ...place,
  kind: z.literal('line'),
  reversed: z.boolean(),
  backward: z.boolean().optional(),
  arrow: z.boolean(),
  /** The card the start, or the end, is attached to: that end then follows the card. */
  from: z.string().min(1).nullish(),
  to: z.string().min(1).nullish(),
});

export const cardSchema = z.discriminatedUnion('kind', [
  noteCardSchema,
  headingCardSchema,
  swatchCardSchema,
  sketchCardSchema,
  driveCardSchema,
  commentCardSchema,
  imageCardSchema,
  fileCardSchema,
  linkCardSchema,
  columnCardSchema,
  lineCardSchema,
  taskCardSchema,
  tableCardSchema,
  documentCardSchema,
  todoCardSchema,
]);
export type Card = z.infer<typeof cardSchema>;

/** What the link preview endpoint returns: the page's title, description and kept picture. */
export const linkPreviewRequestSchema = z.object({
  url: z.string().trim().url().max(2048),
});
export const linkPreviewSchema = z.object({
  url: z.string(),
  title: z.string(),
  description: z.string(),
  picture: linkPictureSchema.nullable(),
});
export type LinkPreview = z.infer<typeof linkPreviewSchema>;
