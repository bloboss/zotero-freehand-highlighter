# Freehand Highlighter for Zotero

Adds a freehand highlighter to the Zotero PDF reader toolbar, with a ruler mode for straight lines.

## Install
Zotero → Tools → Plugins → gear icon → "Install Plugin From File…" → choose `freehand-highlighter-1.1.0.xpi`.
Requires Zotero 7 or later. Reopen any PDF tabs if the buttons do not appear.

## Use
Three buttons appear at the right side of the PDF reader toolbar:

- Squiggle: turn the freehand highlighter on/off, then drag over the page.
- Ruler: strokes become straight lines from where you press to where you release.
  Lines within 7° of horizontal/vertical snap to the axis.
- Arrow: options panel
  - preset colours, a colour wheel (angle = hue, distance from centre = saturation),
    a brightness slider and a hex field;
  - "Save colour" adds the current colour to your saved colours (up to 24, kept across
    restarts); right-click a saved colour to remove it;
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
