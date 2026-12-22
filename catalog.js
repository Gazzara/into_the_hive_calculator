// Game data the page treats as fixed: the five kinds of augment, the bonuses each
// one can carry, the levels every bonus rolls at, and what each level is worth.
var Catalog = (function () {
  "use strict";

  var ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  var SLOTS = 3;   // bonus slots on one augment
  var PICK = 3;    // augments a set holds, the default every variant starts on

  // Quality is the level a bonus is held at, drawn in a color: white, green,
  // blue, purple, yellow, then red for everything from the sixth level up.
  var QUALITY = 6;

  // A bonus rolls at levels 1..`top`. Past the last listed level the effect climbs
  // by `step` until it reaches `peak`, the most the game will ever show; levels
  // past that are wasted. A bonus that does not scale lists its one effect
  // instead. The climb is signed, so a penalty that grows deeper steps down to a
  // negative peak.
  function ladder(row) {
    var out = row.values.map(function (value) { return row.fmt.replace("{v}", value); });
    if (!row.step) return out;
    var last = row.values[row.values.length - 1];
    var down = row.step < 0;
    // The cap on the loop is a guard, not a rule: a peak the step cannot reach
    // exactly would otherwise walk forever.
    for (var n = 1; out.length < 64; n++) {
      var raw = last + row.step * n;
      var value = down ? Math.max(row.peak, raw) : Math.min(row.peak, raw);
      out.push(row.fmt.replace("{v}", value));
      if (value === row.peak) break;
    }
    return out;
  }

  // Fill in the effect list, plus the two level counts everything else reads:
  // the highest level an augment can roll, and the highest level worth holding.
  function expand(rows) {
    rows.forEach(function (row) {
      row.text = row.text ? row.text.slice() : ladder(row);
      row.top = row.values ? row.values.length : row.text.length;
      row.max = row.text.length;
    });
    return rows;
  }

  // Comparators a numeric target can carry, in the order the box lists them.
  var OPS = [
    { id: "<=", label: "At Most" },
    { id: "=", label: "Exactly" },
    { id: ">=", label: "At Least" }
  ];

  // One kind of augment. Every variant obeys the same rules in this file, so a
  // variant is just its bonus list plus the lookups built from that list. Keeping
  // the lookups on the variant rather than on the module is what lets five lists
  // with overlapping names coexist.
  function table(id, name, rows, defaults) {
    expand(rows);
    var order = {};
    var caps = {};
    var tops = {};
    var byName = {};
    rows.forEach(function (row, i) {
      order[row.name] = i;
      caps[row.name] = row.max;
      tops[row.name] = row.top;
      byName[row.name] = row;
    });

    // What one level of a bonus is worth, in the words the game uses.
    function effect(bonusName, level) {
      var bonus = byName[bonusName];
      if (!bonus || !level) return "";
      return bonus.text[Math.min(level, bonus.max) - 1] || "";
    }

    // A bonus held at a level, or null for a blank slot. A level the bonus does
    // not roll is pulled back to the nearest one it does, so an old save or a
    // bonus swapped in the page cannot leave a level the game never offers. With
    // no level given, the highest rolled level is the one assumed.
    function slot(bonusName, level) {
      var bonus = byName[bonusName];
      if (!bonus) return null;
      var n = Math.trunc(Number(level));
      if (!isFinite(n) || n < 1) n = bonus.top;
      return { name: bonusName, level: Math.min(bonus.top, n) };
    }

    // The level at which a bonus first shows `amount`. Presets are written in the
    // numbers the game shows rather than in levels, so they can be read against
    // the table above instead of counted out by hand. A target past the peak
    // clamps to the last level, and one no level reaches is null.
    function levelOf(bonusName, amount) {
      var bonus = byName[bonusName];
      if (!bonus) return null;
      for (var i = 0; i < bonus.text.length; i++) {
        var shown = Number(String(bonus.text[i]).replace(/[^0-9.\-]/g, ""));
        if (shown === amount) return i + 1;
      }
      return null;
    }

    var variant = {
      id: id,
      name: name,
      bonuses: rows,
      order: order,
      caps: caps,
      tops: tops,
      effect: effect,
      slot: slot,
      levelOf: levelOf,
      presets: []
    };
    // Built last, because a preset is written in the numbers and needs the whole
    // variant to read them back into levels.
    variant.presets = (defaults || []).map(function (row) {
      return defaultPreset(variant, row[0], row[1]);
    });
    return variant;
  }

  // A preset a variant starts with, written in the numbers the game shows. The
  // build is a list of [bonus, amount] pairs; anything it leaves out is "Any".
  // Reading it through `levelOf` is what keeps it honest when a ladder changes.
  function defaultPreset(variant, name, build) {
    var targets = {};
    variant.bonuses.forEach(function (bonus) { targets[bonus.name] = "any"; });
    build.forEach(function (row) {
      var level = variant.levelOf(row[0], row[1]);
      if (!level) return;
      // Exact, not a floor: a preset names the build it wants, so a set holding
      // more than it asked for is not the build.
      targets[row[0]] = "=" + level;
    });
    return {
      name: name,
      // Three augments is the standing default, however many bonuses the build
      // names: a preset picks the target, not the number of augments to search.
      pick: PICK,
      allowInclude: 1,
      allowExclude: 0,
      allowOverflow: 0,
      targets: targets
    };
  }

  // The five kinds of augment. The last three are placeholders: an empty list
  // simply offers nothing to hold or to target, and fills in when its bonuses are
  // known.
  var VARIANTS = [
    table("weapon", "Weapon", [
      { name: "Damage", color: "red", values: [5, 10, 15, 20], step: 5, peak: 40, fmt: "+{v}%" },
      { name: "Fire Rate", color: "red", values: [5, 10, 15, 20], step: 5, peak: 40, fmt: "+{v}%" },
      { name: "Weak Spot Damage", color: "red", values: [10, 20, 35, 50], step: 15, peak: 80, fmt: "+{v}%" },
      { name: "Explosive Rounds", color: "orange", text: [
        "10% chance, 3-stud blast",
        "15% chance, 3.5-stud blast",
        "20% chance, 4-stud blast",
        "25% chance, 4.5-stud blast"
      ] },
      { name: "Chain Lightning", color: "orange", values: [2, 3, 4, 5], step: 1, peak: 6, fmt: "{v} arcs" },
      { name: "Bleed", color: "orange", values: [3, 4, 5, 6], step: 1, peak: 10, fmt: "{v} base bleed" },
      { name: "Reload Speed", color: "green", values: [10, 20, 30, 40], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Magazine Size", color: "green", values: [10, 20, 30, 40], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Piercing", color: "green", values: [1, 2, 3], step: 1, peak: 4, fmt: "{v} pierced" },
      { name: "Ricochet", color: "blue", values: [15, 25, 35, 50], step: 15, peak: 100, fmt: "+{v}%" },
      { name: "Ultimate Charge", color: "blue", values: [10, 20, 30, 40], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Sidearm", color: "purple", text: ["Fits the secondary slot"] },
      { name: "Auto Loader", color: "purple", text: ["Reloads while put away"] }
    ]),
    table("utility", "Utility", [
      { name: "Duration", color: "blue", values: [15, 30, 45], step: 15, peak: 90, fmt: "+{v}%" },
      { name: "Cooldown", color: "blue", values: [-10, -20, -30], step: -10, peak: -50, fmt: "{v}%" },
      { name: "Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Turret Damage", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Turret Fire Rate", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Turret Health", color: "green", values: [20, 40, 60], step: 20, peak: 100, fmt: "+{v}%" },
      { name: "Fire Rounds", color: "orange", values: [4, 7, 10], step: 3, peak: 14, fmt: "{v} base burn" },
      { name: "Twin Turret", color: "purple", text: ["Two turrets down"] },
      { name: "Shock Dome", color: "purple", values: [4, 8, 12], step: 4, peak: 16, fmt: "{v} damage per second" }
    ], [
      ["Shock Trap", [
        ["Radius", 50],
        ["Duration", 90],
        ["Cooldown", -50]
      ]],
      ["Dome Shield", [
        ["Radius", 50],
        ["Duration", 90],
        ["Cooldown", -50],
        ["Shock Dome", 16]
      ]]
    ]),
    table("throwable", "Throwable", [
      { name: "Effect Duration", color: "blue", values: [15, 30, 45], step: 15, peak: 90, fmt: "+{v}%" },
      { name: "Recharge", color: "blue", values: [-10, -20, -30], step: -10, peak: -50, fmt: "{v}%" },
      { name: "Blast Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Throwable Damage", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Lingering Fire", color: "orange", text: [
        "3-stud fire for 4 s",
        "3.5-stud fire for 6 s",
        "4-stud fire for 8 s"
      ] },
      { name: "Cluster", color: "purple", values: [2, 3, 4], step: 1, peak: 5, fmt: "{v} fragments" },
      { name: "Extra Charge", color: "purple", text: ["+1 charge"] }
    ]),
    table("demolition", "Demolition", []),
    table("melee", "Melee", [])
  ];

  var BY_ID = {};
  VARIANTS.forEach(function (row) { BY_ID[row.id] = row; });

  function variant(id) {
    return BY_ID[id] || VARIANTS[0];
  }

  // Whatever id a save or an op carries, the one this page can show.
  function variantId(id) {
    return BY_ID[id] ? id : VARIANTS[0].id;
  }

  function roman(level) {
    return ROMAN[level] || String(level);
  }

  // A count, or a "low - high" spread when the two differ.
  function range(low, high) {
    return low === high ? String(low) : low + " - " + high;
  }

  // The quality tier of a level: its color. Anything past the last named tier is
  // red, so a total that outruns the ladder still has a color.
  function quality(level) {
    var n = Math.trunc(Number(level));
    if (!isFinite(n) || n < 1) return 0;
    return Math.min(QUALITY, n);
  }

  // The values the target box offers, "No" and "Any" included. A target is a
  // total level, so it can go as high as the bonus's cap.
  function values(max) {
    var out = ["no", "any"];
    for (var n = 1; n <= max; n++) out.push(String(n));
    return out;
  }

  function label(value) {
    if (value === "no") return "No";
    if (value === "any") return "Any";
    return roman(Number(value));
  }

  // Every target string a bonus can hold. A number above the cap is left out
  // because it could never be filled.
  function targetOptions(max) {
    var out = ["no", "any"];
    for (var n = 1; n <= max; n++) {
      OPS.forEach(function (op) { out.push(op.id + n); });
    }
    return out;
  }

  // The box shows the value alone; the comparator lives in the select beside it.
  function targetValue(target) {
    if (target === "no" || target === "any") return target;
    return String(Number(String(target).replace(/[^0-9]/g, "")));
  }

  // The entries a target can be filled with, as [fewest, most]. One augment rolls
  // at most `top` levels, so the fewest entries that can hold a total is that
  // total over `top`, rounded up, and the fewest that can fill the weapon is the
  // cap over `top`. "No" needs none and allows none; "Any" runs from none to a
  // full weapon. A floor is helped by stacking, so it runs up to a full weapon; a
  // ceiling is reached by the fewest that get there, so it runs up from none.
  // The fewest is the floor the result table reads its signs from: fewer entries
  // than that is short of the target, more is above it. A target asking for
  // nothing has a floor of zero, so every entry it lets through is above it.
  function entryRange(target, top, cap) {
    var text = String(target == null ? "any" : target);
    if (!top || text === "no") return [0, 0];
    var full = Math.ceil(cap / top);
    if (text === "any") return [0, full];
    var n = Math.min(Math.max(0, Number(targetValue(text)) || 0), cap);
    var least = Math.ceil(n / top);
    if (targetOp(text) === "<=") return [0, least];
    if (targetOp(text) === ">=") return [least, full];
    return [least, least];
  }

  // The count column of the target table.
  function bonusCount(target, top, cap) {
    var bounds = entryRange(target, top, cap);
    return range(bounds[0], bounds[1]);
  }

  function targetOp(target) {
    if (target === "no" || target === "any") return null;
    var text = String(target);
    for (var i = 0; i < OPS.length; i++) {
      if (text.indexOf(OPS[i].id) === 0) return OPS[i].id;
    }
    return null;
  }

  function makeTarget(value, op) {
    if (value === "no" || value === "any") return value;
    var known = OPS.some(function (row) { return row.id === op; });
    return (known ? op : ">=") + Number(value);
  }

  return {
    VARIANTS: VARIANTS,
    SLOTS: SLOTS,
    PICK: PICK,
    OPS: OPS,
    variant: variant,
    variantId: variantId,
    roman: roman,
    bonusCount: bonusCount,
    entryRange: entryRange,
    quality: quality,
    values: values,
    label: label,
    targetOptions: targetOptions,
    targetValue: targetValue,
    targetOp: targetOp,
    makeTarget: makeTarget
  };
})();
