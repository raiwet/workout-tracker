// The Workout Tracker's tests
import fs from 'node:fs/promises';
import { test, expect, trackerTests, stored, sheet, connect } from './.site/tests/kit/common.mjs';

async function add(page, note) {
	await page.click('label:has(input[value="log"])');
	await page.selectOption('#exercise', { label: 'Bench press' });
	const boxes = page.locator('#sets .set input:visible');
	await boxes.first().fill('40');
	await boxes.nth(1).fill('8');
	await page.fill('#notes', note);
	await page.click('#save');
	await expect(page.locator('#toast-text')).toBeVisible();
}
const notes = async page => Object.values((await stored(page, 'workout-tracker'))?.entries || {}).map(e => e.notes);

trackerTests({ name: 'Workout Tracker', store: 'workout-tracker', backup: 'safety', add, labels: notes });

test('deleting an exercise asks first, and can be undone', async ({ page }) => {
	const names = async () => page.locator('#exercise-list .exercise-name').allTextContents();
	await page.goto('./');
	await page.click('#open-settings');
	const before = await names();
	await page.locator('#exercise-list button[aria-label^="Delete "]').first().click();
	await page.click('#ask-yes');
	await expect.poll(names).toHaveLength(before.length - 1);
	await page.click('#toast-undo');
	await expect.poll(names).toEqual(before);
});

// ── The master list: descriptions, muscles and modifiers ──

const list = (page, make, ...args) => page.evaluate(([make, args]) => (0, eval)(make)(...args), [String(make), args]);
const modify = async (page, ...names) => {
	if (!await page.locator('#modifiers').evaluate(details => details.open)) await page.click('#modifiers summary');
	for (const name of names) await page.click(`#modifier-groups label:has(input[value="${name}"])`);
};
const log = async (page, exercise, weight, date, ...modifiers) => {
	await page.click('label:has(input[value="log"])');
	await page.fill('#date', date);
	await page.selectOption('#exercise', { label: exercise });
	await modify(page, ...modifiers);
	await page.locator('#sets .set input').first().fill(String(weight));
	await page.locator('#sets .set input').nth(1).fill('8');
	await page.click('#save');
	await expect(page.locator('#entry-form')).toBeHidden();
};

test('every exercise in the master list is complete, and every starter is in it', async ({ page }) => {
	await page.goto('./');
	expect(await list(page, () => {
		const problems = [], { EXERCISES, MODIFIERS, MUSCLES, muscles, list, find } = MasterList;
		for (const e of EXERCISES) {
			if (!e.how || !e.main) problems.push(`${e.name}: no description or muscles`);
			for (const name of [...list(e.fits), ...Object.keys(e.with || {})]) if (!MODIFIERS.some(m => m.name === name)) problems.push(`${e.name}: no modifier called ${name}`);
			for (const name of Object.keys(e.with || {})) if (!list(e.fits).includes(name)) problems.push(`${e.name}: ${name} isn't offered`);
			for (const text of [e.main, e.helps, ...Object.values(e.with || {}).flatMap(w => [w.main, w.helps, w.drop])]) for (const m of muscles(text)) if (!MUSCLES[m]) problems.push(`${e.name}: no muscle called ${m}`);
			for (const name of [e.name, ...list(e.also)]) if ((find(name.split(':')[0]) || {}).exercise !== e) problems.push(`${name}: two exercises go by this`);
		}
		for (const s of Workouts.STARTERS) if (!find(s.name)) problems.push(`${s.name}: a starter that isn't in the list`);
		// Every muscle is on the drawing
		const drawn = new Set(['front', 'back'].flatMap(view => [...Body.draw(view, [], []).querySelectorAll('.muscle')].map(g => g.dataset.muscle)));
		for (const m of Object.keys(MUSCLES)) if (!drawn.has(m)) problems.push(`${m}: not on the drawing`);
		return problems;
	})).toEqual([]);
});

