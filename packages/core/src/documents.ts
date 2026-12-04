import { z } from 'zod';

/**
 * A document card's text is a rich-text document (ProseMirror JSON, as TipTap writes it). It is
 * kept inside the board's live document, so the whole document is sent on every change: keep it
 * small.
 */
export const MAX_DOCUMENT_CHARS = 200_000;
export const MAX_DOCUMENT_TITLE = 120;

export const richTextDocSchema = z
  .record(z.string(), z.unknown())
  .refine((doc) => JSON.stringify(doc).length <= MAX_DOCUMENT_CHARS, 'The document is too long');

/** A new document: one empty paragraph. */
export const EMPTY_RICH_TEXT_DOC = { type: 'doc', content: [{ type: 'paragraph' }] };

/** The plain text of a rich-text document: its words in reading order, single-spaced. */
export function documentPlainText(doc: Record<string, unknown>): string {
  const parts: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const { text, content } = node as { text?: unknown; content?: unknown };
    if (typeof text === 'string') parts.push(text);
    if (Array.isArray(content)) {
      content.forEach(walk);
      parts.push(' '); // a block ends here, so the next one starts a new word
    }
  };
  walk(doc);
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/** How many words a document holds. */
export function documentWordCount(doc: Record<string, unknown>): number {
  const text = documentPlainText(doc);
  return text === '' ? 0 : text.split(' ').length;
}

/** "1 word" or "12 words", as a document card shows it. */
export function wordsLabel(count: number): string {
  return `${count} ${count === 1 ? 'word' : 'words'}`;
}

/** A rich-text document as lines: one per paragraph or heading, list items marked with a dot. */
export function documentLines(doc: Record<string, unknown>): string {
  const lines: string[] = [];
  type Node = { type?: string; text?: string; content?: Node[] };
  const inline = (node: Node): string =>
    node.type === 'hardBreak' ? '\n' : (node.text ?? (node.content ?? []).map(inline).join(''));
  const walk = (node: Node, mark: string) => {
    if (node.type === 'paragraph' || node.type === 'heading' || node.type === 'codeBlock') {
      lines.push(mark + inline(node));
      return;
    }
    (node.content ?? []).forEach((child) => walk(child, node.type === 'listItem' ? '• ' : mark));
  };
  walk(doc as Node, '');
  return lines.join('\n').trimEnd();
}

/** Plain text as a rich-text document, one paragraph per line. */
export function textToDocument(text: string): Record<string, unknown> {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      ...(line && { content: [{ type: 'text', text: line }] }),
    })),
  };
}
