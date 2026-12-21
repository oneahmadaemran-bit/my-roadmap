'use strict';

const KEY = 'my-roadmap-v1';
const $ = (id) => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function blankState() {
  return {
    vision: '',
    habits: [
      { id: uid(), text: 'Read 20 minutes' },
      { id: uid(), text: 'Exercise' },
      { id: uid(), text: 'Plan tomorrow' },
    ],
    habitLog: {},      // { 'YYYY-MM-DD': [habitId, ...] }
    stepLog: {},       // { 'YYYY-MM-DD': number of steps completed that day }
    goals: [],         // [{ id, title, why, date, color, steps: [{ id, text, done, doneOn }] }]
    reflections: {},   // { 'YYYY-MM-DD': text }
  };
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return Object.assign(blankState(), JSON.parse(raw));
  } catch (e) { console.warn('Could not read saved data', e); }
  return blankState();
}

let state = load();
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'style') Object.assign(node.style, v);
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c != null) node.append(c);
  return node;
}

/* ---------- derived numbers ---------- */
function activityOn(key) {
  const habitsDone = (state.habitLog[key] || []).filter((id) => state.habits.some((h) => h.id === id)).length;
  return habitsDone + (state.stepLog[key] || 0);
}

function streak() {
  const d = new Date();
  if (activityOn(dayKey(d)) === 0) d.setDate(d.getDate() - 1); // today isn't over yet
  let n = 0;
  while (activityOn(dayKey(d)) > 0) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

function goalPct(goal) {
  if (!goal.steps.length) return 0;
  return Math.round(goal.steps.filter((s) => s.done).length / goal.steps.length * 100);
}

function roadmapPct() {
  const steps = state.goals.flatMap((g) => g.steps);
  if (!steps.length) return 0;
  return Math.round(steps.filter((s) => s.done).length / steps.length * 100);
}

/* ---------- TODAY ---------- */
function renderToday() {
  const today = dayKey();
  const doneIds = state.habitLog[today] || [];
  $('todayLabel').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  const list = $('habitList');
  list.replaceChildren();
  for (const h of state.habits) {
    const done = doneIds.includes(h.id);
    list.append(el('li', { class: done ? 'done' : '' },
      el('input', { type: 'checkbox', checked: done, 'aria-label': h.text, onchange: () => toggleHabit(h.id) }),
      el('span', { class: 'text' }, h.text),
      el('button', { class: 'ghost', type: 'button', title: 'Remove habit', onclick: () => removeHabit(h.id) }, '✕'),
    ));
  }
  if (!state.habits.length) list.append(el('li', { class: 'muted' }, 'No habits yet. Add one below.'));

  const focus = $('focusList');
  focus.replaceChildren();
  for (const g of state.goals) {
    const next = g.steps.find((s) => !s.done);
    if (!next) continue;
    focus.append(el('li', {},
      el('input', { type: 'checkbox', 'aria-label': next.text, onchange: () => toggleStep(g.id, next.id) }),
      el('span', { class: 'dot', style: { background: g.color } }),
      el('span', { class: 'text' }, next.text, el('br'), el('span', { class: 'tag' }, g.title)),
    ));
  }
  if (!focus.children.length) focus.append(el('li', { class: 'muted' }, 'Add goals and steps in the Roadmap tab.'));

  const pct = state.habits.length ? Math.round(doneIds.filter((id) => state.habits.some((h) => h.id === id)).length / state.habits.length * 100) : 0;
  $('todayPct').textContent = pct + '%';
  $('streak').textContent = streak();
  $('roadmapPct').textContent = roadmapPct() + '%';

  const r = $('reflection');
  if (document.activeElement !== r) r.value = state.reflections[today] || '';
}

function toggleHabit(id) {
  const today = dayKey();
  const ids = new Set(state.habitLog[today] || []);
  ids.has(id) ? ids.delete(id) : ids.add(id);
  state.habitLog[today] = [...ids];
  save(); render();
}

function removeHabit(id) {
  const h = state.habits.find((x) => x.id === id);
  if (!h || !confirmDelete(`Remove the habit "${h.text}"?`)) return;
  state.habits = state.habits.filter((x) => x.id !== id);
  save(); render();
}

$('habitForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('habitInput').value.trim();
  if (!text) return;
  state.habits.push({ id: uid(), text });
  $('habitInput').value = '';
  save(); render();
});

