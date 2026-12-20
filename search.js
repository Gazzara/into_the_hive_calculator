// Ranks every set of `pick` augments by how well it fits the targets.
var Search = (function () {
  "use strict";

  var LIMIT = 400;   // best matches kept in memory; more than a few pages of them
  var BONUSES = Catalog.BONUSES;
  var ORDER = Catalog.ORDER;
  var SPAN = BONUSES.length;
  var OPEN = Infinity; // an allowance that never runs out, used by the closest-fit pass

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

  // Every target is a range of acceptable copy counts. "No" sends the copies it
  // rejects to Unmet Excludes; everything else sends them to Allow Overflow.
  //   no   0..0    any  0..cap   >=N  N..cap   =N  N..N   <=N  0..N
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

  // Per bonus in canonical order: lowest, highest, rejected bucket, cap.
  // A bound above the cap can never be reached, so it is clamped down to the cap.
  function plan(targets) {
    var rows = [];
    for (var i = 0; i < BONUSES.length; i++) {
      rows.push(parseTarget(targets[BONUSES[i].name], BONUSES[i].max));
    }
    return rows;
  }

  // Sort the copies held of one bonus into the three problems each allowance governs.
  //   short     copies missing from the bottom of the range   -> Unmet Includes
  //   unwanted  copies past a No                              -> Unmet Excludes
  //   overflow  copies past the top of any other range        -> Allow Overflow
  // Every copy lands in exactly one bucket, so the three add up to the copies held.
  function split(slot, have) {
    var short = have < slot[0] ? slot[0] - have : 0;
    var above = have > slot[1] ? have - slot[1] : 0;
    return slot[2] === 0 ? [short, above, 0] : [short, 0, above];
  }

  // How one further copy shifts each bucket, indexed by the count held before adding it.
  function shifts(slots) {
    var rows = [];
    for (var i = 0; i < slots.length; i++) {
      var slot = slots[i];
      var row = [];
      for (var have = 0; have <= slot[3]; have++) {
        var before = split(slot, have);
        var after = split(slot, have + 1);
        row.push([after[0] - before[0], after[1] - before[1], after[2] - before[2]]);
      }
      rows.push(row);
    }
    return rows;
  }

  function tally(counts, slots) {
    var short = 0;
    var unwanted = 0;
    var overflow = 0;
    var disc = [];
    for (var i = 0; i < slots.length; i++) {
      var gap = split(slots[i], counts[i]);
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
    for (var i = 0; i < aug.bonuses.length; i++) {
      var name = aug.bonuses[i];
      if (ORDER[name] !== undefined) out.push(name);
    }
    return out;
  }

  // Everything the page needs to draw one result row.
  function describe(combo, slots, data) {
    var counts = new Array(SPAN).fill(0);
    for (var k = 0; k < combo.length; k++) {
      var held = data[combo[k]].bonuses;
      for (var e = 0; e < held.length; e++) {
        var at = ORDER[held[e]];
        if (at !== undefined) counts[at] += 1;
      }
    }
    var plus = [];
    var minus = [];
    var rest = [];
    var wanted = [];
    for (var index = 0; index < slots.length; index++) {
      var name = BONUSES[index].name;
      var have = counts[index];
      var gap = split(slots[index], have);
      if (gap[0]) minus.push({ name: name, n: gap[0] });
      if (gap[1] || gap[2]) plus.push({ name: name, n: gap[1] + gap[2] });
      if (!have) continue;
      // Only the copies that answer a floor belong on the small bottom row. An
      // "Any" or "≤" target has no floor, so all of its copies go on the top row.
      var met = Math.min(have, slots[index][0]);
      if (met) wanted.push({ name: name, n: met });
      if (have - met) rest.push({ name: name, n: have - met });
    }
    var pieces = [];
    for (var c = 0; c < combo.length; c++) {
      pieces.push({
        n: combo[c] + 1,
        excluded: !!data[combo[c]].excluded,
        bonuses: knownOf(data[combo[c]])
      });
    }
    return {
      order: pieces.map(function (piece) { return { n: piece.n, excluded: piece.excluded }; }),
      plus: plus,
      minus: minus,
      rest: rest,
      wanted: wanted,
      pieces: pieces
    };
  }

  // Augments that may take part, each reduced to the bonus slots it fills.
  // An augment with no bonus fills nothing, so it is left out rather than padding a set.
  // Bonuses are kept as a sorted list with repeats, so an augment that lists the
  // same bonus twice still counts twice.
  function pool(augments, ignoreExcludes) {
    var picks = [];
    var excluded = 0;
    for (var i = 0; i < augments.length; i++) {
      var aug = augments[i];
      var held = [];
      for (var e = 0; e < aug.bonuses.length; e++) {
        var at = ORDER[aug.bonuses[e]];
        if (at !== undefined) held.push(at);
      }
      held.sort(function (a, b) { return a - b; });
      if (aug.excluded) {
        excluded += 1;
        if (!ignoreExcludes) continue;
      }
      if (!held.length) continue;
      picks.push({ index: i, bonuses: held, excluded: !!aug.excluded });
    }
    return { picks: picks, excluded: excluded };
  }

  // The most copies of each bonus that `pick` augments could supply between them.
  // A target above this can never be filled, which is worth saying outright.
  function ceiling(picks, slots, pick) {
    var per = [];
    for (var i = 0; i < SPAN; i++) per.push([]);
    for (var k = 0; k < picks.length; k++) {
      var seen = {};
      var held = picks[k].bonuses;
      for (var h = 0; h < held.length; h++) {
        seen[held[h]] = (seen[held[h]] || 0) + 1;
      }
      for (var index in seen) per[index].push(seen[index]);
    }
    var rows = [];
    for (var s = 0; s < slots.length; s++) {
      var need = slots[s][0];
      if (!need) continue;
      var sizes = per[s].slice().sort(function (a, b) { return b - a; });
      var best = 0;
      for (var n = 0; n < Math.min(pick, sizes.length); n++) best += sizes[n];
      if (need > best) rows.push({ name: BONUSES[s].name, need: need, most: best });
    }
    return rows;
  }

  // The LIMIT best keys seen so far, held in a heap whose root is the worst of
  // them. That makes a candidate that cannot make the cut a single comparison,
  // with no sort. Keys are unique because the set itself is their last field.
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

  // Move the row at i up until its parent is worse than it.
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

  // Move the row at i down until both children are better than it.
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

  // Best first, which is the order the pages are served in.
  Best.prototype.trim = function () {
    this.rows.sort(function (a, b) { return compare(a[0], b[0]); });
  };

  // Every way to take `pick` augments, depth first. Branches that already spend
  // more than an allowance are dropped, so the walk stays cheap on big pools.
  // Allowances of OPEN turn the pruning off, which is what the closest-fit pass
  // wants: it has to see the sets that miss before it can rank them.
  function eachSet(setup, onLeaf) {
    var pick = setup.pick;
    var picks = setup.picks;
    var slots = setup.slots;
    var shift = setup.shift;
    var stop = setup.stop;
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
        for (var e = 0; e < held.length; e++) {
          var index = held[e];
          if (counts[index] === 0) {
            if (slots[index][0] === 0 && slots[index][3] > 0) idle += 1;
            else first += 1;
          }
          var step = shift[index][Math.min(counts[index], stop[index])];
          gain -= step[0];
          extra += step[1];
          over += step[2];
          counts[index] += 1;
        }
        var miss = missing - gain;
        var bad = unwanted + extra;
        var waste = overflow + over;
        // Each augment still to come can answer at most one copy per bonus slot it fills.
        if (bad <= allowEx && waste <= allowOver && miss - 3 * room <= allowIn) {
          combo.push(row.index);
          walk(k + 1, depth + 1, miss, bad, waste, skips + (row.excluded ? 1 : 0), idle, first);
          combo.pop();
        }
        for (var back = 0; back < held.length; back++) counts[held[back]] -= 1;
      }
    }

    walk(0, 0, setup.needTotal, 0, 0, 0, 0, 0);
  }

  // One candidate set, in the order every ranking key reads it.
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
    var none = { ...head, met: false, short: false, gap: null, total: 0, rows: [] };

    if (picks.length < pick) return { ...none, short: true };

    var needTotal = 0;
    for (var i = 0; i < slots.length; i++) if (slots[i][0]) needTotal += slots[i][0];

    var setup = {
      pick: pick,
      picks: picks,
      slots: slots,
      shift: shifts(slots),
      stop: slots.map(function (slot) { return slot[3]; }),
      counts: new Array(SPAN).fill(0),
      needTotal: needTotal,
      allowInclude: allowIn,
      allowExclude: allowEx,
      allowOverflow: allowOver
    };

    // First pass: sets that fit every allowance. The walk prunes on the way down,
    // so a leaf here has already been proved to fit.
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
        gap: null,
        total: total,
        rows: met.rows.map(function (row) { return describe(row[1][7], slots, data); })
      };
    }

    if (!allowIn && !allowEx && !allowOver) return none;

    // Nothing fits, so look at everything and rank by how far short each set falls.
    var near = new Best();
    setup.allowInclude = OPEN;
    setup.allowExclude = OPEN;
    setup.allowOverflow = OPEN;
    setup.counts = new Array(SPAN).fill(0);
    eachSet(setup, function (t, skips, rest, wanted, combo) {
      var entry = entryOf(t, skips, rest, wanted, combo.slice());
      near.offer(gapKey(entry, allowIn, allowEx, allowOver), entry);
    });
    near.trim();

    if (!near.rows.length) return none;

    // Keep only the sets that share the best shortfall, then rank those by fit.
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
