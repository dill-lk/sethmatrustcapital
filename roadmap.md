# Roadmap

## Calculator and live clock
- [x] Stock profit/loss calculator with user-entered transaction fees
- [x] Sri Lanka clock updating every second, separate from feed timestamps
- [x] Calculator tests and preview verification

- [x] Database tables
- [x] Remove sign-in (owner does not want it); app opens directly
- [x] CSE data layer (parsers, fetch with retry, data health)
- [x] Prediction engine + backtest
- [x] Jobs: snapshot, backfill, predict, morning, closing + schedules
- [x] Message formatters
- [ ] Telegram connection (owner chose Telegram over WhatsApp; owner will connect it themselves)
- [x] Rename app to Sethma Trust Capital and use the uploaded logo as the icon
- [x] Pages: dashboard, stock detail, predictions, messages, admin
- [x] Tests: parsers, predictions (no look-ahead), messages, holiday logic
- [x] README + requirement checklist

## Prediction learning
- [x] Immutable daily forecast and outcome ledger
- [ ] Adaptive chronological training and daily scoring
- [ ] Visible live-results scorecard
- [ ] Tests and preview verification

## Phone interface refresh
- [x] Compact header, bottom navigation, safe-area spacing, and larger touch controls
- [x] Phone stock cards and prediction outcome cards; desktop tables preserved
- [x] Prioritize stock search and next-session outlook on phones
- [x] Verify phone navigation, calculator, stock detail, and desktop layout
