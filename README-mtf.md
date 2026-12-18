# MTF Scanner • 1H Early to 5M

Open `mtf.html` from the MTF navigation tab. Existing Swing, Scalp, Reversal and Reversal Journal calculations and stored records are unchanged.

## Forward paper comparison
Twelve independent $1,000 accounts: 1H Early baseline, 5M Breakout, 5M Pullback × 10x/20x × 10%/30% current realized balance margin. Their initial dates are the browser's first MTF activity (not the historic backtest). No real orders, account information, or API keys.

- 1H Early is the existing Reversal raw sweep signal, using only completed 1H and 4H bars. 4H alignment is required. Baseline fills next hourly open.
- 5M Breakout: after a completed aligned 1H Early setup, within 60 min a completed 5M close crosses previous six completed 5M highs/lows. Fill next open.
- 5M Pullback: within 60 min, price touches 0.25 × setup 1H ATR opposite the initial anchor; closes back across the level in the signal direction and no worse than the anchor. Next 5M open must also be no worse than anchor, otherwise NO CHASE. Breakout/pullback are independent and can both signal. Each may signal once per setup. Original sweep extreme breach or loss of completed 4H alignment invalidates pending watches.
- All use the actual simulated entry ± 1.5 × setup 1H ATR stop; 5M methods require at least 0.24% stop distance. Staged exits 40% at 1.5R, 30% at 2.5R, 30% at 3.5R. Timeout 24h from first entry; no break-even move. Partial realized P&L settles immediately. Margin reserved proportionally to remaining quantity.
- Exit prices from completed five-minute bars, adverse outcome first if stop and target in same bar; opening gaps through stop accounted for. Round-trip fee model 0.12% of entry notional; modeled liquidation threshold opposite move of 1/leverage − 0.5% − 0.12%, loss of remaining isolated margin. This is **not** Bitget's actual mark-price/tier liquidation price. No funding, ordinary slippage, or execution liquidity modeled. Equity and max DD are five-minute closing marks, not intrabar. New signals processed after previous exits. BTC/ETH/SOL/XRP/PEPE/XLM order; no same-account same-coin overlap. Win counted only at full closure using net realized P&L.
- Single entry, not 30/40/30 entry; partial exit 40/30/30. Margin rates are two fixed independent cohorts so comparison is not disrupted by settings changes.

## Data & durability
Separate IndexedDB database `bitget-mtf-paper-journal-v1`; previous Reversal database unchanged. Polls on MTF page every 60 seconds while open; no continuously running server. Downloads public 5m/1H/4H candles, catches missing bars in chronological order for up to 14 days if continuous data exist. No lookahead: watch begins after 1H closes, decisions require next observed 5M open. All six snapshots must be valid or recording pauses. Read-write transactions serialize tabs and avoid duplicate records. Browser-local; clear data or change device = data not available. CSV logs and JSON export (no import yet). Inactive browser catch-up can take time.

## Tests
- `node test-mtf.cjs` synthetic staged exit, no-chase, Short, 12 account state.
- `node test-mtf-ui.cjs` scanner display/filter/chart/export handlers against mocked market data.
- `node test-mtf.cjs /path/to/1h4h /path/to/5m /path/to/summary.json /path/to/diagnostics.json` archived Oct 18–Dec 18 2026 replay: 107,928 five-minute bars incl. warmup; all 12 portfolios match earlier 48-scenario main and additional diagnostic backtests for realized balance, closed counts, wins, drawdown and liquidations, and one-pass matches interrupted catch-up exactly. Historical archive isn't shipped in repository; the user has a separate backtest ZIP.
- Existing Reversal and Journal synthetic/archived tests still pass. No claim of actual performance or future results.
