// Page for the menu edition: picture, and one box that shows either the typed-out story or the command menus.
// ponytail: picture, animation and sound code is copied from web/ui.js so the experiment cannot
// break the text version. Share it in one module if this edition stays.
(() => {
	const { Game, GameData, Graphics, Menu } = globalThis;

	const SAVE_KEY = 'fraktured-faebles-menu-save-';
	const SLOTS = ['1', '2', '3', '4', '5', '6', '7'];
	const CHARACTERS_PER_TICK = 2;
	const TICK_MS = 25;
	const DELAY_UNIT_MS = 4.5;
	const REST = { 10: 0x28, 8: 0x28, 3: 0x28, 6: 0xfa, 4: 0x96, 9: 0xc8, 12: 0xfa, 11: 0xc8, 45: 0xc8, 30: 0xb4 };
	const IDLE_RESTS = [0xb4, 0x3c, 0x80];

	const canvas = document.getElementById('screen');
	const context = canvas.getContext('2d');
	const image = context.createImageData(Graphics.WIDTH, Graphics.HEIGHT);
	const dialogue = document.getElementById('dialogue');
	const actionLine = document.getElementById('action');
	const textLine = document.getElementById('text');
	const more = document.getElementById('more');
	const commands = document.getElementById('commands');
	const spoken = document.getElementById('spoken');
	const heading = document.getElementById('heading');
	const list = document.getElementById('options');
	const prefersStillness = matchMedia('(prefers-reduced-motion: reduce)').matches;

	let screen = Graphics.createScreen();
	let shownPicture = null;
	let animationTimer = 0;
	let typingTimer = 0;
	let pages = []; // story still to read; the first one is on screen
	let afterStory = null;
	let audio = null;
	let isSoundOn = true;
	let path = []; // open branches, outermost first
	let lastVerb = null; // where the cursor returns after a turn

	// ---- Saved games: the engine's own text plus what the player has learned ----

	const storage = {
		read(slot) {
			try {
				return localStorage.getItem(SAVE_KEY + slot);
			} catch {
				return null; // storage blocked by the browser
			}
		},
		write(slot, text) {
			try {
				localStorage.setItem(SAVE_KEY + slot, text);
				return true;
			} catch {
				return false; // blocked or full; the game says so
			}
		},
	};

	const engineStorage = {
		read: (slot) => {
			const saved = storage.read(slot);
			return saved === null ? null : JSON.parse(saved).game;
		},
		write: (slot, game) => storage.write(slot, JSON.stringify({ game, knowledge: menu.knowledge })),
	};

	const game = new Game(engineStorage, () => Math.floor(Math.random() * 256));
	const menu = new Menu(game);

	// ---- Picture ----

	function paint() {
		Graphics.render(screen, image.data);
		context.putImageData(image, 0, 0);
	}

	function showRoom() {
		const picture = game.picture();
		screen = Graphics.createScreen();
		Graphics.unpack(Graphics.fromBase64(GameData.pictures[picture]), screen);
		for (const [id, state] of game.visibleItems()) {
			(GameData.shapes[id]?.[state] ?? []).forEach((shape) => Graphics.drawShape(shape, screen));
		}
		canvas.classList.remove('still');
		canvas.setAttribute('aria-label', game.status().title);
		paint();
		if (picture !== shownPicture) {
			shownPicture = picture;
			animate(picture);
		}
	}

	function animate(picture) {
		clearTimeout(animationTimer);
		const frames = GameData.animations[picture]?.map(Graphics.fromBase64);
		if (!frames || prefersStillness) {
			return;
		}
		let step = 0;
		const schedule = () => {
			const isAction = step % 2 === 0;
			const rest = isAction ? REST[picture] : IDLE_RESTS[((step - 1) / 2) % IDLE_RESTS.length];
			animationTimer = setTimeout(() => {
				Graphics.unpack(frames[step % 2], screen);
				paint();
				step++;
				schedule();
			}, rest * DELAY_UNIT_MS);
		};
		schedule();
	}

	function showStill(name, label) {
		screen = Graphics.fromBase64(GameData.stills[name]);
		canvas.classList.add('still');
		canvas.setAttribute('aria-label', label);
		paint();
	}

	// ---- Sound ----

	function beep(frequency, start, seconds) {
		const oscillator = audio.createOscillator();
		const volume = audio.createGain();
		oscillator.type = 'square';
		oscillator.frequency.value = frequency;
		volume.gain.value = 0.04;
		oscillator.connect(volume).connect(audio.destination);
		oscillator.start(audio.currentTime + start);
		oscillator.stop(audio.currentTime + start + seconds);
		return oscillator;
	}

	function playSounds(sounds) {
		if (!isSoundOn || sounds.length === 0) {
			return;
		}
		audio ??= new AudioContext();
		if (sounds.includes('success')) {
			beep(935, 0, 0.07);
			beep(935, 0.24, 0.07);
		}
		if (sounds.includes('splash')) {
			beep(60, 0.3, 0.5).frequency.exponentialRampToValueAtTime(3000, audio.currentTime + 0.8);
		}
	}

	// ---- Story ----

	/** Types out the text in place of the commands; once the player has read it all, `next` runs. */
	function tell(action, text, next = showMenu) {
		const story = text
			.replace('FLIP THE DISK OVER AND HIT RETURN...', '')
			.replace(/\n{3,}/g, '\n\n')
			.trim();
		afterStory = next;
		dialogue.hidden = false;
		commands.hidden = true;
		actionLine.textContent = action;
		spoken.textContent = story;
		pages = paginate(unwrap(story));
		typePage();
		more.focus();
	}

	/** Undoes the original 40-column line breaks, so that narrow screens can wrap the text themselves. */
	function unwrap(text) {
		return text.split('\n').map((line, index, lines) => {
			const nextWord = lines[index + 1]?.split(' ')[0];
			const wasWrapped = line !== '' && nextWord && line.length + 1 + nextWord.length > 40;
			return line + (wasWrapped ? ' ' : '\n');
		}).join('').trimEnd();
	}

	/** Splits the text into pieces that fit the box. */
	function paginate(text) {
		const result = [];
		let page = '';
		for (const word of text.split(/(?<=\s)(?=\S)/)) {
			textLine.textContent = page + word;
			if (page !== '' && textLine.scrollHeight > textLine.clientHeight) {
				result.push(page.trim());
				page = '';
			}
			page += word;
		}
		return [...result, page];
	}

	/** The untyped part is present but invisible, so words do not jump between lines. */
	function reveal(length) {
		const rest = document.createElement('span');
		rest.textContent = pages[0].slice(length);
		textLine.replaceChildren(pages[0].slice(0, length), rest);
	}

	function typePage() {
		let length = 0;
		more.classList.add('typing');
		typingTimer = setInterval(() => {
			length += CHARACTERS_PER_TICK;
			reveal(length);
			if (length >= pages[0].length) {
				finishTyping();
			}
		}, TICK_MS);
		reveal(0);
		if (prefersStillness) {
			finishTyping();
		}
	}

	function finishTyping() {
		clearInterval(typingTimer);
		more.classList.remove('typing');
		reveal(pages[0].length);
	}

	/** First press completes the page, the next one turns it. */
	function readOn() {
		if (more.classList.contains('typing')) {
			finishTyping();
			return;
		}
		pages.shift();
		if (pages.length > 0) {
			typePage();
			return;
		}
		afterStory();
	}

	// ---- Menus ----

	function systemMenu() {
		const used = SLOTS.filter((slot) => storage.read(slot) !== null);
		const saves = SLOTS.map((slot) => ({
			label: `SLOT ${slot}${used.includes(slot) ? ' (REPLACE)' : ''}`,
			run: () => {
				game.type('SAVE GAME');
				tell(`SAVE ${slot}`, game.type(slot));
			},
		}));
		const loads = used.map((slot) => ({ label: `SLOT ${slot}`, run: () => load(slot) }));
		return {
			label: 'SYSTEM',
			children: [
				{ label: 'SAVE', children: saves },
				...(loads.length > 0 ? [{ label: 'LOAD', children: loads }] : []),
				{ label: isSoundOn ? 'SOUND OFF' : 'SOUND ON', run: () => {
					isSoundOn = !isSoundOn;
				} },
				{ label: 'NEW GAME', children: [{ label: 'YES, START OVER', run: () => location.reload() }] },
			],
		};
	}

	function load(slot) {
		const { knowledge } = JSON.parse(storage.read(slot));
		game.type('RESTORE GAME');
		const reply = game.type(slot);
		menu.knowledge = knowledge;
		tell(`LOAD ${slot}`, `${reply}\n${GameData.rooms[game.room].description}`);
	}

	const openOptions = () => path.at(-1)?.children ?? (game.isBetweenTurns ? menu.build() : [...menu.build(), systemMenu()]);

	/** Inventory choices bring their own wording; the others read as they were picked: TAKE + KEY. */
	const sentence = (choices) => choices.at(-1)?.title ?? choices.map(({ label }) => label).join(' ');

	function showMenu(focusLabel = lastVerb) {
		dialogue.hidden = true;
		commands.hidden = false;
		heading.textContent = sentence(path);
		const buttons = openOptions().map((option) => button(option.label, () => pick(option)));
		if (path.length > 0) {
			buttons.push(button('BACK', goBack));
		}
		list.replaceChildren(...buttons.map((element) => {
			const item = document.createElement('li');
			item.append(element);
			return item;
		}));
		(buttons.find((element) => element.textContent === focusLabel) ?? buttons[0]).focus();
	}

	function button(label, action) {
		const element = document.createElement('button');
		element.type = 'button';
		element.textContent = label;
		element.addEventListener('click', action);
		// Only a real mouse movement counts, not the list scrolling under a resting mouse.
		element.addEventListener('pointermove', ({ movementX, movementY }) => {
			if (movementX !== 0 || movementY !== 0) {
				element.focus({ preventScroll: true });
			}
		});
		return element;
	}

	function pick(option) {
		if (option.children) {
			path.push(option);
			showMenu(null);
			return;
		}
		lastVerb = path[0]?.label;
		if (option.run) {
			option.run();
		} else {
			const action = sentence([...path, option]);
			tell(action, menu.choose(option));
			if (option.refusal === undefined) {
				playSounds(game.sounds);
			}
		}
		path = [];
		showRoom();
		if (dialogue.hidden) {
			showMenu();
		}
	}

	function goBack() {
		const closed = path.pop();
		showMenu(closed?.label);
	}

	function closeMenu() {
		if (path.length > 0) {
			goBack();
		}
	}

	function moveFocus(step) {
		const buttons = [...list.querySelectorAll('button')];
		const index = buttons.indexOf(document.activeElement);
		buttons[(index + step + buttons.length) % buttons.length]?.focus();
	}

	document.addEventListener('keydown', (event) => {
		const isReading = commands.hidden;
		const menuKeys = {
			ArrowDown: () => moveFocus(1),
			ArrowUp: () => moveFocus(-1),
			ArrowRight: () => document.activeElement.click(),
			ArrowLeft: closeMenu,
			Escape: closeMenu,
			Backspace: closeMenu,
		};
		const storyKeys = { Enter: readOn, ArrowDown: readOn, ArrowRight: readOn };
		const action = (isReading ? storyKeys : menuKeys)[event.key];
		const isHeldDown = event.repeat && (isReading || event.key === 'Enter'); // must not skip ahead
		if (action || isHeldDown) {
			event.preventDefault();
		}
		if (action && !isHeldDown) {
			action();
		}
	});

	dialogue.addEventListener('click', readOn);

	// ---- Colour fringes ----

	/**
	 * The rule of Graphics.render as an SVG filter, so that it works on ordinary page text: a dot with a lit
	 * neighbour is white; a lone dot, or a gap between two dots, is violet or green depending on its column.
	 */
	function fringeFilter(dot) {
		return `<filter id="fringe-${dot}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
			<feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1 0 0 0 0"/>
			<feComponentTransfer result="lit"><feFuncA type="discrete" tableValues="0 1"/></feComponentTransfer>
			<feOffset in="lit" dx="${dot}" result="left"/>
			<feOffset in="lit" dx="${-dot}" result="right"/>
			<feMerge result="near"><feMergeNode in="left"/><feMergeNode in="right"/></feMerge>
			<feComposite in="lit" in2="near" operator="in" result="white"/>
			<feComposite in="lit" in2="near" operator="out" result="lone"/>
			<feComposite in="left" in2="right" operator="in"/>
			<feComposite in2="lit" operator="out" result="gap"/>
			<feFlood flood-color="rgb(255 68 253)" x="0" y="0" width="${dot}" height="${dot}" result="violet"/>
			<feFlood flood-color="rgb(20 245 60)" x="${dot}" y="0" width="${dot}" height="${dot}" result="green"/>
			<feMerge x="0" y="0" width="${2 * dot}" height="${dot}"><feMergeNode in="violet"/><feMergeNode in="green"/></feMerge>
			<feTile result="stripes"/>
			<feFlood flood-color="rgb(20 245 60)" x="0" y="0" width="${dot}" height="${dot}" result="green2"/>
			<feFlood flood-color="rgb(255 68 253)" x="${dot}" y="0" width="${dot}" height="${dot}" result="violet2"/>
			<feMerge x="0" y="0" width="${2 * dot}" height="${dot}"><feMergeNode in="green2"/><feMergeNode in="violet2"/></feMerge>
			<feTile result="gapStripes"/>
			<feComposite in="stripes" in2="lone" operator="in" result="loneColour"/>
			<feComposite in="gapStripes" in2="gap" operator="in" result="gapColour"/>
			<feMerge><feMergeNode in="white"/><feMergeNode in="loneColour"/><feMergeNode in="gapColour"/></feMerge>
		</filter>`;
	}

	document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${[2, 3].map(fringeFilter).join('')}</svg>`);

	// ---- Opening ----

	// The font decides how much text fits on a page.
	document.fonts.load('24px Fraktured').then(() => {
		showStill('title', 'Fraktured Faebles, a hi-rez adventure');
		tell('', game.output, () => {
			tell('', game.type(''));
			showRoom();
		});
	});
})();
