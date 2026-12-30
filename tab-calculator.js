// Targets, presets, and the result table.
let presetEditing = null;

// Half-typed preset names per variant, so a draft never follows you across tabs.
const presetDrafts = {};

// One number per bonus in canonical order, for sorting a column of combinations.
function comboKey(row) {
  const key = new Array(currentVariant().bonuses.length).fill(0);
  for (const bonus of row.wanted) key[currentVariant().order[bonusKey(bonus.name)]] += bonus.level;
  for (const bonus of row.plus) key[currentVariant().order[bonusKey(bonus.name)]] += bonus.level;
  return key;
}

// The canonical text for an amount on this bonus, so a message reads the same as
// the target box does.
function amountText(name, amount) {
  const variant = currentVariant();
  const bonus = variant.byName[name];
  if (!bonus) return String(amount);
  const level = variant.levelAt(name, amount);
  return bonus.text[level - 1] || String(amount);
}

// One unreachable target, named with whatever limits it. The numbers are shown
// in the same form the target box uses.
function impossibleLine(row) {
  const need = row.name + " " + amountText(row.name, row.need);
  if (!row.most) return "Needed " + need + ", but no augment here supplies it.";
  if (row.most < row.cap) {
    return "Needed " + need + ", but these augments supply at most " + amountText(row.name, row.most) + ".";
  }
  return "Needed " + need + ", but a weapon tops out at " + amountText(row.name, row.cap) + ".";
}

