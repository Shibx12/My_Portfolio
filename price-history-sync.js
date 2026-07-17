import { fetchPriceHistory, normalizeSymbol } from "./twelve-data.js";

const DAY_MS = 86400000;
const API_CLASS_IDS = new Set(["default-stocks", "default-etfs"]);

const isWeekend = (date) => {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
};

const normalizeIsoDate = (value) => {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toISOString().slice(0, 10);
};

const isoToUtcDate = (isoDate) => {
  const normalized = normalizeIsoDate(isoDate);
  if (!normalized) return null;
  const [year, month, day] = normalized.split("-").map(Number);
  if (![year, month, day].every(Number.isFinite)) return null;
  return new Date(Date.UTC(year, month - 1, day));
};

const getNextBusinessDayIso = (isoDate) => {
  const date = isoToUtcDate(isoDate);
  if (!date) return "";
  date.setUTCDate(date.getUTCDate() + 1);
  while (isWeekend(date)) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const countBusinessDaysBetween = (startIsoDate, endIsoDate) => {
  const start = isoToUtcDate(startIsoDate);
  const end = isoToUtcDate(endIsoDate);
  if (!start || !end || start >= end) return 0;

  let count = 0;
  const cursor = new Date(start);
  cursor.setUTCDate(cursor.getUTCDate() + 1);

  while (cursor < end) {
    if (!isWeekend(cursor)) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return count;
};

const countBusinessDaysInclusive = (startIsoDate, endIsoDate) => {
  const start = isoToUtcDate(startIsoDate);
  const end = isoToUtcDate(endIsoDate);
  if (!start || !end || start > end) return 0;

  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    if (!isWeekend(cursor)) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
};

const getLastCompletedBusinessDayIso = (now = new Date()) => {
  const current = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  current.setUTCDate(current.getUTCDate() - 1);
  while (isWeekend(current)) current.setUTCDate(current.getUTCDate() - 1);
  return current.toISOString().slice(0, 10);
};

const getEarliestTransactionDate = (investment) => {
  const transactions = Array.isArray(investment?.transactions) ? investment.transactions : [];
  const dates = transactions
    .map((transaction) => normalizeIsoDate(transaction?.date))
    .filter(Boolean)
    .sort();

  return dates[0] || normalizeIsoDate(investment?.purchaseDate || investment?.date);
};

const getLatestHistoryDate = (history = []) => {
  let latest = "";
  for (const point of history) {
    const date = normalizeIsoDate(point?.date || point?.datetime || point?.time);
    if (date && (!latest || date > latest)) latest = date;
  }
  return latest;
};

const getLatestClose = (history = []) => {
  let latestDate = "";
  let latestClose = null;
  for (const point of history) {
    const date = normalizeIsoDate(point?.date || point?.datetime || point?.time);
    const close = Number(point?.close ?? point?.price);
    if (!date || !Number.isFinite(close)) continue;
    if (!latestDate || date >= latestDate) {
      latestDate = date;
      latestClose = close;
    }
  }
  return latestClose;
};

const isApiManagedClassName = (name = "") => {
  const normalized = String(name || "").trim().toLowerCase();
  return normalized === "stock" || normalized === "stocks" || normalized === "etf" || normalized === "etfs";
};

export const isApiManagedInvestment = (investment, assetClasses = []) => {
  if (!investment) return false;
  if (API_CLASS_IDS.has(investment.assetClassId)) return true;
  if (isApiManagedClassName(investment.assetClassName || "")) return true;
  const className = assetClasses.find((assetClass) => assetClass?.id === investment.assetClassId)?.name || "";
  return isApiManagedClassName(className);
};

const mergeHistory = (existing = [], incoming = []) => {
  const merged = new Map();

  const addPoint = (point) => {
    const date = normalizeIsoDate(point?.date || point?.datetime || point?.time);
    const close = Number(point?.close ?? point?.price);
    if (!date || !Number.isFinite(close)) return;
    merged.set(date, { date, close });
  };

  (Array.isArray(existing) ? existing : []).forEach(addPoint);
  (Array.isArray(incoming) ? incoming : []).forEach(addPoint);

  return Array.from(merged.values()).sort((a, b) => a.date.localeCompare(b.date));
};

const buildHistorySignature = (history = []) =>
  history
    .map((point) => {
      const date = normalizeIsoDate(point?.date || point?.datetime || point?.time);
      const close = Number(point?.close ?? point?.price);
      return date && Number.isFinite(close) ? `${date}:${close}` : "";
    })
    .filter(Boolean)
    .join("|");

const getNormalizedHistoryDates = (history = [], earliestDateIso = "", targetDateIso = "") =>
  Array.from(
    new Set(
      history
        .map((point) => normalizeIsoDate(point?.date || point?.datetime || point?.time))
        .filter((date) => date && (!earliestDateIso || date >= earliestDateIso) && (!targetDateIso || date <= targetDateIso))
    )
  ).sort();

const getFirstGapStartDate = (history = [], earliestDateIso = "", targetDateIso = "") => {
  if (!earliestDateIso || !targetDateIso || earliestDateIso > targetDateIso) return "";

  const dates = getNormalizedHistoryDates(history, earliestDateIso, targetDateIso);
  if (!dates.length) return earliestDateIso;

  if (countBusinessDaysBetween(earliestDateIso, dates[0]) > 1) {
    return earliestDateIso;
  }

  for (let i = 0; i < dates.length - 1; i += 1) {
    if (countBusinessDaysBetween(dates[i], dates[i + 1]) > 1) {
      return getNextBusinessDayIso(dates[i]);
    }
  }

  return "";
};

const getHistoryCoverageRatio = (history = [], earliestDateIso = "", targetDateIso = "") => {
  const expected = countBusinessDaysInclusive(earliestDateIso, targetDateIso);
  if (!expected) return 1;
  const actual = getNormalizedHistoryDates(history, earliestDateIso, targetDateIso).length;
  return actual / expected;
};

const getHistoryFetchStartDate = ({ history = [], earliestDateIso = "", targetDateIso = "" } = {}) => {
  if (!earliestDateIso || !targetDateIso || earliestDateIso > targetDateIso) return "";

  const latestStoredDateIso = getLatestHistoryDate(history);
  if (!latestStoredDateIso) return earliestDateIso;

  const firstGapStartDate = getFirstGapStartDate(history, earliestDateIso, targetDateIso);
  if (firstGapStartDate) return firstGapStartDate;

  if (getHistoryCoverageRatio(history, earliestDateIso, targetDateIso) < 0.9) {
    return earliestDateIso;
  }

  if (latestStoredDateIso < targetDateIso) {
    return latestStoredDateIso;
  }

  return "";
};

export const syncMissingPriceHistory = async ({
  apiKey,
  investments = [],
  priceHistory = [],
  assetClasses = [],
  targetDateIso = getLastCompletedBusinessDayIso(),
} = {}) => {
  if (!apiKey) {
    return { investments, priceHistory, changed: false, syncedCount: 0, targetDateIso };
  }

  const nextInvestments = investments.map((investment) => ({
    ...investment,
    transactions: Array.isArray(investment?.transactions) ? [...investment.transactions] : [],
  }));
  const historyByInvestmentId = new Map(
    priceHistory.map((entry) => [
      entry?.investmentId,
      { ...entry, history: Array.isArray(entry?.history) ? [...entry.history] : [] },
    ])
  );
  const assetClassNameById = new Map(assetClasses.map((assetClass) => [assetClass?.id, assetClass?.name || ""]));
  const requestCache = new Map();

  let changed = false;
  let syncedCount = 0;

  const fetchCachedHistory = (symbol, startDateIso) => {
    const key = `${symbol}|${startDateIso}`;
    if (!requestCache.has(key)) {
      requestCache.set(key, fetchPriceHistory({ apiKey, symbol, startDateIso }));
    }
    return requestCache.get(key);
  };

  const syncTargets = nextInvestments
    .map((investment) => {
      if (!isApiManagedInvestment(investment, assetClasses)) return null;

      const symbol = normalizeSymbol(investment?.ticker || investment?.symbol || investment?.name || "");
      const earliestDateIso = getEarliestTransactionDate(investment);
      if (!symbol || !earliestDateIso || earliestDateIso > targetDateIso) return null;

      const existingEntry = historyByInvestmentId.get(investment.id);
      const existingHistory = existingEntry?.history || [];
      const startDateIso = getHistoryFetchStartDate({ history: existingHistory, earliestDateIso, targetDateIso });

      return {
        investment,
        symbol,
        earliestDateIso,
        existingEntry,
        existingHistory,
        startDateIso,
      };
    })
    .filter(Boolean);

  await Promise.allSettled(
    syncTargets.map(async (target) => {
      if (!target.startDateIso) return;
      target.fetchedHistory = await fetchCachedHistory(target.symbol, target.startDateIso);
    })
  );

  for (const target of syncTargets) {
    const {
      investment,
      symbol,
      earliestDateIso,
      existingEntry,
      existingHistory,
      startDateIso,
      fetchedHistory = [],
    } = target;

    const mergedHistory = startDateIso
      ? mergeHistory(existingHistory, fetchedHistory).filter((point) => point.date >= earliestDateIso)
      : existingHistory;

    const previousSignature = buildHistorySignature(existingHistory);
    const nextSignature = buildHistorySignature(mergedHistory);

    if (startDateIso && previousSignature !== nextSignature) {
      historyByInvestmentId.set(investment.id, {
        investmentId: investment.id,
        investmentName: investment.name || existingEntry?.investmentName || symbol,
        assetClassName:
          investment.assetClassName ||
          assetClassNameById.get(investment.assetClassId) ||
          existingEntry?.assetClassName ||
          "",
        history: mergedHistory,
      });
      changed = true;
      syncedCount += 1;
    }

    const effectiveHistory = startDateIso && previousSignature !== nextSignature ? mergedHistory : existingHistory;
    const latestClose = getLatestClose(effectiveHistory);
    if (Number.isFinite(latestClose) && Math.abs((Number(investment.price) || 0) - latestClose) > 1e-6) {
      investment.price = latestClose;
      changed = true;
    }
  }

  const nextPriceHistory = [];
  const seen = new Set();
  for (const entry of priceHistory) {
    const investmentId = entry?.investmentId;
    if (!investmentId || seen.has(investmentId)) continue;
    nextPriceHistory.push(historyByInvestmentId.get(investmentId) || entry);
    seen.add(investmentId);
  }
  historyByInvestmentId.forEach((entry, investmentId) => {
    if (seen.has(investmentId)) return;
    nextPriceHistory.push(entry);
  });

  return {
    investments: nextInvestments,
    priceHistory: nextPriceHistory,
    changed,
    syncedCount,
    targetDateIso,
  };
};

export { getLastCompletedBusinessDayIso };
