import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@whiteboard/core';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import type * as Api from '../../lib/api';
import { DocumentEditor, type DocumentCard } from './DocumentDialog';

const downloadFile = vi.fn();
vi.mock('../../lib/api', async (original) => ({
  ...(await original<typeof Api>()),
  downloadFile: (path: string) => downloadFile(path),
}));
vi.mock('../../pages/projects/useProject', () => ({
  useProject: () => ({ data: { members: [{ name: 'Mia' }, { name: 'Bo' }] } }),
}));

const card: DocumentCard = {
  id: 'c1',
  kind: 'document',
  x: 0,
  y: 0,
  width: 300,
  height: 200,
  title: 'Launch plan',
  doc: { type: 'doc', content: [{ type: 'paragraph' }] },
} as DocumentCard & Card;

function editor(onChange = vi.fn()) {
  render(
    <MemoryRouter>
      <DocumentEditor card={card} boardId="b1" projectId="p1" onChange={onChange} />
    </MemoryRouter>,
  );
  return { onChange, text: () => screen.getByRole('textbox', { name: 'Document text' }) };
}

describe('document editor', () => {
  it('inserts a project member as @Name', async () => {
    const user = userEvent.setup();
    const { text } = editor();
    await user.click(text());
    await user.click(screen.getByRole('button', { name: '@ Mention' }));
    await user.click(
      within(screen.getByRole('list', { name: 'Mention someone' })).getByRole('button', {
        name: '@Mia',
      }),
    );
    await waitFor(() => expect(text().textContent).toContain('@Mia'));
  });

  it('inserts an emoji from the toolbar', async () => {
    const user = userEvent.setup();
    const { text } = editor();
    await user.click(text());
    await user.click(screen.getByRole('button', { name: 'Insert ✅' }));
    await waitFor(() => expect(text().textContent).toContain('✅'));
  });

  it('adds a link only for a web address', async () => {
    const user = userEvent.setup();
    const { text } = editor();
    await user.click(text());
    await user.type(text(), 'See here');
    await user.click(screen.getByRole('button', { name: 'Link' }));
    const address = screen.getByRole('textbox', { name: 'Link address' });

    await user.type(address, 'not a link');
    await user.click(screen.getByRole('button', { name: 'Add link' }));
    expect(text().querySelector('a')).toBeNull();

    await user.clear(address);
    await user.type(address, 'https://example.com/brief');
    await user.click(screen.getByRole('button', { name: 'Add link' }));
    await waitFor(() => expect(text().querySelector('a')).not.toBeNull());
    expect(text().querySelector('a')).toHaveAttribute('href', 'https://example.com/brief');
  });

  it('downloads the document as Markdown and as Word, and links to its own page', async () => {
    const user = userEvent.setup();
    editor();
    await user.click(screen.getByRole('button', { name: 'Download Markdown' }));
    expect(downloadFile).toHaveBeenLastCalledWith('/boards/b1/documents/c1/export?format=markdown');
    await user.click(screen.getByRole('button', { name: 'Download Word' }));
    expect(downloadFile).toHaveBeenLastCalledWith('/boards/b1/documents/c1/export?format=docx');
    expect(screen.getByRole('link', { name: 'Open as a page' })).toHaveAttribute(
      'href',
      '/e/b1/c1',
    );
  });
});