function paintResults() {
  $("calc").classList.toggle("stale", view.stale);
  const found = view.results;
  const count = found.rows.length;
  const pages = Math.max(1, Math.ceil(count / view.pageSize));
  const page = view.page;
  // One line: what was found, what was left out, and whether it is still current.
  const sentences = [];
  const say = (tokens) => sentences.push(tokens);

  if (found.short) {
    let line = "Found too few augments to choose from";
    if (found.available != null) {
      line += ": " + found.available + (found.available === 1 ? " augment" : " augments") + " available";
      if (found.pick != null) line += ", but " + found.pick + " are needed";
    }
    say([line + "."]);
    if (found.excluded && !found.usedExcluded) {
      say(["Left out " + found.excluded + (found.excluded === 1 ? " excluded augment" : " excluded augments") +
        ", which the search skips."]);
    }
  } else if (found.met) {
    const total = found.total != null ? found.total : count;
    // A limit lets some misses through, so a surplus entry still counts as loose.
    const loose = found.rows.some((row) => row.minus.length || row.outside);
    const sets = total.toLocaleString() + (total === 1 ? " set" : " sets");
    say(["Found " + sets + (loose ? ", allowing unmet targets." : " that meet every target.")]);
    if (total > count) {
      say(["Kept the best " + count.toLocaleString() + "."]);
    }
    for (const row of found.impossible || []) say([impossibleLine(row)]);
  } else if (found.impossible && found.impossible.length) {
    say(["Found nothing that meets the targets."]);
    for (const row of found.impossible) say([impossibleLine(row)]);
  } else {
    say(["Found nothing that meets the targets."]);
    say(["Each target is reachable on its own, so try raising an allowance."]);
  }
  if (view.stale) {
    say([
      "Marked these results out of date, so press ",
      { jump: "Calculate", to: () => $("calc").click() },
      " to refresh them."
    ]);
  }
  // The sentences run together as one line rather than a list.
  const line = document.createElement("li");
  sentences.forEach((tokens, i) => {
    if (i) line.append(document.createTextNode(" "));
    for (const token of tokens) {
      if (typeof token === "string") line.append(document.createTextNode(token));
      else goTo(line, token.jump, token.to);
    }
  });
  $("resultTitle").replaceChildren(line);

  // Sort the whole set before slicing, so a sort holds across page boundaries.
  const body = $("results");
  body.innerHTML = "";
  const rows = found.rows.map((row) => {
    const tr = document.createElement("tr");
    const pieces = document.createElement("td");
    pieces.className = "pieces";
    // Only a bonus the set should not have carried is tinted: one a target rules
    // out, or one a target already has enough of. A shortfall stays plain.
    const marks = new Map();
    for (const bonus of row.plus) {
      if (bonus.unwanted || bonus.wasted) marks.set(bonusKey(bonus.name), "bad");
    }
    for (const piece of row.pieces) {
      const line = document.createElement("div");
      line.className = "augline";
      const id = document.createElement("b");
      id.textContent = piece.excluded ? "(" + piece.label + ")" : piece.label;
      id.className = "augref";

      // The whole line is the target, not just its number: the note tip follows the
      // pointer anywhere on it, and a click anywhere goes to the inventory row.
      if (piece.note) {
        line.addEventListener("mouseenter", () => showTip(piece.note, line));
        line.addEventListener("mouseleave", hideTip);
      }
      if (piece.origin && piece.origin.variant) {
        line.setAttribute("role", "button");
        line.tabIndex = 0;
        // Spoken, not shown: a native tooltip would double up with the note tip.
        line.setAttribute("aria-label", "Augment " + piece.label + ", go to its inventory row");
        const go = () => jumpToAugment(piece.origin.variant, piece.origin.row);
        line.addEventListener("click", go);
        line.addEventListener("focus", () => { if (piece.note) showTip(piece.note, line); });
        line.addEventListener("blur", hideTip);
        line.addEventListener("keydown", (event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            go();
          }
        });
      }
      line.append(id, document.createTextNode(" "));
      items(line, piece.bonuses, false, marks);
      pieces.append(line);
    }
    const bonuses = document.createElement("td");
    bonuses.className = "fxcol";
    // Signed rows on top, the levels answering their targets below.
    const signed = document.createElement("div");
    totals(signed, row);
    const wanted = document.createElement("div");
    wanted.className = "picked";
    bonusLines(wanted, row.wanted);
    bonuses.append(signed, wanted);
    // The effects column is its own list, not a mirror of the bonuses beside it:
    // it names what the set ends up with, and a bonus it falls short of has no
    // effect to report.
    const effectCell = document.createElement("td");
    effectCell.className = "effectcol";
    effects(effectCell, row);
    // Both columns sort by the totals themselves, not by their text.
    const key = JSON.stringify(comboKey(row));
    bonuses.dataset.sort = key;
    effectCell.dataset.sort = key;
    tr.append(pieces, bonuses, effectCell);
    return tr;
  });
  // Ties fall back to the search ranking.
  rows.forEach((row, i) => { row.dataset.orig = String(i); });
  const start = page * view.pageSize;
  const shown = sortRows($("resultsTable"), rows).slice(start, start + view.pageSize);
  for (const row of shown) body.append(row);
  paintSortMarks($("resultsTable"));
  paintPager("resultPager", page, pages);
}

// A pager under a table, shown only when the list needs more than one page.
function paintPager(id, page, pages) {
  const single = pages < 2;
  const box = $(id);
  box.hidden = single;
  // Every state is set each time, so no stale disabled flag survives.
  $(id + "Prev").disabled = single || page <= 0;
  $(id + "Next").disabled = single || page >= pages - 1;
  $(id + "Label").textContent = single ? "" : "Page " + (page + 1) + " of " + pages;
}

function paintSteppers() {
  const marks = {
    pickDown: "prev", pickUp: "next",
    allowIncludeDown: "prev", allowIncludeUp: "next",
    allowExcludeDown: "prev", allowExcludeUp: "next",
    allowOverflowDown: "prev", allowOverflowUp: "next"
  };
  for (const id in marks) $(id).append(icon(marks[id]));
}

// The ends of each stepper's range, capped by the game rather than the UI: a
// weapon holds PICK augments of SLOTS entries each.
const STEP_LIMITS = {
  pick: [1, Catalog.PICK],
  allowInclude: [0, Catalog.ENTRIES],
  allowExclude: [0, Catalog.ENTRIES],
  allowOverflow: [0, Catalog.ENTRIES]
};

