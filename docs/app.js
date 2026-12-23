(function () {
	const $ = id => document.getElementById(id);
	const STORAGE_KEY = 'workout-tracker';
	const today = () => new Date().toLocaleDateString('en-CA');  // 2026-12-17
	const niceDate = d => new Date(d + 'T12:00').toLocaleDateString('en-CA', { weekday: 'short', month: 'short', day: 'numeric', year: d.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' });
	const uuid = () => crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
	const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

	// ── What's kept on this device ───────────────
	// entries: every workout. queue: changes the Sheet hasn't got yet.

	let data;
	try { data = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (e) {}
	data = Object.assign({ entries: {}, exercises: Workouts.STARTERS.slice(), queue: [], lastSync: 0 }, data || {});
	// What's saved has a version. When its shape changes, raise DATA_VERSION and upgrade older
	// data here, one version at a time (if (data.v < 2) { …; data.v = 2; }), so nothing saved is lost.
	const DATA_VERSION = 1;
	if (!(data.v >= 1)) data.v = 1;  // saved before versions were added
	if (data.v > DATA_VERSION) console.warn('Saved by a newer version of this tool; it may not all show here.');
	data.settings = Object.assign({ url: '', key: '', unit: 'kg', stepKg: 2.5, stepLb: 5 }, data.settings || {});
	// Bodyweight and Yoga came later: give an existing list the starters once. Not on a device that's
	// connected but hasn't synced yet, since its list is about to come from the Sheet.
	if (!data.settings.bodyweight) {
		if (!(data.settings.url && data.settings.key && !data.lastSync)) {
			const have = new Set(data.exercises.map(e => e.name.toLowerCase()));
			const add = Workouts.BODYWEIGHT_STARTERS().concat([{ name: 'Yoga', type: 'Yoga', unit: '', video: '' }]).filter(e => !have.has(e.name.toLowerCase()));
			if (add.length && !data.exercises.some(e => e.type === 'Bodyweight' || e.type === 'Yoga')) {
				data.exercises.push(...add);
				data.queue.push({ type: 'exercises' });
			}
		}
		data.settings.bodyweight = 1;
	}
	// The Sheet address and key are this tracker's own; each tool has its own Sheet
	const keep = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) { say('This device is out of room, so this wasn\u2019t saved.'); } };

	const queue = (op, later) => syncer.queue(op, later);  // waits for the next sync (sync.js)

	// ── Syncing with the Sheet ───────────────────

	const connected = () => syncer.connected();  // to a Sheet, or a file

	// Your unit and weight steps go to the Sheet too, so every device has them
	const PREFERENCES = 'Workout settings', PREFERENCE_NAMES = [['unit', 'Default unit'], ['stepKg', 'Weight step (kg)'], ['stepLb', 'Weight step (lb)']];
	function preferencesFrom(table) {
		if (!table || !table.rows || !table.rows.length) return null;
		const got = {};
		for (const [name, value] of table.rows) {
			const k = (PREFERENCE_NAMES.find(p => p[1] === name) || [])[0];
			if (k === 'unit' && (value === 'kg' || value === 'lb')) got.unit = value;
			else if (k && Workouts.toNumber(value) > 0) got[k] = Workouts.toNumber(value);
		}
		return Object.keys(got).length ? got : null;
	}

	function changeToRows(op) {
		const headers = cols => cols.map(c => c[0]), formats = cols => cols.map(c => c[1]);
		if (op.type === 'save') return data.entries[op.id] && { action: 'save', table: Workouts.SETS, headers: headers(Workouts.SET_COLUMNS), formats: formats(Workouts.SET_COLUMNS), rows: Workouts.rows(data.entries[op.id]) };
		if (op.type === 'delete') return { action: 'delete', table: Workouts.SETS, id: 'Entry ID', ids: [op.id] };
		if (op.type === 'prefs') return { action: 'replace', table: PREFERENCES, headers: ['Setting', 'Value'], formats: ['@', '@'], rows: PREFERENCE_NAMES.map(([k, name]) => [name, String(data.settings[k])]) };
		if (op.type === 'exercises') return { action: 'replace', table: Workouts.EXERCISES, headers: headers(Workouts.EXERCISE_COLUMNS), formats: formats(Workouts.EXERCISE_COLUMNS), rows: data.exercises.map(e => [e.name, e.type, e.unit, e.video || '', e.about || '']) };
	}

	// Saving and syncing are the shared sync.js: the Sheet, or a file on this computer. This says
	// how changes become rows (changeToRows) and how what comes back is merged in (apply).
	const syncer = ToolSync({
		tool: 'workout-tracker', name: 'Workout Tracker',
		data: () => data, keep,
		conn: { get: () => data.settings },
		toOps: changeToRows,
		pull: () => [Workouts.SETS, Workouts.EXERCISES, PREFERENCES],
		apply(tables) {
			// What the Sheet has, with any changes made while this was happening on top
			const fresh = Workouts.fromTable(tables[Workouts.SETS]);
			for (const op of data.queue) {
				if (op.type === 'save' && data.entries[op.id]) fresh[op.id] = data.entries[op.id];
				if (op.type === 'delete') delete fresh[op.id];
			}
			data.entries = fresh;
			const list = Workouts.exercisesFrom(tables[Workouts.EXERCISES]);
			if (list.length && !data.queue.some(op => op.type === 'exercises')) data.exercises = list;
			else if (!list.length) { queue({ type: 'exercises' }); }
			const prefs = preferencesFrom(tables[PREFERENCES]);
			if (prefs && !data.queue.some(op => op.type === 'prefs')) Object.assign(data.settings, prefs);
			else if (!prefs) { queue({ type: 'prefs' }); }
		},
		everything: () => Object.keys(data.entries).map(id => ({ type: 'save', id })).concat([{ type: 'exercises' }, { type: 'prefs' }]),
		render: () => { renderAll(); },
		shown: () => { showNudge(); },
	});
	const sync = () => syncer.run();

	const showSync = () => syncer.show();

	// ── Views ────────────────────────────────────

	const view = () => document.querySelector('[name=view]:checked').value;
	function showView() {
		for (const v of ['log', 'history', 'progress']) $('view-' + v).hidden = view() !== v;
		if (view() === 'history') renderHistory();
		if (view() === 'progress') renderProgress();
	}
	document.querySelectorAll('[name=view]').forEach(r => r.addEventListener('change', showView));

	const exercise = name => data.exercises.find(e => e.name === name);
	const byName = (a, b) => a.name.localeCompare(b.name);
	function fillSelect(select, groups, first) {
		const before = select.value;
		select.replaceChildren(...(first ? [el('option', { value: '', textContent: first })] : []));
		for (const [label, names] of groups) {
			if (!names.length) continue;
			const g = el('optgroup', { label });
			names.forEach(n => g.append(el('option', { value: n, textContent: n })));
			select.append(g);
		}
		select.value = [...select.options].some(o => o.value === before) ? before : select.options[0] ? select.options[0].value : '';
	}

	// ── Log ──────────────────────────────────────

	let form = null;  // the workout being filled in
	let editing = null;

	function renderExercisePicker() {
		const of = type => data.exercises.filter(e => e.type === type).sort(byName).map(e => e.name);
		fillSelect($('exercise'), Workouts.BY_NAME.map(([type, label]) => [label, of(type)]).concat([['', ['New exercise…']]]), 'Pick an exercise');
		$('exercise').lastElementChild.lastElementChild.value = '+new';
		if (form && !exercise(form.exercise) && !editing) clearForm();
		else if (form) $('exercise').value = form.exercise;
	}

	// Starts a workout with your sets from last time
	function startExercise(name, from) {
		const found = exercise(name), type = from ? from.type : found ? found.type : 'Weights';
		const last = from || Workouts.latest(data.entries, name, editing);
		const copy = s => ({ weight: s.weight, unit: s.unit, reps: s.reps, hold: s.hold === undefined ? '' : s.hold, duration: s.duration, intensity: s.intensity, distance: s.distance, distUnit: s.distUnit });
		// Editing shows every set. A new workout starts with one set, at the weight and reps you used last
		let sets = last && last.sets.length ? (from ? last.sets : last.sets.slice(-1)).map(copy) : [];
		if (type === 'Cardio') sets = [sets[0] || { duration: '', intensity: '', distance: '', distUnit: (found && found.unit) || 'km' }];
		if (type === 'Yoga') sets = [sets[0] || { duration: '' }];
		// Bodyweight: reps or seconds held, as the exercise is set up (or as it was logged, when editing)
		const secs = type === 'Bodyweight' && (from ? Workouts.timed(from) : found ? found.unit === 'time' : last ? Workouts.timed(last) : false);
		if (type === 'Bodyweight' && !sets.length) sets = [{ reps: '', hold: '' }];
		if (type === 'Weights' && !sets.length) sets = [{ weight: '', unit: (found && found.unit) || data.settings.unit, reps: '' }];
		form = { exercise: name, type, secs, sets, notes: from ? from.notes : '', unit: sets[0].unit || data.settings.unit, distUnit: sets[0].distUnit || 'km' };
		showVideo(found);
		$('last-time').textContent = from ? '' : last ? `Last time, ${niceDate(last.date)}: ${Workouts.summary(last)}` : 'First time logging this one.';
		renderForm();
	}

	function clearForm() {
		form = null;
		editing = null;
		$('exercise').value = '';
		$('last-time').textContent = '';
		showVideo(null);
		renderForm();
	}

	// The demo video for the exercise, if it has one: opens in the YouTube app, or a new tab
	function showVideo(ex) {
		$('exercise-about').textContent = ex && ex.about ? ex.about : '';
		$('exercise-about').hidden = !(ex && ex.about);
		const ok = !!(ex && /^https?:\/\//i.test(ex.video || ''));
		$('exercise-video').hidden = !ok;
		if (ok) { $('exercise-video').href = ex.video; $('exercise-video').setAttribute('aria-label', `Watch a demo of ${ex.name}`); }
	}

	const STEPS = { reps: 1, hold: 5, duration: 1, intensity: 1, distance: { km: 0.5, mi: 0.25, m: 50 } };
	function step(field) {
		if (field === 'weight') return +(form.unit === 'lb' ? data.settings.stepLb : data.settings.stepKg) || 1;
		return field === 'distance' ? STEPS.distance[form.distUnit] : STEPS[field];
	}

	// − input + , tied to a value in the form
	function stepper(box, field, read, write, id, label) {
		const input = el('input', { type: 'text', inputMode: field === 'reps' || field === 'intensity' || field === 'hold' ? 'numeric' : 'decimal', value: Workouts.format(read()), autocomplete: 'off' });
		if (id) input.id = id;
		input.setAttribute('aria-label', label);
		const bump = sign => {
			const now = Workouts.toNumber(input.value), by = step(field);
			let next = now === '' ? (sign > 0 ? (field === 'intensity' ? 5 : by) : 0) : Workouts.round(now + sign * by, 3);
			next = Math.max(field === 'intensity' ? 1 : 0, Math.min(field === 'intensity' ? 10 : Infinity, next));
			input.value = Workouts.format(next);
			write(next);
		};
		const minus = el('button', { type: 'button', textContent: '−' }), plus = el('button', { type: 'button', textContent: '+' });
		minus.setAttribute('aria-label', 'Less ' + label);
		plus.setAttribute('aria-label', 'More ' + label);
		minus.addEventListener('click', () => bump(-1));
		plus.addEventListener('click', () => bump(1));
		input.addEventListener('input', () => write(Workouts.toNumber(input.value)));
		input.addEventListener('focus', () => input.select());
		box.replaceChildren(minus, input, plus);
	}

	function renderForm() {
		$('entry-form').hidden = !form;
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
		requestAnimationFrame(() => growToFit($('notes')));
		if (form.type === 'Weights') {
			document.querySelector(`[name=unit][value=${form.unit}]`).checked = true;
			$('weight-heading').textContent = `Weight (${form.unit})`;
			$('sets').replaceChildren(...form.sets.map((s, i) => {
				const weightBox = el('div', { className: 'stepper' }), repsBox = el('div', { className: 'stepper' });
				stepper(weightBox, 'weight', () => s.weight, v => { s.weight = v; }, null, `weight, set ${i + 1}`);
				stepper(repsBox, 'reps', () => s.reps, v => { s.reps = v; }, null, `reps, set ${i + 1}`);
				const remove = el('button', { type: 'button', className: 'remove', textContent: '×' });
				remove.setAttribute('aria-label', `Remove set ${i + 1}`);
				remove.addEventListener('click', () => {
					if (form.sets.length > 1) form.sets.splice(i, 1); else Object.assign(s, { weight: '', reps: '' });
					renderForm();
				});
				return el('div', { className: 'set' }, el('span', { className: 'set-number muted', textContent: i + 1 }), weightBox, repsBox, remove);
			}));
		} else if (form.type === 'Bodyweight') {
			const field = form.secs ? 'hold' : 'reps', what = form.secs ? 'seconds' : 'reps';
			$('bodyweight-heading').textContent = form.secs ? 'Held (seconds)' : 'Reps';
			$('bodyweight-sets').replaceChildren(...form.sets.map((s, i) => {
				const box = el('div', { className: 'stepper' });
				stepper(box, field, () => s[field], v => { s[field] = v; }, null, `${what}, set ${i + 1}`);
				const remove = el('button', { type: 'button', className: 'remove', textContent: '×' });
				remove.setAttribute('aria-label', `Remove set ${i + 1}`);
				remove.addEventListener('click', () => {
					if (form.sets.length > 1) form.sets.splice(i, 1); else s[field] = '';
					renderForm();
				});
				return el('div', { className: 'set bodyweight' }, el('span', { className: 'set-number muted', textContent: i + 1 }), box, remove);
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
		if (v === '+new') { $('exercise').value = form ? form.exercise : ''; return openExercise(); }
		if (!v) return clearForm();
		startExercise(v);
	});
	document.querySelectorAll('[name=unit]').forEach(r => r.addEventListener('change', () => {
		if (form.unit === r.value) return;
		// Converts what's filled in, to one decimal place
		const factor = r.value === 'lb' ? 1 / 0.45359237 : 0.45359237;
		form.sets.forEach(s => { if (s.weight !== '' && s.weight !== undefined) s.weight = Workouts.round(s.weight * factor, 1); s.unit = r.value; });
		form.unit = r.value;
		renderForm();
	}));
	document.querySelectorAll('[name=dist-unit]').forEach(r => r.addEventListener('change', () => { form.distUnit = r.value; form.sets[0].distUnit = r.value; }));
	// Notes grow as you type more lines
	const growToFit = box => { box.style.height = 'auto'; box.style.height = box.scrollHeight + 4 + 'px'; };
	$('notes').addEventListener('input', () => { form.notes = $('notes').value; growToFit($('notes')); });
	$('add-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.sets.push({ weight: last.weight, unit: form.unit, reps: last.reps });
		renderForm();  // no focus, so the keyboard stays closed
	});
	$('add-bodyweight-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.sets.push({ reps: last.reps, hold: last.hold });
		renderForm();
	});

	// Messages pop up at the bottom for a few seconds, longer if there's more to read; a deletion offers Undo.
	let toastTimer;
	function say(text, undo) {
		if (!text) return;  // nothing to say: let any message finish on its own
		const toast = $('toast');
		clearTimeout(toastTimer);
		$('toast-text').textContent = text;
		$('toast-undo').hidden = !undo;
		$('toast-undo').onclick = () => { hide(); undo(); };
		// An open pop-up blocks taps outside it, so the toast goes inside the top one (or back under the page)
		const host = [...document.querySelectorAll('dialog[open]')].pop() || $('toast-home');
		if (toast.parentElement !== host) { toast.classList.remove('show'); host.append(toast); }
		requestAnimationFrame(() => requestAnimationFrame(() => toast.classList.add('show')));
		const hide = () => toast.classList.remove('show');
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
		const old = editing && data.entries[editing];
		const entry = { id: editing || uuid(), date: $('date').value || today(), exercise: form.exercise, type: form.type, notes: form.notes.trim(), logged: old ? old.logged : new Date().toISOString(), sets };
		if (old && same(old, entry)) { clearForm(); return; }  // nothing changed: just close it
		data.entries[entry.id] = entry;
		queue({ type: 'save', id: entry.id });
		say(`${old ? 'Updated' : 'Saved'} ${entry.exercise}.`);
		clearForm();
		sync();
	});

	function edit(id) {
		const entry = data.entries[id];
		if (!entry) return;
		editing = id;
		document.querySelector('[name=view][value=log]').checked = true;
		showView();
		$('date').value = entry.date;
		if (!exercise(entry.exercise)) data.exercises.push({ name: entry.exercise, type: entry.type, unit: entry.type === 'Bodyweight' ? (Workouts.timed(entry) ? 'time' : 'reps') : '', video: '' }), renderExercisePicker();
		$('exercise').value = entry.exercise;
		$('editing-name').textContent = `${entry.exercise}, ${niceDate(entry.date)}`;
		startExercise(entry.exercise, entry);
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	$('cancel-edit').addEventListener('click', () => clearForm());
	$('delete').addEventListener('click', () => {
		const entry = data.entries[editing];
		if (!entry) return;
		delete data.entries[entry.id];
		queue({ type: 'delete', id: entry.id });
		clearForm();
		sync();
		say(`Deleted ${entry.exercise}, ${niceDate(entry.date)}.`, () => {  // Undo puts it back as it was
			data.entries[entry.id] = entry;
			queue({ type: 'save', id: entry.id });
			renderAll();
			sync();
			say(`${entry.exercise} is back.`);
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
					el('div', {}, el('b', { textContent: e.exercise }), el('span', { className: 'muted', textContent: Workouts.summary(e) }), ...(e.notes ? [el('span', { className: 'muted', textContent: e.notes })] : [])),
					button);
			}));
	}

	function renderDay() {
		const date = $('date').value || today();
		const list = Workouts.sorted(data.entries).filter(e => e.date === date).reverse();  // in the order you did them
		$('day-summary').replaceChildren(...(list.length ? [dayBlock(date, list, date === today() ? 'Today so far' : `Saved for ${niceDate(date)}`)] : []));
	}
	$('date').addEventListener('change', () => { if (form && !editing) startExercise(form.exercise); renderDay(); });

	// ── History ──────────────────────────────────

	let shownDays = 15;
	function renderHistory() {
		const names = [...new Set(Object.values(data.entries).map(e => e.exercise))].sort((a, b) => a.localeCompare(b));
		fillSelect($('history-exercise'), [['', names]], 'All exercises');
		const pick = $('history-exercise').value, byDate = new Map();
		for (const e of Workouts.sorted(data.entries)) {
			if (pick && e.exercise !== pick) continue;
			if (!byDate.has(e.date)) byDate.set(e.date, []);
			byDate.get(e.date).push(e);
		}
		const dates = [...byDate.keys()];
		$('history').replaceChildren(...(dates.length ? dates.slice(0, shownDays).map(d => dayBlock(d, byDate.get(d).reverse())) : [el('p', { className: 'muted', textContent: 'Nothing logged yet.' })]));
		$('more-history').hidden = dates.length <= shownDays;
	}
	$('history-exercise').addEventListener('change', () => { shownDays = 15; renderHistory(); });
	$('more-history').addEventListener('click', () => { shownDays += 15; renderHistory(); });

	// ── Progress ─────────────────────────────────

	let metric = {};
	function renderProgress() {
		const done = [...new Set(Object.values(data.entries).map(e => e.exercise))];
		const of = type => done.filter(n => (Workouts.latest(data.entries, n) || {}).type === type).sort((a, b) => a.localeCompare(b));
		fillSelect($('progress-exercise'), Workouts.BY_NAME.map(([type, label]) => [label, of(type)]));
		const name = $('progress-exercise').value;
		if (!name) {
			$('progress-metric').replaceChildren();
			$('stats').replaceChildren();
			$('chart').replaceChildren(el('p', { className: 'muted', textContent: 'Log a workout to see your progress here.' }));
			return;
		}
		const last = Workouts.latest(data.entries, name), type = last.type === 'Bodyweight' && Workouts.timed(last) ? 'BodyweightTime' : last.type, options = Workouts.METRICS[type];
		const chosen = metric[type] && options.some(o => o[0] === metric[type]) ? metric[type] : options[0][0];
		$('progress-metric').replaceChildren(...options.map(([value, label]) => {
			const input = el('input', { type: 'radio', name: 'metric', value, checked: value === chosen });
			input.addEventListener('change', () => { metric[type] = value; renderProgress(); });
			return el('label', {}, input, el('span', { textContent: label }));
		}));
		const unit = chosen === 'distance' ? last.sets[0].distUnit : data.settings.unit;
		const label = { heaviest: unit, total: unit, reps: 'reps', best: 'reps', hold: 's', longest: 's', duration: 'min', distance: unit, intensity: '' }[chosen];
		const points = Workouts.series(data.entries, name, chosen, unit);
		if (!points.length) {
			$('chart').replaceChildren(el('p', { className: 'muted', textContent: 'No numbers for this yet.' }));
			$('stats').replaceChildren();
			return;
		}
		$('chart').innerHTML = Workouts.chart(points, $('chart').clientWidth || 600, label);  // only numbers and dates go in
		const best = points.reduce((a, b) => (b.value >= a.value ? b : a)), first = points[0], end = points[points.length - 1];
		const value = p => `${Workouts.format(p.value)}${label ? ' ' + label : ''}`, change = Workouts.round(end.value - first.value);
		$('stats').replaceChildren(...[
			['Latest', value(end), niceDate(end.date)], ['Best', value(best), niceDate(best.date)],
			['Days logged', String(points.length), `since ${niceDate(first.date)}`], ['Change', `${change > 0 ? '+' : ''}${Workouts.format(change)}${label ? ' ' + label : ''}`, 'first to latest'],
		].map(([t, v, s]) => el('div', {}, el('dt', { textContent: t }), el('dd', { textContent: v }), el('span', { className: 'muted', textContent: s }))));
	}
	$('progress-exercise').addEventListener('change', renderProgress);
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
		const viewport = window.visualViewport;
		if (viewport) {
			// With the keyboard up, Safari shifts the page; an open pop-up is placed in what's actually
			// on screen, above the keyboard, so the box you're typing in stays visible
			const fitDialogs = () => {
				document.documentElement.style.setProperty('--vh', viewport.height + 'px');
				const keyboard = viewport.height < innerHeight - 80;
				document.querySelectorAll('dialog[open]').forEach(d => {
					if (keyboard) Object.assign(d.style, { top: viewport.offsetTop + 8 + 'px', bottom: 'auto', margin: '0 auto', maxHeight: viewport.height - 16 + 'px' });
					else Object.assign(d.style, { top: '', bottom: '', margin: '', maxHeight: '' });
					const f = d.querySelector(':focus');
					if (keyboard && f && f.matches('input, textarea, select')) { d.scrollTop = 0; f.scrollIntoView({ block: 'nearest' }); }
				});
			};
			viewport.addEventListener('resize', fitDialogs);
			viewport.addEventListener('scroll', fitDialogs);
			fitDialogs();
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
		document.querySelector(`[name=default-unit][value=${data.settings.unit}]`).checked = true;
		$('step-kg').value = data.settings.stepKg;
		$('step-lb').value = data.settings.stepLb;
		fillConnection();
		renderExerciseList();
		$('settings').showModal();
	}
	$('open-settings').addEventListener('click', openSettings);

	// ── The Sheet connection ─────────────────────
	// Once connected, the address and key are locked until you tap Edit.

	let editingSheet = false;
	function showConnection(message) {
		const connected = syncer.sheetOn(), locked = connected && !editingSheet;  // the Sheet itself, whichever place is chosen
		for (const id of ['sheet-url', 'sheet-key']) { $(id).readOnly = locked; $(id).classList.toggle('locked', locked); }
		$('connect').disabled = locked;
		$('edit-sheet').disabled = !connected;
		$('edit-sheet').textContent = editingSheet ? 'Cancel' : 'Edit';
		$('disconnect').hidden = !(connected && editingSheet);
		$('sheet-state').className = 'sheet-state' + (connected ? ' on' : '') + (connected && syncer.problem && syncer.problem !== 'offline' ? ' trouble' : '');
		$('sheet-state-text').textContent = !connected ? 'Not connected' : syncer.problem === 'key' ? 'Key not accepted' : syncer.problem && syncer.problem !== 'offline' ? 'Connected, but not syncing' : syncer.problem === 'offline' ? 'Connected, offline for now' : 'Sync is on';
		$('connect-status').textContent = message !== undefined ? message : connected ? $('sync-status').textContent : 'Paste in the address and key from setting up sync, then tap Save. The Guide shows how.';
	}
	function fillConnection() {
		const c = { url: data.settings.url, key: data.settings.key };
		$('sheet-url').value = c.url;
		$('sheet-key').value = c.key;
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
		$('sheet-url').focus();
	});
	$('connect').addEventListener('click', async () => {
		const url = $('sheet-url').value.trim(), key = $('sheet-key').value.trim();
		if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
			showConnection('That address doesn\u2019t look right. It starts with https://script.google.com/macros/s/ and ends with /exec.');
			return;
		}
		if (!key) { showConnection('Paste in the key too.'); return; }
		showConnection('Checking the Sheet…');
		if (!(await syncer.checkSheet(url, key))) return showConnection('Not connected. Nothing was changed in that Sheet.');  // another tracker's Sheet, and you said no
		Object.assign(data.settings, { url, key });
		keep();
		editingSheet = false;
		showConnection('Connecting…');
		await sync();
		showConnection(syncer.problem ? $('sync-status').textContent : 'Connected. Your workouts are syncing.');
	});
	$('disconnect').addEventListener('click', () => {
		Object.assign(data.settings, { url: '', key: '' });
		keep();
		syncer.problem = '';
		fillConnection();
		showConnection('Sync is off on this device. Your workouts stay here, and in what was already synced.');
		showSync();
	});
	const preferencesChanged = () => { queue({ type: 'prefs' }); sync(); };
	document.querySelectorAll('[name=default-unit]').forEach(r => r.addEventListener('change', () => { data.settings.unit = r.value; preferencesChanged(); }));
	for (const [id, key] of [['step-kg', 'stepKg'], ['step-lb', 'stepLb']]) {
		$(id).addEventListener('change', () => { const v = Workouts.toNumber($(id).value); if (v > 0) { data.settings[key] = v; preferencesChanged(); } else $(id).value = data.settings[key]; });
	}

	function renderExerciseList() {
		$('exercise-list').replaceChildren(...Workouts.BY_NAME.filter(([type]) => data.exercises.some(e => e.type === type)).map(([type, label]) => el('div', { className: 'exercise-group' },
			el('h4', { textContent: label }),
			...data.exercises.filter(item => item.type === type).sort(byName).map(item => {
			const edit = el('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>' });
			edit.setAttribute('aria-label', `Edit ${item.name}`);
			edit.addEventListener('click', () => openExercise(true, item));
			const remove = el('button', { type: 'button', className: 'icon-btn', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4.5h6V7"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5.5M14 11v5.5"/></svg>' });
			remove.setAttribute('aria-label', `Remove ${item.name}`);
			remove.addEventListener('click', () => {
				const gone = data.exercises.find(x => x.name === item.name);  // by name: a sync may have brought a fresh copy
				if (!gone) return;
				data.exercises = data.exercises.filter(x => x !== gone);
				queue({ type: 'exercises' });
				renderExerciseList();
				renderExercisePicker();
				sync();
				say(`Removed ${gone.name}. Its history stays.`, () => {
					if (!data.exercises.some(x => x.name === gone.name)) data.exercises.push(gone);
					queue({ type: 'exercises' });
					renderExerciseList();
					renderExercisePicker();
					sync();
					say(`${gone.name} is back.`);
				});
			});
			const bits = [type === 'Bodyweight' ? (item.unit === 'time' ? 'time held' : 'reps') : '', item.about ? 'description' : '', item.video ? 'video' : ''].filter(Boolean).join(' · ');
			return el('div', { className: 'list-item' }, el('span', { className: 'exercise-name' }, item.name, ...(bits ? [el('span', { className: 'muted exercise-details', textContent: bits })] : [])), el('span', { className: 'item-buttons' }, edit, remove));
		}))));
	}

	// One pop-up for adding an exercise and for editing one. Editing can rename it (past workouts
	// follow the new name), but not change its type, since its workouts are logged that way.
	// It remembers the exercise by name, not the copy in the list: coming back from the YouTube app
	// syncs, and the sync brings a fresh copy of the list.
	let addedFromPicker = false, changingName = null;
	function showMeasure() {
		const type = document.querySelector('[name=new-type]:checked').value;
		$('new-measure').hidden = type !== 'Bodyweight';
	}
	function openExercise(fromSettings, existing) {
		addedFromPicker = !fromSettings;
		changingName = existing ? existing.name : null;
		const used = existing && Object.values(data.entries).some(x => x.exercise === existing.name);
		$('new-title').textContent = existing ? 'Edit exercise' : 'New exercise';
		$('new-save').textContent = existing ? 'Save' : 'Add';
		$('new-name').value = existing ? existing.name : '';
		document.querySelectorAll('[name=new-type]').forEach(r => { r.checked = r.value === (existing ? existing.type : 'Weights'); r.disabled = !!existing; });
		document.querySelectorAll('[name=new-measure]').forEach(r => { r.checked = r.value === (existing && existing.unit === 'time' ? 'time' : 'reps'); r.disabled = !!used; });
		$('new-video').value = existing ? existing.video || '' : '';
		$('new-about').value = existing ? existing.about || '' : '';
		showProblem('');
		showMeasure();
		$('new-exercise').showModal();
		if (!existing) $('new-name').focus();
	}
	// A problem shows in the pop-up itself, in the scheme colour, beside the box it's about
	function showProblem(text, box) {
		$('new-status').textContent = text;
		$('new-status').classList.toggle('error', !!text);
		document.querySelectorAll('#new-form .bad').forEach(b => b.classList.remove('bad'));
		if (box) { box.classList.add('bad'); box.focus(); }
		return false;
	}
	// Accepts a link with or without https://, like youtube.com/shorts/…
	function videoLink(text) {
		if (!text) return '';
		const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : 'https://' + text;
		try {
			const u = new URL(full);
			return /^https?:$/.test(u.protocol) && /\.[a-z]{2,}$/i.test(u.hostname) && !/\s/.test(text) ? u.href : null;
		} catch (e) { return null; }
	}
	document.querySelectorAll('[name=new-type]').forEach(r => r.addEventListener('change', showMeasure));
	$('add-exercise').addEventListener('click', () => openExercise(true));
	$('new-video').addEventListener('input', () => { if ($('new-video').classList.contains('bad')) showProblem(''); });
	$('new-form').addEventListener('submit', e => {
		e.preventDefault();
		const name = $('new-name').value.trim().replace(/\s+/g, ' '), type = document.querySelector('[name=new-type]:checked').value;
		const measure = document.querySelector('[name=new-measure]:checked').value, about = $('new-about').value.trim();
		const video = videoLink($('new-video').value.trim());
		if (!name) return showProblem('Give it a name first.', $('new-name'));
		if (data.exercises.some(x => x.name.toLowerCase() === name.toLowerCase() && x.name !== changingName)) return showProblem('There\u2019s already an exercise with that name.', $('new-name'));
		if (video === null) return showProblem('That doesn\u2019t look like a web address. Copy the link from YouTube\u2019s Share button, like https://youtube.com/shorts/\u2026', $('new-video'));
		let said;
		if (changingName) {
			const ex = data.exercises.find(x => x.name === changingName);
			if (!ex) return showProblem('That exercise was removed on another device.');
			const before = { ...ex };
			ex.video = video;
			ex.about = about;
			if (ex.type === 'Bodyweight') ex.unit = measure;
			if (name !== ex.name) {
				// Rename: every workout under the old name moves to the new one
				for (const w of Object.values(data.entries)) if (w.exercise === ex.name) { w.exercise = name; queue({ type: 'save', id: w.id }); }
				if (form && form.exercise === ex.name) form.exercise = name;
				ex.name = name;
			}
			const same = ['name', 'video', 'about', 'unit'].every(k => (before[k] || '') === (ex[k] || ''));
			said = same ? '' : name !== before.name ? `Renamed ${before.name} to ${name}.` : `Saved ${name}.`;
			if (same) { $('new-exercise').close(); return; }
		} else {
			data.exercises.push({ name, type, unit: type === 'Cardio' ? 'km' : type === 'Bodyweight' ? measure : '', video, about });
			said = `Added ${name}.`;
		}
		queue({ type: 'exercises' });
		$('new-exercise').close();
		renderExercisePicker();
		renderExerciseList();
		if (changingName && form && form.exercise === name) { if (!editing) { $('exercise').value = name; startExercise(name); } else showVideo(exercise(name)); }
		else if (!changingName && addedFromPicker) { editing = null; $('exercise').value = name; startExercise(name); }
		renderDay();
		say(said);
		sync();
	});

	$('copy-script').addEventListener('click', async () => {
		const button = $('copy-script');
		try {
			const text = fetch('/assets/js/projects/2026-12b/sheet-script.gs').then(r => { if (!r.ok) throw new Error(); return r.text(); });
			// Safari needs the copy to start right at the tap, so it's given the download to wait for
			if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then(t => new Blob([t], { type: 'text/plain' })) })]);
			else await navigator.clipboard.writeText(await text);
			button.textContent = 'Copied';
		} catch (e) {
			button.textContent = 'Couldn\u2019t copy';
			open('/assets/js/projects/2026-12b/sheet-script.gs', '_blank', 'noopener');
		}
		setTimeout(() => { button.textContent = 'Copy the script'; }, 2000);
	});

	$('export').addEventListener('click', () => {
		const cell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
		const lines = [Workouts.SET_COLUMNS.map(c => c[0])].concat(Workouts.sorted(data.entries).reverse().flatMap(Workouts.rows));
		const videoLink = el('a', { href: URL.createObjectURL(new Blob([lines.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })), download: `workouts-${today()}.csv` });
		videoLink.click();
		setTimeout(() => URL.revokeObjectURL(videoLink.href), 60000);
	});

	// ── Starting up ──────────────────────────────

	function renderAll() {
		renderExercisePicker();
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
	document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - data.lastSync > 60000) sync(); });
})();
