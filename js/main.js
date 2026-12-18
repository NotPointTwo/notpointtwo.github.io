/*
	Scroll-driven folder panes.
	Three nested panes shaped like stacked file folders rest along the bottom
	of the screen: a wide body with a short tab rising at the left, each folder
	behind sitting a little higher with a wider tab. As you scroll, each one
	sweeps up the screen, its tab folding into a straight edge, fading from
	light blue to a readable colour, and its content fades in.
	Order: the backmost folder first, then the middle, then the front.

	Each sweep is a timed animation: crossing a band's trigger point plays it
	through to the end (scrolling back above the point plays it in reverse),
	so a pane never rests half-way.
*/

(function() {

	// Per band: nesting depth (1 = front), colours, and the scroll point
	// (in viewport heights) that triggers its sweep.
	var BANDS = {
		red:    { depth: 1, from: [121, 167, 219], to: [246, 173, 71], trigger: 2.35 },
		blue:   { depth: 2, from: [121, 167, 219], to: [236, 236, 233], trigger: 1.35 },
		purple: { depth: 3, from: [121, 167, 219], to: [246, 243, 236], trigger: 0.35 }
	};

	var DURATION = 595;     // ms for one full section sweep while scrolling (30% quicker than the original 850)
	var SUB_DURATION = 850; // ms for a sub-folder sweeping open or closed
	var RUSH = 1.55;     // how much faster sweeps run after a jump from the nav menus
	var DIRECT = 0.6;   // a sub-folder opened from the nav sweeps in this fraction of SUB_DURATION
	var rushUntil = 0;  // sweeps run fast until this time

	// Folder proportions, as fractions of the screen.
	var FOLDER = {
		body: 0.1,        // height of each folder's body strip, of screen height
		tab: 0.55,        // tab height, as a fraction of the body strip
		tabWidth: 0.2,    // front folder's tab width, of screen width...
		tabStep: 0.06,    // ...plus this much wider for each folder behind
		slant: 0.9        // how far the tab's right side slopes, relative to tab height
	};

	// Sub-folders: orange folders that rise side by side from behind the folder
	// below a section once it has swept in, each with a tab at its
	// top-left and a placeholder image, and sweep up into their own page when clicked.
	var SUB = {
		colour: 'rgb(246, 173, 71)',
		riseMs: 490,       // one folder rising (30% quicker than the original 700)
		maxHeight: 1 / 3,  // the folders never reach higher than this much of the screen
		stagger: 0.25,     // delay between folders, as a fraction of one rise
		gap: 32,           // space between the section's text and the tabs, px
		step: 0.3,         // each folder to the right sits this much higher, of the tab height
		tab: 0.055,        // tab height, of screen height
		tabWidth: 0.5,     // tab width, of a folder's column
		overlap: 0.12,     // how far each tab starts left of its column, tucked behind the folder before
		slope: 0.9,        // how far a tab's right side slopes, relative to its height
		thumb: 0.55        // placeholder image width, of a column
	};

	// Where each nav link scrolls to (in viewport heights).
	var STOPS = { hero: 0, projects: 1, photography: 2, contact: 3 };
	var END = 3; // total scroll length past the first screen

	var layers = Array.prototype.map.call(document.querySelectorAll('.band'), function(el) {
		var cfg = BANDS[el.dataset.band];
		return {
			el: el,
			cfg: cfg,
			path: el.querySelector('path'),
			content: el.querySelector('.content'),
			t: 0 // sweep progress, 0 = resting, 1 = done
		};
	});

	// Back folders sweep before front ones: deepest first.
	layers.sort(function(x, y) { return y.cfg.depth - x.cfg.depth; });

	var groups = Array.prototype.map.call(document.querySelectorAll('.subs'), function(el) {
		var band = layers.filter(function(l) { return l.el.id === el.dataset.for; })[0];
		var svgs = el.querySelectorAll('svg');
		var thumbs = el.querySelectorAll('.sub-thumb');
		var subs = Array.prototype.map.call(el.querySelectorAll('.sub-tab'), function(tab, i) {
			return {
				svg: svgs[i],
				path: svgs[i].querySelector('path'),
				tab: tab,
				thumb: thumbs[i],
				panel: document.getElementById(tab.getAttribute('aria-controls')),
				t: 0,    // sweep progress of this sub-folder
				lift: 0, // hover lift
				hov: 0   // how many of its parts the pointer is over
			};
		});
		return {
			el: el,
			band: band,
			subs: subs,
			slide: 0,        // 0 = folders tucked away, 1 = all risen
			expanded: false, // section showing, so the folders are up
			open: -1         // index of the sub-folder swept open, or -1
		};
	});

	var hero = document.querySelector('.hero .content');
	var track = document.querySelector('.track');
	var navLinks = document.querySelectorAll('.nav a[data-stop]');
	var W, H, geo, running = false, last = 0;

	// Shapes are worked out in folder coordinates: u is height above the bottom
	// of the screen, v is distance from the left. This maps them to the screen.
	function pt(u, v) { return v + ' ' + (H - u); }

	function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
	function lerp(a, b, t) { return a + (b - a) * t; }
	function smooth(e0, e1, x) { var t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
	function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

	// Resting geometry of the folder at a given depth.
	function bandGeometry(depth) {
		if (depth === 0)
			return { a: 0, b: 0, c: 0 };
		var a = depth * geo.body;
		return {
			a: a,                                          // top of the body
			b: W * (FOLDER.tabWidth + FOLDER.tabStep * depth), // right end of the tab
			c: a + geo.tab                                 // top of the tab
		};
	}

	// Folder path: body [0, a] x [0, W] plus tab [0, c] x [0, b], whose right
	// side slopes down to the body, with softly rounded corners. The slope and
	// corners shrink with the tab's height, so when the sweep closes the tab
	// the top is one straight line.
	function shape(a, b, c) {
		if (a >= H)
			return 'M0 0H' + W + 'V' + H + 'H0Z';
		var step = Math.max(0, c - a);
		if (step < 0.5)
			return 'M' + pt(0, 0) + 'L' + pt(a, 0) + 'L' + pt(a, W) + 'L' + pt(0, W) + 'Z';

		var s = step * FOLDER.slant;                // sideways run of the sloped side
		var len = Math.sqrt(step * step + s * s);
		var r = Math.min(geo.r, len / 2.5);
		var du = -step / len, dv = s / len;         // unit vector down the slope

		var k1u = c, k1v = b - s;                   // top corner of the slope
		var k2u = a, k2v = b;                       // bottom corner, where it meets the body

		return 'M' + pt(0, 0) +
			'L' + pt(c, 0) +
			'L' + pt(c, k1v - r) +
			'Q' + pt(k1u, k1v) + ' ' + pt(k1u + du * r, k1v + dv * r) +
			'L' + pt(k2u - du * r, k2v - dv * r) +
			'Q' + pt(k2u, k2v) + ' ' + pt(a, b + r) +
			'L' + pt(a, W) +
			'L' + pt(0, W) + 'Z';
	}

	// Sub-folder path: body [0, ub] x [x0, x1] plus a tab [0, ut] x [x0, tx1] at
	// its left, whose right side slopes down to the body, with rounded corners.
	// As in shape(), the tab folds flat as the body rises to meet its top.
	function folderPath(ub, ut, x0, tx1, x1) {
		if (ub >= H)
			return 'M' + (x0 - 1) + ' 0H' + (x1 + 1) + 'V' + H + 'H' + (x0 - 1) + 'Z';
		var r = Math.min(geo.r * 0.8, (x1 - tx1) / 3);
		var end = 'L' + pt(ub, x1 - r) + 'Q' + pt(ub, x1) + ' ' + pt(ub - r, x1) + 'L' + pt(0, x1) + 'Z';
		var step = Math.max(0, ut - ub);
		if (step < 0.5)
			return 'M' + pt(0, x0) + 'L' + pt(ub, x0) + end;

		var s = step * SUB.slope;
		var len = Math.sqrt(step * step + s * s);
		var rt = Math.min(r, len / 2.5, step / 2);
		var du = -step / len, dv = s / len; // unit vector down the slope
		var k1v = tx1 - s;                  // top of the slope

		return 'M' + pt(0, x0) +
			'L' + pt(ut - rt, x0) +
			'Q' + pt(ut, x0) + ' ' + pt(ut, x0 + rt) +
			'L' + pt(ut, k1v - rt) +
			'Q' + pt(ut, k1v) + ' ' + pt(ut + du * rt, k1v + dv * rt) +
			'L' + pt(ub - du * rt, tx1 - dv * rt) +
			'Q' + pt(ub, tx1) + ' ' + pt(ub, tx1 + rt) +
			end;
	}

	// Place content above the folders still resting below it, under the nav.
	function placeContent(node, outerDepth) {
		var g = bandGeometry(outerDepth);
		var pad = clamp(W * 0.04, 20, 56);
		var top = pad * 2 + 24;
		node.style.left = pad + 'px';
		node.style.top = top + 'px';
		node.style.width = (W - pad * 2) + 'px';
		node.style.maxHeight = (H - g.c - pad - top) + 'px';
	}

	function layout() {
		// Make the page scrollable first, so any scrollbar is already showing,
		// then measure the area the stage actually fills (excluding that scrollbar).
		track.style.height = (window.innerHeight * (END + 1)) + 'px';
		var box = document.querySelector('.stage').getBoundingClientRect();
		W = box.width;
		H = box.height;
		geo = { body: clamp(H * FOLDER.body, 40, 120) };
		geo.tab = geo.body * FOLDER.tab;
		geo.r = clamp(geo.body * 0.3, 8, 26); // corner radius

		layers.forEach(function(l) {
			var svg = l.el.querySelector('svg');
			svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
			svg.setAttribute('preserveAspectRatio', 'none'); // never letterbox the drawing
			l.rest = bandGeometry(l.cfg.depth);
			placeContent(l.content, l.cfg.depth - 1);
		});
		placeContent(hero, 3);

		groups.forEach(function(g) {
			var n = g.subs.length;
			// The folder still resting in front of this section, which the folders rise from behind.
			var front = bandGeometry(g.band.cfg.depth - 1);
			var c = g.band.content;
			var textBottom = c.offsetTop + c.offsetHeight;
			var tabH = clamp(H * SUB.tab, 26, 56);
			var cw = W / n;
			var rise = tabH * SUB.step;
			// The highest tab (the rightmost) starts just below the text (on very short
			// screens, keep a little folder showing).
			// Never higher than the bottom third of the screen, either.
			var ut = Math.min(H - textBottom - SUB.gap, H * SUB.maxHeight) - rise * (n - 1);
			ut = Math.max(ut, front.a + tabH); // but always with the tabs clear of the front folder
			var ub = ut - tabH;
			var inset = clamp(cw * 0.08, 12, 40);
			var tw = clamp(cw * SUB.thumb, 60, 320);
			g.geo = {
				ut: ut, ub: ub, tabH: tabH,
				hide: ut - (front.a - 6), // drop that tucks the folders behind the front folder
				inset: inset, tw: tw
			};
			g.subs.forEach(function(sub, i) {
				sub.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
				sub.svg.setAttribute('preserveAspectRatio', 'none');
				sub.path.setAttribute('fill', SUB.colour);
				sub.vis = i * cw;                                    // left edge of the visible body
				sub.rise = i * rise;                                 // staircase: each folder a little higher
				// The image fits in the part of the folder left showing above the front folder
				// (which is taller where its own tab is) and keeps a landscape shape.
				var vinset = Math.min(inset, 16);
				var floor = sub.vis + inset < front.b + geo.r ? front.c : front.a;
				sub.th = Math.min(tw * 0.95, ub + sub.rise - floor - vinset * 2);
				sub.tw = Math.min(tw, sub.th * 1.4);
				sub.vinset = vinset;
				sub.x0 = i === 0 ? -20 : (i - SUB.overlap) * cw;     // left edge of the tab
				sub.x1 = i === n - 1 ? W + 20 : (i + 1) * cw;        // right edge of the body
				// Tabs widen on narrow screens so their labels still fit.
				sub.tabW = (i === 0 ? 20 : SUB.overlap * cw) + Math.max(cw * SUB.tabWidth, Math.min(cw * 0.8, 130));
				placeContent(sub.panel, g.band.cfg.depth - 1);
			});
		});

		draw();
		kick();
	}

	// Draw every pane at its current progress.
	function draw() {
		layers.forEach(function(l) {
			var t = l.t;

			// Sweep: the strip edge and the arm end both travel to just past the right side,
			// closing the step between them, so the pane arrives as a straight edge.
			var e = ease(t);
			var a = lerp(l.rest.a, H + 60, e);
			var c = lerp(l.rest.c, H + 60, e);
			l.path.setAttribute('d', shape(a, l.rest.b, c));

			// Colour: vivid to neutral over the middle of the sweep.
			var ct = smooth(0.1, 0.85, t);
			var rgb = l.cfg.from.map(function(v, i) { return Math.round(lerp(v, l.cfg.to[i], ct)); });
			l.path.setAttribute('fill', 'rgb(' + rgb.join(',') + ')');

			// Content: fades up as the sweep finishes.
			var o = smooth(0.7, 1, t);
			l.content.style.opacity = o;
			l.content.style.visibility = o > 0.01 ? 'visible' : 'hidden';
			l.content.style.transform = 'translateY(' + ((1 - o) * 24) + 'px)';
		});
		groups.forEach(drawGroup);
	}

	// Tab i's slide-out progress, staggered after the tabs before it.
	function slideOf(g, i) {
		var n = g.subs.length;
		return clamp(g.slide * (1 + SUB.stagger * (n - 1)) - SUB.stagger * i, 0, 1);
	}

	function drawGroup(g) {
		var G = g.geo;
		var n = g.subs.length;
		var anyOpen = g.subs.some(function(sub) { return sub.t > 0.02; });
		g.subs.forEach(function(sub, i) {
			var e = ease(slideOf(g, i));
			var o = ease(sub.t);
			// Fully tucked away: hide the drawing, so its shadow can't peek out above the front folder.
			sub.svg.style.visibility = e > 0 || sub.t > 0 ? 'visible' : 'hidden';
			// Left folders sit in front; an opening folder comes to the very front.
			sub.svg.style.zIndex = sub.t > 0 ? (i === g.open ? n + 2 : n + 1) : n - i;

			var d = (G.hide + sub.rise) * (1 - e) - ease(sub.lift) * 8 - sub.rise;
			var ub = lerp(G.ub - d, H + 60, o);
			var ut = lerp(G.ut - d, H + 60, o);
			var x0 = lerp(sub.x0, -20, o);
			var x1 = lerp(sub.x1, W + 20, o);
			sub.path.setAttribute('d', folderPath(ub, ut, x0, x0 + sub.tabW, x1));

			// Label on the tab and image on the body; all hide while a folder is open.
			var show = e > 0.02 && !anyOpen;
			var fade = show ? smooth(0.4, 1, e) : 0;
			var left = Math.max(x0, 0) + 16;
			sub.tab.style.left = left + 'px';
			sub.tab.style.top = (H - ut) + 'px';
			sub.tab.style.height = G.tabH + 'px';
			sub.tab.style.width = Math.max(0, x0 + sub.tabW - G.tabH * SUB.slope * 0.6 - left - 6) + 'px';
			sub.tab.style.opacity = fade;
			sub.tab.style.visibility = show ? 'visible' : 'hidden';

			var showThumb = show && sub.th > 30;
			sub.thumb.style.left = (sub.vis + G.inset) + 'px';
			sub.thumb.style.top = (H - ub + sub.vinset) + 'px';
			sub.thumb.style.width = Math.max(0, sub.tw) + 'px';
			sub.thumb.style.height = Math.max(0, sub.th) + 'px';
			sub.thumb.style.opacity = showThumb ? fade : 0;
			sub.thumb.style.visibility = showThumb ? 'visible' : 'hidden';

			// Panel fades up as the sweep finishes, like the main sections.
			var po = smooth(0.7, 1, sub.t);
			sub.panel.style.opacity = po;
			sub.panel.style.visibility = po > 0.01 ? 'visible' : 'hidden';
			sub.panel.style.transform = 'translateY(' + ((1 - po) * 24) + 'px)';
		});
	}

	// Advance each pane toward its target (swept if the scroll is past its trigger).
	// Going forward, a pane waits until the one inside it is mostly done;
	// going back, it waits until the one outside it has mostly retreated.
	function step(now) {
		var dt = last ? Math.min(now - last, 50) : 16;
		last = now;

		var p = window.scrollY / H;
		var moving = false;

		// After a rapid scroll past several triggers, run every sweep faster so the
		// page catches up with the scroll instead of lagging behind it.
		var behind = layers.filter(function(l) { return l.t !== (p >= l.cfg.trigger ? 1 : 0); }).length;
		var catchUp = behind > 1 ? 1 + 0.75 * (behind - 1) : 1;
		if (now < rushUntil) catchUp = Math.max(catchUp, RUSH);

		layers.forEach(function(l, i) {
			var target = p >= l.cfg.trigger ? 1 : 0;
			var inner = layers[i - 1], outer = layers[i + 1];

			if (target === 1 && inner && inner.t < 0.35)
				target = l.t; // hold until the inner pane is nearly through
			if (target === 0 && outer && outer.t > 0.65)
				target = l.t; // hold until the outer pane has pulled back

			if (l.t !== target) {
				var d = dt / DURATION * catchUp;
				l.t = target > l.t ? Math.min(target, l.t + d) : Math.max(target, l.t - d);
			}

			if (l.t !== (p >= l.cfg.trigger ? 1 : 0))
				moving = true;
		});

		groups.forEach(function(g) {
			if (stepGroup(g, dt)) moving = true;
		});

		draw();
		updateNav(p);
		// Light nav text while the dark start page is showing.
		document.body.classList.toggle('on-hero', layers[0].t < 0.5);

		if (moving) {
			requestAnimationFrame(step);
		} else {
			running = false;
			last = 0;
		}
	}

	// Advance a sub-folder group; returns true while anything is still moving.
	// Tabs only slide out while their section is fully showing; a sub-folder only
	// sweeps open once the tabs are out, and the tabs only tuck away once it's closed.
	function stepGroup(g, dt) {
		// A sub-folder picked from the nav starts sweeping open as soon as its section
		// is half-way in and the folder in front has mostly pulled back. It goes
		// straight up on its own ("direct"), without waiting for the others to rise.
		if (g.pending) {
			var outer = layers[layers.indexOf(g.band) + 1];
			if (performance.now() > g.pending.until) {
				g.pending = null;
			} else if (g.band.t >= 0.5 && (!outer || outer.t < 0.35)) {
				if (g.slide < 1) g.direct = true;
				g.open = g.pending.i;
				g.pending = null;
			}
		}
		// The folders are up while this section is the one showing; scrolled away
		// from it, they tuck back behind the front folder and any open one closes.
		var p = window.scrollY / H;
		var next = layers[layers.indexOf(g.band) + 1];
		var inSection = p >= g.band.cfg.trigger && (!next || p < next.cfg.trigger);
		g.expanded = inSection && g.band.t >= 0.9;
		if (!inSection && !g.pending) {
			g.open = -1;
		}
		if (g.open === -1) g.direct = false;
		var moving = false;

		g.subs.forEach(function(sub, i) {
			var target = (i === g.open && (g.slide >= 1 || g.direct)) ? 1 : 0;
			if (sub.t !== target) {
				var d = dt / (g.direct ? SUB_DURATION * DIRECT : SUB_DURATION);
				sub.t = target > sub.t ? Math.min(1, sub.t + d) : Math.max(0, sub.t - d);
				moving = true;
			}
		});

		var anyOpen = g.subs.some(function(sub) { return sub.t > 0; });
		g.subs.forEach(function(sub) {
			var lt = sub.hov > 0 && g.slide >= 1 && !anyOpen ? 1 : 0;
			if (sub.lift !== lt) {
				var d = dt / 160;
				sub.lift = lt > sub.lift ? Math.min(1, sub.lift + d) : Math.max(0, sub.lift - d);
				moving = true;
			}
		});
		// The others stay tucked away while a directly opened folder is showing;
		// they rise once it's closed with Back.
		var slideTarget = g.direct && anyOpen ? g.slide : g.expanded ? 1 : (anyOpen ? g.slide : 0);
		if (g.slide !== slideTarget) {
			var span = 1 + SUB.stagger * (g.subs.length - 1); // whole stagger in one slide's time units
			var d = dt / (SUB.riseMs * span);
			g.slide = slideTarget > g.slide ? Math.min(1, g.slide + d) : Math.max(0, g.slide - d);
			moving = true;
		}

		g.el.classList.toggle('tabs-out', g.slide >= 1 && !anyOpen);
		return moving || !!g.pending;
	}

	function openSub(g, i) {
		if (g.open !== -1 || g.slide < 1) return;
		g.open = i;
		kick();
		setTimeout(function() { g.subs[i].panel.querySelector('.back').focus({ preventScroll: true }); }, SUB_DURATION);
	}

	groups.forEach(function(g) {
		g.subs.forEach(function(sub, i) {
			// The tab, the image and the folder itself all open it.
			[sub.tab, sub.thumb, sub.path].forEach(function(part) {
				part.addEventListener('click', function() { openSub(g, i); });
				part.addEventListener('mouseenter', function() { sub.hov++; kick(); });
				part.addEventListener('mouseleave', function() { sub.hov = Math.max(0, sub.hov - 1); kick(); });
			});
			sub.panel.querySelector('.back').addEventListener('click', function() {
				g.open = -1;
				kick();
				sub.tab.focus({ preventScroll: true });
			});
		});
	});

	document.addEventListener('keydown', function(ev) {
		if (ev.key !== 'Escape') return;
		groups.forEach(function(g) {
			if (g.open !== -1) { g.open = -1; kick(); }
		});
	});

	function kick() {
		if (!running) {
			running = true;
			requestAnimationFrame(step);
		}
	}

	// Highlight the nearest nav stop.
	function updateNav(p) {
		var nearest = null, best = Infinity;
		for (var k in STOPS) {
			var d = Math.abs(STOPS[k] - p);
			if (d < best) { best = d; nearest = k; }
		}
		navLinks.forEach(function(a) {
			a.classList.toggle('active', a.dataset.stop === nearest);
		});
		groups.forEach(function(g) {
			g.subs.forEach(function(sub, i) {
				var link = document.querySelector('.nav a[data-sub="' + sub.panel.id + '"]');
				if (link) link.classList.toggle('active', g.open === i);
			});
		});
	}

	function goTo(stop, smoothScroll) {
		if (!(stop in STOPS))
			return;
		window.scrollTo({ top: STOPS[stop] * H, behavior: smoothScroll ? 'smooth' : 'auto' });
	}

	navLinks.forEach(function(a) {
		a.addEventListener('click', function(ev) {
			ev.preventDefault();
			// Going to a section's main page closes any sub-folder open on it.
			groups.forEach(function(g) {
				if (g.el.dataset.for === a.dataset.stop) { g.open = -1; g.pending = null; }
			});
			goTo(a.dataset.stop, true);
			history.replaceState(null, '', '#' + a.dataset.stop);
			kick();
		});
	});

	// Sub-tab links in the nav menus: scroll to the section, then pull out its
	// tabs and open that sub-folder once the section has finished sweeping in.
	var subIndex = {};
	groups.forEach(function(g) {
		g.subs.forEach(function(sub, i) { subIndex[sub.panel.id] = { g: g, i: i }; });
	});

	function goToSub(id, smoothScroll) {
		var m = subIndex[id];
		if (!m) return false;
		groups.forEach(function(g) { if (g !== m.g) g.pending = null; });
		m.g.pending = { i: m.i, until: performance.now() + 4000 };
		// Jump rather than smooth-scroll (the stage is fixed, so nothing visibly
		// scrolls anyway) and run the section sweeps fast to get there.
		goTo(m.g.el.dataset.for, false);
		if (smoothScroll) rushUntil = performance.now() + 1500;
		kick();
		return true;
	}

	var subLinks = document.querySelectorAll('.nav a[data-sub]');
	subLinks.forEach(function(a) {
		a.addEventListener('click', function(ev) {
			ev.preventDefault();
			goToSub(a.dataset.sub, true);
			history.replaceState(null, '', '#' + a.dataset.sub);
			a.blur(); // let the menu close
		});
	});

	window.addEventListener('scroll', kick, { passive: true });

	window.addEventListener('resize', function() {
		var p = window.scrollY / H;
		layout();
		window.scrollTo(0, p * H);
	});

	if ('scrollRestoration' in history)
		history.scrollRestoration = 'manual';

	// On load, jump straight to the right state rather than animating to it.
	layout();
	if (!goToSub(location.hash.slice(1), false))
		goTo(location.hash.slice(1), false);
	layers.forEach(function(l) { l.t = window.scrollY / H >= l.cfg.trigger ? 1 : 0; });
	draw();
	document.body.classList.toggle('on-hero', layers[0].t < 0.5);

})();
