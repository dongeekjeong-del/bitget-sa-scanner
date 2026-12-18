# Reversal Paper Trading Journal

The separate JOURNAL tab tracks both Early and Confirmed modes in parallel with independent 10x/20x virtual accounts. It does not change the legacy SWING or SCALP algorithms or the Reversal signal rules. Existing `paper.html` is untouched. No API keys, real orders, exchange account access, or financial transactions.

## Ledger and model
- Each account starts with $1,000 at the browser's first activation of REVERSAL/JOURNAL after installing this version. No prior backtest is included in the forward ledger.
- Default margin: 10% of the account's realized balance per accepted trade (configurable integer 1–100; changes are effective for future signal times, not historical trades). Notional = margin × leverage. Reserve committed margin until close, skip if insufficient, no overlapping position in the same account/symbol.
- Early and Confirmed candidates are both logged at the completed 1H decision; only aligned 4H signals open paper positions. Filtered/blocked/skipped signals are saved with reason. Each decision is recorded once with deterministic time/mode/symbol identity.
- Entry = next hourly open. SL = 1.5 ATR; TP = 1.5R; timeout = 24h. Same candle hitting both favor the adverse outcome; gap through adverse level uses opening price, with liquidation proxy handled conservatively.
- Assumed round-trip fee 0.12% × entry notional; no funding or slippage beyond adverse opening gap. Fixed illustrative maintenance margin 0.5%; adverse liquidation proxy = 1/leverage − 0.5% − 0.12%. At proxy, lose isolated margin in full. This is not Bitget's mark-price/maintenance-tier liquidation calculation. Stop closer than proxy has priority unless candle opens beyond the proxy. No losses beyond isolated margin. 
- Realized account return and win rate are after simulated transaction costs. Margin ROI is distinct from account ROI. Realized maximum drawdown is not an intrabar or mark-to-market drawdown. At simultaneous completed hours, settle all open trades before new signals, and process symbol order BTC, ETH, SOL, XRP, PEPE, XLM.
- Optional cooldown 0/6/12h for stop/proxy close; recorded at entry. Defaults OFF.

## Persistence and sync
IndexedDB read-write transactions serialize updates even with multiple tabs. Reversal and Journal scan every 60s while open; inactive/closed browsers are not continuous servers. Reopen triggers ordered catch-up using public Bitget historical candles where available, up to 90 days after last cursor, with at least 200 warm-up candles. All six symbols must have continuous data and next-hour opens; an error pauses global accounting, not just the affected symbol. Retried sync is idempotent. Settings are applied prospectively, including catch-up. Results are browser/device-specific; browser storage clear/eviction or changing devices can lose records. Export trade CSV, signal CSV, or JSON backup. No automatic cloud sync or JSON import yet.

## Verification
Run `node test-journal.cjs` for deterministic synthetic tests (10x/20x, fees, entries, exit priority, margin, settings, no duplicate entries, missing data). With the previously archived market CSVs run `node test-journal.cjs /path/to/data`. The chronological portfolio replay of the Oct 18–Dec 18, 2026 archive produced 486 raw/confirmed candidates (including 4H filtered) and 226 combined executed virtual trades across accounts. One-pass and split catch-up led to identical state.

| Account | End realized balance | Closed count | Win rate | Realized max DD |
|---|---:|---:|---:|---:|
| Early 10x | $1,426.09 | 69 | 59.42% | 13.50% |
| Early 20x | $1,902.49 | 69 | 59.42% | 26.41% |
| Confirmed 10x | $1,217.43 | 44 | 59.09% | 15.05% |
| Confirmed 20x | $1,415.17 | 44 | 59.09% | 29.19% |

This is an illustrative retrospective simulation of the new portfolio model, not live forward results. The dates are continuous (not the earlier split-period full-horizon backtest), and overlapping positions, margin, fee/maintenance proxy can alter results. Short bear-dominated sample, correlated assets, no actual mark-price liquidation, no future-profit assurance. Confirmed 20x had one modeled liquidation.
