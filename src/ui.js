/* Game Lab — UI layer. Builds the DOM, plays Connect Four on the canvas,
 * wires the six agents to the transport controls, and keeps everything
 * bilingual (fa/rtl default, en/ltr toggle). Depends only on LabCore and the
 * embedded meta. */
(function (global) {
  'use strict';

  /* ---------------- tiny runtime ---------------- */
  var meta = global.LAB_META;
  var LANG_KEY = meta.slug + ':lang', THEME_KEY = meta.slug + ':theme', GAME_KEY = meta.slug + ':settings';
  var lang = 'fa';
  var strings = {};

  function t(key, params) {
    var s = (strings[lang] && strings[lang][key] !== undefined) ? strings[lang][key] : key;
    if (params) {
      Object.keys(params).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(params[k]));
      });
    }
    return s;
  }
  function store(k, v) {
    try { if (v === undefined) { return JSON.parse(localStorage.getItem(k)); } localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; }
  }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') { node.className = attrs[k]; }
        else if (k === 'text') { node.textContent = attrs[k]; }
        else if (k.indexOf('on') === 0) { node.addEventListener(k.slice(2), attrs[k]); }
        else if (attrs[k] !== null && attrs[k] !== undefined) { node.setAttribute(k, attrs[k]); }
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) { return; }
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return node;
  }
  function seg(options, getValue, setValue) {
    var wrap = el('div', { class: 'seg' });
    var btns = options.map(function (opt) {
      var b = el('button', {
        type: 'button', text: opt.label, 'aria-pressed': String(opt.value === getValue()),
        onclick: function () { setValue(opt.value); btns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); }
      });
      return b;
    });
    btns.forEach(function (b) { wrap.appendChild(b); });
    return wrap;
  }

  /* ---------------- preset positions (shared with the tests) ---------------- */
  var POSITIONS = {
    start: [],
    midgame: [3, 3, 2, 4, 4, 2, 2, 5],
    win: [0, 6, 1, 6, 2, 5],
    block: [0, 3, 1, 3, 6, 3],
    fork: [0, 6, 1, 6, 2, 5, 4, 0, 5, 2],
    endgame: [0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6, 0, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]
  };

  /* ---------------- state ---------------- */
  var S = {
    moves: [], p1: 'human', p2: 'alphabeta',
    depth: meta.defaultDepth, iterations: meta.defaultIterations,
    eval: 'combined', speed: meta.defaultSpeed
  };
  function board() { return global.LabCore.boardFromMoves(S.moves); }
  function agentOf(player) { return player === 1 ? S.p1 : S.p2; }
  function isHumanTurn() { return agentOf(currentPlayer()) === 'human'; }
  function currentPlayer() { return global.LabCore.playerToMove(board()); }
  function gameOver() {
    var b = board(), w = global.LabCore.findWinner(b);
    return w.winner !== 0 || global.LabCore.isFull(b);
  }
  function saveSettings() {
    store(GAME_KEY, { p1: S.p1, p2: S.p2, depth: S.depth, iterations: S.iterations, eval: S.eval });
  }

  /* ---------------- canvas painting ---------------- */
  var canvas, ctx, cell = 64;
  function computeCell() {
    var box = canvas.parentElement.getBoundingClientRect();
    cell = Math.max(30, Math.min(84, Math.floor((box.width - 2) / global.LabCore.cols)));
    var dpr = global.devicePixelRatio || 1;
    canvas.width = global.LabCore.cols * cell * dpr;
    canvas.height = global.LabCore.rows * cell * dpr;
    canvas.style.height = (global.LabCore.rows * cell) + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function cssVar(name, fallback) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  }
  function paint() {
    if (!ctx) { return; }
    var C = global.LabCore, cols = C.cols, rows = C.rows;
    var b = C.boardFromMoves(S.moves);
    var cBoard = cssVar('--board', '#1e40af'), cHole = cssVar('--hole', '#0b1220');
    var cRed = cssVar('--red', '#dc2626'), cYellow = cssVar('--yellow', '#f59e0b');
    var cHover = cssVar('--accent', '#0d9488'), cWin = cssVar('--path', '#10b981');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = cBoard;
    ctx.fillRect(0, 0, cols * cell, rows * cell);
    var r, c, x, y;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        var v = b[r * cols + c];
        x = c * cell; y = r * cell;
        ctx.beginPath();
        ctx.arc(x + cell / 2, y + cell / 2, cell * 0.38, 0, Math.PI * 2);
        if (v === 1) { ctx.fillStyle = cRed; ctx.fill(); }
        else if (v === 2) { ctx.fillStyle = cYellow; ctx.fill(); }
        else { ctx.fillStyle = cHole; ctx.fill(); }
      }
    }
    // hovered column overlay
    if (view.hover !== null && !gameOver()) {
      ctx.fillStyle = cHover;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(view.hover * cell, 0, cell, rows * cell);
      ctx.globalAlpha = 1;
    }
    // last move marker
    if (S.moves.length > 0) {
      var lastCol = S.moves[S.moves.length - 1], lastRow = C.dropRow(C.boardFromMoves(S.moves.slice(0, -1)), lastCol);
      if (lastRow >= 0) {
        ctx.strokeStyle = cWin;
        ctx.lineWidth = Math.max(2, cell * 0.06);
        ctx.beginPath();
        ctx.arc(lastCol * cell + cell / 2, lastRow * cell + cell / 2, cell * 0.38 + ctx.lineWidth, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // winning line
    var w = C.findWinner(b);
    if (w.line) {
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = Math.max(3, cell * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (var i = 0; i < w.line.length; i++) {
        var idx = w.line[i], rr = Math.floor(idx / cols), cc = idx % cols;
        var px = cc * cell + cell / 2, py = rr * cell + cell / 2;
        if (i === 0) { ctx.moveTo(px, py); } else { ctx.lineTo(px, py); }
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    // subtle grid edges
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, cols * cell - 1, rows * cell - 1);
  }

  /* ---------------- stats & log ---------------- */
  var chips = {};
  function setChip(id, val) { if (chips[id]) { chips[id].textContent = (val === null || val === undefined) ? '—' : String(val); } }
  var logEl = null, logLines = [];
  function addLog(text, cls) {
    logLines.push({ text: text, cls: cls || '' });
    if (logLines.length > 8) { logLines.shift(); }
    logEl.innerHTML = '';
    logLines.forEach(function (l) { logEl.appendChild(el('div', { class: l.cls, text: l.text })); });
    logEl.scrollTop = logEl.scrollHeight;
  }
  function refreshChips() {
    var b = board(), C = global.LabCore, w = C.findWinner(b);
    setChip('moves', S.moves.length);
    setChip('turn', gameOver() ? '—' : t('turn.' + (currentPlayer() === 1 ? 'red' : 'yellow')));
    if (w.winner === 1) { setChip('winner', t('winner.red')); }
    else if (w.winner === 2) { setChip('winner', t('winner.yellow')); }
    else if (C.isFull(b)) { setChip('winner', t('winner.draw')); }
    else { setChip('winner', t('winner.ongoing')); }
  }

  /* ---------------- playing ---------------- */
  var autoBtn = null, autoTimer = null;
  var SPEEDS = { '0.5': 1500, '1': 900, '2': 600, '4': 320, '8': 160 };

  function endOfMove(winnerFound) {
    var over = winnerFound !== 0 || global.LabCore.isFull(board());
    if (winnerFound === 1) { addLog(t('log.win', { player: t('turn.red') }), 'ok'); }
    else if (winnerFound === 2) { addLog(t('log.win', { player: t('turn.yellow') }), 'ok'); }
    else if (global.LabCore.isFull(board())) { addLog(t('log.draw'), 'ok'); }
    if (over) { stopAuto(); canvas.setAttribute('data-over', '1'); }
    refreshChips();
    paint();
  }
  function playMove(col) {
    var C = global.LabCore, b = board(), player = C.playerToMove(b);
    if (C.findWinner(b).winner !== 0 || C.isFull(b)) { return false; }
    var row = C.applyMove(b, col, player);
    if (row < 0) { toast(t('toast.full')); return false; }
    S.moves.push(col);
    saveSettings();
    if (agentOf(player) === 'human') {
      addLog(t('log.human', { player: t('turn.' + (player === 1 ? 'red' : 'yellow')), col: col + 1 }));
    }
    var w = C.findWinner(board());
    var winnerFound = w.winner;
    endOfMove(winnerFound);
    return true;
  }
  function aiMove() {
    if (gameOver()) { return false; }
    var C = global.LabCore, player = currentPlayer(), agent = agentOf(player);
    if (agent === 'human') { toast(t('toast.humanTurn')); return false; }
    var t0 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    var res = C.runScenario({
      moves: S.moves, agent: agent, depth: S.depth, eval: S.eval,
      seed: 7, iterations: S.iterations
    });
    var t1 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    var ms = Math.max(0, Math.round(t1 - t0));
    setChip('nodes', res.nodes);
    setChip('time', ms);
    setChip('value', (typeof res.value === 'number' && Math.abs(res.value) >= 999999)
      ? (res.value > 0 ? '+WIN' : '-WIN') : (Math.round(res.value * 100) / 100));
    addLog(t('log.ai', {
      agent: t('algo.' + agent),
      player: t('turn.' + (player === 1 ? 'red' : 'yellow')),
      col: res.move + 1, value: setChipValueText(res.value), nodes: res.nodes, time: ms
    }));
    if (res.move === null || res.move < 0) { return false; }
    playMove(res.move);
    return true;
  }
  function setChipValueText(v) {
    if (typeof v !== 'number') { return String(v); }
    if (Math.abs(v) >= 999999) { return v > 0 ? '+WIN' : '-WIN'; }
    return String(Math.round(v * 100) / 100);
  }
  function stopAuto(resetLabel) {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; }
    if (autoBtn && resetLabel !== false) { autoBtn.setAttribute('aria-pressed', 'false'); autoBtn.textContent = t('auto'); }
  }
  function toggleAuto() {
    if (autoTimer) { stopAuto(); return; }
    if (agentOf(1) === 'human' && agentOf(2) === 'human') { toast(t('toast.noAi')); return; }
    if (gameOver()) { newGame(); }
    autoBtn.setAttribute('aria-pressed', 'true');
    autoBtn.textContent = t('pause');
    var tick = function () {
      if (gameOver()) { stopAuto(); return; }
      if (!isHumanTurn()) { aiMove(); }
    };
    tick();
    autoTimer = setInterval(tick, SPEEDS[S.speed] || 600);
  }
  function newGame() {
    stopAuto();
    S.moves = [];
    saveSettings();
    canvas.removeAttribute('data-over');
    setChip('nodes', '—'); setChip('time', '—'); setChip('value', '—');
    addLog(t('log.new'));
    refreshChips();
    paint();
  }
  function loadPosition(name) {
    stopAuto();
    S.moves = (POSITIONS[name] || []).slice();
    saveSettings();
    canvas.removeAttribute('data-over');
    setChip('nodes', '—'); setChip('time', '—'); setChip('value', '—');
    addLog(t('log.position', { name: t('pos.' + name) }));
    refreshChips();
    paint();
  }

  /* ---------------- toast ---------------- */
  var toastEl = null, toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2600);
  }

  /* ---------------- compare ---------------- */
  function runCompare(tableHost) {
    var C = global.LabCore, results = [];
    C.agents.forEach(function (a) {
      var t0 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
      var res = C.runScenario({
        moves: S.moves, agent: a, depth: S.depth, eval: S.eval, seed: 7, iterations: S.iterations
      });
      var t1 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
      results.push({ algo: a, res: res, ms: Math.max(0, Math.round(t1 - t0)) });
    });
    var fewest = null;
    results.forEach(function (r) { if (fewest === null || r.res.nodes < fewest) { fewest = r.res.nodes; } });
    tableHost.innerHTML = '';
    tableHost.appendChild(el('thead', null, [el('tr', null, [
      el('th', { text: t('compare.agent') }), el('th', { text: t('compare.move') }),
      el('th', { text: t('compare.value') }), el('th', { text: t('compare.nodes') }),
      el('th', { text: t('compare.time') })
    ])]));
    var body = el('tbody');
    results.forEach(function (r) {
      body.appendChild(el('tr', { class: r.res.nodes === fewest ? 'best' : '' }, [
        el('td', { text: t('algo.' + r.algo) }),
        el('td', { class: 'num', text: r.res.move === null ? '—' : String(r.res.move + 1) }),
        el('td', { class: 'num', text: setChipValueText(r.res.value) }),
        el('td', { class: 'num', text: String(r.res.nodes) }),
        el('td', { class: 'num', text: r.ms + 'ms' })
      ]));
    });
    tableHost.appendChild(body);
  }

  /* ---------------- mount ---------------- */
  function setLanguage(next) {
    lang = next;
    strings = meta.i18n;
    document.documentElement.setAttribute('lang', lang === 'fa' ? 'fa' : 'en');
    document.documentElement.setAttribute('dir', lang === 'fa' ? 'rtl' : 'ltr');
    store(LANG_KEY, lang);
    buildChrome();
  }
  function setTheme(next) {
    document.documentElement.setAttribute('data-theme', next);
    store(THEME_KEY, next);
    paint();
  }

  var root;
  function buildChrome() {
    root.innerHTML = '';
    var brand = el('div', { class: 'brand' }, [
      el('h1', { text: t('title') }), el('span', { class: 'subtitle', text: t('subtitle') })
    ]);
    var topbar = el('div', { class: 'topbar' }, [
      brand, el('span', { class: 'tag', text: t('concept') }), el('span', { class: 'spacer' }),
      el('button', { class: 'iconbtn', type: 'button', id: 'btn-lang', text: t('langSwitch'), onclick: function () { setLanguage(lang === 'fa' ? 'en' : 'fa'); } }),
      el('button', { class: 'iconbtn', type: 'button', id: 'btn-theme', text: document.documentElement.getAttribute('data-theme') === 'dark' ? t('themeLight') : t('themeDark'), onclick: function () { setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); } })
    ]);

    /* ----- controls panel ----- */
    function playerSelect(id, key) {
      var sel = el('select', { id: id });
      sel.appendChild(el('option', { value: 'human', text: t('human') }));
      global.LabCore.agents.forEach(function (a) {
        sel.appendChild(el('option', { value: a, text: t('algo.' + a) }));
      });
      sel.value = S[key];
      sel.addEventListener('change', function () {
        S[key] = sel.value;
        saveSettings();
        stopAuto();
      });
      return sel;
    }
    var p1Sel = playerSelect('f-p1', 'p1');
    var p2Sel = playerSelect('f-p2', 'p2');

    var depthRange = el('input', { type: 'range', min: '1', max: '6', step: '1', value: String(S.depth) });
    var depthVal = el('b', { text: String(S.depth) });
    depthRange.addEventListener('input', function () { S.depth = Number(depthRange.value); depthVal.textContent = depthRange.value; saveSettings(); });

    var iterRange = el('input', { type: 'range', min: '100', max: '3000', step: '100', value: String(S.iterations) });
    var iterVal = el('b', { text: String(S.iterations) });
    iterRange.addEventListener('input', function () { S.iterations = Number(iterRange.value); iterVal.textContent = iterRange.value; saveSettings(); });

    var evalSel = el('select', { id: 'f-eval' });
    global.LabCore.evals.forEach(function (e) { evalSel.appendChild(el('option', { value: e, text: t('eval.' + e) })); });
    evalSel.value = S.eval;
    evalSel.addEventListener('change', function () { S.eval = evalSel.value; saveSettings(); });

    var speedSel = el('select', { id: 'f-speed' });
    ['0.5', '1', '2', '4', '8'].forEach(function (s) { speedSel.appendChild(el('option', { value: s, text: '×' + s })); });
    speedSel.value = S.speed;
    speedSel.addEventListener('change', function () {
      S.speed = speedSel.value;
      if (autoTimer) { stopAuto(); toggleAuto(); }
    });

    var posSeg = seg(
      ['start', 'midgame', 'win', 'block', 'fork', 'endgame'].map(function (p) {
        return { value: p, label: t('pos.' + p) };
      }),
      function () { return null; },
      function (v) { loadPosition(v); }
    );

    var legendItems = [
      ['var(--red)', 'legend.red'], ['var(--yellow)', 'legend.yellow'],
      ['var(--path)', 'legend.last'], ['#ffffff', 'legend.win']
    ];
    var legend = el('div', { class: 'legend' });
    legendItems.forEach(function (it) {
      legend.appendChild(el('span', null, [el('span', { class: 'sw', style: 'background:' + it[0] }), t(it[1])]));
    });

    var controls = el('aside', { class: 'card' }, [
      el('h2', { text: t('panel.controls') }),
      el('div', { class: 'body' }, [
        el('div', { class: 'field' }, [el('label', { text: t('player1') }), p1Sel]),
        el('div', { class: 'field' }, [el('label', { text: t('player2') }), p2Sel]),
        el('div', { class: 'field' }, [
          el('label', { text: t('depthLabel') }),
          el('div', { class: 'row' }, [depthRange, depthVal])
        ]),
        el('div', { class: 'field' }, [
          el('label', { text: t('iterLabel') }),
          el('div', { class: 'row' }, [iterRange, iterVal])
        ]),
        el('div', { class: 'field' }, [el('label', { text: t('evalLabel') }), evalSel]),
        el('div', { class: 'field' }, [el('label', { text: t('speed') }), speedSel]),
        el('div', { class: 'field' }, [el('label', { text: t('position') }), posSeg]),
        el('div', { class: 'field' }, [el('label', { text: t('panel.legend') }), legend]),
        el('p', { class: 'hint', text: t('hint.editor') })
      ])
    ]);

    /* ----- stage ----- */
    canvas = el('canvas', { id: 'board', 'aria-label': t('title') });
    ctx = canvas.getContext('2d');
    var newBtn = el('button', { class: 'btn', type: 'button', id: 'btn-new', text: t('newGame'), onclick: newGame });
    autoBtn = el('button', { class: 'btn primary', type: 'button', id: 'btn-auto', text: t('auto'), 'aria-pressed': 'false', onclick: toggleAuto });
    var stepBtn = el('button', { class: 'btn', type: 'button', id: 'btn-step', text: t('stepAi'), onclick: function () { stopAuto(); aiMove(); } });

    logEl = el('div', { class: 'log' });
    chips = { moves: null, nodes: null, time: null, value: null, turn: null, winner: null };
    var chipHost = el('div', { class: 'chips' });
    [['moves', 'stats.moves'], ['turn', 'stats.turn'], ['winner', 'stats.winner'], ['nodes', 'stats.nodes'], ['time', 'stats.time'], ['value', 'stats.value']].forEach(function (pair) {
      var b = el('b', { text: '—', id: 'chip-' + pair[0] });
      chips[pair[0]] = b;
      chipHost.appendChild(el('span', { class: 'chip' }, [t(pair[1]) + ': ', b]));
    });

    var pseudoPre = el('pre', { class: 'pseudo', id: 'pseudo' });
    function refreshPseudo() {
      var shown = agentOf(2) !== 'human' ? agentOf(2) : agentOf(1);
      if (shown === 'human') { shown = 'alphabeta'; }
      pseudoPre.textContent = t('pc.' + shown);
    }

    var cmpTable = el('table', { class: 'cmp', id: 'cmp-table' });
    var cmpBtn = el('button', { class: 'btn', type: 'button', id: 'btn-compare', text: t('compare.run'), onclick: function () { runCompare(cmpTable); } });

    var theory = el('details', { class: 'theory', open: true }, [
      el('summary', { text: t('theory.title') }),
      el('div', { class: 'inner' }, [
        el('p', { text: t('theory.problem') }),
        el('p', { class: 'formula', text: 'UCB1 = Q + C·√(ln N / n)' }),
        el('p', { text: t('theory.minimax') }),
        el('p', { text: t('theory.alphabeta') }),
        el('p', { text: t('theory.ordering') }),
        el('p', { text: t('theory.expectimax') }),
        el('p', { text: t('theory.mcts') }),
        el('p', { text: t('theory.eval') }),
        el('p', { class: 'hint', text: t('theory.try') })
      ])
    ]);

    var stageCard = el('section', { class: 'card stage-wrap' }, [
      el('div', { class: 'stage' }, [el('div', { class: 'canvas-box' }, [canvas])]),
      chipHost,
      el('div', { class: 'transport' }, [newBtn, autoBtn, stepBtn, el('span', { class: 'kbd-hint', text: t('hint.keys') })])
    ]);

    var rightCard = el('section', { class: 'card' }, [
      el('h2', { text: t('panel.compare') }),
      el('div', { class: 'body' }, [cmpBtn, cmpTable, el('p', { class: 'cmp-note', text: t('compare.note') })]),
      el('h2', { text: t('panel.pseudo') }),
      el('div', { class: 'body' }, [pseudoPre, theory])
    ]);

    var logCard = el('section', { class: 'card' }, [
      el('h2', { text: t('panel.log') }),
      el('div', { class: 'body' }, [logEl])
    ]);

    var footer = el('footer', { class: 'footer' }, [el('span', { text: t('footer') })]);

    root.appendChild(topbar);
    var main = el('div', { class: 'main' }, [controls, el('div', { class: 'stage-col' }, [stageCard, rightCard, logCard])]);
    root.appendChild(main);
    root.appendChild(footer);

    /* ----- canvas interactions ----- */
    canvas.addEventListener('pointerdown', function (e) {
      var rect = canvas.getBoundingClientRect();
      var x = e.clientX - rect.left;
      var col = Math.floor(x / (rect.width / global.LabCore.cols));
      if (col < 0 || col >= global.LabCore.cols) { return; }
      stopAuto();
      if (gameOver()) { return; }
      if (!isHumanTurn()) { toast(t('toast.humanTurn')); return; }
      playMove(col);
      e.preventDefault();
    });
    canvas.addEventListener('pointermove', function (e) {
      var rect = canvas.getBoundingClientRect();
      var col = Math.floor((e.clientX - rect.left) / (rect.width / global.LabCore.cols));
      var next = (col >= 0 && col < global.LabCore.cols) ? col : null;
      if (next !== view.hover) { view.hover = next; paint(); }
    });
    canvas.addEventListener('pointerleave', function () { view.hover = null; paint(); });

    syncPseudoWiring(refreshPseudo);
    computeCell();
    refreshChips();
    paint();
  }
  function syncPseudoWiring(refreshPseudo) {
    global.addEventListener('lab:repaint-pseudo', refreshPseudo);
    document.addEventListener('change', function (e) {
      if (e.target && (e.target.id === 'f-p1' || e.target.id === 'f-p2')) { refreshPseudo(); }
    });
  }

  var view = { hover: null };

  global.LabUI = {
    mount: function (host) {
      root = host;
      toastEl = el('div', { class: 'toast' });
      document.body.appendChild(toastEl);
      strings = meta.i18n;
      var savedLang = store(LANG_KEY);
      lang = (savedLang === 'en' || savedLang === 'fa') ? savedLang : 'fa';
      var savedTheme = store(THEME_KEY);
      document.documentElement.setAttribute('data-theme', savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
      document.documentElement.setAttribute('lang', lang === 'fa' ? 'fa' : 'en');
      document.documentElement.setAttribute('dir', lang === 'fa' ? 'rtl' : 'ltr');
      var saved = store(GAME_KEY);
      if (saved && saved.p1 && saved.p2) {
        S.p1 = saved.p1; S.p2 = saved.p2;
        S.depth = saved.depth || S.depth;
        S.iterations = saved.iterations || S.iterations;
        S.eval = saved.eval || S.eval;
      }
      buildChrome();
      refreshChips();
      paint();

      global.addEventListener('keydown', function (e) {
        var tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') { return; }
        if (e.key >= '1' && e.key <= '7') {
          stopAuto();
          if (!gameOver() && isHumanTurn()) { playMove(Number(e.key) - 1); }
        } else if (e.code === 'Space') { e.preventDefault(); toggleAuto(); }
        else if (e.key === 's' || e.key === 'S') { stopAuto(); aiMove(); }
        else if (e.key === 'n' || e.key === 'N') { newGame(); }
      });
      global.addEventListener('resize', function () { computeCell(); paint(); });
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