// The muscles, against a public domain list made by other people (github.com/yuhonas/free-exercise-db)
test('its muscles agree with a published list', async ({ page }) => {
	await page.goto('./');
	const published = JSON.parse(await fs.readFile('files/free-exercise-db.json', 'utf8'));
	const differs = await list(page, published => {
		const SAME = { chest: ['upper chest', 'lower chest'], shoulders: ['front shoulders', 'side shoulders', 'rear shoulders'], 'middle back': ['upper back'], quadriceps: ['quads'], abdominals: ['abs', 'obliques'], adductors: ['inner thighs'], abductors: ['side glutes'] };
		return Object.entries(published).filter(([name, { main }]) => {
			const [exercise, modifier] = name.split('+'), mine = MasterList.about(exercise, modifier ? [modifier] : []).main;
			return main.some(m => !(SAME[m] || [m]).some(part => mine.includes(part)));
		}).map(([name]) => name);
	}, published);
	// Differs on purpose: that list puts the quads first in these; this one has them helping
	expect(differs).toEqual(['Deadlifts', 'Mountain climbers', 'Skipping rope']);
});

test('names match however they\u2019re written, and never by a guess', async ({ page }) => {
	await page.goto('./');
	const expected = {
		'push ups': 'Push-ups', 'DB Bench Press': 'Dumbbell bench press', 'Incline bench': 'Incline bench press', 'Hammer curls': 'Neutral-grip bicep curls', 'reverse curls': 'Overhand bicep curls',
		'Bulgarian split squat': 'Back-foot-raised split squats', 'Sumo deadlift': 'Wide-stance deadlifts', 'Single-leg RDL': 'One-leg Romanian deadlifts', 'Side raise': 'Lateral raise', 'Smith machine squat': 'Smith machine squats',
		'Reverse crunch': null, 'Press': null, 'Leg day': null, 'Bench press for Sam': null, '': null,
	};
	expect(await list(page, names => Object.fromEntries(names.map(name => { const m = MasterList.find(name); return [name, m && MasterList.fullName(m.exercise.name, m.modifiers)]; })), Object.keys(expected))).toEqual(expected);
});

test('the (i) shows how to do it and the muscles, changed by the modifiers', async ({ page }) => {
	await page.goto('./');
	await expect(page.locator('#open-exercise-guide')).toBeHidden();
	await page.selectOption('#exercise', { label: 'Bench press' });
	await page.click('#open-exercise-guide');
	await expect(page.locator('#exercise-guide-title')).toHaveText('Bench press');
	await expect(page.locator('#main-muscles')).toHaveText('Chest');
	await expect(page.locator('#modifier-notes')).toBeHidden();
	await expect(page.locator('#body-front .main-muscle')).toHaveCount(2);  // upper and lower chest
	await page.click('#exercise-guide [data-close]');
	await modify(page, 'Incline', 'Dumbbell');
	await page.click('#open-exercise-guide');
	await expect(page.locator('#exercise-guide-title')).toHaveText('Incline dumbbell bench press');
	await expect(page.locator('#main-muscles')).toHaveText('Upper chest, front shoulders');
	await expect(page.locator('#helping-muscles')).toContainText('Lower chest');
	await expect(page.locator('#modifier-notes-list dt')).toHaveText(['Dumbbell', 'Incline']);
	await page.click('#exercise-guide [data-close]');
	// From the list in Settings too
	await page.click('#open-settings');
	await page.click('#exercise-list [aria-label="About Plank"]');
	await expect(page.locator('#exercise-guide-title')).toHaveText('Plank');
});

