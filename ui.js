// State shared by every tab, plus the helpers they all draw with.
let view;
let saveTimer;
let pendingOp;
let toastTimer;

const $ = (id) => document.getElementById(id);
const TABS = Catalog.VARIANTS.map((row) => row.id);
const SUBS = Store.SUBS;

// The variant whose settings and inventory are on screen.
function currentVariant() {
  return Catalog.variant(view.ui.variant);
}

// A bonus icon: the game's own white sprite. One file per bonus serves every level.
function fxIcon(name) {
  const img = document.createElement("img");
  img.className = "fxicon";
  img.src = "icons/" + Catalog.icon(name) + ".png";
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  return img;
}

// The catalog row a stored name lands on, following an alias such as Fire Rate
// for Swing Speed, so marks follow the effect rather than the spelling.
function bonusRow(name) {
  return currentVariant().rowOf(name);
}

function bonusKey(name) {
  const row = bonusRow(name);
  return row ? row.name : name;
}

// Color follows the spelling on screen: a weapon augment still named Reload Speed
// keeps the weapon green, even though melee counts it as blue Special Ability
// Recharge. A skipped name is colored from the kind that owns it.
function bonusColor(name) {
  const variant = currentVariant();
  if (variant.byName[name]) return variant.byName[name].color;
  for (const other of variant.pool || []) {
    if (other.byName && other.byName[name]) return other.byName[name].color;
  }
  const row = variant.rowOf(name);
  return row ? row.color : "";
}

// One bonus as a chip: sprite, name in its color, level in its quality color.
// `bare` drops the level; `mark` is "plus" or "minus" to tint an imperfect entry.
function bonusName(parent, bonus, bare, mark) {
  const known = view.ui.targets.find((item) => item.name === bonusKey(bonus.name));
  // Input targets carry the merged label, e.g. "Swing Speed (Fire Rate)". Result
  // totals keep the melee name; a pooled augment keeps the name it was stored with.
  const label = bonus.label || bonus.name;
  const span = document.createElement("span");
  span.className = "fx-" + (bonusColor(bonus.name) || (known && known.color) || "");
  if (mark) span.classList.add("mark-" + mark);
  if (!bonus.level || bare) {
    // Flex, not inline: an inline image sits on the baseline and its height pushes
    // the name down the line.
    span.classList.add("fxline");
    span.append(fxIcon(bonus.name), document.createTextNode(label));
    parent.append(span);
    return;
  }
  span.classList.add("chip");
  span.dataset.q = String(Catalog.quality(bonus.level));
  span.append(fxIcon(bonus.name), document.createTextNode(label + " "));
  const level = document.createElement("i");
  level.textContent = Catalog.roman(bonus.level);
  span.append(level);
  parent.append(span);
  // How a combined total was reached, and any leftover the cap cut off. The
  // leftover arrives as an amount, so it is shown at the level that carries it.
  const notes = [];
  if (bonus.parts && bonus.parts.length > 1) {
    notes.push(bonus.parts.map((n) => Catalog.roman(n)).join("+"));
  }
  if (bonus.partial > 0) {
    const wasted = currentVariant().levelAt(bonus.name, bonus.partial);
    notes.push(Catalog.roman(wasted) + " wasted");
  }
  if (notes.length) {
    const remark = document.createElement("span");
    remark.className = "parts";
    remark.textContent = "(" + notes.join(", ") + ")";
    parent.append(remark);
  }
}

// One list of bonuses on a line, comma separated. The comma is its own element so
// a flex parent centres it with the chips rather than leaving it on the baseline.
function items(parent, list, bare, marks) {
  list.forEach((bonus, i) => {
    if (i) {
      const comma = document.createElement("span");
      comma.className = "comma";
      comma.textContent = ",";
      parent.append(comma);
    }
    // Incompatible entries stay visible, wrapped like an excluded augment's number.
    if (bonus.skipped) parent.append(document.createTextNode("("));
    bonusName(parent, bonus, bare, marks && marks.get(bonusKey(bonus.name)));
    if (bonus.skipped) parent.append(document.createTextNode(")"));
  });
}

