// Ranks every set of `pick` augments by how well it fits the targets.
var Search = (function () {
  "use strict";

  var LIMIT = 500;   // best matches kept in memory
  var OPEN = Infinity; // allowance that never runs out, for the closest-fit pass

  // Keys are nested arrays, so compare element by element.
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

  // [low, high, rejectedBucket, cap]. "No" rejects past the ceiling into Unmet
  // Excludes; everything else sends it to Totally Wasted.
  function parseTarget(value, cap) {
    var text = String(value == null ? "any" : value);
    var n = Number(text.replace(/[^0-9]/g, ""));
    if (text === "no") return [0, 0, 0, cap];
    if (!isFinite(n) || !n) return [0, cap, 1, cap];
    if (text.indexOf("<=") === 0) return [0, Math.min(n, cap), 1, cap];
    if (text.indexOf(">=") === 0) return [Math.min(n, cap), cap, 1, cap];
    if (text.indexOf("=") === 0) return [Math.min(n, cap), Math.min(n, cap), 1, cap];
    return [0, cap, 1, cap];
  }

  // One row per bonus, plus the fewest entries that can fill it.
  function plan(variant, targets) {
    var rows = [];
    var bonuses = variant.bonuses;
    for (var i = 0; i < bonuses.length; i++) {
      var target = targets[bonuses[i].name];
      var row = parseTarget(target, bonuses[i].max);
      row.push(Catalog.entryRange(target, bonuses[i].top, bonuses[i].max)[0]);
      rows.push(row);
    }
    return rows;
  }

  // [short, unwanted, overflow] for one bonus.
  function split(slot, have) {
    var short = have < slot[0] ? slot[0] - have : 0;
    var above = have > slot[1] ? have - slot[1] : 0;
    return slot[2] === 0 ? [short, above, 0] : [short, 0, above];
  }

  // Allowances count bonuses, not levels.
  function tally(counts, slots) {
    var short = 0;
    var unwanted = 0;
    var overflow = 0;
    var disc = [];
    for (var i = 0; i < slots.length; i++) {
      var gap = split(slots[i], counts[i]);
      if (gap[0]) short += 1;
      if (gap[1]) unwanted += 1;
      if (gap[2]) overflow += 1;
      for (var s = 0; s < gap[0]; s++) disc.push([i, 0]);
      for (var u = 0; u < gap[1] + gap[2]; u++) disc.push([i, 1]);
    }
    return [short, unwanted, overflow, disc];
  }

  function knownOf(variant, aug) {
    var out = [];
    for (var i = 0; i < aug.bonuses.length; i++) {
      var slot = aug.bonuses[i];
      if (slot && variant.order[slot.name] !== undefined) {
        out.push({ name: slot.name, level: slot.level });
      }
    }
    return out;
  }

  // Everything needed to draw one result row.
  function describe(variant, combo, slots, data) {
    var bonuses = variant.bonuses;
    var order = variant.order;
    var counts = new Array(bonuses.length).fill(0);
    var parts = [];
    for (var i = 0; i < bonuses.length; i++) parts.push([]);
    for (var k = 0; k < combo.length; k++) {
      var held = data[combo[k]].bonuses;
      for (var e = 0; e < held.length; e++) {
        var slot = held[e];
        if (!slot) continue;
        var at = order[slot.name];
        if (at === undefined) continue;
        parts[at].push(slot.level);
        counts[at] = Math.min(counts[at] + slot.level, bonuses[at].max);
      }
    }
    // A bonus lands on exactly one row: signed if it misses or overfills, unsigned
    // if it answers its target.
    var plus = [];
    var minus = [];
    var wanted = [];
    var outside = 0;
    for (var index = 0; index < slots.length; index++) {
      var name = bonuses[index].name;
      var have = counts[index];
      var made = parts[index];
      var cap = bonuses[index].max;
      var room = cap;
      var partial = 0;
      for (var m = 0; m < made.length; m++) {
        var level = made[m];
        if (level <= 0) continue;
        if (room <= 0) break;
        if (level > room) partial += level - room;
        room -= level;
      }
      var gap = split(slots[index], have);
      if (gap[1] || gap[2]) outside += 1;
      if (gap[0]) {
        minus.push({ name: name, level: gap[0], parts: [], partial: 0 });
      } else if (!have) {
        continue;
      } else if (gap[1] || gap[2] || made.length > slots[index][4]) {
        plus.push({ name: name, level: have, parts: made, partial: partial });
      } else {
        wanted.push({ name: name, level: have, parts: made, partial: partial });
      }
    }
    var pieces = [];
    for (var c = 0; c < combo.length; c++) {
      pieces.push({
        n: combo[c] + 1,
        excluded: !!data[combo[c]].excluded,
        bonuses: knownOf(variant, data[combo[c]])
      });
    }
    return {
      plus: plus,
      minus: minus,
      wanted: wanted,
      outside: outside,
      pieces: pieces
    };
  }

  // Augments that may take part, each as a sorted list of [bonusIndex, level].
  function pool(variant, augments, ignoreExcludes) {
    var picks = [];
    var excluded = 0;
    for (var i = 0; i < augments.length; i++) {
      var aug = augments[i];
      var held = [];
      for (var e = 0; e < aug.bonuses.length; e++) {
        var slot = aug.bonuses[e];
        if (!slot) continue;
        var at = variant.order[slot.name];
        if (at !== undefined) held.push([at, slot.level]);
      }
      held.sort(function (a, b) { return a[0] - b[0]; });
      if (aug.excluded) {
        excluded += 1;
        if (!ignoreExcludes) continue;
      }
      if (!held.length) continue;
      picks.push({ index: i, bonuses: held, excluded: !!aug.excluded });
    }
    return { picks: picks, excluded: excluded };
  }

  // Targets no set of `pick` augments could ever fill.
  function ceiling(variant, picks, slots, pick) {
    var per = [];
    for (var i = 0; i < variant.bonuses.length; i++) per.push([]);
    for (var k = 0; k < picks.length; k++) {
      var seen = {};
      var held = picks[k].bonuses;
      for (var h = 0; h < held.length; h++) {
        var index = held[h][0];
        seen[index] = Math.min((seen[index] || 0) + held[h][1], slots[index][3]);
      }
      for (var at in seen) per[at].push(seen[at]);
    }
    var rows = [];
    for (var s = 0; s < slots.length; s++) {
      var need = slots[s][0];
      if (!need) continue;
      var sizes = per[s].slice().sort(function (a, b) { return b - a; });
      var best = 0;
      for (var n = 0; n < Math.min(pick, sizes.length); n++) best += sizes[n];
      var most = Math.min(best, slots[s][3]);
      if (need > most) {
        rows.push({ name: variant.bonuses[s].name, need: need, most: most, cap: slots[s][3] });
      }
    }
    return rows;
  }

  function reachOf(row, slots) {
    var total = 0;
    for (var e = 0; e < row.bonuses.length; e++) {
      var index = row.bonuses[e][0];
      if (row.bonuses[e][1] > 0 && slots[index][0] > 0) total += 1;
    }
    return total;
  }

  function reaches(picks, slots) {
    var out = new Array(picks.length + 1).fill(0);
    for (var k = picks.length - 1; k >= 0; k--) {
      out[k] = Math.max(out[k + 1], reachOf(picks[k], slots));
    }
    return out;
  }

  // The best LIMIT keys seen so far, in a heap rooted at the worst.
  function Best(limit) {
    this.limit = limit || LIMIT;
    this.rows = [];
  }

  Best.prototype.offer = function (key, entry) {
    var rows = this.rows;
    if (rows.length < this.limit) {
      rows.push([key, entry]);
      this.rise(rows.length - 1);
      return;
    }
    if (compare(key, rows[0][0]) >= 0) return;
    rows[0] = [key, entry];
    this.sink(0);
  };

  Best.prototype.rise = function (i) {
    var rows = this.rows;
    while (i > 0) {
      var parent = (i - 1) >> 1;
      if (compare(rows[parent][0], rows[i][0]) >= 0) break;
      var tmp = rows[parent];
      rows[parent] = rows[i];
      rows[i] = tmp;
      i = parent;
    }
  };

  Best.prototype.sink = function (i) {
    var rows = this.rows;
    var n = rows.length;
    for (;;) {
      var left = i * 2 + 1;
      var right = left + 1;
      var worst = i;
      if (left < n && compare(rows[left][0], rows[worst][0]) > 0) worst = left;
      if (right < n && compare(rows[right][0], rows[worst][0]) > 0) worst = right;
      if (worst === i) break;
      var tmp = rows[worst];
      rows[worst] = rows[i];
      rows[i] = tmp;
      i = worst;
    }
  };

  Best.prototype.trim = function () {
    this.rows.sort(function (a, b) { return compare(a[0], b[0]); });
  };

  // Every way to take `pick` augments, depth first, pruning on allowances.
  function eachSet(setup, onLeaf) {
    var pick = setup.pick;
    var picks = setup.picks;
    var slots = setup.slots;
    var reach = setup.reach;
    var counts = setup.counts;
    var combo = [];
    var size = picks.length;
    var allowIn = setup.allowInclude;
    var allowEx = setup.allowExclude;
    var allowOver = setup.allowOverflow;

    function walk(start, depth, missing, unwanted, overflow, skips, rest, wanted) {
      var room = pick - depth;
      if (room === 0) {
        onLeaf(tally(counts, slots), skips, rest, wanted, combo);
        return;
      }
      room -= 1;
      for (var k = start; k < size - room; k++) {
        var row = picks[k];
        var held = row.bonuses;
        var gain = 0, extra = 0, over = 0;
        var first = wanted;
        var idle = rest;
        var undo = [];
        for (var e = 0; e < held.length; e++) {
          var index = held[e][0];
          var cap = slots[index][3];
          if (counts[index] === 0) {
            if (slots[index][0] === 0 && cap > 0) idle += 1;
            else first += 1;
          }
          var before = split(slots[index], counts[index]);
          undo.push(counts[index]);
          counts[index] = Math.min(counts[index] + held[e][1], cap);
          var after = split(slots[index], counts[index]);
          if (before[0] && !after[0]) gain += 1;
          if (!before[1] && after[1]) extra += 1;
          if (!before[2] && after[2]) over += 1;
        }
        var miss = missing - gain;
        var bad = unwanted + extra;
        var waste = overflow + over;
        if (bad <= allowEx && waste <= allowOver && miss - room * reach[k + 1] <= allowIn) {
          combo.push(row.index);
          walk(k + 1, depth + 1, miss, bad, waste, skips + (row.excluded ? 1 : 0), idle, first);
          combo.pop();
        }
        // Reverse order: one augment may list the same bonus twice.
        for (var back = held.length - 1; back >= 0; back--) {
          counts[held[back][0]] = undo[back];
        }
      }
    }

    walk(0, 0, setup.needTotal, 0, 0, 0, 0, 0);
  }

  function entryOf(t, skips, rest, wanted, combo) {
    return [t[0], t[1], t[2], t[3], skips, rest, wanted, combo];
  }

  function fitKey(entry) {
    return [entry[0], entry[1], entry[2], entry[3], entry[4], entry[5], -entry[6], entry[7]];
  }

  function gapKey(entry, allowIn, allowEx, allowOver) {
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

  function search(opts) {
    var pick = opts.pick;
    var allowIn = opts.allowInclude;
    var allowEx = opts.allowExclude;
    var allowOver = opts.allowOverflow;
    var data = opts.augments;
    var variant = opts.variant || Catalog.VARIANTS[0];
    var span = variant.bonuses.length;

    var pooled = pool(variant, data, opts.ignoreExcludes);
    var picks = pooled.picks;
    var slots = plan(variant, opts.targets);
    var head = {
      pick: pick,
      available: picks.length,
      excluded: pooled.excluded,
      usedExcluded: !!opts.ignoreExcludes,
      impossible: ceiling(variant, picks, slots, pick)
    };
    var none = { ...head, met: false, short: false, total: 0, rows: [] };

    if (picks.length < pick) return { ...none, short: true };

    var needTotal = 0;
    for (var i = 0; i < slots.length; i++) if (slots[i][0]) needTotal += 1;

    var setup = {
      pick: pick,
      picks: picks,
      slots: slots,
      reach: reaches(picks, slots),
      counts: new Array(span).fill(0),
      needTotal: needTotal,
      allowInclude: allowIn,
      allowExclude: allowEx,
      allowOverflow: allowOver
    };

    // First pass: sets inside every allowance.
    var met = new Best();
    var total = 0;
    eachSet(setup, function (t, skips, rest, wanted, combo) {
      total += 1;
      var entry = entryOf(t, skips, rest, wanted, combo.slice());
      met.offer(fitKey(entry), entry);
    });
    met.trim();

    if (total) {
      return {
        ...head,
        met: true,
        short: false,
        total: total,
        rows: met.rows.map(function (row) { return describe(variant, row[1][7], slots, data); })
      };
    }

    // Nothing fits: rank everything by how far short it falls.
    var near = new Best();
    setup.allowInclude = OPEN;
    setup.allowExclude = OPEN;
    setup.allowOverflow = OPEN;
    setup.counts = new Array(span).fill(0);
    eachSet(setup, function (t, skips, rest, wanted, combo) {
      var entry = entryOf(t, skips, rest, wanted, combo.slice());
      near.offer(gapKey(entry, allowIn, allowEx, allowOver), entry);
    });
    near.trim();

    if (!near.rows.length) return none;

    // Keep only the sets sharing the best shortfall, then rank by fit.
    var bestKey = near.rows[0][0];
    near.rows = near.rows.filter(function (row) {
      for (var i = 0; i < 6; i++) {
        if (compare(row[0][i], bestKey[i]) !== 0) return false;
      }
      return true;
    });
    near.trim();

    return {
      ...head,
      met: false,
      short: false,
      total: 0,
      rows: near.rows.map(function (row) { return describe(variant, row[1][7], slots, data); })
    };
  }

  return { search: search };
})();
