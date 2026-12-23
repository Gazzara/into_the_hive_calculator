// Targets, presets, and the result table.
let presetEditing = null;

// Half-typed preset names per variant, so a draft never follows you across tabs.
const presetDrafts = {};

// One number per bonus in canonical order, for sorting a column of combinations.
function comboKey(row) {
  const key = new Array(currentVariant().bonuses.length).fill(0);
  for (const bonus of row.wanted) key[currentVariant().order[bonus.name]] += bonus.level;
  for (const bonus of row.plus) key[currentVariant().order[bonus.name]] += bonus.level;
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
    // Tint each entry that fed a surplus or shortfall. A bonus with no target is
    // signed in the totals column but is not an imperfection, so it stays plain.
    const marks = new Map();
    const targeted = (bonus) => {
      const target = view.ui.targets.find((row) => row.name === bonus.name);
      return !!target && target.target !== "any";
    };
    for (const bonus of row.plus) if (targeted(bonus)) marks.set(bonus.name, "plus");
    for (const bonus of row.minus) marks.set(bonus.name, "minus");
    for (const piece of row.pieces) {
      const line = document.createElement("div");
      const id = document.createElement("b");
      id.textContent = piece.excluded ? "(" + piece.n + ")" : String(piece.n);
      line.append(id, document.createTextNode("  "));
      items(line, piece.bonuses, false, marks);
      pieces.append(line);
    }
    const bonuses = document.createElement("td");
    bonuses.className = "fxcol";
    // Signed rows on top, the levels answering their targets below.
    const signed = document.createElement("div");
    const parts = totals(signed, row);
    const wanted = document.createElement("div");
    wanted.className = "picked";
    bonusLines(wanted, row.wanted);
    bonuses.append(signed, wanted);
    // The effects column restates the same rows, one line per entry.
    const effectCell = document.createElement("td");
    effectCell.className = "effectcol";
    const signedEffect = document.createElement("div");
    effects(signedEffect, parts, true);
    const wantedEffect = document.createElement("div");
    wantedEffect.className = "picked";
    effects(wantedEffect, row.wanted, false);
    effectCell.append(signedEffect, wantedEffect);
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
    pickDown: "minus", pickUp: "plus",
    allowIncludeDown: "minus", allowIncludeUp: "plus",
    allowExcludeDown: "minus", allowExcludeUp: "plus",
    allowOverflowDown: "minus", allowOverflowUp: "plus"
  };
  for (const id in marks) $(id).append(icon(marks[id]));
}

