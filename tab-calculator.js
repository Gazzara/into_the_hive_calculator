// Targets, presets, and the result table.
let presetEditing = null;

// The bonuses a set totals, as one number per bonus in canonical order. Sorting
// on this groups sets holding the same bonuses and orders the levels within a
// group, which is what makes a column of combinations readable. Every bonus sits
// on exactly one of the two rows, so adding them up gives the held total.
function comboKey(row) {
  const key = new Array(currentVariant().bonuses.length).fill(0);
  for (const bonus of row.wanted) key[currentVariant().order[bonus.name]] += bonus.level;
  for (const bonus of row.plus) key[currentVariant().order[bonus.name]] += bonus.level;
  return key;
}

// One unreachable target, said plainly: what it asked for and what actually
// limits it, whether that is the inventory or the weapon itself.
function impossibleLine(row) {
  const need = row.name + " " + Catalog.roman(row.need);
  if (!row.most) return "Needed " + need + ", but no augment here supplies it.";
  if (row.most < row.cap) {
    return "Needed " + need + ", but these augments supply at most " + Catalog.roman(row.most) + ".";
  }
  return "Needed " + need + ", but a weapon tops out at " + Catalog.roman(row.cap) + ".";
}

function paintResults() {
  $("calc").classList.toggle("stale", view.stale);
  const found = view.results;
  const count = found.rows.length;
  const pages = Math.max(1, Math.ceil(count / view.pageSize));
  const page = view.page;
  // The heading above says Output Results, so this only reports the search. It is
  // one line rather than a list, because the parts are one report: what was found,
  // what was left out of it, and whether it is still current. A reference to a
  // control elsewhere on the page is a link rather than a name in quotes, so it
  // can be followed.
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
    // The first pass keeps sets that stay inside the three unmet limits, which is
    // not the same as meeting every target: a limit lets some misses through. A
    // surplus entry above the target's floor is not a miss, so only entries
    // outside their range count here.
    const loose = found.rows.some((row) => row.minus.length || row.outside);
    const sets = total === 1 ? "one set" : total.toLocaleString() + " sets";
    say(["Found " + sets + (loose ? ", allowing unmet targets." : " that meet every target.")]);
    // Say why the list is shorter than the count, and nothing when it is not.
    if (total > count) {
      say(["Kept the best " + count.toLocaleString() + "."]);
    }
    // A target no set could reach is worth naming even when a limit let a set
    // through without it, so this note follows the result rather than replacing
    // it.
    for (const row of found.impossible || []) say([impossibleLine(row)]);
  } else if (count) {
    say(["Found nothing that meets the targets, so the closest sets are shown."]);
    // Count bonus entries rather than levels: "1 bonus entry missing" says what
    // to go and find, where "4 levels missing" leaves the reader adding up
    // numerals.
    const best = found.rows[0];
    const short = [];
    if (best.minus.length) {
      short.push(best.minus.length + (best.minus.length === 1 ? " bonus entry missing" : " bonus entries missing"));
    }
    if (best.outside) {
      short.push(best.outside + (best.outside === 1 ? " unwanted bonus entry" : " unwanted bonus entries"));
    }
    say([short.length ? "Best result: " + short.join(", ") + "." : "Best result: nothing missing."]);
  } else if (found.impossible && found.impossible.length) {
    say(["Found targets that can never be met."]);
    for (const row of found.impossible) say([impossibleLine(row)]);
  } else {
    say(["Found nothing. No set of augments comes close to these targets."]);
  }
  if (view.stale) {
    say([
      "Marked these results out of date, so press ",
      { jump: "Calculate", to: () => $("calc").click() },
      " to refresh them."
    ]);
  }
  // One line: the sentences are one report, so they run together separated by a
  // space rather than being broken into a list of their own.
  const line = document.createElement("li");
  sentences.forEach((tokens, i) => {
    if (i) line.append(document.createTextNode(" "));
    for (const token of tokens) {
      if (typeof token === "string") line.append(document.createTextNode(token));
      else goTo(line, token.jump, token.to);
    }
  });
  $("resultTitle").replaceChildren(line);

  // Build a row for every match, sort the whole set, then keep the page. Sorting
  // after slicing would only reorder the visible page, so a sort would not hold
  // across page boundaries.
  const body = $("results");
  body.innerHTML = "";
  const rows = found.rows.map((row) => {
    const tr = document.createElement("tr");
    // The augments column comes first and carries the number of each augment
    // beside its bonuses, so a set reads as a list of pieces.
    const pieces = document.createElement("td");
    pieces.className = "pieces";
    for (const piece of row.pieces) {
      const line = document.createElement("div");
      const id = document.createElement("b");
      id.textContent = piece.excluded ? "(" + piece.n + ")" : String(piece.n);
      line.append(id, document.createTextNode("  "));
      items(line, piece.bonuses);
      pieces.append(line);
    }
    const bonuses = document.createElement("td");
    bonuses.className = "fxcol";
    // The top row carries everything that is not answering a target, plus the
    // bonuses the set misses or holds too much of. The bottom row is the levels
    // that answer the targets themselves, so it carries no sign.
    const signed = document.createElement("div");
    const parts = totals(signed, row);
    const wanted = document.createElement("div");
    wanted.className = "picked";
    bonusLines(wanted, row.wanted);
    bonuses.append(signed, wanted);
    // The effects column restates the same totals with what each is worth, so a
    // reader who wants the numbers does not have to look them up. It keeps the
    // same two rows, one line per entry, so each line reads across from the
    // bonus beside it.
    const effectCell = document.createElement("td");
    effectCell.className = "effectcol";
    const signedEffect = document.createElement("div");
    effects(signedEffect, parts, true);
    const wantedEffect = document.createElement("div");
    wantedEffect.className = "picked";
    effects(wantedEffect, row.wanted, false);
    effectCell.append(signedEffect, wantedEffect);
    // The bonuses column sorts by the combination itself rather than by its
    // text: one number per bonus, in the canonical order, holding the level the
    // set totals. Sets with the same bonuses then sit next to each other however
    // the names happen to read. The effects column holds the same totals, so it
    // sorts by the same key.
    const key = JSON.stringify(comboKey(row));
    bonuses.dataset.sort = key;
    effectCell.dataset.sort = key;
    tr.append(pieces, bonuses, effectCell);
    return tr;
  });
  // The search already returns its ranking, so that order is the tie-break.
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
  // Every state is set each time, even while hidden, so a leftover disabled state
  // from an earlier result set cannot survive.
  $(id + "Prev").disabled = single || page <= 0;
  $(id + "Next").disabled = single || page >= pages - 1;
  $(id + "Label").textContent = single ? "" : "Page " + (page + 1) + " of " + pages;
}

