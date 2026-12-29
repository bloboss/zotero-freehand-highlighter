# Freehand Highlighter for Zotero

[![CI](https://github.com/bloboss/zotero-freehand-highlighter/actions/workflows/ci.yml/badge.svg)](https://github.com/bloboss/zotero-freehand-highlighter/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/bloboss/zotero-freehand-highlighter)](https://github.com/bloboss/zotero-freehand-highlighter/releases/latest)

A [Zotero](https://www.zotero.org) plugin that adds a freehand highlighter to the built-in PDF reader,
with a ruler mode for straight lines. Highlight anything on the page, including scanned PDFs, figures
and equations with no selectable text, in any colour, opacity and thickness.
Strokes are normal Zotero highlight annotations, so they sync and export. For Zotero 7 and later.

## Install
Download the `.xpi` from the [latest release](https://github.com/bloboss/zotero-freehand-highlighter/releases/latest),
then Zotero → Tools → Plugins → gear icon → "Install Plugin From File…" → choose the file.
(In Firefox, right-click the link and use "Save Link As…", or Firefox tries to install it itself.)
Requires Zotero 7 or later. Reopen any PDF tabs if the buttons do not appear.
Later releases are installed through Zotero's own plugin updates.

The buttons are disabled in read-only group libraries, where Zotero does not allow annotations.

## Use
These controls appear at the right side of the PDF reader toolbar:

- Squiggle: turn the freehand highlighter on/off, then drag over the page.
- Ruler: strokes become straight lines from where you press to where you release.
  Lines within 7° of horizontal/vertical snap to the axis.
- Favourite colours: one round button per favourite, between the ruler and the arrow.
  Click one to switch to that colour and start highlighting; right-click it to remove it.
  There are none until you add some in the options panel.
- Arrow: options panel
  - preset colours, a colour wheel (angle = hue, distance from centre = saturation),
    a brightness slider and a hex field;
  - "Save colour" adds the current colour to your saved colours (up to 24, kept across
    restarts); right-click a saved colour to remove it;
  - "Add to toolbar" makes the current colour a favourite (up to 6, shared by all reader
    tabs and kept across restarts); click it again, or right-click the favourite, to remove it;
  - opacity (5–100 %; 40 % is Zotero's normal highlight), thickness (3–36 pt), snapping on/off.

Keys: Shift = swap freehand/ruler for one stroke, Alt = no snapping,
Ctrl/Cmd+Z = undo last stroke (after clicking in the page), Esc = exit the tool.

## How strokes are stored
Each stroke is saved as a normal Zotero highlight annotation whose shape follows the stroke,
so it is translucent, syncs, shows in the annotation sidebar (with the text underneath, if any),
and exports with the PDF. Delete or recolour it like any other highlight.

## About opacity
Zotero draws every highlight at a fixed 40 % strength, and an annotation can only store a colour.
The plugin therefore stores an adjusted colour (lighter for lower opacity) and, above roughly 40 %,
repeats the stroke's shape up to three times inside the same annotation. Consequences: the colour
dot in the annotation sidebar is the adjusted colour, fully saturated colours top out at about 80 %
real opacity, and the match is exact only in the reader's light theme.

## Development
The plugin source is in `src/`; there are no dependencies beyond Node.js 22+ and `zip`.

- `npm test`: unit tests for the geometry and colour code
- `npm run build`: writes the `.xpi` and `updates.json` to `dist/`

Translations are Fluent files in `src/locale/`. To add a language, copy `en-US` to a new locale
folder and translate the text after each `=`; Zotero falls back to English for other languages.

To release, set `version` in `src/manifest.json`, commit, and push a matching tag (`v1.2.3`).
The release workflow tests, builds, and publishes the `.xpi` together with the update manifest.

## License
[WTFPL](LICENSE)
