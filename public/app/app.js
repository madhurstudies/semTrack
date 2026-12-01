// Phase 1: manual entry, stored in this browser's localStorage. LMS sync comes later.
const KEY = 'semtrack:v1';
const DAY = 864e5;
const seed = () => ({ semesters: [4, 5, 6].map(n => ({ id: String(n), name: `Semester ${n}`, start: '', end: '' })) });
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? seed(); } catch { return seed(); } };
const save = d => localStorage.setItem(KEY, JSON.stringify(d));
const date = s => new Date(s + 'T00:00');
const fmt = s => date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const $ = id => document.getElementById(id);

// Where today sits in a semester: label, a one-line note, and how much of the track is done.
function progress(s, today = new Date()) {
  if (!s.start || !s.end) return null;
  const now = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = date(s.start), end = date(s.end);
  const total = Math.round((end - start) / DAY) + 1, weeks = Math.ceil(total / 7);
  if (now < start) return { label: 'Upcoming', note: `Starts in ${plural(Math.round((start - now) / DAY), 'day')}`, pct: 0, weeks };
  if (now > end) return { label: 'Ended', note: `Ended ${fmt(s.end)}`, pct: 100, weeks };
  const day = Math.round((now - start) / DAY) + 1, left = total - day;
  return { label: 'Ongoing', note: `Week ${Math.ceil(day / 7)} of ${weeks} · ${plural(left, 'day')} left`, pct: day / total * 100, weeks };
}

function el(tag, props = {}, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

function track(p, node = el('div', { className: 'track-bar' }, el('span'))) {
  node.classList.toggle('unset', !p);
  node.firstElementChild.style.width = p ? `${p.pct}%` : '0';
  return node;
}

const data = load();

// Dashboard
if ($('semesters')) {
  const sems = data.semesters.map(s => ({ s, p: progress(s) }));
  const lead = sems.find(x => x.p?.label === 'Ongoing') ?? sems.find(x => x.p?.label === 'Upcoming');
  $('finding').textContent = lead ? `${lead.s.name} · ${lead.p.note}` : 'Open a semester to set its dates.';
  $('semesters').replaceChildren(...sems.map(({ s, p }) => el('li', {},
    el('a', { className: 'card', href: `semester.html?id=${encodeURIComponent(s.id)}` },
      el('header', {}, el('h2', { textContent: s.name }),
        el('span', { className: `pill${p?.label === 'Ongoing' ? ' on' : ''}`, textContent: p?.label ?? 'Dates not set' })),
      el('span', { className: `dates num${p ? '' : ' muted'}`, textContent: p ? `${fmt(s.start)} – ${fmt(s.end)}` : '—' }),
      el('span', { className: 'meta', textContent: p ? (p.label === 'Ongoing' ? p.note : `${plural(p.weeks, 'week')} · ${p.note}`) : 'Set start and end dates in semester settings' }),
      el('div', { className: 'track' }, track(p))))));
}

// Semester page
const form = $('settings');
if (form) {
  const sem = data.semesters.find(s => s.id === new URLSearchParams(location.search).get('id'));
  if (!sem) location.replace('/app/');
  else {
    const f = form.elements;
    const render = () => {
      const p = progress(sem);
      document.title = `semTrack · ${sem.name}`;
      $('title').textContent = $('crumb').textContent = sem.name;
      $('finding').textContent = p ? `${fmt(sem.start)} – ${fmt(sem.end)} · ${plural(p.weeks, 'week')}` : 'Dates not set yet.';
      track(p, $('track'));
      $('start-label').textContent = sem.start ? fmt(sem.start) : 'Start —';
      $('end-label').textContent = sem.end ? fmt(sem.end) : 'End —';
      $('big').classList.toggle('muted', !p);
      $('big').textContent = p ? `${p.label} · ${p.note}` : 'Set the dates below to see progress.';
    };
    f.title.value = sem.name; f.start.value = sem.start; f.end.value = sem.end;
    f.end.min = f.start.value;
    f.start.addEventListener('input', () => { f.end.min = f.start.value; });
    form.addEventListener('input', () => { $('stamp').textContent = ''; });
    form.addEventListener('submit', e => {
      e.preventDefault();
      Object.assign(sem, { name: f.title.value.trim() || sem.name, start: f.start.value, end: f.end.value });
      save(data);
      render();
      $('stamp').textContent = 'Saved';
    });
    render();
  }
}
