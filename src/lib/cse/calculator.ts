export function calculateStock(buyPrice: number, sellPrice: number, shares: number, feePct: number) {
  if (![buyPrice, sellPrice, shares, feePct].every(Number.isFinite) || buyPrice <= 0 || sellPrice < 0 || shares <= 0 || !Number.isInteger(shares) || feePct < 0 || feePct >= 100) return null;
  const fee = feePct / 100;
  const invested = buyPrice * shares * (1 + fee);
  const proceeds = sellPrice * shares * (1 - fee);
  const fees = (buyPrice + sellPrice) * shares * fee;
  const profit = proceeds - invested;
  const result = { invested, proceeds, fees, profit, returnPct: profit / invested * 100, breakEven: buyPrice * (1 + fee) / (1 - fee) };
  return Object.values(result).every(Number.isFinite) ? result : null;
}