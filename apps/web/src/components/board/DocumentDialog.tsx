import { MAX_DOCUMENT_TITLE, documentWordCount, wordsLabel, type Card } from '@whiteboard/core';
import { RichTextEditor, type RichTextDoc } from '@whiteboard/editor';
import { Button, Field, Input, Modal } from '@whiteboard/ui';
import { Link } from 'react-router';

import { downloadFile } from '../../lib/api';
import { useProject } from '../../pages/projects/useProject';

export type DocumentCard = Extract<Card, { kind: 'document' }>;

/**
 * A document card's title and text, edited in place. Each change is written to the board at once,
 * so people with the board open see it live. Used in a centred dialog over the board and on the
 * document's own page.
 */
export function DocumentEditor({
  card,
  boardId,
  projectId,
  onChange,
}: {
  card: DocumentCard;
  boardId: string;
  projectId: string;
  onChange: (patch: { title?: string; doc?: RichTextDoc }) => void;
}) {
  const project = useProject(projectId);
  const names = (project.data?.members ?? []).map((m) => m.name);
  const exportUrl = (format: 'markdown' | 'docx') =>
    `/boards/${boardId}/documents/${card.id}/export?format=${format}`;
  return (
    <div className="flex flex-col gap-4">
      <Field label="Title">
        <Input
          value={card.title}
          maxLength={MAX_DOCUMENT_TITLE}
          onChange={(e) => onChange({ title: e.target.value })}
        />
      </Field>
      <RichTextEditor
        label="Document text"
        value={card.doc}
        mentionNames={names}
        onChange={(doc) => onChange({ doc })}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">{wordsLabel(documentWordCount(card.doc))}</p>
        <div className="flex items-center gap-2 text-sm">
          <Button variant="ghost" onClick={() => void downloadFile(exportUrl('markdown'))}>
            Download Markdown
          </Button>
          <Button variant="ghost" onClick={() => void downloadFile(exportUrl('docx'))}>
            Download Word
          </Button>
          <Link to={`/e/${boardId}/${card.id}`} className="text-accent underline">
            Open as a page
          </Link>
        </div>
      </div>
    </div>
  );
}

/** The document in a centred dialog over the board. */
export function DocumentDialog({
  card,
  boardId,
  projectId,
  onChange,
  onClose,
}: {
  card: DocumentCard;
  boardId: string;
  projectId: string;
  onChange: (patch: { title?: string; doc?: RichTextDoc }) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={card.title || 'Untitled document'} onClose={onClose} size="lg">
      <DocumentEditor card={card} boardId={boardId} projectId={projectId} onChange={onChange} />
    </Modal>
  );
}
