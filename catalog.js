// Game data the page treats as fixed: bonus list, per-bonus caps, and colors.
var Catalog = (function () {
  "use strict";

  var BONUSES = [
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

  // Comparators a numeric target can carry, and the values they apply to.
  var OPS = [["<=", "\u2264", "At Most"], ["=", "=", "Exactly"], [">=", "\u2265", "At Least"]];
  var VALUES = [["no", "No"], ["any", "Any"], ["1", "1"], ["2", "2"]];

  var CAPS = {};
  var ORDER = {};

  BONUSES.forEach(function (row, i) {
    CAPS[row[0]] = row[1];
    ORDER[row[0]] = i;
  });

  // Every target string this bonus can hold. A value above the cap is dropped
  // because it could never be filled.
  function targetOptions(cap) {
    var out = ["no", "any"];
    VALUES.forEach(function (row) {
      var n = Number(row[0]);
      if (!n || n > cap) return;
      OPS.forEach(function (op) { out.push(op[0] + n); });
    });
    return out;
  }

  function valueOptions(cap) {
    return VALUES.filter(function (row) {
      var n = Number(row[0]);
      return !n || n <= cap;
    });
  }

  // The box shows the value alone; the comparator lives in the buttons beside it.
  function targetValue(target) {
    if (target === "no" || target === "any") return target;
    return String(Number(String(target).replace(/[^0-9]/g, "")));
  }

  function targetOp(target) {
    if (target === "no" || target === "any") return null;
    var hit = OPS.filter(function (row) { return String(target).indexOf(row[0]) === 0; })[0];
    return hit ? hit[0] : null;
  }

  function makeTarget(value, op) {
    if (value === "no" || value === "any") return value;
    var known = OPS.some(function (row) { return row[0] === op; });
    return (known ? op : ">=") + Number(value);
  }

  return {
    BONUSES: BONUSES,
    CAPS: CAPS,
    ORDER: ORDER,
    OPS: OPS,
    targetOptions: targetOptions,
    valueOptions: valueOptions,
    targetValue: targetValue,
    targetOp: targetOp,
    makeTarget: makeTarget
  };
})();
