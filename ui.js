// State shared by every tab, plus the helpers they all draw with.
let view;
let saveTimer;
let toastTimer;

const $ = (id) => document.getElementById(id);
const TABS = ["augments", "calculator"];

function items(parent, list) {
  list.forEach((item, i) => {
    if (i) parent.append(document.createTextNode(", "));
    const span = document.createElement("span");
    const known = view.ui.targets.find((e) => e.name === item.name);
    span.className = "fx-" + (known ? known.color : "");
    span.textContent = item.name;
    parent.append(span);
    if (item.suffix) parent.append(document.createTextNode(item.suffix));
  });
}

function signs(parent, list, sign, kind) {
  for (const item of list) {
    const line = document.createElement("div");
    const mark = document.createElement("b");
    mark.className = kind;
    mark.textContent = sign;
    line.append(mark, document.createTextNode(" "));
    items(line, [{ name: item.name, suffix: item.n > 1 ? " \u00d7" + item.n : "" }]);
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
    left: ["M10.5 3 5.5 8l5 5"],
    right: ["M5.5 3l5 5-5 5"],
    minus: ["M4 8h8"],
    plus: ["M8 4v8M4 8h8"],
    ge: ["M5.2 3.2L9.8 6.7L5.2 10.2", "M4.6 12.8h6.8"],
    eq: ["M4.6 5.9h6.8", "M4.6 10.1h6.8"],
    le: ["M10.8 3.2L6.2 6.7L10.8 10.2", "M4.6 12.8h6.8"],
    grip: ["M6 4.5h.01M10 4.5h.01M6 8h.01M10 8h.01M6 11.5h.01M10 11.5h.01"]
  }[name] || [];
  for (const d of paths) {
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  if (name === "grip") {
    svg.setAttribute("stroke-width", "2.2");
  }
  return svg;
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
  else if (part === "levels") paintLevels();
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

function sortValue(td) {
  const text = (td.textContent || "").trim();
  if (!text) return null;
  if (/^\d+(\s*,\s*\d+)+$/.test(text)) {
    const nums = text.split(",").map((part) => Number(part.trim()));
    return { seq: nums };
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
  if (an && bn) {
    if (a.num !== b.num) return a.num - b.num;
    return 0;
  }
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

function applySort(table) {
  if (!table || !table.tHead || !table.tBodies[0]) return;
  const state = sortState[table.id];
  const heads = [...table.tHead.rows[0].cells];
  heads.forEach((th, i) => {
    th.classList.add("sortable");
    if (state && state.index === i) th.dataset.dir = String(state.dir);
    else delete th.dataset.dir;
  });
  const body = table.tBodies[0];
  const rows = [...body.rows];
  rows.forEach((row, i) => {
    if (row.dataset.orig === undefined) row.dataset.orig = String(i);
  });
  const original = (a, b) => Number(a.dataset.orig) - Number(b.dataset.orig);
  const order = state
    ? (a, b) => {
        const av = sortValue(a.cells[state.index]);
        const bv = sortValue(b.cells[state.index]);
        if (av === null && bv === null) return original(a, b);
        if (av === null) return 1;
        if (bv === null) return -1;
        const cmp = compareValues(av, bv);
        return cmp ? cmp * state.dir : original(a, b);
      }
    : original;
  rows.sort(order);
  for (const row of rows) body.append(row);
}

function applyAllSorts() {
  for (const id of SORTABLE) applySort($(id));
}
