"""Tests for the Python reference implementation of the Game Lab.

Scientific checks (exactness of pruning, threat handling, determinism) plus
shared-scenario behaviour. The same scenarios are executed by the JS unit
tests and by the cross-validation script.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "python"))

from ai_lab_game import game  # noqa: E402

SCENARIOS = json.loads((ROOT / "tests" / "js" / "scenarios.json").read_text(encoding="utf-8"))

TREE_AGENTS = ("minimax", "alphabeta", "ordering", "expectimax")


def scen(name: str) -> dict:
    s = dict(SCENARIOS[name])
    s.pop("$note", None)
    s.pop("$comment", None)
    return s


def ask(name: str, agent: str, **override) -> dict:
    s = scen(name)
    q = {"moves": s["moves"], "agent": agent, "depth": s["depth"], "eval": s["eval"],
         "seed": s["seed"], "iterations": s["iterations"]}
    q.update(override)
    return game.run_scenario(q)


def test_opening_all_agents_return_legal_moves() -> None:
    board = game.make_board()
    for agent in game.AGENTS:
        r = ask("opening", agent)
        assert r["move"] in game.legal_moves(board)
        assert r["nodes"] >= 1


def test_win_now_is_taken_by_every_tree_agent() -> None:
    for agent in TREE_AGENTS:
        r = ask("win-now", agent)
        assert r["move"] == 3, f"{agent} missed a one-ply win"
        assert r["value"] == game.WIN


def test_must_block_is_seen_at_depth_two() -> None:
    for agent in TREE_AGENTS:
        r = ask("must-block", agent)
        assert r["move"] == 3, f"{agent} failed to block column 3"
    shallow = ask("must-block", "expectimax", depth=1)
    assert shallow["move"] is not None


def test_alphabeta_is_exactly_minimax() -> None:
    for name in ("opening", "midgame", "win-now", "must-block", "double-threat", "tall-column", "scattered"):
        mm = ask(name, "minimax")
        ab = ask(name, "alphabeta")
        assert ab["value"] == mm["value"], f"pruning changed the root value on {name}"
        assert ab["move"] == mm["move"], f"pruning changed the chosen move on {name}"


def test_ordering_keeps_value_and_prunes_at_least_as_much() -> None:
    for name in ("midgame", "double-threat", "tall-column", "scattered"):
        ab = ask(name, "alphabeta")
        orr = ask(name, "ordering")
        assert orr["value"] == ab["value"], f"move ordering changed the value on {name}"
        assert orr["move"] == ab["move"], f"move ordering changed the move on {name}"
        assert orr["nodes"] <= ab["nodes"], f"ordering expanded more nodes on {name}"
        assert ab["nodes"] <= ask(name, "minimax")["nodes"]


def test_expectimax_is_deterministic_and_bounded() -> None:
    a = ask("midgame", "expectimax")
    b = ask("midgame", "expectimax")
    assert a == b
    assert -game.WIN < a["value"] < game.WIN


def test_mcts_is_reproducible_with_fixed_seed_and_budget() -> None:
    a = ask("midgame", "mcts")
    b = ask("midgame", "mcts")
    assert a == b
    assert a["nodes"] == scen("midgame")["iterations"]
    board = game.board_from_moves(scen("midgame")["moves"])
    assert a["move"] in game.legal_moves(board)


def test_random_is_reproducible_and_legal() -> None:
    a = ask("midgame", "random")
    b = ask("midgame", "random")
    assert a == b
    board = game.board_from_moves(scen("midgame")["moves"])
    assert a["move"] in game.legal_moves(board)


def test_decided_position_reports_no_move() -> None:
    decided = scen("win-now")
    decided["moves"] = decided["moves"] + [3]
    for agent in game.AGENTS:
        r = game.run_scenario({"moves": decided["moves"], "agent": agent,
                               "depth": 4, "eval": "combined", "seed": 7, "iterations": 200})
        assert r["move"] is None, f"{agent} moved in a finished game"


def test_default_state_and_windows() -> None:
    s = game.default_state()
    assert s["agent"] == "alphabeta"
    assert s["eval"] == "combined"
    assert (game.COLS, game.ROWS) == (7, 6)
    assert len(game.AGENTS) == 6 and len(game.EVALS) == 5
    assert len(game.WINDOWS) == 69
    b = game.board_from_moves([3])
    assert game.drop_row(b, 3) == 4
    assert game.player_to_move(b) == 2