test('an exercise that isn\u2019t in the list has no (i), but can have modifiers', async ({ page }) => {
	await page.goto('./');
	await page.click('#open-settings');
	await page.click('#add-exercise');
	await page.fill('#new-name', 'Zorbo lift');
	await expect(page.locator('#new-match')).toBeHidden();
	await page.click('#new-modifiers summary');
	for (const name of ['Cable', 'One arm']) await page.click(`#new-modifier-groups label:has(input[value="${name}"])`);
	await page.click('#new-save');
	await expect(page.locator('#exercise-list [aria-label="Edit Zorbo lift"]')).toBeVisible();
	await expect(page.locator('#exercise-list [aria-label="About Zorbo lift"]')).toHaveCount(0);
	await page.click('#settings [data-close]');
	await page.selectOption('#exercise', { label: 'Zorbo lift' });
	await expect(page.locator('#open-exercise-guide')).toBeHidden();
	await modify(page, 'Cable', 'One arm');
	await expect(page.locator('#modifiers-picked')).toHaveText('One-arm, cable');
	await expect(page.locator('#modifier-groups input')).toHaveCount(2);  // only the ones ticked for it
});

test('adding one you have already suggests a modifier instead', async ({ page }) => {
	await page.goto('./');
	await page.click('#open-settings');
	await page.click('#add-exercise');
	await page.fill('#new-name', 'Incline dumbbell bench press');
	await expect(page.locator('#new-match')).toContainText('You could log this as Bench press with the incline, dumbbell modifiers instead');
	await page.fill('#new-name', 'Side plank');
	await expect(page.locator('#new-match')).toContainText('In the list');
	await expect(page.locator('[name=new-type][value=Bodyweight]')).toBeChecked();
});

test('modifiers: one from each group, off with a second tap, and remembered', async ({ page }) => {
	await page.goto('./');
	await log(page, 'Bench press', 40, '2026-12-01');
	await log(page, 'Bench press', 18, '2026-12-03', 'Dumbbell', 'Incline');
	await page.fill('#date', '2026-12-05');
	await page.selectOption('#exercise', { label: 'Bench press' });
	const weight = page.locator('#sets .set input').first();
	await expect(page.locator('#modifiers-picked')).toHaveText('Incline, dumbbell');  // as last time
	await expect(weight).toHaveValue('18');
	await modify(page, 'Dumbbell', 'Incline');  // both off
	await expect(page.locator('#modifiers-picked')).toHaveText('none');
	await expect(weight).toHaveValue('40');  // what you last did with none
	await modify(page, 'Barbell', 'Machine');  // one from a group at a time
	await expect(page.locator('#modifiers-picked')).toHaveText('Machine');
	await expect(weight).toHaveValue('');
	await expect(page.locator('#last-time')).toContainText('First time with these modifiers');
	await weight.fill('24');  // once you've typed something, changing modifiers leaves it alone
	await modify(page, 'Dumbbell', 'Incline');
	await expect(weight).toHaveValue('24');
	await expect(page.locator('#last-time')).toContainText('at 18 kg');
});

test('history has the full name, and progress keeps each version apart', async ({ page }) => {
	await page.goto('./');
	await log(page, 'Bench press', 40, '2026-12-01');
	await log(page, 'Bench press', 42.5, '2026-12-02');
	await log(page, 'Bench press', 18, '2026-12-03', 'Dumbbell', 'Incline');
	await page.click('label:has(input[value="history"])');
	await expect(page.locator('#history .entry b')).toHaveText(['Incline dumbbell bench press', 'Bench press', 'Bench press']);
	await page.click('label:has(input[value="progress"])');
	await expect(page.locator('#progress-version label')).toHaveText(['Incline, dumbbell', 'No modifiers']);
	await expect(page.locator('#chart circle')).toHaveCount(1);  // the last used
	await page.click('#progress-version label:has-text("No modifiers")');
	await expect(page.locator('#chart circle')).toHaveCount(2);
	await page.click('#progress-version label:has-text("No modifiers")');  // none picked: all together
	await expect(page.locator('#chart circle')).toHaveCount(3);
	// Editing one to take its modifiers off
	await page.click('label:has(input[value="history"])');
	await page.click('#history [aria-label="Edit Incline dumbbell bench press"]');
	await modify(page, 'Dumbbell', 'Incline');
	await page.click('#save');
	await page.click('label:has(input[value="history"])');
	await expect(page.locator('#history .entry b')).toHaveText(['Bench press', 'Bench press', 'Bench press']);
});

