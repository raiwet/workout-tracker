# Workout Tracker

Log weights, bodyweight, cardio and yoga, with modifiers (incline, dumbbell, one arm…), descriptions, pictures of the muscles worked, demo videos, history and progress charts. Saves on the device first, then to its own Google Sheet.

Live at **[raiwet.ca/workout-tracker](https://raiwet.ca/workout-tracker/)**, served by GitHub Pages from `docs/`.

## Before relying on it

- **It isn't training or medical advice.** See a doctor before starting something new if you have a condition or an injury.
- **The study findings are from summaries, and the rest is general training knowledge,** as set out below. Muscles worked vary with the person and how it's done.
- **The demo videos are other people's,** on other sites. They can change or go away.
- **A muscle picture shows which muscles, not how much.**
- **What's only on the device can be lost.** An iPhone's or iPad's browser can erase it after about a week without a visit, unless the tool's on the Home Screen, which keeps a separate copy of its own. Connect a Sheet, or save a backup.
- **Anyone with the Sheet's address and key, or its connection link, can read and change what's in it.** Treat them like a password.

## Files

| File | What it is |
| --- | --- |
| `docs/index.html` | The page |
| `docs/assets/css/style.css` | This tool's own styles |
| `docs/assets/js/exercises.js` | The master list: each exercise's description, muscles and modifiers. To add or change one, edit its line |
| `docs/assets/js/body.js` | Draws the body and colours in the muscles |
| `docs/assets/lib/body-highlighter/` | The shapes of the body (see below) |
| `docs/assets/js/workouts.js` | Workouts as data: Sheet rows, summaries and progress |
| `docs/assets/js/app.js` | The page itself |
| `docs/assets/svg/icon.svg`, `docs/assets/png/icon.png` | Its icon (the PNG is for home screens) |

## The master list

An exercise gets an (i) when its name matches one in `exercises.js`. Only whole names match, counting the other names listed there (`also`) and any modifiers in the name, so "Incline DB bench press" is found as Bench press with Incline and Dumbbell.

**Modifiers** are saved with each workout, in the Sheet's Modifiers column, as `Dumbbell, Incline`. Never rename one: past workouts use the name. Older Sheets gain the column the next time a workout is saved. Each exercise offers only the ones in its `fits`, less any the equipment rules out (`CLASHES`). An exercise that isn't in the list offers the ones ticked for it, kept in the Exercises tab's Modifiers column.

**Where the muscles come from:**

- **Main and helping muscles** were checked against [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain) for the 72 exercises and versions in `tests/files/free-exercise-db.json`; a test compares them. Three differ on purpose: deadlifts, mountain climbers and skipping rope list the quads as helping, not main.
- **Incline and decline bench press:** Rodríguez-Ridao and others (2020), and Coratella and others (2019).
- **Grip width on the bench press:** Lehman (2005): closer hands, more triceps and less chest.
- **Pullovers:** Marchetti and Uchida (2011): the chest works harder than the lats.
- **Curls with different grips:** Coratella and others (2023): palms up works the biceps most.
- **Wide-stance (sumo) deadlifts:** Escamilla and others (2002): more quads and shins, less calves.
- **Standing, seated and one-arm presses:** Saeterbakken and Fimland (2012): the middle works harder standing, and with one arm.

The study findings are from their published summaries, not the full papers. The rest, like what the other modifiers change, and the descriptions, are general training knowledge written for this tool.

## The drawing

The shapes are from [react-native-body-highlighter](https://github.com/HichamELBSI/react-native-body-highlighter) 3.2.0 by Hicham ELABBASSI (MIT; the licence is beside them), 43 KB. The library itself is for phone apps, so only its shapes are here, unchanged. `body.js` says which shape is which muscle, and splits the chest and shoulders into parts.

To update them, copy the paths from the package's `dist/assets/bodyFront.js` and `bodyBack.js`, and check the numbers in `body.js` still point to the right shapes.

## Shared files

It also loads files shared by all the tools from the main site (raiwet.github.io), by
dated release. This one uses **2026-12-25-2**:

- `/projects/assets/css/2026-12-25-2/tool.css` and `scroll.css`: the base look and scroll bars
- `/projects/assets/js/2026-12-25-2/look.js`: the site's look when opened from raiwet.ca
- `/projects/assets/js/2026-12-25-2/sheet-script.gs`: the script its Google Sheet runs

To move it to a newer release, change `2026-12-25-2` in `docs/index.html` and check the
tool still looks and works right. Details are in the main site's
`docs/projects/assets/js/README.md`.

Your data is saved in the browser on raiwet.ca, so it isn't affected by which repo
serves the page.

## Tests

The tests check that it opens without errors, saves on the device (in the browser's database), syncs to a Sheet and on to a second device, restores from a backup and an earlier copy, and works offline; and that the master list is complete, modifiers are saved and synced, and older workouts and Sheets still work. They run on GitHub after every push.

To run them on your own computer (needs Node):

```
cd tests
git clone https://github.com/raiwet/raiwet.github.io .site
npm ci
npx playwright install chromium
npx playwright test
```