// The same bonuses, one per line.
function bonusLines(parent, list) {
  for (const bonus of list) {
    const line = document.createElement("div");
    line.className = "entry";
    bonusName(line, bonus);
    parent.append(line);
  }
}

// The effects a set ends up with, one plain line each. Its own list, not a mirror
// of the bonuses: a bonus the set falls short of grants nothing.
function effects(parent, row) {
  const held = new Map();
  for (const bonus of row.plus) held.set(bonus.name, bonus);
  for (const bonus of row.wanted) held.set(bonus.name, bonus);
  const list = [...held.values()];
  list.sort((a, b) => currentVariant().order[a.name] - currentVariant().order[b.name]);
  for (const bonus of list) {
    const text = currentVariant().effect(bonus.name, bonus.level);
    const line = document.createElement("div");
    line.className = "entry";
    // `bare` drops the numeral: this column reports what the set does.
    bonusName(line, bonus, true);
    // Its own element, so the row's gap spaces it from the name.
    if (text) {
      const worth = document.createElement("span");
      worth.textContent = text;
      line.append(worth);
    }
    parent.append(line);
  }
  // Keep the cell's line height when a set grants nothing at all.
  if (!list.length) {
    const line = document.createElement("div");
    line.className = "entry blank";
    parent.append(line);
  }
}

// Every surplus and shortfall in catalog order, one signed line each.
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
    entry.append(mark);
    bonusName(entry, part.bonus);
    parent.append(entry);
  }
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
    // Chevrons for stepping through a list, which read as left and right.
    prev: ["M10 4L6 8l4 4"],
    next: ["M6 4l4 4-4 4"],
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

// A note held over something. It lives on the body rather than beside its anchor,
// so a block that scrolls its own table cannot clip it.
const hoverTip = document.createElement("div");
hoverTip.id = "hoverTip";
hoverTip.hidden = true;
document.body.append(hoverTip);

function showTip(text, anchor) {
  if (!text) return;
  hoverTip.textContent = text;
  hoverTip.hidden = false;
  const box = anchor.getBoundingClientRect();
  const own = hoverTip.getBoundingClientRect();
  const below = window.innerHeight - box.bottom > own.height + 8;
  const top = below ? box.bottom + 6 : box.top - own.height - 6;
  hoverTip.style.left = Math.max(4, Math.min(box.left, window.innerWidth - own.width - 4)) + "px";
  hoverTip.style.top = Math.max(4, top) + "px";
}

function hideTip() {
  hoverTip.hidden = true;
}

// The tip is fixed to the window, so it would be left behind by a scroll.
window.addEventListener("scroll", hideTip, { passive: true });

// The top row picks the variant; the panes follow it, so a tab only marks itself.
function showTab(name) {
  if (!TABS.includes(name)) name = TABS[0];
  for (const tab of TABS) {
    const label = tab[0].toUpperCase() + tab.slice(1);
    $("tabBtn" + label).setAttribute("aria-selected", tab === name ? "true" : "false");
  }
}

// The second row is shared by every variant.
function showSub(name) {
  if (!SUBS.includes(name)) name = "inventory";
  for (const sub of SUBS) {
    const label = sub[0].toUpperCase() + sub.slice(1);
    $("sub-" + sub).hidden = sub !== name;
    $("subBtn" + label).setAttribute("aria-selected", sub === name ? "true" : "false");
  }
}

// A link to a control elsewhere on the page.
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

// Typing waits for a pause, so a note costs one save rather than one per letter.
// The pending op is held so another action can flush it first.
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
  // Apply the waiting change first, so an action never undoes unsaved typing.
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

// Tables that render every row at once. The results table does not: it sorts its
// full data set before slicing a page.
const IN_PLACE_SORTS = ["augmentStatsTable"];

function sortValue(td) {
  // A cell may carry its own sort key as a list of numbers.
  if (td.dataset.sort) {
    try {
      return { seq: JSON.parse(td.dataset.sort) };
    } catch (err) {
      // Fall through to the text.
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

// Sort a list of rows by the active column. Ties keep the given order, which is
// the search ranking.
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

// Sort a whole table in place; only for tables that render every row.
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
