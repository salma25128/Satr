# Satr — سطر

**Arabic + English Text Fixer** — a Chrome side-panel extension that fixes the direction of mixed
Arabic/English text so it reads correctly when pasted into LinkedIn, X, Facebook and other sites
that mangle bidirectional text.

Paste a draft, see exactly what readers will see, flip any line by hand, and copy the fixed text.

---

## The problem

Unicode's bidirectional algorithm decides line direction from the first strong letter and reorders
neutral characters (digits, punctuation, brackets, symbols) by context. In mixed Arabic/English
posts this produces visibly wrong output:

- `1. Python` in an Arabic list renders as `Python .1`
- Trailing punctuation jumps to the wrong side: `…(PostgreSQL).` becomes `.(PostgreSQL)…`
- An Arabic comment inside a code snippet breaks the whole line's order
- Posts that mix both scripts flip direction line to line

Satr inserts invisible Unicode marks — **RLM/LRM** (direction hints) and **RLI/LRI/PDI** (isolates)
— so each line keeps the direction you intended, even on sites that force `dir="ltr"`.

## What it handles

| Case | Behaviour |
| --- | --- |
| Line direction | Decided per line from the letters only; digits and punctuation don't vote |
| Numbered & bulleted lists | All items of one list share a direction so the markers line up (Arabic-Indic digits `٠-٩` / `۰-۹` included) |
| English inside Arabic | Latin phrases, numbers, prices, phone numbers wrapped in LTR isolates |
| Arabic inside English | Arabic phrases wrapped in RTL isolates |
| Code | Detected heuristically (shell, SQL, HTML, JS/Python/etc., fenced blocks, indented continuations) and left LTR — marks go **only** around Arabic inside comments and strings, so the code still runs when copied |
| Links, emails, hashtags | Never touched, because LinkedIn turns them into links |
| Inline code | `` `backticks` `` kept intact as an LTR span |
| Manual override | A doubled leading mark (`RLM RLM` / `LRM LRM`) pins a line's direction |

## Install

Not packed for the store from this folder; load it unpacked:

```bash
# 1. open chrome://extensions
# 2. enable Developer mode
# 3. "Load unpacked" and pick this folder
```

Requires Chrome 114 or later (side panel API). Click the toolbar icon to open the panel.

## Using it

1. Type or paste your post into the text box (or hit **Try an example**).
2. **What readers will see** shows each line rendered in the strictest case — a container forced to
   LTR. This is the preview that matters.
3. **Tap a line** to flip its direction; tap again to undo. Flipped lines are highlighted.
4. **Copy fixed text** puts the marked-up version on the clipboard. Paste it into your post.

The character counter tracks LinkedIn's 3,000-character limit. Your draft and your manual flips are
saved in `localStorage`, so the panel restores them next time.

## Files

```
manifest.json          MV3 manifest; sidePanel permission only
background.js          one line — opens the side panel on toolbar click
panel.html             panel UI and styles (light/dark via color-scheme)
panel.js               panel behaviour: draft state, preview, flips, copy
core.js                all the logic — no DOM access, shared by panel and tests
icons/                 16, 48, 128 px
_locales/en, _locales/ar   extension name and description
```

### `core.js` API

`core.js` touches no DOM, so it runs in Node as well as in the panel:

```js
const Satr = require('./core.js');

Satr.fixText(text);      // text in, marked-up text out
Satr.plan(lines);        // [{ clean, dir, code, marker, manual, inserts }]
Satr.render(line);       // one planned line -> string
Satr.strip(text);        // remove every existing direction mark
Satr.hasRtl(text);       // boolean
```

`plan()` returns insert positions against the *cleaned* line (existing marks removed), so a plan can
be inspected or re-rendered without reparsing. `fixText()` is `strip` → `plan` → `render` over all
lines.

## Privacy & permissions

The only permission requested is `sidePanel`. There is no host permission, no content script, no
network request, and no analytics: text never leaves the browser. The draft is stored locally under
the `satr-pad` key.

## Notes & limits

- Code detection is heuristic. A prose line that looks like a command may be treated as code; wrap
  real snippets in a ``` fence to be certain.
- Direction for a line with both scripts is a judgement call (which script opens the line, then the
  balance of words). When it guesses wrong, tap the line.
- The marks are invisible but real characters — they count toward post length and stay in the text
  if it is edited later. Re-run a pasted draft through Satr rather than editing marks by hand.

## License

Not specified.
