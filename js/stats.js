// Turns the raw session log into the numbers shown in Insights.
import { dayKey } from './util.js';
import { TAGS } from './species.js';

export function computeStats(sessions, now = Date.now()) {
  const hatched = sessions.filter((s) => s.status === 'hatched' && !s.demo);
  const released = sessions.filter((s) => s.status === 'released');

  const byDay = new Map();
  for (const s of hatched) {
    const k = dayKey(s.endedAt);
    byDay.set(k, (byDay.get(k) || 0) + s.minutes);
  }

  const totalMin = hatched.reduce((a, s) => a + s.minutes, 0);
  const todayMin = byDay.get(dayKey(now)) || 0;

  // Current streak: today counts if you focused, otherwise it may still continue from yesterday.
  let streak = 0;
  const d = new Date(now);
  d.setHours(12, 0, 0, 0);
  if (!byDay.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (byDay.has(dayKey(d))) { streak++; d.setDate(d.getDate() - 1); }

  let best = 0, run = 0, prev = null;
  for (const k of [...byDay.keys()].sort()) {
    const day = new Date(`${k}T12:00:00`);
    run = prev && Math.round((day - prev) / 864e5) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }

  const pure = hatched.filter((s) => !s.distractions).length;
  const hours = Array(24).fill(0);
  for (const s of hatched) hours[new Date(s.startedAt).getHours()] += s.minutes;
  const peak = Math.max(...hours);
  const goldenHour = peak > 0 ? hours.indexOf(peak) : null;

  const tags = Object.entries(TAGS)
    .map(([k, t]) => ({ key: k, label: t.label, hue: t.hue, min: hatched.filter((s) => s.tag === k).reduce((a, s) => a + s.minutes, 0) }))
    .filter((t) => t.min > 0)
    .sort((a, b) => b.min - a.min);

  return {
    hatched, released, byDay, totalMin, todayMin, streak, bestStreak: best,
    purity: hatched.length ? Math.round((pure / hatched.length) * 100) : 0,
    completion: hatched.length + released.length ? Math.round((hatched.length / (hatched.length + released.length)) * 100) : 0,
    avgMin: hatched.length ? totalMin / hatched.length : 0,
    distractions: hatched.reduce((a, s) => a + (s.distractions || 0), 0),
    hours, goldenHour, tags,
  };
}
