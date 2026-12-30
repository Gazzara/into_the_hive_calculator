// Game data: the five kinds of augment, their bonuses, and what each level is worth.
var Catalog = (function () {
  "use strict";

  var ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  var SLOTS = 3;   // bonus slots on one augment
  var PICK = 3;    // augments a weapon holds, and so the most a set can pick
  // A weapon takes PICK augments of SLOTS entries each, which is every bonus
  // entry a set can hold, so no allowance can usefully ask for more misses.
  var ENTRIES = PICK * SLOTS;

  // Quality is the level a bonus is held at. The game names six tiers, in this
  // order, and prints the name in the tier's own color. A level above the last
  // named tier keeps the last tier's placeholder, so the scale still has a stop.
  var TIERS = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic"];
  var QUALITY = TIERS.length + 1;

  // The number at each level. Levels climb by `step` from the last listed value to
  // `peak`. A text ladder takes the first number in each line. A ladder that runs
  // downward counts as its magnitude. `value` overrides all of that, for an
  // effect that is simply on or off.
  function rungs(row) {
    if (row.value !== undefined) return [row.value];
    if (!row.values) {
      return row.text.map(function (line, i) {
        var found = String(line).match(/-?[0-9]+(?:\.[0-9]+)?/);
        return found ? Number(found[0]) : i + 1;
      });
    }
    var out = row.values.slice();
    if (!row.step) return out;
    var last = row.values[row.values.length - 1];
    var down = row.step < 0;
    for (var n = 1; out.length < 64; n++) {
      var raw = last + row.step * n;
      var value = down ? Math.max(row.peak, raw) : Math.min(row.peak, raw);
      out.push(value);
      if (value === row.peak) break;
    }
    return out;
  }

  function format(row, numbers) {
    if (!row.fmt) return row.text.slice();
    var put = typeof row.fmt === "function"
      ? row.fmt
      : function (value) { return row.fmt.replace("{v}", value); };
    return numbers.map(put);
  }

  // `top` is the highest level that rolls; `max` is the highest worth holding.
  // `amounts` is what each level is worth, which is what a target is set in.
  function expand(rows) {
    rows.forEach(function (row) {
      var numbers = rungs(row);
      row.text = row.text ? row.text.slice() : format(row, numbers);
      row.amounts = numbers.map(Math.abs);
      row.top = row.values ? row.values.length : row.text.length;
      row.max = row.text.length;
      row.topAmount = row.amounts[row.top - 1];
      row.maxAmount = row.amounts[row.max - 1];
    });
    return rows;
  }

  // What a color means, so a trait can be placed without guessing. The game does
  // not name these; they only make a table scannable. Every list reads in this order.
  //
  //   red    hits harder, swings or fires faster, reaches further
  //   orange an offensive effect on top of a hit: burn, bleed, shock
  //   green  sustain: reload, capacity, duration, cooldown, health, shields
  //   blue   a special ability's own numbers
  //   purple a perk, held as one entry: it is on or it is not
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
      pool: (options && options.pool) || [],
      // Pooled traits this variant cannot use, so they are left out of the merge.
      skip: (options && options.skip) || [],
      bonuses: rows,
      order: {},
      caps: {},
      tops: {},
      byName: {},
      effect: null,
      slot: null,
      presets: []
    };
    // A variant may take another kind's augments, which brings their traits along.
    // A trait both kinds carry is one effect, so it gets one row, keeping this
    // variant's ladder. `also` covers the ones the two kinds spell differently.
    variant.open = function () {
      var skip = {};
      (variant.skip || []).forEach(function (name) { skip[name] = true; });
      var all = variant.own.slice();
      var aliases = {};
      // Every name this variant's own rows answer to, so a pooled row can be
      // recognised as the same effect under another name.
      var same = {};
      variant.own.forEach(function (row) {
        (row.also || []).forEach(function (other) { same[other] = row.name; });
      });
      variant.pool.forEach(function (other) {
        other.bonuses.forEach(function (row) {
          if (skip[row.name]) return;
          var under = same[row.name] || row.name;
          var at = -1;
          for (var i = 0; i < all.length; i++) {
            if (all[i].name === under) { at = i; break; }
          }
          if (at >= 0) {
            aliases[row.name] = all[at].name;
            // A second name for the same effect is shown in brackets after the
            // first, so the row reads as the one effect it is. The row's own name
            // stays the key.
            if (row.name !== all[at].name) {
              all[at].label = all[at].name + " (" + row.name + ")";
            }
            return;
          }
          all.push({
            name: row.name,
            color: row.color,
            text: row.text.slice(),
            amounts: row.amounts.slice(),
            top: row.top,
            max: row.max,
            topAmount: row.topAmount,
            maxAmount: row.maxAmount
          });
        });
      });
      // One list, in the color order every table reads in.
      all.sort(byColor);
      variant.bonuses = all;
      variant.aliases = aliases;
      index(variant);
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
    // The row a name lands on, following any "same effect under another name"
    // alias, so a weapon augment slotted on melee is read with the melee row.
    variant.rowOf = function (bonusName) {
      var alias = variant.aliases && variant.aliases[bonusName];
      return byName[alias || bonusName] || null;
    };
    variant.effect = function (bonusName, level) {
      var bonus = variant.rowOf(bonusName);
      if (!bonus || !level) return "";
      return bonus.text[Math.min(level, bonus.max) - 1] || "";
    };
    // What one level of a bonus is worth, which is what a target is set in.
    variant.amount = function (bonusName, level) {
      var bonus = variant.rowOf(bonusName);
      if (!bonus || !level) return 0;
      return bonus.amounts[Math.min(level, bonus.max) - 1] || 0;
    };
    // The level a bonus is stored at: the level given, or the top of the ladder
    // when none, clamped to what rolls. An alias keeps its own spelling.
    variant.slot = function (bonusName, level) {
      var bonus = variant.rowOf(bonusName);
      if (!bonus) return null;
      var n = Math.trunc(Number(level));
      if (!isFinite(n) || n < 1) n = bonus.top;
      return { name: bonusName, level: Math.min(bonus.top, n) };
    };
    // The level whose amount is closest to this amount. Levels are the display;
    // amounts are what a target and the search compare. A ladder that runs
    // downward is matched on magnitude, so a preset can say -50.
    variant.levelAt = function (bonusName, amount) {
      var bonus = variant.rowOf(bonusName);
      if (!bonus || !bonus.amounts.length) return 0;
      var best = 1;
      var gap = Infinity;
      for (var i = 0; i < bonus.amounts.length; i++) {
        var diff = Math.abs(bonus.amounts[i] - Math.abs(amount));
        if (diff < gap) {
          gap = diff;
          best = i + 1;
        }
      }
      return best;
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
      // A build names the amount, which is what a target is set in.
      var bonus = variant.byName[row[0]];
      if (!bonus) return;
      var want = Math.abs(Number(row[1]));
      if (!isFinite(want) || bonus.amounts.indexOf(want) < 0) return;
      targets[row[0]] = "=" + want;
    });
    var extra = options || {};
    function allow(key, fallback) {
      return extra[key] === undefined ? fallback : extra[key];
    }
    return {
      name: name,
      pick: PICK,
      allowInclude: allow("allowInclude", 0),
      allowExclude: allow("allowExclude", 0),
      allowOverflow: allow("allowOverflow", 0),
      targets: targets
    };
  }

  // The game's own sprite for each bonus, by file name under icons/. A bonus left
  // out draws ICON_DEFAULT, which is the game's fallback too.
  var ICONS = {
    "Damage": "lightning",
    "Fire Rate": "fire_rate",
    "Weak Spot Damage": "target",
    "Explosive Rounds": "explosion",
    "Reload Speed": "reload_speed",
    "Magazine Size": "battery",
    "Ricochet": "ricochet",
    "Duration": "shield",
    "Turret Health": "health",
    "Effect Duration": "effect_duration",
    "Recharge": "recharge",
    "Blast Radius": "target",
    "Extra Charge": "battery",
    "Bloodfuel": "health",
    "Braced": "health",
    "Shield Siphon": "shield",
    "Excavation": "target",
    "Executioner": "lightning",
    "Overload": "explosion",
    "Second Awakening": "battery",
    "Twin Edge": "battery",
    "Fuel Tank": "battery",
    "Seismic Strike": "explosion",
    "Throwable Damage": "lightning",
    "Turret Damage": "lightning",
    "Turret Fire Rate": "fire_rate",
    "Cooldown": "cooldown",
    "Radius": "target"
  };
  var ICON_DEFAULT = "default";

  // Names for one effect, so a single file answers both. Filled from the `also`
  // lists below, e.g. Fire Rate and Swing Speed.
  var SAME = [];

  function icon(name) {
    if (ICONS[name]) return ICONS[name];
    for (var i = 0; i < SAME.length; i++) {
      if (SAME[i].indexOf(name) < 0) continue;
      for (var j = 0; j < SAME[i].length; j++) {
        if (ICONS[SAME[i][j]]) return ICONS[SAME[i][j]];
      }
    }
    return ICON_DEFAULT;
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
    { name: "Chain Lightning", color: "orange", values: [2, 3, 4, 5], step: 1, peak: 6, fmt: "{v} arcs, 15 base electric" },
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
      { name: "Turret Damage", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Turret Fire Rate", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Shock Dome", color: "red", values: [4, 8, 12], step: 4, peak: 16, fmt: "{v} damage per second" },
      { name: "Fire Rounds", color: "orange", values: [4, 7, 10], step: 3, peak: 14, fmt: "{v} base burn" },
      { name: "Duration", color: "green", values: [15, 30, 45], step: 15, peak: 90, fmt: "+{v}%" },
      { name: "Cooldown", color: "green", values: [-10, -20, -30], step: -10, peak: -50, fmt: "{v}%" },
      { name: "Turret Health", color: "green", values: [20, 40, 60], step: 20, peak: 100, fmt: "+{v}%" },
      { name: "Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Twin Turret", color: "purple", text: ["Two turrets down"] }
    ], [
      ["Shock Trap", [
        ["Turret Damage", "no"],
        ["Turret Fire Rate", "no"],
        ["Shock Dome", "no"],
        ["Fire Rounds", "no"],
        ["Duration", 90],
        ["Cooldown", -50],
        ["Turret Health", "no"],
        ["Radius", 50],
        ["Twin Turret", "no"]
      ]],
      ["Dome Shield", [
        ["Turret Damage", "no"],
        ["Turret Fire Rate", "no"],
        ["Shock Dome", 16],
        ["Fire Rounds", "no"],
        ["Duration", 90],
        ["Cooldown", -50],
        ["Turret Health", "no"],
        ["Radius", 50],
        ["Twin Turret", "no"]
      ]]
    ]),
    table("throwable", "Throwable", [
      { name: "Throwable Damage", color: "red", values: [10, 20, 30], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Lingering Fire", color: "orange", text: [
        "3-stud fire for 4 s",
        "3.5-stud fire for 6 s",
        "4-stud fire for 8 s"
      ] },
      { name: "Effect Duration", color: "green", values: [15, 30, 45], step: 15, peak: 90, fmt: "+{v}%" },
      { name: "Recharge", color: "green", values: [-10, -20, -30], step: -10, peak: -50, fmt: "{v}%" },
      { name: "Blast Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Cluster", color: "blue", values: [2, 3, 4], step: 1, peak: 5, fmt: "{v} fragments" },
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
      ], { allowOverflow: 0 }],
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
      ], { allowOverflow: 0 }]
    ]),
    table("demolition", "Demolition", [
      { name: "Damage", color: "red", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Swing Speed", color: "red", values: [8, 16, 24], step: 8, peak: 40, fmt: "+{v}%" },
      { name: "Incendiary Bit", color: "orange", values: [4, 7, 10], step: 3, peak: 14, fmt: "{v} burn a second" },
      { name: "Fuel Tank", color: "green", values: [15, 30, 45], step: 15, peak: 75, fmt: "+{v}%" },
      { name: "Bloodfuel", color: "green", text: ["25% of the tank a kill"] },
      { name: "Wide Sweep", color: "blue", values: [1, 2, 3], step: 1, peak: 4, fmt: function (v) {
        return "+" + v + (v === 1 ? " stud" : " studs") + " of sweep";
      } },
      { name: "Excavation", color: "blue", values: [5, 10, 15], step: 5, peak: 25, fmt: "+{v}%" },
      { name: "Blast Radius", color: "blue", values: [10, 20, 30], step: 10, peak: 50, fmt: "+{v}%" },
      { name: "Seismic Strike", color: "purple", text: ["6-stud shockwave on rock"] },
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
      ], { allowOverflow: 0 }]
    ]),
    table("melee", "Melee", [
      { name: "Damage", color: "red", values: [5, 10, 15, 20], step: 5, peak: 40, fmt: "+{v}%" },
      { name: "Swing Speed", color: "red", values: [5, 10, 15, 20], step: 5, peak: 40, fmt: "+{v}%", also: ["Fire Rate"] },
      { name: "Weak Spot Damage", color: "red", values: [10, 20, 30, 40], step: 10, peak: 60, fmt: "+{v}%" },
      { name: "Bleed", color: "orange", values: [2, 3, 4, 5], step: 1, peak: 10, fmt: "{v} base bleed" },
      { name: "Searing Edge", color: "orange", values: [4, 6, 8, 10], step: 2, peak: 14, fmt: "{v} base burn" },
      { name: "Storm Edge", color: "orange", values: [2, 3, 4, 5], step: 1, peak: 6, fmt: "{v} arcs, 15 base electric", also: ["Chain Lightning"] },
      { name: "Braced", color: "green", values: [-5, -10, -15, -20], step: -5, peak: -30, fmt: "{v}% damage taken" },
      // Rolls I-IV and stops there: nothing above IV exists for this one.
      { name: "Shield Siphon", color: "green", values: [2, 3, 4, 5], fmt: "{v} shield a second of hits, up to 25% shield" },
      { name: "Reach", color: "blue", values: [0.25, 0.5, 0.75, 1], step: 0.25, peak: 1.5, fmt: function (v) {
        return "+" + v + (v === 1 ? " stud" : " studs") + ", +" + v * 20 + "\u00b0 sweep";
      } },
      { name: "Long Awakening", color: "blue", values: [1, 1.5, 2, 2.5], step: 0.5, peak: 4, fmt: "+{v} s awakened" },
      { name: "Special Ability Recharge", color: "blue", values: [5, 10, 15, 20], step: 5, peak: 40, fmt: "+{v}%", also: ["Reload Speed"] },
      // Single-level traits read as plain on/off, so a target is simply wanted or not.
      { name: "Executioner", color: "purple", text: ["Finishes small bugs under 20% (30% bleeding)"], value: 1 },
      { name: "Overload", color: "purple", text: ["3 hits or a kill: a 6-stud eruption"], value: 1 },
      { name: "Second Awakening", color: "purple", text: ["Awakens in the Secondary slot"] },
      { name: "Twin Edge", color: "purple", text: ["+1 special charge"] }
    ], [], { pool: [WEAPON], skip: ["Sidearm", "Auto Loader", "Magazine Size", "Explosive Rounds", "Ricochet", "Piercing"] })
  ];

  var BY_ID = {};
  VARIANTS.forEach(function (row) { BY_ID[row.id] = row; });
  // A row that answers to another name is one effect, so one sprite serves both.
  VARIANTS.forEach(function (variant) {
    variant.own.forEach(function (row) {
      if (row.also) SAME.push([row.name].concat(row.also));
    });
  });
  // Pools are resolved last, so a table can borrow from one declared after it.
  VARIANTS.forEach(function (row) { if (row.pool && row.pool.length) row.open(); });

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

  // The tier name a level is held at. A level past the last named tier has none,
  // so it is left unnamed rather than borrowing Mythic's name.
  function tier(level) {
    var n = quality(level);
    return n >= 1 && n <= TIERS.length ? TIERS[n - 1] : "";
  }

  // A target is the amount a set should reach, not a level: a level means a
  // different amount on each ladder. Amounts are magnitudes, so a downward
  // ladder compares like any other.
  function targetAmount(target) {
    if (target === "no" || target === "any") return target;
    return String(Number(String(target).replace(/[^0-9.]/g, "")));
  }

  // Every amount the ladder actually has, in ascending order. Stepping walks
  // this list; typing may land anywhere.
  function targetAmounts(bonus) {
    var seen = {};
    var out = [];
    bonus.amounts.forEach(function (amount) {
      if (seen[amount]) return;
      seen[amount] = true;
      out.push(amount);
    });
    out.sort(function (a, b) { return a - b; });
    return out.map(String);
  }

  // The rung closest to an amount. A target must name one the ladder has, so an
  // amount that sits between rungs is pulled onto the nearest.
  function nearestAmount(bonus, amount) {
    var best = bonus.amounts[0];
    var gap = Infinity;
    bonus.amounts.forEach(function (rung) {
      var diff = Math.abs(rung - amount);
      if (diff < gap) { gap = diff; best = rung; }
    });
    return best;
  }

  // Fewest and most entries that can fill a target, as [low, high]. One augment
  // supplies at most what its highest rolling level is worth.
  function entryRange(target, topAmount, maxAmount) {
    var text = String(target == null ? "any" : target);
    if (!topAmount || text === "no") return [0, 0];
    var full = Math.ceil(maxAmount / topAmount);
    if (text === "any") return [0, full];
    var n = Math.min(Math.max(0, Number(targetAmount(text)) || 0), maxAmount);
    var least = Math.ceil(n / topAmount);
    if (targetOp(text) === "<=") return [0, least];
    if (targetOp(text) === ">=") return [least, full];
    return [least, least];
  }

  function bonusCount(target, topAmount, maxAmount) {
    var bounds = entryRange(target, topAmount, maxAmount);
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
    // A blank or zero target is not an amount any ladder has, so it means the
    // bonus is ruled out rather than wanted at zero.
    var amount = Number(value);
    if (!isFinite(amount) || amount <= 0) return op === ">=" || op === ">" ? "any" : "no";
    var known = OPS.some(function (row) { return row.id === op; });
    return (known ? op : ">=") + amount;
  }

  return {
    VARIANTS: VARIANTS,
    SLOTS: SLOTS,
    PICK: PICK,
    ENTRIES: ENTRIES,
    OPS: OPS,
    variant: variant,
    variantId: variantId,
    roman: roman,
    icon: icon,
    bonusCount: bonusCount,
    entryRange: entryRange,
    quality: quality,
    tier: tier,
    targetAmounts: targetAmounts,
    targetAmount: targetAmount,
    targetOp: targetOp,
    nearestAmount: nearestAmount,
    makeTarget: makeTarget
  };
})();
