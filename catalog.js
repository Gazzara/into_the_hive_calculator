// Game data: the five kinds of augment, their bonuses, and what each level is worth.
var Catalog = (function () {
  "use strict";

  var ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  var SLOTS = 3;   // bonus slots on one augment
  var PICK = 3;    // augments a set holds

  // Quality is the level a bonus is held at: white, green, blue, purple, yellow,
  // then red from six up.
  var QUALITY = 6;

  // Levels climb by `step` from the last listed value until they reach `peak`.
  function ladder(row) {
    var put = typeof row.fmt === "function"
      ? row.fmt
      : function (value) { return row.fmt.replace("{v}", value); };
    var out = row.values.map(put);
    if (!row.step) return out;
    var last = row.values[row.values.length - 1];
    var down = row.step < 0;
    for (var n = 1; out.length < 64; n++) {
      var raw = last + row.step * n;
      var value = down ? Math.max(row.peak, raw) : Math.min(row.peak, raw);
      out.push(put(value));
      if (value === row.peak) break;
    }
    return out;
  }

  // `top` is the highest level that rolls; `max` is the highest worth holding.
  function expand(rows) {
    rows.forEach(function (row) {
      row.text = row.text ? row.text.slice() : ladder(row);
      row.top = row.values ? row.values.length : row.text.length;
      row.max = row.text.length;
    });
    return rows;
  }

  // Every list of bonuses reads in this color order.
  var COLORS = ["red", "orange", "green", "blue", "purple"];

  function byColor(a, b) {
    var left = COLORS.indexOf(a.color);
    var right = COLORS.indexOf(b.color);
    return (left < 0 ? COLORS.length : left) - (right < 0 ? COLORS.length : right);
  }

  var OPS = [
    { id: "<=", label: "At Most" },
    { id: "=", label: "Exactly" },
    { id: ">=", label: "At Least" }
  ];

  function table(id, name, rows, defaults, options) {
    expand(rows);
    rows.sort(byColor);
    var variant = {
      id: id,
      name: name,
      own: rows,
      bonuses: rows,
      order: {},
      caps: {},
      tops: {},
      byName: {},
      effect: null,
      slot: null,
      levelOf: null,
      presets: []
    };
    index(variant);
    variant.presets = (defaults || []).map(function (row) {
      return defaultPreset(variant, row[0], row[1], row[2]);
    });
    return variant;
  }

  function index(variant) {
    var order = {};
    var caps = {};
    var tops = {};
    var byName = {};
    variant.bonuses.forEach(function (row, i) {
      order[row.name] = i;
      caps[row.name] = row.max;
      tops[row.name] = row.top;
      byName[row.name] = row;
    });
    variant.order = order;
    variant.caps = caps;
    variant.tops = tops;
    variant.byName = byName;
    variant.effect = function (bonusName, level) {
      var bonus = byName[bonusName];
      if (!bonus || !level) return "";
      return bonus.text[Math.min(level, bonus.max) - 1] || "";
    };
    variant.slot = function (bonusName, level) {
      var bonus = byName[bonusName];
      if (!bonus) return null;
      var n = Math.trunc(Number(level));
      if (!isFinite(n) || n < 1) n = bonus.top;
      return { name: bonusName, level: Math.min(bonus.top, n) };
    };
    // Reads the first number in an effect, so "3-stud fire for 4 s" is level 1 at
    // 3. An effect with no number is named by its level instead.
    variant.levelOf = function (bonusName, amount) {
      var bonus = byName[bonusName];
      if (!bonus) return null;
      for (var i = 0; i < bonus.text.length; i++) {
        var found = String(bonus.text[i]).match(/-?[0-9]+(?:\.[0-9]+)?/);
        var value = found ? Number(found[0]) : i + 1;
        if (value === amount) return i + 1;
      }
      return null;
    };
  }

  // A build is [bonus, amount] pairs; anything left out is "Any", and "no" rules
  // the bonus out. `options` overrides the standing allowances.
  function defaultPreset(variant, name, build, options) {
    var targets = {};
    variant.bonuses.forEach(function (bonus) { targets[bonus.name] = "any"; });
    build.forEach(function (row) {
      if (row[1] === "no") {
        targets[row[0]] = "no";
        return;
      }
      var level = variant.levelOf(row[0], row[1]);
      if (!level) return;
      targets[row[0]] = "=" + level;
    });
    var extra = options || {};
    function allow(key, fallback) {
      return extra[key] === undefined ? fallback : extra[key];
    }
    return {
      name: name,
      pick: PICK,
      allowInclude: allow("allowInclude", 1),
      allowExclude: allow("allowExclude", 0),
      allowOverflow: allow("allowOverflow", 0),
      targets: targets
    };
  }

  var WEAPON = table("weapon", "Weapon", [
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

  var VARIANTS = [
    WEAPON,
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
    ], [
      ["Throwing Axe", [
        ["Effect Duration", "no"],
        ["Recharge", -50],
        ["Blast Radius", "no"],
        ["Throwable Damage", 60],
        ["Lingering Fire", 4],
        ["Cluster", 5],
        ["Extra Charge", 1]
      ], { allowOverflow: 1 }],
      ["Cryo Canister", [
        ["Effect Duration", 90],
        ["Recharge", -50],
        ["Blast Radius", 50],
        ["Throwable Damage", "no"],
        ["Lingering Fire", "no"],
        ["Cluster", 5],
        ["Extra Charge", 1]
      ]],
      ["Lure Beacon", [
        ["Effect Duration", 90],
        ["Recharge", -50],
        ["Blast Radius", 50],
        ["Throwable Damage", "no"],
        ["Lingering Fire", 4],
        ["Cluster", "no"],
        ["Extra Charge", 1]
      ], { allowOverflow: 1 }]
    ]),
    table("demolition", "Demolition", [
      { name: "Damage", color: "red", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Swing Speed", color: "red", values: [8, 16, 24], step: 8, peak: 40, fmt: "+{v}%" },
      { name: "Wide Sweep", color: "blue", values: [1, 2, 3], step: 1, peak: 4, fmt: function (v) {
        return "+" + v + (v === 1 ? " stud" : " studs") + " of sweep";
      } },
      { name: "Excavation", color: "blue", values: [5, 10, 15], step: 5, peak: 25, fmt: "+{v}%" },
      { name: "Blast Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Fuel Tank", color: "green", values: [15, 30, 45], step: 15, peak: 75, fmt: "+{v}%" },
      { name: "Seismic Strike", color: "purple", text: ["6-stud shockwave on rock"] },
      { name: "Bloodfuel", color: "purple", text: ["25% of the tank a kill"] },
      { name: "Incendiary Bit", color: "orange", values: [4, 7, 10], step: 3, peak: 14, fmt: "{v} burn a second" },
      { name: "Aftershock", color: "purple", text: ["A second, smaller blast"] },
      { name: "Extra Charge", color: "purple", text: ["+1 charge"] }
    ], [
      ["Pickaxe", [
        ["Damage", 50],
        ["Swing Speed", 40],
        ["Wide Sweep", 4],
        ["Excavation", 25],
        ["Blast Radius", "no"],
        ["Fuel Tank", "no"],
        ["Bloodfuel", "no"],
        ["Incendiary Bit", "no"],
        ["Seismic Strike", 6],
        ["Aftershock", "no"],
        ["Extra Charge", "no"]
      ]],
      ["Drill", [
        ["Damage", 50],
        ["Swing Speed", "no"],
        ["Wide Sweep", "no"],
        ["Excavation", 25],
        ["Blast Radius", "no"],
        ["Fuel Tank", 75],
        ["Bloodfuel", 25],
        ["Incendiary Bit", 14],
        ["Seismic Strike", "no"],
        ["Aftershock", "no"],
        ["Extra Charge", "no"]
      ]],
      ["C4", [
        ["Damage", 50],
        ["Swing Speed", "no"],
        ["Wide Sweep", "no"],
        ["Excavation", 25],
        ["Blast Radius", 50],
        ["Fuel Tank", "no"],
        ["Bloodfuel", "no"],
        ["Incendiary Bit", "no"],
        ["Seismic Strike", "no"],
        ["Aftershock", 1],
        ["Extra Charge", 1]
      ], { allowOverflow: 1 }]
    ]),
    table("melee", "Melee", [])
  ];

  var BY_ID = {};
  VARIANTS.forEach(function (row) { BY_ID[row.id] = row; });

  function variant(id) {
    return BY_ID[id] || VARIANTS[0];
  }

  function variantId(id) {
    return BY_ID[id] ? id : VARIANTS[0].id;
  }

  function roman(level) {
    return ROMAN[level] || String(level);
  }

  function range(low, high) {
    return low === high ? String(low) : low + " - " + high;
  }

  function quality(level) {
    var n = Math.trunc(Number(level));
    if (!isFinite(n) || n < 1) return 0;
    return Math.min(QUALITY, n);
  }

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

  function targetOptions(max) {
    var out = ["no", "any"];
    for (var n = 1; n <= max; n++) {
      OPS.forEach(function (op) { out.push(op.id + n); });
    }
    return out;
  }

  function targetValue(target) {
    if (target === "no" || target === "any") return target;
    return String(Number(String(target).replace(/[^0-9]/g, "")));
  }

  // Fewest and most entries that can fill a target, as [low, high].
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
