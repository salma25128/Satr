'use strict';
const $ = (id) => document.getElementById(id);
const draft = $('draft'), preview = $('preview'), copy = $('copy'), status = $('status');
const LIMIT = 3000; // LinkedIn post length

function render() {
  const fixed = Satr.fixText(draft.value);
  preview.textContent = fixed;
  copy.disabled = !draft.value.trim();
  status.textContent = !draft.value ? '' :
    fixed.length > LIMIT ? `${fixed.length} characters, over the ${LIMIT} limit` : `${fixed.length} characters`;
  return fixed;
}

draft.addEventListener('input', () => { render(); chrome.storage.local.set({ draft: draft.value }); });
copy.addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(render()); status.textContent = 'Copied. Paste it into LinkedIn.'; }
  catch { status.textContent = 'Could not copy. Select the preview and copy it.'; }
});

chrome.storage.local.get({ draft: '' }, (v) => { draft.value = v.draft; render(); draft.focus(); });
chrome.storage.sync.get({ live: true, read: true, auto: false }, (v) => {
  for (const box of document.querySelectorAll('input[type=checkbox]')) {
    box.checked = v[box.name];
    box.addEventListener('change', () => chrome.storage.sync.set({ [box.name]: box.checked }));
  }
});
