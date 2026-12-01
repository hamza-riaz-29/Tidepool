// Renders the three drawer panels. Pure HTML-string templates + canvas thumbnails.
import { computeStats } from './stats.js';
import { SPECIES, TAGS, speciesById } from './species.js';
import { paintThumb } from './fish.js';
import { dayKey, escapeHtml, fmtDuration, fmtHour } from './util.js';

const paintAll = (root, lookup) => {
  requestAnimationFrame(() => {
    root.querySelectorAll('canvas[data-fish]').forEach((c) => {
      const rec = lookup(c.dataset.fish);
      if (rec) paintThumb(c, rec, 0.4, c.dataset.locked === '1');
    });
  });
};

export function renderInsights(el, sessions) {
  const st = computeStats(sessions);
  if (!st.hatched.length) {
    el.innerHTML = `
      <div class="empty">
        <div class="empty-orb"></div>
        <h3>No data in the deep yet</h3>
        <p>Finish your first focus session and your insights will surface here: streaks, your golden hour, and where your time really goes.</p>
      </div>`;
    return;
  }

  // 15-week heatmap, columns = weeks, rows = weekdays
  const weeks = 15;
  const end = new Date(); end.setHours(0, 0, 0, 0);
  const start = new Date(end); start.setDate(start.getDate() - end.getDay() - (weeks - 1) * 7);
  const cells = [];
  for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const min = st.byDay.get(dayKey(d)) || 0;
    const lvl = min === 0 ? 0 : min < 25 ? 1 : min < 60 ? 2 : min < 120 ? 3 : 4;
    cells.push(`<i class="lv${lvl}" title="${d.toDateString()}: ${min ? fmtDuration(min) : 'no focus'}"></i>`);
  }

  const peak = Math.max(...st.hours, 1);
  const bars = st.hours.map((m, h) =>
    `<i style="--v:${(m / peak).toFixed(3)}" class="${h === st.goldenHour ? 'gold' : ''}" title="${fmtHour(h)}: ${fmtDuration(m)}"></i>`).join('');
  const tagMax = Math.max(...st.tags.map((t) => t.min), 1);

  el.innerHTML = `
    <div class="tiles">
      <div class="tile"><span>Total focus</span><b>${fmtDuration(st.totalMin)}</b><small>${st.hatched.length} fish hatched</small></div>
      <div class="tile"><span>Streak</span><b>${st.streak}<em> day${st.streak === 1 ? '' : 's'}</em></b><small>Best: ${st.bestStreak}</small></div>
      <div class="tile"><span>Focus purity</span><b>${st.purity}<em>%</em></b><small>sessions with no tab-switching</small></div>
      <div class="tile"><span>Follow-through</span><b>${st.completion}<em>%</em></b><small>${st.released.length} egg${st.released.length === 1 ? '' : 's'} released</small></div>
    </div>

    <section class="block">
      <header><h4>Reef activity</h4><small>last ${weeks} weeks</small></header>
      <div class="heatmap">${cells.join('')}</div>
      <div class="legend"><span>less</span><i class="lv0"></i><i class="lv1"></i><i class="lv2"></i><i class="lv3"></i><i class="lv4"></i><span>more</span></div>
    </section>

    <section class="block">
      <header><h4>Your golden hour</h4><small>${st.goldenHour === null ? '' : `you focus most around <b>${fmtHour(st.goldenHour)}</b>`}</small></header>
      <div class="hours">${bars}</div>
      <div class="hours-axis"><span>12am</span><span>6am</span><span>12pm</span><span>6pm</span><span>11pm</span></div>
    </section>

    <section class="block">
      <header><h4>Where your time goes</h4><small>avg session ${fmtDuration(st.avgMin)}</small></header>
      <ul class="tagbars">
        ${st.tags.map((t) => `<li style="--h:${t.hue};--v:${(t.min / tagMax).toFixed(3)}"><span>${t.label}</span><div><i></i></div><b>${fmtDuration(t.min)}</b></li>`).join('')}
      </ul>
    </section>`;
}

