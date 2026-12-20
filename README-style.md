# STYLE Scanner (research / paper only)

A separate scanner of two hypotheses, not a validated trading system. Uses closed 4H, 1H and 5m candles from public Bitget data; no keys, accounts or execution. Existing strategy engines and journal storage remain unchanged.

- TREND: aligned completed 1H/4H EMA20/50, 5m EMA structure, recent EMA20 pullback, breakout close above/below prior three completed 5m candles and directionally improving MACD histogram. Avoid large individual candles and chasing.
- REVERSAL: counter to 4H EMA direction; sweep of prior 12 completed hourly-bar extremes with volatility confirmation, reclaim, then later 5m structure breakout. Setup expires after 60 minutes.
- Entry 1/2/3: reference breakout level and 0.15/0.30 ATR pullback levels. Not three orders. Stop from recent structure with 0.1 ATR buffer. Risk distance 0.24–2% and <=3 ATR. Triggered state requires fresh data and the current price within the admissible region; only closed bars create signals.
- Replay: single next-open fill subject to price/risk check; stop first when both stop/target touched; gap-through stop uses adverse open; TP1 = 1.5R on actual simulated fill; full exit after 2 hours if neither stop nor target. Round-trip 0.12% of entry notional. One position per method/symbol. No leverage, actual funding, or general slippage. Reference TP2/TP3 not used for replay.
- The page recalculates up to 24 hours of available data, not a persistent account or journal.

Historical initial test (Oct 18–Dec 18, 2026, BTC/ETH/SOL/XRP/PEPE/XLM USDT futures, archived data; 200-bar warmup; no post-test tuning):
| strategy | signals | closed | wins | losses | net R | profit factor |
|---|---:|---:|---:|---:|---:|---:|
| TREND | 1349 | 1010 | 436 | 574 | -154.99 | 0.753 |
| REVERSAL | 328 | 327 | 122 | 205 | -90.65 | 0.582 |

R is normalized individual trade risk, not account return. Negative historical result: research only. Neither historical nor hypothetical results establish future profitability. This public repository contains no private trade history.

Tests: `node test-style.cjs`, `node test-style-ui.cjs`. The separate historical archive replay used CSV files that are not published.
