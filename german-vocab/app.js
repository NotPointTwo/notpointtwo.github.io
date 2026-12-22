const LIST_SIZE = 10;

const listEl = document.getElementById("word-list");
const newListBtn = document.getElementById("new-list");
const quizToggle = document.getElementById("quiz-mode");
const poolSizeEl = document.getElementById("pool-size");

const CASES = ["Nominative", "Accusative", "Dative", "Genitive"];
const GENDERS = { der: "masculine", die: "feminine", das: "neuter" };

// Definite articles by case: [masc, fem, neut, plural]
const DEF = [
  ["der", "die", "das", "die"],
  ["den", "die", "das", "die"],
  ["dem", "der", "dem", "den"],
  ["des", "der", "des", "der"],
];
const INDEF = [
  ["ein", "eine", "ein", "keine"],
  ["einen", "eine", "ein", "keine"],
  ["einem", "einer", "einem", "keinen"],
  ["eines", "einer", "eines", "keiner"],
];

// Adjective endings by case: [masc, fem, neut, plural]
const ADJ_ENDINGS = {
  weak: [
    ["e", "e", "e", "en"],
    ["en", "e", "e", "en"],
    ["en", "en", "en", "en"],
    ["en", "en", "en", "en"],
  ],
  mixed: [
    ["er", "e", "es", "en"],
    ["en", "e", "es", "en"],
    ["en", "en", "en", "en"],
    ["en", "en", "en", "en"],
  ],
  strong: [
    ["er", "e", "es", "e"],
    ["en", "e", "es", "e"],
    ["em", "er", "em", "en"],
    ["en", "er", "en", "er"],
  ],
};

// Pick n distinct random items (partial Fisher–Yates shuffle).
function sample(arr, n) {
  const copy = arr.slice();
  for (let i = 0; i < n; i++) {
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

// Build a case table. columns: header labels; rows: 4 arrays of cell strings.
function caseTable(columns, rows) {
  const table = el("table", "case-table");
  const head = table.createTHead().insertRow();
  head.appendChild(el("th"));
  columns.forEach((c) => head.appendChild(el("th", "", c)));
  const body = table.createTBody();
  rows.forEach((cells, i) => {
    const tr = body.insertRow();
    tr.appendChild(el("th", "", CASES[i]));
    cells.forEach((c) => tr.appendChild(el("td", "", c)));
  });
  return table;
}

// Dative plural adds -n unless the plural already ends in -n or -s.
function dativePlural(pl) {
  return /[ns]$/.test(pl) ? pl : pl + "n";
}

function nounForms(word, plural, meta = {}) {
  const [article, noun] = word.split(" ");
  const g = { der: 0, die: 1, das: 2 }[article];
  const columns = [];
  const cols = [];

  if (meta.pluralOnly) {
    columns.push("Plural");
    cols.push([noun, noun, dativePlural(noun), noun]);
  } else {
    const sg = [noun, meta.acc || noun, meta.dat || noun, meta.gen || noun];
    columns.push("Singular");
    cols.push(sg);
    if (plural) {
      const pl = plural.split(" ")[1];
      columns.push("Plural");
      cols.push([pl, pl, dativePlural(pl), pl]);
    }
  }

  const rows = CASES.map((_, c) =>
    cols.map((col, k) => {
      const isPlural = columns[k] === "Plural";
      return `${DEF[c][isPlural ? 3 : g]} ${col[c]}`;
    })
  );

  const wrap = el("div");
  wrap.appendChild(caseTable(columns, rows));
  if (!plural && !meta.pluralOnly) wrap.appendChild(el("p", "note", "No plural in everyday use."));
  return wrap;
}

function verbForms(infinitive, meta) {
  const aux = meta.aux === "sein" ? "ist" : "hat";
  const dl = el("dl", "verb-forms");
  const rows = [
    ["Infinitive", infinitive],
    ["Present participle (Partizip I)", infinitive + "d"],
    ["Past participle (Partizip II)", meta.p2],
    ["Auxiliary", meta.aux],
    ["Perfect", `er/sie ${aux} … ${meta.p2}`],
  ];
  rows.forEach(([k, v]) => {
    dl.appendChild(el("dt", "", k));
    dl.appendChild(el("dd", "", v));
  });
  return dl;
}

function adjectiveStem(adj) {
  if (adj.endsWith("euer")) return adj.slice(0, -4) + "eur"; // teuer → teure
  if (adj.endsWith("e")) return adj.slice(0, -1);            // müde → müden
  return adj;
}

function adjectiveForms(adj) {
  const stem = adjectiveStem(adj);
  const columns = ["Masc.", "Fem.", "Neut.", "Plural"];
  const variants = {
    weak: { label: "after der/die/das", articles: DEF },
    mixed: { label: "after ein/kein", articles: INDEF },
    strong: { label: "no article", articles: null },
  };

  const wrap = el("div");
  const tabs = el("div", "seg");
  const holder = el("div");

  const show = (key) => {
    tabs.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.k === key));
    const { articles } = variants[key];
    const rows = ADJ_ENDINGS[key].map((ends, c) =>
      ends.map((end, g) => (articles ? articles[c][g] + " " : "") + stem + end)
    );
    holder.replaceChildren(caseTable(columns, rows));
  };

  Object.entries(variants).forEach(([key, { label }]) => {
    const b = el("button", "", label);
    b.type = "button";
    b.dataset.k = key;
    b.addEventListener("click", () => show(key));
    tabs.appendChild(b);
  });

  wrap.append(tabs, holder);
  show("weak");
  return wrap;
}

