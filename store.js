var Store = (function () {
  "use strict";

  var KEY = "into-the-hive";
  var FORMAT = "into-the-hive-config";
  var SLOTS = Catalog.SLOTS;
  var PICK = Catalog.PICK;
  var PAGE = 50;   // result rows per page
  var SUBS = ["inventory", "stats", "calculator"];
  var state = null;
  var cache = { results: null, stale: false, page: 0 };

  function cleanInt(value, fallback, lo, hi) {
    var number = Number(value);
    if (value === "" || value === null || value === undefined || !isFinite(number)) return fallback;
    return Math.min(hi, Math.max(lo, Math.trunc(number)));
  }

  function cleanAllow(value) {
    return cleanInt(value, 0, 0, Infinity);
  }

  // Whatever a save or an import held, boiled down to a target this bonus can
  // actually take. Anything in an older shape has already been rewritten by
  // Migrate, so a value that is still unrecognised here is simply not a target.
  function cleanTarget(value, max) {
    var allowed = Catalog.targetOptions(max);
    if (typeof value === "string" && allowed.indexOf(value) >= 0) return value;
    return "any";
  }

  function cleanAugments(variant, rows) {
    var out = [];
    (rows || []).forEach(function (aug) {
      // Older shapes are rewritten by Migrate before this runs, so a slot here
      // is always either blank or a name and level already. A bonus that this
      // variant does not carry is dropped rather than kept as an unknown name.
      var held = aug.bonuses || [];
      var bonuses = held.map(function (slot) {
        return slot ? variant.slot(slot.name, slot.level) : null;
      }).slice(0, SLOTS);
      while (bonuses.length < SLOTS) bonuses.push(null);
      out.push({
        bonuses: bonuses,
        note: aug.note || "",
        excluded: !!aug.excluded
      });
    });
    return out;
  }

  // A variant's presets. An absent value is the only thing that seeds the
  // defaults: it means the file predates this variant's presets, or there is no
  // file yet. An empty list is a choice rather than an absence, so a user who
  // deleted every preset keeps an empty list instead of finding them back.
  function cleanPresets(variant, raw) {
    if (raw === undefined || raw === null) return JSON.parse(JSON.stringify(variant.presets));
    if (!Array.isArray(raw)) return [];
    var out = [];
    var seen = {};
    raw.forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var name = String(item.name || "").trim();
      if (!name || seen[name]) return;
      seen[name] = true;
      var targets = item.targets && typeof item.targets === "object" ? item.targets : {};
      var shot = {
        name: name,
        pick: cleanInt(item.pick, 1, 1, 5),
        allowInclude: cleanAllow(item.allowInclude),
        allowExclude: cleanAllow(item.allowExclude),
        allowOverflow: cleanAllow(item.allowOverflow),
        targets: {}
      };
      variant.bonuses.forEach(function (bonus) {
        shot.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus.max);
      });
      out.push(shot);
    });
    return out;
  }

  // The settings a fresh start and the Reset button both land on.
  function defaults() {
    return {
      pick: PICK,
      autoCalc: true,
      ignoreExcludes: false,
      allowInclude: 1,
      allowExclude: 0,
      allowOverflow: 0
    };
  }

  // Every variant's settings and inventory, so switching between them keeps what
  // each one held. A variant is independent all the way down: its own pick, its
  // own allowances, its own targets and presets.
  function cleanVariant(variant, raw) {
    var ui = raw && raw.ui && typeof raw.ui === "object" ? raw.ui : {};
    var data = raw && raw.data && typeof raw.data === "object" ? raw.data : {};
    var targets = ui.targets && typeof ui.targets === "object" ? ui.targets : {};
    var fallback = defaults();
    var loaded = {
      pick: cleanInt(ui.pick, fallback.pick, 1, 5),
      autoCalc: ui.autoCalc === undefined ? fallback.autoCalc : !!ui.autoCalc,
      ignoreExcludes: !!ui.ignoreExcludes,
      allowInclude: ui.allowInclude === undefined ? fallback.allowInclude : cleanAllow(ui.allowInclude),
      allowExclude: ui.allowExclude === undefined ? fallback.allowExclude : cleanAllow(ui.allowExclude),
      allowOverflow: ui.allowOverflow === undefined ? fallback.allowOverflow : cleanAllow(ui.allowOverflow),
      targets: {},
      presets: cleanPresets(variant, ui.presets)
    };
    variant.bonuses.forEach(function (bonus) {
      loaded.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus.max);
    });
    return {
      ui: loaded,
      data: { augments: Array.isArray(data.augments) ? cleanAugments(variant, data.augments) : [] }
    };
  }

  function read() {
    var raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch (err) {
      raw = null;
    }
    return clean(Migrate.config(raw));
  }

  // Whatever was saved or imported, filled out so a partial or malformed file
  // still yields a usable state.
  function clean(raw) {
    var ui = raw && raw.ui && typeof raw.ui === "object" ? raw.ui : {};
    var data = raw && raw.data && typeof raw.data === "object" ? raw.data : {};
    var variants = data.variants && typeof data.variants === "object" ? data.variants : {};
    var out = {
      // Stamped so the next load can tell this file is already in the current
      // shape, rather than having to guess from the data.
      version: Migrate.VERSION,
      ui: {
        sub: SUBS.indexOf(ui.sub) >= 0 ? ui.sub : "inventory",
        variant: Catalog.variantId(ui.variant)
      },
      data: { variants: {} }
    };
    Catalog.VARIANTS.forEach(function (variant) {
      out.data.variants[variant.id] = cleanVariant(variant, variants[variant.id]);
    });
    return out;
  }

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      return false;
    }
  }

  // Everything the user configured, in a form that can move between machines:
  // every variant's targets, allowances, presets, and inventory. The active tab
  // is left out because it is not configuration.
  function exportJSON() {
    var variants = {};
    Catalog.VARIANTS.forEach(function (variant) {
      var held = state.data.variants[variant.id];
      variants[variant.id] = {
        ui: {
          pick: held.ui.pick,
          autoCalc: held.ui.autoCalc,
          ignoreExcludes: held.ui.ignoreExcludes,
          allowInclude: held.ui.allowInclude,
          allowExclude: held.ui.allowExclude,
          allowOverflow: held.ui.allowOverflow,
          targets: held.ui.targets,
          presets: held.ui.presets
        },
        data: { augments: held.data.augments }
      };
    });
    return JSON.stringify({
      format: FORMAT,
      version: Migrate.VERSION,
      data: { variants: variants }
    }, null, 2) + "\n";
  }

  // Replaces the current configuration with one read from a file. The tab and
  // variant in view are kept, so importing does not move the user.
  function importJSON(text) {
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      return false;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    if (raw.format !== undefined && raw.format !== FORMAT) return false;
    if (!raw.ui && !raw.data) return false;
    // What is in view is not part of a configuration, so importing leaves the
    // user on the pane and the variant they were already looking at.
    var sub = state.ui.sub;
    var variant = state.ui.variant;
    // Migrated before it is cleaned, so an import from an older export lands in
    // the same shape as one written today.
    state = clean(Migrate.config(raw));
    state.ui.sub = sub;
    state.ui.variant = variant;
    refresh(true);
    return save();
  }

  function current() {
    return state.data.variants[state.ui.variant];
  }

  function view() {
    var held = current();
    var ui = held.ui;
    var variant = Catalog.variant(state.ui.variant);
    var found = cache.results;
    return {
      ui: {
        sub: state.ui.sub,
        variant: variant.id,
        pick: ui.pick,
        autoCalc: ui.autoCalc,
        ignoreExcludes: ui.ignoreExcludes,
        allowInclude: ui.allowInclude,
        allowExclude: ui.allowExclude,
        allowOverflow: ui.allowOverflow,
        targets: variant.bonuses.map(function (bonus) {
          return {
            name: bonus.name,
            color: bonus.color,
            max: bonus.max,
            target: ui.targets[bonus.name]
          };
        }),
        presets: ui.presets.map(function (item) { return item.name; })
      },
      data: { augments: held.data.augments },
      stale: cache.stale,
      results: found,
      // The page of results on screen. Only this slice becomes rows, so the table
      // never grows past a page however many sets matched.
      page: pageOf(found),
      pageSize: PAGE
    };
  }

  function pageCount(total, size) {
    return Math.max(1, Math.ceil(total / size));
  }

  function pageOf(found) {
    return Math.min(pageCount(found.rows.length, PAGE) - 1, Math.max(0, cache.page));
  }

  // Recompute unless the user turned auto-calculate off, in which case the old
  // results are only marked out of date until the Calculate button is pressed.
  // Fresh results always start on the first page, since the old page number
  // would point into a list that no longer exists.
  function refresh(calc) {
    var held = current();
    if (calc || held.ui.autoCalc || cache.results === null) {
      cache.results = Search.search({
        variant: Catalog.variant(state.ui.variant),
        pick: held.ui.pick,
        allowInclude: held.ui.allowInclude,
        allowExclude: held.ui.allowExclude,
        allowOverflow: held.ui.allowOverflow,
        ignoreExcludes: held.ui.ignoreExcludes,
        targets: held.ui.targets,
        augments: held.data.augments
      });
      cache.stale = false;
      cache.page = 0;
    } else {
      cache.stale = true;
    }
  }

  function resetTargets(variant, ui) {
    var fallback = defaults();
    ui.pick = fallback.pick;
    ui.allowInclude = fallback.allowInclude;
    ui.allowExclude = fallback.allowExclude;
    ui.allowOverflow = fallback.allowOverflow;
    variant.bonuses.forEach(function (bonus) { ui.targets[bonus.name] = "any"; });
  }

  // Allowance kinds the UI can move, by the name the op carries.
  var ALLOWANCES = { include: "allowInclude", exclude: "allowExclude", overflow: "allowOverflow" };

  function apply(op) {
    var held = current();
    var ui = held.ui;
    var data = held.data;
    var variant = Catalog.variant(state.ui.variant);
    var calc = false;
    var stale = false;

    switch (op.op) {
      case "pick":
        ui.pick = cleanInt(op.pick, ui.pick, 1, 5);
        stale = true;
        break;
      case "auto":
        ui.autoCalc = !!op.value;
        calc = ui.autoCalc;
        break;
      case "ignore":
        ui.ignoreExcludes = !!op.value;
        stale = true;
        break;
      case "calc":
        calc = true;
        break;
      case "page":
        cache.page = cleanInt(op.page, 0, 0, Infinity);
        break;
      case "tab":
        // The tab is the variant, so switching tabs switches inventories.
        if (Catalog.VARIANTS.some(function (row) { return row.id === op.tab; })) {
          state.ui.variant = op.tab;
          // Results belong to the variant they were computed for, so the new one
          // starts from its own inventory rather than showing the old list.
          cache.results = null;
          refresh(false);
        }
        break;
      case "sub":
        if (SUBS.indexOf(op.sub) >= 0) state.ui.sub = op.sub;
        break;
      case "allow":
        if (ALLOWANCES[op.kind]) {
          ui[ALLOWANCES[op.kind]] = cleanAllow(op.value);
          stale = true;
        }
        break;
      case "clear":
        resetTargets(variant, ui);
        stale = true;
        break;
      case "preset":
        preset(op, ui);
        if (op.action === "load") stale = true;
        break;
      case "target":
        if (variant.caps[op.name] !== undefined) {
          ui.targets[op.name] = cleanTarget(op.target, variant.caps[op.name]);
          stale = true;
        }
        break;
      case "aug":
        stale = augment(variant, op, data);
        break;
      case "add":
        data.augments.push({ bonuses: [null, null, null], note: "", excluded: false });
        stale = true;
        break;
      case "del":
        if (op.i >= 0 && op.i < data.augments.length) {
          data.augments.splice(op.i, 1);
          stale = true;
        }
        break;
      case "move":
        stale = move(op.from, op.to, data.augments);
        break;
    }

    if (calc || stale) refresh(calc);
    return save();
  }

  // Returns whether the change can affect a search. A note cannot, so typing one
  // does not throw away the results that are already on screen.
  function augment(variant, op, data) {
    var aug = data.augments[Number(op.i)];
    if (!aug) return false;
    if (op.field === "excluded") {
      aug.excluded = !!op.value;
      return true;
    }
    if (op.field === "note") {
      aug.note = String(op.value || "").trim();
      return false;
    }
    if (op.field === "bonus") {
      var slot = Number(op.slot);
      if (!(slot >= 0 && slot < SLOTS)) return false;
      aug.bonuses[slot] = variant.slot(op.value, op.level);
      return true;
    }
    if (op.field === "level") {
      var at = Number(op.slot);
      var held = aug.bonuses[at];
      if (!held) return false;
      var next = variant.slot(held.name, op.level);
      if (!next || next.level === held.level) return false;
      aug.bonuses[at] = next;
      return true;
    }
    return false;
  }

  function move(from, to, list) {
    if (!(from >= 0 && from < list.length && to >= 0 && to < list.length)) return false;
    if (from === to) return false;
    var item = list.splice(from, 1)[0];
    if (from < to) to -= 1;
    list.splice(to, 0, item);
    return true;
  }

  function find(list, name) {
    return list.filter(function (item) { return item.name === name; })[0];
  }

  function preset(op, ui) {
    var name = String(op.name || "").trim();
    if (!name) return;
    if (op.action === "save") {
      if ("pick" in op) ui.pick = cleanInt(op.pick, ui.pick, 1, 5);
      if ("allowInclude" in op) ui.allowInclude = cleanAllow(op.allowInclude);
      if ("allowExclude" in op) ui.allowExclude = cleanAllow(op.allowExclude);
      if ("allowOverflow" in op) ui.allowOverflow = cleanAllow(op.allowOverflow);
      var shot = {
        name: name,
        pick: ui.pick,
        allowInclude: ui.allowInclude,
        allowExclude: ui.allowExclude,
        allowOverflow: ui.allowOverflow,
        targets: JSON.parse(JSON.stringify(ui.targets))
      };
      var existing = find(ui.presets, name);
      if (existing) {
        existing.pick = shot.pick;
        existing.allowInclude = shot.allowInclude;
        existing.allowExclude = shot.allowExclude;
        existing.allowOverflow = shot.allowOverflow;
        existing.targets = shot.targets;
      } else {
        ui.presets.push(shot);
      }
    } else if (op.action === "load") {
      var hit = find(ui.presets, name);
      if (!hit) return;
      ui.pick = hit.pick;
      ui.allowInclude = hit.allowInclude;
      ui.allowExclude = hit.allowExclude;
      ui.allowOverflow = hit.allowOverflow;
      ui.targets = JSON.parse(JSON.stringify(hit.targets));
    } else if (op.action === "rename") {
      var to = String(op.to || "").trim();
      if (!to || find(ui.presets, to)) return;
      var target = find(ui.presets, name);
      if (target) target.name = to;
    } else if (op.action === "del") {
      ui.presets = ui.presets.filter(function (item) { return item.name !== name; });
    }
  }

  state = read();
  refresh(false);

  return {
    SUBS: SUBS,
    view: view,
    apply: apply,
    save: save,
    exportJSON: exportJSON,
    importJSON: importJSON
  };
})();
