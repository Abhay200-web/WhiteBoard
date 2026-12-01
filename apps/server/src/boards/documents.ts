import { Document, HeadingLevel, Packer, Paragraph } from 'docx';
import { boardUpdates, type Db } from '@whiteboard/db';
import { asc, eq } from 'drizzle-orm';
import * as Y from 'yjs';

import { briefLines, type TipTapNode } from '../projects/export';

/** The board's live document as it is stored: every saved update, replayed in order. */
export function storedBoardDoc(db: Db, boardId: string): Y.Doc {
  const doc = new Y.Doc();
  const rows = db
    .select({ data: boardUpdates.data })
    .from(boardUpdates)
    .where(eq(boardUpdates.boardId, boardId))
    .orderBy(asc(boardUpdates.id))
    .all();
  for (const row of rows) Y.applyUpdate(doc, new Uint8Array(row.data));
  return doc;
}

/** A document card's title and text, or `null` if the card is missing or is not a document. */
export function findDocumentCard(
  doc: Y.Doc,
  cardId: string,
): { title: string; text: TipTapNode | null } | null {
  const entry = doc.getMap<Y.Map<unknown>>('cards').get(cardId);
  if (!entry || entry.get('kind') !== 'document') return null;
  return {
    title: String(entry.get('title') ?? ''),
    text: (entry.get('doc') as TipTapNode | null | undefined) ?? null,
  };
}

/** The document as Markdown: its title, then one block per paragraph or list item. */
export function documentMarkdown(title: string, text: TipTapNode | null): string {
  const body = briefLines(text).join('\n\n');
  return `# ${title || 'Untitled document'}\n\n${body}\n`;
}

/** The document as a Word file: a heading, then one paragraph per paragraph or list item. */
export async function documentDocx(title: string, text: TipTapNode | null): Promise<Buffer> {
  const children = [
    new Paragraph({ text: title || 'Untitled document', heading: HeadingLevel.HEADING_1 }),
    ...briefLines(text).map((line) => new Paragraph({ text: line })),
  ];
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
