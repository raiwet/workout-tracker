(function () {
	const $ = id => document.getElementById(id);
	const STORE = 'workout-tracker';
	const today = () => new Date().toLocaleDateString('en-CA');  // 2026-12-17
	const niceDate = d => new Date(d + 'T12:00').toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: d.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
	const uuid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
	const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

	// ── What's kept on this device ───────────────
	// entries: every workout. queue: changes the Sheet hasn't got yet.

	let D;
	try { D = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}
	D = Object.assign({ entries: {}, exercises: W.STARTERS.slice(), queue: [], lastSync: 0 }, D || {});
	// What's saved has a version. When its shape changes, raise DATA_VERSION and upgrade older
	// data here, one version at a time (if (D.v < 2) { …; D.v = 2; }), so nothing saved is lost.
	const DATA_VERSION = 1;
	if (!(D.v >= 1)) D.v = 1;  // saved before versions were added
	if (D.v > DATA_VERSION) console.warn('Saved by a newer version of this tool; it may not all show here.');
	D.settings = Object.assign({ url: '', key: '', unit: 'kg', stepKg: 2.5, stepLb: 5 }, D.settings || {});
	// Bodyweight and Yoga came later: give an existing list the starters once. Not on a device that's
	// connected but hasn't synced yet, since its list is about to come from the Sheet.
	if (!D.settings.bodyweight) {
		if (!(D.settings.url && D.settings.key && !D.lastSync)) {
			const have = new Set(D.exercises.map(e => e.name.toLowerCase()));
			const add = W.BODYWEIGHT_STARTERS().concat([{ name: 'Yoga', type: 'Yoga', unit: '', video: '' }]).filter(e => !have.has(e.name.toLowerCase()));
			if (add.length && !D.exercises.some(e => e.type === 'Bodyweight' || e.type === 'Yoga')) {
				D.exercises.push(...add);
				D.queue.push({ type: 'exercises' });
			}
		}
		D.settings.bodyweight = 1;
	}
	// The Sheet address and key are this tracker's own; each tool has its own Sheet
	const keep = () => { try { localStorage.setItem(STORE, JSON.stringify(D)); } catch (e) { say('This device is out of room, so this wasn\u2019t saved.'); } };

	function queue(op) {
		// A newer change to the same thing replaces the older one
		D.queue = D.queue.filter(o => !(!o.id && o.type === op.type) && !(o.id && o.id === op.id));
		D.queue.push(op);
		keep();
	}

	// ── Syncing with the Sheet ───────────────────

	let syncing = false, again = false, problem = '';
	const connected = () => !!(D.settings.url && D.settings.key);

	// Your unit and weight steps go to the Sheet too, so every device has them
	const PREFS = 'Workout settings', PREF_NAMES = [['unit', 'Default unit'], ['stepKg', 'Weight step (kg)'], ['stepLb', 'Weight step (lb)']];
	function prefsFrom(table) {
		if (!table || !table.rows || !table.rows.length) return null;
		const got = {};
		for (const [name, value] of table.rows) {
			const k = (PREF_NAMES.find(p => p[1] === name) || [])[0];
			if (k === 'unit' && (value === 'kg' || value === 'lb')) got.unit = value;
			else if (k && W.num(value) > 0) got[k] = W.num(value);
		}
		return Object.keys(got).length ? got : null;
	}

	function toSheet(op) {
		const headers = cols => cols.map(c => c[0]), formats = cols => cols.map(c => c[1]);
		if (op.type === 'save') return D.entries[op.id] && { action: 'save', table: W.SETS, headers: headers(W.SET_COLUMNS), formats: formats(W.SET_COLUMNS), rows: W.rows(D.entries[op.id]) };
		if (op.type === 'delete') return { action: 'delete', table: W.SETS, id: 'Entry ID', ids: [op.id] };
		if (op.type === 'prefs') return { action: 'replace', table: PREFS, headers: ['Setting', 'Value'], formats: ['@', '@'], rows: PREF_NAMES.map(([k, name]) => [name, String(D.settings[k])]) };
		if (op.type === 'exercises') return { action: 'replace', table: W.EXERCISES, headers: headers(W.EXERCISE_COLUMNS), formats: formats(W.EXERCISE_COLUMNS), rows: D.exercises.map(e => [e.name, e.type, e.unit, e.video || '', e.about || '']) };
	}

	// Tells apart being offline from the Sheet not answering (a wrong address, or not shared with Anyone)
	const reach = (url, options) => fetch(url, options).catch(() => { throw new Error(navigator.onLine ? 'unreachable' : 'offline'); });
	async function sync() {
		if (!connected()) return showSync();
		if (syncing) { again = true; return; }
		syncing = true;
		problem = '';
		showSync();
		const sent = D.queue.slice();
		try {
			const answer = await reach(D.settings.url, {
				method: 'POST',  // sent as plain text, which Google's servers accept from any site
				body: JSON.stringify({ key: D.settings.key, ops: sent.map(toSheet).filter(Boolean), pull: [W.SETS, W.EXERCISES, PREFS] }),
			}).then(r => r.json());
			if (!answer.ok) throw new Error(answer.error === 'key' ? 'key' : 'sheet: ' + answer.error);
			D.queue = D.queue.filter(op => !sent.includes(op));
			// What the Sheet has, with any changes made while this was happening on top
			const fresh = W.fromTable(answer.tables[W.SETS]);
			for (const op of D.queue) {
				if (op.type === 'save' && D.entries[op.id]) fresh[op.id] = D.entries[op.id];
				if (op.type === 'delete') delete fresh[op.id];
			}
			D.entries = fresh;
			const list = W.exercisesFrom(answer.tables[W.EXERCISES]);
			if (list.length && !D.queue.some(op => op.type === 'exercises')) D.exercises = list;
			else if (!list.length) { queue({ type: 'exercises' }); again = true; }
			const prefs = prefsFrom(answer.tables[PREFS]);
			if (prefs && !D.queue.some(op => op.type === 'prefs')) Object.assign(D.settings, prefs);
			else if (!prefs) { queue({ type: 'prefs' }); again = true; }
			D.lastSync = Date.now();
			keep();
			renderAll();
		} catch (err) {
			problem = err instanceof SyntaxError ? 'not data' : err.message || 'something went wrong';  // SyntaxError: a web page came back, not data
			if (!['key', 'offline', 'unreachable', 'not data'].includes(problem)) console.error(err);
		} finally {
			syncing = false;
			showSync();
			if (again) { again = false; sync(); }
		}
	}

	function showSync() {
		if (window.Safety) Safety.report({ connected: connected(), waiting: D.queue.length, problem, retry: sync });  // warns at the top if changes are stuck
		const waiting = D.queue.length, changes = waiting === 1 ? '1 change' : `${waiting} changes`;
		let text;
		if (!connected()) text = 'Saved on this device only. Turn on sync in Settings.';
		else if (syncing) text = 'Syncing…';
		else if (problem === 'key') text = 'Not syncing: the key is wrong. Check it in Settings.';
		else if (problem === 'not data') text = 'Not syncing: the address sent back a web page, not data. Check that it ends in /exec and the script is deployed with access for Anyone.';
		else if (problem === 'unreachable') text = 'Couldn\u2019t sync. Check the address in Settings, and that the script is deployed with access for Anyone.';
		else if (problem === 'offline') text = waiting ? `Offline. ${changes} will sync when you're back online.` : 'Offline. Showing what\u2019s on this device.';
		else if (problem) text = `Couldn't sync: ${problem}.`;
		else text = waiting ? `${changes} waiting to sync.` : 'Synced.';
		$('sync').textContent = text;
		showNudge();
	}

	// ── Views ────────────────────────────────────

	const view = () => document.querySelector('[name=view]:checked').value;
	function showView() {
		for (const v of ['log', 'history', 'progress']) $('view-' + v).hidden = view() !== v;
		if (view() === 'history') renderHistory();
		if (view() === 'progress') renderProgress();
	}
	document.querySelectorAll('[name=view]').forEach(r => r.addEventListener('change', showView));

	const exercise = name => D.exercises.find(e => e.name === name);
	const byName = (a, b) => a.name.localeCompare(b.name);
	function fillSelect(select, groups, first) {
		const was = select.value;
		select.replaceChildren(...(first ? [el('option', { value: '', textContent: first })] : []));
		for (const [label, names] of groups) {
			if (!names.length) continue;
			const g = el('optgroup', { label });
			names.forEach(n => g.append(el('option', { value: n, textContent: n })));
			select.append(g);
		}
		select.value = [...select.options].some(o => o.value === was) ? was : select.options[0] ? select.options[0].value : '';
	}

	// ── Log ──────────────────────────────────────

	let form = null;  // the workout being filled in
	let editing = null;

	function renderPicker() {
		const of = type => D.exercises.filter(e => e.type === type).sort(byName).map(e => e.name);
		fillSelect($('exercise'), W.BY_NAME.map(([type, label]) => [label, of(type)]).concat([['', ['New exercise…']]]), 'Pick an exercise');
		$('exercise').lastElementChild.lastElementChild.value = '+new';
		if (form && !exercise(form.exercise) && !editing) clearForm();
		else if (form) $('exercise').value = form.exercise;
	}

	// Starts a workout with your sets from last time
	function start(name, from) {
		const ex = exercise(name), type = from ? from.type : ex ? ex.type : 'Weights';
		const last = from || W.latest(D.entries, name, editing);
		const copy = s => ({ weight: s.weight, unit: s.unit, reps: s.reps, hold: s.hold === undefined ? '' : s.hold, duration: s.duration, intensity: s.intensity, distance: s.distance, distUnit: s.distUnit });
		// Editing shows every set. A new workout starts with one set, at the weight and reps you used last
		let sets = last && last.sets.length ? (from ? last.sets : last.sets.slice(-1)).map(copy) : [];
		if (type === 'Cardio') sets = [sets[0] || { duration: '', intensity: '', distance: '', distUnit: (ex && ex.unit) || 'km' }];
		if (type === 'Yoga') sets = [sets[0] || { duration: '' }];
		// Bodyweight: reps or seconds held, as the exercise is set up (or as it was logged, when editing)
		const secs = type === 'Bodyweight' && (from ? W.timed(from) : ex ? ex.unit === 'time' : last ? W.timed(last) : false);
		if (type === 'Bodyweight' && !sets.length) sets = [{ reps: '', hold: '' }];
		if (type === 'Weights' && !sets.length) sets = [{ weight: '', unit: (ex && ex.unit) || D.settings.unit, reps: '' }];
		form = { exercise: name, type, secs, sets, notes: from ? from.notes : '', unit: sets[0].unit || D.settings.unit, distUnit: sets[0].distUnit || 'km' };
		showVideo(ex);
		$('last').textContent = from ? '' : last ? `Last time, ${niceDate(last.date)}: ${W.summary(last)}` : 'First time logging this one.';
		renderForm();
	}

	function clearForm() {
		form = null;
		editing = null;
		$('exercise').value = '';
		$('last').textContent = '';
		showVideo(null);
		renderForm();
	}

	// The demo video for the exercise, if it has one: opens in the YouTube app, or a new tab
	function showVideo(ex) {
		$('ex-about').textContent = ex && ex.about ? ex.about : '';
		$('ex-about').hidden = !(ex && ex.about);
		const ok = !!(ex && /^https?:\/\//i.test(ex.video || ''));
		$('video').hidden = !ok;
		if (ok) { $('video').href = ex.video; $('video').setAttribute('aria-label', `Watch a demo of ${ex.name}`); }
	}

	const STEPS = { reps: 1, hold: 5, duration: 1, intensity: 1, distance: { km: 0.5, mi: 0.25, m: 50 } };
	function step(field) {
		if (field === 'weight') return +(form.unit === 'lb' ? D.settings.stepLb : D.settings.stepKg) || 1;
		return field === 'distance' ? STEPS.distance[form.distUnit] : STEPS[field];
	}

	// − input + , tied to a value in the form
	function stepper(box, field, read, write, id, label) {
		const input = el('input', { type: 'text', inputMode: field === 'reps' || field === 'intensity' || field === 'hold' ? 'numeric' : 'decimal', value: W.fmt(read()), autocomplete: 'off' });
		if (id) input.id = id;
		input.setAttribute('aria-label', label);
		const bump = sign => {
			const now = W.num(input.value), by = step(field);
			let next = now === '' ? (sign > 0 ? (field === 'intensity' ? 5 : by) : 0) : W.round(now + sign * by, 3);
			next = Math.max(field === 'intensity' ? 1 : 0, Math.min(field === 'intensity' ? 10 : Infinity, next));
			input.value = W.fmt(next);
			write(next);
		};
		const minus = el('button', { type: 'button', textContent: '−' }), plus = el('button', { type: 'button', textContent: '+' });
		minus.setAttribute('aria-label', 'Less ' + label);
		plus.setAttribute('aria-label', 'More ' + label);
		minus.addEventListener('click', () => bump(-1));
		plus.addEventListener('click', () => bump(1));
		input.addEventListener('input', () => write(W.num(input.value)));
		input.addEventListener('focus', () => input.select());
		box.replaceChildren(minus, input, plus);
	}

	function renderForm() {
		$('entry').hidden = !form;
		$('editing').hidden = !editing;
		$('delete').hidden = !editing;
		$('save').textContent = editing ? 'Save changes' : 'Save';
		if (!form) return renderDay();
		$('weights').hidden = form.type !== 'Weights';
		$('bodyweight').hidden = form.type !== 'Bodyweight';
		$('cardio').hidden = form.type !== 'Cardio';
		$('yoga').hidden = form.type !== 'Yoga';
		$('notes-label').textContent = form.type === 'Yoga' ? 'Moves and notes' : 'Notes';
		$('notes').placeholder = form.type === 'Yoga' ? 'Sun salutations, pigeon, downward dog…' : '';
		$('notes').value = form.notes;
		requestAnimationFrame(() => fit($('notes')));
		if (form.type === 'Weights') {
			document.querySelector(`[name=unit][value=${form.unit}]`).checked = true;
			$('weight-head').textContent = `Weight (${form.unit})`;
			$('sets').replaceChildren(...form.sets.map((s, i) => {
				const w = el('div', { className: 'stepper' }), r = el('div', { className: 'stepper' });
				stepper(w, 'weight', () => s.weight, v => { s.weight = v; }, null, `weight, set ${i + 1}`);
				stepper(r, 'reps', () => s.reps, v => { s.reps = v; }, null, `reps, set ${i + 1}`);
				const remove = el('button', { type: 'button', className: 'remove', textContent: '×' });
				remove.setAttribute('aria-label', `Remove set ${i + 1}`);
				remove.addEventListener('click', () => {
					if (form.sets.length > 1) form.sets.splice(i, 1); else Object.assign(s, { weight: '', reps: '' });
					renderForm();
				});
				return el('div', { className: 'set' }, el('span', { className: 'n muted', textContent: i + 1 }), w, r, remove);
			}));
		} else if (form.type === 'Bodyweight') {
			const field = form.secs ? 'hold' : 'reps', what = form.secs ? 'seconds' : 'reps';
			$('bw-head').textContent = form.secs ? 'Held (seconds)' : 'Reps';
			$('bw-sets').replaceChildren(...form.sets.map((s, i) => {
				const box = el('div', { className: 'stepper' });
				stepper(box, field, () => s[field], v => { s[field] = v; }, null, `${what}, set ${i + 1}`);
				const remove = el('button', { type: 'button', className: 'remove', textContent: '×' });
				remove.setAttribute('aria-label', `Remove set ${i + 1}`);
				remove.addEventListener('click', () => {
					if (form.sets.length > 1) form.sets.splice(i, 1); else s[field] = '';
					renderForm();
				});
				return el('div', { className: 'set bw' }, el('span', { className: 'n muted', textContent: i + 1 }), box, remove);
			}));
		} else if (form.type === 'Yoga') {
			const s = form.sets[0];
			stepper(document.querySelector('#yoga [data-field=duration]'), 'duration', () => s.duration, v => { s.duration = v; }, 'yoga-duration', 'time in minutes');
		} else {
			const s = form.sets[0];
			document.querySelector(`[name=dist-unit][value=${form.distUnit}]`).checked = true;
			for (const [field, label] of [['duration', 'time in minutes'], ['intensity', 'intensity'], ['distance', 'distance']]) {
				stepper(document.querySelector(`#cardio [data-field=${field}]`), field, () => s[field], v => { s[field] = v; }, field, label);
			}
		}
		renderDay();
	}

	$('exercise').addEventListener('change', () => {
		const v = $('exercise').value;
		if (v === '+new') { $('exercise').value = form ? form.exercise : ''; return openNew(); }
		if (!v) return clearForm();
		start(v);
	});
	document.querySelectorAll('[name=unit]').forEach(r => r.addEventListener('change', () => {
		if (form.unit === r.value) return;
		// Converts what's filled in, to one decimal place
		const factor = r.value === 'lb' ? 1 / 0.45359237 : 0.45359237;
		form.sets.forEach(s => { if (s.weight !== '' && s.weight !== undefined) s.weight = W.round(s.weight * factor, 1); s.unit = r.value; });
		form.unit = r.value;
		renderForm();
	}));
	document.querySelectorAll('[name=dist-unit]').forEach(r => r.addEventListener('change', () => { form.distUnit = r.value; form.sets[0].distUnit = r.value; }));
	// Notes grow as you type more lines
	const fit = box => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 4 + 'px'; };
	$('notes').addEventListener('input', () => { form.notes = $('notes').value; fit($('notes')); });
	$('add-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.sets.push({ weight: last.weight, unit: form.unit, reps: last.reps });
		renderForm();  // no focus, so the keyboard stays closed
	});
	$('bw-add-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.sets.push({ reps: last.reps, hold: last.hold });
		renderForm();
	});

	// Messages pop up at the bottom for a few seconds, longer if there's more to read; a deletion offers Undo.
	let toastTimer;
	function say(text, undo) {
		if (!text) return;  // nothing to say: let any message finish on its own
		const t = $('toast');
		clearTimeout(toastTimer);
		$('toast-text').textContent = text;
		$('toast-undo').hidden = !undo;
		$('toast-undo').onclick = () => { hide(); undo(); };
		// An open pop-up blocks taps outside it, so the toast goes inside the top one (or back under the page)
		const host = [...document.querySelectorAll('dialog[open]')].pop() || $('toast-home');
		if (t.parentElement !== host) { t.classList.remove('show'); host.append(t); }
		requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('show')));
		const hide = () => t.classList.remove('show');
		toastTimer = setTimeout(hide, Math.min(8000, (undo ? 6000 : 3000) + text.length * 30));
	}
	// Two workouts are the same if nothing you can change differs
	const same = (a, b) => JSON.stringify([a.date, a.exercise, a.notes, a.sets]) === JSON.stringify([b.date, b.exercise, b.notes, b.sets]);

	$('save').addEventListener('click', () => {
		if (!form) return;
		let sets;
		if (form.type === 'Weights') {
			sets = form.sets.filter(s => s.weight !== '' || s.reps !== '').map(s => ({ weight: s.weight, unit: form.unit, reps: s.reps }));
			if (!sets.length) return say('Fill in at least one set first.');
		} else if (form.type === 'Bodyweight') {
			const field = form.secs ? 'hold' : 'reps';
			sets = form.sets.filter(s => s[field] !== '' && s[field] !== undefined).map(s => form.secs ? { reps: '', hold: s.hold } : { reps: s.reps, hold: '' });
			if (!sets.length) return say('Fill in at least one set first.');
		} else if (form.type === 'Yoga') {
			const s = form.sets[0];
			if (s.duration === '') return say('Fill in the time first.');
			sets = [{ duration: s.duration }];
		} else {
			const s = form.sets[0];
			if (s.duration === '' && s.distance === '') return say('Fill in the time or distance first.');
			sets = [{ duration: s.duration, intensity: s.intensity, distance: s.distance, distUnit: form.distUnit }];
		}
		const old = editing && D.entries[editing];
		const entry = { id: editing || uuid(), date: $('date').value || today(), exercise: form.exercise, type: form.type, notes: form.notes.trim(), logged: old ? old.logged : new Date().toISOString(), sets };
		if (old && same(old, entry)) { clearForm(); return; }  // nothing changed: just close it
		D.entries[entry.id] = entry;
		queue({ type: 'save', id: entry.id });
		say(`${old ? 'Updated' : 'Saved'} ${entry.exercise}.`);
		clearForm();
		sync();
	});

	function edit(id) {
		const e = D.entries[id];
		if (!e) return;
		editing = id;
		document.querySelector('[name=view][value=log]').checked = true;
		showView();
		$('date').value = e.date;
		if (!exercise(e.exercise)) D.exercises.push({ name: e.exercise, type: e.type, unit: e.type === 'Bodyweight' ? (W.timed(e) ? 'time' : 'reps') : '', video: '' }), renderPicker();
		$('exercise').value = e.exercise;
		$('editing-name').textContent = `${e.exercise}, ${niceDate(e.date)}`;
		start(e.exercise, e);
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	$('cancel-edit').addEventListener('click', () => clearForm());
	$('delete').addEventListener('click', () => {
		const e = D.entries[editing];
		if (!e) return;
		delete D.entries[e.id];
		queue({ type: 'delete', id: e.id });
		clearForm();
		sync();
		say(`Deleted ${e.exercise}, ${niceDate(e.date)}.`, () => {  // Undo puts it back as it was
			D.entries[e.id] = e;
			queue({ type: 'save', id: e.id });
			renderAll();
			sync();
			say(`${e.exercise} is back.`);
		});
	});

	// A day's workouts, each with an Edit button
	function dayBlock(date, entries, heading) {
		return el('div', { className: 'day' },
			el('p', { className: 'day-name', textContent: heading || niceDate(date) }),
			...entries.map(e => {
				const button = el('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>' });
				button.setAttribute('aria-label', `Edit ${e.exercise}`);
				button.addEventListener('click', () => edit(e.id));
				return el('div', { className: 'entry' },
					el('div', {}, el('b', { textContent: e.exercise }), el('span', { className: 'muted', textContent: W.summary(e) }), ...(e.notes ? [el('span', { className: 'muted', textContent: e.notes })] : [])),
					button);
			}));
	}

	function renderDay() {
		const date = $('date').value || today();
		const list = W.sorted(D.entries).filter(e => e.date === date).reverse();  // in the order you did them
		$('day').replaceChildren(...(list.length ? [dayBlock(date, list, date === today() ? 'Today so far' : `Saved for ${niceDate(date)}`)] : []));
	}
	$('date').addEventListener('change', () => { if (form && !editing) start(form.exercise); renderDay(); });

	// ── History ──────────────────────────────────

	let shown = 15;
	function renderHistory() {
		const names = [...new Set(Object.values(D.entries).map(e => e.exercise))].sort((a, b) => a.localeCompare(b));
		fillSelect($('h-exercise'), [['', names]], 'All exercises');
		const pick = $('h-exercise').value, byDate = new Map();
		for (const e of W.sorted(D.entries)) {
			if (pick && e.exercise !== pick) continue;
			if (!byDate.has(e.date)) byDate.set(e.date, []);
			byDate.get(e.date).push(e);
		}
		const dates = [...byDate.keys()];
		$('history').replaceChildren(...(dates.length ? dates.slice(0, shown).map(d => dayBlock(d, byDate.get(d).reverse())) : [el('p', { className: 'muted', textContent: 'Nothing logged yet.' })]));
		$('more').hidden = dates.length <= shown;
	}
	$('h-exercise').addEventListener('change', () => { shown = 15; renderHistory(); });
	$('more').addEventListener('click', () => { shown += 15; renderHistory(); });

	// ── Progress ─────────────────────────────────

	let metric = {};
	function renderProgress() {
		const done = [...new Set(Object.values(D.entries).map(e => e.exercise))];
		const of = type => done.filter(n => (W.latest(D.entries, n) || {}).type === type).sort((a, b) => a.localeCompare(b));
		fillSelect($('p-exercise'), W.BY_NAME.map(([type, label]) => [label, of(type)]));
		const name = $('p-exercise').value;
		if (!name) {
			$('p-metric').replaceChildren();
			$('stats').replaceChildren();
			$('chart').replaceChildren(el('p', { className: 'muted', textContent: 'Log a workout to see your progress here.' }));
			return;
		}
		const last = W.latest(D.entries, name), type = last.type === 'Bodyweight' && W.timed(last) ? 'BodyweightTime' : last.type, options = W.METRICS[type];
		const chosen = metric[type] && options.some(o => o[0] === metric[type]) ? metric[type] : options[0][0];
		$('p-metric').replaceChildren(...options.map(([value, label]) => {
			const input = el('input', { type: 'radio', name: 'metric', value, checked: value === chosen });
			input.addEventListener('change', () => { metric[type] = value; renderProgress(); });
			return el('label', {}, input, el('span', { textContent: label }));
		}));
		const unit = chosen === 'distance' ? last.sets[0].distUnit : D.settings.unit;
		const label = { heaviest: unit, total: unit, reps: 'reps', best: 'reps', hold: 's', longest: 's', duration: 'min', distance: unit, intensity: '' }[chosen];
		const points = W.series(D.entries, name, chosen, unit);
		if (!points.length) {
			$('chart').replaceChildren(el('p', { className: 'muted', textContent: 'No numbers for this yet.' }));
			$('stats').replaceChildren();
			return;
		}
		$('chart').innerHTML = W.chart(points, $('chart').clientWidth || 600, label);  // only numbers and dates go in
		const best = points.reduce((a, b) => (b.value >= a.value ? b : a)), first = points[0], end = points[points.length - 1];
		const value = p => `${W.fmt(p.value)}${label ? ' ' + label : ''}`, change = W.round(end.value - first.value);
		$('stats').replaceChildren(...[
			['Latest', value(end), niceDate(end.date)], ['Best', value(best), niceDate(best.date)],
			['Days logged', String(points.length), `since ${niceDate(first.date)}`], ['Change', `${change > 0 ? '+' : ''}${W.fmt(change)}${label ? ' ' + label : ''}`, 'first to latest'],
		].map(([t, v, s]) => el('div', {}, el('dt', { textContent: t }), el('dd', { textContent: v }), el('span', { className: 'muted', textContent: s }))));
	}
	$('p-exercise').addEventListener('change', renderProgress);
	let resized;
	addEventListener('resize', () => { clearTimeout(resized); resized = setTimeout(() => { if (view() === 'progress') renderProgress(); }, 150); });

	// ── A bubble above Settings until a Sheet is connected ──

	// Closing it hides it until the page is opened again
	let nudgeClosed = false;
	function showNudge() {
		$('nudge').hidden = connected() || nudgeClosed;
	}
	$('nudge-close').addEventListener('click', () => {
		nudgeClosed = true;
		$('nudge').hidden = true;
	});
	$('nudge-settings').addEventListener('click', () => $('open-settings').click());

	// ── Pop-ups ──────────────────────────────────


	// Opening a pop-up focuses the pop-up itself, so Done isn't highlighted
	const showModal = HTMLDialogElement.prototype.showModal;
	HTMLDialogElement.prototype.showModal = function () {
		showModal.call(this);
		this.tabIndex = -1;
		this.focus({ preventScroll: true });
	};

	// iPhone: keep pop-ups above the keyboard, and their header (with Done) in view
	(function () {
		const vv = window.visualViewport;
		if (vv) {
			// With the keyboard up, Safari shifts the page; an open pop-up is placed in what's actually
			// on screen, above the keyboard, so the box you're typing in stays visible
			const fit = () => {
				document.documentElement.style.setProperty('--vh', vv.height + 'px');
				const keyboard = vv.height < innerHeight - 80;
				document.querySelectorAll('dialog[open]').forEach(d => {
					if (keyboard) Object.assign(d.style, { top: vv.offsetTop + 8 + 'px', bottom: 'auto', margin: '0 auto', maxHeight: vv.height - 16 + 'px' });
					else Object.assign(d.style, { top: '', bottom: '', margin: '', maxHeight: '' });
					const f = d.querySelector(':focus');
					if (keyboard && f && f.matches('input, textarea, select')) { d.scrollTop = 0; f.scrollIntoView({ block: 'nearest' }); }
				});
			};
			vv.addEventListener('resize', fit);
			vv.addEventListener('scroll', fit);
			fit();
		}
		document.querySelectorAll('dialog').forEach(d => {
			d.addEventListener('scroll', () => { if (d.scrollTop) d.scrollTop = 0; });
			d.addEventListener('focusin', e => {
				const body = d.querySelector('.dialog-body');
				if (body && body.contains(e.target)) setTimeout(() => { d.scrollTop = 0; e.target.scrollIntoView({ block: 'nearest' }); }, 300);
			});
		});
	})();

	document.querySelectorAll('dialog').forEach(d => {
		d.querySelector('[data-close]').addEventListener('click', () => d.close());
		d.addEventListener('click', e => { if (e.target === d) d.close(); });  // tapping outside
	});
	$('open-guide').addEventListener('click', () => $('guide').showModal());

	function openSettings() {
		document.querySelector(`[name=default-unit][value=${D.settings.unit}]`).checked = true;
		$('step-kg').value = D.settings.stepKg;
		$('step-lb').value = D.settings.stepLb;
		fillConnection();
		renderExerciseList();
		$('settings').showModal();
	}
	$('open-settings').addEventListener('click', openSettings);

	// ── The Sheet connection ─────────────────────
	// Once connected, the address and key are locked until you tap Edit.

	let editingSheet = false;
	function showConnection(message) {
		const on = connected(), locked = on && !editingSheet;
		for (const id of ['url', 'key']) { $(id).readOnly = locked; $(id).classList.toggle('locked', locked); }
		$('connect').disabled = locked;
		$('edit-sheet').disabled = !on;
		$('edit-sheet').textContent = editingSheet ? 'Cancel' : 'Edit';
		$('disconnect').hidden = !(on && editingSheet);
		$('sheet-state').className = 'sheet-state' + (on ? ' on' : '') + (on && problem && problem !== 'offline' ? ' trouble' : '');
		$('sheet-state-text').textContent = !on ? 'Not connected' : problem === 'key' ? 'Key not accepted' : problem && problem !== 'offline' ? 'Connected, but not syncing' : problem === 'offline' ? 'Connected, offline for now' : 'Sync is on';
		$('connect-status').textContent = message !== undefined ? message : on ? $('sync').textContent : 'Paste in the address and key from setting up sync, then tap Save. The Guide shows how.';
	}
	function fillConnection() {
		const c = { url: D.settings.url, key: D.settings.key };
		$('url').value = c.url;
		$('key').value = c.key;
		editingSheet = false;
		showConnection();
	}
	// The Guide link in Settings opens the Guide at the Sheet setup
	document.querySelectorAll('[data-open-guide]').forEach(b => b.addEventListener('click', () => {
		$('settings').close();
		$('guide').showModal();
		const at = $(b.dataset.openGuide || 'guide-setup');
		if (at) at.scrollIntoView({ block: 'start' });
	}));
	$('edit-sheet').addEventListener('click', () => {
		if (editingSheet) return fillConnection();  // Cancel puts back what was there
		editingSheet = true;
		showConnection('Change the address or key, then tap Save.');
		$('url').focus();
	});
	$('connect').addEventListener('click', async () => {
		const url = $('url').value.trim(), key = $('key').value.trim();
		if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
			showConnection('That address doesn\u2019t look right. It starts with https://script.google.com/macros/s/ and ends with /exec.');
			return;
		}
		if (!key) { showConnection('Paste in the key too.'); return; }
		Object.assign(D.settings, { url, key });
		keep();
		editingSheet = false;
		showConnection('Connecting…');
		await sync();
		showConnection(problem ? $('sync').textContent : 'Connected. Your workouts are syncing.');
	});
	$('disconnect').addEventListener('click', () => {
		Object.assign(D.settings, { url: '', key: '' });
		keep();
		problem = '';
		fillConnection();
		showConnection('Sync is off on this device. Your workouts stay here, and in what was already synced.');
		showSync();
	});
	const prefsChanged = () => { queue({ type: 'prefs' }); sync(); };
	document.querySelectorAll('[name=default-unit]').forEach(r => r.addEventListener('change', () => { D.settings.unit = r.value; prefsChanged(); }));
	for (const [id, key] of [['step-kg', 'stepKg'], ['step-lb', 'stepLb']]) {
		$(id).addEventListener('change', () => { const v = W.num($(id).value); if (v > 0) { D.settings[key] = v; prefsChanged(); } else $(id).value = D.settings[key]; });
	}

	function renderExerciseList() {
		$('exercise-list').replaceChildren(...W.BY_NAME.filter(([type]) => D.exercises.some(e => e.type === type)).map(([type, label]) => el('div', { className: 'ex-group' },
			el('h4', { textContent: label }),
			...D.exercises.filter(e => e.type === type).sort(byName).map(e => {
			const edit = el('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>' });
			edit.setAttribute('aria-label', `Edit ${e.name}`);
			edit.addEventListener('click', () => openNew(true, e));
			const remove = el('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5.5M14 11v5.5"/></svg>' });
			remove.setAttribute('aria-label', `Remove ${e.name}`);
			remove.addEventListener('click', () => {
				const gone = D.exercises.find(x => x.name === e.name);  // by name: a sync may have brought a fresh copy
				if (!gone) return;
				D.exercises = D.exercises.filter(x => x !== gone);
				queue({ type: 'exercises' });
				renderExerciseList();
				renderPicker();
				sync();
				say(`Removed ${gone.name}. Its history stays.`, () => {
					if (!D.exercises.some(x => x.name === gone.name)) D.exercises.push(gone);
					queue({ type: 'exercises' });
					renderExerciseList();
					renderPicker();
					sync();
					say(`${gone.name} is back.`);
				});
			});
			const bits = [type === 'Bodyweight' ? (e.unit === 'time' ? 'time held' : 'reps') : '', e.about ? 'description' : '', e.video ? 'video' : ''].filter(Boolean).join(' · ');
			return el('div', { className: 'list-item' }, el('span', { className: 'ex-name' }, e.name, ...(bits ? [el('span', { className: 'muted ex-bits', textContent: bits })] : [])), el('span', { className: 'item-buttons' }, edit, remove));
		}))));
	}

	// One pop-up for adding an exercise and for editing one. Editing can rename it (past workouts
	// follow the new name), but not change its type, since its workouts are logged that way.
	// It remembers the exercise by name, not the copy in the list: coming back from the YouTube app
	// syncs, and the sync brings a fresh copy of the list.
	let addFromPicker = false, changing = null;
	function showMeasure() {
		const type = document.querySelector('[name=new-type]:checked').value;
		$('new-measure').hidden = type !== 'Bodyweight';
	}
	function openNew(fromSettings, ex) {
		addFromPicker = !fromSettings;
		changing = ex ? ex.name : null;
		const used = ex && Object.values(D.entries).some(x => x.exercise === ex.name);
		$('new-title').textContent = ex ? 'Edit exercise' : 'New exercise';
		$('new-go').textContent = ex ? 'Save' : 'Add';
		$('new-name').value = ex ? ex.name : '';
		document.querySelectorAll('[name=new-type]').forEach(r => { r.checked = r.value === (ex ? ex.type : 'Weights'); r.disabled = !!ex; });
		document.querySelectorAll('[name=new-measure]').forEach(r => { r.checked = r.value === (ex && ex.unit === 'time' ? 'time' : 'reps'); r.disabled = !!used; });
		$('new-video').value = ex ? ex.video || '' : '';
		$('new-about').value = ex ? ex.about || '' : '';
		problem$('');
		showMeasure();
		$('new-exercise').showModal();
		if (!ex) $('new-name').focus();
	}
	// A problem shows in the pop-up itself, in the scheme colour, beside the box it's about
	function problem$(text, box) {
		$('new-status').textContent = text;
		$('new-status').classList.toggle('error', !!text);
		document.querySelectorAll('#new-form .bad').forEach(b => b.classList.remove('bad'));
		if (box) { box.classList.add('bad'); box.focus(); }
		return false;
	}
	// Accepts a link with or without https://, like youtube.com/shorts/…
	function link(text) {
		if (!text) return '';
		const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text;
		try {
			const u = new URL(full);
			return /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$/i.test(u.hostname) && !/\s/.test(text) ? u.href : null;
		} catch (e) { return null; }
	}
	document.querySelectorAll('[name=new-type]').forEach(r => r.addEventListener('change', showMeasure));
	$('add-exercise').addEventListener('click', () => openNew(true));
	$('new-video').addEventListener('input', () => { if ($('new-video').classList.contains('bad')) problem$(''); });
	$('new-form').addEventListener('submit', e => {
		e.preventDefault();
		const name = $('new-name').value.trim().replace(/\s+/g, ' '), type = document.querySelector('[name=new-type]:checked').value;
		const measure = document.querySelector('[name=new-measure]:checked').value, about = $('new-about').value.trim();
		const video = link($('new-video').value.trim());
		if (!name) return problem$('Give it a name first.', $('new-name'));
		if (D.exercises.some(x => x.name.toLowerCase() === name.toLowerCase() && x.name !== changing)) return problem$('There\u2019s already an exercise with that name.', $('new-name'));
		if (video === null) return problem$('That doesn\u2019t look like a web address. Copy the link from YouTube\u2019s Share button, like https://youtube.com/shorts/\u2026', $('new-video'));
		let said;
		if (changing) {
			const ex = D.exercises.find(x => x.name === changing);
			if (!ex) return problem$('That exercise was removed on another device.');
			const was = { ...ex };
			ex.video = video;
			ex.about = about;
			if (ex.type === 'Bodyweight') ex.unit = measure;
			if (name !== ex.name) {
				// Rename: every workout under the old name moves to the new one
				for (const w of Object.values(D.entries)) if (w.exercise === ex.name) { w.exercise = name; queue({ type: 'save', id: w.id }); }
				if (form && form.exercise === ex.name) form.exercise = name;
				ex.name = name;
			}
			const same = ['name', 'video', 'about', 'unit'].every(k => (was[k] || '') === (ex[k] || ''));
			said = same ? '' : name !== was.name ? `Renamed ${was.name} to ${name}.` : `Saved ${name}.`;
			if (same) { $('new-exercise').close(); return; }
		} else {
			D.exercises.push({ name, type, unit: type === 'Cardio' ? 'km' : type === 'Bodyweight' ? measure : '', video, about });
			said = `Added ${name}.`;
		}
		queue({ type: 'exercises' });
		$('new-exercise').close();
		renderPicker();
		renderExerciseList();
		if (changing && form && form.exercise === name) { if (!editing) { $('exercise').value = name; start(name); } else showVideo(exercise(name)); }
		else if (!changing && addFromPicker) { editing = null; $('exercise').value = name; start(name); }
		renderDay();
		say(said);
		sync();
	});

	$('copy-script').addEventListener('click', async () => {
		const button = $('copy-script');
		try {
			const text = fetch('/assets/tools/2026-12/sheet-script.gs').then(r => { if (!r.ok) throw new Error(); return r.text(); });
			// Safari needs the copy to start right at the tap, so it's given the download to wait for
			if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]);
			else await navigator.clipboard.writeText(await text);
			button.textContent = 'Copied';
		} catch (e) {
			button.textContent = 'Couldn\u2019t copy';
			open('/assets/tools/2026-12/sheet-script.gs', '_blank', 'noopener');
		}
		setTimeout(() => { button.textContent = 'Copy the script'; }, 2000);
	});

	$('export').addEventListener('click', () => {
		const cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
		const lines = [W.SET_COLUMNS.map(c => c[0])].concat(W.sorted(D.entries).reverse().flatMap(W.rows));
		const link = el('a', { href: URL.createObjectURL(new Blob([lines.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })), download: `workouts-${today()}.csv` });
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 60000);
	});

	// ── Starting up ──────────────────────────────

	function renderAll() {
		renderPicker();
		if (form && !editing) $('exercise').value = form.exercise;
		renderDay();
		if (view() === 'history') renderHistory();
		if (view() === 'progress') renderProgress();
	}

	$('date').value = today();
	renderAll();
	renderForm();
	showSync();
	sync();
	addEventListener('online', sync);
	document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - D.lastSync > 60000) sync(); });
})();