// Dim an arrow at the end of its range, so the control shows where it can still
// go. A box left empty or unreadable counts as past the low end.
function paintStepperLimits() {
  for (const id in STEP_LIMITS) {
    const value = Number($(id).value);
    $(id + "Down").disabled = !(value > STEP_LIMITS[id][0]);
    $(id + "Up").disabled = !(value < STEP_LIMITS[id][1]);
  }
}

// The amounts a target can take: No, Any, then every rung of the ladder, each
// labelled exactly as the game writes it. `group` marks where one bonus entry
// ends and the next begins, using the same count the Bonus Entries column shows.
function targetChoices(bonus) {
  const out = [{ value: "no", label: "No", group: 0 }, { value: "any", label: "Any", group: 1 }];
  const top = bonus.topAmount || 1;
  Catalog.targetAmounts(bonus).forEach((amount, i) => {
    const text = bonus.text && bonus.text[i];
    out.push({
      value: amount,
      label: text ? String(text) : amount,
      group: 1 + Math.ceil(Number(amount) / top)
    });
  });
  return out;
}

// A dropdown built from a button and a list, not a <select>. A native popup is
// drawn by the browser outside the page, so it cannot be styled to match and it
// differs between browsers. Owning the list keeps every dropdown identical.
const openMenus = [];

// One listener for every menu, so repainting the table cannot pile up handlers.
document.addEventListener("pointerdown", (event) => {
  for (const menu of openMenus.slice()) {
    if (!menu.contains(event.target)) closeMenu(menu);
  }
});

// A window resize changes the room a list has, so an open one is re-fitted.
window.addEventListener("resize", () => {
  for (const menu of openMenus.slice()) menu.place();
});

// A fixed list does not travel with the page, so it is re-placed while scrolling,
// and closed if its box leaves the screen.
window.addEventListener("scroll", () => {
  for (const menu of openMenus.slice()) {
    const box = menu.getBoundingClientRect();
    if (box.bottom < 0 || box.top > window.innerHeight) closeMenu(menu);
    else menu.place();
  }
}, { passive: true });

function closeMenu(menu) {
  const at = openMenus.indexOf(menu);
  if (at >= 0) openMenus.splice(at, 1);
  menu.classList.remove("open");
  menu.querySelector(".options").hidden = true;
  menu.querySelector(".target").setAttribute("aria-expanded", "false");
}

