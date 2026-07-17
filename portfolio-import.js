import { getDefaultPriceMultiplier, normalizeUnitLabel } from "./portfolio-model.js";

export const SAMPLE_PORTFOLIO_TEXT = `Cash, $10560.78
Stock, BRK.B, 12-30-2024, 2 shares, $450.48 each, $900.95 total;
Stock, BRK.B, 12-12-2024, 2 shares, $460.71 each, $921.43 total;
Stock, BRK.B, 10-24-2024, 1 share, $457.30 each, $457.30 total;
Stock, BRK.B, 10-01-2024, 1 share, $458.52 each, $458.52 total;
ETF, IBIT, 12-06-2024, 1 share, $56.62 each, $56.62 total;
Stock, GOOG, 01-02-2026, 3 shares, $313.77 each, $941.31 total;
Stock, NVDA, 03-27-2026, 2 shares, $169.42 each, $338.84 total;
Stock, NVDA, 06-18-2024, 10 shares, $135.64 each, $1,356.40 total;
Stock, NVDA, 06-11-2024, 5 shares, $120.94 each, $604.70 total;
ETF, VOO, 10-18-2024, 2 shares, $536.88 each, $1,073.76 total;
ETF, VOO, 03-30-2026, 1 share, $582.48 each, $582.48 total;
ETF, VOO, 03-19-2026, 1 share, $604.00 each, $604.00 total;
ETF, VOO, 01-29-2026, 4 shares, $631.95 each, $2,527.78 total;
Stock, COST, 01-24-2025, 1 share, $936.91 each, $936.91 total;
Stock, COST, 10-01-2024, 1 share, $877.84 each, $877.84 total;
Stock, AAPL, 01-21-2026, 2 shares, $246.47 each, $492.95 total;
Stock, AAPL, 04-04-2025, 2 shares, $196.00 each, $392.00 total;
Stock, AAPL, 04-14-2026, 1 share, $257.86 each, $257.86 total;
ETF, BITK, 09-25-2025, 5 shares, $21.14 each, $105.70 total;
Stock, MSFT, 03-26-2026, 1 share, $365.91 each, $365.91 total;
Stock, MSFT, 02-20-2026, 1 share, $397.33 each, $397.33 total;
Stock, MSFT, 01-30-2026, 1 share, $429.67 each, $429.67 total.`;

const STOCK_CLASS = { id: "default-stocks", name: "Stocks", color: "#0f6fff" };
const ETF_CLASS = { id: "default-etfs", name: "ETFs", color: "#22c55e" };
const CASH_CLASS = { id: "default-liquid-assets", name: "Liquid Assets", color: "#6366f1" };
const OPTION_CLASS = { id: "default-options", name: "Options", color: "#f59e0b" };

const CASH_INVESTMENT_ID = "default-cash";
const POSITION_PATTERN =
  /^(Stock|ETF|Option)\s*,\s*(.+?)\s*,\s*(\d{2}[-/]\d{2}[-/]\d{4})\s*,\s*([\d,.]+)\s+([A-Za-z]+)\s*,\s*\$?\s*([\d,]+(?:\.\d+)?)\s+each\s*,\s*\$?\s*([\d,]+(?:\.\d+)?)\s+total$/i;

const parseMoney = (value) => {
  const parsed = Number(String(value || "").replace(/[$,\s]/g, ""));
  return Number.isFinite(parsed) ? parsed : NaN;
};

const slugify = (value) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";

const normalizeDate = (value) => {
  const match = String(value || "").trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (!match) return "";
  const [, mm, dd, yyyy] = match;
  const iso = `${yyyy}-${mm}-${dd}`;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime()) ? iso : "";
};

const sortTransactions = (transactions = []) =>
  [...transactions].sort((a, b) => new Date(a?.date || 0) - new Date(b?.date || 0));

const toHistoryEntry = (investment, assetClassName) => {
  const history = sortTransactions(investment.transactions)
    .map((transaction) => ({
      date: transaction?.date || "",
      close: Number(transaction?.price),
    }))
    .filter((point) => point.date && Number.isFinite(point.close));

  if (!history.length) return null;

  return {
    investmentId: investment.id,
    investmentName: investment.name,
    assetClassName,
    history,
  };
};

const getAssetClassConfig = (kind) => {
  const normalized = String(kind || "").trim().toLowerCase();
  if (normalized === "stock") return STOCK_CLASS;
  if (normalized === "etf") return ETF_CLASS;
  if (normalized === "option") return OPTION_CLASS;
  return null;
};

