// ═════════════════════════════════════════════
// The drawing of the body, front and back, with an exercise's muscles coloured in.
//   Body.draw('front', main, helps)    an <svg>; main and helps are lists of muscles from exercises.js
// The shapes are in lib/body-highlighter. This says which shapes are which muscle.
// ═════════════════════════════════════════════
const Body = (function () {
	const WIDTH = 724, TOP = 80, HEIGHT = 1290;  // each view is this wide; the back's shapes start where the front's end

	// Each muscle: the shapes it's made of, as [name, which on the left, which on the right]; none listed means all
	const FRONT = {
		'upper chest': [['chest']], 'lower chest': [['chest']], 'front shoulders': [['deltoids']], 'side shoulders': [['deltoids']],
		'biceps': [['biceps']], 'triceps': [['triceps']], 'forearms': [['forearm']], 'abs': [['abs']], 'obliques': [['obliques']], 'traps': [['trapezius']],
		'hip flexors': [['adductors', [1], [1]]], 'inner thighs': [['adductors', [0, 2], [0, 2]]], 'quads': [['quadriceps']], 'shins': [['tibialis']], 'calves': [['calves']],
	};
	const BACK = {
		'rear shoulders': [['deltoids']], 'side shoulders': [['deltoids']], 'triceps': [['triceps']], 'forearms': [['forearm']], 'traps': [['trapezius'], ['neck']],
		'upper back': [['upper-back', [0, 2], [0, 1]]], 'lats': [['upper-back', [1], [2]]], 'lower back': [['lower-back', [1], [0]]], 'obliques': [['lower-back', [0], [1]]],
		'side glutes': [['gluteal', [0], [0]]], 'glutes': [['gluteal', [1], [1]]], 'inner thighs': [['adductors']],
		'hamstrings': [['hamstring', [1, 2, 3], [0, 1, 2]]], 'quads': [['hamstring', [0], [3]]], 'calves': [['calves']],
	};
	// Where one shape is two muscles, the area each keeps, drawn for the left side (the right is its mirror)
	const PARTS = {
		front: {
			'upper chest': 'M200 300H364V373Q300 384 200 345Z', 'lower chest': 'M200 351Q300 390 364 379V460H200Z',
			'side shoulders': 'M180 290H236Q212 340 229 410H180Z', 'front shoulders': 'M242 290H300V410H235Q218 340 242 290Z',
		},
		back: {
			'side shoulders': 'M900 290H948Q928 345 935 410H900Z', 'rear shoulders': 'M954 290H1010V410H941Q934 345 954 290Z',
		},
	};
	const CENTRE = { front: 364, back: 1085 };

	const make = (tag, set = {}, ...inside) => {
		const made = document.createElementNS('http://www.w3.org/2000/svg', tag);
		for (const [name, value] of Object.entries(set)) made.setAttribute(name, value);
		made.append(...inside);
		return made;
	};

	function draw(view, main, helps) {
		const shapes = BodyShapes[view], muscles = view === 'front' ? FRONT : BACK, used = new Set();
		const svg = make('svg', { class: 'body', viewBox: `${view === 'front' ? 0 : WIDTH} ${TOP} ${WIDTH} ${HEIGHT}`, 'aria-hidden': 'true' });  // the lists beside it say the same in words
		for (const [muscle, from] of Object.entries(muscles)) {
			const group = make('g', { class: `muscle${main.includes(muscle) ? ' main-muscle' : helps.includes(muscle) ? ' helping-muscle' : ''}`, 'data-muscle': muscle });
			group.append(make('title', {}, MasterList.MUSCLES[muscle]));
			const part = PARTS[view][muscle];
			for (const [name, left, right] of from) for (const side of ['left', 'right']) {
				const which = side === 'left' ? left : right;
				shapes[name][side].forEach((d, i) => {
					if (which && !which.includes(i)) return;
					used.add(d);
					const path = make('path', { d });
					if (part) {
						const id = `${view}-${side}-${muscle.replace(' ', '-')}`;
						svg.append(make('clipPath', { id }, make('path', side === 'left' ? { d: part } : { d: part, transform: `matrix(-1 0 0 1 ${2 * CENTRE[view]} 0)` })));
						path.setAttribute('clip-path', `url(#${id})`);
					}
					group.append(path);
				});
			}
			svg.append(group);
		}
		// What isn't a muscle here: the head, hands, knees and feet
		const rest = make('g', { class: 'rest-of-body' });
		for (const sides of Object.values(shapes)) for (const d of Object.values(sides).flat()) if (!used.has(d)) rest.append(make('path', { d }));
		svg.prepend(rest);
		return svg;
	}

	return { draw };
})();
