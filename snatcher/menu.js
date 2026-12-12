// Turns the text adventure into menus. Every turn it builds a tree of choices from the game state:
// what is in the room, what the player carries, and what they have learned so far. A leaf holds the
// commands to type into the unchanged text engine, or a ready-made refusal that costs no time. No DOM.
(() => {
	const { GameData, World, Rules } = globalThis;
	const { WORD, VERB, THING, ROOM } = World;

	const FIRST_SCENERY = 0x31;
	const GIVING_WONT_HELP = 0x47;
	const NOT_POSSIBLE = 0x62;

	const CHARACTERS = [
		THING.BIRD, THING.RIP, THING.GOLDILOCKS, THING.PAPA_BEAR, THING.MAMA_BEAR, THING.BABY_BEAR, THING.PIG,
		THING.RED, THING.WOLF, THING.GRAMMA, THING.FROG, THING.PRINCE, THING.RABBIT, THING.BEAUTY, THING.BEGGAR,
		THING.HATTER, THING.QUEEN,
	];
	const SILENT = [THING.BIRD, THING.RIP, THING.PIG, THING.WOLF, THING.FROG, THING.BEAUTY];

	/** Scenery the text game understands but never lists. */
	const UNLISTED = {
		[THING.TREE_TRUNK]: 'TREE TRUNK',
		[THING.POND]: 'POND',
		[THING.KNOTHOLE]: 'KNOTHOLE',
		[THING.WEATHERVANE]: 'WEATHERVANE',
	};

	/** What the player learns from reading a reply: words worth saying, or things worth noticing. */
	const LESSONS = [
		// "Say abracadabra and remove the B's": the player still has to work out which one that is.
		{ clue: /SAY ABRACADABRA/, words: () => ['ABRACADABRA', 'ABACADABA', 'ARACADARA'] },
		{ clue: /SAY WENDI/, words: () => ['WENDI'] },
		{ clue: /TELLIM (\w+)/, words: ([, password]) => ['YORA', 'CROKER', password] },
		{ clue: /HUGE OAK TREE/, thing: THING.KNOTHOLE },
		{ clue: /WEATHERVANE ON THE ROOF/, thing: THING.WEATHERVANE },
	];
	const NEEDS_NOTICING = LESSONS.map((lesson) => lesson.thing).filter(Boolean);

	const RECIPIENTS = {
		[THING.HIVE]: [THING.BABY_BEAR, THING.PAPA_BEAR],
		[THING.EGG]: [THING.PIG],
		[THING.WATCH]: [THING.RABBIT],
		[THING.WORM]: [THING.BIRD],
		[THING.APPLE]: [THING.GRAMMA],
		[THING.FISH]: [THING.PAPA_BEAR],
		[THING.NO_DOZ]: [THING.RIP],
		[THING.COMB]: [THING.GOLDILOCKS],
		[THING.BUG]: [THING.FROG],
		[THING.SALT]: [THING.PAPA_BEAR],
		[THING.HONEY]: [THING.PAPA_BEAR],
		[THING.CARD]: [THING.HATTER],
	};

	/** Things that do something together, in either order. */
	const COMBINATIONS = [
		[THING.STRING, THING.POLE, 'PUT STRING'],
		[THING.PIN, THING.STRING, 'PUT PIN'],
		[THING.WORM, THING.PIN, 'PUT WORM'],
		[THING.POLE, THING.POND, 'FISH'],
		[THING.POLE, THING.BRAMBLES, 'VAULT'],
		[THING.SALT, THING.BIRD, 'PUT SALT'],
		[THING.SALT, THING.PORRIDGE, 'PUT SALT'],
		[THING.HONEY, THING.LETTER, 'PUT HONEY'],
		[THING.LETTER, THING.SIGN, 'PUT LETTER'],
		[THING.SIGN, THING.WOLF, 'SHOW SIGN'],
	];

	const ACTIONS = [
		{ label: 'SEARCH', word: 'SEARCH', verb: VERB.SEARCH },
		{ label: 'OPEN', word: 'OPEN', verb: VERB.OPEN },
		{ label: 'EAT', word: 'EAT', verb: VERB.EAT },
		{ label: 'DRINK', word: 'DRINK', verb: VERB.DRINK },
		{ label: 'WEAR', word: 'WEAR', verb: VERB.WEAR },
		{ label: 'TURN', word: 'TURN', verb: VERB.TURN, only: [THING.KEY] },
		{ label: 'WAKE', word: 'WAKE', verb: VERB.WAKE },
		{ label: 'PUSH', word: 'MOVE', verb: VERB.MOVE },
		{ label: 'BLOW OUT', word: 'BLOW', verb: VERB.BLOW },
		{ label: 'KISS', word: 'KISS', only: CHARACTERS },
		{ label: 'BITE', word: 'BITE', verb: VERB.BITE },
	];

	const DIRECTIONS = {
		N: ['NORTH', 0], S: ['SOUTH', 1], E: ['EAST', 2], W: ['WEST', 3],
		NORTH: ['NORTH', 0], SOUTH: ['SOUTH', 1], EAST: ['EAST', 2], WEST: ['WEST', 3],
		UP: ['UP', 4], DOWN: ['DOWN', 5],
	};

	/** Ways out that the picture shows but the exit list does not. */
	const PASSAGES = {
		[ROOM.UNDER_TREE]: [['UP THE TREE', 'UP'], ['INTO THE KNOTHOLE', 'ENTER HOLE', THING.KNOTHOLE]],
		[ROOM.IN_TREE]: [['OUT ON THE BRANCH', 'GO BRANCH']],
		[ROOM.POND]: [['INTO THE POND', 'SWIM']],
		[ROOM.GREEN]: [['INTO THE HOLE', 'ENTER HOLE']],
		[ROOM.BRAMBLES]: [['THROUGH THE BRAMBLES', 'NORTH']],
	};

	class Menu {
		constructor(game) {
			this.game = game;
			this.forget();
		}

		forget() {
			this.words = [];
			this.noticed = [];
		}

		get knowledge() {
			return { words: this.words, noticed: this.noticed };
		}

		set knowledge({ words, noticed }) {
			this.words = words;
			this.noticed = noticed;
		}

		/** Carries out a leaf and returns what the player reads. */
		choose(leaf) {
			if (leaf.refusal !== undefined) {
				return GameData.messages[leaf.refusal].text;
			}
			const reply = leaf.commands.map((command) => this.game.type(command)).at(-1);
			if (leaf.startsOver) {
				this.forget();
			}
			for (const lesson of LESSONS) {
				const clue = reply.match(lesson.clue);
				if (clue && lesson.words) {
					this.words = [...new Set([...this.words, ...lesson.words(clue)])];
				}
				if (clue && lesson.thing && !this.noticed.includes(lesson.thing)) {
					this.noticed.push(lesson.thing);
				}
			}
			return reply;
		}

		/** The whole choice tree for this moment. Branches have `children`; empty ones are left out. */
		build() {
			if (this.game.isBetweenTurns) {
				return [this.leaf('PLAY AGAIN', ['Y'], { startsOver: true })];
			}
			return [
				this.branch('MOVE', this.moves()),
				this.branch('EXAMINE', this.looks()),
				this.branch('TALK', this.talks()),
				this.branch('TAKE', this.takes()),
				...this.actions(),
				this.branch('SAY', this.sayings()),
				this.branch('INVENTORY', this.inventory()),
			].filter((branch) => branch.children.length > 0);
		}

		// ---- Building blocks ----

		branch(label, children) {
			return { label, children };
		}

		leaf(label, commands, extra = {}) {
			return { label, commands, ...extra };
		}

		carried() {
			return [...this.game.things.keys()].filter((id) => id > 0 && this.game.isCarried(id) && this.labelOf(id));
		}

		here() {
			return this.game.thingsHere().filter((id) => this.labelOf(id) && this.wordFor(id));
		}

		labelOf(id) {
			if (NEEDS_NOTICING.includes(id) && !this.noticed.includes(id)) {
				return null;
			}
			const name = GameData.names[id][this.game.things[id].state]?.replace(/[<>.]/g, ''); // <WATCH> means it is being worn
			return name ?? UNLISTED[id] ?? null;
		}

		/** A word that the parser understands as exactly this thing in this room. */
		wordFor(id) {
			const entry = GameData.vocabulary.find(([word]) => {
				const match = this.game.lookUp(word);
				return [WORD.ITEM, WORD.SCENERY].includes(match.type) && match.id === id;
			});
			return entry?.[0];
		}

		onThing(verb, id) {
			return this.leaf(this.labelOf(id), [`${verb} ${this.wordFor(id)}`]);
		}

		// ---- One method per menu entry ----

		moves() {
			const { exitNames } = this.game.status();
			const exits = exitNames.split(' ').filter((name) => DIRECTIONS[name]).map((name) => {
				const [direction, index] = DIRECTIONS[name];
				const destination = GameData.rooms[this.game.room].exits[index];
				const isFamiliar = destination && this.game.visited.has(destination);
				const label = isFamiliar ? `${direction}: ${GameData.rooms[destination].title}` : direction;
				return this.leaf(label, [direction]);
			});
			const passages = (PASSAGES[this.game.room] ?? [])
				.filter(([, , thing]) => thing === undefined || this.noticed.includes(thing))
				.map(([label, command]) => this.leaf(label, [command]));
			return [...exits, ...passages];
		}

		looks() {
			return [
				this.leaf('SURROUNDINGS', ['LOOK']),
				...this.here().map((id) => this.onThing('LOOK', id)),
				this.leaf('YOURSELF', ['LOOK ME']),
			];
		}

		/** Characters speak up when the text game "looks" at them. */
		talks() {
			return this.here()
				.filter((id) => CHARACTERS.includes(id) && !SILENT.includes(id))
				.map((id) => this.onThing('LOOK', id));
		}

		takes() {
			return this.here().filter((id) => id < FIRST_SCENERY || id in Rules[VERB.GET]).map((id) => this.onThing('GET', id));
		}

		/** Each carried thing with everything that can be done to it: INVENTORY > WATCH > WEAR. */
		inventory() {
			const items = this.carried().map((id) => this.branch(this.labelOf(id), [
				this.onItem('EXAMINE', 'LOOK', id),
				...ACTIONS.filter((action) => this.isSuitable(action, id)).map(({ label, word }) => this.onItem(label, word, id)),
				this.pairing('GIVE', 'TO', id, this.here().filter((other) => CHARACTERS.includes(other)), this.give),
				this.pairing('USE', 'ON', id, [...this.here(), ...this.carried()], this.use),
				this.onItem('DROP', 'DROP', id),
			].filter(({ children }) => children?.length !== 0)));
			return items.length > 1 ? [...items, { ...this.leaf('DROP EVERYTHING', ['DROP ALL']), title: 'DROP EVERYTHING' }] : items;
		}

		onItem(label, verb, id) {
			return { ...this.onThing(verb, id), label, title: `${label} ${this.labelOf(id)}` };
		}

		/** INVENTORY > KEY > GIVE > BLIND BEGGAR, which reads as GIVE KEY TO BLIND BEGGAR. */
		pairing(label, preposition, id, targets, combine) {
			const title = `${label} ${this.labelOf(id)} ${preposition}`;
			const leaves = targets.filter((target) => target !== id).map((target) => {
				const leaf = combine.call(this, id, target);
				return { ...leaf, title: `${title} ${leaf.label}` };
			});
			return { ...this.branch(label, leaves), title };
		}

		combination(first, second) {
			const match = COMBINATIONS.find(([a, b]) => (a === first && b === second) || (a === second && b === first));
			return match?.[2];
		}

		give(id, target) {
			const command = this.combination(id, target);
			const isWelcome = target === THING.BEGGAR || RECIPIENTS[id]?.includes(target);
			return this.together(target, command ?? (isWelcome ? `GIVE ${this.wordFor(id)}` : undefined), GIVING_WONT_HELP);
		}

		use(id, target) {
			const command = this.combination(id, target);
			if (!command && CHARACTERS.includes(target)) {
				return this.give(id, target);
			}
			return this.together(target, command, NOT_POSSIBLE);
		}

		together(target, command, refusal) {
			return this.leaf(this.labelOf(target), command ? [command] : [], { refusal: command ? undefined : refusal });
		}

		isSuitable({ verb, only }, id) {
			const isWorn = GameData.names[id][this.game.things[id].state]?.startsWith('<');
			if (verb === VERB.WEAR && isWorn) {
				return false;
			}
			return only ? only.includes(id) : id in Rules[verb];
		}

		/** Verbs that suit something in this room; things being carried are handled by the inventory. */
		actions() {
			return ACTIONS.map((action) => {
				const things = this.here().filter((id) => this.isSuitable(action, id));
				return this.branch(action.label, things.map((id) => this.onThing(action.word, id)));
			});
		}

		sayings() {
			if (this.game.room === ROOM.ALLEY) {
				return [this.leaf('SORRY', ['SORRY'])];
			}
			return [
				...this.words.map((word) => this.leaf(`"${word}"`, [`SAY ${word}`])),
				this.leaf('SOMETHING RUDE', ['SHIT']),
			];
		}
	}

	globalThis.Menu = Menu;
})();
