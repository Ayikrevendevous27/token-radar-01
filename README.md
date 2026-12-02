# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Ayikrevendevous27/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Ayikrevendevous27/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Pre-token protocols ranked by implied value, with a farm plan for each.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input kit/input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

## About this entry

- **Account:** keen-coyote-26-7614 (make.fun), wallet `9FufJQQ2PwJnDaJXd1HSfYdpR4CLon6ejCWxRCG9tL4W`
- **GitHub:** Ayikrevendevous27
- **Snapshot:** DefiLlama protocols, fetched 2026-11-14 (`kit/input/snapshot.json`, read-only). Watchlist floor $50M TVL, 40 protocols; board adds 160 early pre-token rows below the floor.
- **Model:** radar-2 — `implied = round(TVL^0.9 × 2.0 × (1 + clamp(change_7d, -60, 120)/100 × 0.6) × (0.6 + min(age,1095)/1095 × 0.4) × category(0.90–1.10) × chains(0.97–1.05))`. Live-token median market-cap/TVL in the snapshot is ~0.21, so the scale is in the market's own range. No protocol name is special-cased. Each row carries a live-token comparable in the same category.
- **Run:** `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input kit/input/snapshot.json` (Node 22.18+, tested on Node 24.22.1). Writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/`, `out/dossier.json`.
- **Dashboard:** static page, no network. Board, search, category + chain filters, sort, live-token view, per-protocol detail (model breakdown, comparable, farm plan, risks), model sandbox sliders, CSV export.
- **Status:** built locally. Screenshots in `screenshots/` are the kit starter placeholders — replace with real screenshots of this dashboard (board, detail, filtered view) before submitting.
