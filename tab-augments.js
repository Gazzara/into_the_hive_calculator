// Augment inventory and the per-bonus tally.
let dragFrom = null;

// What the inventory filter is set to, and the variant it was typed for.
let augFilter = "";
let augFilterVariant = null;

// A level answers to its numeral or its digit, so "Piercing III" and "Piercing 3"
// find the same row.
function augMatches(aug, i, query) {
  if (!query) return true;
  const variant = currentVariant();
  const phrases = [String(i + 1), aug.note || ""];
  for (const slot of aug.bonuses) {
    if (!slot) continue;
    const row = variant.rowOf(slot.name);
    const names = [slot.name];
    if (row) {
      names.push(row.name);
      if (row.label) names.push(row.label);
      if (row.also) names.push(...row.also);
    }
    for (const name of names) {
      phrases.push(name, name + " " + Catalog.roman(slot.level), name + " " + slot.level);
    }
  }
  return phrases.join(" ").toLowerCase().includes(query);
}

// A select of every bonus; the empty first option is the blank slot. Melee pools
// the weapon's traits too, but a shared trait is one row here as it is there.
// `value` may be another kind's spelling of a row, e.g. Fire Rate for Swing Speed.
function bonusSelect(value) {
  const sel = document.createElement("select");
  sel.className = "fx";
  sel.append(document.createElement("option"));
  for (const bonus of view.ui.targets) {
    const opt = document.createElement("option");
    // The value stays the row's own name; only what it reads is the label, so a
    // second name for the same effect shows beside the first.
    opt.value = bonus.name;
    opt.textContent = bonus.label || bonus.name;
    opt.className = "fx-" + bonus.color;
    sel.append(opt);
  }
  sel.value = aliasRow(value);
  paintSelectColor(sel);
  return sel;
}

// The row a stored name lands on. A weapon augment counted on melee keeps its own
// spelling, so Fire Rate is read as the Swing Speed row it counts towards.
function aliasRow(name) {
  if (!name) return "";
  const variant = currentVariant();
  const alias = variant.aliases && variant.aliases[name];
  return alias || name;
}

function paintSelectColor(sel) {
  const hit = view.ui.targets.find((bonus) => bonus.name === bonusKey(sel.value));
  sel.className = "fx" + (hit ? " fx-" + hit.color : "");
}

// What a level is worth, under the name the game gives that level.
function levelTip(name, level) {
  const effect = currentVariant().effect(name, level);
  const tier = Catalog.tier(level);
  return effect && tier ? tier + ": " + effect : effect;
}

// One bonus entry on an augment row: the bonus and its level as one control.
function slotPicker(aug, i, slot, held) {
  const group = document.createElement("span");
  group.className = "joined slot";

  const sel = bonusSelect(held ? held.name : "");
  // A native option cannot carry an image, so the sprite sits over the box's own
  // left edge and the text is padded clear of it.
  const mark = fxIcon(sel.value);
  const level = document.createElement("select");
  level.className = "level";
  level.setAttribute("aria-label", "Level for augment " + (i + 1) + ", bonus entry " + (slot + 1));

  // Kept here so changing the bonus can carry the level over.
  let current = held ? held.level : 0;

  const paint = () => {
    const top = currentVariant().tops[sel.value] || 0;
    level.innerHTML = "";
    for (let n = 1; n <= top; n++) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = Catalog.roman(n);
      opt.dataset.q = String(Catalog.quality(n));
      level.append(opt);
    }
    current = Math.min(current, top) || top;
    level.value = String(current);
    level.disabled = !top;
    level.title = top ? levelTip(sel.value, current) : "";
    // The sprite is white whatever the level; the chip behind it and the numeral
    // carry the quality. A blank slot has no bonus to picture, and the fallback
    // sprite would read as a broken image, so it is left out until one is picked.
    mark.src = "icons/" + Catalog.icon(sel.value) + ".png";
    mark.hidden = !sel.value;
    // The whole pair takes the level's quality.
    if (top) {
      group.dataset.q = String(Catalog.quality(current));
      level.dataset.q = String(Catalog.quality(current));
    } else {
      delete group.dataset.q;
      delete level.dataset.q;
    }
    group.classList.toggle("wide", !top);
  };

  sel.addEventListener("change", () => {
    paintSelectColor(sel);
    paint();
    act({ op: "aug", i, field: "bonus", slot, value: sel.value, level: current }, "results");
  });
  level.addEventListener("change", () => {
    current = Number(level.value);
    level.title = levelTip(sel.value, current);
    level.dataset.q = String(Catalog.quality(current));
    group.dataset.q = String(Catalog.quality(current));
    act({ op: "aug", i, field: "level", slot, level: current }, "results");
  });

  paint();
  group.append(mark, sel, level);
  return group;
}

