const DEFAULT_UNIT_LABEL = "share";
const CONTRACT_UNIT_LABEL = "contract";

export const normalizeUnitLabel = (value, fallback = DEFAULT_UNIT_LABEL) => {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return fallback;
  if (raw.endsWith("ies")) return `${raw.slice(0, -3)}y`;
  if (raw.endsWith("s")) return raw.slice(0, -1);
  return raw;
};

export const getUnitLabel = (investment, fallback = DEFAULT_UNIT_LABEL) =>
  normalizeUnitLabel(investment?.unitLabel, fallback);

export const pluralizeUnitLabel = (quantity, unitLabel = DEFAULT_UNIT_LABEL) => {
  const normalized = normalizeUnitLabel(unitLabel, DEFAULT_UNIT_LABEL);
  if (Math.abs(Math.abs(Number(quantity)) - 1) < 1e-9) return normalized;
  if (normalized.endsWith("y")) return `${normalized.slice(0, -1)}ies`;
  return `${normalized}s`;
};

export const getDefaultPriceMultiplier = (unitLabel = DEFAULT_UNIT_LABEL) =>
  normalizeUnitLabel(unitLabel, DEFAULT_UNIT_LABEL) === CONTRACT_UNIT_LABEL ? 100 : 1;

export const getPriceMultiplier = (investment, fallbackUnitLabel = DEFAULT_UNIT_LABEL) => {
  const parsed = Number(investment?.priceMultiplier);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return getDefaultPriceMultiplier(getUnitLabel(investment, fallbackUnitLabel));
};

export const getPositionValue = ({ investment, price, quantity }) => {
  const parsedPrice = Number(price);
  const parsedQuantity = Number(quantity);
  if (!Number.isFinite(parsedPrice) || !Number.isFinite(parsedQuantity)) return 0;
  return Math.max(0, parsedPrice * parsedQuantity * getPriceMultiplier(investment));
};
