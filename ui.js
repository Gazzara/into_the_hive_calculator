// State shared by every tab, plus the helpers they all draw with.
let view;
let saveTimer;
let pendingOp;
let toastTimer;

const $ = (id) => document.getElementById(id);
const TABS = Catalog.VARIANTS.map((row) => row.id);
const SUBS = Store.SUBS;

// The variant whose settings and inventory are on screen. Everything that reads
// catalog data goes through this, so five bonus lists can share one page.
function currentVariant() {
  return Catalog.variant(view.ui.variant);
}

// One bonus at a level, drawn as a chip: the name in the bonus's own color and
// the level in its quality color. A bonus without a level is just the name.
// `bare` drops the level, for the columns that report what a set totals rather
// than what each augment holds.
function bonusName(parent, bonus, bare) {
  const known = view.ui.targets.find((row) => row.name === bonus.name);
  const span = document.createElement("span");
  span.className = "fx-" + (known ? known.color : "");
  if (!bonus.level || bare) {
    span.textContent = bonus.name;
    parent.append(span);
    return;
  }
  span.classList.add("chip");
  span.dataset.q = String(Catalog.quality(bonus.level));
  span.append(document.createTextNode(bonus.name + " "));
  const level = document.createElement("i");
  level.textContent = Catalog.roman(bonus.level);
  span.append(level);
  parent.append(span);
  // How a combined total was reached: the levels that built it and, when the
  // ceiling cut one short, how much was left over. A level entirely above the
  // ceiling is simply wasted, so it gets no remark of its own.
  const notes = [];
  if (bonus.parts && bonus.parts.length > 1) {
    notes.push(bonus.parts.map((n) => Catalog.roman(n)).join("+"));
  }
  if (bonus.partial > 0) notes.push(Catalog.roman(bonus.partial) + " wasted");
  if (notes.length) {
    const remark = document.createElement("span");
    remark.className = "parts";
    remark.textContent = " (" + notes.join(", ") + ")";
    parent.append(remark);
  }
}

function items(parent, list, bare) {
  list.forEach((bonus, i) => {
    if (i) parent.append(document.createTextNode(", "));
    bonusName(parent, bonus, bare);
  });
}

// The same bonuses, one per line, so each line reads across from the effect
// beside it.
function bonusLines(parent, list) {
  for (const bonus of list) {
    const line = document.createElement("div");
    line.className = "entry";
    bonusName(line, bonus);
    parent.append(line);
  }
}

// One effect entry: the bonus name and what it is worth. A shortfall is not held,
// so it is named but not priced, which would claim a bonus the set lacks.
function effectEntry(line, bonus, sign, held) {
  const text = held ? currentVariant().effect(bonus.name, bonus.level) : "";
  if (sign) line.append(document.createTextNode(sign + " "));
  // A held bonus leaves the level out, because the column beside it shows it; a
  // shortfall has no effect to carry, so it keeps the level saying how much is
  // missing.
  bonusName(line, bonus, held);
  if (text) line.append(document.createTextNode(" " + text));
  return !!text || !!sign;
}

// The effects of a list of bonuses, one line per entry so each line reads across
// from the bonus beside it. A shortfall holds nothing to price, so it keeps its
// place as an empty line rather than pulling everything below it out of step.
function effects(parent, list, signed) {
  for (const item of list) {
    const bonus = signed ? item.bonus : item;
    const held = !signed || item.kind !== "minus";
    const sign = signed ? (item.kind === "minus" ? "\u2212" : "+") : "";
    const line = document.createElement("div");
    line.className = "entry";
    if (!effectEntry(line, bonus, sign, held)) line.classList.add("blank");
    parent.append(line);
  }
}

// The signed totals: every bonus that is not answering a target, with the sign
// saying whether it is a surplus or a shortfall. A bonus sits on exactly one row,
// so no name appears twice. The list is returned so the effects column can
// restate the same entries in the same order, and it is drawn in the catalog's
// own order so a column of sets reads down the same bonus in the same place.
function totals(parent, row) {
  const parts = [];
  for (const bonus of row.plus) parts.push({ bonus, sign: "+", kind: "plus" });
  for (const bonus of row.minus) parts.push({ bonus, sign: "\u2212", kind: "minus" });
  parts.sort((a, b) => currentVariant().order[a.bonus.name] - currentVariant().order[b.bonus.name]);
  for (const part of parts) {
    const entry = document.createElement("div");
    entry.className = "entry";
    const mark = document.createElement("b");
    mark.className = part.kind;
    mark.textContent = part.sign;
    entry.append(mark, document.createTextNode(" "));
    bonusName(entry, part.bonus);
    parent.append(entry);
  }
  return parts;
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

// The top row picks the variant, and the panes below it belong to whichever
// variant is in view rather than to the row. So a tab only marks itself: there
// is no pane of its own to reveal.
function showTab(name) {
  if (!TABS.includes(name)) name = TABS[0];
  for (const tab of TABS) {
    const label = tab[0].toUpperCase() + tab.slice(1);
    $("tabBtn" + label).setAttribute("aria-selected", tab === name ? "true" : "false");
  }
}

// The second row of tabs is shared by every variant: the same three panes,
// drawn from whichever variant is in view. So the sub-tabs are named the same
// way as the top-level tabs, and one id convention covers both rows.
function showSub(name) {
  if (!SUBS.includes(name)) name = "inventory";
  for (const sub of SUBS) {
    const label = sub[0].toUpperCase() + sub.slice(1);
    $("sub-" + sub).hidden = sub !== name;
    $("subBtn" + label).setAttribute("aria-selected", sub === name ? "true" : "false");
  }
}

// A reference to a control elsewhere on the page, drawn as a link that takes the
// user there. Text that talks about a tab or a button is more useful when it can
// be followed, so it is a link rather than a name in quotes.
function goTo(parent, label, target) {
  const link = document.createElement("a");
  link.href = "#";
  link.className = "jump";
  link.textContent = label;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    target();
  });
  parent.append(link);
}

// A change that arrives with every keystroke waits for a pause, so typing a note
// costs one save rather than one per letter. The op is remembered as well as
// timed, because another action has to flush it first or lose the last keystrokes.
function later(op) {
  $("status").textContent = "Saving\u2026";
  clearTimeout(saveTimer);
  pendingOp = op;
  saveTimer = setTimeout(() => {
    const held = pendingOp;
    pendingOp = undefined;
    if (held) act(held, "results");
  }, 250);
}

function act(op, part) {
  clearTimeout(saveTimer);
  const held = pendingOp;
  pendingOp = undefined;
  // The waiting change is applied first, so an action never undoes typing that was
  // not saved yet. That also means the page must be redrawn even when the new
  // action alone would not need it, so a flush promotes a silent action.
  if (held) {
    Store.apply(held);
    if (part === "none") part = "results";
  }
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
  // A cell may carry its own sort key, for columns whose text is a composite of
  // several values. The key is a list of numbers that compares element by
  // element, so sets holding the same bonuses land next to each other.
  if (td.dataset.sort) {
    try {
      return { seq: JSON.parse(td.dataset.sort) };
    } catch (err) {
      // Fall through to the text, so a bad key cannot break sorting.
    }
  }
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
