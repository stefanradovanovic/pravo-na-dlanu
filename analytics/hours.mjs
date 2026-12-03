export function validHours(h) {
  return (
    Number.isInteger(h?.open) &&
    Number.isInteger(h?.close) &&
    h.open >= 0 &&
    h.close <= 24 &&
    h.close > h.open &&
    h.close - h.open <= 2 &&
    !(h.open <= 2 && h.close > 2)
  );
}
