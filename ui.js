// State shared by every tab, plus the helpers they all draw with.
let view;
let saveTimer;
let toastTimer;

const $ = (id) => document.getElementById(id);
const TABS = ["augments", "calculator"];

// One bonus name in its own color, e.g. "Damage" or "Damage ×2".
function bonusName(parent, bonus) {
  const known = view.ui.targets.find((row) => row.name === bonus.name);
  const span = document.createElement("span");
  span.className = "fx-" + (known ? known.color : "");
  span.textContent = bonus.name + (bonus.n > 1 ? " \u00d7" + bonus.n : "");
  parent.append(span);
}

function items(parent, list) {
  list.forEach((bonus, i) => {
    if (i) parent.append(document.createTextNode(", "));
    bonusName(parent, bonus);
  });
}

function signs(parent, list, sign, kind) {
  for (const bonus of list) {
    const line = document.createElement("div");
    const mark = document.createElement("b");
    mark.className = kind;
    mark.textContent = sign;
    line.append(mark, document.createTextNode(" "));
    bonusName(line, bonus);
    parent.append(line);
  }
}

function formatOrder(order) {
  return order.map((item) => {
    const n = typeof item === "object" ? item.n : item;
    const excluded = item && typeof item === "object" && item.excluded;
    return excluded ? "(" + n + ")" : String(n);
  }).join(" + ");
}

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const paths = {
    minus: ["M4 8h8"],
    plus: ["M8 4v8M4 8h8"],
    clear: ["M8 1a7 7 0 0 1 0 14a7 7 0 0 1 0-14", "M5 5l6 6M11 5l-6 6"],
    grip: ["M6 4.5h.01M10 4.5h.01M6 8h.01M10 8h.01M6 11.5h.01M10 11.5h.01"],
    spanner: ["M10.9 2.2a3.4 3.4 0 0 0-4.2 4.2l-4.4 4.4a1.2 1.2 0 0 0 0 1.7l1.2 1.2a1.2 1.2 0 0 0 1.7 0l4.4-4.4a3.4 3.4 0 0 0 4.2-4.2l-2 2-1.7-.4-.4-1.7z"]
  }[name] || [];
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  if (name === "grip") svg.setAttribute("stroke-width", "2.2");
  if (name === "clear") svg.setAttribute("stroke-width", "1");
  if (name === "spanner") svg.setAttribute("stroke-width", "1.4");
  return svg;
}

// A text box with its clear button, e.g. the note on an augment row.
function clearField(input, label) {
  const wrap = document.createElement("span");
  wrap.className = "field";
  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "clear";
  clear.setAttribute("aria-label", label);
  wrap.append(input, clear);
  clearOn(clear, input);
  return wrap;
}

// Give a clear button its icon and have it empty the box it sits in.
function clearOn(button, input) {
  button.append(icon("clear"));
  button.addEventListener("click", () => {
    input.value = "";
    input.dispatchEvent(new Event("input"));
    input.focus();
  });
}

function notify(text, isError) {
  const toast = $("toast");
  toast.textContent = text;
  toast.classList.toggle("error", !!isError);
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function showTab(name) {
  if (!TABS.includes(name)) name = "augments";
  for (const tab of TABS) {
    const label = tab[0].toUpperCase() + tab.slice(1);
    $("tab-" + tab).hidden = tab !== name;
    $("tabBtn" + label).setAttribute("aria-selected", tab === name ? "true" : "false");
  }
}

function later(op) {
  $("status").textContent = "Saving\u2026";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => act(op, "results"), 250);
}

function act(op, part) {
  clearTimeout(saveTimer);
  $("status").textContent = "Saving\u2026";
  const saved = Store.apply(op);
  view = Store.view();
  if (part === "all") paint();
  else if (part !== "none") {
    paintResults();
    paintAugmentStats();
    applySort($("augmentStatsTable"));
  }
  if (!saved) notify("Could not save", true);
  $("status").textContent = saved ? "Saved" : "Save failed";
}

const SORTABLE = ["augmentStatsTable", "resultsTable"];
const sortState = {};

// Tables whose rows are all in the DOM at once. The results table is not one of
// them: it renders a page at a time and sorts its full data set before slicing,
// so sorting it by its DOM rows would only reorder the visible page.
const IN_PLACE_SORTS = ["augmentStatsTable"];

function sortValue(td) {
  const text = (td.textContent || "").trim();
  if (!text) return null;
  if (/^\d+(\s*,\s*\d+)+$/.test(text)) {
    return { seq: text.split(",").map((part) => Number(part.trim())) };
  }
  if (/^[\d()+\s]+$/.test(text)) {
    const nums = [];
    const re = /\((\d+)\)|(\d+)/g;
    let hit;
    while ((hit = re.exec(text)) != null) nums.push(Number(hit[1] || hit[2]));
    if (nums.length) return { seq: nums };
  }
  const cleaned = text.replace(/[\u00d7+%\s]/g, "");
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) return { num: Number(cleaned), seq: [] };
  return { str: text.toLowerCase() };
}

function compareValues(a, b) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const an = "num" in a, bn = "num" in b;
  if (an && bn) return a.num - b.num;
  if (an) return -1;
  if (bn) return 1;
  if ("seq" in a && "seq" in b) {
    const len = Math.min(a.seq.length, b.seq.length);
    for (let i = 0; i < len; i++) {
      if (a.seq[i] !== b.seq[i]) return a.seq[i] - b.seq[i];
    }
    return a.seq.length - b.seq.length;
  }
  if ("seq" in a) return -1;
  if ("seq" in b) return 1;
  return a.str.localeCompare(b.str);
}

// Mark a table's headers with the sort arrow for the active column.
function paintSortMarks(table) {
  if (!table || !table.tHead) return;
  const state = sortState[table.id];
  [...table.tHead.rows[0].cells].forEach((th, i) => {
    th.classList.add("sortable");
    if (state && state.index === i) th.dataset.dir = String(state.dir);
    else delete th.dataset.dir;
  });
}

// Sort a list of rows by the table's active column, leaving the input alone.
// Rows fall back to the order they were given in whenever the column ties, so
// the ranking the search produced survives as the tie-break.
function sortRows(table, rows) {
  const state = sortState[table.id];
  const original = (a, b) => Number(a.dataset.orig) - Number(b.dataset.orig);
  if (!state) return rows.slice().sort(original);
  return rows.slice().sort((a, b) => {
    const av = sortValue(a.cells[state.index]);
    const bv = sortValue(b.cells[state.index]);
    if (av === null && bv === null) return original(a, b);
    if (av === null) return 1;
    if (bv === null) return -1;
    const cmp = compareValues(av, bv);
    return cmp ? cmp * state.dir : original(a, b);
  });
}

// Sort a whole table in place. Only used for tables that render every row, so
// the sort sees the full set rather than whatever page happens to be showing.
function applySort(table) {
  if (!table || !table.tHead || !table.tBodies[0]) return;
  paintSortMarks(table);
  const body = table.tBodies[0];
  const rows = [...body.rows];
  rows.forEach((row, i) => {
    if (row.dataset.orig === undefined) row.dataset.orig = String(i);
  });
  for (const row of sortRows(table, rows)) body.append(row);
}

function applyAllSorts() {
  for (const id of IN_PLACE_SORTS) applySort($(id));
}
