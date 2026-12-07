import { z } from 'zod';

import {
  columnCardSchema,
  documentCardSchema,
  headingCardSchema,
  linkCardSchema,
  lineCardSchema,
  noteCardSchema,
  swatchCardSchema,
  sketchCardSchema,
  tableCardSchema,
  todoCardSchema,
  type Card,
} from './cards';

/**
 * A board template: cards a new board starts with. Only cards that mean the same on any project
 * are kept (notes, headings, columns, lines, links, tables, documents and to-do lists). Pictures, files and
 * tasks belong to their project, and a column's link to a task status is dropped, since statuses
 * are per project.
 */
export const templateCardSchema = z.discriminatedUnion('kind', [
  noteCardSchema,
  headingCardSchema,
  swatchCardSchema,
  sketchCardSchema,
  columnCardSchema.omit({ statusId: true }),
  lineCardSchema,
  linkCardSchema,
  tableCardSchema,
  documentCardSchema,
  todoCardSchema,
]);
export type TemplateCard = z.infer<typeof templateCardSchema>;

/** The cards of a board that a template keeps, ready to store. */
export function templateCards(cards: readonly Card[]): TemplateCard[] {
  const kept: TemplateCard[] = [];
  // Reactions belong to the people who saw this board, not to its template.
  for (const { reactions: _reactions, ...card } of cards) {
    if (card.kind === 'column') {
      const { statusId: _status, ...column } = card;
      kept.push(column);
    } else if (
      card.kind === 'note' ||
      card.kind === 'heading' ||
      card.kind === 'swatch' ||
      card.kind === 'sketch' ||
      card.kind === 'line' ||
      card.kind === 'link' ||
      card.kind === 'table' ||
      card.kind === 'document' ||
      card.kind === 'todo'
    ) {
      kept.push(card);
    }
  }
  return kept;
}

/** Built-in templates have ids starting with this; saved ones have plain ids. */
export const BUILT_IN_TEMPLATE_PREFIX = 'builtin:';

export const boardTemplateSchema = z.object({
  id: z.string(),
  name: z.string(),
  builtIn: z.boolean(),
  cardCount: z.number().int(),
  /** Who saved it; `null` for built-in templates. */
  createdBy: z.string().nullable(),
  createdByName: z.string().nullable(),
});
export type BoardTemplate = z.infer<typeof boardTemplateSchema>;
export const boardTemplateListSchema = z.array(boardTemplateSchema);

/** At most this many cards in one template. */
export const MAX_TEMPLATE_CARDS = 500;

export const createBoardTemplateRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
  cards: z
    .array(templateCardSchema)
    .min(1, 'The board has nothing a template can keep')
    .max(MAX_TEMPLATE_CARDS, `A template holds at most ${MAX_TEMPLATE_CARDS} cards`),
});
export type CreateBoardTemplateRequest = z.infer<typeof createBoardTemplateRequestSchema>;

/**
 * The template a person's new boards start from (`null` = a blank board). Built-in templates have
 * ids such as `builtin:...`, so any short id is allowed; the Host checks it when it is used.
 */
export const boardSettingsSchema = z.object({
  defaultTemplateId: z.string().min(1).max(100).nullable(),
});
export type BoardSettings = z.infer<typeof boardSettingsSchema>;

/** Renaming a saved template: only the name changes. */
export const renameBoardTemplateRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(80),
});
export type RenameBoardTemplateRequest = z.infer<typeof renameBoardTemplateRequestSchema>;

/** Replaces every card on a board with a template's cards. Child boards are kept. */
export const applyBoardTemplateRequestSchema = z.object({
  templateId: z.string().min(1).max(100),
});
export type ApplyBoardTemplateRequest = z.infer<typeof applyBoardTemplateRequestSchema>;
