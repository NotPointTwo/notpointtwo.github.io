const $ = id => document.getElementById(id);
const video = $("video");

const DEFAULT_LENGTH = 6; // seconds selected when a longer video is added
const QUALITY = {
	high: { colors: 255, tolerance: 2, dither: 6 },
	balanced: { colors: 255, tolerance: 6, dither: 6 },
	small: { colors: 64, tolerance: 12, dither: 0 },
};

let clips = []; // { name, url, duration, width, height, start, end }
let current = null;
let job = null;
let gifUrl = null;

/* ---------- Video helpers ---------- */

function once(el, event, ms = 15000) {
	return new Promise((resolve, reject) => {
		const done = fn => arg => {
			clearTimeout(timer);
			el.removeEventListener(event, ok);
			el.removeEventListener("error", bad);
			fn(arg);
		};
		const ok = done(resolve);
		const bad = done(() => reject(new Error("The browser could not read this video.")));
		const timer = setTimeout(done(() => reject(new Error("The video took too long to respond."))), ms);
		el.addEventListener(event, ok);
		el.addEventListener("error", bad);
	});
}

async function openVideo(url) {
	const v = document.createElement("video");
	v.muted = true; v.playsInline = true; v.preload = "auto";
	const ready = once(v, "loadeddata");
	v.src = url;
	await ready;
	return v;
}

async function seek(v, time) {
	const ready = once(v, "seeked");
	v.currentTime = time;
	await ready;
}

/* ---------- Clips ---------- */

async function addFiles(files) {
	if (job) return;
	const failed = [];
	say("");
	for (const file of files) {
		const url = URL.createObjectURL(file);
		try {
			const v = await openVideo(url);
			// Browser-recorded WebM reports no length until it is seeked to the end.
			if (!isFinite(v.duration)) await seek(v, 1e9);
			const duration = isFinite(v.duration) ? v.duration : v.currentTime;
			if (!v.videoWidth || !duration) throw new Error("no picture");
			clips.push({
				name: file.name, url, duration, width: v.videoWidth, height: v.videoHeight,
				start: 0, end: Math.min(duration, DEFAULT_LENGTH),
			});
			v.removeAttribute("src"); v.load();
			select(clips[clips.length - 1]);
		} catch {
			URL.revokeObjectURL(url);
			failed.push(file.name);
		}
	}
	if (failed.length) say(`This browser can't open ${failed.join(", ")}. MP4 (H.264) and WebM work in most browsers.`);
}

function select(clip) {
	current = clip;
	video.pause();
	$("editor").hidden = !clip;
	$("drop").hidden = !!clip;
	if (!clip) { video.removeAttribute("src"); video.load(); $("result").hidden = true; return; }
	video.src = clip.url;
	video.currentTime = clip.start;
	$("start").max = $("end").max = clip.duration;
	$("start").value = clip.start;
	$("end").value = clip.end;
	render();
}

function removeClip(clip) {
	const at = clips.indexOf(clip);
	clips.splice(at, 1);
	URL.revokeObjectURL(clip.url);
	if (clip === current) select(clips[Math.min(at, clips.length - 1)] || null);
	else render();
}

/* ---------- Display ---------- */

function say(text) {
	$("message").textContent = text;
	$("message").hidden = !text;
}

function clock(s) {
	const tenths = Math.round(s * 10);
	return `${Math.floor(tenths / 600)}:${(tenths % 600 / 10).toFixed(1).padStart(4, "0")}`;
}

function plan() {
	const first = clips[0];
	const fps = +$("fps").value, speed = +$("speed").value;
	const wanted = +$("width").value || first.width;
	const width = Math.min(wanted, first.width);
	const height = Math.max(1, Math.round(width * first.height / first.width));
	const shots = [];
	for (const clip of clips) {
		const count = Math.max(1, Math.round((clip.end - clip.start) / speed * fps));
		for (let i = 0; i < count; i++) shots.push({ clip, time: clip.start + i * speed / fps });
	}
	return { width, height, fps, shots };
}

function render() {
	if (!current) return;
	const pct = t => `${t / current.duration * 100}%`;
	$("span").style.left = pct(current.start);
	$("span").style.width = pct(current.end - current.start);
	$("times").textContent = `${clock(current.start)} to ${clock(current.end)} of ${clock(current.duration)}`;

	$("clips").replaceChildren(...clips.map((clip, i) => {
		const li = document.createElement("li");
		const button = (text, label, className, action) => {
			const b = document.createElement("button");
			b.type = "button"; b.textContent = text; b.className = className;
			b.title = label; b.setAttribute("aria-label", label);
			b.disabled = !!job;
			b.onclick = action;
			return b;
		};
		const name = button(clip.name, `Edit ${clip.name}`, "name", () => select(clip));
		name.setAttribute("aria-current", clip === current);
		const length = document.createElement("span");
		length.className = "length";
		length.textContent = clock(clip.end - clip.start);
		const up = button("↑", `Move ${clip.name} earlier`, "icon", () => {
			[clips[i - 1], clips[i]] = [clips[i], clips[i - 1]];
			render();
		});
		up.disabled ||= i === 0;
		li.append(name, length, up, button("×", `Remove ${clip.name}`, "icon", () => removeClip(clip)));
		return li;
	}));

	const { width, height, fps, shots } = plan();
	$("summary").textContent = `${width} × ${height}, ${shots.length} frames, ${(shots.length / fps).toFixed(1)} s`;
}

