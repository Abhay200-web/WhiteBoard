import { MAX_DOCUMENT_TITLE, documentWordCount, wordsLabel, type Card } from '@whiteboard/core';
import { RichTextEditor, type RichTextDoc } from '@whiteboard/editor';
import { Field, Input, Modal } from '@whiteboard/ui';

/**
 * A document card's text, edited in a centred page over the board. Each change is written to the
 * board at once, so people with the board open see it live.
 */
export function DocumentDialog({
  card,
  onChange,
  onClose,
}: {
  card: Extract<Card, { kind: 'document' }>;
  onChange: (patch: { title?: string; doc?: RichTextDoc }) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={card.title || 'Untitled document'} onClose={onClose} size="lg">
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
          onChange={(doc) => onChange({ doc })}
        />
        <p className="text-xs text-muted">{wordsLabel(documentWordCount(card.doc))}</p>
      </div>
    </Modal>
  );
}