function formsPanel(word, plural, pos, meta) {
  let content;
  let title;
  if (pos === "noun") { content = nounForms(word, plural, meta); title = "Declension"; }
  else if (pos === "verb" && meta) { content = verbForms(word, meta); title = "Participles"; }
  else if (pos === "adjective") { content = adjectiveForms(word); title = "Declension"; }
  else return null;

  const details = el("details", "forms");
  const summary = el("summary", "", title);
  details.append(summary, content);
  // Opening the panel or using its buttons shouldn't toggle quiz reveal.
  details.addEventListener("click", (e) => e.stopPropagation());
  details.addEventListener("keydown", (e) => e.stopPropagation());
  return details;
}

function renderList() {
  listEl.innerHTML = "";
  sample(WORDS, LIST_SIZE).forEach(([word, plural, meaning, pos, meta], i) => {
    const li = el("li", "card");
    li.tabIndex = 0;
    li.style.setProperty("--i", i);

    const jp = el("div", "jp");
    const wordEl = el("span", "word", word);
    wordEl.lang = "de";
    let posLabel = pos;
    if (pos === "noun") {
      const article = word.split(" ")[0];
      if (meta && meta.pluralOnly) {
        posLabel = "noun · plural only";
        wordEl.classList.add("g-pl");
      } else {
        posLabel = `noun · ${GENDERS[article]}`;
        wordEl.classList.add(`g-${article}`);
      }
    }
    jp.appendChild(wordEl);
    if (plural) jp.appendChild(el("span", "reading hideable", `pl. ${plural}`));

    const en = el("div", "en hideable");
    en.append(el("span", "meaning", meaning), el("span", "pos", posLabel));

    li.append(jp, en);
    const panel = formsPanel(word, plural, pos, meta);
    if (panel) li.appendChild(panel);

    const reveal = () => li.classList.toggle("revealed");
    li.addEventListener("click", reveal);
    li.addEventListener("keydown", (e) => {
      if (e.target !== li) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); reveal(); }
    });

    listEl.appendChild(li);
  });
}

quizToggle.addEventListener("change", () => {
  document.body.classList.toggle("quiz", quizToggle.checked);
  listEl.querySelectorAll(".revealed").forEach((n) => n.classList.remove("revealed"));
  listEl.querySelectorAll("details[open]").forEach((d) => (d.open = false));
});

newListBtn.addEventListener("click", renderList);

poolSizeEl.textContent = `Drawing from ${WORDS.length} common words (CEFR A1–A2 level)`;
renderList();
