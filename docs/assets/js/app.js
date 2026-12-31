Tracker.start(function () {
	const { $, el, newId, today, growToFit, pencilButton, binButton, saved, saveRows, replaceRows, deleteRows, view, say, ask, askDelete, formProblem, connectionSettings, downloadCsv, keepSyncing } = Tracker;  // the parts every tracker shares
	const STORAGE_KEY = 'workout-tracker';
	const niceDate = date => Tracker.niceDate(date, { weekday: true });
	const titleOf = entry => MasterList.fullName(entry.exercise, Workouts.modifiersOf(entry));  // 'Incline dumbbell bench press'

	// ── What's kept on this device ───────────────
	// entries: every workout. queue: changes the Sheet hasn't got yet.

	const { data, keep } = saved(STORAGE_KEY, { entries: {}, exercises: Workouts.STARTERS.slice(), queue: [], lastSync: 0 });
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

	// ── Syncing with the Sheet ───────────────────

	// Your unit and weight steps go to the Sheet too, so every device has them
	const PREFERENCES = 'Workout settings', PREFERENCE_COLUMNS = [['Setting', '@'], ['Value', '@']], PREFERENCE_NAMES = [['unit', 'Default unit'], ['stepKg', 'Weight step (kg)'], ['stepLb', 'Weight step (lb)']];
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
		if (op.type === 'save') return data.entries[op.id] && saveRows(Workouts.SETS, Workouts.SET_COLUMNS, Workouts.rows(data.entries[op.id]));
		if (op.type === 'delete') return deleteRows(Workouts.SETS, 'Entry ID', [op.id]);
		if (op.type === 'prefs') return replaceRows(PREFERENCES, PREFERENCE_COLUMNS, PREFERENCE_NAMES.map(([k, name]) => [name, String(data.settings[k])]));
		if (op.type === 'exercises') return replaceRows(Workouts.EXERCISES, Workouts.EXERCISE_COLUMNS, data.exercises.map(e => [e.name, e.type, e.unit, e.video || '', e.about || '', (e.fits || []).join(', ')]));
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
			data.entries = syncer.merge(Workouts.fromTable(tables[Workouts.SETS]), data.entries);
			const list = Workouts.exercisesFrom(tables[Workouts.EXERCISES]);
			if (list.length && !data.queue.some(op => op.type === 'exercises')) data.exercises = list;
			else if (!list.length) { queue({ type: 'exercises' }); }
			const prefs = preferencesFrom(tables[PREFERENCES]);
			if (prefs && !data.queue.some(op => op.type === 'prefs')) Object.assign(data.settings, prefs);
			else if (!prefs) { queue({ type: 'prefs' }); }
		},
		everything: () => Object.keys(data.entries).map(id => ({ type: 'save', id })).concat([{ type: 'exercises' }, { type: 'prefs' }]),
		render: () => { renderAll(); },
		shown: () => connectionPart.showNudge(),
	});
	const { queue, run: sync, show: showSync } = syncer;

	// ── Views ────────────────────────────────────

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

	// Starts a workout with your modifiers and sets from last time; or with these modifiers, and your sets
	// from the last time you used just those
	function startExercise(name, from, modifiers) {
		const found = exercise(name), type = from ? from.type : found ? found.type : 'Weights';
		const last = from || Workouts.latest(data.entries, name, editing, modifiers);
		modifiers = modifiers || Workouts.modifiersOf(last);
		const copy = s => ({ weight: s.weight, unit: s.unit, reps: s.reps, hold: s.hold === undefined ? '' : s.hold, duration: s.duration, intensity: s.intensity, distance: s.distance, distUnit: s.distUnit });
		// Editing shows every set. A new workout starts with one set, at the weight and reps you used last
		let sets = last && last.sets.length ? (from ? last.sets : last.sets.slice(-1)).map(copy) : [];
		if (type === 'Cardio') sets = [sets[0] || { duration: '', intensity: '', distance: '', distUnit: (found && found.unit) || 'km' }];
		if (type === 'Yoga') sets = [sets[0] || { duration: '' }];
		// Bodyweight: reps or seconds held, as the exercise is set up (or as it was logged, when editing)
		const secs = type === 'Bodyweight' && (from ? Workouts.timed(from) : found ? found.unit === 'time' : last ? Workouts.timed(last) : false);
		if (type === 'Bodyweight' && !sets.length) sets = [{ reps: '', hold: '' }];
		if (type === 'Weights' && !sets.length) {
			const any = Workouts.latest(data.entries, name);  // new modifiers: still in the unit you use for it
			sets = [{ weight: '', unit: (found && found.unit) || (any && any.sets[0] && any.sets[0].unit) || data.settings.unit, reps: '' }];
		}
		form = { exercise: name, type, secs, sets, modifiers: modifiers.slice(), touched: !!from, notes: from ? from.notes : '', unit: sets[0].unit || data.settings.unit, distUnit: sets[0].distUnit || 'km' };
		showVideo(found);
		showLastTime();
		renderModifiers();
		renderForm();
	}

	// What you did last time, with the same modifiers if you have before
	function showLastTime() {
		const past = modifiers => Workouts.latest(data.entries, form.exercise, null, modifiers), same = past(form.modifiers), any = same || past();
		const said = entry => `${niceDate(entry.date)}: ${Workouts.summary(entry)}`;
		$('last-time').textContent = editing ? '' : same ? `Last time, ${said(same)}`
			: any ? `First time ${form.modifiers.length ? 'with these modifiers' : 'with no modifiers'}. ${titleOf(any)}, ${said(any)}` : 'First time logging this one.';
	}

	// ── Modifiers ────────────────────────────────
	// Pills in groups (equipment, angle, grip…), one from each. Only the ones that suit the exercise.

	function renderModifiers() {
		const groups = form ? MasterList.choices(form.exercise, (exercise(form.exercise) || {}).fits, form.modifiers).map(([group, names]) => [group, names.slice()]) : [];
		// Any it was logged with that aren't offered (typed into the Sheet, say) are still shown, so they can be taken off
		for (const name of form ? form.modifiers : []) {
			if (groups.some(([, names]) => names.includes(name))) continue;
			const known = MasterList.MODIFIERS.find(m => m.name === name), label = known ? known.group : name;
			const group = groups.find(([other]) => other === label);
			if (group) group[1].push(name); else groups.push([label, [name]]);
		}
		$('modifiers').hidden = !groups.length;
		$('modifier-groups').replaceChildren(...groups.map(([group, names]) => {
			const pills = el('div', { className: 'choices' }, ...names.map(name => {
				const input = el('input', { type: 'radio', name: `modifier-${group}`, value: name, checked: form.modifiers.includes(name) });
				return el('label', {}, input, el('span', { textContent: name }));
			}));
			pills.dataset.unpick = '';  // tapping a picked one takes it off (choices.js)
			return el('fieldset', { className: 'modifier-group' }, el('legend', { textContent: group }), pills);
		}));
		showModifiers();
	}
	const showModifiers = () => { $('modifiers-picked').textContent = form && form.modifiers.length ? MasterList.version(form.modifiers) : 'none'; };
	$('modifier-groups').addEventListener('change', event => {
		const ticked = [...$('modifier-groups').querySelectorAll('input:checked')].map(input => input.value), picked = MasterList.together(ticked);
		if (form.touched) {
			form.modifiers = picked;
			showLastTime();
			renderModifiers();
		} else {
			// Nothing typed yet: fill in the sets from the last time with these
			const notes = form.notes;
			startExercise(form.exercise, null, picked);
			form.notes = $('notes').value = notes;
		}
		// The pills were made again: go back to the one tapped
		const again = [...$('modifier-groups').querySelectorAll('input')].find(input => input.value === event.target.value);
		if (again) again.focus({ preventScroll: true });
	});

	// ── What an exercise is, and its muscles ─────
	// From the master list (exercises.js), for any exercise whose name matches one there

	const INFO_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 16.5v-5"/><path d="M12 7.6v.01"/></svg>';
	function openExerciseGuide(name, modifiers = []) {
		const about = MasterList.about(name, modifiers);
		if (!about) return;
		const inWords = muscles => MasterList.named(muscles).map((name, i) => i ? name[0].toLowerCase() + name.slice(1) : name).join(', ');
		$('exercise-guide-title').textContent = MasterList.fullName(name, modifiers);
		const listed = MasterList.find(name).exercise.name;
		$('exercise-guide-listed').hidden = name.toLowerCase() === listed.toLowerCase();
		$('exercise-guide-listed').textContent = `In the list as ${listed}.`;
		$('body-front').replaceChildren(Body.draw('front', about.main, about.helps));
		$('body-back').replaceChildren(Body.draw('back', about.main, about.helps));
		$('main-muscles').textContent = inWords(about.main);
		$('helping-muscles').textContent = inWords(about.helps);
		$('helping-row').hidden = !about.helps.length;
		$('exercise-guide-how').textContent = about.how;
		$('modifier-notes').hidden = !about.notes.length;
		$('modifier-notes-list').replaceChildren(...about.notes.flatMap(([modifier, note]) => [el('dt', { textContent: modifier }), el('dd', { textContent: note })]));
		$('exercise-guide').showModal();
		$('exercise-guide').querySelector('.dialog-body').scrollTop = 0;
	}
	$('open-exercise-guide').addEventListener('click', () => { if (form) openExerciseGuide(form.exercise, form.modifiers); });
	function infoButton(name) {
		const button = el('button', { type: 'button', className: 'icon-btn', innerHTML: INFO_ICON });
		button.setAttribute('aria-label', `About ${name}`);
		button.addEventListener('click', () => openExerciseGuide(name));
		return button;
	}

	function clearForm() {
		form = null;
		editing = null;
		$('exercise').value = '';
		$('last-time').textContent = '';
		$('modifiers').open = false;
		showVideo(null);
		renderModifiers();
		renderForm();
	}

	// The demo video for the exercise, if it has one: opens in the YouTube app, or a new tab
	function showVideo(ex) {
		$('open-exercise-guide').hidden = !(form && MasterList.find(form.exercise));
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
			form.touched = true;
			write(next);
		};
		const minus = el('button', { type: 'button', textContent: '−' }), plus = el('button', { type: 'button', textContent: '+' });
		minus.setAttribute('aria-label', 'Less ' + label);
		plus.setAttribute('aria-label', 'More ' + label);
		minus.addEventListener('click', () => bump(-1));
		plus.addEventListener('click', () => bump(1));
		input.addEventListener('input', () => { form.touched = true; write(Workouts.toNumber(input.value)); });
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
	$('notes').addEventListener('input', () => { form.notes = $('notes').value; growToFit($('notes')); });
	$('add-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.touched = true;
		form.sets.push({ weight: last.weight, unit: form.unit, reps: last.reps });
		renderForm();  // no focus, so the keyboard stays closed
	});
	$('add-bodyweight-set').addEventListener('click', () => {
		const last = form.sets[form.sets.length - 1];
		form.touched = true;
		form.sets.push({ reps: last.reps, hold: last.hold });
		renderForm();
	});

	// Two workouts are the same if nothing you can change differs
	const same = (a, b) => JSON.stringify([a.date, a.exercise, Workouts.modifiersOf(a), a.notes, a.sets]) === JSON.stringify([b.date, b.exercise, Workouts.modifiersOf(b), b.notes, b.sets]);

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
		const entry = { id: editing || newId(), date: $('date').value || today(), exercise: form.exercise, modifiers: form.modifiers, type: form.type, notes: form.notes.trim(), logged: old ? old.logged : new Date().toISOString(), sets };
		if (old && same(old, entry)) { clearForm(); return; }  // nothing changed: just close it
		data.entries[entry.id] = entry;
		queue({ type: 'save', id: entry.id });
		say(`${old ? 'Updated' : 'Saved'} ${titleOf(entry)}.`);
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
		$('editing-name').textContent = `${titleOf(entry)}, ${niceDate(entry.date)}`;
		startExercise(entry.exercise, entry);
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	$('cancel-edit').addEventListener('click', () => clearForm());
	$('delete').addEventListener('click', () => {
		const entry = data.entries[editing];
		if (!entry) return;
		const change = type => { queue({ type, id: entry.id }); renderAll(); sync(); };
		askDelete('workout', {
			name: titleOf(entry),
			details: niceDate(entry.date),
			remove: () => { delete data.entries[entry.id]; clearForm(); change('delete'); },
			restore: () => { data.entries[entry.id] = entry; change('save'); },
		});
	});

	// A day's workouts, each with an Edit button
	function dayBlock(date, entries, heading) {
		return el('div', { className: 'day' },
			el('p', { className: 'day-name', textContent: heading || niceDate(date) }),
			...entries.map(e => {
				const button = pencilButton(`Edit ${titleOf(e)}`, () => edit(e.id));
				return el('div', { className: 'entry' },
					el('div', {}, el('b', { textContent: titleOf(e) }), el('span', { className: 'muted', textContent: Workouts.summary(e) }), ...(e.notes ? [el('span', { className: 'muted', textContent: e.notes })] : [])),
					button);
			}));
	}

	function renderDay() {
		const date = $('date').value || today();
		const list = Workouts.sorted(data.entries).filter(e => e.date === date).reverse();  // in the order you did them
		$('day-summary').replaceChildren(...(list.length ? [dayBlock(date, list, date === today() ? 'Today so far' : `Saved for ${niceDate(date)}`)] : []));
	}
	$('date').addEventListener('change', () => { if (form && !editing && !form.touched) startExercise(form.exercise, null, form.modifiers); renderDay(); });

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
	const pickedVersion = {};  // which modifiers are charted for each exercise; '*' is all of them together. Starts with the last used
	function renderProgress() {
		const done = [...new Set(Object.values(data.entries).map(e => e.exercise))];
		const of = type => done.filter(n => (Workouts.latest(data.entries, n) || {}).type === type).sort((a, b) => a.localeCompare(b));
		fillSelect($('progress-exercise'), Workouts.BY_NAME.map(([type, label]) => [label, of(type)]));
		const name = $('progress-exercise').value;
		if (!name) {
			$('progress-metric').replaceChildren();
			$('progress-version').replaceChildren();
			$('stats').replaceChildren();
			$('chart').replaceChildren(el('p', { className: 'muted', textContent: 'Log a workout to see your progress here.' }));
			return;
		}
		// Each version has its own line, so 20 kg on an incline doesn't look like a step back from 40 kg flat
		const versions = Workouts.versions(data.entries, name), key = modifiers => modifiers.join();
		if (pickedVersion[name] === undefined || (pickedVersion[name] !== '*' && !versions.some(v => key(v) === pickedVersion[name]))) pickedVersion[name] = key(versions[0]);
		const version = versions.length > 1 ? versions.find(v => key(v) === pickedVersion[name]) : undefined;  // none picked: all together
		$('progress-version').hidden = versions.length < 2;
		$('progress-version').replaceChildren(...(versions.length < 2 ? [] : versions).map(modifiers => {
			const input = el('input', { type: 'radio', name: 'version', value: key(modifiers), checked: modifiers === version });
			input.addEventListener('change', () => { pickedVersion[name] = input.checked ? input.value : '*'; renderProgress(); });
			return el('label', {}, input, el('span', { textContent: MasterList.version(modifiers) || 'No modifiers' }));
		}));
		const last = Workouts.latest(data.entries, name, null, version), type = last.type === 'Bodyweight' && Workouts.timed(last) ? 'BodyweightTime' : last.type, options = Workouts.METRICS[type];
		const chosen = metric[type] && options.some(o => o[0] === metric[type]) ? metric[type] : options[0][0];
		$('progress-metric').replaceChildren(...options.map(([value, label]) => {
			const input = el('input', { type: 'radio', name: 'metric', value, checked: value === chosen });
			input.addEventListener('change', () => { metric[type] = value; renderProgress(); });
			return el('label', {}, input, el('span', { textContent: label }));
		}));
		const unit = chosen === 'distance' ? last.sets[0].distUnit : data.settings.unit;
		const label = { heaviest: unit, total: unit, reps: 'reps', best: 'reps', hold: 's', longest: 's', duration: 'min', distance: unit, intensity: '' }[chosen];
		const points = Workouts.series(data.entries, name, chosen, unit, version);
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

	// ── Settings ─────────────────────────────────

	function openSettings() {
		document.querySelector(`[name=default-unit][value=${data.settings.unit}]`).checked = true;
		$('step-kg').value = data.settings.stepKg;
		$('step-lb').value = data.settings.stepLb;
		connectionPart.fill();
		renderExerciseList();
		$('settings').showModal();
	}
	$('open-settings').addEventListener('click', openSettings);

	// ── The Sheet connection ─────────────────────
	// Once connected, the address and key are put away until you tap Edit.

	const connectionPart = connectionSettings({
		syncer,
		get: () => data.settings,
		set: changed => { Object.assign(data.settings, changed); keep(); },
		syncing: 'Your workouts are syncing', staying: 'Your workouts stay here',
	});
	const preferencesChanged = () => { queue({ type: 'prefs' }); sync(); };
	document.querySelectorAll('[name=default-unit]').forEach(r => r.addEventListener('change', () => { data.settings.unit = r.value; preferencesChanged(); }));
	for (const [id, key] of [['step-kg', 'stepKg'], ['step-lb', 'stepLb']]) {
		$(id).addEventListener('change', () => { const v = Workouts.toNumber($(id).value); if (v > 0) { data.settings[key] = v; preferencesChanged(); } else $(id).value = data.settings[key]; });
	}

	// ── Merging variations ───────────────────────
	// An exercise that's really another with a modifier ('Decline push-ups'), or another by a second name
	// ('Side raise'), can be merged: its workouts move over, and gain the modifiers.

	function mergeable() {
		const found = [];
		for (const item of data.exercises) {
			const match = MasterList.find(item.name);
			if (!match) continue;
			const plain = data.exercises.filter(x => { const m = MasterList.find(x.name); return m && m.exercise === match.exercise && !m.modifiers.length && x.type === item.type && (x.type !== 'Bodyweight' || x.unit === item.unit); });
			const home = plain.find(x => x.name === match.exercise.name) || plain[0];
			if (home === item) continue;
			if (!home && (!match.modifiers.length || exercise(match.exercise.name))) continue;  // the name is taken by one counted another way
			found.push({ item, into: home ? home.name : match.exercise.name, modifiers: match.modifiers });
		}
		return found.sort((a, b) => byName(a.item, b.item));
	}
	function merge({ item, into, modifiers }) {
		const moved = Object.values(data.entries).filter(e => e.exercise === item.name).map(e => ({ id: e.id, before: Workouts.modifiersOf(e) }));
		const home = exercise(into), homeBefore = home && { ...home };
		const changed = () => { queue({ type: 'exercises' }); clearForm(); renderAll(); renderExerciseList(); sync(); };
		const put = (id, name, all) => { const e = data.entries[id]; if (e) { e.exercise = name; e.modifiers = all; queue({ type: 'save', id }); } };
		for (const { id, before } of moved) put(id, into, MasterList.inOrder([...modifiers, ...before]));
		data.exercises = data.exercises.filter(x => x.name !== item.name);
		if (home) Object.assign(home, { video: home.video || item.video || '', about: home.about || item.about || '' });
		else data.exercises.push({ ...item, name: into });
		changed();
		say(`Merged ${item.name} into ${into}.`, () => {
			for (const { id, before } of moved) put(id, item.name, before);
			data.exercises = [...data.exercises.filter(x => x.name !== into && x.name !== item.name), ...(homeBefore ? [homeBefore] : []), item];
			changed();
			say('They\u2019re apart again.');
		});
	}
	function renderMerges() {
		const all = mergeable();
		$('merges').hidden = !all.length;
		$('merge-list').replaceChildren(...all.map(one => {
			const { item, into, modifiers } = one, count = Object.values(data.entries).filter(e => e.exercise === item.name).length;
			const version = MasterList.version(modifiers).toLowerCase(), result = `${into}${version ? `, ${version}` : ''}`, workouts = count === 1 ? '1 workout' : `${count} workouts`;
			const button = el('button', { type: 'button', textContent: 'Merge' });
			button.setAttribute('aria-label', `Merge ${item.name} into ${into}`);
			button.addEventListener('click', () => {
				const home = exercise(into), lost = [home && home.about && item.about ? 'description' : '', home && home.video && item.video ? 'video link' : ''].filter(Boolean).join(' and ');
				ask(`Merge into ${into}?`, () => merge(one), { name: item.name, details: `${workouts}, shown from now on as ${MasterList.fullName(into, modifiers)}`,
					text: `${lost ? `${into} keeps its own ${lost}, so this one\u2019s ${lost === 'description and video link' ? 'are' : 'is'} dropped. ` : ''}You can undo it for a few seconds afterwards.`, yes: 'Merge', no: 'Keep apart' });
			});
			return el('div', { className: 'list-item' }, el('span', { className: 'exercise-name' }, item.name, el('span', { className: 'muted exercise-details', textContent: `\u2192 ${result} \u00b7 ${workouts}` })), button);
		}));
	}

	function renderExerciseList() {
		renderMerges();
		$('exercise-list').replaceChildren(...Workouts.BY_NAME.filter(([type]) => data.exercises.some(e => e.type === type)).map(([type, label]) => el('div', { className: 'exercise-group' },
			el('h4', { textContent: label }),
			...data.exercises.filter(item => item.type === type).sort(byName).map(item => {
			const edit = pencilButton(`Edit ${item.name}`, () => openExercise(true, item));
			const remove = binButton(`Delete ${item.name}`, () => {
				const change = () => { queue({ type: 'exercises' }); renderExerciseList(); renderExercisePicker(); sync(); };
				const others = () => data.exercises.filter(x => x.name !== item.name);  // by name: a sync may have brought a fresh copy
				askDelete('exercise', {
					name: item.name,
					text: 'Its history stays.',
					remove: () => { data.exercises = others(); change(); },
					restore: () => { data.exercises = [...others(), item]; change(); },
				});
			});
			const bits = [type === 'Bodyweight' ? (item.unit === 'time' ? 'time held' : 'reps') : '', item.about ? 'description' : '', item.video ? 'video' : ''].filter(Boolean).join(' · ');
			return el('div', { className: 'list-item' }, el('span', { className: 'exercise-name' }, item.name, ...(bits ? [el('span', { className: 'muted exercise-details', textContent: bits })] : [])), el('span', { className: 'item-buttons' }, ...(MasterList.find(item.name) ? [infoButton(item.name)] : []), edit, remove));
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
		const have = new Set(data.exercises.map(x => (MasterList.find(x.name) || {}).exercise));
		$('exercise-names').replaceChildren(...(existing ? [] : MasterList.EXERCISES.filter(x => !have.has(x))).map(x => el('option', { value: x.name })));
		$('new-match').hidden = true;
		fillOwnModifiers((existing && existing.fits) || []);
		$('new-exercise').showModal();
		if (!existing) $('new-name').focus();
	}
	// While naming one: suggests names from the master list, picks the type of the one it matches, and says
	// if it's one you have already with a modifier (so 'Incline bench press' needn't be added)
	function showMatch() {
		const match = MasterList.find($('new-name').value);
		let text = '';
		if (match) {
			const { exercise: found, modifiers } = match, name = $('new-name').value.trim().toLowerCase();
			const have = data.exercises.find(x => x.name !== changingName && x.name.toLowerCase() !== name && (MasterList.find(x.name) || {}).exercise === found && !MasterList.find(x.name).modifiers.length);
			if (!changingName) { document.querySelector(`[name=new-type][value=${found.type}]`).checked = true; showMeasure(); }
			text = have ? modifiers.length ? `You have ${have.name} already. You could log this as ${have.name} with the ${MasterList.version(modifiers).toLowerCase()} modifier${modifiers.length > 1 ? 's' : ''} instead.` : `This looks like ${have.name}, which you have already.`
				: 'In the list, so it gets a description and a picture of its muscles.';
		}
		$('new-match').textContent = text;
		$('new-match').hidden = !text;
	}
	$('new-name').addEventListener('input', () => { showMatch(); showOwnModifiers(); });
	// Only for one that isn't in the master list: tick the modifiers that suit it
	const ticked = () => [...$('new-modifier-groups').querySelectorAll('input:checked')].map(input => input.value);
	function showOwnModifiers() { $('new-modifiers').hidden = !!MasterList.find($('new-name').value); }
	function fillOwnModifiers(fits) {
		const groups = new Map();
		for (const { name, group } of MasterList.MODIFIERS) groups.set(group, [...(groups.get(group) || []), name]);
		$('new-modifier-groups').replaceChildren(...[...groups].map(([group, names]) => el('fieldset', { className: 'modifier-group' }, el('legend', { textContent: group }),
			el('div', { className: 'choices' }, ...names.map(name => el('label', {}, el('input', { type: 'checkbox', value: name, checked: fits.includes(name) }), el('span', { textContent: name })))))));
		$('new-modifiers').open = false;
		showOwnModifiers();
	}
	const showProblem = formProblem('new');  // said in the pop-up itself, beside the box it's about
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
		const measure = document.querySelector('[name=new-measure]:checked').value, about = $('new-about').value.trim(), fits = MasterList.find(name) ? [] : ticked();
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
			ex.fits = fits;
			if (ex.type === 'Bodyweight') ex.unit = measure;
			if (name !== ex.name) {
				// Rename: every workout under the old name moves to the new one
				for (const w of Object.values(data.entries)) if (w.exercise === ex.name) { w.exercise = name; queue({ type: 'save', id: w.id }); }
				if (form && form.exercise === ex.name) form.exercise = name;
				ex.name = name;
			}
			const same = ['name', 'video', 'about', 'unit', 'fits'].every(k => String(before[k] || '') === String(ex[k] || ''));
			said = same ? '' : name !== before.name ? `Renamed ${before.name} to ${name}.` : `Saved ${name}.`;
			if (same) { $('new-exercise').close(); return; }
		} else {
			data.exercises.push({ name, type, unit: type === 'Cardio' ? 'km' : type === 'Bodyweight' ? measure : '', video, about, fits });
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

	$('export').addEventListener('click', () => {
		downloadCsv([Workouts.SET_COLUMNS.map(c => c[0])].concat(Workouts.sorted(data.entries).reverse().flatMap(Workouts.rows)), `workouts-${today()}.csv`);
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
	keepSyncing(syncer, () => data.lastSync);
});
