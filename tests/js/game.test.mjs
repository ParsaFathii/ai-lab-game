// Unit tests for the browser core (the exact code shipped in index.html),
// executed outside the browser. Mirrors the Python test suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadCore } from './extract_core.mjs';

const scenarios = JSON.parse(await readFile(new URL('./scenarios.json', import.meta.url), 'utf8'));
const core = await loadCore(new URL('../../index.html', import.meta.url).pathname);

function scen(name) {
  const s = { ...scenarios[name] };
  delete s.$note;
  delete s.$comment;
  return s;
}

function ask(name, agent, override = {}) {
  const s = scen(name);
  return core.runScenario({
    moves: s.moves, agent: agent, depth: s.depth, eval: s.eval,
    seed: s.seed, iterations: s.iterations, ...override
  });
}

test('opening: every agent returns a legal move and counted work', () => {
  for (const agent of core.agents) {
    const r = ask('opening', agent);
    assert.ok(r.move !== null && r.move >= 0 && r.move < core.cols, `${agent} gave an illegal move`);
    assert.ok(r.nodes >= 1, `${agent} reported no nodes`);
  }
});

test('win-now: tree agents take the immediate win in column 3', () => {
  for (const agent of ['minimax', 'alphabeta', 'ordering', 'expectimax']) {
    const r = ask('win-now', agent);
    assert.equal(r.move, 3, `${agent} missed a one-ply win`);
    assert.equal(r.value, 1000000);
  }
});

test('must-block: agents that see one ply stop the column-3 threat', () => {
  for (const agent of ['minimax', 'alphabeta', 'ordering', 'expectimax']) {
    const r = ask('must-block', agent);
    assert.equal(r.move, 3, `${agent} failed to block`);
  }
  // the uniform-opponent chance model needs depth 2 to notice the threat at all
  const shallow = ask('must-block', 'expectimax', { depth: 1 });
  assert.ok(shallow.move !== null);
});

test('alphabeta is exactly minimax: same value on every scenario', () => {
  for (const name of ['opening', 'midgame', 'win-now', 'must-block', 'double-threat', 'tall-column', 'scattered']) {
    const mm = ask(name, 'minimax');
    const ab = ask(name, 'alphabeta');
    assert.equal(ab.value, mm.value, `pruning changed the root value on ${name}`);
    assert.equal(ab.move, mm.move, `pruning changed the chosen move on ${name}`);
  }
});

test('ordering keeps the exact value and never expands more nodes', () => {
  for (const name of ['midgame', 'double-threat', 'tall-column', 'scattered']) {
    const ab = ask(name, 'alphabeta');
    const or = ask(name, 'ordering');
    assert.equal(or.value, ab.value, `move ordering changed the value on ${name}`);
    assert.equal(or.move, ab.move, `move ordering changed the move on ${name}`);
    assert.ok(or.nodes <= ab.nodes, `ordering expanded more nodes on ${name}`);
    assert.ok(ab.nodes <= ask(name, 'minimax').nodes, `alpha-beta expanded more nodes than plain minimax on ${name}`);
  }
});

test('expectimax is deterministic and stays inside the value bounds', () => {
  const a = ask('midgame', 'expectimax');
  const b = ask('midgame', 'expectimax');
  assert.deepEqual(a, b);
  assert.ok(a.value > -1000000 && a.value < 1000000);
});

test('mcts: fixed seed and budget reproduce the move exactly', () => {
  const a = ask('midgame', 'mcts');
  const b = ask('midgame', 'mcts');
  assert.deepEqual(a, b);
  assert.equal(a.nodes, scenarios.midgame.iterations);
  const s = scen('midgame');
  const board = core.boardFromMoves(s.moves);
  assert.ok(core.legalMoves(board).includes(a.move));
});

test('random: reproducible under a fixed seed and always legal', () => {
  const a = ask('midgame', 'random');
  const b = ask('midgame', 'random');
  assert.deepEqual(a, b);
  const s = scen('midgame');
  const board = core.boardFromMoves(s.moves);
  assert.ok(core.legalMoves(board).includes(a.move));
});

test('a decided position reports no move for any agent', () => {
  const decided = scen('win-now');
  decided.moves = decided.moves.concat([3]); // red wins with this drop
  for (const agent of core.agents) {
    const r = core.runScenario({
      moves: decided.moves, agent: agent, depth: 4, eval: 'combined',
      seed: 7, iterations: 200
    });
    assert.equal(r.move, null, `${agent} moved in a finished game`);
  }
});

test('default state and API surface are sane', () => {
  const s = core.defaultState();
  assert.equal(s.agent, 'alphabeta');
  assert.equal(s.eval, 'combined');
  assert.equal(core.cols, 7);
  assert.equal(core.rows, 6);
  assert.equal(core.agents.length, 6);
  assert.equal(core.evals.length, 5);
  assert.equal(core.windows.length, 69);
  const b = core.boardFromMoves([3]);
  assert.equal(core.dropRow(b, 3), 4, 'first centre drop must sit on row 4');
  assert.equal(core.playerToMove(b), 2);
});
