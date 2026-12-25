{
const $ = s => document.querySelector(s);
const id = document.body.dataset.id;

const play = link => {
  const { video, start } = link.dataset;
  const frame = document.createElement('iframe');
  frame.src = `https://www.youtube-nocookie.com/embed/${video}?start=${start}&autoplay=1&playsinline=1&rel=0`;
  frame.title = link.querySelector('strong').textContent;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  $('#player .frame').replaceChildren(frame);
  $('#player p').textContent = link.dataset.credit;
  for (const a of document.querySelectorAll('#moments a')) a.toggleAttribute('aria-current', a === link);
};
for (const link of document.querySelectorAll('#moments a[data-video]')) link.onclick = e => {
  if (e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  play(link);
};
const first = $('#moments a[data-video]');
if (first) $('#player .frame button').onclick = () => play(first);

let done = new Set;
try { done = new Set(JSON.parse(localStorage.skiDone || '[]')) } catch {}
const mark = $('#mark'), label = () => mark.textContent = done.has(id) ? 'Mark as not done' : 'Mark as done';
label();
mark.onclick = () => {
  done.has(id) ? done.delete(id) : done.add(id);
  try { localStorage.skiDone = JSON.stringify([...done]) } catch {}
  label();
};
}
