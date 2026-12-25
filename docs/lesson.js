// Clips that play on the page, and the "done" button.
const $ = s => document.querySelector(s), id = document.body.dataset.id;

for (const link of document.querySelectorAll('#watch a[data-video]')) link.onclick = e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  const frame = document.createElement('iframe');
  frame.src = `https://www.youtube-nocookie.com/embed/${link.dataset.video}?start=${link.dataset.start}&autoplay=1&playsinline=1&rel=0`;
  frame.title = link.querySelector('strong').textContent;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  const player = $('#player');
  player.hidden = false; player.replaceChildren(frame); player.scrollIntoView({ block: 'nearest' });
  for (const a of document.querySelectorAll('#watch a')) a.toggleAttribute('aria-current', a === link);
};

const here = $('#strip [aria-current]'), strip = here.closest('.in');
strip.scrollLeft = here.offsetLeft - (strip.clientWidth - here.offsetWidth) / 2;

let done = new Set;
try { done = new Set(JSON.parse(localStorage.skiDone || '[]')); } catch {}
const mark = $('#mark'), label = () => { mark.textContent = done.has(id) ? mark.dataset.on : mark.dataset.off; mark.setAttribute('aria-pressed', done.has(id)); };
label();
mark.onclick = () => {
  done.has(id) ? done.delete(id) : done.add(id);
  try { localStorage.skiDone = JSON.stringify([...done]); } catch {}
  label();
};
