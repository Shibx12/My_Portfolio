export const STOCK_UNIVERSE = [
  "AAPL", "MSFT", "NVDA", "AMZN", "META", "GOOGL", "BRK.B", "AVGO", "TSLA",
  "JPM", "LLY", "V", "UNH", "XOM", "MA", "COST", "HD", "NFLX", "PG", "JNJ",
  "ABBV", "BAC", "KO", "WMT", "CRM", "CVX", "ORCL", "MRK", "CSCO", "WFC",
  "AMD", "ACN", "MCD", "IBM", "LIN", "GE", "TMO", "ABT", "DIS", "PM",
  "NOW", "ISRG", "INTU", "CAT", "QCOM", "TXN", "GS", "VZ", "AMGN", "BKNG",
  "AXP", "SPGI", "RTX", "NEE", "PFE", "LOW", "HON", "UNP", "TJX", "MS",
  "UBER", "PGR", "BLK", "SYK", "ETN", "BSX", "C", "SCHW", "DHR", "AMAT",
  "GILD", "ADP", "MDLZ", "PANW", "DE", "LMT", "SHW", "CB", "COP", "PLD",
  "UPS", "MU", "BA", "BMY", "SO", "REGN", "ELV", "ADI", "LRCX", "KLAC",
  "ANET", "WM", "MO", "APH", "SBUX", "NKE", "AMT", "EQIX", "HCA", "ICE",
];

export const FACTORS = [
  { key: "forwardEarningsYield", beta: "β1", label: "Forward E/P", direction: 1 },
  { key: "roic", beta: "β2", label: "ROIC", direction: 1 },
  { key: "businessMomentum", beta: "β3", label: "Business Momentum", direction: 1 },
];

export const MOMENTUM_MONTHS = 12;

const FUNDAMENTAL_TYPES = [
  "quarterlyForwardPeRatio",
  "annualForwardPeRatio",
  "trailingEBIT",
  "trailingTaxProvision",
  "trailingPretaxIncome",
  "quarterlyEBIT",
  "quarterlyTaxProvision",
  "quarterlyPretaxIncome",
  "annualEBIT",
  "annualTaxProvision",
  "annualPretaxIncome",
  "quarterlyInvestedCapital",
  "annualInvestedCapital",
];

const REQUEST_TIMEOUT_MS = 18000;
const MAX_CONCURRENCY = 4;
const RIDGE = 1e-8;

export const finiteNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const mean = (values = []) => {
  const clean = values.map(Number).filter(Number.isFinite);
  return clean.length ? clean.reduce((sum, value) => sum + value, 0) / clean.length : null;
};

const stddev = (values = []) => {
  const clean = values.map(Number).filter(Number.isFinite);
  if (clean.length < 2) return null;
  const avg = mean(clean);
  const variance = clean.reduce((sum, value) => sum + ((value - avg) ** 2), 0) / clean.length;
  const sd = Math.sqrt(variance);
  return sd > 1e-12 ? sd : null;
};

const unixSeconds = (date) => Math.floor(new Date(date).getTime() / 1000);

const monthFromDate = (dateLike) => {
  const date = new Date(dateLike);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toISOString().slice(0, 7);
};

const addMonths = (month, delta) => {
  const [year, mon] = String(month).split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(mon)) return "";
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
};

const currentMonth = (today = new Date()) => monthFromDate(today);

const toYahooSymbol = (symbol = "") => String(symbol).trim().replace(/\./g, "-");

const rawValue = (item) => {
  const value = item?.reportedValue?.raw ?? item?.raw ?? item;
  return finiteNumber(value);
};

const isBrowser = () => typeof window !== "undefined" && typeof window.document !== "undefined";

const withTimeout = async (promise, timeoutMs = REQUEST_TIMEOUT_MS) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await promise(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
};

const yahooFetchOptions = (signal) => {
  const headers = { Accept: "application/json" };
  if (!isBrowser()) headers["User-Agent"] = "Mozilla/5.0";
  return { signal, cache: "no-store", headers };
};

const proxyCandidates = (url) => {
  if (!isBrowser()) return [url];
  return [
    url,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  ];
};

