// Augment inventory and the per-bonus tally.
let dragFrom = null;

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
  const hit = view.ui.targets.find((bonus) => bonus.name === sel.value);
  sel.className = "fx" + (hit ? " fx-" + hit.color : "");
}

// One bonus entry on an augment row: the bonus and its level as one control.
function slotPicker(aug, i, slot, held) {
  const group = document.createElement("span");
  group.className = "joined slot";

  const sel = bonusSelect(held ? held.name : "");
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
    level.title = top ? currentVariant().effect(sel.value, current) : "";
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
    level.title = currentVariant().effect(sel.value, current);
    level.dataset.q = String(Catalog.quality(current));
    group.dataset.q = String(Catalog.quality(current));
    act({ op: "aug", i, field: "level", slot, level: current }, "results");
  });

  paint();
  group.append(sel, level);
  return group;
}

function paintAugments() {
  const body = $("augments");
  body.innerHTML = "";
  // Only this variant's own augments are listed, numbered from 1 like every other
  // tab. A pooled kind's augments feed the calculator from their own tab, and are
  // labelled with a prefix there so the two can never be confused.
  view.data.augments.forEach((aug, i) => {
    // A gap above each row, revealing an insert button on hover.
    body.append(insertRow(i));

    const tr = document.createElement("tr");
    tr.className = aug.excluded ? "aug off" : "aug";

    const grip = document.createElement("td");
    grip.className = "grip";
    grip.setAttribute("draggable", "true");
    const gripWrap = document.createElement("span");
    gripWrap.append(icon("grip"), document.createTextNode(String(i + 1)));
    grip.append(gripWrap);
    grip.addEventListener("dragstart", (e) => {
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
      e.preventDefault();
      tr.classList.add("over");
    });
    tr.addEventListener("dragleave", () => tr.classList.remove("over"));
    tr.addEventListener("drop", (e) => {
      e.preventDefault();
      tr.classList.remove("over");
      if (dragFrom === i) return;
      const from = dragFrom;
      dragFrom = null;
      act({ op: "move", from, to: i }, "all");
    });

    body.append(tr);
  });
  // A final gap adds the last row, the same way the Add Augment button does.
  body.append(insertRow(view.data.augments.length));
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
  button.addEventListener("click", () => {
    act({ op: "add", at }, "all");
    const rows = $("augments").querySelectorAll("tr.aug");
    const added = rows[at];
    if (added) added.querySelector("select.fx").focus();
  });
  td.append(button);
  tr.append(td);
  return tr;
}

// Every distinct combination of bonus levels, with the augment numbers holding it.
function paintAugmentStats() {
  const rank = (slot) => {
    if (!slot) return 999;
    const i = view.ui.targets.findIndex((bonus) => bonus.name === slot.name);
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

function wireAugments() {
  $("addAugment").addEventListener("click", () => {
    act({ op: "add" }, "all");
    // Scroll the block's bottom into view, so the new row and the button below
    // it both land on screen under the sticky header.
    const rows = $("augments").querySelectorAll("tr.aug");
    const added = rows[rows.length - 1];
    if (!added) return;
    const block = added.closest(".block");
    if (block) {
      const box = block.getBoundingClientRect();
      window.scrollBy({ top: box.bottom - window.innerHeight + 12, behavior: "smooth" });
    }
    const box = added.querySelector("select.fx");
    if (box) box.focus({ preventScroll: true });
  });
}
