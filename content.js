/* Satr page script: finds the LinkedIn text box being used and works on it. */
(function () {
  'use strict';
  const S = globalThis.Satr;
  const DEFAULTS = { live: true, read: true, auto: false };
  let settings = { ...DEFAULTS };
  let editor = null, observer = null, bar = null, liveStyle = null, timer = 0;

  /* ---------- settings ---------- */

  function applySettings() {
    document.documentElement.toggleAttribute('data-satr-read', settings.read);
    refresh();
  }
  chrome.storage.sync.get(DEFAULTS, (v) => { settings = { ...DEFAULTS, ...v }; applySettings(); });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const k in changes) if (k in DEFAULTS) settings[k] = changes[k].newValue ?? DEFAULTS[k];
    applySettings();
  });

  /* ---------- reading the editor ---------- */

  const isBlock = (el) => !getComputedStyle(el).display.startsWith('inline');

  function blockOf(node) {
    let el = node.parentElement;
    while (el && el !== editor && !isBlock(el)) el = el.parentElement;
    return el || editor;
  }

  function isLocked(node) {
    for (let el = node.parentElement; el && el !== editor; el = el.parentElement) {
      if (el.tagName === 'A' || el.getAttribute('contenteditable') === 'false' ||
          /mention/i.test(el.className) || el.dataset.type === 'mention') return true;
    }
    return false;
  }

  // One entry per visual line; each is a list of pieces of text nodes.
  function readLines() {
    const lines = [];
    let current = null, block = null;
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === 1) { if (n.tagName === 'BR') current = null; continue; }
      const b = blockOf(n);
      if (b !== block) { current = null; block = b; }
      let start = 0;
      n.data.split('\n').forEach((part, i) => {
        if (i) current = null;
        if (!current) lines.push((current = { block: b, pieces: [] }));
        current.pieces.push({ node: n, start, end: start + part.length, locked: isLocked(n) });
        start += part.length + 1;
      });
    }
    for (const line of lines) {
      line.raw = line.pieces.map((p) => {
        const t = p.node.data.slice(p.start, p.end);
        return p.locked ? S.LOCKED.repeat(t.length) : t;
      }).join('');
    }
    const plans = S.plan(lines.map((l) => l.raw));
    lines.forEach((l, i) => { l.plan = plans[i]; l.pending = S.render(plans[i]) !== l.raw; });
    return lines;
  }

  /* ---------- writing marks ---------- */

  // Only inserts and deletes invisible characters inside existing text nodes.
  // Mentions, formatting and the caret stay where they are, and the site's
  // editor picks the change up the same way it picks up typing.
  function writeLine(line, inserts) {
    const edits = new Map(); // node -> [{ off, del, ins }]
    const push = (node, e) => { if (!edits.has(node)) edits.set(node, []); edits.get(node).push(e); };
    const created = [];

    let clean = 0;
    const map = line.pieces.map((p) => {
      const at = [];
      for (let i = p.start; i < p.end; i++) {
        if (!p.locked && S.strip(p.node.data[i]) === '') push(p.node, { off: i, del: 1, ins: '' });
        else at.push(i);
      }
      const m = { ...p, at, from: clean, to: clean + at.length };
      clean = m.to;
      return m;
    });
    const rawAt = (m, pos) => (pos - m.from < m.at.length ? m.at[pos - m.from] : m.end);

    const byPos = new Map();
    for (const { pos, text } of inserts) byPos.set(pos, (byPos.get(pos) || '') + text);

    for (const [pos, text] of byPos) {
      const inside = map.find((m) => m.from < pos && pos < m.to);
      if (inside) { if (!inside.locked) push(inside.node, { off: rawAt(inside, pos), del: 0, ins: text }); continue; }
      const near = map.filter((m) => m.from === pos || m.to === pos);
      const direct = near.find((m) => !m.locked && m.node.parentNode === line.block);
      if (direct) { push(direct.node, { off: rawAt(direct, pos), del: 0, ins: text }); continue; }
      const next = near.find((m) => m.from === pos) || null;
      const ref = outermost((next || near[near.length - 1]).node, line.block);
      created.push({ ref, before: !!next, text });
    }

    for (const [node, list] of edits) {
      if (applyTo(node.data, list) === node.data) continue;
      list.sort((a, b) => b.off - a.off || b.del - a.del);
      for (const e of list) e.del ? node.deleteData(e.off, 1) : node.insertData(e.off, e.ins);
    }
    for (const { ref, before, text } of created) {
      ref.parentNode.insertBefore(document.createTextNode(text), before ? ref : ref.nextSibling);
    }
  }

  function applyTo(data, list) {
    for (const e of [...list].sort((a, b) => b.off - a.off || b.del - a.del)) {
      data = data.slice(0, e.off) + e.ins + data.slice(e.off + e.del);
    }
    return data;
  }

  function outermost(node, block) {
    while (node.parentNode !== block) node = node.parentNode;
    return node;
  }

  function fix() {
    if (!editor) return;
    let changed = false;
    for (const l of readLines()) if (l.pending) { writeLine(l, l.plan.inserts); changed = true; }
    if (changed) announce();
  }

  function clear() {
    if (!editor) return;
    for (const l of readLines()) if (l.raw !== S.strip(l.raw)) writeLine(l, []);
    announce();
  }

  // Swaps the direction of the line that holds the caret and remembers it.
  function flip() {
    if (!editor) return;
    const root = editor.getRootNode();
    const sel = root.getSelection ? root.getSelection() : document.getSelection();
    if (!sel || !sel.anchorNode || !editor.contains(sel.anchorNode)) return;
    const { anchorNode: node, anchorOffset: off } = sel;
    const lines = readLines();
    const i = lines.findIndex((l) => l.pieces.some((p) => p.node === node ? off >= p.start && off <= p.end : node.nodeType === 1 && node !== editor && node.contains(p.node)));
    if (i < 0) return;
    const mark = lines[i].plan.dir === 'rtl' ? S.LRM : S.RLM;
    const raws = lines.map((l) => l.raw);
    raws[i] = mark + mark + S.strip(raws[i]);
    writeLine(lines[i], S.plan(raws)[i].inserts);
    announce();
  }

  function announce() {
    editor.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    schedule();
  }

  /* ---------- live direction while typing ---------- */

  // Rules live in a separate stylesheet: touching the editor's own elements
  // would make some editors redraw them.
  function paintLive(lines) {
    if (!liveStyle) return;
    const groups = { rtl: [], ltr: [], mixed: [] };
    if (settings.live && lines.some((l) => S.hasRtl(l.raw))) {
      const byChild = new Map();
      for (const l of lines) {
        const child = l.block === editor ? null : outermost(l.block, editor);
        if (!child) { groups.mixed.push('[data-satr]'); continue; }
        if (!byChild.has(child)) byChild.set(child, new Set());
        if (l.plan.dir) byChild.get(child).add(l.plan.dir);
      }
      [...editor.children].forEach((child, i) => {
        const d = byChild.get(child);
        if (!d || !d.size) return;
        groups[d.size > 1 ? 'mixed' : [...d][0]].push(`[data-satr] > :nth-child(${i + 1})`);
      });
    }
    const rule = (sel, css) => (sel.length ? `${[...new Set(sel)].join(',')}{${css}}` : '');
    const css =
      rule(groups.rtl, 'direction:rtl!important;unicode-bidi:isolate!important;text-align:right!important') +
      rule(groups.ltr, 'direction:ltr!important;unicode-bidi:isolate!important;text-align:left!important') +
      rule(groups.mixed, 'unicode-bidi:plaintext!important;text-align:start!important');
    if (liveStyle.textContent !== css) liveStyle.textContent = css;
  }

  /* ---------- toolbar ---------- */

  function makeBar() {
    const host = document.createElement('div');
    host.setAttribute('popover', 'manual');
    host.style.cssText = 'all:initial;position:fixed;inset:auto;margin:0;padding:0;border:0;background:none;overflow:visible;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        .bar{display:flex;align-items:center;gap:2px;padding:3px;border-radius:8px;background:#1d2b2a;
          box-shadow:0 2px 10px rgba(0,0,0,.22);font:500 13px/1 system-ui,"Segoe UI",Tahoma,sans-serif;direction:ltr}
        button{all:unset;box-sizing:border-box;cursor:pointer;height:28px;padding:0 10px;border-radius:6px;color:#e6efec;
          display:flex;align-items:center;white-space:nowrap}
        button:hover{background:#30433f}
        button:focus-visible{outline:2px solid #ffc857}
        .fix{background:#ffc857;color:#1d2b2a}
        .fix:hover{background:#ffd884}
        .fix[data-done]{background:none;color:#a9c4bc}
      </style>
      <div class="bar" role="toolbar" aria-label="Satr text direction">
        <button class="fix" title="Add invisible direction marks (Alt+Shift+F)"></button>
        <button class="flip" title="Change direction of the current line (Alt+Shift+D)">Flip line</button>
        <button class="clear" title="Remove all direction marks">Clear</button>
      </div>`;
    // Keep focus and caret in the post; keep the site from seeing these clicks.
    for (const t of ['pointerdown', 'mousedown', 'mouseup', 'pointerup', 'click']) {
      host.addEventListener(t, (e) => { if (t === 'mousedown') e.preventDefault(); e.stopPropagation(); });
    }
    root.querySelector('.fix').addEventListener('click', fix);
    root.querySelector('.flip').addEventListener('click', flip);
    root.querySelector('.clear').addEventListener('click', clear);
    return { host, fix: root.querySelector('.fix'), clear: root.querySelector('.clear') };
  }

  function showBar(lines) {
    const relevant = lines.some((l) => S.hasRtl(l.raw) || l.raw !== S.strip(l.raw));
    if (!relevant) return hideBar();
    bar = bar || makeBar();
    const root = editor.getRootNode();
    const home = editor.closest('dialog,[role="dialog"]') || (root instanceof ShadowRoot ? root : document.body);
    if (bar.host.parentNode !== home) home.appendChild(bar.host);
    if (!bar.host.matches(':popover-open')) bar.host.showPopover();

    const pending = lines.filter((l) => l.pending).length;
    bar.fix.textContent = pending ? `Fix ${pending} line${pending > 1 ? 's' : ''}` : 'Ready to post';
    bar.fix.toggleAttribute('data-done', !pending);
    bar.clear.style.display = lines.some((l) => l.raw !== S.strip(l.raw)) ? '' : 'none';
    place();
  }

  function place() {
    if (!bar || !editor || !bar.host.isConnected) return;
    const r = editor.getBoundingClientRect(), b = bar.host.getBoundingClientRect();
    const top = Math.min(Math.max(r.top - b.height - 6, 6), innerHeight - b.height - 6);
    const left = Math.min(Math.max(r.right - b.width, 6), innerWidth - b.width - 6);
    bar.host.style.top = `${top}px`;
    bar.host.style.left = `${left}px`;
  }

  function hideBar() { if (bar) bar.host.remove(); }

  /* ---------- lifecycle ---------- */

  function refresh() {
    if (!editor) return;
    if (!editor.isConnected) return detach();
    const lines = readLines();
    paintLive(lines);
    showBar(lines);
  }
  function schedule() { clearTimeout(timer); timer = setTimeout(refresh, 80); }

  function attach(el) {
    if (el === editor) return schedule();
    detach();
    editor = el;
    editor.setAttribute('data-satr', '');
    liveStyle = document.createElement('style');
    const root = el.getRootNode();
    (root instanceof ShadowRoot ? root : document.head).appendChild(liveStyle);
    observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, characterData: true, subtree: true });
    schedule();
  }

  function detach() {
    clearTimeout(timer);
    observer?.disconnect();
    liveStyle?.remove();
    editor?.removeAttribute('data-satr');
    hideBar();
    editor = observer = liveStyle = null;
  }

  // composedPath sees into open shadow roots, where LinkedIn may put its dialogs.
  function editorFrom(e) {
    const path = e.composedPath().filter((n) => n.nodeType === 1);
    const hits = path.filter((n) => n.isContentEditable && n.hasAttribute('contenteditable'));
    return hits[hits.length - 1] || null;
  }

  // Listeners go on each root too: focus moves inside one shadow root never
  // reach the window.
  const watched = new WeakSet();
  function watch(root) {
    if (watched.has(root)) return;
    watched.add(root);
    root.addEventListener('focusin', (e) => {
      const el = editorFrom(e);
      for (const n of e.composedPath()) if (n instanceof ShadowRoot && !(bar && n.host === bar.host)) watch(n);
      if (el) attach(el);
    }, true);
    root.addEventListener('focusout', (e) => {
      if (!editor || editorFrom(e) !== editor) return;
      if (settings.auto) fix();
      setTimeout(() => {
        if (editor && !editor.matches(':focus, :focus-within')) hideBar();
      }, 200);
    }, true);
  }
  watch(window);

  window.addEventListener('keydown', (e) => {
    if (!editor || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
    const run = { KeyF: fix, KeyD: flip }[e.code];
    if (!run || editorFrom(e) !== editor) return;
    e.preventDefault();
    e.stopPropagation();
    run();
  }, true);

  window.addEventListener('scroll', place, { capture: true, passive: true });
  window.addEventListener('resize', place, { passive: true });
})();
