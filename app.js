// Wires the shell, paints every tab, and starts the app.
function paint() {
  $("pick").value = view.ui.pick;
  $("autoCalc").checked = view.ui.autoCalc;
  $("ignoreExcludes").checked = view.ui.ignoreExcludes;
  $("allowInclude").value = view.ui.allowInclude;
  $("allowExclude").value = view.ui.allowExclude;
  $("allowOverflow").value = view.ui.allowOverflow;
  showTab(view.ui.tab);
  showSub(view.ui.sub);
  paintPresets();
  paintBonusPicker();
  paintAugments();
  paintAugmentStats();
  paintResults();
  applyAllSorts();
}

function stamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "_" + pad(d.getMonth() + 1) + "_" + pad(d.getDate()) +
    "_" + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

function wireShell() {
  for (const tab of TABS) {
    const label = tab[0].toUpperCase() + tab.slice(1);
    $("tabBtn" + label).addEventListener("click", () => {
      showTab(tab);
      act({ op: "tab", tab }, "none");
    });
  }

  for (const sub of SUBS) {
    const label = sub[0].toUpperCase() + sub.slice(1);
    $("subBtn" + label).addEventListener("click", () => {
      showSub(sub);
      act({ op: "sub", sub }, "none");
    });
  }

  // A link written into the page rather than built by a painter, so it names the
  // tab it jumps to in the markup and is wired here. A link may name a sub-tab
  // too, which is how "Augments - Inventory" lands on the pane it names.
  for (const link of document.querySelectorAll("a.jump[data-jump]")) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const tab = link.dataset.jump;
      const sub = link.dataset.sub;
      showTab(tab);
      act({ op: "tab", tab }, "none");
      if (sub) {
        showSub(sub);
        act({ op: "sub", sub }, "none");
      }
    });
  }

  document.addEventListener("click", (event) => {
    const th = event.target.closest("th");
    if (!th) return;
    const table = th.closest("table");
    if (!table || !SORTABLE.includes(table.id)) return;
    const index = [...th.parentNode.cells].indexOf(th);
    const current = sortState[table.id];
    if (!current || current.index !== index) sortState[table.id] = { index, dir: 1 };
    else if (current.dir === 1) sortState[table.id] = { index, dir: -1 };
    else delete sortState[table.id];
    // The results table sorts its data and re-slices the page, so it has to be
    // redrawn rather than reordered in place.
    if (IN_PLACE_SORTS.includes(table.id)) applySort(table);
    else paintResults();
  });

  document.addEventListener("wheel", (event) => {
    if (!event.shiftKey) return;
    const block = event.target.closest(".block");
    if (!block || block.scrollWidth <= block.clientWidth) return;
    const delta = event.deltaX || event.deltaY;
    if (!delta) return;
    const before = block.scrollLeft;
    block.scrollLeft = before + delta;
    if (block.scrollLeft !== before) event.preventDefault();
  }, { passive: false });

  $("exportConfig").addEventListener("click", () => {
    const blob = new Blob([Store.exportJSON()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "into_the_hive_calculator-" + stamp() + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  });

  $("importConfig").addEventListener("click", () => $("importFile").click());

  $("importFile").addEventListener("change", async () => {
    const input = $("importFile");
    const file = input.files && input.files[0];
    if (!file) return;
    let text = "";
    try {
      text = await file.text();
    } catch (err) {
      notify("Could not read that file", true);
      input.value = "";
      return;
    }
    if (!Store.importJSON(text)) {
      notify("That file is not a valid configuration", true);
      input.value = "";
      return;
    }
    for (const id of SORTABLE) delete sortState[id];
    view = Store.view();
    paint();
    $("status").textContent = "Saved";
    notify("Configuration imported");
    input.value = "";
  });
}

wireShell();
wireCalculator();
wireAugments();

try {
  view = Store.view();
  paint();
  const saved = Store.save();
  if (!saved) notify("Could not save", true);
  $("status").textContent = saved ? "Saved" : "Save failed";
} catch (err) {
  $("status").textContent = "Could not start";
  notify("Could not start", true);
  throw err;
}
