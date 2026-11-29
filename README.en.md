# Game Lab — Adversarial Search, Interactively

![CI](https://github.com/ParsaFathii/ai-lab-game/actions/workflows/ci.yml/badge.svg)
![Live Demo](https://img.shields.io/badge/Live_Demo-online-0d9488)
![License](https://img.shields.io/badge/License-MIT-green)

The second lab of the AI Learning Labs collection: a bilingual (Persian/English) interactive laboratory for the adversarial-search chapter of an AI course, built around **Connect Four**. Six agents play, get compared, and can be played against:

- **Random** — the baseline every other agent must beat
- **Full Minimax** — the complete game tree to a fixed depth
- **Alpha-beta** — the exact Minimax result with far fewer expanded nodes
- **Alpha-beta + move ordering** — the same result with even harder pruning
- **Expectimax** — modelling a non-optimal opponent as a chance node
- **MCTS (UCT)** — Monte Carlo Tree Search, the modern-era algorithm

The online version needs no installation: **https://parsafathii.github.io/ai-lab-game/**

The previous lab in this collection (Search Lab) lives here: https://github.com/ParsaFathii/ai-lab-search

---

## 1. Project Overview

This repository is a "lab", not a snippet dump. The page is built as one self-contained HTML file: no network requests, no CDN, no tracking — the Persian font, the styles, the algorithm core and the UI all live inside that single file. You can put `index.html` on a USB stick and run it offline at full quality.

In the page you separately choose who plays each side (red and yellow): a human, or any of the six agents. You can change the search depth, the MCTS simulation budget and the evaluation function; load curated teaching positions (win in one, must block, double threat, ...); run a comparison table of all six agents on the exact current board; and watch the node counters as the agents think.

There are two parallel implementations of the core: a pure JavaScript core that runs in the page, and a line-by-line Python reference. The two are cross-validated on 48 combinations (8 positions x 6 agents) and must agree bit for bit — that strictness is what makes the numbers in the tables trustworthy.

## 2. Educational Objective

The goal is to move a student from "has heard of Minimax" to "has watched it behave". When the comparison table shows that on one position full Minimax expands 18,901 nodes, alpha-beta 4,314, and the ordered variant 2,063 — all returning the same value — "pruning without losing correctness" stops being a textbook sentence.

Three concrete goals:

1. **Structural intuition**: see game trees, turns, MAX/MIN nodes and evaluated leaves on a real board.
2. **Correctness and optimality**: understand which agent is optimal against a perfect opponent, and which is merely usually-good (Expectimax, MCTS).
3. **Measurement skills**: learn to cost a search by counting nodes and time, and to quantify what each improvement (pruning, ordering, simulation budget) buys.

## 3. University Concepts Covered

- Two-player, zero-sum games with perfect information
- The game tree; MAX and MIN nodes
- The Minimax algorithm and its optimality against a perfect opponent
- Alpha-beta pruning, the (alpha, beta) window and the cut condition
- Move ordering and its effect on pruning power
- Expectimax and chance nodes (expected values)
- Monte Carlo Tree Search, the UCB1 policy and the exploration constant C
- Leaf evaluation functions, depth limits and the horizon effect
- Time and space complexity b^d, and the b^(d/2) improvement
- Immediate threats and the double-threat fork

## 4. Learning Objectives

After working with this lab you should be able to:

1. Compute Minimax by hand on a small given tree.
2. Explain why alpha-beta never picks a worse move than full Minimax.
3. Construct at least two positions where move ordering cuts the node count several-fold.
4. State the difference between a MIN node and a chance node, and the opponent model each assumes.
5. Write the UCB1 formula and explain the role of C in the exploration/exploitation balance.
6. Design two different evaluation functions and predict the playing style each produces.
7. Estimate the cost of one extra ply of depth from a node count.
8. Explain why "win in one" yields the same move for every tree agent while shallow evaluations can drift.

## 5. Prerequisites

No installation is needed to use the page; for a deep read you will want:

- **Recursion and trees**: recursive calls, preorder traversal, tree height.
- **Zero-sum**: one player's win is the other's loss — this is what legitimises value negation.
- **Basic expected value**: weighted averaging is all Expectimax needs.
- **Logarithms and square roots**: only for reading UCB1.
- **Introductory Python or JavaScript**: if you intend to read or extend the code.

## 6. Intuitive Explanation

Imagine sitting across an opponent who thinks exactly like you. If a "good move" is one that stays useful under the worst plausible reply, you must predict all of the opponent's answers, and for each of those all of your own follow-ups, and so on. That is precisely what Minimax does: it predicts the future to a fixed depth, puts a number at the end of each branch, then walks back up, maximising on its own turns and minimising on the opponent's.

The problem is the explosion: every level multiplies the state count by up to 7. Alpha-beta makes the same prediction lazily: once you know you can guarantee "at least this much" in one branch, a branch where the opponent can keep you below that no longer deserves attention. Move ordering means trying the most promising options first, so those guarantees firm up early and cuts happen sooner.

Expectimax is for when the opponent is not all-knowing: instead of assuming the worst, you average. MCTS flips the philosophy entirely: rather than building a complete tree to a fixed depth, it spends a simulation budget on the branches that look promising, and the more budget it gets, the sharper its judgement becomes.

## 7. Mathematical Foundations

**Minimax value.** For a state s with depth budget d, the value is defined from the perspective of the side to move:

```
V(s) = +WIN                     if the side to move has won
V(s) = -WIN                     if the opponent has won
V(s) = 0                        on a draw
V(s) = Eval(s)                  if d = 0
V(s) = max(a legal) -V(child)   at a MAX node
V(s) = min(a legal) -V(child)   at a MIN node
```

(The code uses the negamax form: every node's value is for its own side to move and children negate — legitimate because the game is zero-sum.)

**Alpha-beta pruning.** alpha is the maximiser's current promise, beta the minimiser's; the cut condition is:

```
if alpha >= beta:  cut
```

At a MAX node, alpha updates and the window is passed inverted to children. The key fact: pruning never changes the root value; it only refuses to read provably irrelevant subtrees. With perfect move ordering the complexity drops from O(b^d) to O(b^(d/2)) — the same budget reaches roughly twice as deep.

**Expectimax.** At a chance node the minimum is replaced by an expectation:

```
V_chance(s) = (1/|A|) * sum_a V_max(child(s, a))
```

under a uniform-random opponent model. Values are no longer guarantees; they are expectations.

**UCB1.** A child i of a node with N visits, itself visited n_i times, is scored:

```
UCB1(i) = Q_i + C * sqrt( ln(N) / n_i )
```

with Q_i the mean reward and C ~ sqrt(2). The first term exploits, the second explores. After N simulations the move with the most visits is played. In this project ln is implemented as a fixed series of basic arithmetic operations only, so the JS and Python results stay bit-identical across runtimes.

**Evaluations.** The board decomposes into 69 four-cell windows (24 horizontal, 21 vertical, 24 diagonal). A window free of opponent stones scores 1/10/100 for 1/2/3 own stones respectively, symmetrically negative for opponent windows. `center` counts only the middle column, `combined` adds both, and `aggressive` doubles the own-window scores.

## 8. The Algorithm

| Agent | Central idea | Guarantee |
|---|---|---|
| Random | uniform over half-empty columns | none |
| Full Minimax | complete lookahead to depth d | optimal vs. a perfect opponent within that horizon |
| Alpha-beta | the same search with window cuts | same result, far fewer nodes |
| Alpha-beta + ordering | try wins/blocks/centre first | same result, fewer nodes still |
| Expectimax | averaging over the modelled opponent | no guarantee; fits non-optimal opponents |
| MCTS (UCT) | N simulations guided by UCB1 | converges to Minimax as N grows |

## 9. Step-by-Step Walkthrough

The path of one AI move:

1. The user (or the auto-player) hands the turn to an agent.
2. The UI keeps the state as the list of played columns and passes it to `runScenario` with the agent, depth, evaluation, random seed and budget.
3. The JS core builds the 42-cell array and runs the chosen agent.
4. For tree agents, every legal move of the side to move is searched to the remaining depth; leaves are scored by the chosen evaluation; the node counter climbs.
5. The best move (first maximum on ties) is returned; the UI drops the piece, reports time and nodes on the chips, and appends an event to the log.
6. If a four-in-a-row exists the white win line is drawn, auto-play stops, and the result is recorded.

To see pruning in action, load the "double threat" position and press compare: plain alpha-beta expands 1,027 nodes and the ordered variant finds the same move with 236.

## 10. Pseudocode

**Minimax (negamax form):**

```
function minimax(node, depth, player):
    if winner(node) != 0 or depth = 0:
        return score(node, player)
    best = -inf
    for each legal column c:
        drop c
        best = max(best, -minimax(node, depth-1, other(player)))
        undo c
    return best
```

**Alpha-beta:**

```
function ab(node, depth, alpha, beta):
    if terminal or depth = 0: return score(node)
    v = -inf
    for each move c:
        drop c
        v = max(v, -ab(node, depth-1, -beta, -alpha))
        undo c
        alpha = max(alpha, v)
        if alpha >= beta: break
    return v
```

**Move ordering:** before the alpha-beta loop, columns are sorted by: (1) drops that win immediately, (2) drops that block an immediate opponent win, (3) centre-out: 3, 2, 4, 1, 5, 0, 6.

**Expectimax:**

```
function expecti(node, depth, player):
    if terminal or depth = 0: return score
    if node is MAX:  return max over moves of expecti(child, depth-1, CHANCE)
    if node is CHANCE: return average over moves of expecti(child, depth-1, MAX)
```

**MCTS:**

```
repeat N times:
    select: from root, walk down children by UCB1
    expand: add one untried child
    simulate: uniform random rollout, at most 30 plies,
              then eval mapped to [0,1]
    backprop: visits++ on the path; wins += z (from mover's view)
play root child with max visits
```

## 11. Time and Space Complexity

With branching b ~ 7 and depth d:

| Agent | Time | Space |
|---|---|---|
| Full Minimax | O(b^d) | O(d) |
| Alpha-beta | between O(b^d) and O(b^(d/2)) | O(d) |
| Move ordering | same as alpha-beta, in practice near the lower bound | O(d) |
| Expectimax | O(b^d) with a larger constant | O(d) |
| MCTS | O(N*L) with L the rollout length | O(N) for the tree |

Real numbers from this project (Python, an ordinary CPU): on the empty board at depth 5, full Minimax expands 19,607 nodes in ~450 ms, alpha-beta 6,636 in ~140 ms, and the ordered variant 2,048 in ~105 ms. Good pruning buys roughly a factor of ten.

## 12. Architecture and Project Structure

```
ai-lab-game/
├── index.html                 ← build output (self-contained; not kept in git)
├── src/
│   ├── core.js                ← pure core: six agents + five evaluations (no DOM)
│   ├── ui.js                  ← page, canvas, controls, log (only LabCore and LAB_META)
│   ├── meta.json              ← all fa/en strings in one place
│   └── styles.css             ← light/dark theming and RTL/LTR
├── python/
│   ├── ai_lab_game/game.py    ← the reference implementation; line-by-line mirror of core.js
│   └── tests/test_game.py     ← 10 pytest tests
├── tests/js/
│   ├── game.test.mjs          ← 10 node:test tests against the code inside index.html
│   ├── scenarios.json         ← 8 shared positions for tests and cross-validation
│   └── extract_core.mjs       ← pulls the core out of index.html for node
├── scripts/
│   ├── build.py               ← builds the self-contained index.html (font embedded)
│   └── tools.py               ← cross / record / check
├── docs/media/                ← real screenshots and GIF (output of record)
└── .github/workflows/         ← CI and Pages
```

The golden rule: `core.js` and `game.py` touch no DOM, no network, no clock and no system randomness — randomness only ever comes from an explicit seed. That is why the two languages must agree exactly, and `tools.py cross` proves it on every run (48/48).

## 13. Screenshots

Main view (Persian, light theme) — the board, stat chips, controls panel:

![Main view](docs/media/screenshot-desktop-fa.png)

The agent comparison table on one position — the "nodes" column shows what pruning buys:

![Comparison](docs/media/screenshot-desktop-fa-compare.png)

The same page in English (LTR):

![English](docs/media/screenshot-desktop-en.png)

The mobile view (390 px) — fully responsive:

![Mobile](docs/media/screenshot-mobile-fa.png)

## 14. Recorded GIFs

The GIF below is a real recording of the page (no editing; produced by `tools.py record` from the page itself): a full game of **alpha-beta (red) versus MCTS (yellow)** at x8 speed. The game lasted 32 moves and yellow (MCTS) won. Red plays depth-5 alpha-beta while MCTS gets only 800 simulations — the outcome can defy first expectations, which is exactly the kind of discussion a good class deserves.

![Real gameplay](docs/media/demo.gif)

## 15. Live Demo

**https://parsafathii.github.io/ai-lab-game/**

The page is published by the workflow every time `main` updates. Since the file is self-contained, saving it from the browser also works offline.

## 16. Using the Online Demo

- **Choosing players**: set "Red player" and "Yellow player" independently to human or any of the six agents. Default: human versus alpha-beta.
- **Search depth** (1-6): directly affects the tree agents. Warning: full Minimax at depth 6 is heavy; alpha-beta is comfortable.
- **MCTS simulation budget** (100-3000): more is better and slower.
- **Evaluation function**: five options; their differences show best in quiet positions (midgame).
- **Playback speed**: x0.5 to x8 for auto play.
- **Preset positions**: opening, midgame, win in one, must block, double threat, endgame.
- **Buttons**: new game - auto play (two AIs against each other) - one move.
- **Compare**: "Compare all agents on this board" builds a move/value/nodes/time table for all six agents.
- **Keyboard shortcuts**: keys 1-7 drop in a column - Space auto play - S one move - N new game.

## 17. Local Installation and Running

Requirements: Python 3.12+, Node.js 22+ (for the tests), and `playwright` plus `ffmpeg` for media generation.

```bash
git clone https://github.com/ParsaFathii/ai-lab-game.git
cd ai-lab-game

# build the self-contained page
python3 -I scripts/build.py

# tests
python -m pytest python/tests -q          # 10 Python tests
node --test tests/js/game.test.mjs        # 10 JavaScript tests

# JS-versus-Python cross-validation (48 combinations)
python3 -I scripts/tools.py cross

# serve locally
python3 -I scripts/tools.py serve --port 8000
# then open http://127.0.0.1:8000/index.html
```

Regenerating the media and the repository check:

```bash
pip install playwright && python -m playwright install --with-deps chromium
sudo apt-get install -y ffmpeg
python3 -I scripts/tools.py record
python3 -I scripts/tools.py check
```

## 18. Worked Examples

**Example 1 - win in one.** Load the "win in one" preset (red owns 0,1,2 on the bottom row). Every tree agent chooses column 4 (index 3) and returns value +1,000,000; the whole search takes just 49 nodes.

**Example 2 - the effect of pruning.** On the empty board at depth 5:

| Agent | Move | Value | Nodes | Time |
|---|---|---|---|---|
| Full Minimax | 3 (third column) | +33 | 19,607 | ~450 ms |
| Alpha-beta | 3 | +33 | 6,636 | ~140 ms |
| Alpha-beta + ordering | 4 | +33 | 2,048 | ~105 ms |

All three values are identical (pruning proven correct), yet the work differs by a factor of ten. Note: among equally-valued moves, the scan order decides which one is reported, so the ordered variant may report a different — equally correct — move.

**Example 3 - changing the evaluation changes the play.** On the "midgame" position with alpha-beta at depth 5:

| Evaluation | Move | Value |
|---|---|---|
| zero | 2 | 0 |
| centre column control | 2 | +3 |
| window scores | 4 | +203 |
| centre + windows | 4 | +206 |
| aggressive | 4 | +148 |

## 19. Suggested Experiments

1. Plot the alpha-beta-to-Minimax node ratio across depths 2-6 in the comparison table; watch the exponential shape.
2. Hold the depth fixed and change only the evaluation; record and compare the first few moves.
3. Pit MCTS with budgets 100/500/2000/5000 against depth-4 alpha-beta; repeat each pairing five times and measure win rates. (Each identical setup is deterministic; vary the depth or the starting position for variety.)
4. On "must block", compare Expectimax at depth 1 versus depth 2; explain why the threat-detection threshold changes.
5. Temporarily change C=sqrt(2) in the code (in both implementations!) to 0.5 and 2, and interpret the exploration behaviour.
6. Run the "double threat" position with the `zero` evaluation at depth 3: the agent only sees win/loss values and wanders mid-board.

## 20. Student Exercises

1. Compute Minimax by hand for the three-level tree given in class and verify against the comparison table.
2. Modify `orderedMoves` so that "checking" an opponent window is also scored; record node counts before/after on ten positions.
3. Write a new evaluation that penalises piece height; add it to `EVALS` in both implementations so cross-validation stays 48/48.
4. Implement negamax with a transposition table and report its effect on node counts.
5. Change MCTS rollouts from uniform-random to a light policy (win/block first); measure the playing strength.
6. Change the Expectimax opponent model from uniform to "depth-1 alpha-beta with probability 0.5" and compare the defensive behaviour.
7. Prove (in a short report) that alpha-beta with the worst possible move ordering prunes nothing at all.
8. Design an experiment showing how the horizon effect fools a depth-2 agent; construct one example position.

## 21. Conceptual Questions

1. Why can alpha-beta never choose a worse move than full Minimax? Argue it.
2. If the evaluation is deterministic but weak, does alpha-beta still return the same move as full Minimax at the same depth?
3. What exactly distinguishes a MIN node from a chance node, and which opponent model does each assume?
4. Why does MCTS finally play the most-visited child rather than the highest win-rate child?
5. If the opponent truly plays uniformly at random, which agent is "optimal in expectation"?
6. Why is the centre column valuable in Connect Four? Which evaluation makes that explicit?
7. What role does the random seed play in reproducibility, and why is an unseeded MCTS unusable for tests?
8. When can more depth produce worse play? (Think about the horizon and unstable evaluations.)

## 22. Answers and Solution Hints

**Q1.** Alpha-beta only removes subtrees proven irrelevant by the (alpha, beta) window, so the root value — and hence the choice among equals — is untouched.

**Q2.** Yes, given the same deterministic evaluation in both: pruning only skips provably dead subtrees. The reported move among equals may differ.

**Q3.** MIN assumes the opponent's rational worst case; a chance node averages all replies with equal weight. The first is worst-case optimal, the second expectation-optimal.

**Q4.** Win-rates are noisy at low visit counts; visits measure confidence. A heavily-visited move is where the search invested the most verification and is usually the strongest.

**Q5.** Expectimax with the uniform model — it matches the true world. MCTS with many simulations also converges to that policy.

**Q6.** A centre piece participates in the most horizontal and diagonal windows at once. `center` and `combined` make this explicit.

**Q7.** A fixed seed makes every run replay the same simulations; without it, MCTS tests would be noisy and the cross-language validation meaningless.

**Q8.** When the real threat forms just outside the horizon and the shallow evaluation cannot see it; a shallow agent may grab a "high-scoring" move that loses outright two plies later.

## 23. Common Pitfalls and Key Points

- **Clicking a full column**: the page shows a message and nothing drops; agents never do this because they only see legal moves.
- **Full Minimax at depth 6**: heavy but feasible (a few seconds); use alpha-beta if in a hurry — the result is the same.
- **Expecting guarantees from Expectimax/MCTS**: these are "usually good"; guarantees only mean something for Minimax/alpha-beta within the same horizon.
- **Comparing timings**: browser timings are approximate; for scientific claims rely on node counts, which are exact.
- **Editing one implementation only**: if you change the core, change `game.py` too or `cross` goes red — that red means the defence system worked, not that it broke.
- **Fonts offline**: the font is embedded in the file, so Persian renders offline; hand-editing `index.html` instead of rebuilding breaks that.
- **Auto play with two humans**: the page deliberately explains that at least one agent is required.

## 24. References

1. Russell, S. & Norvig, P. — *Artificial Intelligence: A Modern Approach*, 4th ed., Chapter 5 (Adversarial Search and Games).
2. Knuth, D. E. & Moore, R. W. (1975) — "An Analysis of Alpha-Beta Pruning", *Artificial Intelligence*, 6(4).
3. Kocsis, L. & Szepesvari, C. (2006) — "Bandit Based Monte-Carlo Planning", ECML (the paper that introduced UCT).
4. Browne, C. et al. (2012) — "A Survey of Monte Carlo Tree Search Methods", *IEEE TCIAIG*, 4(1).
5. Allis, L. V. (1988) — *A Knowledge-based Approach of Connect-Four* (the proof that the game is solved).
6. Pearl, J. (1980) — "Asymptotic Properties of Minimax Trees and Game-Searching Procedures", *Artificial Intelligence*, 14(2).

## 25. Contributing

Before and after every change these five commands must stay green:

```bash
python3 -I scripts/build.py
python -m pytest python/tests -q
node --test tests/js/game.test.mjs
python3 -I scripts/tools.py cross
python3 -I scripts/tools.py check
```

Every new behaviour needs a test; every UI string must be added to `src/meta.json` in both languages (the check fails otherwise); and every core change must be applied to JS and Python together so the cross-validation stays honest. Details in `CONTRIBUTING.md`.

## 26. License and Copyright

The code is released under the MIT license.

```
Copyright (c) 2026 Parsa Fathi
```

The Vazirmatn font is embedded under the SIL Open Font License 1.1; the license text lives in `assets/fonts/OFL.txt` and `THIRD_PARTY_NOTICES.md`. Educational use, modification and redistribution with the license kept are welcome.