export const buildPortfolioPayloadFromText = (text) => {
  const source = String(text || "").replace(/\r/g, "");
  const rawEntries = source
    .split("\n")
    .flatMap((line) => line.split(";"))
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/[.;]\s*$/, "").trim())
    .filter(Boolean);

  if (!rawEntries.length) {
    throw new Error("No portfolio rows found.");
  }

  const assetClasses = [STOCK_CLASS, ETF_CLASS, CASH_CLASS];
  const classById = new Map(assetClasses.map((assetClass) => [assetClass.id, assetClass]));
  const investmentsByKey = new Map();
  let cashValue = 0;
  let hasCashEntry = false;

  rawEntries.forEach((entry, index) => {
    if (/^cash\s*,/i.test(entry)) {
      const match = entry.match(/^cash\s*,\s*\$?\s*([\d,]+(?:\.\d+)?)$/i);
      if (!match) {
        throw new Error(`Invalid cash row at line ${index + 1}.`);
      }
      const parsedCash = parseMoney(match[1]);
      if (!Number.isFinite(parsedCash) || parsedCash < 0) {
        throw new Error(`Invalid cash value at line ${index + 1}.`);
      }
      cashValue += parsedCash;
      hasCashEntry = true;
      return;
    }

    const match = entry.match(POSITION_PATTERN);
    if (!match) {
      throw new Error(`Invalid holding row at line ${index + 1}.`);
    }

    const [, kind, rawName, rawDate, rawQuantity, rawUnit, rawPrice, rawTotal] = match;
    const assetClass = getAssetClassConfig(kind);
    if (!assetClass) {
      throw new Error(`Unsupported asset type at line ${index + 1}.`);
    }
    if (!classById.has(assetClass.id)) {
      assetClasses.push(assetClass);
      classById.set(assetClass.id, assetClass);
    }

    const date = normalizeDate(rawDate);
    const shares = Number(String(rawQuantity || "").replace(/,/g, ""));
    const price = parseMoney(rawPrice);
    const total = parseMoney(rawTotal);
    const unitLabel = normalizeUnitLabel(rawUnit);
    const priceMultiplier = getDefaultPriceMultiplier(unitLabel);

    if (!date || !Number.isFinite(shares) || shares <= 0 || !Number.isFinite(price) || price < 0 || !Number.isFinite(total) || total < 0) {
      throw new Error(`Invalid values at line ${index + 1}.`);
    }

    const name = rawName.trim();
    const key = `${assetClass.id}|${name.toLowerCase()}`;
    const existing =
      investmentsByKey.get(key) ||
      {
        id: `inv-${slugify(assetClass.name)}-${slugify(name)}`,
        name,
        ticker: assetClass.id === OPTION_CLASS.id ? "" : name,
        assetClassId: assetClass.id,
        unitLabel,
        priceMultiplier,
        purchaseDate: "",
        price: 0,
        shares: 0,
        transactions: [],
      };

    existing.transactions.push({
      id: `${slugify(name)}-${date}-${existing.transactions.length + 1}`,
      type: existing.transactions.length ? "buy" : "base",
      date,
      price,
      shares,
      total,
    });

    investmentsByKey.set(key, existing);
  });

  const investments = [];
  const priceHistory = [];

  if (hasCashEntry || !investmentsByKey.size) {
    investments.push({
      id: CASH_INVESTMENT_ID,
      name: "Cash",
      ticker: "",
      assetClassId: CASH_CLASS.id,
      purchaseDate: "",
      price: Number(cashValue.toFixed(2)),
      shares: 0,
      transactions: [],
      unitLabel: "dollar",
      priceMultiplier: 1,
    });
  }

  investmentsByKey.forEach((investment) => {
    const transactions = sortTransactions(investment.transactions);
    let runningShares = 0;
    transactions.forEach((transaction) => {
      const delta = Number(transaction?.shares) || 0;
      runningShares += transaction?.type === "sell" ? -delta : delta;
    });

    const first = transactions[0];
    const last = transactions[transactions.length - 1];
    const normalizedInvestment = {
      ...investment,
      purchaseDate: first?.date || "",
      price: Number(last?.price) || 0,
      shares: Math.max(0, Number(runningShares) || 0),
      transactions,
    };
    investments.push(normalizedInvestment);

    const historyEntry = toHistoryEntry(normalizedInvestment, classById.get(normalizedInvestment.assetClassId)?.name || "");
    if (historyEntry) priceHistory.push(historyEntry);
  });

  return { assetClasses, investments, priceHistory };
};
