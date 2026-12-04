import { describe, expect, it } from 'vitest';

import { cardSchema } from './cards';
import {
  documentLines,
  textToDocument,
  documentPlainText,
  documentWordCount,
  EMPTY_RICH_TEXT_DOC,
  wordsLabel,
} from './documents';

const place = { id: 'd1', x: 0, y: 0, width: 260, height: 160 };
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const doc = (...paragraphs: string[]) => ({ type: 'doc', content: paragraphs.map(paragraph) });

describe('document text', () => {
  it('reads the words of every block in order, and counts them', () => {
    const page = {
      type: 'doc',
      content: [
        paragraph('Brand brief'),
        { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Logo')] }] },
      ],
    };
    expect(documentPlainText(page)).toBe('Brand brief Logo');
    expect(documentWordCount(page)).toBe(3);
  });

  it('counts an empty document as no words, and names the count', () => {
    expect(documentWordCount(EMPTY_RICH_TEXT_DOC)).toBe(0);
    expect(wordsLabel(0)).toBe('0 words');
    expect(wordsLabel(1)).toBe('1 word');
    expect(documentWordCount(doc('Two words'))).toBe(2);
  });
});

describe('document card', () => {
  it('accepts a titled document, with an empty title or text too', () => {
    expect(
      cardSchema.safeParse({ ...place, kind: 'document', title: 'Brief', doc: doc('Hi') }).success,
    ).toBe(true);
    expect(
      cardSchema.safeParse({ ...place, kind: 'document', title: '', doc: EMPTY_RICH_TEXT_DOC })
        .success,
    ).toBe(true);
  });

  it('refuses a title that is too long, and a document that is too big', () => {
    expect(
      cardSchema.safeParse({
        ...place,
        kind: 'document',
        title: 'x'.repeat(121),
        doc: EMPTY_RICH_TEXT_DOC,
      }).success,
    ).toBe(false);
    expect(
      cardSchema.safeParse({
        ...place,
        kind: 'document',
        title: 'Big',
        doc: doc('x'.repeat(200_001)),
      }).success,
    ).toBe(false);
  });
});

describe('notes as lines', () => {
  it('turns plain text into a document and back, and marks list items', () => {
    expect(documentLines(textToDocument('one\n\ntwo'))).toBe('one\n\ntwo');
    const item = { type: 'listItem', content: textToDocument('a').content };
    const list = { type: 'doc', content: [{ type: 'bulletList', content: [item] }] };
    expect(documentLines(list)).toBe('• a');
  });
});
