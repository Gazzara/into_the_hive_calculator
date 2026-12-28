var Store = (function () {
  "use strict";

  var KEY = "into-the-hive";
  var FORMAT = "into-the-hive-config";
  var BUILD = "into-the-hive-build";
  var SLOTS = Catalog.SLOTS;
  var PICK = Catalog.PICK;
  var ENTRIES = Catalog.ENTRIES;
  var PAGE = 50;   // result rows per page
  var SUBS = ["inventory", "stats", "calculator"];
  // How a pooled kind's augments are labelled here, so a weapon augment counted on
  // the melee tab reads as W3 rather than as one of the melee's own rows.
  var PREFIXES = { weapon: "W" };
  var state = null;
  var cache = { results: null, stale: false, page: 0 };

  function cleanInt(value, fallback, lo, hi) {
    var number = Number(value);
    if (value === "" || value === null || value === undefined || !isFinite(number)) return fallback;
    return Math.min(hi, Math.max(lo, Math.trunc(number)));
  }

  function cleanAllow(value) {
    return cleanInt(value, 0, 0, ENTRIES);
  }

  // A target this bonus can actually take: No, Any, or a rung of its ladder. Zero
  // is never an amount, so it reads as the bonus being ruled out. A missing target
  // reads as Any, which is where a fresh calculator starts.
  function cleanTarget(value, bonus) {
    var text = typeof value === "string" ? value.trim() : "";
    if (text === "no" || text === "any") return text;
    if (!text) return "any";
    var op = Catalog.targetOp(text);
    if (op === null) return "any";
    var amount = Number(Catalog.targetAmount(text));
    if (!isFinite(amount) || amount <= 0) return op === ">=" ? "any" : "no";
    var rung = Catalog.nearestAmount(bonus, Math.min(amount, bonus.maxAmount));
    return op + rung;
  }

  function cleanAugments(variant, rows) {
    var out = [];
    (rows || []).forEach(function (aug) {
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

  // Only an absent value seeds the defaults; an empty list is a choice, so a user
  // who deleted every preset keeps them deleted.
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
        pick: cleanInt(item.pick, 1, 1, PICK),
        allowInclude: cleanAllow(item.allowInclude),
        allowExclude: cleanAllow(item.allowExclude),
        allowOverflow: cleanAllow(item.allowOverflow),
        targets: {}
      };
      variant.bonuses.forEach(function (bonus) {
        shot.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus);
      });
      out.push(shot);
    });
    return out;
  }

  // The settings a fresh start and the Reset button both land on.
  function defaults() {
    return {
      pick: PICK,
      autoCalc: false,
      ignoreExcludes: false,
      allowInclude: 1,
      allowExclude: 1,
      allowOverflow: 1
    };
  }

  // Each variant keeps its own pick, allowances, targets, and presets.
  function cleanVariant(variant, raw) {
    var ui = raw && raw.ui && typeof raw.ui === "object" ? raw.ui : {};
    var data = raw && raw.data && typeof raw.data === "object" ? raw.data : {};
    var targets = ui.targets && typeof ui.targets === "object" ? ui.targets : {};
    var fallback = defaults();
    var loaded = {
      pick: cleanInt(ui.pick, fallback.pick, 1, PICK),
      autoCalc: ui.autoCalc === undefined ? fallback.autoCalc : !!ui.autoCalc,
      ignoreExcludes: !!ui.ignoreExcludes,
      allowInclude: ui.allowInclude === undefined ? fallback.allowInclude : cleanAllow(ui.allowInclude),
      allowExclude: ui.allowExclude === undefined ? fallback.allowExclude : cleanAllow(ui.allowExclude),
      allowOverflow: ui.allowOverflow === undefined ? fallback.allowOverflow : cleanAllow(ui.allowOverflow),
      targets: {},
      presets: cleanPresets(variant, ui.presets)
    };
    variant.bonuses.forEach(function (bonus) {
      loaded.targets[bonus.name] = cleanTarget(targets[bonus.name], bonus);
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

  // A partial or malformed file still yields a usable state.
  function clean(raw) {
    var ui = raw && raw.ui && typeof raw.ui === "object" ? raw.ui : {};
    var data = raw && raw.data && typeof raw.data === "object" ? raw.data : {};
    var variants = data.variants && typeof data.variants === "object" ? data.variants : {};
    var out = {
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

  // Everything configurable, for moving between machines. The active tab is left
  // out since it is not configuration. Compact, so the text fits in one line.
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
    });
  }

  // Importing keeps the pane and variant in view, since those are not config.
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
    var sub = state.ui.sub;
    var variant = state.ui.variant;
    state = clean(Migrate.config(raw));
    state.ui.sub = sub;
    state.ui.variant = variant;
    refresh(true);
    return save();
  }

  // One build: the calculator inputs for the variant on screen, plus the preset
  // name it is saved under. The inventory is left out, since a build is shared to
  // be tried against someone else's augments.
  function exportBuild(name) {
    var held = current();
    var ui = held.ui;
    return JSON.stringify({
      format: BUILD,
      version: Migrate.VERSION,
      variant: state.ui.variant,
      name: String(name || ""),
      ui: {
        pick: ui.pick,
        autoCalc: ui.autoCalc,
        ignoreExcludes: ui.ignoreExcludes,
        allowInclude: ui.allowInclude,
        allowExclude: ui.allowExclude,
        allowOverflow: ui.allowOverflow,
        targets: ui.targets
      }
    });
  }

  // A build lands in the variant it names, so importing one while another variant
  // is on screen still fills the right inputs. It replaces the whole input state,
  // the way importing a configuration does: anything the build leaves out falls
  // back to its default. The inventory and presets are not part of a build, so
  // they stay as they are. Returns the variant it went to and the preset name it
  // carried, or false when the text is not a build.
  function importBuild(text) {
    var raw;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      return false;
    }
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
    if (raw.format !== BUILD) return false;
    if (!raw.ui) return false;
    // An unnamed variant stays where the reader is, rather than jumping to the
    // first tab on a typo.
    var id = Catalog.VARIANTS.some(function (row) { return row.id === raw.variant; })
      ? raw.variant : state.ui.variant;
    var held = state.data.variants[id];
    var fresh = cleanVariant(Catalog.variant(id), { ui: raw.ui });
    fresh.ui.presets = held.ui.presets;
    held.ui = fresh.ui;
    state.ui.variant = id;
    cache.results = null;
    refresh(true);
    if (!save()) return false;
    return { variant: id, name: String(raw.name || "").trim() };
  }

  function current() {
    return state.data.variants[state.ui.variant];
  }

  // Both halves of the pane at once, which is what a URL names. Each change goes
  // through apply(), so a name this app does not know is simply left alone.
  function go(variantId, sub) {
    if (state.ui.variant !== variantId) apply({ op: "tab", tab: variantId });
    if (state.ui.sub !== sub) apply({ op: "sub", sub: sub });
    return save();
  }

  // A variant that pools another kind's augments feeds them to its search, so a
  // melee weapon counts the weapon augments without them being retyped. Each kind
  // numbers from 1 on its own tab, so a pooled augment is labelled with the prefix
  // of the kind it came from and can never be confused with one of this tab's.
  function searchFeed(variantId) {
    var variant = Catalog.variant(variantId);
    var augments = [];
    var labels = [];
    var origins = [];
    (variant.pool || []).forEach(function (other) {
      if (other.id === variant.id) return;
      state.data.variants[other.id].data.augments.forEach(function (aug, i) {
        augments.push(aug);
        labels.push(PREFIXES[other.id] + (i + 1));
        origins.push({ variant: other.id, row: i });
      });
    });
    state.data.variants[variant.id].data.augments.forEach(function (aug, i) {
      augments.push(aug);
      labels.push(String(i + 1));
      origins.push({ variant: variant.id, row: i });
    });
    return { augments: augments, labels: labels, origins: origins };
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
            label: bonus.label || bonus.name,
            color: bonus.color,
            max: bonus.max,
            top: bonus.top,
            amounts: bonus.amounts,
            text: bonus.text,
            topAmount: bonus.topAmount,
            maxAmount: bonus.maxAmount,
            target: ui.targets[bonus.name]
          };
        }),
        presets: ui.presets.map(function (item) { return item.name; })
      },
      data: { augments: held.data.augments },
      stale: cache.stale,
      results: found,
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

  // With auto-calculate off, old results are only marked stale until Calculate is
  // pressed. Fresh results always start on page one.
  function refresh(calc) {
    var held = current();
    if (calc || held.ui.autoCalc || cache.results === null) {
      var feed = searchFeed(state.ui.variant);
      cache.results = Search.search({
        variant: Catalog.variant(state.ui.variant),
        pick: held.ui.pick,
        allowInclude: held.ui.allowInclude,
        allowExclude: held.ui.allowExclude,
        allowOverflow: held.ui.allowOverflow,
        ignoreExcludes: held.ui.ignoreExcludes,
        targets: held.ui.targets,
        augments: feed.augments,
        labels: feed.labels,
        origins: feed.origins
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

  // Allowance kinds the UI can move, keyed by the name the op carries.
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
        ui.pick = cleanInt(op.pick, ui.pick, 1, PICK);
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
        // Results belong to the variant they were computed for.
        if (Catalog.VARIANTS.some(function (row) { return row.id === op.tab; })) {
          state.ui.variant = op.tab;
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
          ui.targets[op.name] = cleanTarget(op.target, variant.byName[op.name]);
          stale = true;
        }
        break;
      case "aug":
        stale = augment(variant, op, data);
        break;
      case "add":
        // `at` is the row to insert before; without it the new row goes last.
        {
          var at = op.at === undefined ? data.augments.length : cleanInt(op.at, data.augments.length, 0, data.augments.length);
          data.augments.splice(at, 0, { bonuses: [null, null, null], note: "", excluded: false });
          stale = true;
        }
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

  // Whether the change can affect a search. A note cannot, so typing one keeps
  // the results on screen.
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
      if ("pick" in op) ui.pick = cleanInt(op.pick, ui.pick, 1, PICK);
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
    go: go,
    save: save,
    exportJSON: exportJSON,
    importJSON: importJSON,
    exportBuild: exportBuild,
    importBuild: importBuild
  };
})();