// `choices` is a list of { value, label, group? }; `value` is the current one.
// `onPick` is called with the chosen value. `extra` names a class for the button.
function targetMenu(choices, value, label, onPick, extra) {
  const wrap = document.createElement("span");
  wrap.className = "menu";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "target" + (extra ? " " + extra : "");
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-label", label);

  const list = document.createElement("div");
  list.className = "options";
  list.setAttribute("role", "listbox");
  list.hidden = true;

  let index = Math.max(0, choices.findIndex((choice) => choice.value === value));

  const items = choices.map((choice, i) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "option";
    item.setAttribute("role", "option");
    item.dataset.value = choice.value;
    item.textContent = choice.label;
    // A rule above the first rung of each new entry, so the list reads in the
    // same entries the Bonus Entries column counts.
    if (i > 0 && choice.group !== choices[i - 1].group) item.classList.add("rule");
    item.addEventListener("click", () => {
      close();
      onPick(choice.value);
    });
    list.append(item);
    return item;
  });

  // Place the list against the window, not the box: the panel it lives in clips
  // its own overflow. It takes the height its entries need, capped by the room
  // left on screen, and opens upward when that side has more of it.
  const place = () => {
    list.style.maxHeight = "";
    const box = button.getBoundingClientRect();
    const width = Math.max(box.width, list.scrollWidth);
    // The border sits outside the content box, so it is added back or the last
    // entry lands past the cap and summons a scrollbar.
    const chrome = list.offsetHeight - list.clientHeight;
    const wanted = list.scrollHeight + chrome;
    const below = window.innerHeight - box.bottom - 8;
    const above = box.top - 8;
    const up = wanted > below && above > below;
    const height = Math.max(80, Math.min(wanted, up ? above : below));
    list.style.maxHeight = height + "px";
    list.style.width = width + "px";
    list.style.left = Math.max(4, Math.min(box.left, window.innerWidth - width - 4)) + "px";
    list.style.top = (up ? box.top - 4 - height : box.bottom + 4) + "px";
  };

  const open = () => {
    // One list at a time, so a row cannot be left open behind another.
    for (const other of openMenus.slice()) closeMenu(other);
    openMenus.push(wrap);
    wrap.classList.add("open");
    list.hidden = false;
    button.setAttribute("aria-expanded", "true");
    place();
    items[index].focus({ preventScroll: true });
    items[index].scrollIntoView({ block: "nearest" });
  };

  const close = () => closeMenu(wrap);

  const pick = (i) => {
    // No match leaves the box as it was rather than silently showing the first
    // entry, which would read as No over a real amount.
    if (i < 0 || i >= items.length) return false;
    index = i;
    for (const item of items) item.classList.toggle("on", item === items[index]);
    button.textContent = choices[index].label;
    button.dataset.value = choices[index].value;
    return true;
  };

  // The list follows the pointer, then returns focus to the button, so tabbing
  // on from the control lands where the reader expects.
  list.addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const next = step === Infinity ? items.length - 1 : step === -Infinity ? 0 : index + step;
      index = Math.min(items.length - 1, Math.max(0, next));
      items[index].focus();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      items[index].click();
      return;
    }
    if (event.key === "Escape" || event.key === "Tab") {
      close();
      button.focus();
    }
  });

  button.addEventListener("click", () => (wrap.classList.contains("open") ? close() : open()));
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  });

  wrap.append(button, list);
  wrap.pick = pick;
  wrap.close = close;
  wrap.place = place;
  // Hide one entry without removing it, so the choice survives a state change.
  wrap.hide = (value, hidden) => {
    const item = items.find((node) => node.dataset.value === value);
    if (item) item.hidden = hidden;
  };
  return wrap;
}

