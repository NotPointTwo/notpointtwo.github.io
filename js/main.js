/*
	Sweeping photo strips.
	Three strips stand side by side against the left edge of the screen, each
	showing a slice of a photo. Scrolling to a page sweeps that photo's colour out
	from the strip to the right, behind a slanted edge, until it fills the page.
	The rightmost strip (Projects) goes first, then Photography, then Contact; the
	photos stay standing beside each page.

	Projects lists its six projects beside one large picture, which cycles through a photo of each
	(makeShow, drawShow, stepShow). Opening a project sweeps its page out from behind the picture,
	which folds down to one more strip. Photography shows the top of a long collage; its arrow opens the
	rest, which scrolls through in the same way before carrying on to Contact.

	Each sweep is a timed animation: crossing a page's trigger point plays it
	through to the end (scrolling back plays it in reverse).

	On touch screens nothing scrolls between pages: a sideways swipe moves one page
	(right for the next, left for the previous). See "Swiping" below.
*/

(function() {

	var DURATION = 490;     // ms for a page strip to swing (30% quicker than the original 700)
	var STAGGER = 0.3;      // the last sub-page strip starts dropping this much of the swing after the first; the rest are spaced evenly between
	var SUB_DURATION = 650; // ms for a sub-page strip to swing
	var DIRECT = 0.75;      // a sub-page opened from the nav swings in this fraction of SUB_DURATION
	var RUSH = 1.6;         // how much faster page swings run after a jump from the nav menus
	var RETURN = 3000;      // ms after a scroll that stops short of the next page before gliding back
	var rushUntil = 0;

	// Main strips. i is the position from the left (0 = leftmost, drawn on top).
	var MAIN = {
		// Each page keeps its strip's colour once swung open; its text is dark or white, whichever reads better.
		// Palette from the stacked-sheets reference: clay, navy, moss (plus off-white home, grey resume).
		// Before: projects saffron rgb(240, 140, 40), photography vermilion rgb(214, 58, 38), contact cobalt rgb(36, 84, 200).
		// Photo strips: each standing strip shows a vertical slice of a photo, and its page
		// takes that photo's dominant colour. Stacked-sheets palette before: moss rgb(105, 132, 78),
		// navy rgb(1, 71, 112), clay rgb(176, 132, 107).
		contact:     { i: 0, colour: 'rgb(64, 104, 40)', photo: 'img/forest.jpg?v=3', trigger: 1.86 },   // forest green
		photography: { i: 1, colour: 'rgb(84, 106, 122)', photo: 'img/harbour.jpg?v=3', trigger: 1.14 }, // harbour slate
		projects:    { i: 2, colour: 'rgb(30, 78, 86)', photo: 'img/machine.jpg?v=3', trigger: 0.42 }  // dark teal of the photo's bracket (was anodised blue rgb(38, 58, 140))
	};

	// Sub-page strips, left to right, a few shades of their page's colour.
	// Before: projects rgb(196, 102, 24) / rgb(232, 170, 84) / rgb(242, 204, 140),
	var SUBS = {
		projects: [
			{ colour: 'rgb(18, 52, 58)' },    // deep teal, lightening to the right
			{ colour: 'rgb(44, 98, 106)' },
			{ colour: 'rgb(70, 124, 132)' },
			{ colour: 'rgb(105, 152, 159)' },
			{ colour: 'rgb(140, 180, 186)' },
			{ colour: 'rgb(176, 206, 210)' }  // palest teal
		]
	};

	// Where each nav link scrolls to (in viewport heights, not counting the project list or photo collage).
	// Every page has the same room to spare, so a stray scroll doesn't leave it: the next page opens
	// 0.42 of a screen further on (its trigger, above), and this one closes 0.3 back. Over that 0.42
	// the next page's strip leans out as a warning.
	// The picture beside the project list shows one project at a time. focus is the point (0 to 1
	// across the photo) kept in the middle of the picture. zoom enlarges a photo from its top edge, which
	// moves its subject down, clear of the heading. note is small print at the foot of the picture.
	var PHOTOS = [{ src: 'img/projects/list/green-wall.jpg?v=1', focus: 0.52, note: 'Concept render made with AI' }, { src: 'img/projects/list/building-block.jpg?v=1', focus: 0.47 }, { src: 'img/projects/list/ev-dashboard.jpg?v=1', focus: 0.45, zoom: 1.1, note: 'Visualisation made with AI' }, { src: 'img/projects/list/folding-speaker.jpg?v=1', focus: 0.51 }, { src: 'img/projects/list/mtg-tokens.jpg?v=1', focus: 0.48, zoom: 1.16 }, { src: 'img/projects/list/nikon-f2.jpg?v=1', focus: 0.48 }];
	var HOLD = 5000;  // ms each project stays before the next sweeps in
	var CYCLE = 1500; // ms for that sweep
	var PICK = 550;   // ms for the sweep when a project is pointed at

	var STOPS = { hero: 0, projects: 0.72, photography: 1.44, contact: 2.16 };
	var END = 2.16;
	var reelH = 0; // extra scroll (px) spent moving through the collage, from the Photography stop

	// Touch screens: the page is remembered here instead of coming from the scroll position.
	var touch = window.matchMedia('(pointer: coarse)');
	var swiping = touch.matches;
	var at = 'hero';
	var pull = 0; // how far a swipe in progress leans the next strip out, in the same units as STOPS

	var listH = 0; // the same for the project list, from the Projects stop
	function stopY(stop) {
		return STOPS[stop] * H + (STOPS[stop] > STOPS.projects ? listH : 0) + (STOPS[stop] > STOPS.photography ? reelH : 0);
	}
	// How far through the project list the page is scrolled, in px.
	function listY() { return clamp(window.scrollY - stopY('projects'), 0, listH); }
	// How far through the collage the page is scrolled, in px.
	function reelY() { return clamp(window.scrollY - stopY('photography'), 0, reelH); }
	// Scroll position in viewport heights; it holds still while the list and collage go by.
	function progress() { return swiping ? STOPS[at] + pull : (window.scrollY - listY() - reelY()) / H; }

	function q(sel, root) { return (root || document).querySelector(sel); }

	function strip(svg, cfg) {
		return {
			svg: svg,
			fill: q('.fill', svg),
			squig: q('.squiggle', svg),
			edge: q('.edge', svg),
			cfg: cfg,
			t: 0,   // swing progress, 0 = standing, 1 = open
			hint: 0 // how far it leans out ahead of opening, 0 to 1
		};
	}

	var NS = 'http://www.w3.org/2000/svg';
	function node(name, attrs, parent) {
		var n = document.createElementNS(NS, name);
		Object.keys(attrs).forEach(function(k) { n.setAttribute(k, attrs[k]); });
		parent.appendChild(n);
		return n;
	}

	// The picture beside the list: every project's photo stacked in one column, with a band of the
	// page's colour across it behind the heading.
	function makeShow(el) {
		var svg = document.createElementNS(NS, 'svg');
		svg.setAttribute('class', 'shape show');
		svg.setAttribute('aria-hidden', 'true');
		el.appendChild(svg);
		var clip = node('path', {}, node('clipPath', { id: 'show' }, svg));
		var column = node('g', { 'clip-path': 'url(#show)' }, svg);
		var stack = node('g', {}, column);
		var shade = node('linearGradient', { id: 'note-shade', x1: 0, y1: 0, x2: 0, y2: 1 }, svg);
		node('stop', { offset: 0, 'stop-color': '#000', 'stop-opacity': 0 }, shade);
		node('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0.7 }, shade);
		var photos = PHOTOS.map(function(cfg, j) {
			var cut = node('path', {}, node('clipPath', { id: 'show-' + j }, svg));
			var g = node('g', { 'clip-path': 'url(#show-' + j + ')' }, stack);
			var p = { cfg: cfg, clip: cut, g: g, img: node('image', { preserveAspectRatio: 'none' }, g), ratio: 1, ready: false };
			if (cfg.note) {
				p.note = node('g', { 'class': 'note' }, g);
				p.shade = node('rect', { fill: 'url(#note-shade)' }, p.note);
				p.text = node('text', {}, p.note);
			}
			return p;
		});
		var hit = document.createElement('div'); // notices the mouse over the picture
		hit.className = 'hit';
		el.appendChild(hit);
		return {
			svg: svg, clip: clip, stack: stack, photos: photos, hit: hit,
			band: node('rect', { fill: MAIN.projects.colour }, svg),
			cur: 0,     // the project showing
			want: 0,    // the one it should show
			next: -1,   // the one sweeping in, if any
			t: 0,       // how far that sweep has got
			slow: false,// sweeping at the cycling pace
			idle: 0     // ms since anything last changed
		};
	}

	// Photos download when Projects first opens, the one showing first.
	function loadShow(show) {
		if (show.loading) return;
		show.loading = true;
		function get(j) {
			var p = show.photos[j], probe = new Image();
			probe.onload = function() {
				p.ratio = probe.naturalWidth / probe.naturalHeight;
				p.img.setAttribute('href', p.cfg.src);
				p.ready = true;
				kick();
			};
			probe.src = p.cfg.src;
		}
		get(show.want);
		show.photos.forEach(function(p, j) { if (j !== show.want) get(j); });
	}

	var layers = Array.prototype.map.call(document.querySelectorAll('.band'), function(el) {
		var s = strip(q('svg', el), MAIN[el.id]);
		s.el = el;
		s.content = q('.content', el);
		return s;
	});
	// In the order they swing: Projects, Photography, Contact.
	layers.sort(function(a, b) { return a.cfg.trigger - b.cfg.trigger; });

	var groups = Array.prototype.map.call(document.querySelectorAll('.subs'), function(el) {
		var band = layers.filter(function(l) { return l.el.id === el.dataset.for; })[0];
		var panels = el.querySelectorAll('.sub-panel');
		var cards = band.content.querySelectorAll('.card');
		var subs = Array.prototype.map.call(el.querySelectorAll('svg'), function(svg, j) {
			var s = strip(svg, SUBS[el.dataset.for][j]);
			s.panel = panels[j];
			s.card = cards[j];
			return s;
		});
		var g = { el: el, band: band, subs: subs, open: -1, direct: false, pending: null, show: makeShow(el) };
		band.group = g;
		return g;
	});

	var hero = q('.hero .content');
	var cue = q('.cue'); // the arrow at the bottom of the home page
	var track = q('.track');
	var list = q('.list');
	var rows = q('.rows');
	var head = q('.head');
	var reel = q('.reel');
	var fold = q('.fold', reel);
	var navLinks = document.querySelectorAll('.nav a[data-stop]');
	var W, H, G, running = false, last = 0;

	function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
	function smooth(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
	function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
	function rgb(str) { return str.match(/\d+/g).map(Number); }
	// Dark or white text, whichever contrasts more with the given colour.
	var INK = '#161616';
	function textFor(c) {
		var lum = c.map(function(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
		var L = 0.2126 * lum[0] + 0.7152 * lum[1] + 0.0722 * lum[2];
		return 1.05 / (L + 0.05) >= (L + 0.05) / 0.0588 ? '#ffffff' : INK;
	}
	function paint(node, s) {
		node.style.setProperty('--fg', s.fg);
		node.style.setProperty('--bg', s.cfg.colour);
		node.style.setProperty('--accent', s.fg);
	}
	// To the nearest whole screen pixel, so edges that touch leave no faint line between them.
	function snap(n) { var d = window.devicePixelRatio || 1; return Math.round(n * d) / d; }
	function f(n) { return Math.round(n * 10) / 10; }

	function setup(s, L, R) {
		s.L = L;
		s.R = R;
		s.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
		s.svg.setAttribute('preserveAspectRatio', 'none');
		s.fill.setAttribute('fill', s.cfg.colour);
		s.fg = textFor(rgb(s.cfg.colour));
		s.edge.setAttribute('d', '');
		s.squig.setAttribute('d', '');
		// The photo fills the strip's standing column, cropped to fit. That column always
		// stays inside the strip as it swings, so the colour opens out from the photo's right edge.
		if (s.cfg.photo) {
			if (!s.photo) {
				s.photo = document.createElementNS('http://www.w3.org/2000/svg', 'image');
				s.photo.setAttribute('class', 'photo');
				s.photo.setAttribute('href', s.cfg.photo);
				s.photo.setAttribute('preserveAspectRatio', 'xMidYMid slice');
				s.fill.after(s.photo);
			}
			s.photo.setAttribute('x', L);
			s.photo.setAttribute('y', 0);
			s.photo.setAttribute('width', R - L);
			s.photo.setAttribute('height', H);
		}
	}

	// Every page's heading starts at this height.
	function headTop() { return Math.round(Math.min(G.pad * 2 + 24, Math.min(H, window.innerHeight) * 0.17)); }

	// Space between the top of a heading's box and the top of its capitals (Lora's proportions).
	function capTop(node) {
		var s = getComputedStyle(node), size = parseFloat(s.fontSize);
		return (parseFloat(s.lineHeight) - size * 1.278) / 2 + size * (1.006 - 0.7);
	}

	function place(node, left) {
		var top = headTop();
		node.style.left = left + 'px';
		node.style.top = top + 'px';
		node.style.width = Math.max(200, W - left - G.pad) + 'px';
		node.style.maxHeight = (Math.min(H, window.innerHeight) - top - G.pad) + 'px';
	}

	// A sub-page fills the whole screen, padded so its text sits beside the strips.
	function placePanel(node, left) {
		var top = headTop();
		node.style.padding = top + 'px ' + G.pad + 'px ' + G.pad + 'px ' + left + 'px';
		node.style.setProperty('--fade', (G.pad + 24) + 'px');
		node.style.setProperty('--pad', G.pad + 'px');
	}

	// The heading starts over the picture. The page's colour reaches across behind it, and on up
	// behind the menu where that reaches the picture too (phones).
	var bar = [0, 0]; // top and bottom of that band
	function placeHead() {
		var g = groups[0], screenH = Math.min(H, window.innerHeight);
		head.style.top = headTop() + 'px';
		var top = headTop(), bottom = top + head.offsetHeight, room = clamp(screenH * 0.024, 8, 26);
		var link = Array.prototype.filter.call(navLinks, function(a) { return a.offsetWidth; })[0];
		var under = link && link.getBoundingClientRect().left < g.start + g.wide + 8;
		bar = [under ? -1 : snap(top - room), snap(bottom + room)];
	}

	// The picture's right edge lines up with the start of a word in the heading: the m of "make",
	// or an earlier word on phones, where reaching that far would leave no room for the list.
	var pen = document.createElement('canvas').getContext('2d');
	function pictureWidth(g) {
		var room = Math.min(W * (H < 420 ? 0.34 : 0.5), W - g.start - g.gap - G.pad - Math.min(165, W * 0.5));
		var h2 = q('h2', head), text = h2.firstChild, range = document.createRange(), best = 0;
		var from = head.offsetLeft - head.getBoundingClientRect().left - g.start;
		pen.font = getComputedStyle(h2).fontSize + ' Lora, Georgia, serif';
		text.data.replace(/\S+/g, function(word, at) {
			range.setStart(text, at);
			range.setEnd(text, at + 1);
			// A letter's ink starts slightly inside its box.
			var x = range.getBoundingClientRect().left + from - pen.measureText(word[0]).actualBoundingBoxLeft;
			if (x <= room) best = x;
		});
		return snap(Math.max(g.thin, W >= 600 || best > room * 0.75 ? best : room)); // no word falls near enough on the narrowest phones
	}

	// The list of projects sits right of the picture, below the heading, in whatever space is left.
	function placeList(node, left) {
		var screenH = Math.min(H, window.innerHeight);
		var top = bar[1] + clamp(G.pad * 0.3, 6, 16), foot = Math.min(G.pad * 0.63, screenH * 0.05);
		node.style.padding = top + 'px ' + G.pad + 'px 0 ' + left + 'px';
		rows.style.setProperty('--room', Math.max(120, screenH - top - foot) + 'px');
	}

	// The page's scroll length: a screen per page, plus whatever of the list and collage doesn't fit on screen.
	function measureReel() {
		if (swiping) { listH = reelH = 0; track.style.height = '0px'; return; }
		listH = Math.max(0, list.scrollHeight - list.clientHeight);
		reelH = Math.max(0, reel.scrollHeight - reel.clientHeight);
		track.style.height = (H * (END + 1) + listH + reelH) + 'px';
	}

	// Run something that changes sizes without moving the visitor from their place, including how
	// far they are through the project list and the collage.
	function keepPlace(resize) {
		if (swiping) { resize(); return; }
		var p = progress();
		var inList = listH ? listY() / listH : +(p > STOPS.projects);
		var inReel = reelH ? reelY() / reelH : +(p > STOPS.photography);
		resize();
		var y = p * H + inList * listH + inReel * reelH;
		if (openGroup()) heldY = y;
		if (Math.abs(y - window.scrollY) > 1) window.scrollTo(0, y);
	}

	// Scroll the project list just far enough to show the whole of a card.
	function reveal(card) {
		if (!list.contains(card)) return;
		var top = card.offsetTop - G.pad * 2 - 24, bottom = card.offsetTop + card.offsetHeight + G.pad - list.clientHeight;
		var now = swiping ? list.scrollTop : listY();
		var y = Math.min(top, Math.max(bottom, now));
		if (swiping) list.scrollTop = y;
		else {
			window.scrollTo(0, stopY('projects') + clamp(y, 0, listH));
			kick();
		}
	}

	// The folded collage fills the window down to the arrow, which sits at the bottom of the screen
	// whatever its size. Photos fade out over the last part: below the first row (the photos along
	// the top edge), or lower on tall screens, where there is room to show more.
	function placeFold() {
		var row = 0;
		fold.querySelectorAll('.collage img').forEach(function(img) {
			if (img.offsetTop < 2) row = Math.max(row, img.offsetWidth * img.getAttribute('height') / img.getAttribute('width'));
		});
		var screenH = Math.min(H, window.innerHeight);
		var gap = Math.min(G.pad, 24); // space under the arrow
		var cut = Math.max(120, screenH - fold.offsetTop - gap);
		var from = Math.max(Math.min(row, cut - 110), cut - screenH * 0.4);
		fold.style.setProperty('--from', f(from) + 'px');
		fold.style.setProperty('--cut', f(cut) + 'px');
		fold.style.setProperty('--under', f(gap - G.pad) + 'px');
	}

	// The home page's background video: a tall version for upright screens, a wide one otherwise.
	// It plays only while it can be seen, and stays a still picture for anyone who asks for less motion.
	var backdrop = q('.backdrop');
	var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
	function pickBackdrop() {
		var file = 'img/home/cad-' + (W > H ? 'wide' : 'tall');
		if (backdrop.dataset.file === file) return;
		backdrop.dataset.file = file;
		backdrop.poster = file + '.jpg?v=4'; // raise the number when the video is re-made
		if (!calm.matches) backdrop.src = file + '.mp4?v=4';
	}
	function runBackdrop() {
		var seen = layers[0].t < 1 && !resumeOpen && !calm.matches;
		if (seen && backdrop.paused) {
			var started = backdrop.play();
			if (started) started.catch(function() {}); // blocked (e.g. low power mode): the still picture stays
		} else if (!seen && !backdrop.paused) backdrop.pause();
	}

	function layout() {
		var box = q('.stage').getBoundingClientRect();
		W = box.width;
		H = box.height;
		G = {
			w: snap(clamp(W * 0.047, 19, 71)),     // strip width (15% narrower than the original 0.055, 22-84); the strips touch, from the screen's left edge
			pad: clamp(W * 0.04, 20, 56)
		};
		function col(i) { var L = i * G.w; return [L, L + G.w]; }

		layers.forEach(function(l) {
			var c = col(l.cfg.i);
			setup(l, c[0], c[1]);
			paint(l.content, l);
			l.textLeft = c[1] + G.pad;
		});

		// Sub-page strips: narrower, starting just right of their page's own strip.
		groups.forEach(function(g) {
			// A wide picture beside the list; beside an open project it folds down to one more strip.
			g.start = g.band.R; // right against the page strips
			g.thin = G.w;
			g.gap = Math.max(12, G.pad * 0.63); // between the picture and the list
			head.style.left = g.start + Math.min(G.pad, W * 0.032) + 'px';
			g.wide = pictureWidth(g);
			var R = g.start + g.wide;
			g.subs.forEach(function(sub) {
				setup(sub, R, R);
				paint(sub.panel, sub);
				placePanel(sub.panel, g.start + g.thin + G.pad);
				// Its text stops level with the heading, or higher if it needs the room to show its last line.
				sub.panel.querySelectorAll('.words').forEach(function(words) {
					var room = Math.min(H, window.innerHeight) - G.pad - words.offsetHeight;
					words.style.setProperty('--stick', f(Math.min(0, room - headTop())) + 'px'); // counted from the page's top padding
					// The pictures beside it start level with the bottom of its headline.
					var title = q('h2, h3', words);
					words.parentNode.style.setProperty('--level', f(title.getBoundingClientRect().bottom - words.getBoundingClientRect().top) + 'px');
				});
			});
			g.show.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
			g.show.svg.setAttribute('preserveAspectRatio', 'none');
			g.show.hit.style.left = g.start + 'px';
			g.show.hit.style.width = g.wide + 'px';
			g.band.textLeft = R + g.gap;
			paint(head, g.band);
			placeHead();
		});

		layers.forEach(function(l) { (l.content === reel ? placePanel : l.content === list ? placeList : place)(l.content, l.textLeft); });
		place(hero, layers[0].R + G.pad * 1.5); // right of the rightmost strip
		// The tops of the name's capitals sit level with those of the other pages' headings. The name is
		// larger, so its box starts a little higher to make up for the extra space above its letters.
		hero.style.top = headTop() - capTop(q('h1', hero)) + capTop(q('h2', head)) + 'px';
		hero.style.bottom = '';
		cue.style.left = (layers[0].R + W) / 2 + 'px'; // centred in the space beside the strips

		window.Collage.arrange(q('.collage'));
		placeFold();
		measureReel();
		pickBackdrop();

		draw();
		kick();
	}

	// Sweep: the strip's right edge travels to the right across the screen, tilted
	// so its top runs ahead of its foot. The tilt grows as it sets off and
	// straightens out as it leaves the right side, so the strip starts and the page
	// ends with an upright edge.
	var SLANT_DEG = 35; // tilt of the moving edge mid-sweep, from upright (was 24)
	// hint (px) is how far the edge already leans out before setting off; the sweep absorbs it.
	function sweepPath(L, R, e, hint) {
		var S = H * Math.tan(SLANT_DEG * Math.PI / 180);
		var top = R + (W + S + 2 - R) * e;
		var foot = top - S * Math.sin(Math.PI * e);
		top += (hint || 0) * (1 - e);
		foot += (hint || 0) * 0.3 * (1 - e);
		return 'M' + f(L) + ' -1L' + f(top) + ' -1L' + f(foot) + ' ' + f(H + 1) + 'L' + f(L) + ' ' + f(H + 1) + 'Z';
	}

	function drawStrip(s, t, hint) {
		s.fill.setAttribute('d', sweepPath(s.L, s.R, ease(t), hint));
		s.svg.classList.toggle('strip-rest', t === 0);
	}

	// The picture beside the list. The next project's photo sweeps across it behind a slanted edge, as pages do.
	// As Projects opens, the picture slides out from beside the page strips, just behind the page's colour.
	// The small print on a picture, wrapped to the picture's width. It fades as the picture folds into a strip.
	function drawNote(p, g, x, fold) {
		p.note.setAttribute('opacity', p.ready ? clamp(1 - fold * 3, 0, 1) : 0);
		var foot = Math.min(H, window.innerHeight), size = clamp(g.wide * 0.03, 10, 14), gap = clamp(g.wide * 0.04, 6, 18);
		var key = [g.wide, foot, H, size, document.fonts && document.fonts.status].join();
		if (key !== p.key) {
			p.key = key;
			p.text.textContent = '';
			p.text.setAttribute('font-size', size);
			var lines = [], line = node('tspan', {}, p.text);
			p.cfg.note.split(' ').forEach(function(word) {
				var before = line.textContent;
				line.textContent = before ? before + ' ' + word : word;
				if (before && line.getComputedTextLength() > g.wide - gap * 2) {
					line.textContent = before;
					lines.push(line);
					line = node('tspan', {}, p.text);
					line.textContent = word;
				}
			});
			lines.push(line);
			lines.forEach(function(l, i) {
				l.setAttribute('x', gap);
				l.setAttribute('y', f(foot - gap - (lines.length - 1 - i) * size * 1.25));
			});
			var tall = lines.length * size * 1.25 + gap * 2 + size * 1.5;
			[['x', 0], ['y', f(foot - tall)], ['width', f(g.wide)], ['height', f(tall + H - foot)]].forEach(function(a) { p.shade.setAttribute(a[0], a[1]); });
		}
		p.note.setAttribute('transform', 'translate(' + f(x) + ' 0)');
	}

	function drawShow(g, fold) {
		var s = g.show, out = ease(clamp((g.band.t - 0.2) / 0.8, 0, 1));
		var w = g.wide + (g.thin - g.wide) * fold, L = g.start, R = L + w * out, slid = w * (1 - out);
		s.clip.setAttribute('d', sweepPath(L, R, 0));
		s.photos.forEach(function(p, j) {
			var seen = j === s.cur || j === s.next;
			p.g.style.display = seen ? '' : 'none';
			if (!seen) return;
			var zoom = p.cfg.zoom || 1, iw = Math.max(H * p.ratio, g.wide) * zoom, ih = iw / p.ratio;
			var x = clamp(L + w / 2 - iw * p.cfg.focus, L + w - iw, L);
			[['x', x - slid], ['y', (H - ih / zoom) / 2], ['width', iw], ['height', ih]].forEach(function(a) { p.img.setAttribute(a[0], f(a[1])); });
			if (p.note) drawNote(p, g, L - slid, fold);
			var S = H * Math.tan(SLANT_DEG * Math.PI / 180), e = j === s.next ? ease(s.t) : 1;
			var top = L + (w + S + 2) * e, foot = top - S * Math.sin(Math.PI * e);
			p.clip.setAttribute('d', j === s.next ? 'M' + f(L - S) + ' -1L' + f(top) + ' -1L' + f(foot) + ' ' + f(H + 1) + 'L' + f(L - S) + ' ' + f(H + 1) + 'Z' : 'M-1 -1H' + f(W + 1) + 'V' + f(H + 1) + 'H-1Z');
		});
		[['x', L], ['y', bar[0]], ['width', R - L + 2], ['height', bar[1] - bar[0]], ['opacity', g.shown]].forEach(function(a) { s.band.setAttribute(a[0], a[1]); });
		return R;
	}

	// Move the picture on: the sweep in progress, then whichever project is wanted next.
	function stepShow(g, dt) {
		var s = g.show, moving = false;
		if (g.band.t > 0) loadShow(s);
		if (g.open !== -1) s.want = g.open;
		if (g.band.t === 0 && s.next === -1) s.cur = s.want;
		if (s.next === -1 && s.want !== s.cur && s.photos[s.want].ready) {
			s.next = s.want;
			s.t = 0;
			s.stack.appendChild(s.photos[s.next].g); // on top of the one showing
		}
		if (s.next !== -1) {
			// Hurry if something else has been picked meanwhile.
			var ms = calm.matches ? 1 : s.next !== s.want ? PICK * 0.6 : s.slow ? CYCLE : PICK;
			s.t = Math.min(1, s.t + dt / ms);
			if (s.t === 1) { s.cur = s.next; s.next = -1; s.idle = 0; }
			moving = true;
		}
		g.subs.forEach(function(sub, j) { sub.card.classList.toggle('on', j === s.want); });
		return moving;
	}

	// Left alone, the picture moves on to the next project every few seconds. It waits while a project
	// is pointed at, while anything covers the page, and for anyone who asks for less motion.
	setInterval(function() {
		var g = groups[0], s = g.show, n = (s.cur + 1) % s.photos.length;
		var still = g.band.t === 1 && layers[1].t === 0 && !openGroup() && !resumeOpen && !document.hidden;
		if (!still || s.held || s.next !== -1 || s.want !== s.cur || calm.matches) { s.idle = 0; return; }
		s.idle += 200;
		if (s.idle < HOLD || !s.photos[n].ready) return;
		s.want = n;
		s.slow = true;
		kick();
	}, 200);

	function fadeIn(node, t) {
		var o = smooth(0.7, 1, t);
		node.style.opacity = o;
		node.style.visibility = o > 0.01 ? 'visible' : 'hidden';
		node.style.transform = 'translateX(' + ((1 - o) * -16) + 'px)';
	}

	function draw() {
		layers.forEach(function(l) {
			// At its furthest the hint stops well short of the page's content.
			drawStrip(l, l.t, l.hint * (G.w + G.pad * 0.7) * 0.6);
			fadeIn(l.content, l.t);
			if (l.content === list && l.t > 0 && !swiping) list.scrollTop = listY();
			if (l.content === reel && l.t > 0) {
				loadCollage();
				if (!swiping) reel.scrollTop = reelY();
			}
		});
		groups.forEach(function(g) {
			var n = g.subs.length;
			var anyOpen = g.subs.some(function(s) { return s.t > 0; });
			g.el.style.visibility = g.band.t > 0 || anyOpen ? 'visible' : 'hidden';
			// The sub-page strips drop in from above the screen in step with their page
			// swinging down, and rise back out as it swings closed.
			// Staggered left to right, all landing by the time the swing ends.
			// How far the picture has folded away beside an opening project.
			var fold = ease(Math.max.apply(null, g.subs.map(function(s) { return s.t; })));
			var seen = smooth(0.7, 1, g.band.t) * (1 - smooth(0, 0.25, fold));
			head.style.opacity = g.shown = seen;
			var edge = drawShow(g, fold);
			var span = 1 - STAGGER, gap = STAGGER / Math.max(1, n - 1);
			g.subs.forEach(function(sub, j) {
				sub.fill.setAttribute('d', sub.t ? sweepPath(edge, edge, ease(sub.t)) : '');
				// Leftmost on top, like the page strips; the one opening goes to the very top.
				sub.svg.style.zIndex = sub.t > 0 ? (j === g.open ? 12 : 11) : n - j;
				var drop = (1 - ease(clamp((g.band.t - gap * j) / span, 0, 1))) * -(H + 10);
				sub.svg.style.transform = drop ? 'translateY(' + f(drop) + 'px)' : '';
				fadeIn(sub.panel, sub.t);
			});
		});
	}

	// Advance each page strip toward its target (open if the scroll is past its trigger).
	// Going forward a strip waits until the one before it is mostly open; going back,
	// it waits until the one after it has mostly closed.
	function step(now) {
		var dt = last ? Math.min(now - last, 50) : 16;
		last = now;
		var p = progress();
		var moving = false;

		var behind = layers.filter(function(l) { return l.t !== (p >= l.cfg.trigger ? 1 : 0); }).length;
		var catchUp = behind > 1 ? 1 + 0.75 * (behind - 1) : 1;
		if (now < rushUntil) catchUp = Math.max(catchUp, RUSH);

		layers.forEach(function(l, i) {
			var target = p >= l.cfg.trigger ? 1 : 0;
			var prev = layers[i - 1], next = layers[i + 1];
			if (target === 1 && prev && prev.t < 0.35) target = l.t;
			if (target === 0 && next && next.t > 0.65) target = l.t;
			// A page waits to swing closed until any open sub-page has mostly closed.
			if (target === 0 && l.group &&
					l.group.subs.some(function(sub) { return sub.t > 0.3; })) target = l.t;
			if (l.t !== target) {
				var d = dt / DURATION * catchUp;
				l.t = target > l.t ? Math.min(target, l.t + d) : Math.max(target, l.t - d);
			}
			if (l.t !== (p >= l.cfg.trigger ? 1 : 0)) moving = true;
		});
		if (stepHints(p, dt)) moving = true;

		groups.forEach(function(g) { if (stepGroup(g, dt)) moving = true; });
		lock();

		draw();
		updateNav(p);

		if (moving) {
			requestAnimationFrame(step);
		} else {
			running = false;
			last = 0;
			runBackdrop();
			runClips();
			settle();
		}
	}

	// Between one page's stop and the next page's trigger, the next page's strip leans out in step
	// with the scroll (smoothed, so a mouse wheel's jumps don't show), and settles back if reversed.
	function stepHints(p, dt) {
		var moving = false;
		layers.forEach(function(l, i) {
			var prev = layers[i - 1];
			var from = prev ? STOPS[prev.el.id] : STOPS.hero;
			var target = !prev || prev.t > 0.9 ? smooth(from + 0.05, l.cfg.trigger, p) : 0;
			var gap = target - l.hint;
			if (Math.abs(gap) < 0.003) { l.hint = target; return; }
			l.hint += gap * (1 - Math.exp(-dt / 90));
			moving = true;
		});
		return moving;
	}

	function stepGroup(g, dt) {
		var next = layers[layers.indexOf(g.band) + 1];
		// A sub-page picked from the nav swings open as soon as its page is half open
		// and the strip in front has mostly closed, a little quicker than usual.
		if (g.pending) {
			if (performance.now() > g.pending.until) {
				g.pending = null;
			} else if (g.band.t >= 0.5 && (!next || next.t < 0.35)) {
				g.open = g.pending.i;
				g.direct = true;
				g.pending = null;
				focusPanel(g, g.open);
			}
		}
		if (g.open === -1) g.direct = false;

		var moving = false;
		g.subs.forEach(function(sub, j) {
			var target = j === g.open ? 1 : 0;
			if (sub.t !== target) {
				var d = dt / (g.direct ? SUB_DURATION * DIRECT : SUB_DURATION);
				sub.t = target > sub.t ? Math.min(1, sub.t + d) : Math.max(0, sub.t - d);
				moving = true;
			}
		});
		if (stepShow(g, dt)) moving = true;
		return moving || !!g.pending;
	}

	function kick() {
		if (!running) {
			running = true;
			requestAnimationFrame(step);
		}
	}

	// The group whose sub-page is open (or on its way), if any.
	function openGroup() {
		return groups.filter(function(g) { return g.open !== -1 || g.pending; })[0];
	}

	// While a sub-page is open the site behind it can't be scrolled.
	var heldY = 0; // where it is held
	function lock() { document.body.classList.toggle('sub-open', !!openGroup()); }

	function closeAll() {
		groups.forEach(function(g) { g.open = -1; g.pending = null; });
		lock();
	}

	// Focus the sub-page once it has swept open, so the keyboard scrolls it.
	function focusPanel(g, j) {
		setTimeout(function() {
			if (g.open === j && !resumeOpen) g.subs[j].panel.focus({ preventScroll: true });
		}, SUB_DURATION);
	}

	// A sub-page's gallery only downloads once that sub-page is opened.
	function loadGallery(panel) {
		panel.querySelectorAll('img[data-src]').forEach(function(img) {
			img.src = img.dataset.src;
			img.removeAttribute('data-src');
		});
		panel.querySelectorAll('video[data-src]').forEach(function(clip) {
			clip.poster = clip.dataset.poster;
			// Anyone who asks for less motion gets the still picture and a play button instead.
			if (calm.matches) { clip.controls = true; clip.preload = 'none'; }
			clip.src = clip.dataset.src;
			clip.removeAttribute('data-src');
		});
	}

	// A sub-page's animations play only while it is open.
	function runClips() {
		groups.forEach(function(g) {
			g.subs.forEach(function(sub, j) {
				var seen = g.open === j && !resumeOpen;
				sub.panel.querySelectorAll('video[src]').forEach(function(clip) {
					if (!seen) { if (!clip.paused) clip.pause(); }
					else if (clip.paused && !calm.matches) {
						var started = clip.play();
						if (started) started.catch(function() { clip.controls = true; }); // blocked: offer a play button
					}
				});
			});
		});
	}

	// Collage photos download as they come within about a screen of view, once Photography first opens.
	var collageLoading = false;
	function loadCollage() {
		if (collageLoading) return;
		collageLoading = true;
		var seen = new IntersectionObserver(function(entries) {
			entries.forEach(function(en) {
				if (!en.isIntersecting) return;
				en.target.src = en.target.dataset.src;
				en.target.removeAttribute('data-src');
				seen.unobserve(en.target);
			});
		}, { root: reel, rootMargin: '100% 0px' });
		reel.querySelectorAll('img[data-src]').forEach(function(img) { seen.observe(img); });
	}

	// The arrow opens the collage to its full length. Left folded, scrolling carries on to Contact.
	var foldTimer, stillTimer, lastScroll = 0;
	var foldWhenStill = false; // Show less was clicked: fold once back at the top

	function openFold() {
		clearTimeout(foldTimer);
		foldWhenStill = false;
		fold.classList.remove('tall');
		fold.classList.add('open');
		measureReel();
		q('.collage').focus({ preventScroll: true });
		kick();
	}

	// Fold back to the top of the collage without moving the visitor from the page they are on.
	function closeFold(inView) {
		var p = progress(), before = listY();
		foldWhenStill = false;
		fold.classList.remove('open');
		measureReel();
		if (swiping) reel.scrollTop = 0;
		else window.scrollTo(0, inView ? stopY('photography') : p * H + before + (p > STOPS.photography ? reelH : 0));
		if (inView) {
			// Let the photos fade before they are cut off.
			fold.classList.add('tall');
			foldTimer = setTimeout(function() { fold.classList.remove('tall'); measureReel(); }, 600);
			q('.fold-open').focus({ preventScroll: true });
		}
		kick();
	}

	// Once scrolling and sweeping have both stopped, fold the collage if its page has been left
	// (covered by Contact, or swept closed). Doing it any earlier would cut a scroll short.
	function settle() {
		if (running || !fold.classList.contains('open') || performance.now() - lastScroll < 180) return;
		var photo = layers[1], contact = layers[2];
		if (foldWhenStill) closeFold(true);
		else if (photo.t === 0 || contact.t === 1) closeFold(false);
	}

	q('.fold-open').addEventListener('click', openFold);
	q('.fold-close').addEventListener('click', function() {
		foldWhenStill = true;
		if (swiping) {
			reel.scrollTo({ top: 0, behavior: 'smooth' });
			stirred();
		} else goTo('photography', true);
	});

	// Something has just scrolled: look at folding the collage once it stops.
	function stirred() {
		lastScroll = performance.now();
		clearTimeout(stillTimer);
		stillTimer = setTimeout(settle, 200);
		clearTimeout(returnTimer);
		returnTimer = setTimeout(glideBack, RETURN);
	}

	// A scroll that leaves the next strip leaning out but not opened was probably an accident: go back
	// to where the page rests, which stands the strip up again. A page longer than the screen goes back
	// to whichever end of it was scrolled past.
	var returnTimer;
	function glideBack() {
		if (swiping || openGroup()) return;
		var p = progress(), page = pageAt(p), past = p - STOPS[page];
		if (Math.abs(past) * H < 2) return;
		var length = page === 'projects' ? listH : page === 'photography' ? reelH : 0;
		window.scrollTo({ top: stopY(page) + (past > 0 ? length : 0), behavior: calm.matches ? 'auto' : 'smooth' });
	}
	reel.addEventListener('scroll', function() { if (swiping) stirred(); }, { passive: true });

	function openSub(g, j) {
		if (g.band.t < 1 || g.open === j) return;
		g.open = j;
		g.direct = false;
		g.subs[j].panel.scrollTop = 0;
		loadGallery(g.subs[j].panel);
		history.replaceState(null, '', '#' + g.subs[j].panel.id);
		lock();
		// Settle exactly on its page, at the same place in the list.
		if (!swiping) {
			heldY = stopY(g.band.el.id) + (g.band.content === list ? listY() : 0);
			window.scrollTo(0, heldY);
		}
		kick();
		focusPanel(g, j);
	}

	function closeSub(g) {
		var j = g.open;
		if (j === -1) return;
		g.open = -1;
		lock();
		history.replaceState(null, '', '#' + g.band.el.id);
		kick();
		reveal(g.subs[j].card); // still covered, so the list is already in place as it reappears
		g.subs[j].card.focus({ preventScroll: true });
	}

	// Hold the picture on a project (or on whichever is showing) while it is pointed at.
	function hold(g, on, j) {
		var s = g.show;
		s.held = on;
		s.idle = 0;
		if (on && j !== undefined) { s.want = j; s.slow = false; }
		kick();
	}

	groups.forEach(function(g) {
		// The picture itself opens the project it shows.
		g.show.hit.addEventListener('click', function() { if (g.open === -1) openSub(g, g.show.want); });
		g.show.hit.addEventListener('pointerenter', function(ev) { if (ev.pointerType !== 'touch') hold(g, true); });
		g.show.hit.addEventListener('pointerleave', function() { hold(g, false); });
		g.subs.forEach(function(sub, j) {
			sub.card.addEventListener('click', function() { openSub(g, j); });
			// Tabbing through the cards brings each into view.
			sub.card.addEventListener('focus', function() {
				if (g.open === -1 && sub.card.matches(':focus-visible')) reveal(sub.card);
			});
			// Pointing at a project's name, or tabbing to it, brings its photo in.
			sub.card.addEventListener('pointerenter', function(ev) { if (ev.pointerType !== 'touch') hold(g, true, j); });
			sub.card.addEventListener('pointerleave', function() { hold(g, false); });
			sub.card.addEventListener('focus', function() { if (g.open === -1 && sub.card.matches(':focus-visible')) hold(g, true, j); });
			sub.card.addEventListener('blur', function() { hold(g, false); });
			sub.panel.querySelectorAll('.back, .back-arrow').forEach(function(b) {
				b.addEventListener('click', function() { closeSub(g); });
			});
		});
	});

	// A standing page strip can be clicked to go to its page.
	layers.forEach(function(l) {
		l.fill.addEventListener('click', function() {
			if (l.t === 0) {
				goTo(l.el.id, true);
				history.replaceState(null, '', '#' + l.el.id);
			}
		});
	});

	document.addEventListener('keydown', function(ev) {
		if (ev.key !== 'Escape') return;
		if (resumeOpen) setResume(false, true);
		else groups.forEach(closeSub);
	});

	// The page showing at this scroll position.
	function pageAt(p) {
		var page = 'hero';
		layers.forEach(function(l) { if (p >= l.cfg.trigger) page = l.el.id; });
		return page;
	}

	function updateNav(p) {
		// The menu takes the text colour of whichever page is showing on top.
		var fg = INK;
		layers.forEach(function(l) {
			if (l.t >= 0.5) fg = l.fg;
			groups.forEach(function(g) {
				if (g.band === l) g.subs.forEach(function(sub) { if (sub.t >= 0.5) fg = sub.fg; });
			});
		});
		if (resumeOpen) fg = INK; // on the light grey resume page
		document.body.style.setProperty('--nav-fg', fg);

		var page = pageAt(p);
		cue.classList.toggle('away', resumeOpen || page !== 'hero');
		navLinks.forEach(function(a) { a.classList.toggle('active', !resumeOpen && a.dataset.stop === page); });
		resumeLink.classList.toggle('active', resumeOpen);
		groups.forEach(function(g) {
			g.subs.forEach(function(sub, j) {
				var link = q('.nav a[data-sub="' + sub.panel.id + '"]');
				if (link) link.classList.toggle('active', g.open === j);
			});
		});
	}

	function goTo(stop, smoothScroll) {
		if (!(stop in STOPS)) return;
		if (swiping) { at = stop; kick(); return; }
		window.scrollTo({ top: stopY(stop), behavior: smoothScroll ? 'smooth' : 'auto' });
	}

	cue.addEventListener('click', function() { goTo('projects', true); });

	navLinks.forEach(function(a) {
		a.addEventListener('click', function(ev) {
			ev.preventDefault();
			setResume(false);
			closeAll();
			goTo(a.dataset.stop, true);
			history.replaceState(null, '', '#' + a.dataset.stop);
			kick();
		});
	});

	// Sub-page links in the nav menus: jump to the page and swing the sub-page open.
	var subIndex = {};
	groups.forEach(function(g) {
		g.subs.forEach(function(sub, j) { subIndex[sub.panel.id] = { g: g, j: j }; });
	});

	function goToSub(id, rush) {
		var m = subIndex[id];
		if (!m) return false;
		groups.forEach(function(g) { if (g !== m.g) { g.open = -1; g.pending = null; } });
		m.g.subs[m.j].panel.scrollTop = 0;
		loadGallery(m.g.subs[m.j].panel);
		m.g.pending = { i: m.j, until: performance.now() + 4000 };
		lock();
		goTo(m.g.band.el.id, false);
		heldY = stopY(m.g.band.el.id);
		if (rush) rushUntil = performance.now() + 1500;
		kick();
		return true;
	}

	document.querySelectorAll('.nav a[data-sub]').forEach(function(a) {
		a.addEventListener('click', function(ev) {
			ev.preventDefault();
			setResume(false);
			goToSub(a.dataset.sub, true);
			history.replaceState(null, '', '#' + a.dataset.sub);
			a.blur();
		});
	});

	// Drop-down menus: open while a mouse is over them, or while the keyboard is on them. Clicking
	// or tapping the heading shuts an open menu and opens a shut one; picking a project shuts it.
	document.querySelectorAll('.nav-item').forEach(function(item) {
		function show(open) { item.classList.toggle('open', open); }

		item.addEventListener('pointerenter', function(ev) { if (ev.pointerType !== 'touch') show(true); });
		item.addEventListener('pointerleave', function(ev) { if (ev.pointerType !== 'touch') show(false); });
		item.addEventListener('focusin', function(ev) { if (ev.target.matches(':focus-visible')) show(true); });
		item.addEventListener('focusout', function(ev) {
			if (ev.relatedTarget && !item.contains(ev.relatedTarget)) show(false);
		});
		item.querySelector('a[data-stop]').addEventListener('click', function() {
			show(!item.classList.contains('open'));
		});
		item.querySelectorAll('.nav-menu a').forEach(function(a) {
			a.addEventListener('click', function() { show(false); });
		});
		document.addEventListener('pointerdown', function(ev) { if (!item.contains(ev.target)) show(false); });
		document.addEventListener('keydown', function(ev) { if (ev.key === 'Escape') show(false); });
	});

	// Resume: a grey page that sweeps in from off the right of the screen over everything.
	var resume = q('#resume');
	var resumeLink = q('.nav a[data-resume]');
	var resumeOpen = false;

	function setResume(open, restoreHash) {
		if (open === resumeOpen) return;
		resumeOpen = open;
		resume.classList.toggle('open', open);
		resume.setAttribute('aria-hidden', !open);
		resumeLink.setAttribute('aria-expanded', open);
		document.body.classList.toggle('resume-open', open);
		if (open) {
			resume.scrollTop = 0;
			history.replaceState(null, '', '#resume');
			setTimeout(function() { if (resumeOpen) q('.resume-close').focus({ preventScroll: true }); }, 600);
		} else if (restoreHash) {
			// Back to whichever page is showing underneath.
			history.replaceState(null, '', '#' + pageAt(progress()));
			resumeLink.focus({ preventScroll: true });
		}
		kick();
	}

	resumeLink.addEventListener('click', function(ev) {
		ev.preventDefault();
		setResume(!resumeOpen, true);
	});
	document.querySelectorAll('.resume-close').forEach(function(b) {
		b.addEventListener('click', function() { setResume(false, true); });
	});

	// Swiping. One swipe moves one page, however long or fast it is. Project pages and the resume
	// ignore it, so they are only left by their own buttons.
	var NEXT = 1; // finger direction for the next page: -1 is leftwards, 1 is rightwards
	var PAGES = Object.keys(STOPS);
	var grip = null; // the swipe in progress

	function release() {
		grip = null;
		if (pull) { pull = 0; kick(); }
	}

	document.addEventListener('touchstart', function(ev) {
		release();
		var zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
		if (!swiping || ev.touches.length !== 1 || zoomed || resumeOpen || openGroup()) return;
		grip = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, dx: 0, time: performance.now(), sideways: false };
	}, { passive: true });

	document.addEventListener('touchmove', function(ev) {
		if (!grip) return;
		if (ev.touches.length !== 1) { release(); return; }
		grip.dx = ev.touches[0].clientX - grip.x;
		var dy = ev.touches[0].clientY - grip.y;
		if (!grip.sideways) {
			if (Math.max(Math.abs(grip.dx), Math.abs(dy)) < 10) return;
			if (Math.abs(grip.dx) < Math.abs(dy) * 1.2) { grip = null; return; } // an ordinary scroll
			grip.sideways = true;
		}
		// The next strip leans out with the finger, stopping short of the point where it opens.
		pull = at === 'contact' ? 0 : clamp(grip.dx * NEXT / (W * 0.4), 0, 1) * 0.38;
		kick();
	}, { passive: true });

	document.addEventListener('touchend', function() {
		var g = grip;
		release();
		if (!g || !g.sideways) return;
		var far = Math.abs(g.dx), speed = far / Math.max(1, performance.now() - g.time);
		if (far < Math.min(60, W * 0.15) && !(far > 24 && speed > 0.4)) return;
		var page = PAGES[PAGES.indexOf(at) + (g.dx * NEXT > 0 ? 1 : -1)];
		if (!page) return;
		goTo(page, true);
		history.replaceState(null, '', '#' + page);
	});
	document.addEventListener('touchcancel', release);

	// A mouse plugged into a tablet, or taken away: change over without leaving the page.
	touch.addEventListener('change', function() {
		var page = pageAt(progress());
		swiping = touch.matches;
		pull = 0;
		document.documentElement.classList.toggle('swipe', swiping);
		layout();
		goTo(page, false);
	});

	window.addEventListener('scroll', function() {
		if (swiping) return;
		stirred();
		// Some phone browsers can still nudge a locked page: put it straight back.
		var g = openGroup();
		if (g && Math.abs(window.scrollY - heldY) > 2) window.scrollTo(0, heldY);
		kick();
	}, { passive: true });

	// The scrollbar coming or going (as the page first gets its length, and as a project opens or
	// closes) narrows the page without a resize event. Measure again, or everything is drawn slightly squeezed.
	if (window.ResizeObserver) new ResizeObserver(function() {
		var box = q('.stage').getBoundingClientRect();
		if (box.width !== W || box.height !== H) keepPlace(layout);
	}).observe(q('.stage'));

	window.addEventListener('resize', function() {
		// A phone's address bar sliding away changes the window but not the stage.
		var box = q('.stage').getBoundingClientRect();
		// Only the arrow and the pictures' small print move, to stay at the bottom of what can be seen.
		if (box.width === W && box.height === H) { placeFold(); kick(); return; }
		keepPlace(layout);
	});

	// The heading can wrap differently once its font arrives, which moves the collage's arrow and the project picture's edge.
	if (document.fonts) document.fonts.addEventListener('loadingdone', function() {
		keepPlace(layout);
		kick();
	});

	if ('scrollRestoration' in history)
		history.scrollRestoration = 'manual';

	// On load, jump straight to the right state rather than animating to it.
	document.documentElement.classList.toggle('swipe', swiping);
	layout();
	if (location.hash === '#resume')
		setResume(true);
	else if (!goToSub(location.hash.slice(1), false))
		goTo(location.hash.slice(1), false);
	layers.forEach(function(l) { l.t = progress() >= l.cfg.trigger ? 1 : 0; });
	draw();

})();
