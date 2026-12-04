import { Modal } from '@whiteboard/ui';

/** Only what the board really does today; add a row here with each new key. */
const GROUPS: { title: string; rows: [keys: string, does: string][] }[] = [
  {
    title: 'Board',
    rows: [
      ['Drag the background', 'Move around'],
      ['Mouse wheel', 'Zoom'],
      ['Double-click the empty board', 'New note'],
      ['Right-click the empty board', 'Add cards, show or hide the grid'],
      ['Ctrl + A', 'Select everything'],
      ['Ctrl + V', 'Paste cards, pictures, files, a web address or words'],
      ['Drop files from the PC', 'Upload them as cards'],
      ['Ctrl + Alt + P', 'Start or stop presenting (Esc also stops)'],
      ['?', 'Show this list'],
    ],
  },
  {
    title: 'Cards',
    rows: [
      ['Click', 'Select'],
      ['Shift + click', 'Select several'],
      ['Double-click', 'Write in a card, or open a board or document'],
      ['Right-click', 'More actions: colour and lock; with several selected, align and connect'],
      ['Arrow keys', 'Move the selected cards (with Shift, further)'],
      ['Delete or Backspace', 'Move the selected cards to the trash'],
      ['Ctrl + C or Ctrl + X', 'Copy or cut the selected cards'],
      ['Alt + U', 'Move the selected cards to Unsorted'],
      ['Drag onto a board card', 'Move into that board'],
      ['Drag onto a column', 'Stack the card in it'],
      ['Drag an end of a line onto a card', 'Attach it'],
      ['Ctrl + Z', 'Undo'],
      ['Ctrl + Y or Ctrl + Shift + Z', 'Redo'],
      ['Esc', 'Leave a card, or clear the selection'],
    ],
  },
  {
    title: 'To-do lists and tables',
    rows: [
      ['Enter', 'To-do: add an item'],
      ['Backspace in an empty item', 'To-do: remove it'],
      ['Tab', 'Table: next cell'],
    ],
  },
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard and mouse shortcuts" onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        {GROUPS.map((group) => (
          <section key={group.title}>
            <h3 className="mb-2 font-semibold">{group.title}</h3>
            <dl className="flex flex-col gap-1">
              {group.rows.map(([keys, does]) => (
                <div key={keys} className="flex justify-between gap-4">
                  <dt className="text-muted">{does}</dt>
                  <dd className="shrink-0 font-medium">{keys}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Modal>
  );
}
