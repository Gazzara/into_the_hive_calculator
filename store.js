var Store = (function () {
  "use strict";

  var KEY = "into-the-hive";
  var FORMAT = "into-the-hive-config";
  var BONUSES = Catalog.BONUSES;
  var SLOTS = 3;   // bonus slots on one augment
  var PAGE = 100;  // result rows per page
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
  // actually take. Numbers are the old shape, from before targets were strings.
  function cleanTarget(value, max) {
    var allowed = Catalog.targetOptions(max);
    if (typeof value === "string" && allowed.indexOf(value) >= 0) return value;
    var n = typeof value === "string" ? Number(value) : value;
    if (typeof n !== "number" || !isFinite(n)) return "any";
    var guess = n < 0 ? "no"
      : n === 0 ? "any"
      : n >= 2 ? "=2"
      : max < 2 ? "=1"
      : ">=1";
    return allowed.indexOf(guess) >= 0 ? guess : "any";
  }

  function cleanAugments(rows) {
    var out = [];
    (rows || []).forEach(function (aug) {
      // Saves and exports made before the rename store the list under "effects".
      var held = aug.bonuses || aug.effects || [];
      var bonuses = held.map(function (name) {
        return Catalog.CAPS[name] !== undefined ? name : "";
      }).slice(0, SLOTS);
      while (bonuses.length < SLOTS) bonuses.push("");
      out.push({
        bonuses: bonuses,
        note: aug.note || "",
        excluded: !!aug.excluded
      });
    });
    return out;
  }

  function cleanPresets(raw) {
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
      BONUSES.forEach(function (bonus) {
        shot.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus.max);
      });
      out.push(shot);
    });
    return out;
  }

  // The settings a fresh start and the Reset button both land on.
  function defaults() {
    return {
      pick: 3,
      autoCalc: true,
      ignoreExcludes: false,
      allowInclude: 1,
      allowExclude: 0,
      allowOverflow: 0
    };
  }

  function read() {
    var raw = null;
    try {
      raw = JSON.parse(localStorage.getItem(KEY) || "null");
    } catch (err) {
      raw = null;
    }
    return clean(raw);
  }

  // Whatever was saved or imported, filled out so a partial or malformed file
  // still yields a usable state.
  function clean(raw) {
    var ui = raw && raw.ui && typeof raw.ui === "object" ? raw.ui : {};
    var data = raw && raw.data && typeof raw.data === "object" ? raw.data : {};
    var targets = ui.targets && typeof ui.targets === "object" ? ui.targets : {};
    var fallback = defaults();
    var loaded = {
      tab: ui.tab === "calculator" || ui.tab === "augments" ? ui.tab : "augments",
      pick: cleanInt(ui.pick, fallback.pick, 1, 5),
      autoCalc: ui.autoCalc === undefined ? fallback.autoCalc : !!ui.autoCalc,
      ignoreExcludes: !!ui.ignoreExcludes,
      allowInclude: ui.allowInclude === undefined ? fallback.allowInclude : cleanAllow(ui.allowInclude),
      allowExclude: ui.allowExclude === undefined ? fallback.allowExclude : cleanAllow(ui.allowExclude),
      allowOverflow: ui.allowOverflow === undefined ? fallback.allowOverflow : cleanAllow(ui.allowOverflow),
      targets: {},
      presets: cleanPresets(ui.presets)
    };
    BONUSES.forEach(function (bonus) {
      loaded.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus.max);
    });
    return {
      ui: loaded,
      data: { augments: Array.isArray(data.augments) ? cleanAugments(data.augments) : [] }
    };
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
  // targets, allowances, presets, and the augment inventory. The active tab is
  // left out because it is not configuration.
  function exportJSON() {
    return JSON.stringify({
      format: FORMAT,
      version: 1,
      ui: {
        pick: state.ui.pick,
        autoCalc: state.ui.autoCalc,
        ignoreExcludes: state.ui.ignoreExcludes,
        allowInclude: state.ui.allowInclude,
        allowExclude: state.ui.allowExclude,
        allowOverflow: state.ui.allowOverflow,
        targets: state.ui.targets,
        presets: state.ui.presets
      },
      data: { augments: state.data.augments }
    }, null, 2) + "\n";
  }

  // Replaces the current configuration with one read from a file. The tab in
  // view is kept, so importing from either tab does not move the user.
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
    var tab = state.ui.tab;
    state = clean(raw);
    state.ui.tab = tab;
    refresh(true);
    return save();
  }

  function view() {
    var ui = state.ui;
    var found = cache.results;
    return {
      ui: {
        tab: ui.tab,
        pick: ui.pick,
        autoCalc: ui.autoCalc,
        ignoreExcludes: ui.ignoreExcludes,
        allowInclude: ui.allowInclude,
        allowExclude: ui.allowExclude,
        allowOverflow: ui.allowOverflow,
        targets: BONUSES.map(function (bonus) {
          return {
            name: bonus.name,
            color: bonus.color,
            max: bonus.max,
            target: ui.targets[bonus.name]
          };
        }),
        presets: ui.presets.map(function (item) { return item.name; })
      },
      data: { augments: state.data.augments },
      stale: cache.stale,
      results: found,
      // The page of results on screen. Only this slice is turned into rows, so
      // the table never grows past a page no matter how many sets matched.
      page: pageOf(found),
      pageSize: PAGE
    };
  }

  function pageOf(found) {
    var pages = Math.max(1, Math.ceil(found.rows.length / PAGE));
    return Math.min(pages - 1, Math.max(0, cache.page));
  }

  // Recompute unless the user turned auto-calculate off, in which case the old
  // results are only marked out of date until the Calculate button is pressed.
  // Fresh results always start on the first page, since the old page number
  // would point into a list that no longer exists.
  function refresh(calc) {
    if (calc || state.ui.autoCalc || cache.results === null) {
      cache.results = Search.search({
        pick: state.ui.pick,
        allowInclude: state.ui.allowInclude,
        allowExclude: state.ui.allowExclude,
        allowOverflow: state.ui.allowOverflow,
        ignoreExcludes: state.ui.ignoreExcludes,
        targets: state.ui.targets,
        augments: state.data.augments
      });
      cache.stale = false;
      cache.page = 0;
    } else {
      cache.stale = true;
    }
  }

  function resetTargets(ui) {
    var fallback = defaults();
    ui.pick = fallback.pick;
    ui.allowInclude = fallback.allowInclude;
    ui.allowExclude = fallback.allowExclude;
    ui.allowOverflow = fallback.allowOverflow;
    BONUSES.forEach(function (bonus) { ui.targets[bonus.name] = "any"; });
  }

  // Allowance kinds the UI can move, by the name the op carries.
  var ALLOWANCES = { include: "allowInclude", exclude: "allowExclude", overflow: "allowOverflow" };

  function apply(op) {
    var ui = state.ui;
    var data = state.data;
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
        if (op.tab === "calculator" || op.tab === "augments") ui.tab = op.tab;
        break;
      case "allow":
        if (ALLOWANCES[op.kind]) {
          ui[ALLOWANCES[op.kind]] = cleanAllow(op.value);
          stale = true;
        }
        break;
      case "clear":
        resetTargets(ui);
        stale = true;
        break;
      case "preset":
        preset(op, ui);
        if (op.action === "load") stale = true;
        break;
      case "target":
        if (Catalog.CAPS[op.name] !== undefined) {
          ui.targets[op.name] = cleanTarget(op.target, Catalog.CAPS[op.name]);
          stale = true;
        }
        break;
      case "aug":
        stale = augment(op, data);
        break;
      case "add":
        data.augments.push({ bonuses: ["", "", ""], note: "", excluded: false });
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
  function augment(op, data) {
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
      aug.bonuses[slot] = Catalog.CAPS[op.value] !== undefined ? op.value : "";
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
    view: view,
    apply: apply,
    save: save,
    exportJSON: exportJSON,
    importJSON: importJSON
  };
})();
