// Puzzle rules: Rules[verb][thing] is either a message number or a function (game, thing) => reply.
// Key 0 is the verb on its own and `anything` is any other thing. A function may return a message
// number, 0 for "say nothing more", undefined for the default reply, or a generator that asks for input.
// Message numbers index GameData.messages; the comments quote them.
globalThis.Rules = (() => {
	const { VERB, THING, ROOM, FORM, DIRECTION } = globalThis.World;

	const goTo = (room) => (game) => game.goTo(room);
	const get = (game, id) => game.get(id);
	const drop = (game, id) => game.drop(id);
	const stateOf = (game, id) => game.things[id].state;
	const setState = (game, id, state) => {
		game.things[id].state = state;
	};
	const isNotFoundYet = (game, id) => game.things[id].room === ROOM.NOT_FOUND_YET;
	const isUsedUp = (game, id) => game.things[id].room === ROOM.USED_UP;

	/** Reply depends on the thing's state; the last reply covers all later states. */
	const byState = (...replies) => (game, id) => replies[Math.min(stateOf(game, id), replies.length - 1)];

	/** Wraps a rule so that it only applies to things in the player's hands. */
	const whenCarried = (rule) => (game, id) => (game.isCarried(id) ? rule(game, id) : game.drop(id));

	// ---- Looking and reading ----

	function readWatch(game) {
		game.print(`\nIT READS: ${game.hour}:${String(game.minute).padStart(2, '0')}.\n`);
		return 0;
	}

	function readEtchings(game) {
		game.say(0x68); // ETCHINGS ON THE WALL READ: 'YORA CROKER...
		game.print(`${game.password.join('')}'.\n`);
		return 0;
	}

	const readSign = byState(0x9a, 0x9b, 0x9c, 0x9d); // IT READS, 'GOLF SEASON NOW OPEN' | IT READS, ' OLF SEASON NOW OPEN' | IT READS, 'WOLF SEASON NOW OPEN' | OK, BUT YOU HAD TO DROP YOUR LOAD.
	const readKey = byState(0xa6, 0xa9, 0xaa); // IT READS: 'ONE GOOD TURN DESERVES ANOTHER' | IT READS, 'SAY WENDI' | IT LOOKS TASTY. IT READS 'EAT ME!'

	function lookAtSelf(game) {
		return { [FORM.HUMAN]: 0x41, [FORM.FROG]: 0x42, [FORM.PRINCE]: 0x43 }[game.form]; // YOU'RE A PRETTY GOOD ADVENTURER. | YOU'RE A PRETTY CUTE LOOKING FROG. | YOU'RE A VERY HANDSOME PRINCE.
	}

	function lookAtFrog(game) {
		if (game.form !== FORM.HUMAN) {
			return lookAtSelf(game);
		}
		return stateOf(game, THING.FROG) === 0 ? 0x49 : 0x77; // THE FROG LOOKS LIKE HE COULD CROAK. | HE LOOKS AT YOU HAPPILY BUG-EYED.
	}

	const lookAtPrince = (game) => (game.form === FORM.PRINCE ? lookAtSelf(game) : 0x4c); // THE PRINCE LOOKS AT YOU AND SAYS, 'OK...

	function lookAtBeggar(game) {
		if (game.room === ROOM.EAST_WEST_PATH) {
			game.print("THE BEGGAR BABBLES,\n'BETTER BESTOW BACKYARD BENEATH BUGGY\nBRANCH BEFORE BECOMING BUG-EYED BEAST'\n");
			return 0;
		}
		return 0xb2; // HE SAYS, 'CAN YOU PLEASE HELP ME? I...
	}

	const lookAtQueen = (game) => (game.things[THING.APPLE].room === game.room ? 0x55 : 0x51); // 'THE ONLY KEY NOW IS BLIND LUCK...' | 'BEGGING YOUR PARDON, PRINCEY, BUT...

	/** Red drops the apple once, after the wolf is gone. */
	function inspectBasket(game) {
		if (game.isHere(THING.WOLF)) {
			return 0x45; // CAN'T. THERE'S A BIG BAD WOLF HERE.
		}
		if (!isNotFoundYet(game, THING.APPLE)) {
			return 0xca; // RED WON'T LET YOU NEAR HER BASKET.
		}
		game.bringHere(THING.APPLE);
		game.say(0xca); // RED WON'T LET YOU NEAR HER BASKET.
		return 0xcb; // BUT SHE DROPS SOMETHING FOR YOU.
	}

	const lookAtBasket = (game) => (game.isHere(THING.WOLF) ? 0x80 : inspectBasket(game)); // IT'S A BASKET OF GOODIES.

	function searchRip(game) {
		if (stateOf(game, THING.RIP) !== 0) {
			return 0x6f; // YOU HEAR, 'SEARCH YOURSELF!'
		}
		if (isNotFoundYet(game, THING.KEY)) {
			game.bringHere(THING.KEY);
			return 0x6e; // OK, YOU FOUND SOMETHING IN ONE OF HIS...
		}
		setState(game, THING.RIP, 1);
		return 0x72; // RIP WAKES UP AND SAYS, 'I THOUGHT I WAS...
	}

	function searchBrambles(game) {
		if (stateOf(game, THING.BEGGAR) !== 2) {
			return 0xb9; // OK. NOTHING FOUND.
		}
		if (!isNotFoundYet(game, THING.MINT)) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		game.bringHere(THING.MINT);
		return 0xba; // OK. FOUND SOMETHING!
	}

	// ---- Taking ----

	const getHive = (game, id) => (stateOf(game, THING.HIVE) === 0 ? 0x1f : game.get(id)); // YOU ARE ATTACKED AND STUNG BY BEES!...
	const getNest = (game) => (stateOf(game, THING.BIRD) === 0 ? 0x21 : 0x5f); // YOU ARE ATTACKED AND PECKED BY A GIGANTIC... | THE NEST IS SECURELY FASTENED.
	const getEgg = (game, id) => (stateOf(game, THING.BIRD) === 0 ? 0x21 : game.get(id)); // YOU ARE ATTACKED AND PECKED BY A GIGANTIC...
	const getSalt = (game, id) => (stateOf(game, id) === 0 ? game.get(id) : 0x60); // THE SALT CANNOT BE REMOVED.
	const getHoney = (game, id) => (stateOf(game, id) === 2 ? 0xa4 : game.get(id)); // IT IS PERMANENTLY ATTACHED.
	const getLetter = (game, id) => (stateOf(game, id) === 0 ? game.get(id) : 0xa4); // IT IS PERMANENTLY ATTACHED.
	const getDiaper = (game) => (stateOf(game, THING.BABY_BEAR) === 0 ? 0x28 : 0x31); // NOT A GOOD IDEA. BABY MAY BE SMALL BUT... | CAN'T. BABY IS LAYING ON IT.

	function getSign(game, id) {
		const reply = game.get(id);
		if (!game.isCarried(id) || reply !== 0x05 || stateOf(game, id) !== 0) { // OK.
			return reply;
		}
		setState(game, id, 1);
		return 0x9e; // OK, BUT PART OF THE SIGN FELL OFF AND...
	}

	// ---- Dropping ----

	function dropBug(game, id) {
		game.things[id].room = ROOM.USED_UP;
		return 0x56; // THE BUG QUICKLY FLIES AWAY....
	}

	function dropSalt(game, id) {
		game.things[id].room = ROOM.USED_UP;
		return 0x53; // THE SALT HAS DISINTEGRATED....
	}

	const dropHoney = (game, id) => (stateOf(game, id) === 2 ? 0xa4 : game.drop(id)); // IT IS PERMANENTLY ATTACHED.
	const dropLetter = (game, id) => (stateOf(game, id) === 0 ? game.drop(id) : 0xa4); // IT IS PERMANENTLY ATTACHED.

	// ---- Getting around ----

	function climbToLimb(game) {
		if (stateOf(game, THING.HIVE) === 0) {
			return 0x1f; // YOU ARE ATTACKED AND STUNG BY BEES!...
		}
		return stateOf(game, THING.BIRD) === 0 ? 0x21 : game.goTo(ROOM.LIMB); // YOU ARE ATTACKED AND PECKED BY A GIGANTIC...
	}

	function enterPond(game) {
		if (game.form === FORM.HUMAN) {
			if (game.carriedCount > 0) {
				game.dropAll();
				game.say(0x9d); // OK, BUT YOU HAD TO DROP YOUR LOAD.
			}
			if (!isUsedUp(game, THING.FROG)) {
				game.useUp(THING.FROG);
				game.say(0x3f); // OH-OH, THE SPLASH YOU MADE SCARED THE...
			}
		}
		return game.goTo(ROOM.UNDERWATER);
	}

	const swim = (game) => (game.room === ROOM.POND ? enterPond(game) : undefined);

	function passPondCrack(game) {
		if (game.room === ROOM.QUEENS_PAD) {
			return 0xf9; // THE HATTER WON'T LET YOU PASS...
		}
		if (game.room === ROOM.UNDERWATER) {
			return game.form === FORM.FROG ? game.goTo(ROOM.DRY_LAND) : 0x44; // YOU DON'T FIT THROUGH THE CRACK.
		}
		return undefined;
	}

	const enterKnothole = (game) => (game.form === FORM.HUMAN ? 0x91 : 0x92); // YOU ARE TOO BIG TO FIT IN THE HOLE. | YOU'RE NOT A TREE FROG!
	const enterGolfHole = (game) => (game.form === FORM.HUMAN ? 0xa8 : game.goTo(ROOM.HOLE)); // YOU DON'T FIT INTO A 4-INCH HOLE!

	function climb(game) {
		const destination = {
			[ROOM.UNDER_TREE]: ROOM.IN_TREE,
			[ROOM.IN_TREE]: ROOM.UNDER_TREE,
			[ROOM.TREE_TOP]: ROOM.IN_TREE,
		}[game.room];
		return destination ? game.goTo(destination) : 0x0f; // I UNDERSTAND, BUT BE MORE SPECIFIC.
	}

	function jump(game) {
		if (game.isHere(THING.BRAMBLES)) {
			return 0x58; // YOU CANNOT HIGH-JUMP THE BRAMBLES.
		}
		if (game.room === ROOM.IN_TREE) {
			return game.goTo(ROOM.UNDER_TREE);
		}
		return game.room === ROOM.TREE_TOP || game.room === ROOM.LIMB ? 0xd7 : undefined; // THE FALL WOULD BE FATAL FROM HERE.
	}

	function vaultAnywhere(game) {
		if (!game.isCarried(THING.POLE)) {
			return undefined;
		}
		return game.form === FORM.PRINCE ? 0x18 : 0xcd; // NO, BUT YOU'RE ON THE RIGHT TRACK. | ONLY PRINCES CAN DO THAT.
	}

	function vaultBrambles(game) {
		if (!game.isCarried(THING.POLE)) {
			return undefined;
		}
		if (game.form !== FORM.PRINCE) {
			return 0xcd; // ONLY PRINCES CAN DO THAT.
		}
		game.say(0x34); // 
		game.dropAll();
		return game.goTo(ROOM.BEAUTY_ROOM);
	}

	const vault = (game) => (game.isHere(THING.BRAMBLES) ? vaultBrambles(game) : vaultAnywhere(game));

	// ---- Magic words ----

	function calmTheBees(game) {
		if (game.room !== ROOM.IN_TREE || stateOf(game, THING.HIVE) !== 0) {
			return 0x04; // NOTHING HAPPENS.
		}
		setState(game, THING.HIVE, 1);
		return 0x05; // OK.
	}

	const angerTheBees = (game) => (game.room === ROOM.IN_TREE && stateOf(game, THING.HIVE) === 0 ? 0xa0 : 0x04); // BUZZZZZZZZ.... | NOTHING HAPPENS.

	function sayWendi(game) {
		const state = stateOf(game, THING.KEY);
		if (state !== 1) {
			return state === 2 ? 0x04 : 0x01; // NOTHING HAPPENS. | SORRY, CAN'T DO THAT RIGHT NOW.
		}
		setState(game, THING.KEY, 2);
		return 0x05; // OK.
	}

	function sayPassword(game) {
		const isRolled = game.password[0] !== 'Z';
		if (!isRolled || game.form !== FORM.FROG || !game.isHere(THING.PRINCE)) {
			return 0x04; // NOTHING HAPPENS.
		}
		setState(game, THING.PRINCE, 1);
		game.form = FORM.PRINCE;
		game.say(0xe6); // THE PRINCE BENDS DOWN, KISSES YOU, AND...
		return game.goTo(ROOM.DRY_LAND_AS_PRINCE);
	}

	// ---- Eating ----

	function eatApple(game, id) {
		if (game.form === FORM.FROG) {
			return 0x61; // FROGS DON'T EAT APPLES.
		}
		game.useUp(id);
		return 0xd5; // OK, YOU WERE SO HUNGRY THAT YOU DEVOURED...
	}

	const eat = (reply) => (game, id) => {
		game.useUp(id);
		return reply;
	};

	function eatHoney(game, id) {
		if (stateOf(game, id) === 2) {
			return 0xa4; // IT IS PERMANENTLY ATTACHED.
		}
		game.useUp(id);
		return 0x2f; // OK, YOU HAVE DEVOURED THE HONEY.
	}

	function eatKey(game, id) {
		if (stateOf(game, id) !== 2) {
			return 0xac; // THE KEY IS TOO TOUGH TO EAT.
		}
		game.useUp(id);
		return 0xae; // OK. THANKS, THE KEY WAS DELICIOUS!
	}

	// ---- Kissing and biting ----

	function kissFrog(game) {
		if (game.form !== FORM.HUMAN) {
			return 0xdc; // VAIN, VAIN.
		}
		if (stateOf(game, THING.FROG) !== 1) {
			return 0x69; // IT'S FAR OUT OF YOUR REACH.
		}
		setState(game, THING.FROG, 2);
		game.form = FORM.FROG;
		if (game.carriedCount === 0) {
			return 0x40; // OK! YOU HAVE BEEN TRANSFORMED INTO A FROG!
		}
		game.dropAll();
		return 0x96; // OK! YOU HAVE BEEN TRANSFORMED INTO A...
	}

	const kissPrince = (game) => (game.form === FORM.FROG ? 0xdd : 0xdc); // THE PRINCE THINKS YOU ARE BITING HIM AND... | VAIN, VAIN.

	function kissBeauty(game) {
		if (isUsedUp(game, THING.MINT)) {
			return game.goTo(ROOM.HAPPY_END);
		}
		game.say(0x2b); // BEAUTY WAKES AND YELLS 'EEEEEYUK!!'
		game.goTo(ROOM.ALLEY);
		game.roomBeforeAlley = 0;
		return 0;
	}

	function biteBeggar(game) {
		game.roomBeforeAlley = game.room;
		game.goTo(ROOM.ALLEY);
		return 0xb3; // CRUEL....
	}

	// ---- Giving ----

	function giveAway(game, id) {
		if (!game.isCarried(id)) {
			return game.drop(id);
		}
		if (!game.isHere(THING.BEGGAR)) {
			return 0x47; // GIVING IT AWAY NOW WON'T HELP YOU.
		}
		game.useUp(THING.BEGGAR);
		game.useUp(id);
		game.say(0xbc); // THE BEGGAR TAKES IT AND SAYS 'THANKS,
		return 0xb0; // I'LL TRY TO FIND SOME USE FOR THIS.'
	}

	/** Gives a carried thing to a character who wants it; otherwise the beggar may grab it. */
	const giveTo = (character, rule) => whenCarried((game, id) => (game.isHere(character) ? rule(game, id) : giveAway(game, id)));

	const refuseDessert = giveTo(THING.PAPA_BEAR, () => 0x86); // PAPA SAYS, 'THANKS, BUT NO DESERT BEFORE...

	const giveHive = whenCarried((game, id) => {
		if (game.isHere(THING.PAPA_BEAR)) {
			return 0x86; // PAPA SAYS, 'THANKS, BUT NO DESERT BEFORE...
		}
		if (!game.isHere(THING.BABY_BEAR)) {
			return giveAway(game, id);
		}
		setState(game, THING.BABY_BEAR, 1);
		game.useUp(id);
		game.bringHere(THING.HONEY);
		setState(game, THING.HONEY, 1);
		return 0x73; // BABY SMASHES THE HIVE AND SPLATTERS...
	});

	const giveEgg = whenCarried((game, id) => {
		if (game.room !== ROOM.GOLF_COURSE) {
			return giveAway(game, id);
		}
		game.useUp(id);
		game.things[THING.LETTER].room = ROOM.GREEN;
		return 0xc9; // THE PIG TAKES THE EGG, TEES IT UP, TAKES...
	});

	const giveWatch = giveTo(THING.RABBIT, (game, id) => {
		game.useUp(THING.RABBIT);
		game.useUp(id);
		game.bringHere(THING.STRING);
		return 0x4d; // THE RABBIT SAYS, 'ON TIME!' HE DROPS...
	});

	function feedBird(game) {
		if (!game.isHere(THING.WORM)) {
			return undefined;
		}
		game.useUp(THING.WORM);
		return 0xd6; // OK, THE BIRD DEVOURED THE WORM.
	}

	const giveApple = giveTo(THING.GRAMMA, (game, id) => {
		if (!isNotFoundYet(game, THING.WORM)) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		game.bringHere(THING.WORM);
		setState(game, id, 1);
		game.drop(id);
		return 0xd2; // OK. GRAMMA NIBBLES THE APPLE AND SCREAMS...
	});

	const giveFish = giveTo(THING.PAPA_BEAR, (game, id) => {
		game.things[THING.BUG].room = ROOM.LIMB;
		game.useUp(id);
		game.say(0x37); // PAPA BEAR EATS THE FISH, AND SAYS,...
		return 0x38; // THERE'S A BUG IN THIS PROGRAM..."
	});

	const giveNoDoz = giveTo(THING.RIP, (game, id) => {
		if (stateOf(game, THING.RIP) === 0) {
			return 0x99; // RIP IS NOT VERY RECEPTIVE...
		}
		game.useUp(THING.RIP);
		game.useUp(id);
		game.bringHere(THING.COMB);
		return 0x4a; // RIP SAYS 'THANKS, I NEEDED THAT!' AS HE...
	});

	const giveComb = giveTo(THING.GOLDILOCKS, (game, id) => {
		game.useUp(THING.GOLDILOCKS);
		game.useUp(id);
		game.bringHere(THING.NOTE);
		game.bringHere(THING.PACKET);
		return 0x46; // GOLDI COMBS HER LOCKS, AND LEAVES,...
	});

	const giveBug = giveTo(THING.FROG, (game, id) => {
		setState(game, THING.FROG, 1);
		game.things[id].room = ROOM.USED_UP;
		return 0x36; // THE FROG EYES THE BUG AND QUICKLY JUMPS...
	});

	const giveSalt = giveTo(THING.PAPA_BEAR, (game, id) => {
		setState(game, id, 1);
		game.drop(id);
		setState(game, THING.PORRIDGE, 1);
		return 0xe0; // PAPA GRABS THE SALT AND POURS IT ON THE...
	});

	const giveKey = giveTo(THING.BEGGAR, (game, id) => {
		game.useUp(THING.BEGGAR);
		game.things[THING.CARD].known = true;
		game.things[THING.CARD].room = ROOM.CARRIED;
		game.say(0xaf); // HE GIVES YOU A CARD AND SAYS 'THANKS!
		game.useUp(id);
		if (stateOf(game, id) !== 2) {
			return 0xb0; // I'LL TRY TO FIND SOME USE FOR THIS.'
		}
		setState(game, THING.BEGGAR, 1);
		return 0xb1; // OFF AND ON I'LL STICK ONE IN THE STICKERS...
	});

	const giveCard = giveTo(THING.HATTER, (game, id) => {
		game.useUp(id);
		return game.goTo(ROOM.TEA_PARTY);
	});

	function showSign(game, id) {
		if (stateOf(game, id) !== 2) {
			return undefined;
		}
		if (!game.isHere(THING.WOLF)) {
			return 0x04; // NOTHING HAPPENS.
		}
		game.useUp(THING.WOLF);
		return 0x9f; // THE WOLF TAKES ONE LOOK AT THE SIGN AND...
	}

	const showCard = (game) => (game.isHere(THING.HATTER) ? giveCard(game, THING.CARD) : 0xb4); // NO ONE HERE SEEMS INTERESTED...

	// ---- Putting things on things ----

	const applySalt = whenCarried((game, id) => {
		if (game.isHere(THING.PAPA_BEAR)) {
			return giveSalt(game, id);
		}
		if (!game.isHere(THING.BIRD)) {
			return 0x39; // I'M NOT SURE WHAT YOU MEAN...
		}
		setState(game, THING.BIRD, 1);
		setState(game, id, 1);
		game.bringHere(id);
		return 0xe1; // OK, I SALTED THE BIRD'S TAIL.
	});

	function applyHoney(game, id) {
		if (stateOf(game, id) === 2) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		if (!game.isHere(THING.LETTER)) {
			return 0x11; // NOT A BAD IDEA, BUT YOU'LL NEED SOMETHING...
		}
		setState(game, id, 2);
		return 0xa1; // OK, I PUT THE HONEY ON THE LETTER.
	}

	function stickLetter(game, id) {
		if (stateOf(game, id) !== 0) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		if (!game.isHere(THING.SIGN) || stateOf(game, THING.SIGN) === 0) {
			return 0x12; // THERE'S NOWHERE TO PUT IT.
		}
		if (stateOf(game, THING.HONEY) !== 2) {
			return 0xa3; // THE LETTER WON'T STICK TO THE SIGN.
		}
		setState(game, THING.SIGN, 2);
		setState(game, id, 1);
		return 0xa2; // OK, I PUT THE LETTER ON THE SIGN.
	}

	/** The fishing rod is built in order: string on pole, pin on string, worm on pin. */
	const attachTo = (base) => (game, id) => {
		if (stateOf(game, id) !== 0) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		if (!game.isCarried(id)) {
			return 0x08; // YOU DON'T HAVE IT.
		}
		if (!game.isCarried(base)) {
			return 0x11; // NOT A BAD IDEA, BUT YOU'LL NEED SOMETHING...
		}
		setState(game, id, 1);
		return 0x05; // OK.
	};

	function wearWatch(game, id) {
		if (stateOf(game, id) !== 0) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		if (!game.isCarried(id)) {
			const reply = game.get(id);
			if (!game.isCarried(id)) {
				return reply;
			}
		}
		setState(game, id, 1);
		return 0x05; // OK.
	}

	// ---- Everything else ----

	function moveBaby(game) {
		const state = stateOf(game, THING.BABY_BEAR);
		if (state !== 1) {
			return state === 0 ? 0x28 : 0x20; // NOT A GOOD IDEA. BABY MAY BE SMALL BUT... | YOU'VE ALREADY DONE THAT.
		}
		setState(game, THING.BABY_BEAR, 2);
		game.bringHere(THING.PIN);
		return 0x2a; // OK. UMMMMPH! HE'S HEAVY BUT YOU DID IT....
	}

	function turnKey(game, id) {
		const state = stateOf(game, id);
		if (state === 2) {
			return 0x04; // NOTHING HAPPENS.
		}
		setState(game, id, 1 - state);
		return 0x05; // OK.
	}

	function openPacket(game, id) {
		if (!game.isCarried(id)) {
			return 0x08; // YOU DON'T HAVE IT.
		}
		game.useUp(id);
		game.things[THING.SALT].room = ROOM.CARRIED;
		return 0x74; // YOU RIP OPEN THE PACKET AND NOW HAVE A...
	}

	function blowOutCandle(game, id) {
		setState(game, id, 1);
		game.goTo(ROOM.QUEENS_PAD);
		return 0xb8; // YOU'VE BEEN THROWN OUT!
	}

	function catchFish(game, id) {
		if (stateOf(game, id) !== 0) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		const isRodReady = game.isCarried(THING.POLE)
			&& [THING.STRING, THING.PIN, THING.WORM].every((part) => stateOf(game, part) !== 0);
		if (!isRodReady) {
			return 0x11; // NOT A BAD IDEA, BUT YOU'LL NEED SOMETHING...
		}
		game.bringHere(id);
		setState(game, id, 1);
		return 0xab; // OK. YOU CAUGHT A FISH!
	}

	function wakeRip(game, id) {
		if (stateOf(game, id) !== 0) {
			return 0x20; // YOU'VE ALREADY DONE THAT.
		}
		setState(game, id, 1);
		return 0x79; // OK. RIP WAKES UP WITH A SNORT.
	}

	const wakeBaby = (game, id) => (stateOf(game, id) === 0 ? undefined : 0x8a); // NOT A GOOD IDEA. HE'S A REAL BEAR WHEN HE...
	const wave = (game, id) => {
		if (id >= THING.BIG_TREE) {
			return 0x32; // CAN'T EAT THAT.
		}
		return game.isCarried(id) ? 0x04 : 0x08; // NOTHING HAPPENS. | YOU DON'T HAVE IT.
	};

	function keepScore(game) {
		game.print('\nSLEEPING BEAUTY AWAITS....\n');
		return 0;
	}

	function inventory(game) {
		game.listInventory();
		return 0;
	}

	const showText = (isText) => (game) => {
		game.textMode = isText;
		game.mixedMode = false;
		return 0x05; // OK.
	};

	const useScenery = {
		[THING.DISTANT_HOUSE]: 0xcf, // THE HOUSE IS TOO FAR AWAY FOR THAT.
		[THING.POND]: enterPond,
		[THING.KNOTHOLE]: enterKnothole,
		[THING.GOLF_HOLE]: enterGolfHole,
		[THING.DRY_CRACK]: goTo(ROOM.UNDERWATER),
		[THING.BANK_CRACK]: 0x44, // YOU DON'T FIT THROUGH THE CRACK.
		[THING.BRAMBLES]: 0xda, // OUCH! YOU GOTTA BE KIDDING!
		[THING.QUEENS_HOUSE]: 0xf9, // THE HATTER WON'T LET YOU PASS...
	};

	const climbTree = {
		[THING.BIG_TREE]: goTo(ROOM.IN_TREE),
		[THING.TREE_TRUNK]: goTo(ROOM.UNDER_TREE),
		[THING.BRANCH]: climbToLimb,
		[THING.TREE_TOP]: goTo(ROOM.IN_TREE),
		[THING.UPPER_BRANCH]: 0x35, // THE UPPER BRANCHES WON'T HOLD YOU.
		[THING.LONG_BRANCH]: goTo(ROOM.IN_TREE),
		[THING.BRAMBLES]: 0xda, // OUCH! YOU GOTTA BE KIDDING!
		[THING.FENCE]: 0x4f, // THERE'S NOTHING ON THE OTHER SIDE.
	};

	const readable = {
		[THING.WATCH]: readWatch,
		[THING.SIGN]: readSign,
		[THING.LETTER]: 0x3c, // IT'S A 'W' FROM THE WEATHERVANE.
		[THING.PACKET]: 0x6a, // IT READS 'WHEN IT RAINS, IT POURS..'
		[THING.NOTE]: 0x48, // 'HONEY IN THE HIVE, IF YOU PLEASE... SAY...
		[THING.KEY]: readKey,
		[THING.CARD]: 0xb5, // IT READS, 'TEA PARTY - ADMIT ONE'
		[THING.ETCHINGS]: readEtchings,
	};

	return {
		[VERB.BLOCKED]: {
			[DIRECTION.NORTH]: (game) => (game.isHere(THING.BRAMBLES) ? 0xda : undefined), // OUCH! YOU GOTTA BE KIDDING!
			[DIRECTION.EAST]: passPondCrack,
			[DIRECTION.WEST]: (game) => (game.room === ROOM.DRY_LAND_AS_PRINCE ? 0x44 : undefined), // YOU DON'T FIT THROUGH THE CRACK.
		},
		[VERB.LOOK]: {
			...readable,
			[THING.HIVE]: byState(0x14, 0x16), // THERE'S A LOT OF BUZZING SOUNDS COMING... | THE HIVE SEEMS QUIET AT THIS TIME.
			[THING.NEST]: 0x0d, // IT'S A LARGE NEST WOVEN SECURELY ONTO THE...
			[THING.EGG]: 0x13, // THE EGG APPEARS PERFECTLY ROUND AND HAS...
			[THING.POLE]: 0x19, // IT'S VERY STURDY, YET FLEXIBLE.
			[THING.STRING]: 0x09, // IT'S A LONG PIECE OF STRING.
			[THING.PIN]: 0x1d, // THE PIN HAS POPPED OPEN FROM THE FORCE OF...
			[THING.WORM]: 0x10, // THE WORM IS KINDA CUTE, BUT SLIMEY.
			[THING.BASKET]: lookAtBasket,
			[THING.APPLE]: byState(0x17, 0xdb), // THE APPLE LOOKS DELICIOUS. | THE APPLE HAS BEEN NIBBLED ON.
			[THING.FISH]: 0xa7, // IT'S AN UNBEARABLY SMELLY FISH.
			[THING.NO_DOZ]: 0x1a, // RIP OFF SOME Z'S WITH THESE.
			[THING.BUG]: 0xe5, // IT'S A RARE GIMMETOODA CROKER.
			[THING.SALT]: 0x97, // IT'S COMMON TABLE SALT.
			[THING.HONEY]: 0x98, // IT'S REAL SWEET AND STICKY.
			[THING.MINT]: 0x3d, // REAL GOOD FOR BAD BREATH!
			[THING.SWIMMING_FISH]: 0x59, // THE FISH ARE A RARE BREED OF 'FRECKLED...
			[THING.BIG_TREE]: 0x64, // IT'S A HUGE OAK TREE.
			[THING.BRANCH]: 0x6d, // IT'S STRONG ENOUGH TO HOLD YOU.
			[THING.BIRD]: byState(0x3a, 0x3e), // IT'S A RARE OVERPROTECTIVE TREE-DWELLING... | THE BIRD HAS A VERY SALTY TAIL.
			[THING.POND]: 0x25, // JUST A RUN OF THE MILL POND.
			[THING.RIP]: byState(0x7f, 0x81), // RIP IS FAST ASLEEP. | RIP IS EYEING YOU SUSPICIOUSLY.
			[THING.GOLDILOCKS]: 0x63, // SHE SAYS, "I THINK I HAVE WHAT PAPA...
			[THING.PAPA_BEAR]: (game) => (isNotFoundYet(game, THING.BUG) ? 0x65 : 0x66), // PAPA BEAR BANGS HIS PAW DOWN AND SAYS,... | YOU HEAR, 'WELL, GO FIND THE BUG.'
			[THING.MAMA_BEAR]: (game) => (isNotFoundYet(game, THING.BUG) ? 0x6b : 0x66), // SHE SAYS, 'PAPA IS TIRED OF PORRIDGE BUT... | YOU HEAR, 'WELL, GO FIND THE BUG.'
			[THING.PORRIDGE]: byState(0xd0, 0xd1), // THE PORRIDGE LOOKS PRETTY BLAND. | THE PORRIDGE IS COVERED WITH SALT.
			[THING.BABY_BEAR]: byState(0x70, 0x75), // YOU CAN'T GET NEAR HIM. HE IS CRYING AND... | BABY BEAR IS SOUND ASLEEP.
			[THING.DIAPER]: 0x1e, // IT'S MADE OF CLOTH. OBVIOUSLY PAMPERS...
			[THING.PIG]: (game) => (isNotFoundYet(game, THING.LETTER) ? 0xde : 0xdf), // THE PIG IS STANDING HERE WITH A GOLF CLUB... | THE PIG LOOKS LIKE HE'S TEED OFF.
			[THING.DISTANT_HOUSE]: 0xcc, // THE HOUSE IS A LONG WAYS AWAY, BUT I CAN...
			[THING.WEATHERVANE]: 0x1b, // THE WEATHERVANE INDICATES THAT THE WIND...
			[THING.KNOTHOLE]: 0xd9, // THERE'S NOTHING IN THE HOLE.
			[THING.GOLF_HOLE]: 0xad, // THE HOLE IS ABOUT 4 INCHES WIDE.
			[THING.RED]: (game) => (game.isHere(THING.WOLF) ? 0x7a : 0x7c), // RED SAYS 'THE GOODIES ARE THE KEY SO... | RED IS SMILING GRATEFULLY.
			[THING.WOLF]: 0x76, // HE'S TRYING TO RIP OFF THE GOODIES!
			[THING.GRAMMA]: (game) => (isNotFoundYet(game, THING.WORM) ? 0xd3 : 0xd4), // GRAMMA SAYS "WHERE'S MY GOODIES?" | GRAMMA IS IN A STATE OF SHOCK.
			[THING.FROG]: lookAtFrog,
			[THING.LONG_BRANCH]: 0xa5, // IT'S A VERY LONG HIGH BRANCH THAT...
			[THING.SELF]: lookAtSelf,
			[THING.PRINCE]: lookAtPrince,
			[THING.BRAMBLES]: 0xe3, // THE BRAMBLES ARE SO PRICKLY THAT YOU...
			[THING.RABBIT]: 0x4e, // HE SAYS, 'OH DEAR, I THINK I AM LATE FOR...
			[THING.BEAUTY]: 0x2e, // BEAUTY HAS PASSED OUT AFTER A LONG NIGHT...
			[THING.BEGGAR]: lookAtBeggar,
			[THING.HATTER]: 0xb6, // HE SAYS, 'INVITATION ONLY...'
			[THING.FENCE]: 0x4f, // THERE'S NOTHING ON THE OTHER SIDE.
			[THING.QUEEN]: lookAtQueen,
			[THING.CANDLE]: 0x71, // IT'S LIGHTING UP THE PARTY.
			[THING.MINTS]: 0x3d, // REAL GOOD FOR BAD BREATH!
			[THING.TEA]: 0x78, // LIPTON'S, OF COURSE.
			anything: 0x0e, // I CAN'T TELL YOU ANY MORE ABOUT IT.
		},
		[VERB.READ]: readable,
		[VERB.SCORE]: { 0: keepScore },
		[VERB.INVENTORY]: { 0: inventory },
		[VERB.BACK]: { 0: (game) => game.goBack() },
		[VERB.GET]: {
			[THING.HIVE]: getHive,
			[THING.NEST]: getNest,
			[THING.EGG]: getEgg,
			[THING.SIGN]: getSign,
			[THING.BASKET]: inspectBasket,
			[THING.SALT]: getSalt,
			[THING.HONEY]: getHoney,
			[THING.LETTER]: getLetter,
			[THING.SOILED_DIAPER]: 0x8a, // NOT A GOOD IDEA. HE'S A REAL BEAR WHEN HE...
			[THING.SWIMMING_FISH]: 0x5a, // THE FISH ARE TOO FAST FOR THAT.
			[THING.PORRIDGE]: 0xce, // PAPA BANGS HIS PAW DOWN AND GROWLS,...
			[THING.DIAPER]: getDiaper,
			[THING.MINTS]: 0xe4, // THE QUEEN SAYS 'HANDS OFF, PRINCEY!'
			[THING.TEA]: 0xe4, // THE QUEEN SAYS 'HANDS OFF, PRINCEY!'
			anything: get,
		},
		[VERB.DROP]: {
			[THING.BUG]: whenCarried(dropBug),
			[THING.SALT]: whenCarried(dropSalt),
			[THING.HONEY]: whenCarried(dropHoney),
			[THING.LETTER]: whenCarried(dropLetter),
			anything: drop,
		},
		[VERB.DROP_ALL]: { 0: (game) => game.dropAll() },
		[VERB.THROW]: { anything: drop },
		[VERB.REMOVE]: { [THING.WATCH]: drop },
		[VERB.USE]: {
			...climbTree,
			...useScenery,
			[THING.SALT]: applySalt,
			[THING.KEY]: 0x0f, // I UNDERSTAND, BUT BE MORE SPECIFIC.
			[THING.POND_CRACK]: passPondCrack,
			anything: 0x39, // I'M NOT SURE WHAT YOU MEAN...
		},
		[VERB.ENTER]: useScenery,
		[VERB.CLIMB]: { ...climbTree, 0: climb },
		[VERB.SWIM]: { 0: swim, [THING.POND]: enterPond },
		[VERB.JUMP]: { 0: jump, [THING.BRAMBLES]: 0x58, [THING.FENCE]: 0x4f }, // YOU CANNOT HIGH-JUMP THE BRAMBLES. | THERE'S NOTHING ON THE OTHER SIDE.
		[VERB.VAULT]: {
			0: vault,
			[THING.POLE]: vault,
			[THING.BRAMBLES]: vaultBrambles,
			anything: vaultAnywhere,
		},
		[VERB.ABRACADABRA]: { 0: angerTheBees },
		[VERB.ARACADARA]: { 0: calmTheBees },
		[VERB.WENDI]: { 0: sayWendi },
		[VERB.PASSWORD]: { 0: sayPassword },
		[VERB.SORRY]: { 0: 0x04 }, // NOTHING HAPPENS.
		[VERB.PRAY]: { 0: 0x67 }, // AMEN!
		[VERB.MOVE]: { [THING.BABY_BEAR]: moveBaby },
		[VERB.TURN]: { [THING.KEY]: turnKey, [THING.BABY_BEAR]: moveBaby },
		[VERB.ROLL]: { [THING.BABY_BEAR]: moveBaby },
		[VERB.KILL]: { anything: 0x23 }, // I REFUSE TO DO THAT.
		[VERB.HIT]: { anything: 0x23 }, // I REFUSE TO DO THAT.
		[VERB.BREAK]: { [THING.HIVE]: 0x87, anything: 0x23 }, // THE HIVE IS TOO TOUGH TO BREAK OPEN. | I REFUSE TO DO THAT.
		[VERB.EAT]: {
			[THING.EGG]: 0x1c, // THE EGG IS MUCH TOO HARD TO EAT.
			[THING.APPLE]: eatApple,
			[THING.NO_DOZ]: eat(0x85), // OK, YOU'RE WIDE AWAKE NOW!
			[THING.HONEY]: eatHoney,
			[THING.MINT]: eat(0x5e), // OK. YOUR BREATH NOW SMELLS GREAT!
			[THING.KEY]: eatKey,
			[THING.PORRIDGE]: 0xce, // PAPA BANGS HIS PAW DOWN AND GROWLS,...
			[THING.MINTS]: 0xe4, // THE QUEEN SAYS 'HANDS OFF, PRINCEY!'
			anything: 0x32, // CAN'T EAT THAT.
		},
		[VERB.DRINK]: { [THING.TEA]: 0xe4 }, // THE QUEEN SAYS 'HANDS OFF, PRINCEY!'
		[VERB.OPEN]: { [THING.HIVE]: 0x87, [THING.BASKET]: inspectBasket, [THING.PACKET]: openPacket }, // THE HIVE IS TOO TOUGH TO BREAK OPEN.
		[VERB.KISS]: {
			[THING.FROG]: kissFrog,
			[THING.SELF]: 0xdc, // VAIN, VAIN.
			[THING.PRINCE]: kissPrince,
			[THING.BEAUTY]: kissBeauty,
			anything: 0x5b, // YOU CAN KISS THAT IDEA OFF.
		},
		[VERB.KICK]: { anything: 0x5c }, // KICKING IT WON'T WORK.
		[VERB.BITE]: { [THING.APPLE]: eatApple, [THING.BEGGAR]: biteBeggar, anything: 0x5d }, // BITING IT IS NOT THE ANSWER.
		[VERB.FEED]: { [THING.BIRD]: feedBird },
		[VERB.RUB]: { anything: 0x04 }, // NOTHING HAPPENS.
		[VERB.BLOW]: { [THING.CANDLE]: blowOutCandle },
		[VERB.QUIT]: { 0: (game) => game.quit() },
		[VERB.GIVE]: {
			[THING.HIVE]: giveHive,
			[THING.EGG]: giveEgg,
			[THING.WATCH]: giveWatch,
			[THING.WORM]: giveTo(THING.BIRD, feedBird),
			[THING.APPLE]: giveApple,
			[THING.FISH]: giveFish,
			[THING.NO_DOZ]: giveNoDoz,
			[THING.COMB]: giveComb,
			[THING.BUG]: giveBug,
			[THING.SALT]: giveSalt,
			[THING.HONEY]: refuseDessert,
			[THING.KEY]: giveKey,
			[THING.CARD]: giveCard,
			anything: giveAway,
		},
		[VERB.SHOW]: { [THING.SIGN]: showSign, [THING.BUG]: giveBug, [THING.CARD]: showCard, anything: 0xb4 }, // NO ONE HERE SEEMS INTERESTED...
		[VERB.WITH]: { anything: 0x15 }, // HUH? TRY "USE".
		[VERB.PLAY]: { [THING.GOLF_CLUB]: 0x24 }, // THE PIG WANTS TO PLAY FIRST.
		[VERB.WAVE]: { anything: wave },
		[VERB.PUT]: {
			[THING.STRING]: attachTo(THING.POLE),
			[THING.PIN]: attachTo(THING.STRING),
			[THING.WORM]: attachTo(THING.PIN),
			[THING.SALT]: applySalt,
			[THING.HONEY]: applyHoney,
			[THING.LETTER]: stickLetter,
		},
		[VERB.GLUE]: { [THING.HONEY]: applyHoney, [THING.LETTER]: stickLetter },
		[VERB.TIE]: { [THING.STRING]: attachTo(THING.POLE), [THING.PIN]: attachTo(THING.STRING) },
		[VERB.WEAR]: { [THING.WATCH]: wearWatch },
		[VERB.SEARCH]: {
			[THING.BASKET]: inspectBasket,
			[THING.RIP]: searchRip,
			[THING.GOLDILOCKS]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.PAPA_BEAR]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.MAMA_BEAR]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.PIG]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.RED]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.GRAMMA]: 0x6f, // YOU HEAR, 'SEARCH YOURSELF!'
			[THING.SELF]: inventory,
			[THING.BRAMBLES]: searchBrambles,
			anything: 0x27, // HUH? TRY "LOOK".
		},
		[VERB.CATCH]: { [THING.FISH]: catchFish, [THING.SWIMMING_FISH]: 0x5a }, // THE FISH ARE TOO FAST FOR THAT.
		[VERB.LIFT]: { anything: 0x22 }, // HUH? TRY "GET" OR "MOVE".
		[VERB.WAIT]: { 0: 0xf5 }, // OK. TIME PASSES.
		[VERB.TEXT]: { 0: showText(true) },
		[VERB.PICTURE]: { 0: showText(false) },
		[VERB.WAKE]: { [THING.RIP]: wakeRip, [THING.BABY_BEAR]: wakeBaby },
	};
})();
