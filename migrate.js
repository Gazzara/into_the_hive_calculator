// Every shape this app used to save, rewritten into the shape it uses now.
// This runs before anything else touches a loaded or imported file, so the rest
// of the app only ever sees current data and never has to know about the old
// shapes.
var Migrate = (function () {
  "use strict";

  var VERSION = 3;   // per-variant settings; below it the file held one variant
  var SLOTS = Catalog.SLOTS;
  var WEAPON = Catalog.variant("weapon");

  // Before levels existed a target counted copies, and the weapon held at most
  // two of most bonuses and one of the ones that do not stack.
  var STACKLESS = { "Explosive Rounds": 1, "Sidearm": 1, "Auto Loader": 1 };
  var COPIES = 2;

  function oldMax(name) {
    return STACKLESS[name] === undefined ? COPIES : STACKLESS[name];
  }

  // One old copy of a bonus was that bonus at the highest level it rolls, so a
  // count of copies becomes a count of levels. A total past the weapon's ceiling
  // is pulled back to the ceiling: asking for more than the weapon can ever show
  // is not a target that could be met, so it would only be reported as
  // impossible.
  function levelsOf(name, copies) {
    var top = WEAPON.tops[name];
    var ceiling = WEAPON.caps[name];
    if (!top || !ceiling) return 0;
    var held = Math.min(Math.max(0, copies), oldMax(name));
    return Math.min(held * top, ceiling);
  }

  // An old target counted copies; a current one counts levels. "No" and "Any"
  // mean the same thing either way and the comparator is unchanged, so only the
  // number has to be converted.
  function target(value, name) {
    var text = String(value == null ? "any" : value).trim();
    if (text === "no" || text === "any") return text;
    var op = text.indexOf("<=") === 0 ? "<="
      : text.indexOf(">=") === 0 ? ">="
      : text.indexOf("=") === 0 ? "="
      : null;
    var body = op === null ? text : text.slice(op.length);
    // A stray "<" or ">" on its own was never a target this app wrote.
    if (op === null && /^[<>]/.test(body)) return "any";
    var n = Number(body.replace(/[^0-9]/g, ""));
    if (!isFinite(n)) return "any";
    // The digits are read unsigned, so the sign has to be taken separately.
    if (body.charAt(0) === "-") n = -n;
    // A bare number is the oldest shape of all: below zero meant none, zero
    // meant any, and anything higher meant exactly that many copies.
    if (op === null) {
      if (n < 0) return "no";
      if (n === 0) return "any";
      op = n >= 2 ? "=" : oldMax(name) < 2 ? "=" : ">=";
    }
    if (n < 0) return op === ">=" ? "any" : "no";
    var level = levelsOf(name, n);
    if (!level) return op === ">=" ? "any" : "no";
    return op + level;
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

  // A slot used to hold a bare bonus name, which meant that bonus at the highest
  // level it rolls. It is an object holding the name and the level now.
  function slot(held) {
    if (!held) return null;
    if (typeof held === "string") return WEAPON.slot(held);
    return WEAPON.slot(held.name, held.level);
  }

  // The list itself was called "effects" before it was called "bonuses".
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

  // Whether a saved file still counts copies. The version says so outright, but
  // the level model also shipped once while still calling itself version 1, so
  // the data itself has to be able to settle it. Two things give it away: an
  // augment slot holding a name and a level instead of a bare name, and a target
  // asking for more copies than the old model ever allowed.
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

  // A whole configuration, old shape in and current shape out.
  function config(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
    // Already per-variant, so there is nothing left to rewrite.
    if (raw.data && raw.data.variants && typeof raw.data.variants === "object") {
      return { ...raw, version: VERSION };
    }
    // A file from before variants existed held one inventory, which was the
    // weapon's, and one set of settings, which were the weapon's too.
    var held = { ui: raw.ui, data: raw.data };
    if (countsCopies(raw)) {
      if (held.ui && typeof held.ui === "object") {
        held.ui = { ...held.ui, targets: targets(held.ui.targets), presets: presets(held.ui.presets) };
      }
      if (held.data && typeof held.data === "object" && Array.isArray(held.data.augments)) {
        held.data = { ...held.data, augments: held.data.augments.map(augment) };
      }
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