// The steppers are plain buttons in the page; their − and + marks are drawn here
// so the icons live in one place instead of in the markup.
function paintSteppers() {
  const marks = {
    pickDown: "minus", pickUp: "plus",
    allowIncludeDown: "minus", allowIncludeUp: "plus",
    allowExcludeDown: "minus", allowExcludeUp: "plus",
    allowOverflowDown: "minus", allowOverflowUp: "plus"
  };
  for (const id in marks) $(id).append(icon(marks[id]));
}

// The comparator and the value are one joined control. The comparator shows a
// word only while the value is a number; on No and Any it steps aside and the
// value takes the whole width, so the row never changes size.
function bonusPicker(bonus, effectCell, countCell) {
  const picker = document.createElement("span");
  picker.className = "bonus";

  // The previews beside the picker: what the target level is worth, and how many
  // entries it takes to reach it. Both follow the target rather than the level, so
  // "No" and "Any" are described too.
  const paintEffect = (level) => {
    effectCell.textContent = level ? currentVariant().effect(bonus.name, level) : "";
    countCell.textContent = Catalog.bonusCount(bonus.target, currentVariant().tops[bonus.name], bonus.max);
  };

  const down = document.createElement("button");
  down.type = "button";
  down.className = "step";
  down.setAttribute("aria-label", "Previous target for " + bonus.name);
  down.append(icon("minus"));

  const group = document.createElement("span");
  group.className = "joined";

  const opSel = document.createElement("select");
  opSel.className = "op";
  opSel.setAttribute("aria-label", "Comparison for " + bonus.name);
  for (const op of Catalog.OPS) {
    const opt = document.createElement("option");
    opt.value = op.id;
    opt.textContent = op.label;
    opSel.append(opt);
  }

  const sel = document.createElement("select");
  sel.className = "target";
  sel.setAttribute("aria-label", "Target for " + bonus.name);
  for (const value of Catalog.values(bonus.max)) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = Catalog.label(value);
    // The numeral carries its quality color in the open list as well as in the
    // closed box, so the level's tier is visible before it is picked.
    const level = Number(value);
    if (level) opt.dataset.q = String(Catalog.quality(level));
    sel.append(opt);
  }

  const up = document.createElement("button");
  up.type = "button";
  up.className = "step";
  up.setAttribute("aria-label", "Next target for " + bonus.name);
  up.append(icon("plus"));

  const render = () => {
    const value = Catalog.targetValue(bonus.target);
    const op = Catalog.targetOp(bonus.target);
    const numeric = op !== null;
    const level = Number(value);
    sel.value = value;
    sel.classList.toggle("pos", numeric);
    sel.classList.toggle("neg", bonus.target === "no");
    sel.classList.toggle("idle", bonus.target === "any");
    // The box itself takes the quality color of the level it holds, so a row's
    // tier is readable without opening anything.
    if (numeric && level) sel.dataset.q = String(Catalog.quality(level));
    else delete sel.dataset.q;
    // Say what the target level is worth, so the row reads without the game's
    // table beside it.
    sel.title = numeric ? currentVariant().effect(bonus.name, level) : "";
    // A total cannot climb past the cap, so at the highest level "At Least" and
    // "Exactly" name the same range. The box says Exactly there, which is the
    // strongest thing that level can be held to, and the At Least entry is
    // disabled rather than offered as a choice that would change nothing. The
    // target itself keeps whatever comparator it had, so stepping back down to a
    // level where the two differ returns to the one the user was already on.
    const capped = numeric && level >= bonus.max;
    opSel.value = op === null ? ">=" : capped && op === ">=" ? "=" : op;
    for (const opt of opSel.options) {
      if (opt.value === ">=") opt.disabled = capped;
    }
    opSel.classList.toggle("muted", !numeric);
    opSel.disabled = !numeric;
    group.classList.toggle("wide", !numeric);
    paintEffect(numeric ? level : 0);
  };

  const send = (value, op) => {
    bonus.target = Catalog.makeTarget(value, op);
    render();
    act({ op: "target", name: bonus.name, target: bonus.target }, "results");
  };

  const step = (delta) => {
    const values = Catalog.values(bonus.max);
    const at = values.indexOf(Catalog.targetValue(bonus.target));
    const next = values[Math.min(values.length - 1, Math.max(0, at + delta))];
    if (next === Catalog.targetValue(bonus.target)) return;
    send(next, Catalog.targetOp(bonus.target));
  };

  render();
  down.addEventListener("click", () => step(-1));
  up.addEventListener("click", () => step(1));
  sel.addEventListener("change", () => send(sel.value, Catalog.targetOp(bonus.target)));
  opSel.addEventListener("change", () => send(Catalog.targetValue(bonus.target), opSel.value));

  group.append(opSel, sel);
  picker.append(down, group, up);
  return picker;
}

function paintBonusPicker() {
  const body = $("bonusRows");
  body.innerHTML = "";
  // A variant whose bonuses are not known yet has nothing to target. Saying so
  // is better than an empty table that looks like a loading failure.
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
    const count = document.createElement("td");
    count.className = "count";
    const effect = document.createElement("td");
    effect.className = "effect";
    cell.append(bonusPicker(bonus, effect, count));
    tr.append(name, cell, count, effect);
    body.append(tr);
  }
}

function paintPresets() {
  const box = $("presetList");
  box.innerHTML = "";
  for (const name of view.ui.presets) {
    const wrap = document.createElement("span");
    wrap.className = "preset";
    const load = document.createElement("button");
    load.type = "button";
    load.textContent = name;
    load.addEventListener("click", () => {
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
  wirePick();
  wireAllow("allowInclude", "include");
  wireAllow("allowExclude", "exclude");
  wireAllow("allowOverflow", "overflow");

  $("resetTargets").addEventListener("click", () => {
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
