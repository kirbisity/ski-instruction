{
const $ = s => document.querySelector(s);
const names=['First slides','First turns','Parallel skiing','How a turn works','Carving','Short turns','The whole mountain','Air and park','Coaching and ski care'];
// The run: gates down a slope, crossing it on a wide screen and descending on a phone.
const run=()=>{
 const s=$('#run'),W=s.clientWidth,wide=W>860,n=9,H=wide?450:660;s.setAttribute('viewBox',`0 0 ${W} ${H}`);s.style.height=H+'px';
 const g=names.map((t,i)=>wide?[W*(.05+.103*i),112+i*21+(i%2?92:0)]:[W*(i%2?.34:.14),84+i*62]);
 let d=`M${wide?-20:W*.2} ${wide?70:10}`,p=wide?[-20,70]:[W*.2,10];
 for(const[x,y]of g){const q=[x+(wide?-16:0),y+20];d+=wide?` C${p[0]+W*.055} ${p[1]},${q[0]-W*.055} ${q[1]},${q[0]} ${q[1]}`:` C${p[0]} ${p[1]+34},${q[0]} ${q[1]-34},${q[0]} ${q[1]}`;p=q}
 d+=wide?` S${W*.98} ${H-60},${W+30} ${H-30}`:` S${W*.3} ${H-10},${W*.3} ${H+20}`;
 const hill=wide?`M0 74 C${W*.3} 92,${W*.6} 210,${W} 236 V${H} H0Z`:`M0 40 C${W*.4} 12,${W*.7} 34,${W} 8 V${H} H0Z`;
 const side=wide?`M0 ${H} V300 C${W*.3} 330,${W*.62} 400,${W} 412 V${H}Z`:`M${W} ${H} V170 C${W*.86} 300,${W*.9} 480,${W*.74} ${H}Z`;
 s.innerHTML=`<path d="${hill}" fill="var(--snow)"/><path d="${side}" fill="var(--shade)"/>
 <g fill="none"><path d="${d}" stroke="#9db4d6" stroke-width="3" transform="translate(-5 5)"/><path d="${d}" stroke="#6f8fbf" stroke-width="3" transform="translate(5 5)"/></g>`+
 g.map(([x,y],i)=>{const c=i%2?'#0f47a8':'#c8102e',w=wide?name2(names[i]):[names[i]];
 return`<a href="#unit-${i+1}" aria-label="Unit ${i+1}, ${names[i]}"><path d="M${x} ${y+30}l34 9" stroke="#7d93b5" stroke-width="4" opacity=".5"/><path d="M${x} ${y-30}V${y+30}M${x+34} ${y-30}V${y+30}" stroke="${c}" stroke-width="4"/><path d="M${x} ${y-28}h34v30h-34z" fill="${c}"/><text x="${x+17}" y="${y-6}" text-anchor="middle" style="fill:#fff;stroke:none">${i+1}</text>${w.map((t,k)=>`<text x="${wide?x:x+46}" y="${wide?y+54+k*20:y-6}">${t}</text>`).join('')}</a>`}).join('')};
const name2=t=>{const w=t.split(' '),m=Math.ceil(w.length/2);return w.length>1?[w.slice(0,m).join(' '),w.slice(m).join(' ')]:[t]};
run();
let last = innerWidth;
const sizes = new ResizeObserver(() => { if (innerWidth !== last) { last = innerWidth; run() } });
sizes.observe(document.body);

const items = [...document.querySelectorAll('.unit li')];
let done = new Set;
try { done = new Set(JSON.parse(localStorage.skiDone || '[]')) } catch {}
for (const li of items) li.classList.toggle('done', done.has(li.dataset.id));
const count = items.filter(li => done.has(li.dataset.id)).length;
$('#bar span').textContent = `${count} of ${items.length} lessons done`;
$('#bar b').style.width = count / items.length * 100 + '%';

let words;
const search = async () => {
  const query = $('#find').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (query.length) words ??= fetch('search.json').then(r => r.json()).catch(() => ({}));
  const known = await words || {};
  for (const li of items) {
    const text = known[li.dataset.id] || li.textContent.toLowerCase();
    li.hidden = !query.every(w => text.includes(w));
  }
  for (const unit of document.querySelectorAll('.unit')) unit.hidden = !unit.querySelector('li:not([hidden])');
  $('#none').hidden = items.some(li => !li.hidden);
};
$('#find').oninput = search;
}
