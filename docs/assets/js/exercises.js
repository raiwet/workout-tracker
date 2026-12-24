// ═════════════════════════════════════════════
// The master list: what each exercise is, how to do it, and the muscles it works; and the
// modifiers (incline, dumbbell, one arm…) that change one. Nothing here touches the page.
//   MasterList.find('Incline DB bench press')   { exercise, modifiers: ['Dumbbell', 'Incline'] }, or null
//   MasterList.about(name, modifiers)           how to do it, its muscles and notes, with those modifiers
//   MasterList.choices(name, type)              the modifiers to offer for it, in groups
//   MasterList.fullName(name, modifiers)        'Incline dumbbell bench press'
// Where the muscles come from is in the README.
// ═════════════════════════════════════════════
const MasterList = (function () {

	// ── Modifiers ────────────────────────────────
	// One from each group can be picked. Their names are saved with each workout, so never rename one.
	//   words: how it's written in an exercise's name       named: how it reads in a full name
	//   order: where it goes in a full name, first to last  note: what it changes, for any exercise

	const MODIFIERS = [
		{ name: 'Barbell', group: 'Equipment', order: 9, words: 'barbell, bb', note: 'Both hands share one bar, so you can usually lift the most this way.' },
		{ name: 'Dumbbell', group: 'Equipment', order: 9, words: 'dumbbell, dumb bell, db', note: 'Each side does its own work, so a stronger side can\u2019t take over.' },
		{ name: 'Kettlebell', group: 'Equipment', order: 9, words: 'kettlebell, kettle bell, kb', note: 'The weight hangs away from the handle, so your grip and wrist work harder to keep it steady.' },
		{ name: 'EZ bar', group: 'Equipment', order: 9, words: 'ez bar, ez curl bar, curl bar, ez', note: 'The bends in the bar turn your hands partway in, which many people find easier on the wrists.' },
		{ name: 'Cable', group: 'Equipment', order: 9, words: 'cable', note: 'The cable keeps pulling through the whole movement, including where a free weight would feel light.' },
		{ name: 'Machine', group: 'Equipment', order: 9, words: 'machine', note: 'The machine guides the path, so you balance less and can put your effort into the push or pull.' },
		{ name: 'Smith machine', group: 'Equipment', order: 9, words: 'smith machine, smith', note: 'The bar runs on rails, so it can\u2019t drift. Set your feet or bench to suit its path.' },
		{ name: 'Band', group: 'Equipment', order: 9, words: 'band, resistance band, banded', note: 'The band pulls harder the further it stretches, so the end of the movement is the hardest part.' },

		{ name: 'Incline', group: 'Angle', order: 5, words: 'incline, inclined', note: 'Done on a slope, or a bench with its head end raised.' },
		{ name: 'Decline', group: 'Angle', order: 5, words: 'decline, declined', note: 'Done on a slope, or a bench with its head end lowered.' },

		{ name: 'Seated', group: 'Position', order: 2, words: 'seated, sitting', note: 'Sitting takes your legs out of it and makes it harder to cheat with a swing.' },
		{ name: 'Standing', group: 'Position', order: 2, words: 'standing', note: 'Standing makes your middle work to keep you steady.' },
		{ name: 'Kneeling', group: 'Position', order: 2, words: 'kneeling, half kneeling', note: 'Kneeling takes your lower legs out of it, so you can\u2019t push off the floor.' },
		{ name: 'Lying', group: 'Position', order: 2, words: 'lying, prone', note: 'Lying down keeps the rest of your body still.' },

		{ name: 'One arm', group: 'One side at a time', order: 3, named: 'one-arm', words: 'one arm, single arm, 1 arm, one armed', helps: 'obliques', note: 'With weight on one side only, the sides of your middle work to stop you twisting or leaning.' },
		{ name: 'One leg', group: 'One side at a time', order: 3, named: 'one-leg', words: 'one leg, single leg, 1 leg, one legged, pistol', helps: 'side glutes', note: 'One leg does all the work, and the side of your hip keeps you balanced.' },
		{ name: 'Alternating', group: 'One side at a time', order: 3, words: 'alternating, alternate', note: 'One side, then the other, so each gets a short rest.' },

		{ name: 'Wide grip', group: 'Grip', order: 4, named: 'wide-grip', words: 'wide grip', note: 'Hands further apart than your shoulders. The movement is shorter.' },
		{ name: 'Close grip', group: 'Grip', order: 4, named: 'close-grip', words: 'close grip, narrow grip, close, diamond', note: 'Hands about shoulder width or closer.' },
		{ name: 'Underhand', group: 'Grip', order: 4, words: 'underhand, supinated, reverse grip', note: 'Palms facing up, or toward you.' },
		{ name: 'Overhand', group: 'Grip', order: 4, words: 'overhand, pronated', note: 'Palms facing down, or away from you.' },
		{ name: 'Neutral grip', group: 'Grip', order: 4, named: 'neutral-grip', words: 'neutral grip, hammer, hammer grip', note: 'Palms facing each other, which many people find easiest on the shoulders and wrists.' },

		{ name: 'Wide stance', group: 'Stance', order: 6, named: 'wide-stance', words: 'wide stance, sumo', helps: 'inner thighs', note: 'Feet well outside your shoulders, toes turned out. Your inner thighs help more.' },
		{ name: 'Narrow stance', group: 'Stance', order: 6, named: 'narrow-stance', words: 'narrow stance', note: 'Feet close together, which takes more bend at the ankle.' },
		{ name: 'Back foot raised', group: 'Stance', order: 6, named: 'back-foot-raised', words: 'back foot raised, rear foot elevated, bulgarian', helps: 'side glutes', note: 'Your back foot rests on a bench behind you, so the front leg carries nearly everything and balance is harder.' },

		{ name: 'Weighted', group: 'Extra or less weight', order: 1, words: 'weighted', note: 'Weight added with a belt, vest, pack or plate. Put how much in the notes.' },
		{ name: 'Assisted', group: 'Extra or less weight', order: 1, words: 'assisted', note: 'A band or machine takes some of your weight, so you can do more good ones.' },

		{ name: 'Paused', group: 'Speed', order: 0, words: 'paused, pause', note: 'Hold still for a second or two at the hardest point, so there\u2019s no bounce to help you.' },
		{ name: 'Slow', group: 'Speed', order: 0, words: 'slow, tempo', note: 'Take three or four seconds to lower. It gets hard with less weight.' },
		{ name: 'Intervals', group: 'Speed', order: 10, words: 'intervals, interval, hiit', note: 'Short hard bursts with easy stretches between. It takes more out of you, so it doesn\u2019t need to be long.' },
	];

	// ── Muscles ──────────────────────────────────
	// The parts of the drawing (body.js), and what each is called in a list. A short name can stand for several.
	const MUSCLES = {
		'upper chest': 'Upper chest', 'lower chest': 'Lower chest', 'front shoulders': 'Front shoulders', 'side shoulders': 'Side shoulders', 'rear shoulders': 'Rear shoulders',
		'biceps': 'Biceps', 'triceps': 'Triceps', 'forearms': 'Forearms', 'abs': 'Abs', 'obliques': 'Side abs (obliques)', 'traps': 'Traps', 'upper back': 'Upper back',
		'lats': 'Lats', 'lower back': 'Lower back', 'glutes': 'Glutes', 'side glutes': 'Side glutes', 'hip flexors': 'Hip flexors', 'quads': 'Quads (front of thighs)',
		'inner thighs': 'Inner thighs', 'hamstrings': 'Hamstrings (back of thighs)', 'calves': 'Calves', 'shins': 'Shins',
	};
	const TOGETHER = { chest: ['Chest', 'upper chest', 'lower chest'], shoulders: ['Shoulders', 'front shoulders', 'side shoulders', 'rear shoulders'] };

	// ── The exercises ────────────────────────────
	//   also: other names it goes by, and any modifier that name means ('reverse curl: Overhand')
	//   main, helps: the muscles it's for, and those that help
	//   fits: the modifiers that suit it  how: how to do it
	//   with: what a modifier changes here. main and helps move muscles there, drop takes them off,
	//         and note says why, in place of the modifier's own

	const HAND_WEIGHTS = 'Dumbbell, Kettlebell, Cable, Band', BARS = 'Barbell, Dumbbell, EZ bar, Cable, Band';
	const EXERCISES = [
		// Chest
		{ name: 'Bench press', type: 'Weights', also: 'chest press, flat bench, bench', main: 'chest', helps: 'front shoulders, triceps',
			fits: 'Barbell, Dumbbell, Kettlebell, Cable, Machine, Smith machine, Band, Incline, Decline, Seated, One arm, Wide grip, Close grip, Neutral grip, Paused, Slow',
			how: 'Lie on the bench with your feet flat and your shoulder blades pulled together. Lower the weight to the middle of your chest with your elbows partway out from your sides, not straight out, then press up until your arms are straight.',
			with: {
				Incline: { main: 'upper chest, front shoulders', helps: 'lower chest', note: 'A raised bench moves the work to your upper chest and the front of your shoulders. About 30\u00b0 suits the upper chest best; past 45\u00b0 it becomes mostly shoulders.' },
				Decline: { main: 'lower chest', helps: 'upper chest', note: 'With your head lower than your hips, the lower chest does more and the front of your shoulders does less.' },
				'Close grip': { main: 'triceps', note: 'Hands about shoulder width with your elbows close to your sides. Your triceps do much more of the work.' },
				'Wide grip': { note: 'Hands well outside your shoulders. The triceps do less and the movement is shorter. Lower it gently, since it\u2019s harder on the shoulders.' },
			} },
		{ name: 'Chest fly', type: 'Weights', also: 'fly, flye, chest flye, pec fly, pec deck, chest flies, flies', main: 'chest', helps: 'front shoulders',
			fits: 'Dumbbell, Cable, Machine, Band, Incline, Decline, Seated, Standing, One arm, Slow',
			how: 'Start with your arms up over your chest and your elbows slightly bent. Open your arms wide until you feel a stretch across your chest, then bring them together as if hugging a barrel. Keep the bend in your elbows the same throughout.',
			with: {
				Incline: { main: 'upper chest', helps: 'lower chest', note: 'A raised bench moves the work toward your upper chest.' },
				Decline: { main: 'lower chest', helps: 'upper chest', note: 'With your head lower than your hips, the lower chest does more.' },
			} },
		{ name: 'Pullovers', type: 'Weights', also: 'pull over, chest pullover, lat pullover', main: 'lower chest', helps: 'lats, triceps, upper chest',
			fits: 'Barbell, Dumbbell, EZ bar, Cable, Decline, Slow',
			how: 'Lie on the bench holding the weight over your chest with a slight bend in your elbows. Lower it back over your head until you feel a stretch, then pull it back over your chest. It\u2019s often thought of as a back exercise, but studies find the chest works harder than the lats.' },
		{ name: 'Push-ups', type: 'Bodyweight', also: 'pushup, press up', main: 'chest', helps: 'front shoulders, triceps, abs',
			fits: 'Band, Incline, Decline, Kneeling, One arm, Wide grip, Close grip, Weighted, Paused, Slow',
			how: 'Hands a little wider than your shoulders, body in a straight line from head to heels. Lower until your chest is just off the floor, then push back up without letting your hips sag.',
			with: {
				Incline: { note: 'Hands up on a bench or step. Your feet carry more of your weight, so it\u2019s easier than from the floor.' },
				Decline: { main: 'upper chest, front shoulders', note: 'Feet up on a bench or step. More of your weight is on your hands, and it moves toward your upper chest and shoulders.' },
				'Close grip': { main: 'triceps', note: 'Hands close together under your chest. Your triceps do much more of the work.' },
				Kneeling: { note: 'From your knees, with less of your weight to push. Good for finishing a set, or working up to full ones.' },
			} },
		{ name: 'Dips', type: 'Bodyweight', also: 'dip, tricep dip, triceps dip, chest dip, bench dip, parallel bar dip', main: 'triceps, lower chest', helps: 'front shoulders, upper chest',
			fits: 'Machine, Weighted, Assisted, Paused, Slow',
			how: 'Hold yourself up on two bars with your arms straight. Lower until your upper arms are about level with the floor, then push back up. Staying upright works the triceps more; leaning forward works the chest more.' },

		// Back
		{ name: 'Bent-over rows', type: 'Weights', also: 'row, bent over row, bent row, pendlay row, bench supported row', main: 'upper back, lats', helps: 'biceps, rear shoulders, traps, lower back, forearms',
			fits: 'Barbell, Dumbbell, Kettlebell, EZ bar, Cable, Smith machine, Band, Incline, One arm, Wide grip, Underhand, Neutral grip, Paused',
			how: 'Bend your knees slightly and lean forward from your hips with a flat back. Pull the weight to your lower ribs, squeeze your shoulder blades together, then lower it until your arms are straight.',
			with: {
				Incline: { drop: 'lower back', note: 'Lying chest-down on a raised bench. The bench holds you up, so your lower back can rest.' },
				'One arm': { helps: 'obliques', note: 'Usually with your other hand on a bench, which takes some load off your lower back. Try not to twist as you pull.' },
				'Wide grip': { main: 'rear shoulders', note: 'Elbows out wide, pulling a little higher. More of the work goes to your upper back and the back of your shoulders.' },
				Underhand: { main: 'lats', note: 'Palms up with your elbows close to your sides. Your lats and biceps do more.' },
			} },
		{ name: 'Seated rows', type: 'Weights', also: 'seated row, cable row, machine row, low row, seated cable row', main: 'upper back, lats', helps: 'biceps, rear shoulders, traps, forearms',
			fits: 'Cable, Machine, Band, One arm, Wide grip, Close grip, Underhand, Neutral grip, Paused, Slow',
			how: 'Sit tall with your knees slightly bent. Pull the handle to your stomach while drawing your shoulder blades together, then let it out slowly without rounding forward.' },
		{ name: 'Inverted rows', type: 'Bodyweight', also: 'body row, bodyweight row, australian pull up, ring row, trx row', main: 'upper back, lats', helps: 'biceps, rear shoulders, traps, forearms, abs',
			fits: 'One arm, Wide grip, Underhand, Weighted, Paused, Slow',
			how: 'Hang under a bar set at about waist height with your heels on the floor and your body straight. Pull your chest to the bar, then lower yourself slowly. The more upright you stand, the easier it is.' },
		{ name: 'Lat pulldowns', type: 'Weights', also: 'pulldown, pull down, lat pull down, lat pull', main: 'lats', helps: 'biceps, upper back, rear shoulders, traps, forearms',
			fits: 'Cable, Machine, Band, Kneeling, One arm, Wide grip, Close grip, Underhand, Neutral grip, Slow',
			how: 'Hold the bar a little wider than your shoulders. Lean back slightly and pull it down to your upper chest, thinking of driving your elbows to the floor. Let it rise slowly until your arms are straight.',
			with: { Underhand: { note: 'Palms facing you, hands about shoulder width. Your biceps help more.' } } },
		{ name: 'Pull-ups', type: 'Bodyweight', also: 'pullup', main: 'lats', helps: 'biceps, upper back, traps, forearms, abs',
			fits: 'Band, Machine, Wide grip, Close grip, Neutral grip, Weighted, Assisted, Paused, Slow',
			how: 'Hang from the bar with your palms facing away. Pull until your chin is over the bar without swinging, then lower yourself until your arms are straight.' },
		{ name: 'Chin-ups', type: 'Bodyweight', also: 'chinup', main: 'lats, biceps', helps: 'upper back, traps, forearms, abs, lower chest',
			fits: 'Band, Machine, Close grip, Weighted, Assisted, Paused, Slow',
			how: 'Like a pull-up, but with your palms facing you and your hands about shoulder width. Your biceps help much more, so most people can do a few more of these.' },
		{ name: 'Deadlifts', type: 'Weights', also: 'deadlift, conventional deadlift, trap bar deadlift, hex bar deadlift', main: 'glutes, hamstrings, lower back', helps: 'quads, traps, upper back, lats, forearms, inner thighs, calves',
			fits: 'Barbell, Dumbbell, Kettlebell, Smith machine, Band, One leg, Wide stance, Paused',
			how: 'Stand with the weight over the middle of your feet. Push your hips back and grip it with a flat back and tight stomach. Push the floor away and stand up tall, keeping the weight close to your legs, then lower it the same way.',
			with: {
				'Wide stance': { main: 'quads', helps: 'inner thighs, shins', drop: 'calves', note: 'Also called sumo. Feet wide, toes out and hands inside your knees. Your back stays more upright, and your quads do more than in a normal deadlift.' },
				'One leg': { helps: 'side glutes', note: 'Hinge forward on one leg while the other swings back in line with your body. Go light: balance is the hard part.' },
			} },
		{ name: 'Romanian deadlifts', type: 'Weights', also: 'romanian deadlift, rdl, stiff leg deadlift, stiff legged deadlift, straight leg deadlift', main: 'hamstrings, glutes', helps: 'lower back, forearms, upper back, inner thighs',
			fits: 'Barbell, Dumbbell, Kettlebell, Smith machine, Cable, Band, One leg, Paused, Slow',
			how: 'Start standing with the weight at your thighs. With your knees slightly bent, push your hips straight back and slide the weight down your legs until you feel a stretch behind your thighs. Drive your hips forward to stand up.' },
		{ name: 'Good mornings', type: 'Weights', also: 'good morning', main: 'hamstrings, lower back', helps: 'glutes, abs',
			fits: 'Barbell, Smith machine, Band, Seated, Wide stance, Slow',
			how: 'With the bar across your upper back and your knees slightly bent, push your hips back and lean forward with a flat back until you feel your hamstrings stretch. Stand back up. Start very light.' },
		{ name: 'Back extensions', type: 'Bodyweight', also: 'back extension, hyperextension, hyper', main: 'lower back', helps: 'glutes, hamstrings',
			fits: 'Machine, Incline, One leg, Weighted, Paused, Slow',
			how: 'With your hips on the pad and your feet held, lower your upper body with a flat back, then rise until your body is in a straight line. Stop there rather than arching back.' },
		{ name: 'Supermans', type: 'Bodyweight', also: 'superman, superman hold', main: 'lower back', helps: 'glutes, hamstrings, rear shoulders',
			fits: 'Alternating, Paused',
			how: 'Lie face down with your arms out in front. Lift your arms, chest and legs a little off the floor, hold for a moment, and lower. Look at the floor to keep your neck comfortable.' },
		{ name: 'Bird dogs', type: 'Bodyweight', also: 'bird dog', main: 'lower back, abs', helps: 'glutes, front shoulders, hamstrings',
			fits: 'Alternating, Paused, Slow',
			how: 'On your hands and knees, reach one arm forward and the opposite leg back until both are level with your body. Pause without letting your hips tip, then switch sides.' },
		{ name: 'Shrugs', type: 'Weights', also: 'shrug, shoulder shrug', main: 'traps', helps: 'forearms',
			fits: 'Barbell, Dumbbell, Kettlebell, Cable, Machine, Smith machine, Incline, Seated, One arm, Paused',
			how: 'Hold the weight at your sides with straight arms. Lift your shoulders straight up toward your ears, pause, and lower slowly. Don\u2019t roll them.' },

		// Shoulders
		{ name: 'Overhead press', type: 'Weights', also: 'shoulder press, military press, strict press, ohp', main: 'front shoulders, side shoulders', helps: 'triceps, upper chest, traps, abs',
			fits: 'Barbell, Dumbbell, Kettlebell, Cable, Machine, Smith machine, Band, Seated, Standing, Kneeling, One arm, Alternating, Neutral grip, Paused',
			how: 'Start with the weight at your shoulders and your stomach tight. Press straight up until your arms are straight and in line with your ears, then lower under control. Don\u2019t lean back to finish.',
			with: {
				Seated: { drop: 'abs', note: 'Sitting takes most of the work off your middle, so you can put it all into your shoulders.' },
				Machine: { drop: 'abs' },
				Standing: { helps: 'abs', note: 'Your middle works much harder standing than sitting, to keep you from leaning back.' },
			} },
		{ name: 'Arnold press', type: 'Weights', also: 'arnold', main: 'front shoulders, side shoulders', helps: 'triceps, upper chest, traps',
			fits: 'Dumbbell, Kettlebell, Seated, Standing, One arm, Alternating',
			how: 'Start with the dumbbells in front of your shoulders, palms facing you. Turn your palms outward as you press up, and back again as you lower. Named after Arnold Schwarzenegger.' },
		{ name: 'Lateral raise', type: 'Weights', also: 'side raise, side lateral raise, lat raise, side lateral, shoulder raise', main: 'side shoulders', helps: 'front shoulders, traps',
			fits: `${HAND_WEIGHTS}, Machine, Seated, Standing, One arm, Paused, Slow`,
			how: 'With a slight bend in your elbows, lift your arms out to the sides until your hands are about shoulder height, then lower slowly. Go light enough that you don\u2019t need to swing.' },
		{ name: 'Front raise', type: 'Weights', also: 'shoulder front raise, plate raise', main: 'front shoulders', helps: 'side shoulders, upper chest',
			fits: `Barbell, ${HAND_WEIGHTS}, Incline, Seated, Standing, One arm, Alternating, Neutral grip, Slow`,
			how: 'Lift the weight straight out in front to about shoulder height with nearly straight arms, then lower slowly. Keep your body still.' },
		{ name: 'Rear delt fly', type: 'Weights', also: 'reverse fly, reverse flye, rear delt raise, bent over fly, reverse pec deck, rear fly, rear raise, bent over lateral raise', main: 'rear shoulders', helps: 'upper back, traps',
			fits: `${HAND_WEIGHTS}, Machine, Incline, Seated, One arm, Paused, Slow`,
			how: 'Lean forward from your hips with a flat back and your arms hanging. With a slight bend in your elbows, open your arms out wide until they\u2019re level with your shoulders, then lower slowly.',
			with: { Incline: { note: 'Lying chest-down on a raised bench, so you can\u2019t swing and your lower back can rest.' } } },
		{ name: 'Face pulls', type: 'Weights', also: 'face pull', main: 'rear shoulders, upper back', helps: 'traps, side shoulders, biceps',
			fits: 'Cable, Band, Seated, Standing, Kneeling, Paused, Slow',
			how: 'With a rope or band at about face height, pull it toward your forehead with your elbows high, turning your hands back at the end. Pause, then let it out slowly.' },
		{ name: 'Upright rows', type: 'Weights', also: 'upright row', main: 'side shoulders, traps', helps: 'front shoulders, biceps, forearms',
			fits: 'Barbell, Dumbbell, Kettlebell, EZ bar, Cable, Smith machine, Band, Wide grip, Slow',
			how: 'Lift the weight up the front of your body, leading with your elbows, until they\u2019re about shoulder height. Stopping there, with a wider grip, is kinder to the shoulders.' },

		// Arms
		{ name: 'Bicep curls', type: 'Weights', also: 'curl, bicep curl, biceps curl, arm curl, reverse curl: Overhand', main: 'biceps', helps: 'forearms',
			fits: `${BARS}, Kettlebell, Machine, Incline, Seated, Standing, One arm, Alternating, Wide grip, Close grip, Overhand, Neutral grip, Paused, Slow`,
			how: 'Stand with your elbows at your sides and your palms facing forward. Curl the weight up without letting your elbows drift or your body swing, then lower it all the way down slowly.',
			with: {
				Incline: { note: 'Sitting back on a raised bench with your arms hanging behind you. Your biceps start more stretched, and it\u2019s hard to cheat.' },
				'Neutral grip': { note: 'Also called hammer curls: thumbs up the whole way. Your biceps do a little less, and the muscles beside and beneath them share the work.' },
				Overhand: { main: 'forearms', note: 'Also called reverse curls: palms down. Your biceps do less, and your forearms work hard to hold your wrists straight. Go lighter.' },
				'One arm': { drop: 'obliques', note: 'Lets you give each arm your full attention.' },
			} },
		{ name: 'Preacher curls', type: 'Weights', also: 'preacher curl', main: 'biceps', helps: 'forearms',
			fits: 'Barbell, Dumbbell, EZ bar, Cable, Machine, One arm, Neutral grip, Slow',
			how: 'Rest the backs of your upper arms on the sloped pad. Lower the weight until your arms are nearly straight, then curl it back up. The pad stops you swinging.',
			with: { 'One arm': { drop: 'obliques', note: 'Lets you give each arm your full attention.' } } },
		{ name: 'Concentration curls', type: 'Weights', also: 'concentration curl', main: 'biceps', helps: 'forearms',
			fits: 'Dumbbell, Kettlebell, Cable, Neutral grip, Slow',
			how: 'Sit with your elbow braced against the inside of your thigh. Curl the weight toward your shoulder, squeeze, and lower it slowly. One arm at a time.' },
		{ name: 'Wrist curl', type: 'Weights', also: 'forearm curl, wrist flexion, reverse wrist curl: Overhand', main: 'forearms', helps: '',
			fits: `${BARS}, Seated, One arm, Overhand, Slow`,
			how: 'Rest your forearms on your thighs or a bench with your hands past the edge, palms up. Let the weight roll down toward your fingers, then curl your wrists up as far as they\u2019ll go.',
			with: {
				Overhand: { note: 'Also called reverse wrist curls: palms down. This works the top of your forearms, which is weaker, so go lighter.' },
				'One arm': { drop: 'obliques', note: 'Lets you give each arm your full attention.' },
			} },
		{ name: 'Overhead extensions', type: 'Weights', also: 'overhead triceps extension, overhead tricep extension, triceps extension, tricep extension, french press', main: 'triceps', helps: 'forearms',
			fits: `${BARS}, Kettlebell, Incline, Seated, Standing, One arm, Neutral grip, Slow`,
			how: 'Hold the weight overhead with straight arms. Bend your elbows to lower it behind your head, keeping your upper arms close to your ears, then straighten them again.',
			with: { Standing: { helps: 'abs' } } },
		{ name: 'Skull crushers', type: 'Weights', also: 'skullcrusher, skull crusher, lying triceps extension, lying tricep extension', main: 'triceps', helps: 'forearms',
			fits: `${BARS}, Incline, Decline, One arm, Close grip, Neutral grip, Slow`,
			how: 'Lie on the bench with the weight over your shoulders. Bending only your elbows, lower it toward your forehead or just behind it, then straighten your arms.' },
		{ name: 'Triceps pushdowns', type: 'Weights', also: 'pushdown, push down, tricep pushdown, triceps pressdown, tricep pressdown, rope pushdown', main: 'triceps', helps: 'forearms',
			fits: 'Cable, Machine, Band, One arm, Underhand, Neutral grip, Paused, Slow',
			how: 'Stand facing the cable with your elbows tucked at your sides. Push the handle down until your arms are straight, then let it rise only as far as your elbows stay put.' },
		{ name: 'Triceps kickbacks', type: 'Weights', also: 'kickback, tricep kickback', main: 'triceps', helps: 'rear shoulders',
			fits: `${HAND_WEIGHTS}, Incline, One arm, Paused`,
			how: 'Lean forward with your upper arm level with your body and your elbow bent. Straighten your arm behind you, pause, then bend it again without letting your elbow drop.' },
		{ name: 'Farmer\u2019s carry', type: 'Weights', also: 'farmers walk, farmer walk, farmer carry, loaded carry, suitcase carry', main: 'forearms, traps', helps: 'abs, obliques, glutes, quads, calves, lower back',
			fits: 'Barbell, Dumbbell, Kettlebell, One arm',
			how: 'Pick up a heavy weight in each hand and walk with short, steady steps, standing tall with your shoulders back. Stop before your grip gives out.',
			with: { 'One arm': { main: 'obliques', note: 'Also called a suitcase carry. With weight on one side only, the sides of your middle work hard to keep you upright.' } } },

		// Legs
		{ name: 'Squats', type: 'Weights', also: 'squat, back squat, bodyweight squat, air squat', main: 'quads, glutes', helps: 'hamstrings, inner thighs, lower back, calves',
			fits: 'Barbell, Dumbbell, Kettlebell, Machine, Smith machine, Band, One leg, Wide stance, Narrow stance, Paused, Slow',
			how: 'Feet about shoulder width with your toes turned out slightly. Sit down between your hips, keeping your chest up and your knees in line with your toes, until your thighs are about level with the floor. Push through your whole foot to stand.',
			with: { 'One leg': { helps: 'side glutes', note: 'Also called a pistol squat, with the other leg held out in front. It takes a lot of balance, so hold on to something at first.' } } },
		{ name: 'Front squats', type: 'Weights', also: 'front squat', main: 'quads', helps: 'glutes, hamstrings, upper back, abs, inner thighs, calves',
			fits: 'Barbell, Dumbbell, Kettlebell, Smith machine, Narrow stance, Paused, Slow',
			how: 'Hold the weight across the front of your shoulders with your elbows high. Squat down keeping your body as upright as you can, then stand. If your elbows drop, the bar will roll forward.' },
		{ name: 'Goblet squats', type: 'Weights', also: 'goblet squat', main: 'quads, glutes', helps: 'hamstrings, inner thighs, calves, abs, forearms',
			fits: 'Dumbbell, Kettlebell, Wide stance, Narrow stance, Paused, Slow',
			how: 'Hold one weight against your chest with both hands. Squat down between your knees with your chest up, elbows brushing the insides of your thighs, then stand. The weight in front helps you stay upright.' },
		{ name: 'Split squats', type: 'Weights', also: 'split squat, static lunge', main: 'quads, glutes', helps: 'hamstrings, inner thighs, calves',
			fits: 'Barbell, Dumbbell, Kettlebell, Smith machine, Back foot raised, Paused, Slow',
			how: 'Take a long step forward and stay there. Lower straight down until your back knee is just off the floor, then push up through your front foot. Do all of one side, then switch.',
			with: { 'Back foot raised': { helps: 'side glutes', note: 'Also called Bulgarian split squats. With your back foot on a bench, the front leg does nearly all the work and balance is harder.' } } },
		{ name: 'Lunges', type: 'Weights', also: 'lunge, walking lunge, forward lunge, reverse lunge', main: 'quads, glutes', helps: 'hamstrings, inner thighs, calves, side glutes',
			fits: 'Barbell, Dumbbell, Kettlebell, Smith machine, Alternating, Slow',
			how: 'Step forward and lower until both knees are bent about 90\u00b0 and your back knee is just off the floor. Push off your front foot to come back, or step through to keep walking. Stepping backward is often easier on the knees.' },
		{ name: 'Step-ups', type: 'Weights', also: 'step up, box step up', main: 'quads, glutes', helps: 'hamstrings, calves, side glutes',
			fits: 'Barbell, Dumbbell, Kettlebell, Alternating, Slow',
			how: 'Put your whole foot on a sturdy box or bench and stand up on it, pushing with the top leg rather than springing off the floor. Lower yourself slowly.' },
		{ name: 'Leg press', type: 'Weights', also: 'machine leg press, sled press', main: 'quads', helps: 'glutes, hamstrings, inner thighs, calves',
			fits: 'One leg, Wide stance, Narrow stance, Paused, Slow',
			how: 'With your feet about shoulder width on the platform, bend your knees toward your chest, then press away until your legs are nearly straight. Don\u2019t lock your knees or let your lower back curl off the seat.' },
		{ name: 'Leg extensions', type: 'Weights', also: 'leg extension, quad extension, knee extension', main: 'quads', helps: '',
			fits: 'Machine, Cable, Band, One leg, Paused, Slow',
			how: 'Sit with the pad just above your ankles. Straighten your legs, squeeze at the top, and lower slowly.',
			with: { 'One leg': { drop: 'side glutes', note: 'Lets you match your weaker leg to your stronger one.' } } },
		{ name: 'Leg curls', type: 'Weights', also: 'leg curl, hamstring curl, lying leg curl, seated leg curl', main: 'hamstrings', helps: 'calves',
			fits: 'Machine, Cable, Band, Seated, Standing, Lying, One leg, Slow',
			how: 'With the pad behind your ankles, bend your knees to bring your heels toward your backside, then let them back slowly. Keep your hips still.',
			with: { 'One leg': { drop: 'side glutes', note: 'Lets you match your weaker leg to your stronger one.' } } },
		{ name: 'Calf raises', type: 'Weights', also: 'calf raise, heel raise, calve raise', main: 'calves', helps: '',
			fits: 'Barbell, Dumbbell, Kettlebell, Machine, Smith machine, Seated, Standing, One leg, Paused, Slow',
			how: 'With the balls of your feet on a step, let your heels drop until you feel a stretch, then rise as high as you can. Pause at the top and lower slowly.',
			with: { Seated: { note: 'With your knees bent, the big upper calf muscle relaxes and the flatter one beneath it does most of the work.' } } },
		{ name: 'Hip thrusts', type: 'Weights', also: 'hip thrust', main: 'glutes', helps: 'hamstrings, quads, inner thighs',
			fits: 'Barbell, Dumbbell, Kettlebell, Machine, Smith machine, Band, One leg, Paused',
			how: 'Sit with your upper back against a bench and the weight across your hips. Drive your hips up until your body is level from shoulders to knees, squeeze, and lower. Tuck your chin so you don\u2019t arch your back.' },
		{ name: 'Glute bridges', type: 'Bodyweight', also: 'glute bridge, hip bridge, bridge, hip raise', main: 'glutes', helps: 'hamstrings, abs',
			fits: 'Barbell, Dumbbell, Band, One leg, Weighted, Paused, Slow',
			how: 'Lie on your back with your knees bent and feet flat. Push through your heels to lift your hips until your body is straight from shoulders to knees, squeeze, and lower.' },
		{ name: 'Kettlebell swings', type: 'Weights', also: 'kettlebell swing, kb swing, swing, russian swing', main: 'glutes, hamstrings', helps: 'lower back, abs, front shoulders, forearms, quads',
			fits: 'One arm, Alternating',
			how: 'Hinge at your hips and swing the weight back between your legs, then snap your hips forward so it floats up to about chest height. The power comes from your hips; your arms only guide it.' },
		{ name: 'Hip abductions', type: 'Weights', also: 'hip abduction, abductor, side leg raise, side lying leg raise, leg abduction', main: 'side glutes', helps: 'glutes',
			fits: 'Cable, Machine, Band, Seated, Standing, Lying, One leg, Slow',
			how: 'Push your legs apart against the pads or band, or lift one leg out to the side. Pause, then come back slowly without tipping your hips.' },
		{ name: 'Hip adductions', type: 'Weights', also: 'hip adduction, adductor, inner thigh squeeze', main: 'inner thighs', helps: '',
			fits: 'Cable, Machine, Band, Seated, Standing, Lying, One leg, Slow',
			how: 'Squeeze your legs together against the pads, cable or band, pause, then let them apart slowly to a comfortable stretch.' },
		{ name: 'Wall sit', type: 'Bodyweight', also: 'wall squat, wall sits', main: 'quads', helps: 'glutes, calves',
			fits: 'One leg, Weighted',
			how: 'Lean your back flat against a wall and slide down until your thighs are level with the floor, feet out in front. Hold, breathing steadily.' },

		// Whole body
		{ name: 'Thrusters', type: 'Weights', also: 'thruster, squat press, squat to press', main: 'quads, glutes, front shoulders', helps: 'triceps, side shoulders, hamstrings, abs, upper back, calves',
			fits: 'Barbell, Dumbbell, Kettlebell, Band, One arm',
			how: 'Hold the weight at your shoulders and do a full squat. As you stand up fast, use that drive to press it overhead in one movement.' },
		{ name: 'Burpees', type: 'Bodyweight', also: 'burpee', main: 'quads, chest', helps: 'front shoulders, triceps, glutes, abs, hamstrings, calves',
			fits: 'One leg, Weighted, Slow',
			how: 'Squat down, put your hands on the floor, jump your feet back and do a push-up. Jump your feet in and leap up with your arms overhead. Step instead of jumping to make it easier.' },

		// Middle
		{ name: 'Crunches', type: 'Bodyweight', also: 'crunch, ab crunch', main: 'abs', helps: 'obliques',
			fits: 'Cable, Machine, Decline, Kneeling, Weighted, Paused, Slow',
			how: 'Lie on your back with your knees bent. Curl your shoulders off the floor, bringing your ribs toward your hips, then lower slowly. It\u2019s a small movement; don\u2019t pull on your neck.' },
		{ name: 'Sit-ups', type: 'Bodyweight', also: 'situp', main: 'abs', helps: 'hip flexors, obliques',
			fits: 'Decline, Weighted, Slow',
			how: 'Lie on your back with your knees bent and feet flat. Curl up until your chest is near your thighs, then lower one part of your back at a time. Past the first part, your hip flexors do a lot of the lifting.' },
		{ name: 'Plank', type: 'Bodyweight', also: 'front plank, planks', main: 'abs', helps: 'obliques, front shoulders, lower back, glutes, quads',
			fits: 'Incline, Decline, Kneeling, One arm, One leg, Weighted',
			how: 'Rest on your forearms and toes with your elbows under your shoulders and your body in a straight line. Squeeze your stomach and backside, and breathe. Stop when your hips start to sag.',
			with: {
				Incline: { note: 'Hands or forearms up on a bench. It\u2019s easier than on the floor.' },
				Decline: { note: 'Feet up on a bench. It\u2019s harder than on the floor, and your shoulders carry more.' },
				Kneeling: { note: 'From your knees, with less of your weight to hold up.' },
			} },
		{ name: 'Side plank', type: 'Bodyweight', also: 'side bridge, side planks', main: 'obliques', helps: 'side glutes, abs, side shoulders',
			fits: 'Kneeling, One leg, Weighted',
			how: 'Lie on your side, propped on your forearm with your elbow under your shoulder. Lift your hips so your body makes a straight line, and hold. Do both sides.',
			with: { Kneeling: { note: 'With your lower knee on the floor, there\u2019s less of your weight to hold up.' } } },
		{ name: 'Leg raises', type: 'Bodyweight', also: 'leg raise, lying leg raise, hanging leg raise, knee raise, hanging knee raise, leg lift', main: 'abs, hip flexors', helps: 'obliques, quads',
			fits: 'Incline, Lying, Weighted, Slow',
			how: 'Lying on your back or hanging from a bar, lift your legs together, then lower them slowly. Curl your hips up at the top to work your abs more. On the floor, keep your lower back pressed down; bend your knees if it lifts.' },
		{ name: 'Russian twists', type: 'Bodyweight', also: 'russian twist, seated twist', main: 'obliques, abs', helps: 'hip flexors, lower back',
			fits: 'Dumbbell, Kettlebell, Weighted, Slow',
			how: 'Sit leaning back slightly with your knees bent. Turn your shoulders from side to side, touching the floor beside you. Move from your ribs, not just your arms.' },
		{ name: 'Bicycle crunches', type: 'Bodyweight', also: 'bicycle crunch, air bike', main: 'abs, obliques', helps: 'hip flexors',
			fits: 'Slow',
			how: 'Lie on your back with your hands by your ears and your legs up. Bring one elbow toward the opposite knee while straightening the other leg, then switch, as if pedalling slowly.' },
		{ name: 'Mountain climbers', type: 'Bodyweight', also: 'mountain climber', main: 'abs, hip flexors', helps: 'quads, front shoulders, chest, obliques, hamstrings',
			fits: 'Incline, Slow, Intervals',
			how: 'From the top of a push-up, drive one knee toward your chest, then switch legs quickly, as if running in place. Keep your hips low.' },
		{ name: 'Dead bugs', type: 'Bodyweight', also: 'dead bug', main: 'abs', helps: 'hip flexors, obliques',
			fits: 'Dumbbell, Band, Alternating, Slow',
			how: 'Lie on your back with your arms up and your knees over your hips. Lower one arm back and the opposite leg out without letting your lower back lift off the floor, then switch.' },
		{ name: 'Side bends', type: 'Weights', also: 'side bend, oblique bend', main: 'obliques', helps: 'abs, lower back, forearms',
			fits: 'Dumbbell, Kettlebell, Cable, Slow',
			how: 'Hold a weight in one hand. Bend toward that side, then pull yourself upright again with the other side of your middle. Do both sides.' },
		{ name: 'Wood chops', type: 'Weights', also: 'woodchop, wood chop, cable chop, woodchopper', main: 'obliques, abs', helps: 'front shoulders, lats, glutes',
			fits: 'Dumbbell, Kettlebell, Cable, Band, Standing, Kneeling, Slow',
			how: 'Pull the weight across your body in a diagonal line, from high on one side to low on the other, or the reverse. Turn your shoulders and hips together, with your arms nearly straight.' },

		// Cardio
		{ name: 'Walking', type: 'Cardio', also: 'walk, treadmill walk', main: 'calves, quads', helps: 'glutes, hamstrings, shins, hip flexors',
			fits: 'Incline, Weighted, Intervals',
			how: 'Walk tall with relaxed shoulders and let your arms swing. A pace where you can talk but not sing counts as moderate exercise.',
			with: {
				Incline: { main: 'glutes, calves', note: 'Uphill, your glutes, calves and hamstrings work harder and your heart rate climbs without going any faster.' },
				Weighted: { helps: 'traps, lower back, abs', note: 'Also called rucking: walking with a loaded pack. Start light and keep the weight high and close to your back.' },
			} },
		{ name: 'Hiking', type: 'Cardio', also: 'hike', main: 'quads, glutes, calves', helps: 'hamstrings, side glutes, shins, hip flexors, lower back',
			fits: 'Weighted',
			how: 'Climbs work your glutes and calves; descents work your quads, which is why they\u2019re sore the next day. Take shorter steps going down.',
			with: { Weighted: { helps: 'traps, abs', note: 'With a loaded pack, your back and shoulders share the work.' } } },
		{ name: 'Jogging', type: 'Cardio', also: 'jog, run, running, treadmill, treadmill run, sprint', main: 'quads, calves', helps: 'hamstrings, glutes, hip flexors, shins, abs',
			fits: 'Incline, Weighted, Intervals',
			how: 'Land with your foot under you rather than out in front, taking quick, light steps. Lean very slightly forward from your ankles and keep your hands loose.',
			with: { Incline: { main: 'glutes, calves', note: 'Uphill, your glutes and calves work harder, with less pounding on your joints.' } } },
		{ name: 'Indoor cycling', type: 'Cardio', also: 'cycling, bike, biking, stationary bike, exercise bike, spin, spinning, bicycle, bicycling', main: 'quads', helps: 'glutes, hamstrings, calves, hip flexors',
			fits: 'Intervals',
			how: 'Set the seat so your knee is slightly bent at the bottom of each turn. Push down and pull back smoothly rather than stamping. More resistance works your glutes harder.' },
		{ name: 'Swimming', type: 'Cardio', also: 'swim, lap, freestyle, front crawl', main: 'lats, front shoulders', helps: 'chest, triceps, upper back, rear shoulders, abs, glutes, quads, hamstrings',
			fits: 'Intervals',
			how: 'This shows front crawl, where your lats, chest and shoulders do most of the pulling. Breaststroke uses your legs and inner thighs much more. Easy on the joints either way.' },
		{ name: 'Rowing', type: 'Cardio', also: 'rowing machine, erg, rower, ergometer', main: 'quads, upper back, lats', helps: 'glutes, hamstrings, lower back, biceps, rear shoulders, forearms, calves, abs',
			fits: 'Intervals',
			how: 'Push with your legs first, then lean back, then pull the handle to your lower ribs. Reverse the order to come forward. Most of the power comes from your legs.' },
		{ name: 'Elliptical', type: 'Cardio', also: 'elliptical trainer, cross trainer', main: 'quads, glutes', helps: 'hamstrings, calves, front shoulders, upper back',
			fits: 'Incline, Intervals',
			how: 'Stand tall and push through your whole foot. Use the moving handles to bring in your arms, and don\u2019t lean on them. Going backward works your quads more.',
			with: { Incline: { main: 'glutes', note: 'A steeper ramp brings your glutes and hamstrings in more.' } } },
		{ name: 'Stair climbing', type: 'Cardio', also: 'stair, stair climber, stairmaster, step machine', main: 'quads, glutes', helps: 'calves, hamstrings, side glutes',
			fits: 'Weighted, Intervals',
			how: 'Push through your whole foot and stand up fully on each step. Rest your hands lightly on the rails, if at all; leaning on them takes away the work.' },
		{ name: 'Skipping rope', type: 'Cardio', also: 'jump rope, rope jumping, skipping, rope skipping', main: 'calves', helps: 'quads, shins, forearms, front shoulders, hamstrings',
			fits: 'One leg, Alternating, Weighted, Intervals',
			how: 'Jump only high enough to clear the rope, landing softly on the balls of your feet. Turn the rope from your wrists, not your arms.' },

		// Yoga and stretching
		{ name: 'Yoga', type: 'Yoga', also: 'vinyasa, hatha yoga, yoga flow', main: 'abs, hamstrings', helps: 'front shoulders, triceps, lower back, glutes, quads, side glutes, inner thighs, calves, upper back',
			fits: '',
			how: 'It depends on the poses you pick. This shows a typical flow: planks and downward dogs work your middle and shoulders, warriors work your legs, and most poses stretch your hamstrings and hips.' },
		{ name: 'Stretching', type: 'Yoga', also: 'stretch, stretche, static stretching', main: 'hamstrings, hip flexors', helps: 'calves, chest, quads, inner thighs, lower back, glutes',
			fits: '',
			how: 'Ease into each stretch until you feel a gentle pull, and hold it for about 30 seconds while breathing slowly. Stretch warm muscles, and never bounce or push into pain. This shows the parts people stretch most.' },
	];

	// ── Finding one by name ──────────────────────

	const list = text => (text || '').split(',').map(part => part.trim()).filter(Boolean);
	// 'Push-Ups' and 'push up' both become 'push up'
	const plain = text => String(text).toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
		.split(' ').map(word => word.length > 3 && /[^su]s$/.test(word) ? word.slice(0, -1) : word).join(' ');
	const modifier = name => MODIFIERS.find(m => m.name === name);
	const byName = new Map();
	for (const exercise of EXERCISES) for (const known of [exercise.name, ...list(exercise.also)]) {
		const [name, means] = known.split(': ');
		byName.set(plain(name), { exercise, modifiers: means ? [means] : [] });
	}
	const WORDS = MODIFIERS.flatMap(m => list(m.words).map(words => [plain(words), m])).sort((a, b) => b[0].length - a[0].length);  // longest first: 'smith machine' before 'machine'

	// Only whole names match, never a guess: first as it's written, then with any modifiers taken out of it
	const found = new Map();
	function find(name) {
		const key = plain(name);
		if (!found.has(key)) found.set(key, look(key));
		return found.get(key);
	}
	function look(key) {
		if (byName.has(key)) return byName.get(key);
		let rest = ` ${key} `;
		const modifiers = [];
		for (const [words, m] of WORDS) {
			if (!rest.includes(` ${words} `)) continue;
			rest = rest.replace(` ${words} `, ' ');
			if (!modifiers.includes(m.name)) modifiers.push(m.name);
			const known = byName.get(rest.trim());
			if (known) return { exercise: known.exercise, modifiers: inOrder([...known.modifiers, ...modifiers]) };
		}
		return null;
	}

	// ── Modifiers for one ────────────────────────

	// Always kept in the same order, so the same ones always mean the same version
	const inOrder = names => [...new Set(names)].sort((a, b) => place(a) - place(b));
	const place = name => { const i = MODIFIERS.findIndex(m => m.name === name); return i < 0 ? MODIFIERS.length : i; };

	// Which to offer: the ones that suit it, or for an exercise of your own, whatever its type could use.
	// Groups already settled by its name (the angle, in 'Incline bench press') are left out.
	const FOR_TYPE = { Weights: name => !['Lying', 'Weighted', 'Assisted', 'Intervals'].includes(name), Bodyweight: name => !['Machine', 'Smith machine', 'EZ bar', 'Cable', 'Intervals'].includes(name), Cardio: name => ['Incline', 'Weighted', 'Intervals'].includes(name), Yoga: () => false };
	function choices(name, type) {
		const match = find(name), settled = new Set((match ? match.modifiers : []).map(m => modifier(m).group));
		const suits = match ? new Set(list(match.exercise.fits)) : null, groups = new Map();
		for (const m of MODIFIERS) {
			if (settled.has(m.group) || !(suits ? suits.has(m.name) : FOR_TYPE[type](m.name))) continue;
			if (!groups.has(m.group)) groups.set(m.group, []);
			groups.get(m.group).push(m.name);
		}
		return [...groups];
	}

	// 'Bench press' with Incline and Dumbbell reads 'Incline dumbbell bench press'
	const PROPER = /^(Arnold|Romanian|Bulgarian|Russian|Turkish|Nordic|Smith|Pendlay|Pallof|Zottman|Swiss)\b/;
	const lower = text => /^[A-Z][a-z]/.test(text) && !PROPER.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
	const reads = name => { const m = modifier(name); return m ? m.named || lower(m.name) : lower(name); };
	function fullName(name, modifiers = []) {
		if (!modifiers.length) return name;
		const words = inOrder(modifiers).sort((a, b) => ((modifier(a) || {}).order ?? 8) - ((modifier(b) || {}).order ?? 8)).map(reads);
		const all = [...words, lower(name)].join(' ');
		return all[0].toUpperCase() + all.slice(1);
	}
	// Just the modifiers: 'Incline, dumbbell'
	function version(modifiers = []) {
		const all = inOrder(modifiers).sort((a, b) => ((modifier(a) || {}).order ?? 8) - ((modifier(b) || {}).order ?? 8)).map(reads).join(', ');
		return all ? all[0].toUpperCase() + all.slice(1) : '';
	}

	// ── What it is, and the muscles it works ─────

	const muscles = text => list(text).flatMap(name => TOGETHER[name] ? TOGETHER[name].slice(1) : [name]);
	// Names for a list. All the parts of the chest or shoulders together are just 'Chest' or 'Shoulders'
	function named(parts) {
		const left = [...parts], names = [];
		for (const part of parts) {
			if (!left.includes(part)) continue;
			const whole = Object.values(TOGETHER).find(w => w.includes(part) && w.slice(1).every(p => left.includes(p)));
			names.push(whole ? whole[0] : MUSCLES[part]);
			(whole ? whole.slice(1) : [part]).forEach(p => left.splice(left.indexOf(p), 1));
		}
		return names;
	}

	function about(name, modifiers = []) {
		const match = find(name);
		if (!match) return null;
		const { exercise } = match, chosen = new Set(modifiers.map(m => (modifier(m) || {}).group));
		const all = inOrder([...match.modifiers.filter(m => !chosen.has(modifier(m).group)), ...modifiers]);
		const level = new Map([...muscles(exercise.main).map(m => [m, 'main']), ...muscles(exercise.helps).map(m => [m, 'helps'])]);
		const notes = [];
		for (const m of all) {
			const general = modifier(m), here = (exercise.with || {})[m] || {};
			if (!general) continue;  // one typed into the Sheet by hand
			for (const part of muscles(general.helps)) if (!level.has(part)) level.set(part, 'helps');
			for (const part of muscles(here.main)) level.set(part, 'main');
			for (const part of muscles(here.helps)) level.set(part, 'helps');
			for (const part of muscles(here.drop)) level.delete(part);
			notes.push([m, here.note || general.note]);
		}
		const at = which => [...level].filter(([, how]) => how === which).map(([part]) => part);
		return { exercise, modifiers: all, how: exercise.how, main: at('main'), helps: at('helps'), notes };
	}

	return { MODIFIERS, MUSCLES, EXERCISES, find, choices, fullName, version, inOrder, about, named, muscles, list };
})();
