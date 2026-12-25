// Search and progress on the home page and the "Fix a problem" page.
const $ = s => document.querySelector(s);
const items = [...document.querySelectorAll('.unit li')], find = $('#find');

let done = [];
try { done = JSON.parse(localStorage.skiDone || '[]'); } catch {}
const lessons = items.filter(li => li.dataset.id);
if (lessons.length) {
  for (const li of lessons) li.classList.toggle('done', done.includes(li.dataset.id));
  const count = lessons.filter(li => done.includes(li.dataset.id)).length, next = lessons.find(li => !done.includes(li.dataset.id));
  if (count) $('#count').textContent = $('#count').dataset.text.replace('#', count).replace('#', lessons.length);
  if (count && next) { $('#start').href = next.querySelector('a').href; $('#start').textContent = $('#start').dataset.on; }
}

let words;
find.oninput = async () => {
  const query = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (query.length && lessons.length) words ??= fetch('search.json').then(r => r.json()).catch(() => ({}));
  const known = await words || {};
  for (const li of items) li.hidden = !query.every(w => (known[li.dataset.id] || li.textContent.toLowerCase()).includes(w));
  for (const unit of document.querySelectorAll('.unit')) unit.hidden = !unit.querySelector('li:not([hidden])');
  $('#none').hidden = items.some(li => !li.hidden);
};
