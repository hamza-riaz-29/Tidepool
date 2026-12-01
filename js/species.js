// Game data: tags (what you work on) and species (how long you focused).
import { mulberry32 } from './util.js';

export const TAGS = {
  study:  { label: 'Study',  hue: 205 },
  code:   { label: 'Code',   hue: 168 },
  create: { label: 'Create', hue: 325 },
  read:   { label: 'Read',   hue: 38 },
  work:   { label: 'Work',   hue: 262 },
  life:   { label: 'Life',   hue: 10 },
};

/** Longer sessions unlock bigger, rarer species. `min` = minimum planned minutes. */
export const SPECIES = [
  { id: 'minnow', name: 'Glass Minnow', min: 0,  size: 20, body: 0.36, fin: 0.45, tail: 0.32, speed: 1.45, pattern: 'none',
    blurb: 'Tiny and quick. Born from short, sharp bursts of focus.' },
  { id: 'tetra',  name: 'Neon Tetra',   min: 20, size: 27, body: 0.42, fin: 0.5,  tail: 0.34, speed: 1.15, pattern: 'stripe',
    blurb: 'The classic. One honest pomodoro, one glowing stripe.' },
  { id: 'angel',  name: 'Veil Angelfish', min: 35, size: 32, body: 0.95, fin: 1.05, tail: 0.42, speed: 0.8, pattern: 'bands', ventral: true,
    blurb: 'Tall, elegant, patient. Needs a proper deep-work block.' },
  { id: 'koi',    name: 'Lantern Koi',  min: 55, size: 50, body: 0.4,  fin: 0.4,  tail: 0.36, speed: 0.6, pattern: 'spots',
    blurb: 'Slow and wise. An hour of focus, painted in ink spots.' },
  { id: 'manta',  name: 'Moon Manta',   min: 90, size: 76, shape: 'manta', speed: 0.45,
    blurb: 'A legend of the deep. Only 90-minute marathons summon one.' },
];

export const DURATIONS = [15, 25, 45, 60, 90];
export const RARE_CHANCE = 0.08;

export function speciesFor(minutes) {
  let found = SPECIES[0];
  for (const sp of SPECIES) if (minutes >= sp.min) found = sp;
  return found;
}

export const speciesById = (id) => SPECIES.find((s) => s.id === id) || SPECIES[0];

const START = ['Bu', 'Pi', 'Mo', 'Lu', 'Ki', 'Zo', 'Fi', 'Ne', 'Ra', 'Su', 'Ta', 'Wi', 'Yu', 'Co', 'Da', 'Ma', 'Ollie', 'Pe', 'Sa', 'Ju'];
const END = ['bble', 'po', 'mi', 'na', 'ri', 'ko', 'lo', 'va', 'do', 'shi', 'ni', 'ro', 'zy', 'li', 'mbo', 'nk'];
const TITLES = ['the Brave', 'the Calm', 'of the Shallows', 'the Swift', 'the Wise', 'the Bright', 'the Diligent'];

export function fishName(seed) {
  const r = mulberry32(seed ^ 0x9e3779b9);
  const start = START[Math.floor(r() * START.length)];
  const end = start.length > 3 ? '' : END[Math.floor(r() * END.length)];
  const title = r() < 0.25 ? ' ' + TITLES[Math.floor(r() * TITLES.length)] : '';
  return start + end + title;
}