// The comparator and value as one joined control; the comparator hides on No/Any.
function bonusPicker(bonus, levelCell, countCell) {
  const picker = document.createElement("span");
  picker.className = "bonus";

  // The level a total amount lands on, in its quality color. It is approximate
  // when no single augment could hold that level: levels above `top` never roll,
  // so a target that lands there is only reachable by combining augments.
  const paintLevel = (amount) => {
    const level = amount ? currentVariant().levelAt(bonus.name, amount) : 0;
    const exact = level > 0 && level <= bonus.top && bonus.amounts.indexOf(Math.abs(amount)) >= 0;
    levelCell.textContent = level ? (exact ? "" : "~") + Catalog.roman(level) : "";
    if (level) levelCell.dataset.q = String(Catalog.quality(level));
    else delete levelCell.dataset.q;
    // A lone zero means nothing can fill the target, so it draws the same dash an
    // empty Bonus Level does. A range starting at zero is a real span and keeps it.
    const count = Catalog.bonusCount(bonus.target, bonus.topAmount, bonus.maxAmount);
    countCell.textContent = count === "0" ? "" : count;
  };

  const down = document.createElement("button");
  down.type = "button";
  down.className = "step";
  down.setAttribute("aria-label", "Previous target for " + bonus.name);
  down.append(icon("prev"));

  const group = document.createElement("span");
  group.className = "joined";

  // A bonus with a single level has nothing to compare: At Most, Exactly and At
  // Least all mean the same, so the comparator is left out entirely.
  const single = bonus.max === 1;

  // The comparator is the same kind of dropdown as the target, so the two halves
  // of a row look and behave alike.
  const opSel = single ? null : targetMenu(
    Catalog.OPS.map((op) => ({ value: op.id, label: op.label })),
    Catalog.targetOp(bonus.target) || ">=",
    "Comparison for " + bonus.name,
    (value) => send(Catalog.targetAmount(bonus.target), value),
    "op"
  );

  // The value is picked from the amounts this ladder actually has, plus Any and
  // No, so a target can never name an amount that does not exist.
  const sel = targetMenu(targetChoices(bonus), bonus.target, "Target for " + bonus.name, (value) => {
    // Any and No replace the whole target; an amount keeps the comparator.
    if (value === "no" || value === "any") {
      send(value, null);
      return;
    }
    // A single-level bonus has no comparator to keep, so Exactly is used and the
    // value reads as the plain amount it is.
    send(value, Catalog.targetOp(bonus.target) || "=");
  });

  const up = document.createElement("button");
  up.type = "button";
  up.className = "step";
  up.setAttribute("aria-label", "Next target for " + bonus.name);
  up.append(icon("next"));

  const render = () => {
    const value = Catalog.targetAmount(bonus.target);
    const op = Catalog.targetOp(bonus.target);
    const numeric = op !== null;
    const amount = Number(value);
    sel.pick(targetChoices(bonus).findIndex((choice) => choice.value === (numeric ? value : bonus.target)));
    // The state colors belong to the box, not to the wrapper that holds the list.
    const box = sel.querySelector(".target");
    box.classList.toggle("pos", numeric);
    box.classList.toggle("neg", bonus.target === "no");
    box.classList.toggle("idle", bonus.target === "any");
    if (!single) {
      // At the cap At Least and Exactly mean the same, so At Least is hidden and
      // Exactly stands in. The stored comparator is untouched.
      const capped = numeric && amount >= bonus.maxAmount;
      const chosen = op === null ? ">=" : capped && op === ">=" ? "=" : op;
      opSel.pick(Catalog.OPS.findIndex((row) => row.id === chosen));
      opSel.hide(">=", capped);
      // With no amount to compare, the box cannot be opened.
      opSel.querySelector(".target").disabled = !numeric;
    }
    // A single-level bonus has no comparator, so its box keeps the plain width in
    // every state. Otherwise the box widens for No and Any, where none shows.
    group.classList.toggle("solo", single);
    group.classList.toggle("wide", !single && !numeric);
    // The arrows stop at the ends of the same list of stops they walk.
    const list = walk();
    const at = list.indexOf(here());
    down.disabled = at >= 0 ? at <= 0 : stopFor(-1) === undefined;
    up.disabled = at >= 0 ? at >= list.length - 1 : stopFor(1) === undefined;
    paintLevel(numeric ? amount : 0);
  };

  const send = (value, op) => {
    bonus.target = Catalog.makeTarget(value, op);
    render();
    act({ op: "target", name: bonus.name, target: bonus.target }, "results");
  };

  // The arrows stop at the last amount of each group, which is the value just
  // above a separator in the list, plus the final amount, Any and No.
  const walk = () => {
    const choices = targetChoices(bonus);
    return choices
      .filter((choice, i) => !choices[i + 1] || choices[i + 1].group !== choice.group)
      .map((choice) => choice.value);
  };
  const here = () => {
    const value = Catalog.targetAmount(bonus.target);
    return bonus.target === "no" || bonus.target === "any" ? bonus.target : value;
  };

  // The next stop in the direction asked, or undefined at the end of the list.
  // A target that is not a stop itself, such as a rung inside an entry group or
  // an amount from a preset, moves to the stop past it in the direction asked.
  const stopFor = (delta) => {
    const list = walk();
    const at = list.indexOf(here());
    if (at >= 0) return list[at + delta];
    // Any and No are stops, so what is left here is a numeric amount that is not
    // a group end. Its place in the list decides which stop is next to it.
    const order = targetChoices(bonus).map((choice) => choice.value);
    const pos = order.indexOf(here());
    if (pos >= 0) {
      return delta > 0
        ? list.find((value) => order.indexOf(value) > pos)
        : list.filter((value) => order.indexOf(value) < pos).pop();
    }
    // Not on the ladder at all. Count where it would be inserted, which is past
    // No and Any and past every amount below it.
    const now = Number(here());
    const insert = 2 + order.filter((value) => value !== "no" && value !== "any" && Number(value) < now).length;
    return delta > 0
      ? list.find((value) => order.indexOf(value) >= insert)
      : list.filter((value) => order.indexOf(value) < insert).pop();
  };

  const step = (delta) => {
    const next = stopFor(delta);
    if (next === undefined || next === here()) return;
    send(next, Catalog.targetOp(bonus.target));
  };

  render();
  down.addEventListener("click", () => step(-1));
  up.addEventListener("click", () => step(1));

  // The two chevrons are one block, so the pair reads as a single control. They
  // sit after the box they step, so the eye meets the value first.
  const steps = document.createElement("span");
  steps.className = "steps";
  steps.append(down, up);

  group.append(sel);
  if (!single) group.prepend(opSel);
  picker.append(group, steps);
  return picker;
}

