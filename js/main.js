// Tidepool app controller: session state machine + UI wiring.
import { store } from './store.js';
import { Aquarium } from './aquarium.js';
import { Soundscape } from './audio.js';
import { TAGS, DURATIONS, RARE_CHANCE, speciesFor, speciesById, fishName } from './species.js';
import { paintThumb } from './fish.js';
import { renderInsights, renderLogbook, renderFishdex } from './panels.js';
import { computeStats } from './stats.js';
import { clamp, fmtClock, fmtDuration, uid } from './util.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const S = store.state;
const DEMO_MINUTES = 10 / 60;
const AWAY_GRACE_MS = 4000;
const RING_C = 2 * Math.PI * 52;
const BASE_TITLE = document.title;

const ui = {
  tag: TAGS[S.settings.tag] ? S.settings.tag : 'study',
  minutes: DURATIONS.includes(S.settings.focus) ? S.settings.focus : 25,
  drawerTab: null,
  giveUpArmed: false,
  live: new Map(), // canvas -> record, animated thumbnails
};

/* ------------------------------------------------------------------ */
/* Audio + aquarium                                                    */
/* ------------------------------------------------------------------ */

const audio = new Soundscape();
audio.sfxOn = S.settings.sfx;
audio.volume = S.settings.volume;

const aq = new Aquarium($('#tank'), {
  onSelect: (rec) => showFishCard(rec),
  onFeed: () => { audio.plop(); hideHint(); },
  onEat: () => audio.blip(),
  onPoke: () => audio.blip(),
});

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const elapsed = (a) => a.elapsed + (a.runningSince ? Date.now() - a.runningSince : 0);
const remaining = (a) => a.planned * 60000 - elapsed(a);

function toast(html, kind = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = html;
  $('#toasts').append(el);
  setTimeout(() => el.classList.add('out'), 4200);
  setTimeout(() => el.remove(), 4800);
}

function notify(title, body) {
  if (!S.settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  if (!document.hidden) return;
  try { new Notification(title, { body, icon: 'assets/icon.svg' }); } catch { /* some mobile browsers need a SW for this */ }
}

function setView(name) {
  for (const v of ['Idle', 'Focus', 'Hatched', 'Break']) $(`#view${v}`).hidden = v !== name;
  document.body.dataset.view = name.toLowerCase();
  requestAnimationFrame(updateEggAnchor);
}

function updateEggAnchor() {
  const top = $('.topbar').getBoundingClientRect().bottom;
  const dockTop = $('#dock').getBoundingClientRect().top;
  aq.eggAnchor = { x: innerWidth / 2, y: top + Math.max(60, (dockTop - top) * 0.5) };
}
addEventListener('resize', updateEggAnchor);

function refreshChips() {
  const st = computeStats(S.sessions);
  $('#chipStreak').textContent = st.streak;
  $('#chipToday').textContent = st.todayMin > 0 ? fmtDuration(st.todayMin) : '0m';
  $('#chipFish').textContent = store.hatched().length;
}

function syncTank() {
  aq.setFish(store.hatched());
  refreshChips();
  if (ui.drawerTab) renderDrawer(ui.drawerTab);
}

/* ------------------------------------------------------------------ */
/* Idle view                                                           */
/* ------------------------------------------------------------------ */

function renderSetup() {
  $('#tagSet').innerHTML = Object.entries(TAGS).map(([k, t]) =>
    `<button class="pill" role="radio" aria-checked="${k === ui.tag}" data-tag="${k}" style="--h:${t.hue}"><i></i>${t.label}</button>`).join('');
  $('#durSet').innerHTML = DURATIONS.map((m) => {
    const sp = speciesFor(m);
    return `<button class="dur" role="radio" aria-checked="${m === ui.minutes}" data-min="${m}"><b>${m}</b><small>${sp.name.split(' ').pop()}</small></button>`;
  }).join('');
  const sp = speciesFor(ui.minutes);
  const owned = store.hatched().some((s) => s.species === sp.id);
  $('#speciesHint').innerHTML = `→ hatches a <b>${owned ? sp.name : sp.name + ' ✦ new'}</b>`;
}

$('#tagSet').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tag]');
  if (!b) return;
  ui.tag = b.dataset.tag;
  S.settings.tag = ui.tag;
  store.save();
  renderSetup();
});

$('#durSet').addEventListener('click', (e) => {
  const b = e.target.closest('[data-min]');
  if (!b) return;
  ui.minutes = Number(b.dataset.min);
  S.settings.focus = ui.minutes;
  store.save();
  renderSetup();
});

