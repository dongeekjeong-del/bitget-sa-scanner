# 1H Reversal (paper research)

Open `reversal.html` from the SWING or SCALP tabs. Existing SWING and SCALP indicator/grade/entry scripts are unchanged. The new scanner uses public Bitget USDT-FUTURES OHLCV only; no API keys, orders, exchange account access, or automated trades.

- **Early:** 12-hour liquidity sweep; at least six of the preceding 12 bars have opposing EMA20/50 alignment. Close back inside the prior range and in the directional 40% of the sweep candle. Require the last **completed** 4H EMA20/50 alignment at the signal's decision time.
- **Confirmed:** within the next three **closed** 1H bars, no new extreme, close past the sweep candle's opposite boundary, and improving MACD histogram. Confirm-time 4H alignment is required.
- **Paper model:** next hourly open; locked 1.5×ATR(14) stop, 1.5R target, max 24h, stop first when both levels touched in one candle, assumed 0.12% round-trip fees. The current unfinished candle is used for reference price and next-open price only; exit is confirmed after the candle closes. No overlapping paper trades per coin. Optional six/twelve-hour stop cooldown (default OFF).
- **Structure RR:** nearest already-confirmed swing level in the preceding 48 hours, divided by locked risk. Displays unavailable when no level exists; separate from the fixed 1.5R paper target. Retest is an informational marker, not a separately validated entry condition.
- The scanner replays the recent candle window using selected settings. It is not a permanent portfolio ledger or an actual order/fill record. Reopening, changing settings, revised API candles or a moving data window can change reconstructed states. Historical entries are not live tradable quotes.
- Errors/stale or missing candles suppress signals for the relevant coin. Markets are requested from public API on manual scan or every 60 seconds while AUTO is on; backgrounded browsers may throttle timers. All timestamps display ET.
- After installing/updating the PWA, refresh once if old navigation appears.

## Validation

`node test-reversal.cjs` runs synthetic candle validation, closed-candle filtering, sweep/confirmation, fixed next-open, same-bar stop precedence, cooldown and no-future-4H tests. With the archived CSV data from the Dec 18 backtest, run `node test-reversal.cjs /path/to/data` to also reproduce:

| Mode | Trades | Win rate | Mean net R |
|---|---:|---:|---:|
| Early + 4H alignment | 67 | 58.2% | +0.359 |
| Confirmed + 4H alignment | 42 | 57.1% | +0.325 |

Two months (2026-10-18 through 2026-12-18) and six correlated coins, with a mostly declining regime. These are historical research results, not future performance guarantees. Funding and slippage excluded. Settings and rules are intentionally kept separate from the legacy SWING/SCALP strategies.


## Paper Journal

Open the JOURNAL tab. Four independent forward paper accounts (Early / Confirmed × 10x / 20x), starting $1,000 each. Signals and paper trades persist in IndexedDB, including failed 4H filters and skipped entries. The Reversal and Journal tabs automatically synchronize both strategies. See README-journal.md for assumptions and catch-up limits. The Reversal card remains its original recent-window research snapshot; the Journal is the durable forward comparison.
