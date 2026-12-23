// Rewrites older saved shapes into the current one, before anything reads a
// loaded or imported file.
var Migrate = (function () {
  "use strict";

  var VERSION = 4;   // targets in effect amounts; below it a target was a level
  var SLOTS = Catalog.SLOTS;
  var WEAPON = Catalog.variant("weapon");

  // Before levels, a target counted copies: two of most bonuses, one of the ones
  // that do not stack.
  var STACKLESS = { "Explosive Rounds": 1, "Sidearm": 1, "Auto Loader": 1 };
  var COPIES = 2;

  function oldMax(name) {
    return STACKLESS[name] === undefined ? COPIES : STACKLESS[name];
  }

  // One copy was the bonus at its highest rolled level, capped at the ceiling.
  function levelsOf(name, copies) {
    var top = WEAPON.tops[name];
    var ceiling = WEAPON.caps[name];
    if (!top || !ceiling) return 0;
    var held = Math.min(Math.max(0, copies), oldMax(name));
    return Math.min(held * top, ceiling);
  }

  // What a level is worth. A target is set in this, not in the level. The
  // ladder belongs to the variant the target came from, so it must be passed in:
  // a Utility level means nothing on the Weapon ladder.
  function amountOf(variant, name, level) {
    return variant.amount(name, level);
  }

  // A level target to an amount target, for files saved before amounts. A level
  // of zero was never a real level, so it means the bonus was ruled out.
  function toAmount(variant, text, name) {
    if (text === "no" || text === "any") return text;
    var op = text.indexOf("<=") === 0 ? "<="
      : text.indexOf(">=") === 0 ? ">="
      : text.indexOf("=") === 0 ? "="
      : null;
    if (op === null) return "any";
    var level = Number(text.slice(op.length));
    if (!isFinite(level) || level <= 0) return op === ">=" ? "any" : "no";
    var amount = amountOf(variant, name, level);
    if (!amount) return op === ">=" ? "any" : "no";
    return op + amount;
  }

  // Copies to amounts. "No" and "Any" mean the same either way. These older
  // files only ever held the weapon's inventory, so its ladder applies.
  function target(value, name) {
    var text = String(value == null ? "any" : value).trim();
    if (text === "no" || text === "any") return text;
    var op = text.indexOf("<=") === 0 ? "<="
      : text.indexOf(">=") === 0 ? ">="
      : text.indexOf("=") === 0 ? "="
      : null;
    var body = op === null ? text : text.slice(op.length);
    if (op === null && /^[<>]/.test(body)) return "any";
    var n = Number(body.replace(/[^0-9]/g, ""));
    if (!isFinite(n)) return "any";
    if (body.charAt(0) === "-") n = -n;
    // A bare number is the oldest shape: below zero meant none, zero meant any.
    if (op === null) {
      if (n < 0) return "no";
      if (n === 0) return "any";
      op = n >= 2 ? "=" : oldMax(name) < 2 ? "=" : ">=";
    }
    if (n < 0) return op === ">=" ? "any" : "no";
    var level = levelsOf(name, n);
    if (!level) return op === ">=" ? "any" : "no";
    return op + amountOf(WEAPON, name, level);
  }

  function targets(map) {
    var out = {};
    if (!map || typeof map !== "object") return out;
    for (var name in map) {
      if (WEAPON.caps[name] === undefined) continue;
      out[name] = target(map[name], name);
    }
    return out;
  }

  // A slot used to be a bare bonus name, meaning that bonus at its highest level.
  function slot(held) {
    if (!held) return null;
    if (typeof held === "string") return WEAPON.slot(held);
    return WEAPON.slot(held.name, held.level);
  }

  // The list was called "effects" before it was called "bonuses".
  function augment(aug) {
    if (!aug || typeof aug !== "object") return aug;
    var held = aug.bonuses || aug.effects || [];
    var bonuses = held.map(slot).slice(0, SLOTS);
    while (bonuses.length < SLOTS) bonuses.push(null);
    var out = { ...aug, bonuses: bonuses };
    delete out.effects;
    return out;
  }

  function presets(list) {
    if (!Array.isArray(list)) return list;
    return list.map(function (item) {
      if (!item || typeof item !== "object") return item;
      return { ...item, targets: targets(item.targets) };
    });
  }

  // Whether a file still counts copies. The version usually says, but the level
  // model once shipped as version 1, so the data decides: a slot holding a level,
  // or a target past the old copy limit, means levels.
  function countsCopies(raw) {
    if (Number(raw.version) >= 2) return false;
    var augments = raw.data && Array.isArray(raw.data.augments) ? raw.data.augments : [];
    for (var i = 0; i < augments.length; i++) {
      var held = augments[i] && (augments[i].bonuses || augments[i].effects);
      if (!Array.isArray(held)) continue;
      for (var e = 0; e < held.length; e++) {
        if (held[e] && typeof held[e] === "object" && held[e].name) return false;
      }
    }
    var maps = [raw.ui && raw.ui.targets];
    var presets = raw.ui && Array.isArray(raw.ui.presets) ? raw.ui.presets : [];
    for (var p = 0; p < presets.length; p++) maps.push(presets[p] && presets[p].targets);
    for (var m = 0; m < maps.length; m++) {
      var map = maps[m];
      if (!map || typeof map !== "object") continue;
      for (var name in map) {
        if (WEAPON.caps[name] === undefined) continue;
        var text = String(map[name]);
        var n = Number(text.replace(/[^0-9]/g, ""));
        if (isFinite(n) && n > oldMax(name)) return false;
      }
    }
    return true;
  }

  // A file from before amounts holds targets as levels, one ladder per variant.
  function levelTargets(variant, map) {
    var out = {};
    if (!map || typeof map !== "object") return out;
    for (var name in map) {
      if (variant.byName[name] === undefined) continue;
      out[name] = toAmount(variant, String(map[name]), name);
    }
    return out;
  }

  function levelPresets(variant, list) {
    if (!Array.isArray(list)) return list;
    return list.map(function (item) {
      if (!item || typeof item !== "object") return item;
      return { ...item, targets: levelTargets(variant, item.targets) };
    });
  }

  // Version 3 kept per-variant settings, but its targets were levels.
  function levelsToAmounts(raw) {
    var variants = raw.data.variants;
    var out = {};
    for (var id in variants) {
      var held = variants[id];
      if (!held || typeof held !== "object") continue;
      var variant = Catalog.variant(id);
      var ui = held.ui && typeof held.ui === "object" ? held.ui : {};
      out[id] = {
        ...held,
        ui: {
          ...ui,
          targets: levelTargets(variant, ui.targets),
          presets: levelPresets(variant, ui.presets)
        }
      };
    }
    return { ...raw, version: VERSION, data: { ...raw.data, variants: out } };
  }

  function config(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    if (raw.data && raw.data.variants && typeof raw.data.variants === "object") {
      if (Number(raw.version) >= VERSION) return { ...raw, version: VERSION };
      return levelsToAmounts(raw);
    }
    // Before variants there was one inventory and one set of settings, the
    // weapon's.
    var held = { ui: raw.ui, data: raw.data };
    if (countsCopies(raw)) {
      if (held.ui && typeof held.ui === "object") {
        held.ui = { ...held.ui, targets: targets(held.ui.targets), presets: presets(held.ui.presets) };
      }
      if (held.data && typeof held.data === "object" && Array.isArray(held.data.augments)) {
        held.data = { ...held.data, augments: held.data.augments.map(augment) };
      }
    } else if (held.ui && typeof held.ui === "object") {
      // Version 1 and 2 held levels, which are not amounts either.
      held.ui = {
        ...held.ui,
        targets: levelTargets(WEAPON, held.ui.targets),
        presets: levelPresets(WEAPON, held.ui.presets)
      };
    }
    var ui = held.ui && typeof held.ui === "object" ? held.ui : {};
    return {
      version: VERSION,
      ui: { sub: ui.sub },
      data: { variants: { weapon: held } }
    };
  }

  return { VERSION: VERSION, config: config };
})();
