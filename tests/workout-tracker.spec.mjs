// The Workout Tracker's tests
import { test, expect, trackerTests, stored } from './.site/tests/kit/common.mjs';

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
