import { Color, TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useEffect, useId, useState } from 'react';

/** A ProseMirror document as stored on the Host (JSON). */
export type RichTextDoc = Record<string, unknown>;

const extensions = [StarterKit.configure({ link: { openOnClick: false } }), TextStyle, Color];

/** Text colours offered by the toolbar: mid tones that read on light and dark cards. */
const TEXT_COLOURS: ReadonlyArray<readonly [string, string]> = [
  ['Grey', '#8a8a8a'],
  ['Red', '#e5484d'],
  ['Orange', '#f76b15'],
  ['Yellow', '#d6a400'],
  ['Green', '#30a46c'],
  ['Blue', '#0090ff'],
  ['Purple', '#8e4ec6'],
  ['Pink', '#d6409f'],
];

/** Emoji that can be typed into a document from its toolbar. */
const EMOJI = ['👍', '✅', '❓', '🎯', '💡'];

/** True for `null` and for documents with no text, so empty briefs are stored as `null`. */
export function isRichTextEmpty(doc: RichTextDoc | null | undefined): boolean {
  if (!doc) return true;
  const walk = (node: unknown): boolean => {
    if (!node || typeof node !== 'object') return false;
    const n = node as { type?: string; text?: string; content?: unknown[] };
    if (typeof n.text === 'string' && n.text.trim() !== '') return true;
    if (n.type && n.type !== 'doc' && n.type !== 'paragraph' && !n.content && n.type !== 'text') {
      return true; // an image, rule, etc.
    }
    return Array.isArray(n.content) && n.content.some(walk);
  };
  return !walk(doc);
}

function ToolbarButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={
        'rounded px-2 py-1 text-xs font-medium hover:bg-surface-2 ' +
        (active ? 'bg-surface-2 text-text' : 'text-muted')
      }
    >
      {label}
    </button>
  );
}

/** Link: asks for an address (web addresses only) and makes the selected text a link. */
function LinkControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  return (
    <>
      <ToolbarButton label="Link" active={open} onClick={() => setOpen(!open)} />
      {open && (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            const href = address.trim();
            if (!/^https?:\/\/\S+$/i.test(href)) return;
            const chain = editor.chain().focus();
            if (editor.state.selection.empty) {
              chain
                .insertContent({
                  type: 'text',
                  text: href,
                  marks: [{ type: 'link', attrs: { href } }],
                })
                .run();
            } else {
              chain.setLink({ href }).run();
            }
            setAddress('');
            setOpen(false);
          }}
        >
          <input
            aria-label="Link address"
            placeholder="https://"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className="w-44 rounded border border-line bg-surface px-1.5 py-0.5 text-xs"
          />
          <button
            type="submit"
            className="rounded px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2"
          >
            Add link
          </button>
        </form>
      )}
    </>
  );
}

/** Text colour: a row of swatches that colour the selected text, and "Default" to take it off. */
function ColourControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const current = editor.getAttributes('textStyle').color as string | undefined;
  return (
    <>
      <ToolbarButton
        label="Text colour"
        active={open || !!current}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div role="group" aria-label="Text colour" className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={!current}
            className="rounded px-2 py-1 text-xs font-medium text-muted hover:bg-surface-2"
            onClick={() => {
              editor.chain().focus().unsetColor().run();
              setOpen(false);
            }}
          >
            Default
          </button>
          {TEXT_COLOURS.map(([name, hex]) => (
            <button
              key={hex}
              type="button"
              aria-label={name}
              aria-pressed={current === hex}
              title={name}
              className="size-5 rounded-full border border-line aria-pressed:outline-2 aria-pressed:outline-accent"
              style={{ backgroundColor: hex }}
              onClick={() => {
                editor.chain().focus().setColor(hex).run();
                setOpen(false);
              }}
            />
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Mention: inserts "@Name" for someone on the project. The text is only text: nobody is told by
 * this (the mention notice is for comments and task comments).
 */
function MentionControl({ editor, names }: { editor: Editor; names: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ToolbarButton label="@ Mention" active={open} onClick={() => setOpen(!open)} />
      {open && (
        <ul aria-label="Mention someone" className="flex flex-wrap gap-1">
          {names.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="rounded px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2"
                onClick={() => {
                  editor.chain().focus().insertContent(`@${name} `).run();
                  setOpen(false);
                }}
              >
                @{name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Toolbar({ editor, mentionNames }: { editor: Editor; mentionNames?: string[] }) {
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      className="flex flex-wrap items-center gap-1 border-b border-line p-1"
    >
      <ToolbarButton
        label="Bold"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      />
      <ToolbarButton
        label="Italic"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      />
      <ToolbarButton
        label="Heading"
        active={editor.isActive('heading', { level: 2 })}
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
      />
      <ToolbarButton
        label="Bullet list"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      />
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      />
      <ColourControl editor={editor} />
      <LinkControl editor={editor} />
      {mentionNames && <MentionControl editor={editor} names={mentionNames} />}
      {mentionNames &&
        EMOJI.map((emoji) => (
          <button
            key={emoji}
            type="button"
            aria-label={`Insert ${emoji}`}
            className="rounded px-1.5 py-1 text-sm hover:bg-surface-2"
            onClick={() => editor.chain().focus().insertContent(emoji).run()}
          >
            {emoji}
          </button>
        ))}
    </div>
  );
}

const PROSE =
  'min-h-32 px-3 py-2 text-sm outline-none [&_h2]:mt-2 [&_h2]:text-base [&_h2]:font-semibold ' +
  '[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-1 [&_a]:text-accent [&_a]:underline';

/**
 * Rich-text box for briefs, instructions and documents. `onChange` gets the document JSON.
 * `mentionNames` (people on the project) adds the mention and emoji buttons; documents use it.
 */
export function RichTextEditor({
  label,
  value,
  onChange,
  mentionNames,
  autoFocus = false,
}: {
  label: string;
  value?: RichTextDoc | null;
  onChange: (doc: RichTextDoc) => void;
  mentionNames?: string[];
  /** Puts the cursor at the end of the text when the box appears. */
  autoFocus?: boolean;
}) {
  const id = useId();
  const editor = useEditor({
    extensions,
    autofocus: autoFocus ? 'end' : false,
    content: (value as object | null | undefined) ?? undefined,
    editorProps: {
      attributes: {
        id,
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        class: PROSE,
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.getJSON() as RichTextDoc),
  });
  return (
    <div className="rounded-md border border-line bg-surface focus-within:outline-2 focus-within:outline-accent">
      {editor && <Toolbar editor={editor} mentionNames={mentionNames} />}
      <EditorContent editor={editor} />
    </div>
  );
}

/** Read-only rendering of a stored document. */
export function RichTextView({ value }: { value: RichTextDoc }) {
  const editor = useEditor({
    extensions,
    content: value as object,
    editable: false,
    editorProps: { attributes: { class: PROSE.replace('min-h-32 ', '') } },
  });
  // The text can change while it is on screen, when someone else edits it.
  const json = JSON.stringify(value);
  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== json) {
      editor.commands.setContent(JSON.parse(json) as object);
    }
  }, [editor, json]);
  return <EditorContent editor={editor} />;
}