function paintBonusPicker() {
  const body = $("bonusRows");
  body.innerHTML = "";
  // A variant with no bonuses yet has nothing to target; say so.
  if (!view.ui.targets.length) {
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = 4;
    td.className = "footnote";
    td.textContent = "No bonuses are known for " + currentVariant().name + " augments yet.";
    tr.append(td);
    body.append(tr);
    return;
  }
  for (const bonus of view.ui.targets) {
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    name.className = "fxname";
    bonusName(name, bonus);
    const cell = document.createElement("td");
    const level = document.createElement("td");
    level.className = "approx";
    const count = document.createElement("td");
    count.className = "count";
    cell.append(bonusPicker(bonus, level, count));
    tr.append(name, cell, level, count);
    body.append(tr);
  }
  // Size the boxes to this page's own content, so rows match within a page without
  // padding out to the longest anywhere. The probe lives on the body: an inline
  // span inside a table row measures nothing.
  const widest = (texts, size) => {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap";
    probe.style.font = size;
    document.body.append(probe);
    let out = 0;
    for (const text of texts) {
      probe.textContent = text;
      out = Math.max(out, probe.getBoundingClientRect().width);
    }
    probe.remove();
    return out;
  };
  // Both dropdowns are lists now, so both measure from their option children.
  const opLabels = [...body.querySelectorAll(".menu .op .option")].map((node) => node.textContent);
  const targetLabels = [...body.querySelectorAll(".menu .target + .options .option")].map((node) => node.textContent);
  // The comparator never measures below its floor, or the box would squash; the
  // floor and the measurement have to agree or the two row states drift apart.
  const opW = Math.max(74, Math.ceil(widest(opLabels, getComputedStyle(document.body).font) + 18));
  body.style.setProperty("--op-w", opW + "px");
  const targetSize = getComputedStyle(body.querySelector(".menu .target")).font;
  body.style.setProperty("--target-w", Math.ceil(widest(targetLabels, targetSize) + 30) + "px");
}

function paintPresets() {
  const box = $("presetList");
  box.innerHTML = "";
  $("presetName").value = presetDrafts[view.ui.variant] || "";
  for (const name of view.ui.presets) {
    const wrap = document.createElement("span");
    wrap.className = "preset";
    const load = document.createElement("button");
    load.type = "button";
    load.textContent = name;
    load.addEventListener("click", () => {
      presetDrafts[view.ui.variant] = name;
      $("presetName").value = name;
      act({ op: "preset", action: "load", name }, "all");
    });
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "set";
    edit.setAttribute("aria-label", "Rename or delete preset " + name);
    edit.append(icon("spanner"));
    edit.addEventListener("click", () => {
      presetEditing = name;
      $("presetRename").value = name;
      $("presetDialog").showModal();
    });
    wrap.append(load, edit);
    box.append(wrap);
  }
}

