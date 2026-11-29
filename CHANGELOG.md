# Changelog

All notable changes to this project are documented here. The format follows
Keep a Changelog (https://keepachangelog.com/en/1.1.0/) and the project uses
Semantic Versioning (https://semver.org/).

## [1.0.0] - 2026-11-29

### Added
- Six game-playing agents for Connect Four (7 x 6): uniform random,
  full Minimax, alpha-beta, alpha-beta with move ordering, Expectimax
  with a uniform opponent model, and MCTS with UCB1 and a fixed rollout
  cutoff.
- Five evaluation functions: zero, centre-column control, four-window
  scores, centre + windows, and an aggressive variant that doubles own
  threats.
- A playable bilingual demo (fa/rtl default, en/ltr) with light/dark
  themes: human-versus-agent or agent-versus-agent play, drop animation
  board, last-move and winning-line markers, stat chips (moves, nodes,
  time, value, turn, result), an event log, and keyboard shortcuts
  (1-7, Space, S, N).
- Six curated teaching positions (opening, midgame, win in one, must
  block, double threat, endgame) loadable from the controls panel.
- "Compare all agents on this board" table reporting move, value, node
  count and time for all six agents on the current position.
- Python reference implementation mirroring the browser core, 10 pytest
  tests, 10 node:test tests on the shipped code, and a cross-validation
  command (`scripts/tools.py cross`, 48/48 identical at release). MCTS
  uses a hand-rolled ln built from basic IEEE-754 operations so V8 and
  CPython agree bit for bit.
- Repository check command (media, docs, i18n, license, secrets) and
  CI + GitHub Pages workflows.
