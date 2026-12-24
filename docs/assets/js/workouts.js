// ═════════════════════════════════════════════
// Workouts as data: Sheet rows, summaries and progress. Nothing here touches the page.
// ═════════════════════════════════════════════
const Workouts = (function () {
	const KG_PER_LB = 0.45359237, KM_PER_UNIT = { km: 1, mi: 1.609344, m: 0.001 };
	const SETS = 'Sets', EXERCISES = 'Exercises';

	// The Sheet's columns, with their number formats ('@' is plain text)
	const SET_COLUMNS = [
		['Entry ID', '@'], ['Date', 'yyyy-mm-dd'], ['Exercise', '@'], ['Modifiers', '@'], ['Type', '@'], ['Set', '0'],
		['Weight', 'General'], ['Unit', '@'], ['Weight (kg)', 'General'], ['Reps', '0'], ['Hold (sec)', 'General'],
		['Time (min)', 'General'], ['Distance', 'General'], ['Distance unit', '@'], ['Intensity', 'General'],
		['Notes', '@'], ['Logged', '@'],
	];
	const EXERCISE_COLUMNS = [['Name', '@'], ['Type', '@'], ['Unit', '@'], ['Video', '@'], ['Description', '@'], ['Modifiers', '@']];

	// The kinds of exercise, in the order they're listed. Bodyweight ones count reps or time held
	// (their unit is 'reps' or 'time'); Cardio's unit is its distance unit.
	const TYPES = [['Weights', 'Weights'], ['Bodyweight', 'Bodyweight'], ['Cardio', 'Cardio'], ['Yoga', 'Yoga & stretching']];
	const BY_NAME = TYPES.slice().sort((a, b) => a[1].localeCompare(b[1]));  // categories in lists, A to Z
	const typeOf = v => TYPES.some(t => t[0] === v) ? v : 'Weights';
	const typeName = v => (TYPES.find(t => t[0] === v) || TYPES[0])[1];
	const timed = e => e.sets.some(s => s.hold !== '' && s.hold !== undefined);  // a Bodyweight workout counted in seconds

	const STARTERS = ['Bench press', 'Bent-over rows', 'Bicep curls', 'Chest fly', 'Deadlifts', 'Goblet squats', 'Lateral raise',
		'Overhead extensions', 'Overhead press', 'Pullovers', 'Side raise', 'Split squats', 'Wrist curl']
		.map(name => ({ name, type: 'Weights', unit: '', video: '' }))
		.concat(BODYWEIGHT_STARTERS())
		.concat([['Indoor cycling', 'km'], ['Jogging', 'km'], ['Swimming', 'm'], ['Walking', 'km']].map(([name, unit]) => ({ name, type: 'Cardio', unit, video: '' })))
		.concat([{ name: 'Yoga', type: 'Yoga', unit: '', video: '' }]);
	function BODYWEIGHT_STARTERS() {
		return [['Crunches', 'reps'], ['Plank', 'time'], ['Push-ups', 'reps'], ['Sit-ups', 'reps']].map(([name, unit]) => ({ name, type: 'Bodyweight', unit, video: '' }));
	}

	const toNumber = v => {
		const s = String(v === null || v === undefined ? '' : v).trim().replace(',', '.');
		if (s === '') return '';
		const n = Number(s);
		return Number.isFinite(n) ? n : '';
	};
	const round = (n, places = 2) => Math.round(n * 10 ** places) / 10 ** places;
	const format = n => n === '' ? '' : String(round(n, 2));
	const toKg = (weight, unit) => unit === 'lb' ? weight * KG_PER_LB : weight;
	const inUnit = (weightKg, unit) => unit === 'lb' ? weightKg / KG_PER_LB : weightKg;

	// A workout's modifiers (incline, dumbbell…). Workouts logged before there were any have none.
	const modifiersOf = entry => (entry && entry.modifiers) || [];
	const sameModifiers = (a, b) => a.join() === b.join();

	// ── To and from the Sheet ────────────────────

	function rows(entry) {
		return entry.sets.map((s, i) => {
			const t = entry.type, w = t === 'Weights' ? s.weight : '', d = t === 'Cardio' ? s.distance : '';
			const has = v => v === undefined ? '' : v;
			return [entry.id, entry.date, entry.exercise, modifiersOf(entry).join(', '), t, i + 1,
				w, w === '' ? '' : s.unit, w === '' ? '' : round(toKg(w, s.unit)), t === 'Weights' || t === 'Bodyweight' ? has(s.reps) : '', t === 'Bodyweight' ? has(s.hold) : '',
				t === 'Cardio' || t === 'Yoga' ? has(s.duration) : '', d, d === '' ? '' : s.distUnit, t === 'Cardio' ? has(s.intensity) : '',
				i === 0 ? entry.notes : '', entry.logged];
		});
	}

	function fromTable(table) {
		const entries = {};
		if (!table || !table.rows) return entries;
		const at = {};
		table.headers.forEach((name, i) => { at[name] = i; });
		const get = (row, name) => at[name] === undefined ? '' : row[at[name]];
		for (const row of table.rows) {
			const id = String(get(row, 'Entry ID')).trim();
			if (!id) continue;
			const e = entries[id] || (entries[id] = {
				id, date: String(get(row, 'Date')).slice(0, 10), exercise: String(get(row, 'Exercise')), modifiers: MasterList.inOrder(MasterList.list(String(get(row, 'Modifiers')))),
				type: typeOf(get(row, 'Type')), notes: '', logged: String(get(row, 'Logged')), sets: [],
			});
			if (!e.notes && get(row, 'Notes') !== '') e.notes = String(get(row, 'Notes'));
			const unit = get(row, 'Unit') === 'lb' ? 'lb' : 'kg', distUnit = String(get(row, 'Distance unit'));
			e.sets.push({
				n: toNumber(get(row, 'Set')) || e.sets.length + 1,
				weight: toNumber(get(row, 'Weight')), unit, reps: toNumber(get(row, 'Reps')), hold: toNumber(get(row, 'Hold (sec)')),
				duration: toNumber(get(row, 'Time (min)')), intensity: toNumber(get(row, 'Intensity')),
				distance: toNumber(get(row, 'Distance')), distUnit: KM_PER_UNIT[distUnit] ? distUnit : 'km',
			});
		}
		for (const e of Object.values(entries)) {
			e.sets.sort((a, b) => a.n - b.n);
			e.sets.forEach(s => { delete s.n; });
		}
		return entries;
	}

	function exercisesFrom(table) {
		if (!table || !table.rows) return [];
		const i = name => table.headers.indexOf(name), seen = new Set(), list = [];
		for (const row of table.rows) {
			const name = String(row[i('Name')] === undefined ? '' : row[i('Name')]).trim();
			if (!name || seen.has(name.toLowerCase())) continue;
			seen.add(name.toLowerCase());
			const type = typeOf(row[i('Type')]), unit = String(row[i('Unit')] || '');
			list.push({ name, type, unit: type === 'Bodyweight' && unit !== 'time' ? 'reps' : unit, video: i('Video') < 0 ? '' : String(row[i('Video')] || '').trim(), about: i('Description') < 0 ? '' : String(row[i('Description')] || '').trim(), fits: i('Modifiers') < 0 ? [] : MasterList.list(String(row[i('Modifiers')] || '')) });
		}
		return list;
	}

	// ── Reading entries ──────────────────────────

	const newestFirst = (a, b) => b.date.localeCompare(a.date) || String(b.logged).localeCompare(String(a.logged));
	const sorted = entries => Object.values(entries).sort(newestFirst);
	// The last time you did an exercise; with modifiers given, the last time with just those
	const latest = (entries, exercise, except, modifiers) => sorted(entries).find(e => e.exercise === exercise && e.id !== except && (!modifiers || sameModifiers(modifiersOf(e), modifiers)));
	// Each set of modifiers an exercise has been logged with, the last used first
	function versions(entries, exercise) {
		const all = new Map();
		for (const e of sorted(entries)) if (e.exercise === exercise && !all.has(modifiersOf(e).join())) all.set(modifiersOf(e).join(), modifiersOf(e));
		return [...all.values()];
	}

	function summary(entry) {
		if (entry.type === 'Yoga') {
			const s = entry.sets[0] || {};
			return s.duration !== '' && s.duration !== undefined ? `${format(s.duration)} min` : 'No details';
		}
		if (entry.type === 'Bodyweight') {
			const secs = timed(entry), groups = [];
			for (const s of entry.sets) {
				const v = secs ? s.hold : s.reps, label = v === '' || v === undefined ? '?' : format(v) + (secs ? ' s' : '');
				const last = groups[groups.length - 1];
				if (last && last.label === label) last.count++; else groups.push({ label, count: 1 });
			}
			return groups.map(g => `${g.count} × ${g.label}`).join(', ');
		}
		if (entry.type === 'Cardio') {
			const s = entry.sets[0] || {};
			return [s.duration !== '' && `${format(s.duration)} min`, s.distance !== '' && `${format(s.distance)} ${s.distUnit}`,
				s.intensity !== '' && `intensity ${format(s.intensity)}`].filter(Boolean).join(' · ') || 'No details';
		}
		// Sets in a row that match are counted together: 3 × 10 at 20 kg
		const groups = [];
		for (const s of entry.sets) {
			const label = (s.reps === '' ? '? reps' : format(s.reps)) + (s.weight === '' ? '' : ` at ${format(s.weight)} ${s.unit}`);
			const last = groups[groups.length - 1];
			if (last && last.label === label) last.count++; else groups.push({ label, count: 1 });
		}
		return groups.map(g => `${g.count} × ${g.label}`).join(', ');
	}

	// ── Progress ─────────────────────────────────

	const METRICS = {
		Weights: [['heaviest', 'Heaviest'], ['total', 'Total lifted'], ['reps', 'Total reps']],
		Cardio: [['duration', 'Time'], ['distance', 'Distance'], ['intensity', 'Intensity']],
		Bodyweight: [['reps', 'Total reps'], ['best', 'Most in a set']],
		BodyweightTime: [['hold', 'Total time'], ['longest', 'Longest hold']],
		Yoga: [['duration', 'Time']],
	};

	// One value per day. unit: kg or lb for weights, km, mi or m for distance. modifiers: only the workouts with just those.
	function series(entries, exercise, metric, unit, modifiers) {
		const days = {};
		for (const e of Object.values(entries)) {
			if (e.exercise !== exercise || (modifiers && !sameModifiers(modifiersOf(e), modifiers))) continue;
			const best = days[e.date] || (days[e.date] = []);
			for (const set of e.sets) {
				let value = '';
				if (metric === 'heaviest' && set.weight !== '') value = inUnit(toKg(set.weight, set.unit), unit);
				if (metric === 'total' && set.weight !== '' && set.reps !== '') value = inUnit(toKg(set.weight, set.unit), unit) * set.reps;
				if (metric === 'reps' && set.reps !== '') value = set.reps;
				if (metric === 'best' && set.reps !== '') value = set.reps;
				if ((metric === 'hold' || metric === 'longest') && set.hold !== '' && set.hold !== undefined) value = set.hold;
				if (metric === 'duration' && set.duration !== '') value = set.duration;
				if (metric === 'distance' && set.distance !== '') value = set.distance * KM_PER_UNIT[set.distUnit] / KM_PER_UNIT[unit];
				if (metric === 'intensity' && set.intensity !== '') value = set.intensity;
				if (value !== '') best.push(value);
			}
		}
		const sum = v => v.reduce((a, b) => a + b, 0);
		const combine = ['heaviest', 'best', 'longest'].includes(metric) ? v => Math.max(...v) : metric === 'intensity' ? v => sum(v) / v.length : sum;
		return Object.keys(days).filter(d => days[d].length).sort().map(date => ({ date, value: round(combine(days[date])) }));
	}

	// A line chart, drawn at the size it will show
	function chart(points, width, label) {
		const height = 220, left = 46, right = 12, top = 12, bottom = 28;
		const time = d => new Date(d + 'T12:00').getTime();
		const t0 = time(points[0].date), t1 = time(points[points.length - 1].date);
		let lo = Math.min(...points.map(p => p.value)), hi = Math.max(...points.map(p => p.value));
		if (lo === hi) { lo -= Math.max(1, lo * 0.1); hi += Math.max(1, hi * 0.1); }
		const pad = (hi - lo) * 0.08;
		lo = Math.max(0, lo - pad); hi += pad;
		const x = d => t1 === t0 ? (left + width - right) / 2 : left + (time(d) - t0) / (t1 - t0) * (width - left - right);
		const y = v => top + (hi - v) / (hi - lo) * (height - top - bottom);
		const short = d => new Date(d + 'T12:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
		const ticks = [hi, (hi + lo) / 2, lo].map(v => `<line class="grid" x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${format(round(v, v < 10 ? 1 : 0))}</text>`).join('');
		const line = points.length > 1 ? `<polyline class="line" points="${points.map(p => `${x(p.date)},${y(p.value)}`).join(' ')}"/>` : '';
		const dots = points.map(p => `<circle cx="${x(p.date)}" cy="${y(p.value)}" r="${points.length > 40 ? 2.5 : 4}"><title>${short(p.date)}: ${format(p.value)} ${label}</title></circle>`).join('');
		const dates = `<text x="${left}" y="${height - 6}">${short(points[0].date)}</text>` + (points.length > 1 ? `<text x="${width - right}" y="${height - 6}" text-anchor="end">${short(points[points.length - 1].date)}</text>` : '');
		return `<svg width="${width}" height="${height}" role="img" aria-label="Chart">${ticks}${line}${dots}${dates}</svg>`;
	}

	return { SETS, EXERCISES, SET_COLUMNS, EXERCISE_COLUMNS, STARTERS, BODYWEIGHT_STARTERS, TYPES, BY_NAME, typeName, timed, METRICS, toNumber, round, format, rows, fromTable, exercisesFrom, modifiersOf, sameModifiers, sorted, latest, versions, summary, series, chart };
})();