function dayLabel(ts) {
  const k = dayKey(ts);
  const today = new Date();
  if (k === dayKey(today)) return 'Today';
  today.setDate(today.getDate() - 1);
  if (k === dayKey(today)) return 'Yesterday';
  return new Date(ts).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

export function renderLogbook(el, sessions) {
  if (!sessions.length) {
    el.innerHTML = `
      <div class="empty">
        <div class="empty-orb"></div>
        <h3>Your logbook is empty</h3>
        <p>Each session you finish is written here with the fish it hatched. It's a diary of your work you'll actually want to scroll through.</p>
      </div>`;
    return;
  }
  const groups = new Map();
  for (const s of [...sessions].reverse()) {
    const label = dayLabel(s.endedAt);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(s);
  }
  const time = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  let html = '';
  for (const [label, list] of groups) {
    const mins = list.filter((s) => s.status === 'hatched' && !s.demo).reduce((a, s) => a + s.minutes, 0);
    html += `<h5 class="day">${label}<span>${mins ? fmtDuration(mins) : ''}</span></h5><ul class="log">`;
    for (const s of list) {
      const tag = TAGS[s.tag] || TAGS.life;
      if (s.status === 'hatched') {
        const sp = speciesById(s.species);
        html += `
          <li class="log-item">
            <canvas data-fish="${s.id}" width="72" height="48" aria-hidden="true"></canvas>
            <div class="log-main">
              <b>${escapeHtml(s.name)}</b>
              <p>${escapeHtml(s.intent)}</p>
              <small><span class="tagdot" style="--h:${tag.hue}"></span>${tag.label} · ${sp.name} · ${fmtDuration(s.minutes)} · ${time(s.endedAt)}</small>
              <div class="mini-badges">
                ${s.pure ? '<span class="badge gold">✦ pure focus</span>' : `<span class="badge">${s.distractions} ripple${s.distractions === 1 ? '' : 's'}</span>`}
                ${s.rare ? '<span class="badge rare">aurora</span>' : ''}
                ${s.demo ? '<span class="badge">demo</span>' : ''}
              </div>
            </div>
            <button class="btn tiny" data-locate="${s.id}" title="Find in tank">Find</button>
          </li>`;
      } else {
        html += `
          <li class="log-item released">
            <div class="egg-icon" aria-hidden="true"></div>
            <div class="log-main">
              <b>Egg released</b>
              <p>${escapeHtml(s.intent)}</p>
              <small><span class="tagdot" style="--h:${tag.hue}"></span>${tag.label} · stopped after ${fmtDuration(s.minutes)} · ${time(s.endedAt)}</small>
            </div>
          </li>`;
      }
    }
    html += '</ul>';
  }
  el.innerHTML = html;
  const byId = new Map(sessions.map((s) => [s.id, s]));
  paintAll(el, (id) => byId.get(id));
}

export function renderFishdex(el, sessions) {
  const hatched = sessions.filter((s) => s.status === 'hatched');
  const counts = new Map();
  for (const s of hatched) counts.set(s.species, (counts.get(s.species) || 0) + 1);
  const found = SPECIES.filter((sp) => counts.get(sp.id)).length;
  const rare = hatched.filter((s) => s.rare).length;
  const pure = hatched.filter((s) => s.pure).length;
  const demoRecs = new Map();

  const cards = SPECIES.map((sp, i) => {
    const n = counts.get(sp.id) || 0;
    const id = `dex-${sp.id}`;
    demoRecs.set(id, { id, seed: 4242 + i * 97, tag: ['study', 'code', 'create', 'read', 'work'][i % 5], species: sp.id });
    return `
      <li class="dex ${n ? '' : 'locked'}">
        <canvas data-fish="${id}" data-locked="${n ? 0 : 1}" width="160" height="96" aria-hidden="true"></canvas>
        <div>
          <b>${n ? sp.name : '???'}</b>
          <small>${sp.min ? `Focus ${sp.min}+ min` : 'Any session'}${n ? ` · <span class="count">×${n}</span>` : ''}</small>
          <p>${n ? sp.blurb : 'Not discovered yet. Hold your focus longer to find it.'}</p>
        </div>
      </li>`;
  }).join('');

  const auroraId = 'dex-aurora';
  const haloId = 'dex-halo';
  demoRecs.set(auroraId, { id: auroraId, seed: 9001, tag: 'create', species: 'tetra', rare: true });
  demoRecs.set(haloId, { id: haloId, seed: 77, tag: 'read', species: 'angel', pure: true });

  el.innerHTML = `
    <div class="dex-progress">
      <div><b>${found}</b>/<span>${SPECIES.length}</span> species discovered</div>
      <div class="bar"><i style="--v:${found / SPECIES.length}"></i></div>
    </div>
    <ul class="dexgrid">${cards}</ul>
    <h5 class="day">Special traits</h5>
    <ul class="dexgrid">
      <li class="dex ${rare ? '' : 'locked'}">
        <canvas data-fish="${auroraId}" data-locked="${rare ? 0 : 1}" width="160" height="96" aria-hidden="true"></canvas>
        <div><b>Aurora variant</b><small>${Math.round(8)}% chance on any hatch${rare ? ` · <span class="count">×${rare}</span>` : ''}</small>
        <p>Its colours shift endlessly. Pure luck. Keep hatching.</p></div>
      </li>
      <li class="dex ${pure ? '' : 'locked'}">
        <canvas data-fish="${haloId}" data-locked="${pure ? 0 : 1}" width="160" height="96" aria-hidden="true"></canvas>
        <div><b>Golden halo</b><small>Never leave the tab${pure ? ` · <span class="count">×${pure}</span>` : ''}</small>
        <p>Given to fish whose whole session had zero distractions.</p></div>
      </li>
    </ul>`;
  paintAll(el, (id) => demoRecs.get(id));
}