let reflectionTimer;
$('reflection').addEventListener('input', (e) => {
  const today = dayKey();
  const text = e.target.value;
  if (text.trim()) state.reflections[today] = text; else delete state.reflections[today];
  save();
  clearTimeout(reflectionTimer);
  $('reflectionSaved').textContent = 'Saved';
  reflectionTimer = setTimeout(() => { $('reflectionSaved').textContent = ''; }, 1500);
});

/* ---------- ROADMAP ---------- */
function renderRoadmap() {
  const v = $('vision');
  if (document.activeElement !== v) v.value = state.vision;

  const wrap = $('goalList');
  wrap.replaceChildren();
  state.goals.forEach((g, gi) => {
    const pct = goalPct(g);
    const steps = el('ul', { class: 'list' });
    g.steps.forEach((s, si) => {
      steps.append(el('li', { class: s.done ? 'done' : '' },
        el('input', { type: 'checkbox', checked: s.done, 'aria-label': s.text, onchange: () => toggleStep(g.id, s.id) }),
        el('span', { class: 'text' }, s.text),
        el('button', { class: 'ghost', type: 'button', title: 'Move up', disabled: si === 0, onclick: () => moveStep(g, si, -1) }, '↑'),
        el('button', { class: 'ghost', type: 'button', title: 'Move down', disabled: si === g.steps.length - 1, onclick: () => moveStep(g, si, 1) }, '↓'),
        el('button', { class: 'ghost', type: 'button', title: 'Delete step', onclick: () => deleteStep(g, s.id) }, '✕'),
      ));
    });

    const input = el('input', { placeholder: 'Add a step…', maxlength: 120, autocomplete: 'off' });
    const form = el('form', { class: 'add-row', onsubmit: (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      g.steps.push({ id: uid(), text, done: false, doneOn: null });
      save(); render();
      const again = document.querySelector(`[data-goal="${g.id}"] form input`);
      if (again) again.focus();
    } }, input, el('button', { type: 'submit' }, 'Add'));

    const meta = [];
    if (g.date) meta.push('Target: ' + new Date(g.date + 'T00:00').toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }));
    meta.push(`${g.steps.filter((s) => s.done).length}/${g.steps.length} steps`);

    wrap.append(el('div', { class: 'card goal', 'data-goal': g.id, style: { borderLeftColor: g.color } },
      el('div', { class: 'card-head' },
        el('h2', {}, g.title),
        el('div', {},
          el('button', { class: 'ghost', type: 'button', title: 'Move goal up', disabled: gi === 0, onclick: () => moveGoal(gi, -1) }, '↑'),
          el('button', { class: 'ghost', type: 'button', title: 'Move goal down', disabled: gi === state.goals.length - 1, onclick: () => moveGoal(gi, 1) }, '↓'),
          el('button', { class: 'ghost', type: 'button', title: 'Delete goal', onclick: () => deleteGoal(g) }, '✕'),
        ),
      ),
      g.why ? el('p', { class: 'why' }, g.why) : null,
      el('div', { class: 'meta' }, meta.join(' · ') + ` · ${pct}%`),
      el('div', { class: 'bar' }, el('div', { style: { width: pct + '%', background: g.color } })),
      steps,
      form,
    ));
  });
}

function toggleStep(goalId, stepId) {
  const g = state.goals.find((x) => x.id === goalId);
  const s = g && g.steps.find((x) => x.id === stepId);
  if (!s) return;
  const today = dayKey();
  if (!s.done) {
    s.done = true; s.doneOn = today;
    state.stepLog[today] = (state.stepLog[today] || 0) + 1;
  } else {
    if (s.doneOn && state.stepLog[s.doneOn]) state.stepLog[s.doneOn]--;
    s.done = false; s.doneOn = null;
  }
  save(); render();
}

