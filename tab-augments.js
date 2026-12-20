// Augment inventory and the per-effect tally.
let dragFrom = null;

function effectSelect(value) {
  const sel = document.createElement("select");
  sel.append(document.createElement("option"));
  for (const effect of view.ui.targets) {
    const opt = document.createElement("option");
    opt.value = effect.name;
    opt.textContent = effect.name;
    opt.className = "fx-" + effect.color;
    sel.append(opt);
  }
  sel.value = value;
  const hit = view.ui.targets.find((effect) => effect.name === sel.value);
  sel.className = "fx" + (hit ? " fx-" + hit.color : "");
  return sel;
}

function paintAugments() {
  const body = $("augments");
  body.innerHTML = "";
  view.data.augments.forEach((aug, i) => {
    const tr = document.createElement("tr");
    if (aug.excluded) tr.className = "off";
    tr.innerHTML = "<td class=\"grip\"></td><td><input class=\"exclude\" type=\"checkbox\"></td><td></td><td></td><td></td><td><span class=\"field\"><input class=\"note\"><button type=\"button\" class=\"clear\" aria-label=\"Clear note\"><svg viewBox=\"0 0 14 14\" aria-hidden=\"true\"><circle cx=\"7\" cy=\"7\" r=\"6\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1\"/><path d=\"M4.5 4.5 9.5 9.5M9.5 4.5 4.5 9.5\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1\" stroke-linecap=\"round\"/></svg></button></span></td><td></td>";
    const grip = tr.cells[0];
    const gripWrap = document.createElement("span");
    gripWrap.append(icon("grip"), document.createTextNode(String(i + 1)));
    grip.append(gripWrap);
    grip.setAttribute("draggable", "true");
    grip.addEventListener("dragstart", (e) => {
      dragFrom = i;
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", String(i));
    });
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
    const exclude = tr.querySelector(".exclude");
    exclude.checked = aug.excluded;
    exclude.addEventListener("change", () => {
      tr.classList.toggle("off", exclude.checked);
      act({ op: "aug", i, field: "excluded", value: exclude.checked }, "results");
    });
    [0, 1, 2].forEach((slot) => {
      const sel = effectSelect(aug.effects[slot]);
      sel.addEventListener("change", () => {
        const hit = view.ui.targets.find((effect) => effect.name === sel.value);
        sel.className = "fx" + (hit ? " fx-" + hit.color : "");
        act({ op: "aug", i, field: "effect", slot, value: sel.value }, "results");
      });
      tr.cells[2 + slot].append(sel);
    });
    const note = tr.querySelector(".note");
    note.value = aug.note;
    note.addEventListener("input", () => later({ op: "aug", i, field: "note", value: note.value }));
    tr.querySelector(".clear").addEventListener("click", () => {
      note.value = "";
      note.dispatchEvent(new Event("input"));
      note.focus();
    });
    const del = document.createElement("button");
    del.type = "button";
    del.className = "drop";
    del.setAttribute("aria-label", "Delete augment " + (i + 1));
    del.append(icon("minus"));
    del.addEventListener("click", () => act({ op: "del", i }, "all"));
    tr.cells[6].append(del);
    body.append(tr);
  });
}

function paintAugmentStats() {
  const rank = (name) => {
    const i = view.ui.targets.findIndex((effect) => effect.name === name);
    return name && i >= 0 ? i : 999;
  };
  const groups = new Map();
  view.data.augments.forEach((aug, i) => {
    const effects = aug.effects.slice().sort((a, b) => rank(a) - rank(b));
    const key = effects.join("\0");
    let group = groups.get(key);
    if (!group) {
      group = { effects, nums: [], excluded: 0 };
      groups.set(key, group);
    }
    group.nums.push(i + 1);
    if (aug.excluded) group.excluded += 1;
  });
  const rows = [...groups.values()].sort((a, b) => {
    for (let i = 0; i < 3; i++) {
      const diff = rank(a.effects[i]) - rank(b.effects[i]);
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
    for (const name of group.effects) {
      const td = document.createElement("td");
      if (name) {
        const span = document.createElement("span");
        const known = view.ui.targets.find((effect) => effect.name === name);
        span.className = known ? "fx-" + known.color : "";
        span.textContent = name;
        td.append(span);
      }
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
    const rows = $("augments").rows;
    if (rows.length) {
      const box = rows[rows.length - 1].querySelector("select.fx");
      if (box) box.focus();
    }
  });
}
