# Milanote look: measured reference

Measured on 2026-12-07 in Chrome (Windows, 1536 px wide window, Milanote "app size: medium", light theme) from a test board in the owner's Milanote account, plus the owner's screenshots of their office Milanote. Values are computed styles read from the page. Whiteboard copies the layout, sizes, colours and behaviour; it does not copy Milanote's name, logo, text, illustrations or icon artwork (spec §1), and uses free fonts.

## Colours

| Use                         | Value                                         |
| --------------------------- | --------------------------------------------- |
| Canvas and left toolbar     | `#ebedee` (rgb 235 237 238), dot grid on it   |
| Cards, top bar, menus       | `#ffffff`                                     |
| Main text                   | `#323b4a` (rgb 50 59 74)                      |
| Secondary text (menu items) | `#5f6672` (rgb 95 102 114)                    |
| Faint text (card counts)    | `#8d929a` (rgb 141 146 154)                   |
| Breadcrumb, current board   | `#767c86` (rgb 118 124 134)                   |
| Link title on a link card   | orange-red, underlined                        |
| Column drop area (empty)    | light grey, a shade darker than white         |
| Text colours (rich text)    | blue `#4ebafd`, green `#4eb85a`, orange `#ff8d22`, red `#f52929`, grey `#5f6672` (plus default `#323b4a`) |
| Highlights (rich text)      | blue `#8ae0ff`, lime `#c9f201`, yellow `#ffce26`, pink `#ffa4de`, grey `#e8e9eb` |

## Type

- UI font: Inter (fallback Helvetica, Arial). Base size 12.6 px, line height 18 px.
- Board title and column titles: Tiempos (a paid font) with Georgia fallback; Whiteboard uses Georgia. Board title 19.8 px / 600; column title 15.3 px / 600, letter spacing -0.18 px.
- Breadcrumb 12 px / 600. Toolbar labels 10 px. "Saved", Share, Export, View 10.8 px.
- Board tile name 13.5 px / 600; its "N cards" line 10.8 px in faint grey.

## Frame

- Top bar: 44 px, white, shadow `0 1px 2px rgba(27,37,54,0.1)`. Left: logo, "Home", then `/` and each board with its small colour square (breadcrumb). Right: undo, redo, a divider, mobile, help, search, notifications, settings (icons ~20 px, grey).
- Inside a board, a second row under the top bar (~40 px): "Saved" (left, 10.8 px grey), the board title centred (serif), and on the right the people's avatars, Share, Export ▾, View ▾.
- Left toolbar: 63 px wide, background `#ebedee`, right edge `1px 0 0 rgba(0,0,0,0.08)`. Tools top to bottom, each an icon (~22 px) over a 10 px label, about 52 px apart: Note, Link, To-do, Line, Board, Column, Comment, Table (in the owner's setup), "…" (more), divider, Add image, Upload, Draw; Trash pinned to the bottom. Tools are dragged onto the canvas (a click shows "Drag me").
- The toolbar changes with the selection: while a note is edited it shows back arrow, Text style, Insert, Bold, Italic, bullet list, numbered list, align, link, comment, more. With a board selected: back arrow, Color, Icon, Rename, more.
- "N Unsorted" pill at the top right of the canvas (19 px in from the top and right): canvas grey, 3 px corners, a faint outline, 10.8 px grey text, padding 4 / 10 / 5 / 8 px.
- Unsorted panel (measured 2026-12-10): 341 px wide on the right, canvas grey `#ebedee` with an inset hairline `1px 0 0 rgba(0,0,0,0.08)` on its left; header 45 px with a hairline under it, title centred (Inter 14.4 px / 600, `rgba(0,0,0,0.6)`), "Close" on the right (10.8 px, same grey); when empty a short line centred in the panel.
- Trash (measured 2026-12-10): not a side panel but a pop-over beside the toolbar's Trash button, 12 px right of the toolbar and level with its bottom; 344 × 432 px, canvas grey, 7.2 px corners, the menu shadow, side padding 17.1 px. Deleted cards are full-width white cards under a centred day heading ("Today", 10.8 px grey), then a hairline and a closing line; cards go back by dragging them out. Empty: an illustration and one line of text (Whiteboard uses its own words and no illustration).

## Cards

- Note: white, square corners, 304 px wide, padding 22 / 18 / 12 / 22 px, text 12.6 / 18 px `#323b4a`. Shadow `0 1px 2px rgba(27,37,54,0.1), 0 0 0 1px #ebedee`.
- To-do: same card; a 14 px square tick box, item text 12.6 px.
- Column: white, 304 px wide, padding-top 17 px; title centred (serif 15.3 px), "N cards" under it (10.8 px faint); its cards sit inside with 7 px side padding; empty drop area a light grey box.
- Link: the page picture on top (full card width; a dark round play button over it for video), then a row with the site's small icon and the whole address in grey, cut short with "…", then the title in orange-red, underlined; 304 px wide.
- Board tile: no card; a 65 px square icon with 14.4 px corners in the board's colour (pale by default, with a dark pictogram or letters), the name under it (13.5 px / 600), "N cards" under that. A red count badge on the corner for unseen changes (owner's screenshot).
- Comment thread (owner's screenshot): white card, each reply with a round initials avatar, name, "4 days ago" in grey, @mentions in blue, reactions, and "Reply" in blue.

## Menus

- Right-click menu: white, 10.8 px corners, shadow `0 8px 22px -6px rgba(27,37,54,0.12), 0 14px 32px -4px rgba(27,37,54,0.14), 0 2px 20px 4px rgba(27,37,54,0.06)`, ~218 px wide, padding 4 / 5 px.
- Items: 12.6 px / 500 in `#5f6672`, padding 3.6 / 9 px, 5.4 px corners on hover. Shortcut keys as small chips, one chip per key ("Ctrl" "X"; 9.9 px, background `rgba(0,0,0,0.06)`, 3.6 px corners). Separators `1px rgba(0,0,0,0.1)`.
- Sections: Cut, Copy, Duplicate, Move to Board ›, Move to Trash | Rename | Open in New Tab, Create a Shortcut, Copy a Link, Convert to Template | Lock Position | Bring to Front, Send to Back | "Created by … 3 minutes ago" with an avatar.
