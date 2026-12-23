// Wires the shell, paints every tab, and starts the app.

// Notes shown under each pane's hints, per variant. Melee weapons take both
// melee and weapon augments, so its inventory shows the weapon's too.
const HINTS = {
  melee: {
    inventory: [
      "Melee weapons take <b>both</b> Melee and Weapon augments. Only this tab's own augments are listed here; the weapon ones are added on the Weapon tab and are still counted by the calculator.",
      "An effect both kinds share is one entry, e.g. Damage or Bleed. Storm Edge is the melee name for Chain Lightning, Swing Speed for Fire Rate, and Special Ability Recharge for Reload Speed, so each pair counts together."
    ],
    calculator: [
      "Melee weapons take <b>both</b> Melee and Weapon augments, so a set here may mix the two.",
      "An effect both kinds share is one target that both add to, capped once.",
      // Named from the catalog, so the note cannot drift from what is skipped.
      () => "Weapon effects with no effect on any melee weapon are left out: " +
        (Catalog.variant("melee").skip || []).join(", ") + "."
    ]
  }
};

function paintHints() {
  const extra = HINTS[view.ui.variant];
  for (const part of ["inventory", "calculator"]) {
    const list = $(part + "Hint");
    for (const item of [...list.querySelectorAll("li.extra")]) item.remove();
    if (!extra || !extra[part]) continue;
    for (const text of extra[part]) {
      const li = document.createElement("li");
      li.className = "extra";
      // A hint may be written as a function when it reads from the catalog.
      li.innerHTML = typeof text === "function" ? text() : text;
      list.append(li);
    }
  }
}

function paint() {
  $("pick").value = view.ui.pick;
  $("autoCalc").checked = view.ui.autoCalc;
  $("ignoreExcludes").checked = view.ui.ignoreExcludes;
  $("allowInclude").value = view.ui.allowInclude;
  $("allowExclude").value = view.ui.allowExclude;
  $("allowOverflow").value = view.ui.allowOverflow;
  $("inventoryTitle").textContent = currentVariant().name + " Augments Inventory";
  showTab(view.ui.variant);
  showSub(view.ui.sub);
  paintHints();
  paintPresets();
  paintBonusPicker();
  paintStepperLimits();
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

// The pane a URL names, as "#variant/sub". Anything unrecognised is left alone, so
// a typo lands on whatever the app already had rather than a broken view.
function readRoute() {
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  const variant = parts[0];
  const sub = parts[1];
  return {
    variant: TABS.includes(variant) ? variant : null,
    sub: SUBS.includes(sub) ? sub : null
  };
}

// Put the current pane in the address bar without leaving a history entry for a
// state the reader never chose.
function route(replace) {
  const hash = "#" + view.ui.variant + "/" + view.ui.sub;
  if (location.hash === hash) return;
  if (replace) history.replaceState({}, "", hash);
  else history.pushState({}, "", hash);
}

// A URL can arrive by typing, by a shared link, or by the back and forward buttons.
function applyRoute() {
  const target = readRoute();
  if (target.variant || target.sub) {
    Store.go(target.variant || view.ui.variant, target.sub || view.ui.sub);
    view = Store.view();
  }
  route(true);
  paint();
}

function wireShell() {
  for (const tab of TABS) {
    const label = tab[0].toUpperCase() + tab.slice(1);
    $("tabBtn" + label).addEventListener("click", () => {
      showTab(tab);
      act({ op: "tab", tab }, "all");
      route();
    });
  }

  for (const sub of SUBS) {
    const label = sub[0].toUpperCase() + sub.slice(1);
    $("subBtn" + label).addEventListener("click", () => {
      showSub(sub);
      act({ op: "sub", sub }, "none");
      route();
    });
  }

  // Links written into the markup, which only name the pane they jump to.
  for (const link of document.querySelectorAll("a.jump[data-sub]")) {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      const sub = link.dataset.sub;
      showSub(sub);
      act({ op: "sub", sub }, "none");
      route();
    });
  }

  window.addEventListener("popstate", applyRoute);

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
    // The results table sorts its data and re-slices the page, so it is redrawn.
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

  wireConfigDialog();
}