test('modifiers reach the Sheet and a second device, and an older Sheet gains the column', async ({ page, device }) => {
	await sheet.reset();
	const key = await sheet.key();
	// A Sheet from before there were modifiers
	const headers = ['Entry ID', 'Date', 'Exercise', 'Type', 'Set', 'Weight', 'Unit', 'Weight (kg)', 'Reps', 'Hold (sec)', 'Time (min)', 'Distance', 'Distance unit', 'Intensity', 'Notes', 'Logged'];
	await fetch('http://localhost:8171/', { method: 'POST', body: JSON.stringify({ key, ops: [{ action: 'save', table: 'Sets', headers, formats: headers.map(() => '@'), rows: [['old1', '2026-11-01', 'Bench press', 'Weights', 1, 50, 'lb', 22.68, 10, '', '', '', '', '', 'From before', '2026-11-01T12:00:00Z']] }], pull: [] }) });
	await page.goto('./');
	await connect(page, key);
	await log(page, 'Bench press', 18, '2026-12-03', 'Dumbbell', 'Incline');
	await expect.poll(async () => JSON.stringify(await sheet.dump()), { timeout: 15000 }).toContain('Dumbbell, Incline');
	const other = await device();
	await other.goto('./');
	await connect(other, key);
	const entries = Object.values((await stored(other, 'workout-tracker')).entries).sort((a, b) => a.date.localeCompare(b.date));
	expect(entries.map(e => [e.exercise, e.modifiers, e.type, e.sets[0].weight, e.sets[0].unit, e.sets[0].reps, e.notes])).toEqual([
		['Bench press', [], 'Weights', 50, 'lb', 10, 'From before'],
		['Bench press', ['Dumbbell', 'Incline'], 'Weights', 18, 'lb', 8, ''],  // in the unit used for it before
	]);
});

test('workouts saved on this device before there were modifiers still work', async ({ page }) => {
	await page.goto('./');
	await page.evaluate(() => {
		const data = JSON.parse(localStorage.getItem('workout-tracker')) || { exercises: [{ name: 'Bench press', type: 'Weights', unit: '', video: '' }], queue: [], lastSync: 0 };
		data.entries = { old1: { id: 'old1', date: '2026-11-01', exercise: 'Bench press', type: 'Weights', notes: 'From before', logged: '2026-11-01T12:00:00Z', sets: [{ weight: 40, unit: 'kg', reps: 10 }] } };
		localStorage.setItem('workout-tracker', JSON.stringify(data));
	});
	await page.reload();
	await page.selectOption('#exercise', { label: 'Bench press' });
	await expect(page.locator('#last-time')).toContainText('1 × 10 at 40 kg');
	await page.click('label:has(input[value="history"])');
	await page.click('#history [aria-label="Edit Bench press"]');
	await modify(page, 'Barbell');
	await page.click('#save');
	await page.click('label:has(input[value="history"])');
	await expect(page.locator('#history .entry b')).toHaveText(['Barbell bench press']);
	await page.click('label:has(input[value="progress"])');
	await expect(page.locator('#chart circle')).toHaveCount(1);
});

test('on a phone, the (i) and the modifiers fit', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 740 });
	await page.goto('./');
	await page.selectOption('#exercise', { label: 'Bench press' });
	await modify(page, 'Dumbbell', 'Incline');
	const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
	expect(await wide()).toBeLessThanOrEqual(0);
	await page.click('#open-exercise-guide');
	expect(await page.locator('#exercise-guide .dialog-body').evaluate(body => body.scrollWidth - body.clientWidth)).toBeLessThanOrEqual(1);
	// Both views and what the colours mean are in sight without scrolling
	await expect(page.locator('#main-muscles')).toBeInViewport();
});

