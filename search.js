// Ranks every set of `pick` augments by how well it fits the targets.
var Search = (function () {
  "use strict";

  var LIMIT = 400;   // rows handed to the page; the true number of matches is still reported
  var BATCH = 4096;  // how many keys to gather before trimming back down to LIMIT
  var EFFECTS = Catalog.EFFECTS;
  var ORDER = Catalog.ORDER;
  var SPAN = EFFECTS.length;

  // Keys are nested arrays, so compare them element by element, shortest last.
  function compare(a, b) {
    var aList = Array.isArray(a);
    var bList = Array.isArray(b);
    if (aList || bList) {
      var left = aList ? a : [a];
      var right = bList ? b : [b];
      var len = Math.min(left.length, right.length);
      for (var i = 0; i < len; i++) {
        var diff = compare(left[i], right[i]);
        if (diff) return diff;
      }
      return left.length - right.length;
    }
    return a < b ? -1 : a > b ? 1 : 0;
  }

  // "No" and "Any" both mean "nothing wanted", but they differ in whether the
  // copies held are unwanted or merely capped.
  function parseTarget(value) {
    if (value === "no") return [0, true];
    if (value === "=1") return [1, true];
    if (value === "=2") return [2, true];
    if (value === ">=1") return [1, false];
    return [null, false];
  }

  // Per effect in canonical order: wanted, exact, cap.
  // A target above the cap can never be filled, so it is clamped down to the cap.
  function plan(targets) {
    var rows = [];
    for (var i = 0; i < EFFECTS.length; i++) {
      var name = EFFECTS[i][0];
      var cap = EFFECTS[i][1];
      var want = parseTarget(targets[name]);
      rows.push([want[0] === null ? null : Math.min(want[0], cap), want[1], cap]);
    }
    return rows;
  }

  // Sort the copies held of one effect into the three problems each allowance governs.
  //   short     copies missing from what the target asks for  -> Unmet Includes
  //   unwanted  copies of an effect marked No                 -> Unmet Excludes
  //   overflow  copies beyond an exact target, or beyond cap  -> Allow Overflow
  // Every copy lands in exactly one bucket, so the three add up to the copies held.
  function split(have, need, exact, cap) {
    if (need === null) return [0, 0, Math.max(0, have - cap)];
    if (need === 0) return [0, have, 0];
    if (have < need) return [need - have, 0, 0];
    if (exact) return [0, 0, have - need];
    return [0, 0, Math.max(0, have - cap)];
  }

  // How one further copy shifts each bucket, indexed by the count held before adding it.
  function shifts(slots) {
    var rows = [];
    for (var i = 0; i < slots.length; i++) {
      var need = slots[i][0];
      var exact = slots[i][1];
      var cap = slots[i][2];
      var row = [];
      for (var have = 0; have <= cap; have++) {
        var before = split(have, need, exact, cap);
        var after = split(have + 1, need, exact, cap);
        row.push([after[0] - before[0], after[1] - before[1], after[2] - before[2]]);
      }
      rows.push(row);
    }
    return rows;
  }

  function countsOf(combo, data) {
    var counts = [];
    for (var i = 0; i < SPAN; i++) counts.push(0);
    for (var k = 0; k < combo.length; k++) {
      var effects = data[combo[k]].effects;
      for (var e = 0; e < effects.length; e++) {
        var at = ORDER[effects[e]];
        if (at !== undefined) counts[at] += 1;
      }
    }
    return counts;
  }

  function tally(counts, slots) {
    var short = 0;
    var unwanted = 0;
    var overflow = 0;
    var disc = [];
    for (var i = 0; i < slots.length; i++) {
      var gap = split(counts[i], slots[i][0], slots[i][1], slots[i][2]);
      short += gap[0];
      unwanted += gap[1];
      overflow += gap[2];
      for (var s = 0; s < gap[0]; s++) disc.push([i, 0]);
      for (var u = 0; u < gap[1] + gap[2]; u++) disc.push([i, 1]);
    }
    return [short, unwanted, overflow, disc];
  }

  function knownOf(aug) {
    var out = [];
    for (var i = 0; i < aug.effects.length; i++) {
      var name = aug.effects[i];
      if (ORDER[name] !== undefined) out.push(name);
    }
    return out;
  }

  // Everything the page needs to draw one result row.
  function describe(combo, slots, data) {
    var counts = countsOf(combo, data);
    var plus = [];
    var minus = [];
    var rest = [];
    var wanted = [];
    for (var index = 0; index < slots.length; index++) {
      var name = EFFECTS[index][0];
      var have = counts[index];
      var gap = split(have, slots[index][0], slots[index][1], slots[index][2]);
      if (gap[0]) minus.push({ name: name, n: gap[0] });
      if (gap[1] || gap[2]) plus.push({ name: name, n: gap[1] + gap[2] });
      if (!have) continue;
      // Only the copies that answer the target belong on the small bottom row.
      // Anything beyond that, including every copy of an effect marked No,
      // is one of the other effects, so it goes on the big top row instead.
      var met = slots[index][0] ? Math.min(have, slots[index][0]) : 0;
      if (met) wanted.push({ name: name, suffix: met === 1 ? "" : " \u00d7" + met });
      var spare = have - met;
      if (spare) rest.push({ name: name, suffix: spare === 1 ? "" : " \u00d7" + spare });
    }
    var pieces = [];
    for (var c = 0; c < combo.length; c++) {
      pieces.push({
        n: combo[c] + 1,
        excluded: !!data[combo[c]].excluded,
        effects: knownOf(data[combo[c]])
      });
    }
    var order = pieces.map(function (piece) {
      return { n: piece.n, excluded: piece.excluded };
    });
    return { order: order, plus: plus, minus: minus, rest: rest, wanted: wanted, pieces: pieces };
  }

  // Augments that may take part, each reduced to the effect slots it fills.
  // An augment with no effect fills nothing, so it is left out rather than padding a set.
  // Effects are kept as a sorted list with repeats, so an augment that lists the
  // same effect twice still counts twice.
  function pool(augments, ignoreExcludes) {
    var rows = [];
    var excluded = 0;
    for (var i = 0; i < augments.length; i++) {
      var aug = augments[i];
      var held = [];
      for (var e = 0; e < aug.effects.length; e++) {
        var at = ORDER[aug.effects[e]];
        if (at !== undefined) held.push(at);
      }
      held.sort(function (a, b) { return a - b; });
      if (aug.excluded) {
        excluded += 1;
        if (!ignoreExcludes) continue;
      }
      if (!held.length) continue;
      rows.push([i, held, !!aug.excluded]);
    }
    return { picks: rows, excluded: excluded };
  }

  // The most copies of each effect that `pick` augments could supply between them.
  // A target above this can never be filled, which is worth saying outright.
  function ceiling(picks, slots, pick) {
    var per = [];
    for (var i = 0; i < SPAN; i++) per.push([]);
    for (var k = 0; k < picks.length; k++) {
      var seen = {};
      var held = picks[k][1];
      for (var h = 0; h < held.length; h++) {
        seen[held[h]] = (seen[held[h]] || 0) + 1;
      }
      for (var index in seen) {
        per[index].push(seen[index]);
      }
    }
    var rows = [];
    for (var s = 0; s < slots.length; s++) {
      var need = slots[s][0];
      if (!need) continue;
      var sizes = per[s].slice().sort(function (a, b) { return b - a; });
      var best = 0;
      for (var n = 0; n < Math.min(pick, sizes.length); n++) best += sizes[n];
      if (need > best) rows.push({ name: EFFECTS[s][0], need: need, most: best });
    }
    return rows;
  }

  // The LIMIT best keys seen so far, trimmed in batches so the walk stays cheap.
  function Best() {
    this.rows = [];
  }

  Best.prototype.offer = function (key, entry) {
    var last = this.rows[this.rows.length - 1];
    if (this.rows.length >= LIMIT && compare(key, last[0]) >= 0) return;
    this.rows.push([key, entry]);
    if (this.rows.length >= BATCH || this.rows.length > LIMIT) this.trim();
  };

  Best.prototype.trim = function () {
    this.rows.sort(function (a, b) { return compare(a[0], b[0]); });
    if (this.rows.length > LIMIT) this.rows.length = LIMIT;
  };

  function search(opts) {
    var pick = opts.pick;
    var allowIn = opts.allowInclude;
    var allowEx = opts.allowExclude;
    var allowOver = opts.allowOverflow;
    var data = opts.augments;

    var pooled = pool(data, opts.ignoreExcludes);
    var picks = pooled.picks;
    var slots = plan(opts.targets);
    var head = {
      pick: pick,
      available: picks.length,
      excluded: pooled.excluded,
      usedExcluded: !!opts.ignoreExcludes,
      impossible: ceiling(picks, slots, pick)
    };

    if (picks.length < pick) {
      return { ...head, met: false, short: true, gap: null, total: 0, rows: [] };
    }

    var shift = shifts(slots);
    var stop = slots.map(function (slot) { return slot[2]; });
    var needTotal = 0;
    for (var i = 0; i < slots.length; i++) if (slots[i][0]) needTotal += slots[i][0];
    var counts = [];
    for (var c = 0; c < SPAN; c++) counts.push(0);
    var size = picks.length;
    var combo = [];

    var met = new Best();
    var total = 0;

    function walk(start, depth, missing, unwanted, overflow, skips, rest, wanted) {
      var room = pick - depth;
      if (room === 0) {
        var t = tally(counts, slots);
        if (t[0] > allowIn || t[1] > allowEx || t[2] > allowOver) return;
        total += 1;
        var entry = [t[0], t[1], t[2], t[3], skips, rest, wanted, combo.slice()];
        var fitKey = [entry[0], entry[1], entry[2], entry[3], entry[4], entry[5], -entry[6], entry[7]];
        met.offer(fitKey, entry);
        return;
      }
      room -= 1;
      for (var k = start; k < size - room; k++) {
        var pickRow = picks[k];
        var held = pickRow[1];
        var isOut = pickRow[2];
        var gain = 0, extra = 0, over = 0;
        var first = wanted;
        var idle = rest;
        for (var e = 0; e < held.length; e++) {
          var index = held[e];
          var have = counts[index];
          if (have === 0) {
            if (slots[index][0] === null) idle += 1;
            else first += 1;
          }
          var step = shift[index][Math.min(have, stop[index])];
          gain -= step[0];
          extra += step[1];
          over += step[2];
          counts[index] += 1;
        }
        var miss = missing - gain;
        var bad = unwanted + extra;
        var waste = overflow + over;
        if (bad <= allowEx && waste <= allowOver && miss - 3 * room <= allowIn) {
          combo.push(pickRow[0]);
          walk(k + 1, depth + 1, miss, bad, waste, skips + (isOut ? 1 : 0), idle, first);
          combo.pop();
        }
        for (var e2 = 0; e2 < held.length; e2++) counts[held[e2]] -= 1;
      }
    }

    walk(0, 0, needTotal, 0, 0, 0, 0, 0);
    met.trim();

    if (total) {
      return {
        ...head,
        met: true,
        short: false,
        gap: null,
        total: total,
        rows: met.rows.map(function (row) { return describe(row[1][7], slots, data); })
      };
    }

    if (!allowIn && !allowEx && !allowOver) {
      return { ...head, met: false, short: false, gap: null, total: 0, rows: [] };
    }

    function gapKey(entry) {
      return [
        Math.max(0, entry[0] - allowIn),
        Math.max(0, entry[1] - allowEx),
        Math.max(0, entry[2] - allowOver),
        entry[0],
        entry[1],
        entry[2],
        entry[3],
        entry[4],
        entry[5],
        -entry[6],
        entry[7]
      ];
    }

    var near = new Best();

    function walkNear(start, depth, missing, unwanted, overflow, skips, rest, wanted) {
      var room = pick - depth;
      if (room === 0) {
        var t = tally(counts, slots);
        var entry = [t[0], t[1], t[2], t[3], skips, rest, wanted, combo.slice()];
        near.offer(gapKey(entry), entry);
        return;
      }
      room -= 1;
      for (var k = start; k < size - room; k++) {
        var pickRow = picks[k];
        var held = pickRow[1];
        var isOut = pickRow[2];
        var gain = 0, extra = 0, over = 0;
        var first = wanted;
        var idle = rest;
        for (var e = 0; e < held.length; e++) {
          var index = held[e];
          var have = counts[index];
          if (have === 0) {
            if (slots[index][0] === null) idle += 1;
            else first += 1;
          }
          var step = shift[index][Math.min(have, stop[index])];
          gain -= step[0];
          extra += step[1];
          over += step[2];
          counts[index] += 1;
        }
        var miss = missing - gain;
        var bad = unwanted + extra;
        var waste = overflow + over;
        combo.push(pickRow[0]);
        walkNear(k + 1, depth + 1, miss, bad, waste, skips + (isOut ? 1 : 0), idle, first);
        combo.pop();
        for (var e2 = 0; e2 < held.length; e2++) counts[held[e2]] -= 1;
      }
    }

    walkNear(0, 0, needTotal, 0, 0, 0, 0, 0);
    near.trim();

    if (!near.rows.length) {
      return { ...head, met: false, short: false, gap: null, total: 0, rows: [] };
    }

    var bestKey = near.rows[0][0];
    near.rows = near.rows.filter(function (row) {
      for (var i = 0; i < 6; i++) {
        if (compare(row[0][i], bestKey[i]) !== 0) return false;
      }
      return true;
    });
    near.trim();

    var best = near.rows[0][1];
    return {
      ...head,
      met: false,
      short: false,
      gap: { missing: best[0], unwanted: best[1], overflow: best[2] },
      total: 0,
      rows: near.rows.map(function (row) { return describe(row[1][7], slots, data); })
    };
  }

  return { search: search };
})();
