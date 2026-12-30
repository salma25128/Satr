/*
 * Satr core: works out the direction of every line and which invisible Unicode
 * marks it needs. No DOM access, so the page script, popup and tests share it.
 *
 * An RTL line becomes:  RLM RLI ...text... PDI
 *   RLM  makes "auto direction" containers pick RTL
 *   RLI  keeps the line RTL even where the site forces dir="ltr"
 * LTR lines get LRM LRI ... PDI. A doubled first mark means "set by hand".
 */
(function (root) {
  'use strict';

  const LRM = '\u200E', RLM = '\u200F', LRI = '\u2066', RLI = '\u2067', PDI = '\u2069';
  const MARKS = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;
  const LOCKED = '\uE000'; // stands in for mentions, which must not be edited

  // Letters only: digits and punctuation do not decide direction.
  const R = '\\u05BE-\\u05F4\\u0620-\\u065F\\u066E-\\u06D3\\u06D5-\\u06EF\\u06FA-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFC';
  const L = 'A-Za-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u024F\\u0370-\\u052F';
  const hasR = new RegExp(`[${R}]`);
  const hasL = new RegExp(`[${L}]`);
  const onlyR = new RegExp(`^[${R}\\s]*$`);
  const wordsR = new RegExp(`[${R}]+`, 'g');
  const wordsL = new RegExp(`[${L}][${L}\\d'’]*`, 'g');

  const URL_ = 'https?:\\/\\/[^\\s]+|www\\.[^\\s]+';
  const EMAIL = '[\\w.+-]+@[\\w-]+\\.[\\w.]+';
  const TAG = '(?<![\\p{L}\\p{N}_])#[\\p{L}\\p{N}_]+';
  const CODE = '`[^`\\n]+`';
  // LinkedIn turns these into links, so marks never touch them.
  const LINKS = `${URL_}|${EMAIL}|${TAG}`;

  const LIST = new RegExp(
    '^\\s*(?:' +
      '(?:\\d{1,3}|[٠-٩]{1,3}|[۰-۹]{1,3})[.)\\-:](?![\\d٠-٩۰-۹])\\s*' +
      '|\\(\\d{1,3}\\)\\s*' +
      `|(?:[A-Za-z]|[${R}])[.)]\\s+` +
      '|\\d\\uFE0F?\\u20E3\\s*' +
      '|[-*•–—▪◾‣➡→✓✔✅]\\uFE0F?\\s+' +
    ')'
  );

  const strip = (s) => s.replace(MARKS, '');
  const count = (s, re) => (s.match(re) || []).length;

  const maskRe = new RegExp(`${CODE}|${LINKS}`, 'gu');
  const mask = (s) => s.replace(maskRe, (m) => LOCKED.repeat(m.length));

  function looksLikeCode(s) {
    const t = s.trim();
    if (/^<\/?[a-z][^>]*>/i.test(t)) return true;
    if (/^(?:\/\/|\/\*|\$ |>>> )/.test(t)) return true;
    if (/^[\w.$[\]'"]+\s*(?:[-+*/]?=|=>|:=)\s*\S/.test(t)) return true;
    if (/^@?[\w$]+(?:\.[\w$]+|\[[^\]]*\])*\(/.test(t)) return true;
    if (/^(?:async |export |public |private |static )*(?:def|class|import|from|const|let|var|function|return|if|elif|else|for|while|try|except|with|SELECT|INSERT|UPDATE|DELETE)\b/.test(t) &&
        /[=;{}<>]|\w\(|:\s*$|^import [\w.]+$|^from [\w.]+ import /.test(t)) return true;
    return false;
  }

  function guess(content) {
    const m = mask(content);
    const r = count(m, wordsR), l = count(m, wordsL);
    if (!r) return l ? 'ltr' : null;
    if (!l) return 'rtl';
    // Opens in Arabic: RTL. Opens in English ("Odoo 18 فيه ..."): compare amounts.
    if (m.search(hasR) < m.search(hasL)) return 'rtl';
    return r >= l * 0.5 ? 'rtl' : 'ltr';
  }

  /* ---- spans inside an RTL line that must stay LTR ---- */

  const CLOSER = { '(': ')', '[': ']', '{': '}', '<': '>' };
  const OPENER = { ')': '(', ']': '[', '}': '{', '>': '<' };

  function matchClose(s) {
    let depth = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === s[0]) depth++;
      else if (s[i] === CLOSER[s[0]] && --depth === 0) return i;
    }
    return -1;
  }

  // Leaves sentence punctuation and outer brackets to the surrounding line.
  function trimSpan(s, a, b, afterArabic) {
    for (let moved = true; moved && a < b; ) {
      moved = false;
      const t = s.slice(a, b), first = t[0], last = t[t.length - 1];
      if (/\s/.test(first) || /[|&*•,;:!?»«“”]/.test(first) || (afterArabic && /[-–—/.]/.test(first))) { a++; moved = true; continue; }
      if (/[\s.,;:!?…|&/«»“”–—-]/.test(last)) { b--; moved = true; continue; }
      if (CLOSER[first]) {
        const c = matchClose(t);
        if (c === -1) { a++; moved = true; continue; }
        if (c === t.length - 1 && first !== '<') { a++; b--; moved = true; continue; }
      }
      if (OPENER[last] && last !== '>' && t.split(OPENER[last]).length < t.split(last).length) { b--; moved = true; continue; }
      if (/["']/.test(first) || /["']/.test(last)) {
        const q = /["']/.test(first) ? first : last;
        const n = t.split(q).length - 1;
        if (first === q && last === q && n === 2) { a++; b--; moved = true; continue; }
        if (n === 1 && first === q) { a++; moved = true; continue; }
        if (n === 1 && last === q) { b--; moved = true; continue; }
      }
    }
    return [a, b];
  }

  const T = `[^\\s${R}\\u060C\\u061B\\u061F\\u0660-\\u0669\\u06F0-\\u06F9\`${LOCKED}]`;
  const LATIN = `(?=${T}*[${L}])${T}+(?:(?<![.,;:!?…])[ \\t]+(?!#[\\p{L}_])(?!https?:|www\\.)${T}+)*`;
  const NUM = '\\+\\d[\\d\\s\\-()]{6,}\\d|(?:(?<![^\\s(])[+\\-])?[$€£]?\\d+(?:[.,:/\\-–]\\d+)*[%$€£+]?';
  const rtlScan = new RegExp(`(${CODE})|(${LINKS}|${LOCKED}+)|(${LATIN})|(${NUM})`, 'gu');
  const plainLatin = new RegExp(`^[${L}\\s]+$`);

  function spansInRtl(s, from) {
    const out = [];
    rtlScan.lastIndex = from;
    for (let m; (m = rtlScan.exec(s)); ) {
      let a = m.index, b = a + m[0].length;
      if (m[2]) continue;
      if (m[1]) { out.push([a, b, LRI]); continue; }
      if (m[4]) {
        if (/[^\d.,]/.test(m[4])) out.push([a, b, LRI]);
        continue;
      }
      [a, b] = trimSpan(s, a, b, a > 0 && hasR.test(s[a - 1]));
      if (a >= b) continue;
      const t = s.slice(a, b);
      const inCommaList = /^\s*[,،]/.test(s.slice(b)) || /[,،]\s*$/.test(s.slice(from, a));
      if (!plainLatin.test(t) || inCommaList) out.push([a, b, LRI]);
    }
    return out;
  }

  /* ---- Arabic phrases inside an LTR line ---- */

  const ltrScan = new RegExp(`(${LINKS}|${LOCKED}+)|[${R}](?:[^${L}\`#@<>='"(){}\\[\\]\\n${LOCKED}]*[${R}])?`, 'gu');

  function spansInLtr(s) {
    const out = [];
    ltrScan.lastIndex = 0;
    for (let m; (m = ltrScan.exec(s)); ) if (!m[1]) out.push([m.index, m.index + m[0].length, RLI]);
    return out;
  }

  /* ---- whole text ---- */

  function readManual(raw) {
    if (raw.startsWith(RLM + RLM)) return 'rtl';
    if (raw.startsWith(LRM + LRM)) return 'ltr';
    return null;
  }

  const startsWithLink = new RegExp(`^(?:${LINKS})`, 'u');
  const endsWithLink = new RegExp(`(?:${LINKS})$`, 'u');

  /**
   * plan(["raw line", ...]) -> [{ clean, dir, inserts: [{ pos, text }] }]
   * Positions refer to the clean line (existing marks removed).
   */
  function plan(rawLines) {
    let fenced = false;
    const lines = rawLines.map((raw) => {
      const clean = strip(raw);
      const line = { clean, manual: readManual(raw), dir: null, code: false, marker: 0, inserts: [] };
      if (/^\s*```/.test(clean)) { fenced = !fenced || /```.*```/.test(clean) ? !fenced : false; line.code = true; }
      else line.code = fenced || looksLikeCode(clean);
      if (line.code) line.dir = 'ltr';
      else {
        const m = clean.match(LIST);
        line.marker = m && m[0].length < clean.length ? m[0].length : 0;
        line.dir = guess(clean.slice(line.marker));
      }
      return line;
    });

    if (!lines.some((l) => hasR.test(l.clean) || l.manual)) return lines;

    alignLists(lines);

    for (const line of lines) {
      if (line.manual) line.dir = line.manual;
      if (!line.manual && !needsMarks(line)) continue;
      const s = line.clean, rtl = line.dir === 'rtl';
      const add = (pos, text) => line.inserts.push({ pos, text });
      const strong = rtl ? RLM : LRM;

      add(0, (line.manual ? strong + strong : strong) + (rtl ? RLI : LRI) + (startsWithLink.test(s) ? ' ' : ''));
      let spans;
      if (!rtl) spans = spansInLtr(s);
      else if (!hasR.test(mask(s.slice(line.marker))) && hasL.test(mask(s.slice(line.marker))) && !new RegExp(LINKS, 'u').test(s)) {
        spans = [[line.marker, s.trimEnd().length, LRI]]; // English item in an Arabic list
      } else spans = spansInRtl(s, line.marker);
      for (const [a, b, open] of spans) { add(a, open); add(b, PDI); }
      add(s.length, (endsWithLink.test(s) ? ' ' : '') + PDI);
    }
    return lines;
  }

  function needsMarks(line) {
    const s = line.clean;
    if (!line.dir || !s.trim()) return false;
    if (line.code) return hasR.test(s);              // plain code stays safe to copy
    const m = mask(s);
    if (!hasR.test(m) && !hasL.test(m) && !line.marker) return false; // only links or hashtags
    return !(line.dir === 'rtl' && onlyR.test(s));
  }

  // Items of one list share a direction, so the numbers line up.
  function alignLists(lines) {
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].marker) continue;
      const items = [];
      let j = i;
      for (; j < lines.length && (lines[j].marker || !lines[j].clean.trim()); j++) if (lines[j].marker) items.push(lines[j]);
      const r = items.filter((x) => x.dir === 'rtl').length;
      const l = items.filter((x) => x.dir === 'ltr').length;
      let dir;
      if (r) dir = r >= l ? 'rtl' : 'ltr';
      else {
        let k = i - 1;
        while (k >= 0 && !lines[k].clean.trim()) k--;
        const short = items.every((x) => count(x.clean.slice(x.marker), wordsL) <= 3);
        dir = short && k >= 0 && lines[k].dir === 'rtl' ? 'rtl' : 'ltr';
      }
      items.forEach((x) => (x.dir = dir));
      i = j - 1;
    }
  }

  function render(line) {
    let out = '', at = 0;
    for (const { pos, text } of line.inserts) { out += line.clean.slice(at, pos) + text; at = pos; }
    return out + line.clean.slice(at);
  }

  const fixText = (text) => plan(text.split('\n')).map(render).join('\n');

  root.Satr = { LRM, RLM, LRI, RLI, PDI, LOCKED, MARKS, strip, plan, render, fixText, hasRtl: (s) => hasR.test(s) };
  if (typeof module !== 'undefined') module.exports = root.Satr;
})(globalThis);
