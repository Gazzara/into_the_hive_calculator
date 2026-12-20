// Targets, presets, and the result table.
let presetEditing = null;

function paintResults() {
  $("calc").classList.toggle("stale", view.stale);
  const found = view.results;
  const count = found.rows.length;
  let title = "Results";
  if (found.short) {
    title = "Not Enough Augments";
    if (found.available != null) {
      title += " (" + found.available + " available";
      if (found.pick != null) title += ", pick " + found.pick;
      title += ")";
    }
    if (found.excluded && !found.usedExcluded) title += " \u00b7 " + found.excluded + " excluded";
  } else if (found.impossible && found.impossible.length) {
    title = "Impossible Targets";
  } else if (found.met) {
    const total = found.total != null ? found.total : count;
    title = "Meets Targets (" + total + (total > count ? ", showing " + count : "") + ")";
  } else if (count) {
    const gap = found.gap;
    const bits = [];
    if (gap.missing) bits.push("missing " + gap.missing);
    if (gap.overflow) bits.push("overflow " + gap.overflow);
    if (gap.unwanted) bits.push("unwanted " + gap.unwanted);
    title = "Closest (" + count + ")" + (bits.length ? " \u00b7 " + bits.join(", ") : "");
  } else title = "No Match";
  if (view.stale) title += " \u00b7 Out of Date";
  $("resultTitle").textContent = title;
  const body = $("results");
  body.innerHTML = "";
  for (const row of found.rows) {
    const tr = document.createElement("tr");
    const ids = document.createElement("td");
    ids.className = "ids";
    ids.textContent = formatOrder(row.order);
    const disc = document.createElement("td");
    disc.className = "disc";
    signs(disc, row.plus, "+", "plus");
    signs(disc, row.minus, "\u2212", "minus");
    const effects = document.createElement("td");
    effects.className = "fxcol";
    const rest = document.createElement("div");
    items(rest, row.rest);
    const wanted = document.createElement("div");
    wanted.className = "picked";
    items(wanted, row.wanted);
    effects.append(rest, wanted);
    const pieces = document.createElement("td");
    for (const piece of row.pieces) {
      const line = document.createElement("div");
      const id = document.createElement("b");
      id.textContent = piece.excluded ? "(" + piece.n + ")" : String(piece.n);
      line.append(id, document.createTextNode("  "));
      items(line, piece.effects.map((name) => ({ name })));
      pieces.append(line);
    }
    tr.append(ids, disc, effects, pieces);
    body.append(tr);
  }
  applySort($("resultsTable"));
}

function paintNavArrows() {
  $("pickDown").append(icon("left"));
  $("pickUp").append(icon("right"));
  for (const id of ["allowIncludeDown", "allowExcludeDown", "allowOverflowDown"]) {
    $(id).append(icon("left"));
  }
  for (const id of ["allowIncludeUp", "allowExcludeUp", "allowOverflowUp"]) {
    $(id).append(icon("right"));
  }
}

function paintEffects() {
  const body = $("effects");
  body.innerHTML = "";
  for (const effect of view.ui.targets) {
    const tr = document.createElement("tr");
    const name = document.createElement("td");
    const span = document.createElement("span");
    span.className = "fx-" + effect.color;
    span.textContent = effect.name;
    name.append(span);
    const cell = document.createElement("td");
    const wrap = document.createElement("span");
    wrap.className = "stepper";
    const down = document.createElement("button");
    down.type = "button";
    down.className = "arrow";
    down.setAttribute("aria-label", "Previous target for " + effect.name);
    down.append(icon("left"));
    const up = document.createElement("button");
    up.type = "button";
    up.className = "arrow";
    up.setAttribute("aria-label", "Next target for " + effect.name);
    up.append(icon("right"));
    const sel = document.createElement("select");
    sel.className = "target";
    for (const [value, label] of effect.options) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      sel.append(opt);
    }
    const paint = () => {
      sel.value = effect.target;
      sel.classList.toggle("pos", effect.target !== "any" && effect.target !== "no");
      sel.classList.toggle("neg", effect.target === "no");
    };
    const step = (delta) => {
      const values = effect.options.map(([value]) => value);
      const at = values.indexOf(effect.target);
      const next = values[Math.min(values.length - 1, Math.max(0, at + delta))];
      if (next === effect.target) return;
      effect.target = next;
      paint();
      act({ op: "target", name: effect.name, target: next }, "results");
    };
    paint();
    down.addEventListener("click", () => step(-1));
    up.addEventListener("click", () => step(1));
    sel.addEventListener("change", () => {
      effect.target = sel.value;
      paint();
      act({ op: "target", name: effect.name, target: sel.value }, "results");
    });
    wrap.append(down, sel, up);
    cell.append(wrap);
    tr.append(name, cell);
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
    const gear = document.createElement("button");
    gear.type = "button";
    gear.className = "set";
    gear.setAttribute("aria-label", "Rename or delete preset " + name);
    gear.innerHTML = "<svg viewBox=\"0 0 16 16\" aria-hidden=\"true\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.4\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"8\" cy=\"8\" r=\"2.1\"/><path d=\"M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1\"/></svg>";
    gear.addEventListener("click", () => {
      presetEditing = name;
      $("presetRename").value = name;
      $("presetDialog").showModal();
    });
    wrap.append(load, gear);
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
  paintNavArrows();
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
  $("clearPresetName").addEventListener("click", () => {
    $("presetName").value = "";
    $("presetName").focus();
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
