// No vocabulary ships with this page. The user imports a CSV, which is kept in
// this browser's localStorage and never leaves the device.
const LIST_SIZE = 10;
const STORAGE_KEY = "japanese-vocab:words";

const listEl = document.getElementById("word-list");
const newListBtn = document.getElementById("new-list");
const quizToggle = document.getElementById("quiz-mode");
const rangeSelect = document.getElementById("range");
const poolSizeEl = document.getElementById("pool-size");
const importEl = document.getElementById("import");
const controlsEl = document.getElementById("controls");
const footerEl = document.getElementById("footer");
const messageEl = document.getElementById("message");
const fileInput = document.getElementById("file");

// Each entry: [rank, word, reading, meaning, example, exampleReading, exampleMeaning]
let WORDS = [];

// Minimal CSV parser: quoted fields, doubled quotes, and any line ending.
function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.some((f) => f.trim())) rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") endRow();
    else field += c;
  }
  if (quoted) throw new Error("The file looks incomplete: a quote is never closed.");
  endRow();
  return rows;
}

function wordsFromCSV(text) {
  const [header, ...rows] = parseCSV(text.replace(/^\uFEFF/, ""));
  const names = (header || []).map((h) => h.trim().toLowerCase());
  if (!names.includes("word") || !names.includes("meaning")) {
    throw new Error('The first row needs column names including "word" and "meaning".');
  }
  const words = rows
    .map((row, i) => {
      const get = (name) => (row[names.indexOf(name)] || "").trim();
      return [Number(get("rank")) || i + 1, get("word"), get("reading"), get("meaning"),
        get("example"), get("example_reading"), get("example_meaning")];
    })
    .filter((w) => w[1] && w[3]);
  if (!words.length) throw new Error("No words were found in that file.");
  return words;
}

function loadWords() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

async function importFile(file) {
  messageEl.textContent = "";
  try {
    const words = wordsFromCSV(await file.text());
    localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
    WORDS = words;
    // Ask the browser not to evict the list when storage runs low.
    navigator.storage?.persist?.().catch(() => {});
    render();
  } catch (err) {
    messageEl.textContent = `Couldn't import that file. ${err.message}`;
  }
}

// Pick n distinct random items (partial Fisher–Yates shuffle).
function sample(arr, n) {
  const copy = arr.slice();
  for (let i = 0; i < Math.min(n, copy.length); i++) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function pool() {
  const limit = Number(rangeSelect.value);
  return limit ? WORDS.filter((w) => w[0] <= limit) : WORDS;
}

function renderList() {
  const words = pool();
  poolSizeEl.textContent = `Drawing from ${words.length} of ${WORDS.length} words, saved on this device`;
  listEl.innerHTML = "";

  sample(words, LIST_SIZE).forEach(([rank, word, reading, meaning, ex, exReading, exMeaning], i) => {
    const li = el("li", "card");
    li.tabIndex = 0;
    li.style.setProperty("--i", i);

    const jp = el("div", "jp");
    const wordEl = el("span", "word", word);
    wordEl.lang = "ja";
    jp.appendChild(wordEl);
    if (reading && reading !== word) {
      const r = el("span", "reading hideable", reading);
      r.lang = "ja";
      jp.appendChild(r);
    }

    const en = el("div", "en hideable");
    en.append(el("span", "meaning", meaning), el("span", "pos", `#${rank}`));

    li.append(jp, en);

    if (ex) {
      const exEl = el("div", "example");
      const s = el("p", "ex-jp", ex);
      s.lang = "ja";
      const r = el("p", "ex-en hideable", exReading);
      r.lang = "ja";
      exEl.append(s, r, el("p", "ex-en hideable", exMeaning));
      li.appendChild(exEl);
    }

    const reveal = () => li.classList.toggle("revealed");
    li.addEventListener("click", reveal);
    li.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); reveal(); }
    });

    listEl.appendChild(li);
  });
}

quizToggle.addEventListener("change", () => {
  document.body.classList.toggle("quiz", quizToggle.checked);
  listEl.querySelectorAll(".revealed").forEach((n) => n.classList.remove("revealed"));
});

function render() {
  const hasWords = WORDS.length > 0;
  importEl.hidden = hasWords;
  controlsEl.hidden = !hasWords;
  footerEl.hidden = !hasWords;
  if (hasWords) renderList();
  else listEl.innerHTML = "";
}

const chooseFile = () => fileInput.click();
document.getElementById("choose-file").addEventListener("click", chooseFile);
document.getElementById("replace").addEventListener("click", chooseFile);
fileInput.addEventListener("change", async () => {
  const [file] = fileInput.files;
  if (file) await importFile(file);
  fileInput.value = ""; // so choosing the same file again still fires "change"
});

document.getElementById("remove").addEventListener("click", () => {
  if (!confirm("Remove the word list from this device? Your CSV file is not affected.")) return;
  localStorage.removeItem(STORAGE_KEY);
  WORDS = [];
  render();
});

newListBtn.addEventListener("click", renderList);
rangeSelect.addEventListener("change", renderList);

WORDS = loadWords();
render();

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
