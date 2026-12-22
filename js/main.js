/*
	Sweeping photo strips.
	Three strips stand side by side against the left edge of the screen, each
	showing a slice of a photo. Scrolling to a page sweeps that photo's colour out
	from the strip to the right, behind a slanted edge, until it fills the page.
	The rightmost strip (Projects) goes first, then Photography, then Contact; the
	photos stay standing beside each page.

	Projects (six) and Photography (three) have thinner strips beside their page,
	which sweep open the same way into sub-pages.

	Each sweep is a timed animation: crossing a page's trigger point plays it
	through to the end (scrolling back plays it in reverse).
*/

(function() {

	var DURATION = 490;     // ms for a page strip to swing (30% quicker than the original 700)
	var STAGGER = 0.3;      // the last sub-page strip starts dropping this much of the swing after the first; the rest are spaced evenly between
	var PEEK_DEG = 2;       // hover lean of a sub-page strip, in degrees (was about 4); capped to clear the text
	var SUB_DURATION = 650; // ms for a sub-page strip to swing
	var DIRECT = 0.75;      // a sub-page opened from the nav swings in this fraction of SUB_DURATION
	var RUSH = 1.6;         // how much faster page swings run after a jump from the nav menus
	var rushUntil = 0;

	// Main strips. i is the position from the left (0 = leftmost, drawn on top).
	var MAIN = {
		// Each page keeps its strip's colour once swung open; its text is dark or white, whichever reads better.
		// Palette from the stacked-sheets reference: clay, navy, moss (plus off-white home, grey resume).
		// Before: projects saffron rgb(240, 140, 40), photography vermilion rgb(214, 58, 38), contact cobalt rgb(36, 84, 200).
		// Photo strips: each standing strip shows a vertical slice of a photo, and its page
		// takes that photo's dominant colour. Stacked-sheets palette before: moss rgb(105, 132, 78),
		// navy rgb(1, 71, 112), clay rgb(176, 132, 107).
		contact:     { i: 0, colour: 'rgb(64, 104, 40)', photo: 'img/forest.jpg?v=2', trigger: 2.35 },   // forest green
		photography: { i: 1, colour: 'rgb(84, 106, 122)', photo: 'img/harbour.jpg?v=2', trigger: 1.35 }, // harbour slate
		projects:    { i: 2, colour: 'rgb(30, 78, 86)', photo: 'img/machine.jpg?v=2', trigger: 0.35 }  // dark teal of the photo's bracket (was anodised blue rgb(38, 58, 140))
	};

	// Sub-page strips, left to right, a few shades of their page's colour.
	// Before: projects rgb(196, 102, 24) / rgb(232, 170, 84) / rgb(242, 204, 140),
	// photography rgb(158, 40, 30) / rgb(226, 104, 80) / rgb(240, 176, 156).
	var SUBS = {
		projects: [
			{ colour: 'rgb(18, 52, 58)' },    // deep teal, lightening to the right
			{ colour: 'rgb(44, 98, 106)' },
			{ colour: 'rgb(70, 124, 132)' },
			{ colour: 'rgb(105, 152, 159)' },
			{ colour: 'rgb(140, 180, 186)' },
			{ colour: 'rgb(176, 206, 210)' }  // palest teal
		],
		photography: [
			{ colour: 'rgb(54, 72, 86)' },    // deep slate
			{ colour: 'rgb(122, 142, 156)' }, // light slate
			{ colour: 'rgb(176, 190, 200)' }  // pale slate
		]
	};

	// Where each nav link scrolls to (in viewport heights).
	var STOPS = { hero: 0, projects: 1, photography: 2, contact: 3 };
	var END = 3;

	function q(sel, root) { return (root || document).querySelector(sel); }

	function strip(svg, cfg) {
		return {
			svg: svg,
			fill: q('.fill', svg),
			squig: q('.squiggle', svg),
			edge: q('.edge', svg),
			cfg: cfg,
			t: 0 // swing progress, 0 = standing, 1 = open
		};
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
			s.peek = 0;   // a small swing while its card is hovered
			s.hov = false;
			return s;
		});
		var g = { el: el, band: band, subs: subs, open: -1, direct: false, pending: null };
		band.group = g;
		return g;
	});

	var hero = q('.hero .content');
	var track = q('.track');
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

	function place(node, left) {
		var top = G.pad * 2 + 24;
		node.style.left = left + 'px';
		node.style.top = top + 'px';
		node.style.width = Math.max(200, W - left - G.pad) + 'px';
		node.style.maxHeight = (H - top - G.pad) + 'px';
	}

	// A sub-page fills the whole screen, padded so its text sits beside the strips.
	function placePanel(node, left) {
		var top = G.pad * 2 + 24;
		node.style.padding = top + 'px ' + G.pad + 'px ' + G.pad + 'px ' + left + 'px';
		node.style.setProperty('--fade', (G.pad + 24) + 'px');
	}

	function layout() {
		track.style.height = (window.innerHeight * (END + 1)) + 'px';
		var box = q('.stage').getBoundingClientRect();
		W = box.width;
		H = box.height;
		G = {
			w: clamp(W * 0.047, 19, 71),     // strip width (15% narrower than the original 0.055, 22-84); the strips touch, from the screen's left edge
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
			// Thinner than the page strips, and thinner again when there are many of them.
			var w = G.w * (g.subs.length > 3 ? 0.2 : 0.3);
			var start = g.band.R;
			g.subs.forEach(function(sub, j) {
				var L = start + j * w;
				setup(sub, L, L + w);
				paint(sub.panel, sub);
			});
			var lastR = g.subs[g.subs.length - 1].R;
			g.band.textLeft = lastR + G.pad;
			g.subs.forEach(function(sub) { placePanel(sub.panel, lastR + G.pad); });
			// How far a sub-page strip leans out while its card is hovered: a small, fixed
			// angle, capped so the leaning top edge (which reaches furthest right) stays
			// clear of the page text, whatever the screen size.
			var room = Math.max(0, g.band.textLeft - lastR - G.pad * 0.35);
			g.lean = Math.min(PEEK_DEG * Math.PI / 180, Math.atan(room / H)) / (Math.PI / 2);
		});

		layers.forEach(function(l) { place(l.content, l.textLeft); });
		place(hero, layers[0].R + G.pad * 1.5); // right of the rightmost strip
		// Name and description sit in the upper third, at the left beside the strips.
		hero.style.top = Math.max(G.pad * 2 + 24, H * 0.14) + 'px';
		hero.style.bottom = '';

		draw();
		kick();
	}

	// Sweep: the strip's right edge travels to the right across the screen, tilted
	// so its top runs ahead of its foot. The tilt grows as it sets off and
	// straightens out as it leaves the right side, so the strip starts and the page
	// ends with an upright edge. lean tips the top out a little (hover).
	var SLANT_DEG = 35; // tilt of the moving edge mid-sweep, from upright (was 24)
	function sweepPath(L, R, e, lean) {
		var S = H * Math.tan(SLANT_DEG * Math.PI / 180);
		var top = R + (W + S + 2 - R) * e;
		var foot = top - S * Math.sin(Math.PI * e);
		top += H * Math.tan((lean || 0) * Math.PI / 2);
		return 'M' + f(L) + ' -1L' + f(top) + ' -1L' + f(foot) + ' ' + f(H + 1) + 'L' + f(L) + ' ' + f(H + 1) + 'Z';
	}

	function drawStrip(s, t, lean) {
		s.fill.setAttribute('d', sweepPath(s.L, s.R, ease(t), lean));
		s.svg.classList.toggle('strip-rest', t === 0);
	}

	function fadeIn(node, t) {
		var o = smooth(0.7, 1, t);
		node.style.opacity = o;
		node.style.visibility = o > 0.01 ? 'visible' : 'hidden';
		node.style.transform = 'translateX(' + ((1 - o) * -16) + 'px)';
	}

	function draw() {
		layers.forEach(function(l) {
			drawStrip(l, l.t, 0);
			fadeIn(l.content, l.t);
		});
		groups.forEach(function(g) {
			var n = g.subs.length;
			var anyOpen = g.subs.some(function(s) { return s.t > 0; });
			g.el.style.visibility = g.band.t > 0 || anyOpen ? 'visible' : 'hidden';
			// The sub-page strips drop in from above the screen in step with their page
			// swinging down, and rise back out as it swings closed.
			// Staggered left to right, all landing by the time the swing ends.
			var span = 1 - STAGGER, gap = STAGGER / Math.max(1, n - 1);
			g.subs.forEach(function(sub, j) {
				drawStrip(sub, sub.t, sub.peek ? ease(sub.peek) * g.lean : 0);
				// Leftmost on top, like the page strips; the one opening goes to the very top.
				sub.svg.style.zIndex = sub.t > 0 ? (j === g.open ? n + 2 : n + 1) : n - j;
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
		var p = window.scrollY / H;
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

		groups.forEach(function(g) { if (stepGroup(g, dt)) moving = true; });
		lock();

		draw();
		updateNav(p);

		if (moving) {
			requestAnimationFrame(step);
		} else {
			running = false;
			last = 0;
		}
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
			var pk = sub.hov && g.open === -1 && g.band.t >= 1 ? 1 : 0;
			if (sub.peek !== pk) {
				var dp = dt / 180;
				sub.peek = pk > sub.peek ? Math.min(1, sub.peek + dp) : Math.max(0, sub.peek - dp);
				moving = true;
			}
		});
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
	}

	function openSub(g, j) {
		if (g.band.t < 1 || g.open === j) return;
		g.open = j;
		g.direct = false;
		g.subs[j].panel.scrollTop = 0;
		loadGallery(g.subs[j].panel);
		history.replaceState(null, '', '#' + g.subs[j].panel.id);
		lock();
		goTo(g.band.el.id, false); // settle exactly on its page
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
		g.subs[j].card.focus({ preventScroll: true });
	}

	groups.forEach(function(g) {
		g.subs.forEach(function(sub, j) {
			sub.card.addEventListener('click', function() { openSub(g, j); });
			sub.fill.addEventListener('click', function() { if (g.open === -1) openSub(g, j); });
			[sub.card, sub.fill].forEach(function(part) {
				part.addEventListener('mouseenter', function() { sub.hov = true; kick(); });
				part.addEventListener('mouseleave', function() { sub.hov = false; kick(); });
			});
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

		var nearest = null, best = Infinity;
		for (var k in STOPS) {
			var d = Math.abs(STOPS[k] - p);
			if (d < best) { best = d; nearest = k; }
		}
		navLinks.forEach(function(a) { a.classList.toggle('active', !resumeOpen && a.dataset.stop === nearest); });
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
		window.scrollTo({ top: STOPS[stop] * H, behavior: smoothScroll ? 'smooth' : 'auto' });
	}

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
			history.replaceState(null, '', '#resume');
			setTimeout(function() { if (resumeOpen) q('.resume-close').focus({ preventScroll: true }); }, 600);
		} else if (restoreHash) {
			// Back to whichever page is showing underneath.
			var p = Math.round(window.scrollY / H), stop = 'hero';
			for (var k in STOPS) if (STOPS[k] === p) stop = k;
			history.replaceState(null, '', '#' + stop);
			resumeLink.focus({ preventScroll: true });
		}
		kick();
	}

	resumeLink.addEventListener('click', function(ev) {
		ev.preventDefault();
		setResume(!resumeOpen, true);
	});
	q('.resume-close').addEventListener('click', function() { setResume(false, true); });

	window.addEventListener('scroll', function() {
		// Some phone browsers can still nudge a locked page: put it straight back.
		var g = openGroup();
		if (g && Math.abs(window.scrollY - STOPS[g.band.el.id] * H) > 2) goTo(g.band.el.id, false);
		kick();
	}, { passive: true });

	window.addEventListener('resize', function() {
		var p = window.scrollY / H;
		layout();
		window.scrollTo(0, p * H);
	});

	if ('scrollRestoration' in history)
		history.scrollRestoration = 'manual';

	// On load, jump straight to the right state rather than animating to it.
	layout();
	if (location.hash === '#resume')
		setResume(true);
	else if (!goToSub(location.hash.slice(1), false))
		goTo(location.hash.slice(1), false);
	layers.forEach(function(l) { l.t = window.scrollY / H >= l.cfg.trigger ? 1 : 0; });
	draw();

})();
