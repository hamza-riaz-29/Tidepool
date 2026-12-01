// Local-first persistence. Everything stays in the browser; nothing is sent anywhere.
const KEY = 'tidepool.v1';

const DEFAULTS = () => ({
  version: 1,
  sessions: [],          // hatched + released sessions
  active: null,          // currently running focus/break (survives reloads)
  onboarded: false,
  settings: {
    focus: 25,
    breakMin: 5,
    tag: 'study',
    ambient: false,
    sfx: true,
    notify: false,
    volume: 0.6,
  },
});

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS();
    const data = JSON.parse(raw);
    const base = DEFAULTS();
    return { ...base, ...data, settings: { ...base.settings, ...(data.settings || {}) } };
  } catch {
    return DEFAULTS();
  }
}

export const store = {
  state: load(),

  save() {
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); } catch { /* storage full / private mode */ }
  },

  hatched() {
    return this.state.sessions.filter((s) => s.status === 'hatched');
  },

  findSession(id) {
    return this.state.sessions.find((s) => s.id === id);
  },

  export() {
    return JSON.stringify({ ...this.state, active: null, exportedAt: new Date().toISOString() }, null, 2);
  },

  import(json) {
    const data = JSON.parse(json);
    if (!data || !Array.isArray(data.sessions)) throw new Error('Not a Tidepool backup file');
    const valid = data.sessions.filter((s) => s && s.id && s.status && typeof s.minutes === 'number');
    const known = new Set(this.state.sessions.map((s) => s.id));
    const added = valid.filter((s) => !known.has(s.id));
    this.state.sessions.push(...added);
    this.state.sessions.sort((a, b) => a.endedAt - b.endedAt);
    this.save();
    return added.length;
  },

  reset() {
    const settings = this.state.settings;
    this.state = { ...DEFAULTS(), settings, onboarded: true };
    this.save();
  },
};
