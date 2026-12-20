// Game data the page treats as fixed: the bonuses a weapon can carry, how many
// copies of each a target may ask for, and the color each one is drawn in.
var Catalog = (function () {
  "use strict";

  var BONUSES = [
    { name: "Damage", max: 2, color: "red" },
    { name: "Fire Rate", max: 2, color: "red" },
    { name: "Weak Spot Damage", max: 2, color: "red" },
    { name: "Explosive Rounds", max: 1, color: "orange" },
    { name: "Chain Lightning", max: 2, color: "orange" },
    { name: "Bleed", max: 2, color: "orange" },
    { name: "Reload Speed", max: 2, color: "green" },
    { name: "Magazine Size", max: 2, color: "green" },
    { name: "Piercing", max: 2, color: "green" },
    { name: "Ricochet", max: 2, color: "blue" },
    { name: "Ultimate Charge", max: 2, color: "blue" },
    { name: "Sidearm", max: 1, color: "purple" },
    { name: "Auto Loader", max: 1, color: "purple" }
  ];

  // Comparators a numeric target can carry, in the order the box lists them.
  var OPS = [
    { id: "<=", label: "At Most" },
    { id: "=", label: "Exactly" },
    { id: ">=", label: "At Least" }
  ];

  var CAPS = {};
  var ORDER = {};

  BONUSES.forEach(function (bonus, i) {
    CAPS[bonus.name] = bonus.max;
    ORDER[bonus.name] = i;
  });

  // The values the target box offers, "No" and "Any" included.
  function values(max) {
    var out = ["no", "any"];
    for (var n = 1; n <= max; n++) out.push(String(n));
    return out;
  }

  function label(value) {
    if (value === "no") return "No";
    if (value === "any") return "Any";
    return String(value);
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
    ORDER: ORDER,
    OPS: OPS,
    values: values,
    label: label,
    targetOptions: targetOptions,
    targetValue: targetValue,
    targetOp: targetOp,
    makeTarget: makeTarget
  };
})();
