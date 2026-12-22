/* GIF89a encoder. Runs in a worker built from this function's source, so the
   page also works when index.html is opened straight from disk.

   Frames arrive one at a time and are never all held in memory. Each frame
   stores only pixels that changed visibly, with a palette built from them. */
function gifWorker() {
	const CLEAR = 256, EOI = 257, HOLE = 255; // HOLE: palette slot for "unchanged"
	const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

	let W, H, colors, tolerance, dither;
	let parts, shown, control;
	const table = new Uint16Array(4096 * 256);

	const u16 = n => [n & 255, n >> 8];

	function begin(o) {
		W = o.width; H = o.height;
		colors = o.colors; tolerance = o.tolerance; dither = o.dither;
		shown = null; control = null;
		parts = [new Uint8Array([
			71, 73, 70, 56, 57, 97, ...u16(W), ...u16(H), 0x70, 0, 0,
			...(o.loop ? [0x21, 0xff, 11, ...[..."NETSCAPE2.0"].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0] : []),
		])];
	}

	// Variance-based median cut over a 15-bit histogram.
	function buildPalette(px, changed) {
		const n = new Float64Array(32768), sums = [0, 1, 2].map(() => new Float64Array(32768));
		for (let i = 0, p = 0; i < changed.length; i++, p += 4) {
			if (!changed[i]) continue;
			const b = (px[p] >> 3) << 10 | (px[p + 1] >> 3) << 5 | px[p + 2] >> 3;
			n[b]++; sums[0][b] += px[p]; sums[1][b] += px[p + 1]; sums[2][b] += px[p + 2];
		}
		const bins = [];
		for (let b = 0; b < 32768; b++) if (n[b]) bins.push(b);

		const measure = list => {
			let count = 0;
			const s = [0, 0, 0], sq = [0, 0, 0];
			for (const b of list) {
				count += n[b];
				for (let c = 0; c < 3; c++) { s[c] += sums[c][b]; sq[c] += sums[c][b] ** 2 / n[b]; }
			}
			const mean = s.map(v => v / count);
			const spread = sq.map((v, c) => v - s[c] * mean[c]);
			const axis = spread.indexOf(Math.max(...spread));
			return { list, mean, axis, score: list.length > 1 ? spread[axis] : 0 };
		};
		const boxes = [measure(bins)];
		while (boxes.length < colors) {
			let k = 0;
			for (let i = 1; i < boxes.length; i++) if (boxes[i].score > boxes[k].score) k = i;
			const { list, mean, axis, score } = boxes[k];
			if (score < 1e-3) break;
			const low = [], high = [];
			for (const b of list) (sums[axis][b] / n[b] <= mean[axis] ? low : high).push(b);
			if (!low.length || !high.length) { boxes[k].score = 0; continue; }
			boxes[k] = measure(low);
			boxes.push(measure(high));
		}
		return boxes.map(b => b.mean.map(Math.round));
	}

	function lzw(idx) {
		let out = new Uint8Array(idx.length + 1024), len = 0;
		let bits = 0, held = 0, size = 9, next = 258, block = 0;
		const byte = v => {
			if (len + 2 > out.length) { const big = new Uint8Array(out.length * 2); big.set(out); out = big; }
			if (block === 0) out[len++] = 255; // length byte; the last one is fixed up below
			out[len++] = v;
			block = (block + 1) % 255;
		};
		const emit = code => {
			bits |= code << held; held += size;
			while (held >= 8) { byte(bits & 255); bits >>>= 8; held -= 8; }
		};
		table.fill(0);
		emit(CLEAR);
		let prefix = idx[0];
		for (let i = 1; i < idx.length; i++) {
			const key = prefix << 8 | idx[i], code = table[key];
			if (code) { prefix = code; continue; }
			emit(prefix);
			if (next === 4096) {
				emit(CLEAR); table.fill(0); next = 258; size = 9;
			} else {
				if (next >= 1 << size) size++;
				table[key] = next++;
			}
			prefix = idx[i];
		}
		emit(prefix);
		if (next >= 1 << size && size < 12) size++;
		emit(EOI);
		if (held) byte(bits & 255);
		if (block) out[len - block - 1] = block;
		return out.slice(0, len);
	}

	function addDelay(cs) {
		const total = Math.min(65535, control[4] + control[5] * 256 + cs);
		control[4] = total & 255; control[5] = total >> 8;
	}

	function frame(px, delay) {
		const count = W * H, changed = new Uint8Array(count);
		let x0 = W, y0 = H, x1 = -1, y1 = -1;
		if (!shown) {
			shown = new Uint8ClampedArray(px);
			changed.fill(1);
			x0 = y0 = 0; x1 = W - 1; y1 = H - 1;
		} else {
			for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
				const p = i * 4;
				if (Math.abs(px[p] - shown[p]) <= tolerance &&
					Math.abs(px[p + 1] - shown[p + 1]) <= tolerance &&
					Math.abs(px[p + 2] - shown[p + 2]) <= tolerance) continue;
				changed[i] = 1;
				shown[p] = px[p]; shown[p + 1] = px[p + 1]; shown[p + 2] = px[p + 2];
				if (x < x0) x0 = x; if (x > x1) x1 = x;
				if (y < y0) y0 = y; if (y > y1) y1 = y;
			}
			if (x1 < 0) return addDelay(delay); // nothing moved: hold the last frame longer
		}

		const palette = buildPalette(px, changed);
		const nearest = new Int16Array(1 << 18).fill(-1);
		const lookup = (r, g, b) => {
			const key = (r >> 2) << 12 | (g >> 2) << 6 | b >> 2;
			let best = nearest[key];
			if (best >= 0) return best;
			let least = Infinity;
			for (let i = 0; i < palette.length; i++) {
				const c = palette[i], dr = c[0] - r, dg = c[1] - g, db = c[2] - b;
				const d = 3 * dr * dr + 6 * dg * dg + db * db;
				if (d < least) { least = d; best = i; }
			}
			return nearest[key] = best;
		};
		const clamp = v => v < 0 ? 0 : v > 255 ? 255 : v;

		const w = x1 - x0 + 1, h = y1 - y0 + 1, idx = new Uint8Array(w * h);
		for (let y = y0, o = 0; y <= y1; y++) for (let x = x0; x <= x1; x++, o++) {
			const i = y * W + x, p = i * 4;
			if (!changed[i]) { idx[o] = HOLE; continue; }
			const d = dither ? Math.round((BAYER[(y & 3) << 2 | x & 3] - 7.5) * dither / 8) : 0;
			idx[o] = lookup(clamp(px[p] + d), clamp(px[p + 1] + d), clamp(px[p + 2] + d));
		}

		control = new Uint8Array([0x21, 0xf9, 4, 0x05, ...u16(delay), HOLE, 0]);
		const head = new Uint8Array(10 + 768 + 1);
		head.set([0x2c, ...u16(x0), ...u16(y0), ...u16(w), ...u16(h), 0x87]);
		palette.forEach((c, i) => head.set(c, 10 + i * 3));
		head[778] = 8;
		parts.push(control, head, lzw(idx), new Uint8Array(1));
	}

	onmessage = ({ data }) => {
		if (data.type === "begin") begin(data);
		else if (data.type === "frame") { frame(new Uint8ClampedArray(data.pixels), data.delay); postMessage({}); }
		else postMessage({ blob: new Blob([...parts, new Uint8Array([0x3b])], { type: "image/gif" }) });
	};
}

class GifEncoder {
	constructor(options) {
		const url = URL.createObjectURL(new Blob([`(${gifWorker})()`], { type: "text/javascript" }));
		this.worker = new Worker(url);
		URL.revokeObjectURL(url);
		this.worker.postMessage({ type: "begin", ...options });
	}
	#ask(message, transfer = []) {
		return new Promise((resolve, reject) => {
			this.worker.onmessage = e => resolve(e.data);
			this.worker.onerror = e => reject(new Error(e.message || "The GIF encoder stopped."));
			this.worker.postMessage(message, transfer);
		});
	}
	/** delay is in hundredths of a second. */
	frame(imageData, delay) {
		const pixels = imageData.data.buffer;
		return this.#ask({ type: "frame", pixels, delay }, [pixels]);
	}
	async finish() { return (await this.#ask({ type: "finish" })).blob; }
	close() { this.worker.terminate(); }
}
