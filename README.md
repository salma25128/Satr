# Satr (سطر)

**Arabic + English writing for LinkedIn.** A Chrome extension that keeps numbered lists, punctuation, code and line direction in the right place when a post mixes both languages.

![Satr fixing a mixed Arabic and English post, then the four install steps](docs/satr-linkedin.gif)

<p dir="rtl" lang="ar">
سطر إضافة لمتصفح Chrome بتظبط اتجاه الكلام لما تكتب عربي وإنجليزي في نفس البوست على LinkedIn: الأرقام وعلامات الترقيم والكود بيفضلوا في مكانهم الصح.
</p>

## The problem

When a line mixes Arabic and English, numbers and punctuation have no direction of their own, so they follow whatever surrounds them. If the page treats the line as left-to-right, an Arabic list item shows its number on the wrong side, the full stop jumps to the other end, and the words read in the wrong order.

Satr works out the direction of each line and adds invisible Unicode marks that hold it in place. The marks are part of the text, so your readers see the fix without installing anything.

## Install

Satr is not on the Chrome Web Store yet. To install it from this repository:

1. Click **Code**, then **Download ZIP**, and unzip the file.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder that has `manifest.json` inside.
5. Reload any LinkedIn tab that was already open.

Needs Chrome 114 or later. Keep the folder where it is, because Chrome loads the extension from there.

## Use it on LinkedIn

Click into a post or comment box and write. When the text contains Arabic, a small toolbar appears above the box:

| Button | What it does | Shortcut |
| --- | --- | --- |
| **Fix 4 lines** | Adds the marks to every line that needs them, then changes to **Ready to post** | `Alt+Shift+F` |
| **Flip line** | Switches the direction of the line your cursor is on, and remembers your choice | `Alt+Shift+D` |
| **Clear** | Removes all direction marks | |

## Use it anywhere else

Click the Satr icon in the Chrome toolbar. Paste or write your text, check **What readers will see**, then click **Copy fixed text**. The popup counts characters and warns you when the fixed text passes LinkedIn's 3,000 limit. It keeps your draft for next time.

## Settings

These are in the popup, under **On LinkedIn**:

| Setting | Default |
| --- | --- |
| Set line direction while I type | On |
| Fix automatically when I leave the text box | Off |
| Fix direction in posts I read | On |

The first and third only change how text looks on your screen. The second adds the marks to your text.

## What it handles

| Text | What Satr does |
| --- | --- |
| Line direction | Decided from the words, not from digits or punctuation |
| Numbered and bulleted lists | Items in one list share a direction, so the numbers line up. Arabic digits (`٣.`) work too |
| English, prices and phone numbers in an Arabic line | Kept in left-to-right order |
| Arabic in an English line | Kept in right-to-left order |
| Code | Stays left-to-right. Code lines with no Arabic are not changed |
| Links, emails and hashtags | No marks are added inside them |
| Mentions | Never edited |

## Privacy

- Satr makes no network requests and has no analytics. Your text is not sent to the developer or to any server.
- It runs on `www.linkedin.com`, where it needs to read and edit the text box you are using.
- Its only listed permission is `storage`. Your popup draft is saved on your computer. The three settings use Chrome sync, so they can follow you to other computers.

## Known limits

- When a line has both languages, its direction is a best guess. If it is wrong, use **Flip line**.
- An English phrase followed by Arabic in brackets, such as `PostgreSQL (قاعدة البيانات)`, can put the opening bracket on the wrong side.
- A code line that contains Arabic gets invisible marks. Remove them with **Clear** before you run that code.
- The marks count toward LinkedIn's character limit.
- If LinkedIn changes its page design, fixing the posts you read may stop working until Satr is updated.

## For developers

No build step and no dependencies. After changing a file, click the reload icon on Satr's card in `chrome://extensions`, then reload LinkedIn.

```
manifest.json   Manifest V3 settings
core.js         Direction logic, with no page access
content.js      LinkedIn text box, toolbar and shortcuts
read.css        Direction for posts you read
popup.html      Popup layout
popup.css       Popup styles, light and dark
popup.js        Popup preview, copy and settings
icons/          16, 48 and 128 px
```

`core.js` also runs in Node:

```js
const Satr = require('./core.js');

Satr.fixText(text);   // returns the text with marks added
Satr.strip(text);     // returns the text with all marks removed
Satr.hasRtl(text);    // true if the text contains Arabic or other right-to-left letters
Satr.plan(lines);     // direction and mark positions for each line
Satr.render(line);    // turns one planned line back into text
```

## Feedback

Found a line that comes out wrong? [Open an issue](https://github.com/salma25128/Satr/issues) and paste the original text.