test('only modifiers that suit the exercise and its equipment are offered', async ({ page }) => {
	await page.goto('./');
	const offered = () => page.locator('#modifier-groups input').evaluateAll(all => all.map(input => input.value));
	await page.selectOption('#exercise', { label: 'Lateral raise' });
	expect(await offered()).toEqual(['Dumbbell', 'Cable', 'Machine', 'Band', 'Seated', 'One arm', 'Paused', 'Slow']);
	await page.selectOption('#exercise', { label: 'Bench press' });
	await modify(page, 'One arm', 'Barbell');  // two hands on a bar, so not one arm
	await expect(page.locator('#modifiers-picked')).toHaveText('Barbell');
	expect(await offered()).not.toContain('One arm');
	await modify(page, 'Dumbbell');
	expect(await offered()).toContain('One arm');
	expect(await offered()).not.toContain('Wide grip');
	await page.selectOption('#exercise', { label: 'Yoga' });
	await expect(page.locator('#modifiers')).toBeHidden();
});

test('a variation can be merged into the main exercise with its history, and undone', async ({ page }) => {
	await page.goto('./');
	await page.click('#open-settings');
	await page.click('#add-exercise');
	await page.fill('#new-name', 'Incline DB bench press');
	await page.fill('#new-video', 'https://youtube.com/shorts/abc');
	await page.click('#new-save');
	await page.click('#settings [data-close]');
	await log(page, 'Incline DB bench press', 18, '2026-12-03', 'Slow');
	await log(page, 'Bench press', 40, '2026-12-01');
	const now = async () => { const data = await stored(page, 'workout-tracker'); return [Object.values(data.entries).map(e => [e.date, e.exercise, e.modifiers.join()]).sort(), data.exercises.map(e => e.name).filter(name => /bench/i.test(name)).sort()]; };
	const before = await now();
	await page.click('#open-settings');
	await expect(page.locator('#merge-list .exercise-name')).toHaveText([/^Incline DB bench press.*Bench press, incline, dumbbell.*1 workout$/, /^Side raise.*Lateral raise.*0 workouts$/]);
	await page.click('[aria-label="Merge Incline DB bench press into Bench press"]');
	await page.click('#ask-yes');
	expect(await now()).toEqual([[['2026-12-01', 'Bench press', ''], ['2026-12-03', 'Bench press', 'Dumbbell,Incline,Slow']], ['Bench press']]);
	expect((await stored(page, 'workout-tracker')).exercises.find(e => e.name === 'Bench press').video).toContain('shorts/abc');
	await page.click('#toast-undo');
	expect(await now()).toEqual(before);
	expect((await stored(page, 'workout-tracker')).exercises.find(e => e.name === 'Bench press').video).toBe('');
});

test('a merge reaches the Sheet, and so do the modifiers ticked for your own exercise', async ({ page, device }) => {
	await sheet.reset();
	const key = await sheet.key();
	await page.goto('./');
	await connect(page, key);
	await log(page, 'Side raise', 6, '2026-12-03');
	await page.click('#open-settings');
	await page.click('#add-exercise');
	await page.fill('#new-name', 'Zorbo lift');
	await page.click('#new-modifiers summary');
	await page.click('#new-modifier-groups label:has(input[value="Cable"])');
	await page.click('#new-save');
	await page.click('[aria-label="Merge Side raise into Lateral raise"]');
	await page.click('#ask-yes');
	await expect(page.locator('#merges')).toBeHidden();
	await expect.poll(async () => (await stored(page, 'workout-tracker')).queue.length, { timeout: 15000 }).toBe(0);
	const other = await device();
	await other.goto('./');
	await connect(other, key);
	const data = await stored(other, 'workout-tracker');
	expect(Object.values(data.entries).map(e => e.exercise)).toEqual(['Lateral raise']);
	expect(data.exercises.some(e => e.name === 'Side raise')).toBe(false);
	expect(data.exercises.find(e => e.name === 'Zorbo lift').fits).toEqual(['Cable']);
});