$('#intent').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') { e.preventDefault(); startFocus(); }
});

$('#btnStart').addEventListener('click', () => startFocus());
$('#btnDemo').addEventListener('click', () => startFocus({ demo: true }));

/* ------------------------------------------------------------------ */
/* Focus session                                                       */
/* ------------------------------------------------------------------ */

function startFocus({ demo = false } = {}) {
  audio.unlock();
  if (S.settings.ambient) audio.setAmbient(true);
  const intent = $('#intent').value.trim() || (demo ? 'Watching a fish hatch' : 'Deep focus');
  S.active = {
    kind: 'focus',
    id: uid(),
    intent,
    tag: ui.tag,
    planned: demo ? DEMO_MINUTES : ui.minutes,
    startedAt: Date.now(),
    elapsed: 0,
    runningSince: Date.now(),
    distractions: 0,
    awayMs: 0,
    demo,
  };
  store.save();
  aq.select(null);
  aq.setEgg(TAGS[ui.tag].hue);
  audio.start();
  enterFocusView();
  if (S.settings.notify && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission();
}

function enterFocusView() {
  const a = S.active;
  const sp = speciesFor(a.planned);
  $('#focusTag').textContent = `${TAGS[a.tag].label} · ${sp.name} egg${a.demo ? ' · demo' : ''}`;
  $('#focusIntent').textContent = a.intent;
  disarmGiveUp();
  setView('Focus');
  tick();
}

function statusLine(p, paused) {
  if (paused) return 'Paused. Your egg is keeping warm for you.';
  if (p < 0.1) return 'Your egg is warming up…';
  if (p < 0.45) return 'Something is stirring inside.';
  if (p < 0.8) return 'You can see it wiggling. Keep going.';
  if (p < 0.96) return 'Almost there. Don\'t look away now!';
  return 'Cracks are forming…';
}

function togglePause() {
  const a = S.active;
  if (!a || a.kind !== 'focus') return;
  if (a.runningSince) {
    a.elapsed = elapsed(a);
    a.runningSince = null;
  } else {
    a.runningSince = Date.now();
  }
  store.save();
  $('#btnPause').textContent = a.runningSince ? 'Pause' : 'Resume';
  tick();
}
$('#btnPause').addEventListener('click', togglePause);

function disarmGiveUp() {
  ui.giveUpArmed = false;
  $('#btnGiveUp').textContent = 'Release egg';
  $('#btnGiveUp').classList.remove('armed');
}

$('#btnGiveUp').addEventListener('click', () => {
  if (!ui.giveUpArmed) {
    ui.giveUpArmed = true;
    $('#btnGiveUp').textContent = 'Tap again to release';
    $('#btnGiveUp').classList.add('armed');
    setTimeout(disarmGiveUp, 3000);
    return;
  }
  releaseEgg();
});

function releaseEgg() {
  const a = S.active;
  if (!a) return;
  S.sessions.push({
    id: a.id, status: 'released', intent: a.intent, tag: a.tag,
    minutes: elapsed(a) / 60000, planned: a.planned,
    startedAt: a.startedAt, endedAt: Date.now(), distractions: a.distractions, demo: a.demo,
  });
  S.active = null;
  store.save();
  aq.releaseEgg();
  audio.release();
  toast('The egg drifted away. <b>No shame.</b> Rest and try a shorter dive.');
  syncTank();
  renderSetup();
  setView('Idle');
  document.title = BASE_TITLE;
}

function completeFocus({ whileAway = false } = {}) {
  const a = S.active;
  const sp = speciesFor(a.planned);
  const seed = Math.floor(Math.random() * 2 ** 31);
  const rec = {
    id: a.id,
    seed,
    name: fishName(seed),
    status: 'hatched',
    species: sp.id,
    intent: a.intent,
    tag: a.tag,
    minutes: a.planned,
    startedAt: a.startedAt,
    endedAt: Date.now(),
    distractions: a.distractions,
    awayMs: a.awayMs,
    rare: Math.random() < RARE_CHANCE,
    pure: a.distractions === 0,
    demo: a.demo,
  };
  const firstOfSpecies = !store.hatched().some((s) => s.species === sp.id);
  S.sessions.push(rec);
  S.active = null;
  store.save();

  aq.hatch(rec);
  audio.hatch();
  notify('Your egg hatched! 🐠', `${rec.name} the ${sp.name} joined your reef.`);
  if (whileAway) toast(`Your egg hatched while you were away. Meet <b>${rec.name}</b>!`);
  if (firstOfSpecies) setTimeout(() => toast(`New species discovered: <b>${sp.name}</b>`, 'gold'), 900);
  if (rec.rare) setTimeout(() => toast('Whoa, an <b>Aurora variant</b>! (8% chance)', 'rare'), 1800);

  showHatched(rec);
  syncTank();
  document.title = BASE_TITLE;
}

function showHatched(rec) {
  const sp = speciesById(rec.species);
  $('#hatchName').value = rec.name;
  $('#hatchName').dataset.id = rec.id;
  $('#hatchSpecies').textContent = `${sp.name} · ${fmtDuration(rec.minutes)} of focus on “${rec.intent}”`;
  $('#hatchBadges').innerHTML = badges(rec);
  $('#btnBreak').textContent = `Take a ${S.settings.breakMin}-min break`;
  setView('Hatched');
  ui.live.set($('#hatchPreview'), rec);
}

function badges(rec) {
  const out = [];
  if (rec.pure) out.push('<span class="badge gold">✦ Pure focus · zero ripples</span>');
  else out.push(`<span class="badge">${rec.distractions} ripple${rec.distractions === 1 ? '' : 's'} · ${fmtDuration((rec.awayMs || 0) / 60000)} away</span>`);
  if (rec.rare) out.push('<span class="badge rare">Aurora variant</span>');
  if (rec.demo) out.push('<span class="badge">Demo hatch</span>');
  return out.join('');
}

$('#hatchName').addEventListener('change', (e) => {
  const rec = store.findSession(e.target.dataset.id);
  const name = e.target.value.trim();
  if (!rec || !name) { e.target.value = rec?.name || ''; return; }
  rec.name = name;
  store.save();
  syncTank();
  toast(`Say hi to <b>${name}</b>.`);
});

$('#btnAgain').addEventListener('click', () => {
  ui.live.delete($('#hatchPreview'));
  renderSetup();
  setView('Idle');
  $('#intent').focus();
  $('#intent').select();
});

/* ------------------------------------------------------------------ */
/* Break                                                               */
/* ------------------------------------------------------------------ */

function startBreak() {
  ui.live.delete($('#hatchPreview'));
  S.active = {
    kind: 'break', id: uid(), planned: S.settings.breakMin,
    startedAt: Date.now(), elapsed: 0, runningSince: Date.now(),
  };
  store.save();
  setView('Break');
  tick();
}

function endBreak(skipped = false) {
  S.active = null;
  store.save();
  if (!skipped) {
    audio.bell();
    notify('Break is over', 'Your reef is ready for another dive.');
    toast('Break\'s over. Ready for another dive? 🌊');
  }
  renderSetup();
  setView('Idle');
  document.title = BASE_TITLE;
}

$('#btnBreak').addEventListener('click', startBreak);
$('#btnSkipBreak').addEventListener('click', () => endBreak(true));

/* ------------------------------------------------------------------ */
/* Ticker                                                              */
/* ------------------------------------------------------------------ */

function tick() {
  const a = S.active;
  if (!a) return;
  const total = a.planned * 60000;
  const rem = remaining(a);
  const p = clamp(1 - rem / total, 0, 1);

  if (a.kind === 'focus') {
    if (rem <= 0) return completeFocus();
    $('#clock').textContent = fmtClock(rem);
    $('#focusPct').textContent = `${Math.floor(p * 100)}%`;
    $('#ringBar').style.strokeDashoffset = RING_C * (1 - p);
    $('#focusStatus').textContent = statusLine(p, !a.runningSince);
    $('#btnPause').textContent = a.runningSince ? 'Pause' : 'Resume';
    aq.updateEgg(p, !a.runningSince);
    document.title = `${a.runningSince ? '🥚' : '⏸'} ${fmtClock(rem)} · ${a.intent}`;
  } else {
    if (rem <= 0) return endBreak();
    $('#breakClock').textContent = fmtClock(rem);
    // 4s inhale, 6s exhale
    const cycle = (elapsed(a) / 1000) % 10;
    const inhale = cycle < 4;
    $('#breathText').textContent = inhale ? 'Inhale' : 'Exhale';
    $('#breathOrb').style.transform = `scale(${inhale ? 0.55 + 0.45 * (cycle / 4) : 1 - 0.45 * ((cycle - 4) / 6)})`;
    document.title = `☕ ${fmtClock(rem)} · Break`;
  }
}
setInterval(tick, 200);

/* Distraction tracking: leaving the tab while an egg is warming */
document.addEventListener('visibilitychange', () => {
  const a = S.active;
  if (!a || a.kind !== 'focus' || !a.runningSince) return;
  if (document.hidden) {
    a.hiddenAt = Date.now();
    store.save();
  } else if (a.hiddenAt) {
    const away = Date.now() - a.hiddenAt;
    delete a.hiddenAt;
    if (away > AWAY_GRACE_MS && remaining(a) > 0) {
      a.distractions += 1;
      a.awayMs += away;
      aq.chillEgg();
      toast(`You were away for <b>${fmtDuration(away / 60000)}</b>. Your egg got chilly 🥶`, 'warn');
    }
    store.save();
    tick();
  }
});

/* ------------------------------------------------------------------ */
/* Fish profile card + animated thumbnails                             */
/* ------------------------------------------------------------------ */

function showFishCard(rec) {
  const card = $('#fishCard');
  if (!rec) { card.hidden = true; ui.live.delete($('#fishCardCanvas')); return; }
  const sp = speciesById(rec.species);
  const tag = TAGS[rec.tag] || TAGS.life;
  $('#fcSpecies').textContent = `${sp.name} · ${tag.label}`;
  $('#fcName').textContent = rec.name;
  $('#fcIntent').textContent = rec.intent;
  const when = new Date(rec.endedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('#fcMeta').textContent = `Hatched ${when} after ${fmtDuration(rec.minutes)} of focus`;
  $('#fcBadges').innerHTML = badges(rec);
  card.hidden = false;
  ui.live.set($('#fishCardCanvas'), rec);
}
$('#btnCloseFish').addEventListener('click', () => aq.select(null));

(function animateThumbs(ts) {
  for (const [canvas, rec] of ui.live) {
    if (canvas.offsetParent !== null) paintThumb(canvas, rec, ts / 1000);
  }
  requestAnimationFrame(animateThumbs);
})(0);

/* ------------------------------------------------------------------ */
/* Drawer                                                              */
/* ------------------------------------------------------------------ */

function renderDrawer(tab) {
  const panel = $(`[data-panel="${tab}"]`);
  if (tab === 'insights') renderInsights(panel, S.sessions);
  if (tab === 'logbook') renderLogbook(panel, S.sessions);
  if (tab === 'fishdex') renderFishdex(panel, S.sessions);
}

function openDrawer(tab) {
  ui.drawerTab = tab;
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#scrim').hidden = false;
  for (const b of $$('[data-tab]')) b.setAttribute('aria-selected', b.dataset.tab === tab);
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== tab;
  renderDrawer(tab);
}

function closeDrawer() {
  ui.drawerTab = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#scrim').hidden = true;
}

$$('[data-open]').forEach((b) => b.addEventListener('click', () => {
  if (ui.drawerTab === b.dataset.open) closeDrawer(); else openDrawer(b.dataset.open);
}));
$$('[data-tab]').forEach((b) => b.addEventListener('click', () => openDrawer(b.dataset.tab)));
$('#btnCloseDrawer').addEventListener('click', closeDrawer);
$('#scrim').addEventListener('click', closeDrawer);

$('#drawer').addEventListener('click', (e) => {
  const b = e.target.closest('[data-locate]');
  if (!b) return;
  closeDrawer();
  if (!aq.locate(b.dataset.locate)) toast('That fish is resting in the deep reef (only your newest 60 swim in view).');
});

/* ------------------------------------------------------------------ */
/* Top bar actions                                                     */
/* ------------------------------------------------------------------ */

function feed() {
  audio.unlock();
  aq.feedRandom();
  audio.plop();
  hideHint();
}
$('#btnFeed').addEventListener('click', feed);

function setAmbient(on) {
  S.settings.ambient = on;
  store.save();
  audio.setAmbient(on);
  $('#btnSound').setAttribute('aria-pressed', on);
  $('#setAmbient').checked = on;
}
$('#btnSound').addEventListener('click', () => setAmbient(!S.settings.ambient));
$('#btnSound').setAttribute('aria-pressed', S.settings.ambient);
// Browsers block audio until a gesture: resume the saved ambient preference on the first one.
addEventListener('pointerdown', () => { if (S.settings.ambient && !audio.ambientOn) audio.setAmbient(true); }, { once: true });

/* ------------------------------------------------------------------ */
/* Dialogs: help/settings + welcome                                    */
/* ------------------------------------------------------------------ */

const dlgHelp = $('#dlgHelp');
$('#btnHelp').addEventListener('click', () => {
  $('#setAmbient').checked = S.settings.ambient;
  $('#setSfx').checked = S.settings.sfx;
  $('#setNotify').checked = S.settings.notify;
  $('#setVolume').value = S.settings.volume;
  $('#setBreak').value = String(S.settings.breakMin);
  dlgHelp.showModal();
});
$$('dialog [data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
$$('dialog').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

$('#setAmbient').addEventListener('change', (e) => setAmbient(e.target.checked));
$('#setSfx').addEventListener('change', (e) => { S.settings.sfx = audio.sfxOn = e.target.checked; store.save(); });
$('#setVolume').addEventListener('input', (e) => { S.settings.volume = Number(e.target.value); audio.setVolume(S.settings.volume); store.save(); });
$('#setBreak').addEventListener('change', (e) => { S.settings.breakMin = Number(e.target.value); store.save(); });
$('#setNotify').addEventListener('change', async (e) => {
  if (e.target.checked && 'Notification' in window) {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { e.target.checked = false; toast('Notifications are blocked in your browser settings.'); }
  }
  S.settings.notify = e.target.checked;
  store.save();
});

$('#btnExport').addEventListener('click', () => {
  const blob = new Blob([store.export()], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `tidepool-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast('Backup downloaded.');
});

$('#fileImport').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const n = store.import(await file.text());
    syncTank();
    renderSetup();
    toast(`Imported <b>${n}</b> session${n === 1 ? '' : 's'}.`);
  } catch (err) {
    toast(`Couldn't import: ${err.message}`, 'warn');
  }
  e.target.value = '';
});

$('#btnReset').addEventListener('click', () => {
  if (!confirm('Release every fish and erase all history? This cannot be undone. (Tip: export a backup first.)')) return;
  store.reset();
  Object.assign(S, store.state);
  location.reload();
});

const dlgWelcome = $('#dlgWelcome');
function finishWelcome() {
  S.onboarded = true;
  store.save();
  dlgWelcome.close();
}
$('#btnWelcomeGo').addEventListener('click', () => { finishWelcome(); $('#intent').focus(); });
$('#btnWelcomeDemo').addEventListener('click', () => { finishWelcome(); startFocus({ demo: true }); });
dlgWelcome.addEventListener('cancel', () => { S.onboarded = true; store.save(); });

/* ------------------------------------------------------------------ */
/* Keyboard                                                            */
/* ------------------------------------------------------------------ */

document.addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (document.querySelector('dialog[open]')) return;
  const view = document.body.dataset.view;
  switch (e.key) {
    case ' ':
      e.preventDefault();
      if (view === 'idle') startFocus();
      else if (view === 'focus') togglePause();
      else if (view === 'hatched') $('#btnAgain').click();
      break;
    case 'f': case 'F': feed(); break;
    case 's': case 'S': setAmbient(!S.settings.ambient); break;
    case 'i': case 'I': openDrawer('insights'); break;
    case 'l': case 'L': openDrawer('logbook'); break;
    case 'd': case 'D': openDrawer('fishdex'); break;
    case '?': $('#btnHelp').click(); break;
    case 'Escape': closeDrawer(); aq.select(null); break;
  }
});

/* ------------------------------------------------------------------ */
/* Hint + boot                                                         */
/* ------------------------------------------------------------------ */

function hideHint() { $('#tankHint').hidden = true; }

function boot() {
  renderSetup();
  syncTank();
  const a = S.active;
  if (a?.kind === 'focus') {
    aq.setEgg(TAGS[a.tag].hue);
    if (a.hiddenAt) delete a.hiddenAt;
    if (remaining(a) <= 0) completeFocus({ whileAway: true });
    else { enterFocusView(); toast('Welcome back. Your egg is still warming.'); }
  } else if (a?.kind === 'break') {
    if (remaining(a) <= 0) { S.active = null; store.save(); setView('Idle'); }
    else setView('Break');
  } else {
    setView('Idle');
  }

  if (store.hatched().length) {
    $('#tankHint').hidden = false;
    setTimeout(hideHint, 9000);
  }
  if (!S.onboarded) setTimeout(() => dlgWelcome.showModal(), 350);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
