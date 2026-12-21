// Game data the page treats as fixed: the bonuses a weapon can carry, the levels
// each one rolls at, the effect every level is worth, and the color it is drawn
// in.
var Catalog = (function () {
  "use strict";

  var ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  var SLOTS = 3;   // bonus slots on one augment

  // Quality is the level a bonus is held at, drawn in a color: white, green,
  // blue, purple, yellow, then red for everything from the sixth level up.
  var QUALITY = 6;

  // A bonus rolls at levels 1..`top`. Past the last listed level the effect climbs
  // by `step` until it reaches `peak`, the most the weapon will ever show; levels
  // past that are wasted. Sidearm and Auto Loader do not scale, so they list their
  // one effect instead.
  var BONUSES = expand([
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
  ]);

  // The effect at every level, from the rolled ones up to the first that reaches
  // the peak. That length is what caps the bonus.
  function ladder(row) {
    var out = row.values.map(function (value) { return row.fmt.replace("{v}", value); });
    if (!row.step) return out;
    var last = row.values[row.values.length - 1];
    for (var n = 1; ; n++) {
      var value = Math.min(row.peak, last + row.step * n);
      out.push(row.fmt.replace("{v}", value));
      if (value >= row.peak) return out;
    }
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

  var CAPS = {};
  var TOPS = {};
  var ORDER = {};
  var BY_NAME = {};

  BONUSES.forEach(function (bonus, i) {
    CAPS[bonus.name] = bonus.max;
    TOPS[bonus.name] = bonus.top;
    ORDER[bonus.name] = i;
    BY_NAME[bonus.name] = bonus;
  });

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

  // What one level of a bonus is worth, in the words the game uses.
  function effect(name, level) {
    var bonus = BY_NAME[name];
    if (!bonus || !level) return "";
    return bonus.text[Math.min(level, bonus.max) - 1] || "";
  }

  // A bonus held at a level, or null for a blank slot. A level the bonus does not
  // roll is pulled back to the nearest one it does, so an old save or a bonus
  // swapped in the page cannot leave a level the game never offers. With no level
  // given, the highest rolled level is the one assumed.
  function slot(name, level) {
    var bonus = BY_NAME[name];
    if (!bonus) return null;
    var n = Math.trunc(Number(level));
    if (!isFinite(n) || n < 1) n = bonus.top;
    return { name: name, level: Math.min(bonus.top, n) };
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
    BONUSES: BONUSES,
    CAPS: CAPS,
    TOPS: TOPS,
    ORDER: ORDER,
    OPS: OPS,
    SLOTS: SLOTS,
    roman: roman,
    bonusCount: bonusCount,
    entryRange: entryRange,
    quality: quality,
    effect: effect,
    slot: slot,
    values: values,
    label: label,
    targetOptions: targetOptions,
    targetValue: targetValue,
    targetOp: targetOp,
    makeTarget: makeTarget
  };
})();
