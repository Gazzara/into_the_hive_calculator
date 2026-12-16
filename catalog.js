// Game data the page treats as fixed: effect list, per-effect caps, and colors.
var Catalog = (function () {
  "use strict";

  var EFFECTS = [
    ["Damage", 2, "red"],
    ["Fire Rate", 2, "red"],
    ["Weak Spot Damage", 2, "red"],
    ["Explosive Rounds", 1, "orange"],
    ["Chain Lightning", 2, "orange"],
    ["Bleed", 2, "orange"],
    ["Reload Speed", 2, "green"],
    ["Magazine Size", 2, "green"],
    ["Piercing", 2, "green"],
    ["Ricochet", 2, "blue"],
    ["Ultimate Charge", 2, "blue"],
    ["Sidearm", 1, "purple"],
    ["Auto Loader", 1, "purple"]
  ];

  var TARGETS = [
    ["no", "No"],
    ["any", "Any"],
    ["=1", "=1"],
    [">=1", "\u22651"],
    ["=2", "=2"]
  ];

  var CAPS = {};
  var ORDER = {};

  EFFECTS.forEach(function (row, i) {
    CAPS[row[0]] = row[1];
    ORDER[row[0]] = i;
  });

  // "=2" would be unfillable on an effect that caps at one copy.
  function targetOptions(cap) {
    return TARGETS
      .filter(function (row) { return row[0] !== "=2" || cap >= 2; })
      .map(function (row) { return [row[0], row[1]]; });
  }

  return {
    EFFECTS: EFFECTS,
    CAPS: CAPS,
    ORDER: ORDER,
    targetOptions: targetOptions
  };
})();
