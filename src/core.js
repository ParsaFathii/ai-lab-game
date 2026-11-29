/* Game Lab — pure algorithm core.
 * Contract: no DOM, no network, no clock, no Math.random. Determinism is what
 * allows the JS/Python cross-validation to be exact. The same file is loaded
 * by the page and executed by node:test (tests/js) and scripts/tools.py cross.
 *
 * Game: Connect Four on a 7 x 6 board.
 * Board model: a flat array of 42 cells, index = r * 7 + c with r = 0 the top
 * row; 0 empty, 1 red (moves first), 2 yellow. A drop in column c lands on the
 * lowest empty row (largest r).
 *
 * All six agents share one seeded xorshift32 stream, so every run is
 * reproducible in both languages. MCTS uses only +, -, *, /, sqrt and a
 * hand-rolled ln built from basic operations, which are bit-identical across
 * V8 and CPython.
 */
(function (global) {
  'use strict';

  var COLS = 7, ROWS = 6, CELLS = COLS * ROWS;
  var WIN = 1000000;            // terminal score, discounting handled by search
  var AGENTS = ['random', 'minimax', 'alphabeta', 'ordering', 'expectimax', 'mcts'];
  var EVALS = ['zero', 'center', 'window', 'combined', 'aggressive'];
  var SQRT2 = 1.4142135623730951;
  var MCTS_ROLLOUTS = 30;       // max plies of random rollout before an eval cutoff

  /* ---------------- deterministic helpers ---------------- */
  function Rng(seed) {
    this.x = (seed | 0) === 0 ? 0x9E3779B9 : (seed | 0);
  }
  Rng.prototype.next = function () {
    var x = this.x | 0;
    x = (x ^ ((x << 13) | 0)) | 0;
    x = (x ^ (x >>> 17)) | 0;
    x = (x ^ ((x << 5) | 0)) | 0;
    this.x = x;
    return (x >>> 0) / 4294967296;
  };

  // Deterministic ln() from +, -, *, / only: exact same result in V8 and
  // CPython (IEEE-754 doubles, correctly rounded basic operations).
  // Range reduced by exact halving, then ln(x) = 2*atanh((x-1)/(x+1)).
  function lnDet(x) {
    if (x <= 0) { return 0; }
    var e = 0;
    while (x > 2) { x = x / 2; e += 1; }
    while (x < 1) { x = x * 2; e -= 1; }
    var y = (x - 1) / (x + 1), y2 = y * y, s = 0, p = y, k;
    for (k = 0; k < 10; k++) {
      s = s + p / (2 * k + 1);
      p = p * y2;
    }
    return 2 * s + e * 0.6931471805599453;
  }

  /* ---------------- board model ---------------- */
  function makeBoard() {
    var b = new Array(CELLS), i;
    for (i = 0; i < CELLS; i++) { b[i] = 0; }
    return b;
  }
  function cloneBoard(b) { return b.slice(); }
  function dropRow(board, c) {
    for (var r = ROWS - 1; r >= 0; r--) { if (board[r * COLS + c] === 0) { return r; } }
    return -1;
  }
  function applyMove(board, c, player) {
    var r = dropRow(board, c);
    if (r < 0) { return -1; }
    board[r * COLS + c] = player;
    return r;
  }
  function undoMove(board, c, r) { board[r * COLS + c] = 0; }
  function legalMoves(board) {
    var out = [], c;
    for (c = 0; c < COLS; c++) { if (board[c] === 0) { out.push(c); } }
    return out;
  }
  function isFull(board) {
    for (var c = 0; c < COLS; c++) { if (board[c] === 0) { return false; } }
    return true;
  }
  function other(p) { return p === 1 ? 2 : 1; }

  // 4-in-a-row check; returns {winner: 0|1|2, line: [i,i,i,i] | null}
  function findWinner(board) {
    var dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var p = board[r * COLS + c];
        if (p === 0) { continue; }
        for (var d = 0; d < 4; d++) {
          var dr = dirs[d][0], dc = dirs[d][1], line = [r * COLS + c], ok = true;
          for (var k = 1; k < 4; k++) {
            var rr = r + dr * k, cc = c + dc * k;
            if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || board[rr * COLS + cc] !== p) { ok = false; break; }
            line.push(rr * COLS + cc);
          }
          if (ok) { return { winner: p, line: line }; }
        }
      }
    }
    return { winner: 0, line: null };
  }
  function boardFromMoves(moves) {
    var b = makeBoard(), player = 1;
    for (var i = 0; i < moves.length; i++) {
      applyMove(b, moves[i], player);
      player = other(player);
    }
    return b;
  }
  function playerToMove(board) {
    var n = 0, i;
    for (i = 0; i < CELLS; i++) { if (board[i] !== 0) { n += 1; } }
    return (n % 2 === 0) ? 1 : 2;
  }

  // The 69 four-cell windows in fixed scan order (H, V, D\, D/) — identical in Python.
  var WINDOWS = (function () {
    var w = [], r, c, k;
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c + 3 < COLS; c++) {
        var h = []; for (k = 0; k < 4; k++) { h.push(r * COLS + c + k); } w.push(h);
      }
    }
    for (c = 0; c < COLS; c++) {
      for (r = 0; r + 3 < ROWS; r++) {
        var v = []; for (k = 0; k < 4; k++) { v.push((r + k) * COLS + c); } w.push(v);
      }
    }
    for (r = 0; r + 3 < ROWS; r++) {
      for (c = 0; c + 3 < COLS; c++) {
        var d1 = []; for (k = 0; k < 4; k++) { d1.push((r + k) * COLS + c + k); } w.push(d1);
      }
    }
    for (r = 3; r < ROWS; r++) {
      for (c = 0; c + 3 < COLS; c++) {
        var d2 = []; for (k = 0; k < 4; k++) { d2.push((r - k) * COLS + c + k); } w.push(d2);
      }
    }
    return w;
  })();
  var WINDOW_SCORES = [0, 1, 10, 100]; // own pieces inside an opponent-free window

  /* ---------------- evaluation functions ----------------
   * Score of `board` from the point of view of `player` (side to move at the
   * leaf). Pure integer arithmetic so JS and Python agree exactly.
   */
  function centerCount(board, p) {
    var n = 0, r;
    for (r = 0; r < ROWS; r++) { if (board[r * COLS + 3] === p) { n += 1; } }
    return n;
  }
  function windowScore(board, player, ownMult) {
    var opp = other(player), total = 0, me, oo, i, k;
    var mult = ownMult || 1;
    for (i = 0; i < WINDOWS.length; i++) {
      me = 0; oo = 0;
      for (k = 0; k < 4; k++) {
        var v = board[WINDOWS[i][k]];
        if (v === player) { me += 1; } else if (v === opp) { oo += 1; }
      }
      if (oo === 0) { total += mult * WINDOW_SCORES[me]; }
      if (me === 0) { total -= WINDOW_SCORES[oo]; }
    }
    return total;
  }
  function makeEval(name) {
    switch (name) {
      case 'zero': return function () { return 0; };
      case 'center': return function (b, p) { return 3 * (centerCount(b, p) - centerCount(b, other(p))); };
      case 'window': return function (b, p) { return windowScore(b, p, 1); };
      case 'aggressive': return function (b, p) { return windowScore(b, p, 2); };
      case 'combined':
      default: return function (b, p) { return windowScore(b, p, 1) + 3 * (centerCount(b, p) - centerCount(b, other(p))); };
    }
  }

  /* ---------------- classic tree search ----------------
   * value is always from the perspective of the side to move at that node.
   */
  function terminalValue(term, player) {
    if (term.winner === player) { return WIN; }
    if (term.winner === other(player)) { return -WIN; }
    return 0;
  }

  // Immediate-win / immediate-block / centre preference; stable, deterministic.
  function orderedMoves(board, player) {
    var legal = legalMoves(board), opp = other(player), scored = [], i, j;
    for (i = 0; i < legal.length; i++) {
      var c = legal[i], s = 3 - Math.abs(c - 3), r = dropRow(board, c);
      board[r * COLS + c] = player;
      if (findWinner(board).winner === player) { s += 1000000; }
      board[r * COLS + c] = opp;
      if (findWinner(board).winner === opp) { s += 500000; }
      board[r * COLS + c] = 0;
      scored.push([s, c]);
    }
    var out = [];
    for (i = 0; i < scored.length; i++) {
      var bestIdx = -1, bestS = -Infinity;
      for (j = 0; j < scored.length; j++) {
        if (scored[j] !== null && scored[j][0] > bestS) { bestS = scored[j][0]; bestIdx = j; }
      }
      out.push(scored[bestIdx][1]);
      scored[bestIdx] = null;
    }
    return out;
  }

  function minimaxValue(board, player, depth, evalFn, alpha, beta, useAB, useOrder, counter) {
    var term = findWinner(board);
    if (term.winner !== 0 || isFull(board)) {
      counter.nodes += 1;
      return terminalValue(term, player);
    }
    if (depth === 0) { counter.nodes += 1; return evalFn(board, player); }
    counter.nodes += 1;
    var moves = useOrder ? orderedMoves(board, player) : legalMoves(board);
    if (useAB) {
      var best = -Infinity, i;
      for (i = 0; i < moves.length; i++) {
        var r = applyMove(board, moves[i], player);
        var v = -minimaxValue(board, other(player), depth - 1, evalFn, -beta, -alpha, true, useOrder, counter);
        undoMove(board, moves[i], r);
        if (v > best) { best = v; }
        if (best > alpha) { alpha = best; }
        if (alpha >= beta) { break; }
      }
      return best;
    }
    var best2 = -Infinity, i2;
    for (i2 = 0; i2 < moves.length; i2++) {
      var r2 = applyMove(board, moves[i2], player);
      var v2 = -minimaxValue(board, other(player), depth - 1, evalFn, 0, 0, false, false, counter);
      undoMove(board, moves[i2], r2);
      if (v2 > best2) { best2 = v2; }
    }
    return best2;
  }

  function expectiMax(board, player, depth, evalFn, counter) {
    var term = findWinner(board);
    if (term.winner !== 0 || isFull(board)) {
      counter.nodes += 1;
      return terminalValue(term, player);
    }
    if (depth === 0) { counter.nodes += 1; return evalFn(board, player); }
    counter.nodes += 1;
    var moves = legalMoves(board), best = -Infinity, i;
    for (i = 0; i < moves.length; i++) {
      var r = applyMove(board, moves[i], player);
      var v = expectiChance(board, other(player), depth - 1, evalFn, counter);
      undoMove(board, moves[i], r);
      if (v > best) { best = v; }
    }
    return best;
  }

  function expectiChance(board, player, depth, evalFn, counter) {
    var term = findWinner(board);
    if (term.winner !== 0 || isFull(board)) {
      counter.nodes += 1;
      // values stay relative to the maximising agent (other(player)) all the way down
      return terminalValue(term, other(player));
    }
    if (depth === 0) { counter.nodes += 1; return evalFn(board, other(player)); }
    counter.nodes += 1;
    var moves = legalMoves(board), sum = 0, j;
    for (j = 0; j < moves.length; j++) {
      var r = applyMove(board, moves[j], player);
      sum += expectiMax(board, other(player), depth - 1, evalFn, counter);
      undoMove(board, moves[j], r);
    }
    return sum / moves.length;
  }

  function argmaxMove(board, player, depth, evalFn, mode, counter) {
    var moves = (mode === 'ordering') ? orderedMoves(board, player) : legalMoves(board);
    var bestMove = moves.length > 0 ? moves[0] : null, bestVal = -Infinity, i;
    for (i = 0; i < moves.length; i++) {
      var r = applyMove(board, moves[i], player);
      var v;
      if (mode === 'expectimax') {
        v = expectiChance(board, other(player), depth - 1, evalFn, counter);
      } else {
        var useAB = (mode === 'alphabeta' || mode === 'ordering');
        v = -minimaxValue(board, other(player), depth - 1, evalFn, -Infinity, Infinity, useAB, mode === 'ordering', counter);
      }
      undoMove(board, moves[i], r);
      if (v > bestVal) { bestVal = v; bestMove = moves[i]; }
    }
    return { move: bestMove, value: bestVal };
  }

  /* ---------------- MCTS (UCT) ---------------- */
  function ucb(wins, visits, parentVisits) {
    if (visits === 0) { return Infinity; }
    return wins / visits + SQRT2 * Math.sqrt(lnDet(parentVisits) / visits);
  }

  function mctsSearch(board, player, iterations, seed, evalFn, counter) {
    var rng = new Rng(seed);
    counter.nodes = 0;
    function newNode(move, justMoved, parent, untried) {
      return { move: move, justMoved: justMoved, parent: parent, wins: 0, visits: 0, kids: [], untried: untried };
    }
    var root = newNode(null, null, null, legalMoves(board));
    var result = { move: null, value: 0 };

    for (var it = 0; it < iterations; it += 1) {
      counter.nodes += 1;
      var node = root, b = cloneBoard(board), pl = player;
      // select: descend fully-expanded nodes by UCB1
      while (node.untried.length === 0 && node.kids.length > 0) {
        var bestKid = node.kids[0], bestU = -Infinity, k;
        for (k = 0; k < node.kids.length; k += 1) {
          var u = ucb(node.kids[k].wins, node.kids[k].visits, node.visits);
          if (u > bestU) { bestU = u; bestKid = node.kids[k]; }
        }
        node = bestKid;
        applyMove(b, node.move, pl);
        pl = other(pl);
      }
      // expand: add one random untried child
      if (node.untried.length > 0) {
        var idx = Math.floor(rng.next() * node.untried.length);
        var mv = node.untried.splice(idx, 1)[0];
        applyMove(b, mv, pl);
        var child = newNode(mv, pl, node, legalMoves(b));
        node.kids.push(child);
        pl = other(pl);
        node = child;
      }
      // simulate: uniform random rollout with an eval cutoff
      var z, term = findWinner(b), cur, ply = 0, done = false, e, legal, pick;
      if (term.winner !== 0) {
        z = (term.winner === pl) ? 1 : 0;
      } else if (isFull(b)) {
        z = 0.5;
      } else {
        cur = pl;
        while (!done) {
          term = findWinner(b);
          if (term.winner !== 0) { z = (term.winner === pl) ? 1 : 0; done = true; break; }
          if (isFull(b)) { z = 0.5; done = true; break; }
          if (ply >= MCTS_ROLLOUTS) {
            e = evalFn(b, pl);
            z = (e + 5000) / 10000;
            if (z < 0) { z = 0; }
            if (z > 1) { z = 1; }
            done = true; break;
          }
          legal = legalMoves(b);
          pick = legal[Math.floor(rng.next() * legal.length)];
          applyMove(b, pick, cur);
          cur = other(cur);
          ply += 1;
        }
      }
      // backpropagate: z is from the perspective of `pl` (side to move on b)
      var n = node;
      while (n !== null) {
        n.visits += 1;
        if (n.justMoved !== null) { n.wins += (n.justMoved === pl) ? z : 1 - z; }
        n = n.parent;
      }
    }
    if (root.kids.length > 0) {
      var best = root.kids[0], k2;
      for (k2 = 1; k2 < root.kids.length; k2 += 1) {
        if (root.kids[k2].visits > best.visits) { best = root.kids[k2]; }
      }
      result.move = best.move;
      result.value = best.visits > 0 ? best.wins / best.visits : 0;
    }
    return result;
  }

  /* ---------------- scenario runner ---------------- */
  function runScenario(scen) {
    var board = boardFromMoves(scen.moves || []);
    var player = playerToMove(board);
    var evalFn = makeEval(scen.eval || 'combined');
    var depth = scen.depth || 4;
    var agent = scen.agent || 'alphabeta';
    var counter = { nodes: 0 };
    var term = findWinner(board);
    if (term.winner !== 0 || isFull(board)) { return { move: null, value: 0, nodes: 0 }; }
    switch (agent) {
      case 'random': {
        var rng = new Rng(scen.seed || 7);
        var legal = legalMoves(board);
        return { move: legal[Math.floor(rng.next() * legal.length)], value: 0, nodes: 1 };
      }
      case 'minimax':
      case 'alphabeta':
      case 'ordering':
      case 'expectimax': {
        var res = argmaxMove(board, player, depth, evalFn, agent, counter);
        return { move: res.move, value: res.value, nodes: counter.nodes };
      }
      case 'mcts': {
        var res2 = mctsSearch(board, player, scen.iterations || 400, scen.seed || 7, evalFn, counter);
        return { move: res2.move, value: res2.value, nodes: counter.nodes };
      }
      default:
        return { move: null, value: 0, nodes: 0 };
    }
  }

  function defaultState() {
    return {
      moves: [], agent: 'alphabeta', depth: 5,
      eval: 'combined', seed: 7, iterations: 800
    };
  }

  global.LabCore = {
    runScenario: runScenario,
    defaultState: defaultState,
    makeBoard: makeBoard,
    cloneBoard: cloneBoard,
    boardFromMoves: boardFromMoves,
    playerToMove: playerToMove,
    applyMove: applyMove,
    undoMove: undoMove,
    dropRow: dropRow,
    legalMoves: legalMoves,
    isFull: isFull,
    other: other,
    findWinner: findWinner,
    makeEval: makeEval,
    Rng: Rng,
    lnDet: lnDet,
    agents: AGENTS,
    evals: EVALS,
    cols: COLS,
    rows: ROWS,
    windows: WINDOWS
  };
})(typeof window !== 'undefined' ? window : globalThis);
