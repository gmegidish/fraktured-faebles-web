// Fraktured Faebles engine: parser, clock, rooms and turn loop. No DOM; see ui.js for the page.
// Behaviour follows the 1985 6502 code, quirks included (tests/ compares both, turn by turn).
(() => {
	const { GameData, World, Rules } = globalThis;
	const { WORD, VERB, THING, ROOM, FORM, DIRECTION } = World;

	const FIRST_SCENERY = 0x31;
	const MAX_CARRIED = 6;
	const WORD_LENGTH = 5;
	const UNKNOWN_WORD = { type: WORD.UNKNOWN, id: 1, text: '' };
	const SAVE_VERSION = 1;

	const MESSAGE = {
		INTRO: 0x00, HUH: 0x01, NO_EXIT: 0x02, WHICH_WAY: 0x03, NOTHING_HAPPENS: 0x04, OK: 0x05,
		ARMS_FULL: 0x06, ALREADY_HAVE: 0x07, DONT_HAVE: 0x08, CANT_TAKE: 0x0a, CANT_GO_BACK: 0x0b,
		NOT_HERE: 0x0c, NO_MORE_TO_TELL: 0x0e, BE_SPECIFIC: 0x0f, EMPTY_HANDED: 0x2c, YOU_HAVE: 0x2d,
		TOO_LATE_TO_BE_SORRY: 0x33, SAY_WHAT: 0x3b, FROGS_CANT_CARRY: 0x4b, PLAY_AGAIN: 0x50, GOODBYE: 0x54,
		BLANK: 0x57, NOT_POSSIBLE: 0x62, LOOKED: 0x6c, WATCH_YOUR_MOUTH: 0x7d, NO_NEED_TO_BE_SORRY: 0x8e,
		OK_WATCH_YOUR_MOUTH: 0x8f, ONE_AT_A_TIME: 0x90, INTO_QUEENS_PAD: 0xb7, BEGGAR_LEAVES: 0xbd,
		YOU_WIN: 0xc8, ALL_DROPPED: 0xe2, NOTHING: 0xf2, POINTS: 0xf3, REALLY_QUIT: 0xf8, BUG_FLIES_AWAY: 0x56, SALT_DISINTEGRATES: 0x53,
	};

	const contains = (list, value) => list.includes(value);

	/** Returns {visited, state}, or null when the slot is empty, damaged or from another version. */
	function decodeSave(text) {
		try {
			const { version, visited, state } = JSON.parse(text);
			const isUsable = version === SAVE_VERSION && Array.isArray(visited) && Array.isArray(state.things)
				&& GameData.rooms[state.room] !== undefined;
			return isUsable ? { visited, state } : null;
		} catch {
			return null;
		}
	}

	class Game {
		/**
		 * @param {object} storage  save slots: {read(slot): string|null, write(slot, text)}
		 * @param {() => number} random  returns 0..255
		 */
		constructor(storage, random) {
			this.storage = storage;
			this.random = random;
			this.output = '';
			this.sounds = [];
			this.finished = false;
			this.isBetweenTurns = true; // false while waiting for a command, true during questions
			this.textMode = false;
			this.reset();
			this.script = this.play();
			this.script.next();
		}

		/** Feeds one line of player input and returns the text it produced. */
		type(line) {
			this.output = '';
			this.sounds = [];
			this.luck = this.random();
			this.finished = this.script.next(line.toUpperCase()).done;
			return this.output;
		}

		reset() {
			this.things = GameData.objects.map(([room, state, known, points]) => ({ room, state, known: known !== 0, points }));
			this.visited = new Set();
			this.room = ROOM.UNDER_TREE;
			this.previousRoom = 0;
			this.carriedCount = 0;
			this.form = FORM.HUMAN;
			this.password = ['Z', '9', 'K'];
			this.hour = 5;
			this.minute = 0;
			this.backTime = null; // BACK only works on the turn right after moving
			this.roomBeforeAlley = 0;
			this.mixedMode = false;
			this.textMode = false;
			this.quitting = false;
		}

		// ---- Output -------------------------------------------------------------------------

		print(text) {
			this.output += text;
		}

		say(id) {
			const message = GameData.messages[id];
			if (message.chime) {
				this.sounds.push('success');
			}
			this.print(message.text);
		}

		printThing(id) {
			const name = GameData.names[id][this.things[id].state];
			if (!name) {
				return;
			}
			if (this.output === '' || this.output.endsWith('\n')) {
				this.print('OBJECTS:');
			}
			this.print(` ${name}`);
		}

		// ---- World queries and changes --------------------------------------------------------

		isCarried(id) {
			return this.things[id].room === ROOM.CARRIED;
		}

		isHere(id) {
			return this.isCarried(id) || this.things[id].room === this.room;
		}

		/** Scenery first, then items: the order the original lists things in. */
		thingsHere() {
			const ids = [...this.things.keys()];
			const listed = [...ids.slice(FIRST_SCENERY), ...ids.slice(1, THING.CARD + 1)];
			return listed.filter((id) => this.things[id].room === this.room);
		}

		bringHere(id) {
			this.things[id].room = this.room;
		}

		get(id) {
			if (id >= FIRST_SCENERY) {
				return MESSAGE.CANT_TAKE;
			}
			if (this.things[id].room !== this.room) {
				return MESSAGE.ALREADY_HAVE;
			}
			if (this.form === FORM.FROG) {
				return MESSAGE.FROGS_CANT_CARRY;
			}
			if (this.carriedCount >= MAX_CARRIED) {
				return MESSAGE.ARMS_FULL;
			}
			this.things[id].room = ROOM.CARRIED;
			this.carriedCount++;
			return MESSAGE.OK;
		}

		drop(id) {
			const thing = this.things[id];
			if (thing.room !== ROOM.CARRIED) {
				return thing.room === this.room ? MESSAGE.DONT_HAVE : undefined;
			}
			if (id === THING.WATCH) {
				thing.state = 0;
			}
			thing.room = this.landingRoom();
			return MESSAGE.OK;
		}

		/** Where a dropped thing ends up: it sinks in the pond and falls out of trees. */
		landingRoom() {
			switch (this.room) {
				case ROOM.POND:
				case ROOM.UNDERWATER:
					this.sounds.push('splash');
					return ROOM.USED_UP;
				case ROOM.IN_TREE:
				case ROOM.TREE_TOP:
					return ROOM.UNDER_TREE;
				case ROOM.LIMB:
					return ROOM.BACKYARD;
				default:
					return this.room;
			}
		}

		useUp(id) {
			this.drop(id);
			this.things[id].room = ROOM.USED_UP;
		}

		dropAll() {
			const carried = [...this.things.keys()].filter((id) => id > 0 && this.isCarried(id));
			for (const id of carried) {
				if (id === THING.BUG || id === THING.SALT) {
					this.things[id].room = ROOM.USED_UP;
					this.say(id === THING.BUG ? MESSAGE.BUG_FLIES_AWAY : MESSAGE.SALT_DISINTEGRATES);
				} else {
					this.drop(id);
				}
			}
			return carried.length > 0 ? MESSAGE.ALL_DROPPED : MESSAGE.DONT_HAVE;
		}

		goTo(room) {
			if (this.room === ROOM.QUEENS_PAD && room === ROOM.TEA_PARTY) {
				this.say(MESSAGE.INTO_QUEENS_PAD);
			} else if (this.room === ROOM.TEA_PARTY) {
				this.leaveTeaParty();
			} else if (this.isHere(THING.BEGGAR)) {
				this.things[THING.BEGGAR].room = ROOM.USED_UP;
				if (room !== ROOM.ALLEY) {
					this.say(MESSAGE.BEGGAR_LEAVES);
				}
			}
			this.previousRoom = this.room;
			this.room = room;
			this.backTime = `${this.hour}:${this.minute + 1}`;
			return 0;
		}

		leaveTeaParty() {
			if (this.things[THING.CANDLE].state === 0) {
				return;
			}
			this.print("\nOK. BOY IT'S DARK IN HERE...\n");
			const beggar = this.things[THING.BEGGAR];
			const isAppleOnTable = this.things[THING.APPLE].room === this.room;
			if (isAppleOnTable && beggar.state !== 0) {
				beggar.state = 2; // the beggar stole the goodies and hid a mint in the brambles
			}
		}

		goBack() {
			const isDeadEnd = this.room === ROOM.ALLEY || this.room === ROOM.BEAUTY_ROOM;
			const justTurnedPrince = this.room === ROOM.DRY_LAND_AS_PRINCE && this.previousRoom !== ROOM.BRAMBLES;
			const justMoved = this.backTime === `${this.hour}:${this.minute}`;
			if (isDeadEnd || justTurnedPrince || this.previousRoom === 0 || !justMoved) {
				return MESSAGE.CANT_GO_BACK;
			}
			return this.goTo(this.previousRoom);
		}

		listInventory() {
			const carried = [...this.things.keys()].filter((id) => id > 0 && this.isCarried(id));
			if (carried.length === 0) {
				this.say(MESSAGE.EMPTY_HANDED);
				return;
			}
			this.say(MESSAGE.YOU_HAVE);
			carried.forEach((id) => this.printThing(id));
			this.print('\n');
		}

		listThingsHere() {
			this.print('\n');
			this.thingsHere().forEach((id) => this.printThing(id));
			this.print('\n');
		}

		/** What the status panel shows. */
		status() {
			const { title, exitNames } = GameData.rooms[this.room];
			const things = this.thingsHere().map((id) => GameData.names[id][this.things[id].state]).filter(Boolean);
			return { title, exitNames, things };
		}

		/** Picture shown for the current room; several rooms change with the story. */
		picture() {
			const { things } = this;
			const isGone = (id) => things[id].room === ROOM.USED_UP;
			switch (this.room) {
				case ROOM.POND: {
					const frog = things[THING.FROG];
					if (this.form !== FORM.HUMAN || frog.room !== this.room) {
						return 19;
					}
					return frog.state === 0 ? 4 : 16;
				}
				case ROOM.CLEARING:
					if (isGone(THING.RIP)) {
						return 13;
					}
					return things[THING.RIP].state === 0 ? 5 : 26;
				case ROOM.BEARS_OUTSIDE: return isGone(THING.GOLDILOCKS) ? 14 : 6;
				case ROOM.BEARS_HOUSE: return things[THING.BUG].room === ROOM.NOT_FOUND_YET ? 7 : 18;
				case ROOM.BABY_ROOM: return [8, 15, 31][things[THING.BABY_BEAR].state];
				case ROOM.GREEN: return isGone(THING.RABBIT) ? 24 : 10;
				case ROOM.GRAMMA_PATH: return isGone(THING.WOLF) ? 20 : 11;
				case ROOM.GRAMMA_HOUSE: return things[THING.WORM].room === ROOM.NOT_FOUND_YET ? 12 : 25;
				case ROOM.EAST_WEST_PATH: return isGone(THING.BEGGAR) ? 46 : 45;
				default: return this.room;
			}
		}

		/** Items to draw over the picture, as [id, state]. */
		visibleItems() {
			return this.thingsHere().filter((id) => id < FIRST_SCENERY).map((id) => [id, this.things[id].state]);
		}

		// ---- Turn loop ------------------------------------------------------------------------

		/** The whole game as a coroutine: every `yield` waits for a line of input. */
		*play() {
			this.say(MESSAGE.INTRO);
			yield;
			while (true) {
				while (this.room !== ROOM.WON && !this.quitting) {
					this.describeRoom();
					this.isBetweenTurns = false;
					const line = yield;
					this.isBetweenTurns = true;
					yield* this.turn(line);
				}
				if (this.quitting) {
					this.goTo(ROOM.GAME_OVER);
				} else {
					this.printVictory();
				}
				this.say(MESSAGE.PLAY_AGAIN);
				const answer = yield;
				if (answer.startsWith('N')) {
					this.say(MESSAGE.GOODBYE);
					return;
				}
				this.reset();
			}
		}

		*turn(line) {
			yield* this.interpret(this.parse(line));
			this.updateThings();
			if (this.quitting) {
				return;
			}
			this.advanceClock();
			if (this.room === ROOM.HAPPY_END) {
				this.goTo(ROOM.WON);
			}
		}

		describeRoom() {
			if (!this.visited.has(this.room)) {
				this.visited.add(this.room);
				this.print(`\n${GameData.rooms[this.room].description}`);
			}
			this.carriedCount = this.things.filter((thing, id) => id > 0 && thing.room === ROOM.CARRIED).length;
			for (const id of this.thingsHere()) {
				const thing = this.things[id];
				const isNews = !thing.known && (id < FIRST_SCENERY || thing.points !== 0);
				thing.known = true;
				if (isNews && !this.textMode) {
					this.printThing(id);
				}
			}
			if (!this.output.endsWith('\n')) {
				this.print('\n');
			}
		}

		/** Things that follow each other around: the player's body, glued papers, fishing tackle. */
		updateThings() {
			const { things } = this;
			things[THING.SELF].room = this.room;
			if (this.form === FORM.FROG) {
				things[THING.FROG].room = this.room;
			} else if (this.form === FORM.PRINCE) {
				things[THING.PRINCE].room = this.room;
			}
			if (things[THING.LETTER].state !== 0) {
				things[THING.LETTER].room = things[THING.SIGN].room;
			}
			if (things[THING.HONEY].state === 2) {
				things[THING.HONEY].room = things[THING.LETTER].room;
			}
			const tackle = [THING.POLE, THING.STRING, THING.PIN, THING.WORM];
			tackle.forEach((id, i) => {
				if (!this.isCarried(id)) {
					things[id].state = 0;
					if (i < tackle.length - 1) {
						things[tackle[i + 1]].state = 0;
					}
				}
			});
		}

		advanceClock() {
			this.minute++;
			if (this.minute === 60) {
				this.minute = 0;
				this.hour = this.hour === 12 ? 1 : this.hour + 1;
			}
			// The prince's password is rolled during the first three minutes of the game.
			if (this.hour === 5 && this.minute >= 1 && this.minute <= 3) {
				const firstCharacters = ['Q', '1', 'A'];
				const index = this.minute - 1;
				this.password[index] = String.fromCharCode(firstCharacters[index].charCodeAt(0) + (this.luck & 7));
			}
		}

		printVictory() {
			const { things } = this;
			// The "score" was really sixteen digits of game state, for a mail-in contest code.
			const digits = [
				things[THING.HIVE].room, this.previousRoom, this.form, things[0x2c].room, this.room,
				things[THING.PACKET].state, things[THING.BEGGAR].state, things[0x3c].room, this.carriedCount,
				things[THING.GRAMMA].room, things[0x29].state, things[0x20].room, things[0x1d].state,
				things[0x25].room, things[THING.STRING].state, 7,
			].map((value) => (value & 15) % 10);
			this.say(MESSAGE.YOU_WIN);
			this.print(digits.join(''));
			this.say(MESSAGE.POINTS);
		}

		// ---- Parser -------------------------------------------------------------------------

		parse(line) {
			const typed = line.split(' ').filter((word) => word !== '');
			const [first, second] = [this.lookUp(typed[0] ?? ''), this.lookUp(typed[1] ?? '')];
			for (const word of [first, second]) {
				const isMint = word.type === WORD.ITEM && word.id === THING.MINT;
				if (this.room === ROOM.TEA_PARTY && isMint) {
					word.type = WORD.SCENERY;
					word.id = THING.MINTS;
				}
			}
			if (this.room === ROOM.UNDERWATER) {
				if (first.type === WORD.VERB && first.id === VERB.SWIM) {
					first.type = WORD.GO;
				} else {
					for (const word of [first, second]) {
						if (word.id === THING.FISH) {
							word.id = THING.SWIMMING_FISH;
						}
					}
				}
			}
			return [first, second];
		}

		lookUp(text) {
			const key = text.slice(0, WORD_LENGTH);
			for (const [word, type, id, room] of GameData.vocabulary) {
				if (word !== key) {
					continue;
				}
				if (type !== WORD.SCENERY) {
					return { type, id, text };
				}
				if (room === 0 || room === this.room) {
					return { type, id: id + FIRST_SCENERY - 1, text };
				}
			}
			return { ...UNKNOWN_WORD, text };
		}

		isPassword(word) {
			return word.type === WORD.UNKNOWN && word.text.slice(0, 3) === this.password.join('');
		}

		*interpret([first, second]) {
			const reply = yield* this.react(first, second);
			if (!reply) {
				return;
			}
			if (reply === MESSAGE.HUH || reply === MESSAGE.NOT_POSSIBLE) {
				this.say(this.luck < 0x80 ? MESSAGE.HUH : MESSAGE.NOT_POSSIBLE);
			} else {
				this.say(reply);
			}
		}

		/** Works out what the two words mean together. Returns the id of the reply message, or 0. */
		*react(first, second) {
			const verbs = [first, second].filter((word) => word.type === WORD.VERB).map((word) => word.id);
			const rudeOrSorry = verbs.find((id) => id === VERB.SWEAR || id === VERB.SORRY);
			if (rudeOrSorry === VERB.SWEAR) {
				return this.swear();
			}
			if (rudeOrSorry === VERB.SORRY) {
				return this.apologize();
			}
			if (this.isPassword(first) || this.isPassword(second)) {
				return yield* this.act(VERB.PASSWORD);
			}
			switch (first.type) {
				case WORD.NONE: return this.emptyLine();
				case WORD.GO: return yield* this.reactToGo(second);
				case WORD.DIRECTION: return yield* this.reactToDirection(first, second);
				case WORD.VERB: return yield* this.reactToVerb(first, second);
				case WORD.SCENERY: return yield* this.reactToScenery(first, second);
				case WORD.ITEM: return yield* this.reactToItem(first, second);
				default: return MESSAGE.NOT_POSSIBLE;
			}
		}

		swear() {
			if (this.room !== ROOM.ALLEY) {
				this.roomBeforeAlley = this.room;
				this.goTo(ROOM.ALLEY);
			}
			return MESSAGE.WATCH_YOUR_MOUTH;
		}

		apologize() {
			if (this.room !== ROOM.ALLEY) {
				return MESSAGE.NO_NEED_TO_BE_SORRY;
			}
			if (this.roomBeforeAlley === 0) {
				return MESSAGE.TOO_LATE_TO_BE_SORRY;
			}
			this.say(MESSAGE.OK_WATCH_YOUR_MOUTH);
			return this.goTo(this.roomBeforeAlley);
		}

		emptyLine() {
			this.minute--; // takes no time
			if (!this.mixedMode) {
				return MESSAGE.NOTHING;
			}
			this.textMode = !this.textMode;
			return MESSAGE.BLANK;
		}

		*reactToGo(second) {
			switch (second.type) {
				case WORD.NONE:
				case WORD.GO:
					return MESSAGE.WHICH_WAY;
				case WORD.DIRECTION:
					return yield* this.move(second.id);
				case WORD.UNKNOWN:
					return MESSAGE.NOT_POSSIBLE;
				case WORD.ITEM:
				case WORD.SCENERY:
					return yield* this.actOn(VERB.USE, second.id);
				default:
					return yield* this.actIfMovement(second.id);
			}
		}

		/** "GO ENTER", "EXIT GO" and "GO BACK". */
		*actIfMovement(verb) {
			if (contains([VERB.ENTER, VERB.EXIT, VERB.BACK], verb)) {
				return yield* this.act(verb);
			}
			return MESSAGE.HUH;
		}

		*reactToDirection(first, second) {
			if (second.type === WORD.NONE || second.type === WORD.GO) {
				return yield* this.move(first.id);
			}
			const isUpOrDown = first.id === DIRECTION.UP || first.id === DIRECTION.DOWN;
			if (second.type === WORD.SCENERY && isUpOrDown) {
				return yield* this.actOn(VERB.USE, second.id);
			}
			return MESSAGE.HUH;
		}

		*reactToVerb(first, second) {
			const verb = first.id;
			if (verb === VERB.GET && second.id === VERB.ALL) {
				return MESSAGE.ONE_AT_A_TIME;
			}
			if (verb === VERB.DROP && second.id === VERB.ALL) {
				return yield* this.act(VERB.DROP_ALL);
			}
			if (verb === VERB.MIXED) {
				this.mixedMode = true;
				return MESSAGE.OK;
			}
			if (verb === VERB.SAY) {
				return yield* this.speak(second);
			}
			if (verb === VERB.SAVE && second.id === VERB.GAME) {
				return yield* this.saveGame();
			}
			if (verb === VERB.RESTORE && second.id === VERB.GAME) {
				return yield* this.restoreGame();
			}
			switch (second.type) {
				case WORD.NONE:
					return yield* this.act(verb);
				case WORD.GO:
					return yield* this.actIfMovement(verb);
				case WORD.DIRECTION: {
					const isUpOrDown = second.id === DIRECTION.UP || second.id === DIRECTION.DOWN;
					return verb === VERB.CLIMB && isUpOrDown ? yield* this.move(second.id) : MESSAGE.HUH;
				}
				case WORD.UNKNOWN:
					return verb === VERB.LOOK ? MESSAGE.NO_MORE_TO_TELL : MESSAGE.NOT_POSSIBLE;
				case WORD.ITEM:
				case WORD.SCENERY:
					return yield* this.actOn(verb, second.id);
				default: // "GET INVENTORY", "GET LOOK"...
					return verb === VERB.GET && second.id < VERB.GET ? yield* this.act(second.id) : MESSAGE.HUH;
			}
		}

		*reactToScenery(first, second) {
			switch (second.type) {
				case WORD.VERB: return yield* this.actOn(second.id, first.id);
				case WORD.GO: return yield* this.actOn(VERB.USE, first.id);
				case WORD.NONE: return yield* this.examine(first.id);
				default: return MESSAGE.HUH;
			}
		}

		*reactToItem(first, second) {
			const isFishingHere = first.id === THING.FISH && this.room === ROOM.POND;
			if (second.type === WORD.VERB) {
				return yield* this.actOn(second.id, first.id);
			}
			if (second.type === WORD.NONE && !isFishingHere) {
				return yield* this.examine(first.id);
			}
			if (!contains([WORD.NONE, WORD.ITEM, WORD.SCENERY], second.type)) {
				return MESSAGE.NOT_POSSIBLE;
			}
			if (first.id === THING.SALT && contains([THING.BIRD, THING.PORRIDGE], second.id)) {
				return yield* this.actOn(VERB.USE, THING.SALT);
			}
			if (first.id === THING.FISH && (second.id === THING.POND || second.type === WORD.NONE)) {
				return yield* this.actOn(VERB.CATCH, THING.FISH);
			}
			return MESSAGE.NOT_POSSIBLE;
		}

		*examine(id) {
			if (this.isHere(id)) {
				return yield* this.actOn(VERB.LOOK, id);
			}
			return this.things[id].known ? MESSAGE.NOT_HERE : MESSAGE.NOT_POSSIBLE;
		}

		*speak(second) {
			if (second.type === WORD.NONE) {
				return MESSAGE.SAY_WHAT;
			}
			const magicWords = [VERB.ABRACADABRA, VERB.ARACADARA, VERB.WENDI];
			if (second.type === WORD.VERB && contains(magicWords, second.id)) {
				return yield* this.applyRule(second.id, 0, 0);
			}
			this.say(MESSAGE.NOTHING_HAPPENS);
			return 0;
		}

		*move(direction) {
			const exit = GameData.rooms[this.room].exits[direction - 1];
			if (exit) {
				return this.goTo(exit);
			}
			return yield* this.applyRule(VERB.BLOCKED, direction, MESSAGE.NO_EXIT);
		}

		/** A verb on its own. */
		*act(verb) {
			if (verb === VERB.LOOK) {
				this.say(MESSAGE.LOOKED);
				if (!this.textMode) {
					this.listThingsHere();
				}
				return 0;
			}
			return yield* this.applyRule(verb, 0, MESSAGE.BE_SPECIFIC);
		}

		/** A verb with a thing. */
		*actOn(verb, id) {
			const isCastingForFish = this.room === ROOM.POND && id === THING.FISH && verb === VERB.CATCH;
			if (this.isHere(id)) {
				return yield* this.applyRule(verb, id, MESSAGE.HUH);
			}
			if (this.things[id].known) {
				return MESSAGE.NOT_HERE;
			}
			return isCastingForFish ? yield* this.applyRule(verb, id, MESSAGE.HUH) : MESSAGE.NOT_POSSIBLE;
		}

		*applyRule(verb, id, defaultReply) {
			const rules = Rules[verb] ?? {};
			const rule = rules[id] ?? (id === 0 ? undefined : rules.anything);
			if (rule === undefined) {
				return defaultReply;
			}
			if (typeof rule === 'number') {
				return rule;
			}
			const result = rule(this, id);
			const reply = typeof result === 'object' ? yield* result : result;
			return reply ?? defaultReply;
		}

		// ---- Saved games -----------------------------------------------------------------------

		*askSlot() {
			this.print('\n\nGAME NUMBER? (1-7): ');
			const slot = (yield)[0];
			return slot >= '1' && slot <= '7' ? slot : null;
		}

		*saveGame() {
			const slot = yield* this.askSlot();
			if (slot === null) {
				return this.reportSave(false);
			}
			const { things, room, previousRoom, carriedCount, form, password, hour, minute, backTime, roomBeforeAlley, mixedMode } = this;
			const state = { things, room, previousRoom, carriedCount, form, password, hour, minute, backTime, roomBeforeAlley, mixedMode };
			const text = JSON.stringify({ version: SAVE_VERSION, visited: [...this.visited], state });
			return this.reportSave(this.storage.write(slot, text));
		}

		*restoreGame() {
			const slot = yield* this.askSlot();
			const saved = slot === null ? null : decodeSave(this.storage.read(slot));
			if (saved === null) {
				return this.reportSave(false);
			}
			Object.assign(this, saved.state);
			this.visited = new Set(saved.visited);
			return this.reportSave(true);
		}

		reportSave(succeeded) {
			this.print(succeeded ? '\n\nOK!\n\n' : '\n\nGAME NOT SAVED!\n\n');
			return 0;
		}

		*quit() {
			this.say(MESSAGE.REALLY_QUIT);
			const answer = yield;
			if (!answer.startsWith('Y')) {
				return MESSAGE.OK;
			}
			this.quitting = true;
			return 0;
		}
	}

	globalThis.Game = Game;
})();
