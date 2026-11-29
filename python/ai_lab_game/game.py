"""Game Lab — Python reference implementation.

A line-by-line mirror of ``src/core.js`` (the browser core): same board model
(flat array of 42, drop to the lowest empty row), same window scan order, same
xorshift32 stream, same hand-rolled ``ln`` with an identical sequence of basic
IEEE-754 operations. The two implementations are cross-validated on shared
scenarios (``tests/js/scenarios.json``) and must agree exactly.

Game: Connect Four on 7 x 6. 0 empty, 1 red (moves first), 2 yellow;
index = r * 7 + c with r = 0 the top row.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Tuple

COLS, ROWS, CELLS = 7, 6, 42
WIN = 1000000
AGENTS = ("random", "minimax", "alphabeta", "ordering", "expectimax", "mcts")
EVALS = ("zero", "center", "window", "combined", "aggressive")
SQRT2 = 1.4142135623730951
MCTS_ROLLOUTS = 30

Board = List[int]


class Rng:
    """xorshift32 — identical bit stream to the JS Rng."""

    def __init__(self, seed: int) -> None:
        # JS: (seed | 0) === 0 ? 0x9E3779B9 : (seed | 0)
        v = seed if seed < 2**31 else seed - 2**32
        self.x = 0x9E3779B9 if v == 0 else (v & 0xFFFFFFFF)

    def next(self) -> float:
        x = self.x
        x ^= (x << 13) & 0xFFFFFFFF
        x ^= x >> 17
        x ^= (x << 5) & 0xFFFFFFFF
        self.x = x & 0xFFFFFFFF
        return self.x / 4294967296


def ln_det(x: float) -> float:
    """Deterministic ln from basic operations only (same op order as JS)."""
    if x <= 0:
        return 0.0
    e = 0
    while x > 2:
        x = x / 2
        e += 1
    while x < 1:
        x = x * 2
        e -= 1
    y = (x - 1) / (x + 1)
    y2 = y * y
    s = 0.0
    p = y
    for k in range(10):
        s = s + p / (2 * k + 1)
        p = p * y2
    return 2 * s + e * 0.6931471805599453


def make_board() -> Board:
    return [0] * CELLS


def clone_board(b: Board) -> Board:
    return b[:]


def drop_row(board: Board, c: int) -> int:
    for r in range(ROWS - 1, -1, -1):
        if board[r * COLS + c] == 0:
            return r
    return -1


def apply_move(board: Board, c: int, player: int) -> int:
    r = drop_row(board, c)
    if r < 0:
        return -1
    board[r * COLS + c] = player
    return r


def undo_move(board: Board, c: int, r: int) -> None:
    board[r * COLS + c] = 0


def legal_moves(board: Board) -> List[int]:
    return [c for c in range(COLS) if board[c] == 0]


def is_full(board: Board) -> bool:
    return all(board[c] != 0 for c in range(COLS))


def other(p: int) -> int:
    return 2 if p == 1 else 1


_DIRS = ((0, 1), (1, 0), (1, 1), (1, -1))


def find_winner(board: Board) -> Dict[str, object]:
    for r in range(ROWS):
        for c in range(COLS):
            p = board[r * COLS + c]
            if p == 0:
                continue
            for dr, dc in _DIRS:
                line = [r * COLS + c]
                ok = True
                for k in range(1, 4):
                    rr, cc = r + dr * k, c + dc * k
                    if not (0 <= rr < ROWS and 0 <= cc < COLS) or board[rr * COLS + cc] != p:
                        ok = False
                        break
                    line.append(rr * COLS + cc)
                if ok:
                    return {"winner": p, "line": line}
    return {"winner": 0, "line": None}


def board_from_moves(moves: List[int]) -> Board:
    b = make_board()
    player = 1
    for m in moves:
        apply_move(b, m, player)
        player = other(player)
    return b


def player_to_move(board: Board) -> int:
    n = sum(1 for v in board if v != 0)
    return 1 if n % 2 == 0 else 2


# The 69 four-cell windows in fixed scan order (H, V, D\\, D/) — identical to JS.
WINDOWS: List[Tuple[int, int, int, int]] = []
for _r in range(ROWS):
    for _c in range(COLS - 3):
        WINDOWS.append(tuple(_r * COLS + _c + k for k in range(4)))
for _c in range(COLS):
    for _r in range(ROWS - 3):
        WINDOWS.append(tuple((_r + k) * COLS + _c for k in range(4)))
for _r in range(ROWS - 3):
    for _c in range(COLS - 3):
        WINDOWS.append(tuple((_r + k) * COLS + _c + k for k in range(4)))
for _r in range(3, ROWS):
    for _c in range(COLS - 3):
        WINDOWS.append(tuple((_r - k) * COLS + _c + k for k in range(4)))

WINDOW_SCORES = (0, 1, 10, 100)


def center_count(board: Board, p: int) -> int:
    return sum(1 for r in range(ROWS) if board[r * COLS + 3] == p)


def window_score(board: Board, player: int, own_mult: int = 1) -> int:
    opp = other(player)
    total = 0
    for w in WINDOWS:
        me = oo = 0
        for idx in w:
            v = board[idx]
            if v == player:
                me += 1
            elif v == opp:
                oo += 1
        if oo == 0:
            total += own_mult * WINDOW_SCORES[me]
        if me == 0:
            total -= WINDOW_SCORES[oo]
    return total


def make_eval(name: str):
    if name == "zero":
        return lambda b, p: 0
    if name == "center":
        return lambda b, p: 3 * (center_count(b, p) - center_count(b, other(p)))
    if name == "window":
        return lambda b, p: window_score(b, p, 1)
    if name == "aggressive":
        return lambda b, p: window_score(b, p, 2)
    return lambda b, p: window_score(b, p, 1) + 3 * (center_count(b, p) - center_count(b, other(p)))


def terminal_value(term: Dict[str, object], player: int) -> int:
    if term["winner"] == player:
        return WIN
    if term["winner"] == other(player):
        return -WIN
    return 0


def ordered_moves(board: Board, player: int) -> List[int]:
    legal = legal_moves(board)
    opp = other(player)
    scored: List[Optional[Tuple[int, int]]] = []
    for c in legal:
        s = 3 - abs(c - 3)
        r = drop_row(board, c)
        board[r * COLS + c] = player
        if find_winner(board)["winner"] == player:
            s += 1000000
        board[r * COLS + c] = opp
        if find_winner(board)["winner"] == opp:
            s += 500000
        board[r * COLS + c] = 0
        scored.append((s, c))
    out: List[int] = []
    for _ in range(len(scored)):
        best_idx = -1
        best_s = -math.inf
        for j in range(len(scored)):
            if scored[j] is not None and scored[j][0] > best_s:
                best_s = scored[j][0]
                best_idx = j
        out.append(scored[best_idx][1])
        scored[best_idx] = None
    return out


def minimax_value(board: Board, player: int, depth: int, eval_fn, alpha: float, beta: float,
                  use_ab: bool, use_order: bool, counter: Dict[str, int]) -> float:
    term = find_winner(board)
    if term["winner"] != 0 or is_full(board):
        counter["nodes"] += 1
        return terminal_value(term, player)
    if depth == 0:
        counter["nodes"] += 1
        return eval_fn(board, player)
    counter["nodes"] += 1
    moves = ordered_moves(board, player) if use_order else legal_moves(board)
    if use_ab:
        best = -math.inf
        for c in moves:
            r = apply_move(board, c, player)
            v = -minimax_value(board, other(player), depth - 1, eval_fn, -beta, -alpha, True, use_order, counter)
            undo_move(board, c, r)
            if v > best:
                best = v
            if best > alpha:
                alpha = best
            if alpha >= beta:
                break
        return best
    best2 = -math.inf
    for c in moves:
        r = apply_move(board, c, player)
        v2 = -minimax_value(board, other(player), depth - 1, eval_fn, 0, 0, False, False, counter)
        undo_move(board, c, r)
        if v2 > best2:
            best2 = v2
    return best2


def expecti_max(board: Board, player: int, depth: int, eval_fn, counter: Dict[str, int]) -> float:
    term = find_winner(board)
    if term["winner"] != 0 or is_full(board):
        counter["nodes"] += 1
        return terminal_value(term, player)
    if depth == 0:
        counter["nodes"] += 1
        return eval_fn(board, player)
    counter["nodes"] += 1
    best = -math.inf
    for c in legal_moves(board):
        r = apply_move(board, c, player)
        v = expecti_chance(board, other(player), depth - 1, eval_fn, counter)
        undo_move(board, c, r)
        if v > best:
            best = v
    return best


def expecti_chance(board: Board, player: int, depth: int, eval_fn, counter: Dict[str, int]) -> float:
    term = find_winner(board)
    if term["winner"] != 0 or is_full(board):
        counter["nodes"] += 1
        # values stay relative to the maximising agent (other(player)) all the way down
        return terminal_value(term, other(player))
    if depth == 0:
        counter["nodes"] += 1
        return eval_fn(board, other(player))
    counter["nodes"] += 1
    moves = legal_moves(board)
    total = 0.0
    for c in moves:
        r = apply_move(board, c, player)
        total += expecti_max(board, other(player), depth - 1, eval_fn, counter)
        undo_move(board, c, r)
    return total / len(moves)


def argmax_move(board: Board, player: int, depth: int, eval_fn, mode: str, counter: Dict[str, int]):
    moves = ordered_moves(board, player) if mode == "ordering" else legal_moves(board)
    best_move = moves[0] if moves else None
    best_val = -math.inf
    for c in moves:
        r = apply_move(board, c, player)
        if mode == "expectimax":
            v = expecti_chance(board, other(player), depth - 1, eval_fn, counter)
        else:
            use_ab = mode in ("alphabeta", "ordering")
            v = -minimax_value(board, other(player), depth - 1, eval_fn, -math.inf, math.inf, use_ab, mode == "ordering", counter)
        undo_move(board, c, r)
        if v > best_val:
            best_val = v
            best_move = c
    return {"move": best_move, "value": best_val}


def _ucb(wins: float, visits: int, parent_visits: int) -> float:
    if visits == 0:
        return math.inf
    return wins / visits + SQRT2 * math.sqrt(ln_det(parent_visits) / visits)


class _Node:
    __slots__ = ("move", "just_moved", "parent", "wins", "visits", "kids", "untried")

    def __init__(self, move, just_moved, parent, untried):
        self.move = move
        self.just_moved = just_moved
        self.parent = parent
        self.wins = 0.0
        self.visits = 0
        self.kids: List["_Node"] = []
        self.untried: List[int] = untried


def mcts_search(board: Board, player: int, iterations: int, seed: int, eval_fn, counter: Dict[str, int]):
    rng = Rng(seed)
    counter["nodes"] = 0
    root = _Node(None, None, None, legal_moves(board))
    result = {"move": None, "value": 0.0}

    for _ in range(iterations):
        counter["nodes"] += 1
        node = root
        b = clone_board(board)
        pl = player
        while len(node.untried) == 0 and len(node.kids) > 0:
            best_kid = node.kids[0]
            best_u = -math.inf
            for kid in node.kids:
                u = _ucb(kid.wins, kid.visits, node.visits)
                if u > best_u:
                    best_u = u
                    best_kid = kid
            node = best_kid
            apply_move(b, node.move, pl)
            pl = other(pl)
        if len(node.untried) > 0:
            idx = math.floor(rng.next() * len(node.untried))
            mv = node.untried.pop(idx)
            apply_move(b, mv, pl)
            child = _Node(mv, pl, node, legal_moves(b))
            node.kids.append(child)
            pl = other(pl)
            node = child
        term = find_winner(b)
        if term["winner"] != 0:
            z = 1.0 if term["winner"] == pl else 0.0
        elif is_full(b):
            z = 0.5
        else:
            cur = pl
            ply = 0
            z = 0.5
            while True:
                term = find_winner(b)
                if term["winner"] != 0:
                    z = 1.0 if term["winner"] == pl else 0.0
                    break
                if is_full(b):
                    z = 0.5
                    break
                if ply >= MCTS_ROLLOUTS:
                    e = eval_fn(b, pl)
                    z = (e + 5000) / 10000
                    if z < 0:
                        z = 0.0
                    if z > 1:
                        z = 1.0
                    break
                legal = legal_moves(b)
                pick = legal[math.floor(rng.next() * len(legal))]
                apply_move(b, pick, cur)
                cur = other(cur)
                ply += 1
        n = node
        while n is not None:
            n.visits += 1
            if n.just_moved is not None:
                n.wins += z if n.just_moved == pl else 1 - z
            n = n.parent
    if len(root.kids) > 0:
        best = root.kids[0]
        for kid in root.kids[1:]:
            if kid.visits > best.visits:
                best = kid
        result["move"] = best.move
        result["value"] = best.wins / best.visits if best.visits > 0 else 0.0
    return result


def run_scenario(scen: dict) -> dict:
    board = board_from_moves(scen.get("moves") or [])
    player = player_to_move(board)
    eval_fn = make_eval(scen.get("eval") or "combined")
    depth = scen.get("depth") or 4
    agent = scen.get("agent") or "alphabeta"
    counter = {"nodes": 0}
    term = find_winner(board)
    if term["winner"] != 0 or is_full(board):
        return {"move": None, "value": 0, "nodes": 0}
    if agent == "random":
        rng = Rng(scen.get("seed") or 7)
        legal = legal_moves(board)
        return {"move": legal[math.floor(rng.next() * len(legal))], "value": 0, "nodes": 1}
    if agent in ("minimax", "alphabeta", "ordering", "expectimax"):
        res = argmax_move(board, player, depth, eval_fn, agent, counter)
        return {"move": res["move"], "value": res["value"], "nodes": counter["nodes"]}
    if agent == "mcts":
        res = mcts_search(board, player, scen.get("iterations") or 400, scen.get("seed") or 7, eval_fn, counter)
        return {"move": res["move"], "value": res["value"], "nodes": counter["nodes"]}
    return {"move": None, "value": 0, "nodes": 0}


def default_state() -> dict:
    return {
        "moves": [], "agent": "alphabeta", "depth": 5,
        "eval": "combined", "seed": 7, "iterations": 800,
    }
