// The web page: canvas, transcript, keyboard, sound and idle animations around the Game engine.
(() => {
	const { Game, GameData, Graphics } = globalThis;

	const CREDIT_SECONDS = 4;
	const SAVE_KEY = 'fraktured-faebles-save-';
	// Seconds each animated picture rests before and during its second frame, from the 1985 delay loops.
	const DELAY_UNIT = 0.0045;
	const REST = { 30: null, 10: 0x28, 8: 0x28, 3: 0x28, 6: 0xfa, 4: 0x96, 9: 0xc8, 12: 0xfa, 11: 0xc8, 45: 0xc8 };
	const LONG_REST = 0xb4;
	const SHORT_REST = 0x3c;
	const PRINCE_PICTURE = 30;
	const PRINCE_BLINK = 0x32;

	const canvas = document.getElementById('screen');
	const context = canvas.getContext('2d');
	const image = context.createImageData(Graphics.WIDTH, Graphics.HEIGHT);
	const transcript = document.getElementById('transcript');
	const exits = document.getElementById('exits');
	const form = document.getElementById('prompt');
	const input = document.getElementById('command');
	const colorButton = document.getElementById('color');
	const soundButton = document.getElementById('sound');

	let screen = Graphics.createScreen();
	let animationTimer = 0;
	let shownPicture = null;
	let titleStep = 0;
	let titleTimer = 0;
	let audio = null;
	const history = [];
	let historyPosition = 0;
	let draft = ''; // what was typed before looking through the history

	const isOn = (button) => button.getAttribute('aria-pressed') === 'true';

	// ---- Saved games ----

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
				return false; // blocked or full; the game reports "not saved"
			}
		},
	};

	const game = new Game(storage, () => Math.floor(Math.random() * 256));

	// ---- Pictures ----

	function paint() {
		Graphics.render(screen, image.data, isOn(colorButton));
		context.putImageData(image, 0, 0);
	}

	function drawItems() {
		for (const [id, state] of game.visibleItems()) {
			(GameData.shapes[id]?.[state] ?? []).forEach((shape) => Graphics.drawShape(shape, screen));
		}
	}

	function showRoom() {
		const picture = game.picture();
		screen = Graphics.createScreen();
		Graphics.unpack(Graphics.fromBase64(GameData.pictures[picture]), screen);
		drawItems();
		canvas.classList.add('room');
		canvas.hidden = game.textMode;
		const { title, exitNames, things } = game.status();
		if (game.textMode) {
			write([title, `EXITS: ${exitNames}`, things.length > 0 ? `OBJECTS: ${things.join(' ')}` : ''].join('\n'));
		}
		canvas.setAttribute('aria-label', [title, ...things].join(' '));
		exits.textContent = game.textMode ? '' : `Exits: ${exitNames}`; // sighted players see them in the picture
		paint();
		if (picture !== shownPicture) {
			shownPicture = picture;
			startAnimation(picture);
		}
	}

	/** Blinks, snores and twitches: each animated picture alternates between two small patches. */
	function startAnimation(picture) {
		clearTimeout(animationTimer);
		const frames = GameData.animations[picture]?.map(Graphics.fromBase64);
		if (!frames || matchMedia('(prefers-reduced-motion: reduce)').matches) {
			return;
		}
		const longRests = [LONG_REST, SHORT_REST, null];
		let restIndex = 0;
		const nextLongRest = () => {
			const rest = longRests[restIndex];
			restIndex = (restIndex + 1) % longRests.length;
			return rest ?? 1 + Math.floor(Math.random() * 255);
		};
		let frame = 0;
		const schedule = () => {
			const isPrince = picture === PRINCE_PICTURE;
			const isActionFrame = frame === 0;
			const [actionRest, idleRest] = isPrince ? [nextLongRest, () => PRINCE_BLINK] : [() => REST[picture], nextLongRest];
			const rest = isActionFrame ? actionRest() : idleRest();
			animationTimer = setTimeout(() => {
				Graphics.unpack(frames[frame], screen);
				paint();
				frame = 1 - frame;
				schedule();
			}, rest * DELAY_UNIT * 1000);
		};
		schedule();
	}

	function showStill(name, label) {
		screen = Graphics.fromBase64(GameData.stills[name]);
		canvas.classList.remove('room');
		canvas.setAttribute('aria-label', label);
		paint();
	}

	// ---- Sound ----

	function tone(frequency, start, seconds) {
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
		if (!isOn(soundButton) || sounds.length === 0) {
			return;
		}
		audio ??= new AudioContext();
		if (sounds.includes('success')) {
			tone(935, 0, 0.07);
			tone(935, 0.24, 0.07);
		}
		if (sounds.includes('splash')) {
			const splash = tone(60, 0.3, 0.5);
			splash.frequency.setValueAtTime(60, audio.currentTime + 0.3);
			splash.frequency.exponentialRampToValueAtTime(3000, audio.currentTime + 0.8);
		}
	}

	// ---- Transcript ----

	/** The floppy-swapping instructions make no sense here. */
	const withoutDisks = (text) => text
		.replace('FLIP THE DISK OVER AND HIT RETURN', 'HIT RETURN')
		.replace('HIT RESET TO BOOT NEXT DISK', 'HIT RETURN TO START OVER');

	function write(text, className = '') {
		const tidy = withoutDisks(text).replace(/^\n+|\s+$/g, '').replace(/\n{3,}/g, '\n\n');
		if (tidy === '') {
			return;
		}
		const paragraph = document.createElement('p');
		paragraph.className = className;
		paragraph.textContent = tidy;
		transcript.append(paragraph);
		transcript.scrollTop = transcript.scrollHeight;
	}

	// ---- Title sequence ----

	const titles = [
		['pressReturn', 'Fraktured Faebles. Press Return.', 0],
		['credits', 'Credits: we had nothing better to do', CREDIT_SECONDS],
		['programmer', 'Programmed by Dale Johnson', CREDIT_SECONDS],
		['artist', 'Graphics by Rick Incrocci', CREDIT_SECONDS],
	];

	function showTitle() {
		const [name, label, seconds] = titles[titleStep];
		showStill(name, label);
		if (seconds > 0) {
			titleTimer = setTimeout(nextTitle, seconds * 1000);
		}
	}

	function nextTitle() {
		clearTimeout(titleTimer);
		titleStep++;
		if (titleStep < titles.length) {
			showTitle();
			return;
		}
		showStill('title', 'Fraktured Faebles, a hi-rez adventure');
		write(game.output);
	}

	const isShowingTitles = () => titleStep < titles.length;

	// ---- Input ----

	function submit(line) {
		if (isShowingTitles()) {
			nextTitle();
			return;
		}
		if (game.finished) {
			location.reload();
			return;
		}
		if (line.trim() !== '') {
			history.push(line);
			write(`=> ${line.toUpperCase()}`, 'echo');
		}
		historyPosition = history.length;
		write(game.type(line));
		playSounds(game.sounds);
		showRoom();
	}

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		const line = input.value;
		input.value = '';
		submit(line);
	});

	input.addEventListener('keydown', (event) => {
		const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
		if (!step) {
			return;
		}
		event.preventDefault();
		if (historyPosition === history.length) {
			draft = input.value;
		}
		historyPosition = Math.min(Math.max(historyPosition + step, 0), history.length);
		input.value = history[historyPosition] ?? draft;
	});

	canvas.addEventListener('click', () => {
		if (isShowingTitles()) {
			nextTitle();
		}
		input.focus();
	});

	colorButton.addEventListener('click', () => {
		colorButton.setAttribute('aria-pressed', String(!isOn(colorButton)));
		paint();
	});

	soundButton.addEventListener('click', () => {
		soundButton.setAttribute('aria-pressed', String(!isOn(soundButton)));
	});

	showTitle();
	input.focus();
})();
