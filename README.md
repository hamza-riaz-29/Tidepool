# 🐠 Tidepool: grow an ocean with your focus

> A focus timer where every session you finish hatches a unique, procedurally generated fish.
> Stay on the tab and your reef grows. Wander off and your egg gets chilly.

![Tidepool desktop](docs/screenshot-desktop.jpg)

**Live demo:** tidepool-lime.vercel.app / [GitHub Pages URL here_](https://github.com/hamza-riaz-29/Tidepool)
**Youtube Video Link:** https://youtu.be/vcKPHMW0_kg?si=ryap3qZoUljhomj0
**Challenge:** Aenox Solo Sprint #01: Ship Anything in 24 Hours

---

## The problem

Students and developers lose hours to "just checking one thing": a new tab, a phone notification, a quick scroll. Pomodoro timers help, but they're **abstract and forgettable**. A countdown hits zero and nothing remains. There's no reward for sticking with it and no honest record of when you drifted.

## The solution

Tidepool turns focus into something you can **see growing**:

| You do | Tidepool does |
|---|---|
| Name a task, pick 15–90 min | Lays a glowing egg in your tank |
| Keep working | The egg grows and the embryo inside starts wiggling |
| Switch tabs for more than 4 seconds | The egg gets chilly and a **ripple** (distraction) is logged |
| Finish the session | 🎉 A one-of-a-kind fish hatches and joins your reef forever |
| Give up | The egg is **released** and logged, so your follow-through stats stay honest |

After a few days your aquarium becomes a **living diary of your work**. Tap any fish to see what you accomplished when it was born.

## Features

- 🐟 **Procedural fish.** Each one is drawn from a random seed in Canvas 2D: body shape, colours, patterns, fins and a generated name. No two are alike.
- 🧬 **5 species tied to focus length.** Glass Minnow (15m), Neon Tetra (25m), Veil Angelfish (45m), Lantern Koi (60m) and the legendary Moon Manta (90m).
- ✨ **Special traits.** A **golden halo** for sessions with zero tab-switches, and an 8% chance of a colour-shifting **Aurora** variant.
- 🥚 **Live egg.** The egg grows with progress, dims when paused, and frosts over when you leave the tab.
- 🌊 **Honest distraction tracking** using the Page Visibility API, with a 4-second grace period.
- 🍤 **Interactive tank.** Tap the water to drop food and the fish race for it. Tap a fish to open its profile card.
- 📊 **Insights.** Total focus, current and best streak, focus purity %, follow-through %, a 15-week activity heatmap, your **golden hour** of the day, and time per tag.
- 📖 **Logbook.** Every session grouped by day with fish thumbnails. "Find" swims that fish to the centre of the tank.
- 📚 **Fishdex.** A collection to complete, with locked silhouettes for species you haven't found yet.
- ☕ **Guided breaks** with a 4-in / 6-out breathing bubble.
- 🎧 **Generative soundscape.** Brown-noise ocean swell and pentatonic chimes, all synthesized live with the Web Audio API (no audio files).
- 🌅 **Day/night water.** The tank colour follows your local time.
- 💾 **Local-first and private.** No account, no server, no tracking. Export and import JSON backups.
- 📱 **Installable PWA** that works offline, is responsive from phone to desktop, and respects `prefers-reduced-motion`.
- ⌨️ **Keyboard shortcuts:** `Space` start/pause · `F` feed · `S` sound · `I`/`L`/`D` panels · `Esc` close.
- 🔄 **Survives reloads.** A running session resumes after a refresh. If it finished while the tab was closed, the fish hatches on your return.

## Screenshots

| Focus session | Insights | Fishdex |
|---|---|---|
| ![Focus](docs/screenshot-focus.jpg) | ![Insights](docs/screenshot-insights.jpg) | ![Fishdex](docs/screenshot-fishdex.jpg) |

| Fish profile | Mobile |
|---|---|
| ![Fish card](docs/screenshot-fishcard.jpg) | <img src="docs/screenshot-mobile.jpg" width="260"> |

## Tech stack

Deliberately **zero dependencies and zero build step**, so there is nothing to install and it loads instantly.

- **HTML5 + modern CSS:** glassmorphism with `backdrop-filter`, CSS grid, custom properties, `<dialog>`
- **Vanilla JavaScript (ES modules)**
- **Canvas 2D** for the aquarium, fish rendering, particles and the procedural plants
- **Web Audio API** for the generative ambient sound and sound effects
- **Page Visibility API** for distraction detection
- **Notifications API** (optional) for hatch alerts
- **Service Worker + Web App Manifest** for offline use and installability
- **localStorage** for persistence

## Project structure

```
tidepool/
├── index.html            # App shell, views, dialogs, SVG icon sprite
├── css/style.css         # Design system + responsive layout
├── js/
│   ├── main.js           # App controller: session state machine, UI wiring, shortcuts
│   ├── aquarium.js       # Tank simulation and rendering (water, plants, bubbles, egg, food)
│   ├── fish.js           # Procedural fish traits, drawing, and the swimming AI
│   ├── species.js        # Species, tags, name generator
│   ├── stats.js          # Streaks, purity, heatmap and golden-hour calculations
│   ├── panels.js         # Insights / Logbook / Fishdex renderers
│   ├── audio.js          # Web Audio soundscape
│   ├── store.js          # localStorage persistence, import/export
│   └── util.js           # Seeded PRNG + formatting helpers
├── sw.js                 # Offline cache
├── manifest.webmanifest
└── assets/icon.svg
```

## Run it locally

ES modules need to be served over HTTP (opening the file directly won't work):

```bash
git clone https://github.com/<you>/tidepool.git
cd tidepool
python3 -m http.server 8000     # or: npx serve .
# open http://localhost:8000
```

> 💡 Judging quickly? Click **"Try a 10-second demo hatch"** on the start card.

## Deploy

It's a static site, so it deploys anywhere:

- **Vercel:** import the repo, set framework to "Other", leave the build command empty, set the output directory to `.`
- **Netlify:** drag and drop the folder, or connect the repo (no build command)
- **GitHub Pages:** Settings → Pages → Deploy from branch → `main` / root

## How it works (the interesting bits)

- **Deterministic fish.** Each session stores a random `seed`. A Mulberry32 PRNG turns it into hue, size, pattern and tail spread, so the same seed always grows the same fish, in the tank and in every thumbnail.
- **Timer accuracy.** Time is computed from timestamps (`elapsed + now - runningSince`), not by counting ticks. Background-tab throttling and page reloads can't drift it.
- **Swimming AI.** Fish steer toward wander targets with smoothed velocity, chase the nearest food pellet within range, and flip direction by easing their x-scale through zero, which looks like a natural turn.
- **Rendering performance.** Static layers (gradient, ridges, sand, rocks) are pre-rendered once to an offscreen canvas. Only living things are redrawn each frame, and the loop pauses when the tab is hidden.

## Roadmap

- Optional cloud sync and shared "campus reefs" with friends
- More species and seasonal events
- Task lists with per-task fish families

## License

MIT © 2026