// The amounts a target can take, in one order: No, Any, then every rung of the
// ladder. Each rung is labelled with the effect exactly as the game writes it, so
// the sign and the full wording are always visible.
function targetChoices(bonus) {
  const out = [{ value: "no", label: "No" }, { value: "any", label: "Any" }];
  Catalog.targetAmounts(bonus).forEach((amount, i) => {
    const text = bonus.text && bonus.text[i];
    out.push({ value: amount, label: text ? String(text) : amount });
  });
  return out;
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
    countCell.textContent = Catalog.bonusCount(bonus.target, bonus.topAmount, bonus.maxAmount);
  };

  const down = document.createElement("button");
  down.type = "button";
  down.className = "step";
  down.setAttribute("aria-label", "Previous target for " + bonus.name);
  down.append(icon("minus"));

  const group = document.createElement("span");
  group.className = "joined";

  // A bonus with a single level has nothing to compare: At Most, Exactly and At
  // Least all mean the same, so the comparator is left out entirely.
  const single = bonus.max === 1;

  const opSel = document.createElement("select");
  if (!single) {
    opSel.className = "op";
    opSel.setAttribute("aria-label", "Comparison for " + bonus.name);
    for (const op of Catalog.OPS) {
      const opt = document.createElement("option");
      opt.value = op.id;
      opt.textContent = op.label;
      opSel.append(opt);
    }
  }

  // The value is picked from the amounts this ladder actually has, plus Any and
  // No, so a target can never name an amount that does not exist.
  const sel = document.createElement("select");
  sel.className = "target";
  sel.setAttribute("aria-label", "Target for " + bonus.name);
  for (const choice of targetChoices(bonus)) {
    const opt = document.createElement("option");
    opt.value = choice.value;
    opt.textContent = choice.label;
    sel.append(opt);
  }

  // The unit lives in the option labels, so there is no separate cell to keep
  // in step with the value or to color differently from it.
  const up = document.createElement("button");
  up.type = "button";
  up.className = "step";
  up.setAttribute("aria-label", "Next target for " + bonus.name);
  up.append(icon("plus"));

  const render = () => {
    const value = Catalog.targetAmount(bonus.target);
    const op = Catalog.targetOp(bonus.target);
    const numeric = op !== null;
    const amount = Number(value);
    sel.value = numeric ? value : bonus.target;
    sel.classList.toggle("pos", numeric);
    sel.classList.toggle("neg", bonus.target === "no");
    sel.classList.toggle("idle", bonus.target === "any");
    if (!single) {
      // At the cap, At Least and Exactly mean the same, so At Least is hidden
      // from the list rather than shown greyed out, and Exactly stands in for it.
      // The stored comparator is untouched, so stepping down restores it.
      const capped = numeric && amount >= bonus.maxAmount;
      opSel.value = op === null ? ">=" : capped && op === ">=" ? "=" : op;
      for (const opt of opSel.options) {
        if (opt.value === ">=") opt.hidden = capped;
      }
      opSel.classList.toggle("muted", !numeric);
      opSel.disabled = !numeric;
    }
    // A single-level bonus has no comparator to fold in, so its value box keeps
    // the plain target width in every state. Otherwise the box widens for No and
    // Any, where there is no comparator to show either.
    group.classList.toggle("solo", single);
    group.classList.toggle("wide", !single && !numeric);
    paintLevel(numeric ? amount : 0);
  };

  const send = (value, op) => {
    bonus.target = Catalog.makeTarget(value, op);
    render();
    act({ op: "target", name: bonus.name, target: bonus.target }, "results");
  };

  // Stepping walks the same list the dropdown shows, so the arrows and the list
  // can never disagree about where No and Any sit.
  const walk = () => targetChoices(bonus).map((choice) => choice.value);
  const here = () => {
    const value = Catalog.targetAmount(bonus.target);
    return bonus.target === "no" || bonus.target === "any" ? bonus.target : value;
  };

  const step = (delta) => {
    const list = walk();
    const at = list.indexOf(here());
    const next = list[Math.min(list.length - 1, Math.max(0, at + delta))];
    if (next === here()) return;
    send(next, Catalog.targetOp(bonus.target));
  };

  render();
  down.addEventListener("click", () => step(-1));
  up.addEventListener("click", () => step(1));
  sel.addEventListener("change", () => {
    // Any and No replace the whole target; an amount keeps the comparator.
    if (sel.value === "no" || sel.value === "any") {
      send(sel.value, null);
      return;
    }
    // A single-level bonus has no comparator to keep, so Exactly is used and the
    // value reads as the plain amount it is.
    send(sel.value, Catalog.targetOp(bonus.target) || "=");
  });
  if (!single) {
    opSel.addEventListener("change", () => send(Catalog.targetAmount(bonus.target), opSel.value));
  }

  group.append(sel);
  if (!single) group.prepend(opSel);
  picker.append(down, group, up);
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
  // Size the two boxes to this page's own content, so every row matches within a
  // page while a page with shorter effects is not padded out to the longest one
  // anywhere.
  const widest = (selector, size) => {
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;visibility:hidden;white-space:nowrap";
    probe.style.font = size;
    body.append(probe);
    let out = 0;
    for (const node of body.querySelectorAll(selector)) {
      for (const option of node.options) {
        probe.textContent = option.textContent;
        out = Math.max(out, probe.getBoundingClientRect().width);
      }
    }
    probe.remove();
    return out;
  };
  const opSize = getComputedStyle(document.body).font;
  body.style.setProperty("--op-w", Math.ceil(widest("select.op", opSize) + 18) + "px");
  const targetSize = getComputedStyle(body.querySelector("select.target")).font;
  body.style.setProperty("--target-w", Math.ceil(widest("select.target", targetSize) + 26) + "px");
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
    if (input.value !== "" && Number(input.value) < 0) input.value = "0";
    later({ op: "allow", kind, value: input.value });
  });
}

function wirePick() {
  const input = $("pick");
  const step = (delta) => {
    input.value = String(Math.min(5, Math.max(1, Number(input.value) + delta)));
    input.dispatchEvent(new Event("input"));
  };
  $("pickDown").addEventListener("click", () => step(-1));
  $("pickUp").addEventListener("click", () => step(1));
  input.addEventListener("input", () => {
    const n = Number(input.value);
    if (input.value !== "" && n > 5) input.value = "5";
    if (input.value !== "" && n < 1) input.value = "1";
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