function moveStep(g, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= g.steps.length) return;
  [g.steps[i], g.steps[j]] = [g.steps[j], g.steps[i]];
  save(); render();
}

function deleteStep(g, id) {
  const s = g.steps.find((x) => x.id === id);
  if (!s || !confirmDelete(`Delete the step "${s.text}"?`)) return;
  g.steps = g.steps.filter((x) => x.id !== id);
  save(); render();
}

function moveGoal(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= state.goals.length) return;
  [state.goals[i], state.goals[j]] = [state.goals[j], state.goals[i]];
  save(); render();
}

function deleteGoal(g) {
  if (!confirmDelete(`Delete the goal "${g.title}" and all its steps?`)) return;
  state.goals = state.goals.filter((x) => x.id !== g.id);
  save(); render();
}

$('vision').addEventListener('input', (e) => { state.vision = e.target.value; save(); });

$('goalForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const title = $('goalTitle').value.trim();
  if (!title) return;
  state.goals.push({
    id: uid(), title,
    why: $('goalWhy').value.trim(),
    date: $('goalDate').value || '',
    color: $('goalColor').value || '#7c6cff',
    steps: [],
  });
  e.target.reset();
  $('goalColor').value = '#7c6cff';
  save(); render();
});

/* ---------- PROGRESS ---------- */
function renderProgress() {
  const heat = $('heatmap');
  heat.replaceChildren();
  const today = new Date();
  const start = new Date(today);
  start.setDate(start.getDate() - (20 * 7 - 1)); // 20 weeks back
  start.setDate(start.getDate() - start.getDay()); // align to Sunday so rows are weekdays
  const todayKey = dayKey(today);
  for (const d = new Date(start); dayKey(d) <= todayKey; d.setDate(d.getDate() + 1)) {
    const k = dayKey(d);
    const n = activityOn(k);
    const level = n === 0 ? 0 : n <= 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4;
    heat.append(el('span', { class: `cell l${level}${k === todayKey ? ' today' : ''}`, title: `${k}: ${n} done` }));
  }

  const gp = $('goalProgress');
  gp.replaceChildren();
  for (const g of state.goals) {
    const pct = goalPct(g);
    gp.append(el('div', { class: 'goal-progress' },
      el('div', { class: 'line' }, el('span', {}, g.title), el('span', { class: 'muted' }, pct + '%')),
      el('div', { class: 'bar' }, el('div', { style: { width: pct + '%', background: g.color } })),
    ));
  }
  if (!state.goals.length) gp.append(el('p', { class: 'muted' }, 'No goals yet.'));

  const rl = $('reflectionList');
  rl.replaceChildren();
  const keys = Object.keys(state.reflections).sort().reverse();
  for (const k of keys) {
    const label = new Date(k + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' });
    rl.append(el('li', {}, el('b', {}, label), state.reflections[k]));
  }
  if (!keys.length) rl.append(el('li', { class: 'muted' }, 'Your daily reflections will show up here.'));
}

$('exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `roadmap-backup-${dayKey()}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

$('importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!data || !Array.isArray(data.goals) || !Array.isArray(data.habits)) throw new Error('Not a roadmap backup');
    if (!confirmDelete('Replace everything on this device with the backup?')) return;
    state = Object.assign(blankState(), data);
    save(); render();
    alert('Backup restored.');
  } catch (err) {
    alert('That file could not be imported: ' + err.message);
  }
});

function confirmDelete(msg) { return window.confirm(msg); }

/* ---------- tabs ---------- */
document.querySelectorAll('.tabbar button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabbar button').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === 'tab-' + btn.dataset.tab));
    window.scrollTo(0, 0);
  });
});

function render() { renderToday(); renderRoadmap(); renderProgress(); }
render();

// Re-render when the day changes while the app stays open.
let lastDay = dayKey();
setInterval(() => { if (dayKey() !== lastDay) { lastDay = dayKey(); render(); } }, 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service worker failed', e));
}