// One wiring for both JSON popups: they differ only in what they export, how the
// text is applied, and the filename they save under.
const JSON_DIALOGS = [
  {
    id: "config",
    name: "configuration",
    file: () => "into_the_hive_calculator-" + stamp() + ".json",
    text: () => Store.exportJSON(),
    apply: (text) => {
      if (!Store.importJSON(text)) return false;
      for (const id of SORTABLE) delete sortState[id];
      return true;
    }
  },
  {
    id: "build",
    name: "build",
    file: () => "into_the_hive_build-" + view.ui.variant + "-" + stamp() + ".json",
    text: () => Store.exportBuild($("presetName").value.trim()),
    apply: (text) => {
      const got = Store.importBuild(text);
      if (!got) return false;
      // A build carries its name, so the box it came from shows it. Without one,
      // the box is cleared rather than keeping an unrelated name.
      presetDrafts[got.variant] = got.name;
      return true;
    }
  }
];

function wireConfigDialog() {
  for (const held of JSON_DIALOGS) {
    const id = held.id;
    $(id + "Btn").addEventListener("click", () => {
      // A note still waiting to be saved belongs in the export.
      if (pendingOp) act(pendingOp, "none");
      $(id + "Text").value = held.text();
      $(id + "Dialog").showModal();
    });

    const apply = (text) => {
      if (!text.trim()) {
        notify("There is nothing to import", true);
        return;
      }
      if (!held.apply(text)) {
        notify("That is not a valid " + held.name, true);
        return;
      }
      view = Store.view();
      paint();
      route(true);
      $("status").textContent = "Saved";
      notify("Imported " + held.name);
      $(id + "Dialog").close();
    };

    $(id + "Apply").addEventListener("click", () => apply($(id + "Text").value));

    $(id + "Copy").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($(id + "Text").value);
        notify("Copied to clipboard");
      } catch (err) {
        // Without a secure context the clipboard API is absent, so the box is
        // selected for a manual copy instead.
        $(id + "Text").select();
        notify("Select the text and copy it", true);
      }
    });

    $(id + "Paste").addEventListener("click", async () => {
      let text = "";
      try {
        text = await navigator.clipboard.readText();
      } catch (err) {
        notify("Could not read the clipboard", true);
        return;
      }
      apply(text);
    });

    $(id + "Save").addEventListener("click", () => download($(id + "Text").value, held.file()));

    $(id + "Load").addEventListener("click", () => $(id + "File").click());

    $(id + "File").addEventListener("change", async () => {
      const input = $(id + "File");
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
      input.value = "";
      apply(text);
    });

    $(id + "Close").addEventListener("click", () => $(id + "Dialog").close());

    // A click on the backdrop closes the popup. The dialog element also covers
    // its own padding, which reads as inside the box, so the point must fall
    // outside the box as well as on the element itself.
    $(id + "Dialog").addEventListener("click", (event) => {
      const dialog = event.currentTarget;
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom;
      if (outside) dialog.close();
    });
  }
}

function download(text, name) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

wireShell();
wireCalculator();
wireAugments();

try {
  view = Store.view();
  // The URL is the pane of record on load, so a shared link lands where it points.
  const start = readRoute();
  if (start.variant || start.sub) {
    Store.go(start.variant || view.ui.variant, start.sub || view.ui.sub);
    view = Store.view();
  }
  paint();
  route(true);
  const saved = Store.save();
  if (!saved) notify("Could not save", true);
  $("status").textContent = saved ? "Saved" : "Save failed";
} catch (err) {
  $("status").textContent = "Could not start";
  notify("Could not start", true);
  throw err;
}
