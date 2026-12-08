import { Color, TextStyle } from '@tiptap/extension-text-style';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useEffect, useId, useState, type ReactNode } from 'react';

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

/** Pictograms of the side toolbar (24 px, stroke only), in the style of the board's tools. */
const ICONS = {
  'Text style': 'M5 6V4h14v2M12 4v16M9 20h6',
  Bold: 'M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z',
  Italic: 'M10 4h8M6 20h8M14 4l-4 16',
  'Bullet list': 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  'Numbered list': 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 13.5a1.5 1.5 0 1 1 2.5 1L4 17h3',
  Link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
} as const;

/**
 * Where the toolbar is drawn: a row above the text, or a column of icons over small labels
 * (the board's left toolbar while a note is written, as in Milanote).
 */
type Layout = 'row' | 'column';

function ToolbarButton({
  label,
  active,
  onClick,
  layout = 'row',
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  layout?: Layout;
}) {
  const icon = layout === 'column' ? ICONS[label as keyof typeof ICONS] : undefined;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={
        icon
          ? 'flex w-full flex-col items-center gap-0.5 rounded-md py-1 text-center text-[10px] leading-3 text-text hover:bg-black/5 ' +
            (active ? 'bg-black/5' : '')
          : 'rounded px-2 py-1 text-left text-xs font-medium hover:bg-surface-2 ' +
            (active ? 'bg-surface-2 text-text' : 'text-muted')
      }
    >
      {icon && (
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-[22px] shrink-0 fill-none stroke-current"
          strokeWidth={1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={icon} />
        </svg>
      )}
      {label}
    </button>
  );
}

/** What a control opens: inline in the row, or a small menu beside the side toolbar. */
function Panel({ layout, children }: { layout: Layout; children: ReactNode }) {
  return layout === 'column' ? (
    <div className="absolute top-0 left-full z-40 ml-2 flex w-max flex-col gap-1 rounded-[10.8px] bg-surface p-2 shadow-menu">
      {children}
    </div>
  ) : (
    children
  );
}

/** Link: asks for an address (web addresses only) and makes the selected text a link. */
function LinkControl({ editor, layout }: { editor: Editor; layout: Layout }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState('');
  return (
    <Wrap layout={layout}>
      <ToolbarButton label="Link" active={open} onClick={() => setOpen(!open)} layout={layout} />
      {open && (
        <Panel layout={layout}>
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
        </Panel>
      )}
    </Wrap>
  );
}

/** Swatches that colour the selected text, and "Default" to take the colour off. */
function ColourSwatches({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current = editor.getAttributes('textStyle').color as string | undefined;
  return (
    <div role="group" aria-label="Text colour" className="flex items-center gap-1">
      <button
        type="button"
        aria-pressed={!current}
        className="rounded px-2 py-1 text-xs font-medium text-muted hover:bg-surface-2"
        onClick={() => {
          editor.chain().focus().unsetColor().run();
          onDone();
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
            onDone();
          }}
        />
      ))}
    </div>
  );
}

/** Text colour, in the row above the text: opens the swatches beside it. */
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
      {open && <ColourSwatches editor={editor} onDone={() => setOpen(false)} />}
    </>
  );
}

/** Text style, in the side toolbar: normal text or a heading, and the text colours. */
function TextStyleControl({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const heading = editor.isActive('heading', { level: 2 });
  return (
    <Wrap layout="column">
      <ToolbarButton
        label="Text style"
        active={open}
        onClick={() => setOpen(!open)}
        layout="column"
      />
      {open && (
        <Panel layout="column">
          <ToolbarButton
            label="Normal text"
            active={!heading}
            onClick={() => {
              editor.chain().focus().setParagraph().run();
              close();
            }}
          />
          <ToolbarButton
            label="Heading"
            active={heading}
            onClick={() => {
              editor.chain().focus().setHeading({ level: 2 }).run();
              close();
            }}
          />
          <ColourSwatches editor={editor} onDone={close} />
        </Panel>
      )}
    </Wrap>
  );
}

/** A control of the side toolbar holds its menu next to it. */
function Wrap({ layout, children }: { layout: Layout; children: ReactNode }) {
  return layout === 'column' ? <div className="relative w-full">{children}</div> : children;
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

function Toolbar({
  editor,
  mentionNames,
  layout,
}: {
  editor: Editor;
  mentionNames?: string[];
  layout: Layout;
}) {
  const row = layout === 'row';
  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      aria-orientation={row ? 'horizontal' : 'vertical'}
      className={
        row
          ? 'flex flex-wrap items-center gap-1 border-b border-line p-1'
          : 'flex w-full flex-col items-center gap-0.5'
      }
    >
      {!row && <TextStyleControl editor={editor} />}
      <ToolbarButton
        label="Bold"
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
        layout={layout}
      />
      <ToolbarButton
        label="Italic"
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        layout={layout}
      />
      {row && (
        <ToolbarButton
          label="Heading"
          active={editor.isActive('heading', { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        />
      )}
      <ToolbarButton
        label="Bullet list"
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        layout={layout}
      />
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        layout={layout}
      />
      {row && <ColourControl editor={editor} />}
      <LinkControl editor={editor} layout={layout} />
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
 * `placeToolbar` draws the toolbar as a column somewhere else (a board note puts it in the
 * board's left toolbar) and leaves the text without a frame.
 */
export function RichTextEditor({
  label,
  value,
  onChange,
  mentionNames,
  autoFocus = false,
  placeToolbar,
}: {
  label: string;
  value?: RichTextDoc | null;
  onChange: (doc: RichTextDoc) => void;
  mentionNames?: string[];
  /** Puts the cursor at the end of the text when the box appears. */
  autoFocus?: boolean;
  placeToolbar?: (toolbar: ReactNode) => ReactNode;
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
  if (placeToolbar) {
    return (
      <>
        {editor && placeToolbar(<Toolbar editor={editor} layout="column" />)}
        <EditorContent editor={editor} />
      </>
    );
  }
  return (
    <div className="rounded-md border border-line bg-surface focus-within:outline-2 focus-within:outline-accent">
      {editor && <Toolbar editor={editor} mentionNames={mentionNames} layout="row" />}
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
