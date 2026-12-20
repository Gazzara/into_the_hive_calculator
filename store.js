var Store = (function () {
  "use strict";

  var KEY = "into-the-hive";
  var FORMAT = "into-the-hive-config";
  var BONUSES = Catalog.BONUSES;
  var state = null;
  var cache = { results: null, stale: false };

  function parseInt2(value, fallback, lo, hi) {
    var number = Number(value);
    if (value === "" || value === null || value === undefined || !isFinite(number)) return fallback;
    number = Math.trunc(number);
    return Math.min(hi, Math.max(lo, number));
  }

  function cleanAllow(value) {
    var number = Number(value);
    if (value === "" || value === null || value === undefined || !isFinite(number)) return 0;
    return Math.max(0, Math.trunc(number));
  }

  function cleanTarget(value, cap) {
    var allowed = Catalog.targetOptions(cap);
    if (typeof value === "string" && allowed.indexOf(value) >= 0) return value;
    if (typeof value === "string") {
      if (value.trim() === "") return "any";
      value = Number(value);
    }
    if (typeof value !== "number" || !isFinite(value)) return "any";
    var guess;
    if (value < 0) guess = "no";
    else if (value === 0) guess = "any";
    else if (value >= 2) guess = "=2";
    else guess = cap < 2 ? "=1" : ">=1";
    return allowed.indexOf(guess) >= 0 ? guess : "any";
  }

  function cleanAugments(rows) {
    var out = [];
    (rows || []).forEach(function (aug) {
      // Saves and exports made before the rename store the list under "effects".
      var held = aug.bonuses || aug.effects || [];
      var fx = held.map(function (name) {
        return Catalog.CAPS[name] !== undefined ? name : "";
      }).slice(0, 3);
      while (fx.length < 3) fx.push("");
      out.push({
        bonuses: fx,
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
        pick: parseInt2(item.pick, 1, 1, 5),
        allowInclude: cleanAllow(item.allowInclude),
        allowExclude: cleanAllow(item.allowExclude),
        allowOverflow: cleanAllow(item.allowOverflow),
        targets: {}
      };
      BONUSES.forEach(function (row) {
        shot.targets[row[0]] = cleanTarget(targets[row[0]], row[1]);
      });
      out.push(shot);
    });
    return out;
  }

  function defaults() {
    return {
      pick: 3,
      autoCalc: true,
      ignoreExcludes: false,
      allowInclude: 1,
      allowExclude: 1,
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
      pick: parseInt2(ui.pick, fallback.pick, 1, 5),
      autoCalc: ui.autoCalc === undefined ? fallback.autoCalc : !!ui.autoCalc,
      ignoreExcludes: !!ui.ignoreExcludes,
      allowInclude: ui.allowInclude === undefined ? fallback.allowInclude : cleanAllow(ui.allowInclude),
      allowExclude: ui.allowExclude === undefined ? fallback.allowExclude : cleanAllow(ui.allowExclude),
      allowOverflow: ui.allowOverflow === undefined ? fallback.allowOverflow : cleanAllow(ui.allowOverflow),
      targets: {},
      presets: cleanPresets(ui.presets)
    };
    BONUSES.forEach(function (row) {
      loaded.targets[row[0]] = cleanTarget(targets[row[0]], row[1]);
    });
    var augments = Array.isArray(data.augments) ? cleanAugments(data.augments) : [];
    return { ui: loaded, data: { augments: augments } };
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
    refresh(true, false);
    return save();
  }

  function view() {
    var ui = state.ui;
    return {
      ui: {
        tab: ui.tab,
        pick: ui.pick,
        autoCalc: ui.autoCalc,
        ignoreExcludes: ui.ignoreExcludes,
        allowInclude: ui.allowInclude,
        allowExclude: ui.allowExclude,
        allowOverflow: ui.allowOverflow,
        targets: BONUSES.map(function (row) {
          return {
            name: row[0],
            color: row[2],
            cap: row[1],
            target: ui.targets[row[0]],
            options: Catalog.targetOptions(row[1])
          };
        }),
        presets: ui.presets.map(function (item) { return item.name; })
      },
      data: { augments: state.data.augments },
      stale: cache.stale,
      results: cache.results
    };
  }

  function refresh(calc, stale) {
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
    } else if (stale) {
      cache.stale = true;
    }
  }

  function apply(op) {
    var ui = state.ui;
    var data = state.data;
    var kind = op.op;
    var calc = false;
    var stale = false;

    if (kind === "pick") {
      ui.pick = parseInt2(op.pick, ui.pick, 1, 5);
      stale = true;
    } else if (kind === "auto") {
      ui.autoCalc = !!op.value;
      calc = ui.autoCalc;
    } else if (kind === "ignore") {
      ui.ignoreExcludes = !!op.value;
      stale = true;
    } else if (kind === "calc") {
      calc = true;
    } else if (kind === "tab") {
      if (op.tab === "calculator" || op.tab === "augments") ui.tab = op.tab;
    } else if (kind === "allow") {
      var field = op.kind === "exclude" ? "allowExclude"
        : op.kind === "overflow" ? "allowOverflow" : "allowInclude";
      ui[field] = cleanAllow(op.value);
      stale = true;
    } else if (kind === "clear") {
      ui.pick = 3;
      ui.allowInclude = 1;
      ui.allowExclude = 0;
      ui.allowOverflow = 0;
      BONUSES.forEach(function (row) { ui.targets[row[0]] = "any"; });
      stale = true;
    } else if (kind === "preset") {
      preset(op, ui);
      if (op.action === "load") stale = true;
    } else if (kind === "target") {
      if (Catalog.CAPS[op.name] !== undefined) {
        ui.targets[op.name] = cleanTarget(op.target, Catalog.CAPS[op.name]);
        stale = true;
      }
    } else if (kind === "aug") {
      var aug = data.augments[Number(op.i)];
      if (!aug) return;
      if (op.field === "excluded") {
        aug.excluded = !!op.value;
        stale = true;
      } else if (op.field === "note") {
        aug.note = String(op.value || "").trim();
      } else if (op.field === "bonus") {
        var slot = Number(op.slot);
        if (!(slot >= 0 && slot < 3)) return;
        aug.bonuses[slot] = Catalog.CAPS[op.value] !== undefined ? op.value : "";
        stale = true;
      }
    } else if (kind === "add") {
      data.augments.push({ bonuses: ["", "", ""], note: "", excluded: false });
      stale = true;
    } else if (kind === "del") {
      var at = Number(op.i);
      if (!(at >= 0 && at < data.augments.length)) return;
      data.augments.splice(at, 1);
      stale = true;
    } else if (kind === "move") {
      var from = Number(op.from);
      var to = Number(op.to);
      var list = data.augments;
      if (!(from >= 0 && from < list.length && to >= 0 && to < list.length)) return;
      if (from !== to) {
        var item = list.splice(from, 1)[0];
        if (from < to) to -= 1;
        list.splice(to, 0, item);
        stale = true;
      }
    }

    if (calc || stale) refresh(calc, stale);
    return save();
  }

  function preset(op, ui) {
    var name = String(op.name || "").trim();
    var action = op.action;
    if (!name) return;
    var i;
    if (action === "save") {
      if ("pick" in op) ui.pick = parseInt2(op.pick, ui.pick, 1, 5);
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
      for (i = 0; i < ui.presets.length; i++) {
        if (ui.presets[i].name === name) {
          ui.presets[i] = shot;
          return;
        }
      }
      ui.presets.push(shot);
    } else if (action === "load") {
      var hit = ui.presets.filter(function (item) { return item.name === name; })[0];
      if (!hit) return;
      ui.pick = hit.pick;
      ui.allowInclude = hit.allowInclude;
      ui.allowExclude = hit.allowExclude;
      ui.allowOverflow = hit.allowOverflow;
      ui.targets = JSON.parse(JSON.stringify(hit.targets));
    } else if (action === "rename") {
      var to = String(op.to || "").trim();
      if (!to || ui.presets.some(function (item) { return item.name === to; })) return;
      for (i = 0; i < ui.presets.length; i++) {
        if (ui.presets[i].name === name) {
          ui.presets[i].name = to;
          return;
        }
      }
    } else if (action === "del") {
      ui.presets = ui.presets.filter(function (item) { return item.name !== name; });
    }
  }

  state = read();
  refresh(false, false);

  return {
    view: view,
    apply: apply,
    save: save,
    exportJSON: exportJSON,
    importJSON: importJSON
  };
})();