function wireAllow(id, kind) {
  const input = $(id);
  const step = (delta) => {
    input.value = String(Math.max(0, Number(input.value) + delta));
    input.dispatchEvent(new Event("input"));
  };
  $(id + "Down").addEventListener("click", () => step(-1));
  $(id + "Up").addEventListener("click", () => step(1));
  input.addEventListener("input", () => {
    // Typing is held to the same range the arrows walk.
    const top = Catalog.ENTRIES;
    if (input.value !== "" && Number(input.value) < 0) input.value = "0";
    if (input.value !== "" && Number(input.value) > top) input.value = String(top);
    paintStepperLimits();
    later({ op: "allow", kind, value: input.value });
  });
}

function wirePick() {
  const input = $("pick");
  const step = (delta) => {
    input.value = String(Math.min(Catalog.PICK, Math.max(1, Number(input.value) + delta)));
    input.dispatchEvent(new Event("input"));
  };
  $("pickDown").addEventListener("click", () => step(-1));
  $("pickUp").addEventListener("click", () => step(1));
  input.addEventListener("input", () => {
    const n = Number(input.value);
    if (input.value !== "" && n > Catalog.PICK) input.value = String(Catalog.PICK);
    if (input.value !== "" && n < 1) input.value = "1";
    paintStepperLimits();
    act({ op: "pick", pick: input.value }, "results");
  });
}

function wireCalculator() {
  paintSteppers();
  clearOn($("clearPresetName"), $("presetName"));
  $("presetName").addEventListener("input", () => {
    presetDrafts[view.ui.variant] = $("presetName").value;
  });
  wirePick();
  wireAllow("allowInclude", "include");
  wireAllow("allowExclude", "exclude");
  wireAllow("allowOverflow", "overflow");

  $("resetTargets").addEventListener("click", () => {
    presetDrafts[view.ui.variant] = "";
    $("presetName").value = "";
    act({ op: "clear" }, "all");
  });
  $("autoCalc").addEventListener("change", () => act({ op: "auto", value: $("autoCalc").checked }, "results"));
  $("ignoreExcludes").addEventListener("change", () => act({ op: "ignore", value: $("ignoreExcludes").checked }, "results"));
  $("calc").addEventListener("click", () => act({ op: "calc" }, "results"));
  $("resultPagerPrev").addEventListener("click", () => {
    if (view.page <= 0) return;
    act({ op: "page", page: view.page - 1 }, "results");
  });
  $("resultPagerNext").addEventListener("click", () => {
    const pages = Math.max(1, Math.ceil(view.results.rows.length / view.pageSize));
    if (view.page >= pages - 1) return;
    act({ op: "page", page: view.page + 1 }, "results");
  });

  $("savePreset").addEventListener("click", () => {
    const name = $("presetName").value.trim();
    if (!name) return;
    act({
      op: "preset",
      action: "save",
      name,
      pick: $("pick").value,
      allowInclude: $("allowInclude").value,
      allowExclude: $("allowExclude").value,
      allowOverflow: $("allowOverflow").value,
    }, "all");
  });
  $("presetName").addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("savePreset").click();
  });

  $("presetRenameSave").addEventListener("click", () => {
    const to = $("presetRename").value.trim();
    const name = presetEditing;
    if (!name || !to || to === name || view.ui.presets.includes(to)) return;
    $("presetDialog").close();
    act({ op: "preset", action: "rename", name, to }, "all");
  });
  $("presetRename").addEventListener("keydown", (event) => {
    if (event.key === "Enter") $("presetRenameSave").click();
  });
  $("presetDelete").addEventListener("click", () => {
    const name = presetEditing;
    $("presetDialog").close();
    if (name) act({ op: "preset", action: "del", name }, "all");
  });
  $("presetClose").addEventListener("click", () => $("presetDialog").close());
}