const fetchJson = async (url) => {
  let lastError = null;
  for (const candidate of proxyCandidates(url)) {
    try {
      return await withTimeout(async (signal) => {
        const res = await fetch(candidate, yahooFetchOptions(signal));
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      });
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(`Request failed: ${url}`);
};

const chartUrl = (symbol, period1, period2) =>
  `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(toYahooSymbol(symbol))}?period1=${period1}&period2=${period2}&interval=1mo&events=history&includeAdjustedClose=true`;

const fundamentalsUrl = (symbol, period1, period2) =>
  `https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(toYahooSymbol(symbol))}?symbol=${encodeURIComponent(toYahooSymbol(symbol))}&type=${encodeURIComponent(FUNDAMENTAL_TYPES.join(","))}&period1=${period1}&period2=${period2}`;

const parseMonthlyPrices = (data) => {
  const result = data?.chart?.result?.[0];
  const timestamps = Array.isArray(result?.timestamp) ? result.timestamp : [];
  const adj = result?.indicators?.adjclose?.[0]?.adjclose || [];
  const close = result?.indicators?.quote?.[0]?.close || [];
  const byMonth = new Map();

  timestamps.forEach((ts, idx) => {
    const month = monthFromDate(Number(ts) * 1000);
    const price = finiteNumber(adj[idx]) ?? finiteNumber(close[idx]);
    if (!month || price === null || price <= 0) return;
    byMonth.set(month, price);
  });

  return Array.from(byMonth.entries())
    .map(([month, closeValue]) => ({ month, close: closeValue }))
    .sort((a, b) => a.month.localeCompare(b.month));
};

const parseFundamentals = (data) => {
  const result = Array.isArray(data?.timeseries?.result) ? data.timeseries.result : [];
  const byType = {};

  result.forEach((item) => {
    const type = item?.meta?.type?.[0];
    if (!type || !Array.isArray(item[type])) return;
    byType[type] = item[type]
      .map((entry) => ({
        month: String(entry?.asOfDate || "").slice(0, 7),
        date: String(entry?.asOfDate || ""),
        value: rawValue(entry),
      }))
      .filter((entry) => entry.month && Number.isFinite(entry.value))
      .sort((a, b) => a.month.localeCompare(b.month));
  });

  return byType;
};

const latestAtOrBefore = (series = [], month) => {
  let latest = null;
  for (const item of series) {
    if (item.month <= month) latest = item;
    else break;
  }
  return latest?.value ?? null;
};

const trailingFourSum = (series = [], month) => {
  const rows = series.filter((item) => item.month <= month).slice(-4);
  if (rows.length < 4) return null;
  const values = rows.map((item) => finiteNumber(item.value)).filter(Number.isFinite);
  return values.length === 4 ? values.reduce((sum, value) => sum + value, 0) : null;
};

const ttmValue = (trailingSeries = [], quarterlySeries = [], month) => {
  const trailing = latestAtOrBefore(trailingSeries, month);
  return Number.isFinite(trailing) ? trailing : trailingFourSum(quarterlySeries, month);
};

const ttmValueWithAnnualFallback = (trailingSeries = [], quarterlySeries = [], annualSeries = [], month) => {
  const ttm = ttmValue(trailingSeries, quarterlySeries, month);
  return Number.isFinite(ttm) ? ttm : latestAtOrBefore(annualSeries, month);
};

const snapshotValue = (quarterlySeries = [], annualSeries = [], month) => {
  const quarterly = latestAtOrBefore(quarterlySeries, month);
  return Number.isFinite(quarterly) ? quarterly : latestAtOrBefore(annualSeries, month);
};

const roicForMonth = (fundamentals = {}, month) => {
  const ebit = ttmValueWithAnnualFallback(fundamentals.trailingEBIT, fundamentals.quarterlyEBIT, fundamentals.annualEBIT, month);
  const tax = ttmValueWithAnnualFallback(fundamentals.trailingTaxProvision, fundamentals.quarterlyTaxProvision, fundamentals.annualTaxProvision, month);
  const pretax = ttmValueWithAnnualFallback(fundamentals.trailingPretaxIncome, fundamentals.quarterlyPretaxIncome, fundamentals.annualPretaxIncome, month);
  const investedCapital = snapshotValue(fundamentals.quarterlyInvestedCapital, fundamentals.annualInvestedCapital, month);
  const taxRate = Number.isFinite(tax) && Number.isFinite(pretax) && pretax > 0
    ? Math.min(1, Math.max(0, tax / pretax))
    : null;

  return Number.isFinite(ebit) && Number.isFinite(taxRate) && Number.isFinite(investedCapital) && investedCapital > 0
    ? (ebit * (1 - taxRate)) / investedCapital
    : null;
};

const businessMomentum = (fundamentals = {}, signalMonth) => {
  const currentRoic = roicForMonth(fundamentals, signalMonth);
  const priorRoic = roicForMonth(fundamentals, addMonths(signalMonth, -MOMENTUM_MONTHS));
  if (!Number.isFinite(currentRoic) || !Number.isFinite(priorRoic)) return null;
  return currentRoic - priorRoic;
};

const factorsForMonth = (fundamentals = {}, month) => {
  const forwardPe = snapshotValue(fundamentals.quarterlyForwardPeRatio, fundamentals.annualForwardPeRatio, month);
  const forwardEarningsYield = Number.isFinite(forwardPe) && forwardPe > 0 ? 1 / forwardPe : null;

  return {
    forwardEarningsYield,
    roic: roicForMonth(fundamentals, month),
    businessMomentum: businessMomentum(fundamentals, month),
  };
};

const monthlyReturns = (prices = [], today = new Date()) => {
  const cutoff = currentMonth(today);
  const rows = prices
    .filter((item) => item.month < cutoff)
    .sort((a, b) => a.month.localeCompare(b.month));
  const returns = [];
  for (let idx = 1; idx < rows.length; idx += 1) {
    const prev = rows[idx - 1];
    const curr = rows[idx];
    if (!Number.isFinite(prev.close) || !Number.isFinite(curr.close) || prev.close <= 0) continue;
    returns.push({
      targetMonth: curr.month,
      signalMonth: prev.month,
      value: curr.close / prev.close - 1,
    });
  }
  return returns;
};

const fetchSymbolData = async (symbol, period1, period2, today) => {
  const [chartData, fundamentalData] = await Promise.all([
    fetchJson(chartUrl(symbol, period1, period2)),
    fetchJson(fundamentalsUrl(symbol, period1, period2)),
  ]);
  const prices = parseMonthlyPrices(chartData);
  const fundamentals = parseFundamentals(fundamentalData);
  const returns = monthlyReturns(prices, today);
  return { symbol, prices, fundamentals, returns };
};

const mapLimit = async (items, limit, worker) => {
  const results = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const idx = nextIndex;
      nextIndex += 1;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
};

const buildRawObservations = (symbolRows = []) => {
  const observations = [];
  symbolRows.forEach((symbolData) => {
    symbolData.returns.forEach((returnRow) => {
      const rawFactors = factorsForMonth(symbolData.fundamentals, returnRow.signalMonth);
      const clean = {};
      let complete = true;
      FACTORS.forEach((factor) => {
        const value = finiteNumber(rawFactors[factor.key]);
        if (value === null) complete = false;
        clean[factor.key] = value;
      });
      if (!complete || !Number.isFinite(returnRow.value)) return;
      observations.push({
        symbol: symbolData.symbol,
        targetMonth: returnRow.targetMonth,
        signalMonth: returnRow.signalMonth,
        returnValue: returnRow.value,
        rawFactors: clean,
      });
    });
  });
  return observations.sort((a, b) => a.targetMonth.localeCompare(b.targetMonth) || a.symbol.localeCompare(b.symbol));
};

const zscoreObservations = (rawObservations = []) => {
  const bySignalMonth = new Map();
  rawObservations.forEach((obs) => {
    if (!bySignalMonth.has(obs.signalMonth)) bySignalMonth.set(obs.signalMonth, []);
    bySignalMonth.get(obs.signalMonth).push(obs);
  });

  const output = [];
  bySignalMonth.forEach((items) => {
    const stats = {};
    FACTORS.forEach((factor) => {
      const values = items.map((obs) => obs.rawFactors[factor.key]).filter(Number.isFinite);
      stats[factor.key] = { mean: mean(values), sd: stddev(values) };
    });

    items.forEach((obs) => {
      const features = [];
      let complete = true;
      FACTORS.forEach((factor) => {
        const stat = stats[factor.key];
        const value = obs.rawFactors[factor.key];
        if (!Number.isFinite(value) || !Number.isFinite(stat.mean) || !Number.isFinite(stat.sd)) {
          complete = false;
          return;
        }
        features.push(((value - stat.mean) / stat.sd) * factor.direction);
      });
      if (!complete || features.some((value) => !Number.isFinite(value))) return;
      output.push({ ...obs, features });
    });
  });

  return output.sort((a, b) => a.targetMonth.localeCompare(b.targetMonth) || a.symbol.localeCompare(b.symbol));
};

const invertMatrix = (matrix) => {
  const n = matrix.length;
  const augmented = matrix.map((row, i) => [
    ...row.map((value, j) => value + (i === j ? RIDGE : 0)),
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    for (let row = col + 1; row < n; row += 1) {
      if (Math.abs(augmented[row][col]) > Math.abs(augmented[pivotRow][col])) pivotRow = row;
    }
    if (Math.abs(augmented[pivotRow][col]) < 1e-12) return null;
    if (pivotRow !== col) [augmented[col], augmented[pivotRow]] = [augmented[pivotRow], augmented[col]];

    const pivot = augmented[col][col];
    for (let j = 0; j < 2 * n; j += 1) augmented[col][j] /= pivot;

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = augmented[row][col];
      for (let j = 0; j < 2 * n; j += 1) {
        augmented[row][j] -= factor * augmented[col][j];
      }
    }
  }

  return augmented.map((row) => row.slice(n));
};

const runOls = (observations = []) => {
  const p = FACTORS.length;
  const n = observations.length;
  if (n <= p + 1) return null;

  const xtx = Array.from({ length: p }, () => Array(p).fill(0));
  const xty = Array(p).fill(0);

  observations.forEach((obs) => {
    const x = obs.features;
    for (let i = 0; i < p; i += 1) {
      xty[i] += x[i] * obs.returnValue;
      for (let j = 0; j < p; j += 1) xtx[i][j] += x[i] * x[j];
    }
  });

  const inv = invertMatrix(xtx);
  if (!inv) return null;

  const beta = inv.map((row) => row.reduce((sum, value, idx) => sum + value * xty[idx], 0));
  const rss = observations.reduce((sum, obs) => {
    const predicted = obs.features.reduce((inner, value, idx) => inner + value * beta[idx], 0);
    return sum + ((obs.returnValue - predicted) ** 2);
  }, 0);
  const sigma2 = rss / Math.max(1, n - p);
  const tStats = beta.map((value, idx) => {
    const se = Math.sqrt(Math.max(0, sigma2 * inv[idx][idx]));
    return se > 0 ? value / se : null;
  });

  return { beta, tStats, n };
};

const rankedFactorRewards = (row = {}) =>
  FACTORS.map((factor) => {
    const beta = Number(row.betas?.[factor.key]);
    const absT = Math.abs(Number(row.tStats?.[factor.key]));
    return {
      key: factor.key,
      label: factor.label,
      beta,
      absT,
      score: Number.isFinite(beta) && Number.isFinite(absT) && beta > 0 ? beta * absT : 0,
    };
  })
    .filter((item) => Number.isFinite(item.beta) && Number.isFinite(item.absT))
    .sort((a, b) => b.score - a.score || b.beta - a.beta);

const buildMonthlyCrossSectionRows = (observations = []) => {
  const months = Array.from(new Set(observations.map((obs) => obs.targetMonth))).sort();
  const rows = [];

  months.forEach((month) => {
    const monthObservations = observations.filter((obs) => obs.targetMonth === month);
    const regression = runOls(monthObservations);
    if (!regression) return;

    const betas = {};
    const tStats = {};
    FACTORS.forEach((factor, idx) => {
      betas[factor.key] = regression.beta[idx];
      tStats[factor.key] = regression.tStats[idx];
    });

    const row = {
      month,
      betas,
      tStats,
      averageBeta: mean(Object.values(betas)),
      observations: regression.n,
    };
    const rewards = rankedFactorRewards(row);
    row.rewardedFactor = rewards.find((item) => item.score > 0) || null;
    rows.push(row);
  });

  return rows;
};

const buildStockRanking = (symbolRows = [], latestRow = null, rankingMonth = "") => {
  if (!latestRow || !rankingMonth) return { betaMonth: null, rankingMonth, rows: [] };
  const betaWeights = FACTORS.map((factor) => Number(latestRow.betas?.[factor.key]));
  if (betaWeights.some((value) => !Number.isFinite(value))) return { betaMonth: latestRow.month, rankingMonth, rows: [] };

  const rawRows = symbolRows
    .map((symbolData) => {
      const rawFactors = factorsForMonth(symbolData.fundamentals, rankingMonth);
      const clean = {};
      let complete = true;
      FACTORS.forEach((factor) => {
        const value = finiteNumber(rawFactors[factor.key]);
        if (value === null) complete = false;
        clean[factor.key] = value;
      });
      return complete ? { symbol: symbolData.symbol, rawFactors: clean } : null;
    })
    .filter(Boolean);

  const stats = {};
  FACTORS.forEach((factor) => {
    const values = rawRows.map((row) => row.rawFactors[factor.key]).filter(Number.isFinite);
    stats[factor.key] = { mean: mean(values), sd: stddev(values) };
  });

  const rows = rawRows
    .map((row) => {
      const zFactors = {};
      const contributions = {};
      let complete = true;
      let score = 0;
      FACTORS.forEach((factor, idx) => {
        const stat = stats[factor.key];
        const rawValueForFactor = row.rawFactors[factor.key];
        if (!Number.isFinite(rawValueForFactor) || !Number.isFinite(stat.mean) || !Number.isFinite(stat.sd)) {
          complete = false;
          return;
        }
        const z = ((rawValueForFactor - stat.mean) / stat.sd) * factor.direction;
        const contribution = z * betaWeights[idx];
        zFactors[factor.key] = z;
        contributions[factor.key] = contribution;
        score += contribution;
      });
      return complete && Number.isFinite(score)
        ? { symbol: row.symbol, score, rawFactors: row.rawFactors, zFactors, contributions }
        : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol))
    .map((row, idx) => ({ rank: idx + 1, ...row }));

  return {
    betaMonth: latestRow.month,
    rankingMonth,
    method: "Latest beta dot t-1 z-scored stock factors",
    rows,
  };
};

const buildSummary = (rows = [], observations = [], stockRanking = null) => {
  const averageBetas = {};
  FACTORS.forEach((factor) => {
    averageBetas[factor.key] = mean(rows.map((row) => row.betas?.[factor.key]));
  });

  const latest = rows.at(-1) || null;
  return {
    observations: observations.length,
    endMonth: latest?.month || null,
    method: "monthlyCrossSection",
    regression: "Each month regresses that month's stock returns on prior-month known z-scored factors.",
    averageBetas,
    latestRewardedFactor: latest?.rewardedFactor || null,
    rankingMonth: stockRanking?.rankingMonth || null,
  };
};

export const runQuantAnalysis = async ({
  universe = STOCK_UNIVERSE,
  today = new Date(),
  startDate = null,
  endDate = null,
  onProgress = null,
} = {}) => {
  const end = endDate ? new Date(endDate) : today;
  const start = startDate ? new Date(startDate) : new Date(Date.UTC(end.getUTCFullYear() - 6, end.getUTCMonth(), 1));
  const period1 = unixSeconds(start);
  const period2 = unixSeconds(end);
  const symbols = Array.from(new Set(universe.map((symbol) => String(symbol).trim()).filter(Boolean)));
  const errors = [];
  let completed = 0;

  const symbolRows = await mapLimit(symbols, MAX_CONCURRENCY, async (symbol) => {
    try {
      const data = await fetchSymbolData(symbol, period1, period2, today);
      completed += 1;
      onProgress?.({ completed, total: symbols.length, symbol });
      return data;
    } catch (error) {
      completed += 1;
      errors.push({ symbol, message: error?.message || String(error) });
      onProgress?.({ completed, total: symbols.length, symbol, error });
      return { symbol, prices: [], fundamentals: {}, returns: [] };
    }
  });

  const rawObservations = buildRawObservations(symbolRows);
  const observations = zscoreObservations(rawObservations);
  const rows = buildMonthlyCrossSectionRows(observations);
  const latestRow = rows.at(-1) || null;
  const rankingMonth = latestRow?.month || addMonths(currentMonth(today), -1);
  const stockRanking = buildStockRanking(symbolRows, latestRow, rankingMonth);

  return {
    generatedAt: new Date().toISOString(),
    source: "Yahoo Finance chart + fundamentals-timeseries endpoints used by yfinance data workflows",
    model: "Rt = β1·ForwardEarningsYield + β2·ROIC + β3·BusinessMomentum + ε",
    analysis: "Monthly cross-sectional OLS factor reward regression",
    universe: symbols,
    factors: FACTORS,
    rows,
    stockRanking,
    summary: buildSummary(rows, observations, stockRanking),
    errors,
  };
};

export const formatAnalysisForCsv = (analysis = {}) => {
  const rows = Array.isArray(analysis.rows) ? analysis.rows : [];
  const absoluteValue = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.abs(parsed) : value;
  };
  const header = [
    "month",
    ...FACTORS.map((factor) => factor.key),
    ...FACTORS.map((factor) => `tStat_${factor.key}`),
    "averageBeta",
  ];
  const lines = [header.join(",")];

  rows.forEach((row) => {
    const values = [
      row.month,
      ...FACTORS.map((factor) => row.betas?.[factor.key]),
      ...FACTORS.map((factor) => absoluteValue(row.tStats?.[factor.key])),
      row.averageBeta,
    ].map((value) => {
      if (value === null || value === undefined) return "";
      const text = String(value);
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    });
    lines.push(values.join(","));
  });

  return `${lines.join("\n")}\n`;
};