function paintAugments() {
  const body = $("augments");
  body.innerHTML = "";
  if (augFilterVariant !== view.ui.variant) {
    augFilter = "";
    augFilterVariant = view.ui.variant;
    $("augFilter").value = "";
  }
  // A filtered list keeps each row's own number, so the insert gaps still land in
  // the right place; dragging cannot, since a drop cannot tell which hidden row it
  // fell between.
  const filtering = !!augFilter;
  let shown = 0;
  view.data.augments.forEach((aug, i) => {
    if (!augMatches(aug, i, augFilter)) return;
    shown += 1;
    body.append(insertRow(i));

    const tr = document.createElement("tr");
    tr.className = aug.excluded ? "aug off" : "aug";

    const grip = document.createElement("td");
    grip.className = "grip";
    grip.setAttribute("draggable", String(!filtering));
    const gripWrap = document.createElement("span");
    gripWrap.append(icon("grip"), document.createTextNode(String(i + 1)));
    grip.append(gripWrap);
    grip.addEventListener("dragstart", (e) => {
      if (filtering) {
        e.preventDefault();
        return;
      }
      dragFrom = i;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(i));
    });

    const excludeCell = document.createElement("td");
    excludeCell.className = "exclude";
    const exclude = document.createElement("input");
    exclude.type = "checkbox";
    exclude.className = "exclude";
    exclude.checked = aug.excluded;
    exclude.setAttribute("aria-label", "Exclude augment " + (i + 1));
    excludeCell.append(exclude);
    exclude.addEventListener("change", () => {
      tr.classList.toggle("off", exclude.checked);
      act({ op: "aug", i, field: "excluded", value: exclude.checked }, "results");
    });

    tr.append(grip, excludeCell);
    for (let slot = 0; slot < Catalog.SLOTS; slot++) {
      const cell = document.createElement("td");
      cell.append(slotPicker(aug, i, slot, aug.bonuses[slot]));
      tr.append(cell);
    }

    const note = document.createElement("input");
    note.className = "note";
    note.value = aug.note;
    note.setAttribute("aria-label", "Note for augment " + (i + 1));
    note.addEventListener("input", () => later({ op: "aug", i, field: "note", value: note.value }));
    const noteCell = document.createElement("td");
    noteCell.append(clearField(note, "Clear note"));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "drop";
    del.setAttribute("aria-label", "Delete augment " + (i + 1));
    del.append(icon("minus"));
    del.addEventListener("click", () => act({ op: "del", i }, "all"));
    const delCell = document.createElement("td");
    delCell.append(del);

    tr.append(noteCell, delCell);

    tr.addEventListener("dragover", (e) => {
      if (filtering) return;
      e.preventDefault();
      tr.classList.add("over");
    });
    tr.addEventListener("dragleave", () => tr.classList.remove("over"));
    tr.addEventListener("drop", (e) => {
      if (filtering) return;
      e.preventDefault();
      tr.classList.remove("over");
      if (dragFrom === i) return;
      const from = dragFrom;
      dragFrom = null;
      act({ op: "move", from, to: i }, "all");
    });

    body.append(tr);
  });
  // A partial list has no end to append to.
  if (!filtering) body.append(insertRow(view.data.augments.length));
  paintFilterNote(filtering, shown);
}

function paintFilterNote(filtering, shown) {
  const note = $("augFilterNote");
  if (!filtering) {
    note.textContent = "";
    return;
  }
  const total = view.data.augments.length;
  if (!total) {
    note.textContent = "";
    return;
  }
  note.textContent = shown
    ? "Showing " + shown + " of " + total
    : "No augment matches";
}

