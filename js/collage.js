/*
	Arranges the Photography collage: a different shuffle on every visit, for whatever width the screen has.

	A template is a tree of cuts written front to back. H puts the next two parts side by side and V stacks
	them; the small letters are places for one photo each, by shape: t very tall, p and q upright (2:3 and
	3:4), k and l wide (4:3 and 3:2), w panoramic. Capitals are the opening places at the top left, kept
	for the photos marked data-lead, which are shuffled among themselves. Every part's height is an exact linear function of its
	width, so photos are never cropped and every gap is the same.

	Templates are made by lab/collage/templates.py and need exactly one place per photo, shape by shape:
	adding or removing a photo means making them again.
*/

window.Collage = (function() {

	// Which templates suit which collage width, in px.
	var BANDS = [
		{ from: 0, gap: 8, cuts: [ // phone
			'VLVVVVLVHVVQppVVQpplVVHpqVHppVVwlHppHppHVppVVpqqVkVHVplVppVVVVHVqpVppVHVpVpqVVpppVHppwkHptVlHpp',
			'VHQQVLVVHVVLqqVpVppHVVqpqVppVVVVHtplVHppHppVHppVHppVHqpVHppHppVVkVVHVVpppVVpppVwlVVHppVlVkHpplw',
			'VVVVLHVQLVQpVHqpVHVpVppVpVqVppHVVqVpppVVqppVVwVVHppVHppVwHppVVVHVVVppppVVqppHppHtplVkVVHppkVlll',
			'VVVHQQLVVLVwlVlHtpVVkVVVVHVppVqpHVVpVpqVVVppqpVVpVpVVpppplVHppVHpplVHppVHppVkVHVVppVppVqVppHqpw',
			'VVVVHVLQVQpHVVLqqVVpppVHppwVVHVppVppVkVVHVpqVppHptHVVpppVVpppVVHVVpppVpVqplVHppVVlVVlHppHqpVlwk',
			'VLVVHVQLVQpVVwkVHVpVpVppVpVVpqpVVllVHVVpppVVVppppwVVVkVHVVVVppVpVqppVppVVpVppVqVqpVVllHppHptHpq'
		] },
		{ from: 520, gap: 10, cuts: [ // tablet
			'VVVHVVVQQppHVLVVLqlVVpqVppHkpHplVVVVHVVHppVHppHpqlVVpppVHpHtqHplHVHVVpppVppwVpVppHVHpqwVppHHpkp',
			'VHVLLVQQVVHHqppHpkVHplVHqkVVHVVpppVHppVHppVVHqpHpplHVpVppVVlVwlHpqVHVHppwtVHHpppHVHppHVpqVppVpp',
			'VHVQQVLLVHpVwwVHHqppVVHHpppVVHVHpqVHppHppVppHlpVVHHptqVHpkHpHppVHVHppVlHVppVqpVqVplVHlpHHpppHpk',
			'VVHLQVVVVHVVVVVQpVppppVVpqpVHVLqVppVVwVVHpqHppklHlpHVwHkptHpHppHVHVppVpqHppVppHVVVHpplHpqlVpVpp',
			'VVVVHLLHQHQpHVVppVppVwVHppVHqplHHkppVVVHpHppVHHptpHVpVpVVVVppVpppqVlVVVHqpHppVHpplVwHqkHHpqpHpl',
			'VVVHLQVVHVVQpVqVVVpppVppVVLHqpVHppVVlVwlVlVHppHppHHpppHpHpqVVHHkppHtVHqpwHkHppHVVHqplHppVVppVpp'
		] },
		{ from: 900, gap: 14, cuts: [ // laptop
			'VHHQLHQLVVVHVVHHqpkHlpHpHppVVpppHVVkHpqHppVHqpHVppVppVHpHHptqHHpHHppppHVHVVqppVVlVHppwwHplVVplp',
			'VHHQLHLQVHVVHppHVpVppVVpppVkpVVHplVHlpHVlVHqpHppVVqppHHVppVqpVppHVVHppwVVHptHpqwVVHpqHVlpVppHkp',
			'VHHLQHLQVHHVqqVHqpHppVppHVVVHpHplVHpHpkHHHtVppVppVppHlkVVHqVwwHpHHpppVHHpqpHllVVppVVVpVpVppVppp',
			'VHHLQHQLVVHVVHpHpkVHllHHVVHppVlHpplVpVtqVpVVpqpHqHpHppVVVpVpVppppVHwwHHkqpHHVpVppVHqpHVppVppVpp',
			'VHHQQHLLVVVHpHpHplVHpHqpVVVHpHppHHqplHlHpHppHVpVtpVHpHpkVHVwkpHpHplHHppHppHVHVppVpqHqpVVwHqpHpp',
			'VHHLLHQQVVHqHpHpHppVHHlpHppVHVwwHqpVHlHppVHVHppHpHppVppVVHHlqpHpHHpHpppVHVkpVHqpHplHHpHtpqHkHpp'
		] },
		{ from: 1350, gap: 17, cuts: [ // large
			'VVVHHVLLHQQpHVVHHqqpHklHVlVwHqpVppVHVppHVppVppVHVHppHpqVppwHVpVppHHVkHVpptVVHppllVpVppHHpqHpHpp',
			'VVVHVLLHHQQpHVppHVlqVHHpptHpkVHpHqVHllwHpHHpppVHHHVVHppHppHppVHpqVHppwVVppqVppHVHpplVHHqppHpHpk',
			'VVVVHVLLHQHQpVHHHkHpHppppHHpHpqHlpHHHpppHptHVVllqHHVVHqpwVwHppVVpppVppHVVpppHVppVHqlVHpHpqHHppk',
			'VHHVHQQHHpppVLHtpVLqVHVpVpVppVHVppVHHpplHpHHpqpHVHqHpkHVwHpppVppHHVVplqVwVHVppVpplHVqVpVppVkVlp',
			'VVHHQHLQLVHVtpHVHpHppHVllpVppVHHHkpppHHVpVqpHVHpVpqHppVqpVpVppVVHVppHVVHppklVHqpHppHwwHHqlHHppp',
			'HVHLLVVHVqpVppVHplVHVpVpqVHpqVwHVqpVppHpHppHkpVHHQQqVVHppVVHpHppHHpppVHplVwHVppVkpHVlVlHptVpVpp'
		] },
		{ from: 1950, gap: 20, cuts: [ // huge
			'VHVQpHVQpHVLqHVVLklVHpkHqpVHHpHppHHpppHVVwHplHVVHpplHppVpVppVHVHpVwHppHHqppVplHHHtVqpVHppHpqVpp',
			'VHVHLHLQHVQpHppHVtpHVqpVppVHVHpVlkVHqHppwVHVplVHpHpqHHpppHpHHlppHVHHpqpHpVwkHHVVpppVVHqplHppVpp',
			'VHHHLQQHLpHVVHVptVVHpHpqHplHpkVHpVwwVHpHlpHHqHpppHHppqVHHpppVVHHpqpVHqlHHpppHVVHlpHpHppHkpVVppp',
			'VVVHHLQHQHLHppHVHHpplHHtqpVHpHlpVHpHpkHwwVHHHqpHpppHHpHpHpHqppVVHpHpHHpHpppHHHlpHlqpHHpHkHHpppq',
			'VHHHHVLLQQqpVVHHHVppVHpqwVwHppVppVHHHHkppHpHpppVVHHlHqlHlpHHpHHpHppHpptHpHHqpHpHlHppHHkHHHpppqp',
			'VVVHHHVHQLHLqVQpVpqHppVHHHVpqVlqHVppVlpVHppHtpHHHVwwpHHpHppppHHpHHHHpppplpVHpHHHpppHkpHHkHlHppq'
		] }
	];

	var SOFT = 600;  // photos narrower than this (px in the file) are low resolution...
	var SHARP = 480; // ...so they only go in places up to about this wide on screen

	function shape(photo) {
		var a = photo.getAttribute('width') / photo.getAttribute('height');
		var s = a < 0.5 ? 't' : a < 0.7 ? 'p' : a < 1 ? 'q' : a < 1.4 ? 'k' : a < 2 ? 'l' : 'w';
		return 'lead' in photo.dataset ? s.toUpperCase() : s;
	}

	function shuffle(list) {
		for (var i = list.length - 1; i > 0; i--) {
			var j = Math.floor(Math.random() * (i + 1)), x = list[i];
			list[i] = list[j];
			list[j] = x;
		}
		return list;
	}

	// A template as a tree, each photo place numbered in the order it is written.
	function parse(text) {
		var at = 0, n = 0;
		return (function next() {
			var c = text[at++];
			return c === 'H' || c === 'V' ? { cut: c, a: next(), b: next() } : { shape: c, i: n++ };
		})();
	}

	// height = m * width + c for every part, given the height / width of the photo in each place.
	function measure(t, ratio, gap) {
		if (!t.cut) { t.m = ratio(t); t.c = 0; return; }
		measure(t.a, ratio, gap);
		measure(t.b, ratio, gap);
		if (t.cut === 'V') { t.m = t.a.m + t.b.m; t.c = t.a.c + t.b.c + gap; return; }
		t.m = 1 / (1 / t.a.m + 1 / t.b.m);
		t.c = (t.a.c / t.a.m + t.b.c / t.b.m - gap) * t.m;
	}

	function boxes(t, x, y, w, gap, out) {
		var h = t.m * w + t.c;
		if (!t.cut) out[t.i] = { shape: t.shape, x: x, y: y, w: w, h: h };
		else if (t.cut === 'V') {
			boxes(t.a, x, y, w, gap, out);
			boxes(t.b, x, y + t.a.m * w + t.a.c + gap, w, gap, out);
		} else {
			var left = (h - t.a.c) / t.a.m;
			boxes(t.a, x, y, left, gap, out);
			boxes(t.b, x + left + gap, y, w - left - gap, gap, out);
		}
		return out;
	}

	var TYPICAL = { t: 2.7, p: 1.5, q: 1.333, k: 0.75, l: 0.667, w: 0.369, Q: 1.333, L: 0.667 };

	// Deal the photos out at random among the places of their own shape.
	function deal(photos, places) {
		var hand = [];
		Object.keys(TYPICAL).forEach(function(s) {
			var mine = photos.filter(function(p) { return shape(p) === s; });
			var spots = places.map(function(b, i) { return i; }).filter(function(i) { return places[i].shape === s; });
			var soft = mine.filter(function(p) { return p.getAttribute('width') < SOFT; });
			var rest = mine.filter(function(p) { return soft.indexOf(p) < 0; });
			spots.sort(function(i, j) { return places[i].w - places[j].w; });
			var fit = spots.filter(function(i) { return places[i].w <= SHARP; }).length;
			var narrow = shuffle(spots.slice(0, Math.max(fit, soft.length)));
			var others = shuffle(narrow.slice(soft.length).concat(spots.slice(narrow.length)));
			shuffle(soft).forEach(function(p, n) { hand[narrow[n]] = p; });
			shuffle(rest).forEach(function(p, n) { hand[others[n]] = p; });
		});
		return hand;
	}

	// Pairs of places that share an edge.
	function neighbours(places, gap) {
		var pairs = [], g = gap + 1;
		places.forEach(function(a, i) {
			places.slice(0, i).forEach(function(b, j) {
				if (a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g) pairs.push([i, j]);
			});
		});
		return pairs;
	}

	// A template and a deal for one band. Of many deals, the one with the fewest similar photos
	// (same data-kind) side by side is kept.
	function pick(band, photos, width) {
		var fits = band.cuts.map(parse);
		var tree = fits[Math.floor(Math.random() * fits.length)];
		measure(tree, function(t) { return TYPICAL[t.shape]; }, band.gap);
		var places = boxes(tree, 0, 0, width, band.gap, []);
		var pairs = neighbours(places, band.gap), best = null, least = Infinity;
		for (var n = 0; n < 60 && least > 0; n++) {
			var hand = deal(photos, places);
			var alike = pairs.filter(function(p) {
				var kind = hand[p[0]].dataset.kind;
				return kind && kind === hand[p[1]].dataset.kind;
			}).length;
			if (alike < least) { least = alike; best = hand; }
		}
		return { tree: tree, hand: best };
	}

	var picks = {}; // one per band, so resizing back and forth doesn't reshuffle
	var shown = null;

	return {
		arrange: function(collage) {
			var width = collage.clientWidth;
			if (!width) return;
			var photos = Array.prototype.slice.call(collage.querySelectorAll('img'));
			var band = BANDS.filter(function(b) { return width >= b.from; }).pop();
			var got = picks[band.from] || (picks[band.from] = pick(band, photos, width));
			measure(got.tree, function(t) {
				return got.hand[t.i].getAttribute('height') / got.hand[t.i].getAttribute('width');
			}, band.gap);
			var places = boxes(got.tree, 0, 0, width, band.gap, []);
			places.forEach(function(b, i) {
				var s = got.hand[i].style;
				s.left = b.x + 'px';
				s.top = b.y + 'px';
				s.width = b.w + 'px';
				s.height = b.h + 'px';
			});
			collage.style.height = got.tree.m * width + got.tree.c + 'px';
			if (shown === got) return;
			shown = got;
			// Keep the page's own order the same as what is seen, for screen readers.
			places.map(function(b, i) { return i; }).sort(function(i, j) {
				return places[i].y - places[j].y || places[i].x - places[j].x;
			}).forEach(function(i) { collage.appendChild(got.hand[i]); });
		}
	};
})();