function setBusy(busy) {
	$("make").hidden = busy;
	$("working").hidden = !busy;
	for (const el of document.querySelectorAll("#settings select, #settings input, .track input, #add")) el.disabled = busy;
	render();
}

/* ---------- Conversion ---------- */

async function makeGif() {
	const { width, height, fps, shots } = plan();
	const mine = job = { cancelled: false };
	say("");
	video.pause();
	$("result").hidden = true;
	setBusy(true);

	const canvas = document.createElement("canvas");
	canvas.width = width; canvas.height = height;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	ctx.imageSmoothingQuality = "high";
	const encoder = new GifEncoder({ width, height, loop: $("loop").checked, ...QUALITY[$("quality").value] });

	let source = null, opened = null;
	try {
		let pending = Promise.resolve();
		for (let i = 0; i < shots.length; i++) {
			const { clip, time } = shots[i];
			$("progress").value = i / shots.length;
			$("status").textContent = `Frame ${i + 1} of ${shots.length}`;
			if (opened !== clip) { source = await openVideo(clip.url); opened = clip; }
			await seek(source, Math.min(time + 0.001, clip.duration));
			if (mine.cancelled) return;

			// Clips of another shape are fitted inside the first clip's frame.
			const scale = Math.min(width / clip.width, height / clip.height);
			const w = Math.round(clip.width * scale), h = Math.round(clip.height * scale);
			ctx.fillStyle = "#000";
			ctx.fillRect(0, 0, width, height);
			ctx.drawImage(source, Math.round((width - w) / 2), Math.round((height - h) / 2), w, h);
			const image = ctx.getImageData(0, 0, width, height);

			await pending; // encode one frame while the next is being fetched
			// Delays are whole hundredths, so carry the rounding across frames.
			const delay = Math.round((i + 1) * 100 / fps) - Math.round(i * 100 / fps);
			pending = encoder.frame(image, delay);
			pending.catch(() => {});
		}
		await pending;
		const blob = await encoder.finish();
		if (!mine.cancelled) showResult(blob, width, height);
	} catch (error) {
		if (!mine.cancelled) say(`The GIF wasn't made. ${error.message}`);
	} finally {
		encoder.close();
		job = null;
		setBusy(false);
	}
}

function showResult(blob, width, height) {
	if (gifUrl) URL.revokeObjectURL(gifUrl);
	gifUrl = URL.createObjectURL(blob);
	const size = blob.size < 1e6 ? `${Math.ceil(blob.size / 1e3)} KB` : `${(blob.size / 1e6).toFixed(1)} MB`;
	$("gif").src = gifUrl;
	$("gif").width = width; $("gif").height = height;
	$("info").textContent = `${width} × ${height}, ${size}`;
	$("save").href = gifUrl;
	$("save").download = clips[0].name.replace(/\.[^.]+$/, "") + ".gif";
	$("result").hidden = false;
	$("result").scrollIntoView({ block: "nearest", behavior: "smooth" });
}

/* ---------- Events ---------- */

$("drop").onclick = $("add").onclick = () => $("file").click();
$("file").onchange = e => { addFiles([...e.target.files]); e.target.value = ""; };

addEventListener("dragover", e => { e.preventDefault(); document.body.classList.add("dragging"); });
addEventListener("dragleave", e => { if (!e.relatedTarget) document.body.classList.remove("dragging"); });
addEventListener("drop", e => {
	e.preventDefault();
	document.body.classList.remove("dragging");
	addFiles([...e.dataTransfer.files]);
});

const MIN_LENGTH = 0.1;
$("start").oninput = e => {
	current.start = Math.max(0, Math.min(+e.target.value, current.end - MIN_LENGTH));
	e.target.value = current.start;
	video.pause();
	video.currentTime = current.start;
	render();
};
$("end").oninput = e => {
	current.end = Math.min(current.duration, Math.max(+e.target.value, current.start + MIN_LENGTH));
	e.target.value = current.end;
	video.pause();
	video.currentTime = current.end;
	render();
};

$("play").onclick = () => {
	if (!video.paused) return video.pause();
	if (video.currentTime < current.start || video.currentTime >= current.end - 0.05) video.currentTime = current.start;
	video.playbackRate = +$("speed").value;
	video.play().catch(() => {});
};
video.onplay = () => { $("play").textContent = "Pause"; tick(); };
video.onpause = () => { $("play").textContent = "Play"; };
video.ontimeupdate = moveHead;

function moveHead() {
	if (current) $("head").style.left = `${Math.min(1, video.currentTime / current.duration) * 100}%`;
}
function tick() {
	if (video.paused || !current) return;
	if (video.currentTime >= current.end) video.currentTime = current.start;
	moveHead();
	requestAnimationFrame(tick);
}
video.onended = () => { if (current) { video.currentTime = current.start; video.play().catch(() => {}); } };

$("settings").onchange = () => { video.playbackRate = +$("speed").value; render(); };
$("settings").onsubmit = e => { e.preventDefault(); if (!job) makeGif(); };
$("cancel").onclick = () => { if (job) job.cancelled = true; };