// The strip between two augment rows. It has no height of its own; the gap
// between rows is what opens on hover.
function insertRow(at) {
  const tr = document.createElement("tr");
  tr.className = "insert";
  const td = document.createElement("td");
  td.colSpan = 7;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "insertRow";
  button.setAttribute("aria-label", "Add augment at position " + (at + 1));
  button.append(icon("plus"));
  button.addEventListener("click", () => addAugment(at));
  td.append(button);
  tr.append(td);
  return tr;
}

// A new row is blank, so it cannot answer a filter and would land out of sight:
// the box is emptied first, so the row appears where it was added.
function addAugment(at) {
  if (augFilter) {
    augFilter = "";
    $("augFilter").value = "";
  }
  act(at === undefined ? { op: "add" } : { op: "add", at }, "all");
  const rows = $("augments").querySelectorAll("tr.aug");
  const added = at === undefined ? rows[rows.length - 1] : rows[at];
  if (!added) return;
  const block = added.closest(".block");
  if (block) {
    const box = block.getBoundingClientRect();
    window.scrollBy({ top: box.bottom - window.innerHeight + 12, behavior: "smooth" });
  }
  const first = added.querySelector("select.fx");
  if (first) first.focus({ preventScroll: true });
}

// Every distinct combination of bonus levels, with the augment numbers holding it.
function paintAugmentStats() {
  const rank = (slot) => {
    if (!slot) return 999;
    const i = view.ui.targets.findIndex((bonus) => bonus.name === bonusKey(slot.name));
    return i >= 0 ? i : 999;
  };
  const groups = new Map();
  view.data.augments.forEach((aug, i) => {
    const held = aug.bonuses.filter(Boolean).sort((a, b) => rank(a) - rank(b) || a.level - b.level);
    const key = held.map((slot) => slot.name + "\0" + slot.level).join("\0");
    let group = groups.get(key);
    if (!group) {
      group = { held, nums: [], excluded: 0 };
      groups.set(key, group);
    }
    group.nums.push(i + 1);
    if (aug.excluded) group.excluded += 1;
  });
  const rows = [...groups.values()].sort((a, b) => {
    for (let i = 0; i < Catalog.SLOTS; i++) {
      const diff = rank(a.held[i]) - rank(b.held[i]) || (a.held[i] ? a.held[i].level : 0) - (b.held[i] ? b.held[i].level : 0);
      if (diff) return diff;
    }
    return a.nums[0] - b.nums[0];
  });
  const body = $("augmentStats");
  body.innerHTML = "";
  for (const group of rows) {
    const tr = document.createElement("tr");
    const count = document.createElement("td");
    count.className = "occ";
    count.textContent = String(group.nums.length);
    const excluded = document.createElement("td");
    excluded.className = "occ";
    excluded.textContent = group.excluded ? "(" + group.excluded + ")" : "";
    tr.append(count, excluded);
    for (let slot = 0; slot < Catalog.SLOTS; slot++) {
      const td = document.createElement("td");
      const held = group.held[slot];
      if (held) bonusName(td, held);
      tr.append(td);
    }
    const nums = document.createElement("td");
    nums.className = "ids";
    nums.textContent = group.nums.join(", ");
    tr.append(nums);
    body.append(tr);
  }
}

// A result may name an augment pooled from another kind, so the tab that owns it
// is the one shown.
function jumpToAugment(variantId, row) {
  hideTip();
  if (augFilter) {
    augFilter = "";
    $("augFilter").value = "";
  }
  if (view.ui.variant !== variantId) act({ op: "tab", tab: variantId }, "none");
  if (view.ui.sub !== "inventory") act({ op: "sub", sub: "inventory" }, "none");
  view = Store.view();
  route();
  paint();

  const tr = $("augments").querySelectorAll("tr.aug")[row];
  if (!tr) return;
  tr.classList.add("jump");
  tr.scrollIntoView({ block: "center", behavior: "smooth" });
  const first = tr.querySelector("select.fx");
  if (first) first.focus({ preventScroll: true });
  setTimeout(() => tr.classList.remove("jump"), 1600);
}

function wireAugments() {
  const filter = $("augFilter");
  clearOn($("clearAugFilter"), filter);
  filter.addEventListener("input", () => {
    augFilter = filter.value.trim().toLowerCase();
    augFilterVariant = view.ui.variant;
    paintAugments();
  });

  $("addAugment").addEventListener("click", () => addAugment());
}
