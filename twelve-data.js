const inflightJsonRequests = new Map();
const REQUEST_TIMEOUT_MS = 8000;

export const normalizeSymbol = (symbol = "") => {
  const trimmed = symbol.trim();
  return /^\d+$/.test(trimmed) ? `${trimmed}.SS` : trimmed;
};

const fetchJsonCached = async (url) => {
  if (!inflightJsonRequests.has(url)) {
    inflightJsonRequests.set(
      url,
      (() => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
        return fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        }).then(async (res) => {
          if (!res.ok) throw new Error(`Request failed: ${res.status}`);
          return res.json();
        }).finally(() => {
          clearTimeout(timeoutId);
        });
      })()
    );
  }

  try {
    return await inflightJsonRequests.get(url);
  } catch (error) {
    inflightJsonRequests.delete(url);
    throw error;
  }
};

const fetchFirstSuccessfulJson = async (urls = []) => {
  let lastError = null;
  for (const url of urls) {
    try {
      return await fetchJsonCached(url);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("No request candidates provided");
};

export const fetchLatestPrice = async ({ apiKey, symbol }) => {
  const sym = normalizeSymbol(symbol || "");
  if (!apiKey || !sym) return null;

  const priceUrl = `https://api.twelvedata.com/price?symbol=${encodeURIComponent(sym)}&apikey=${apiKey}`;
  const quoteUrl = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(sym)}&apikey=${apiKey}`;
  const dayUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&outputsize=1&apikey=${apiKey}`;
  const urls = [priceUrl, quoteUrl, dayUrl].flatMap((url) => [
    url,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
  ]);

  try {
    const data = await fetchFirstSuccessfulJson(urls);
    const candidate = Number(
      data?.price ??
      data?.close ??
      data?.values?.[0]?.close ??
      data?.data?.[0]?.price ??
      data?.data?.[0]?.close
    );
    return Number.isFinite(candidate) ? candidate : null;
  } catch (error) {
    console.error("Latest price fetch failed", error);
    return null;
  }
};

export const fetchPriceHistory = async ({ apiKey, symbol, startDateIso, outputSize = 5000, recentOutputSize = 60 }) => {
  const sym = normalizeSymbol(symbol || "");
  if (!apiKey || !sym || !startDateIso) return [];

  const parseHistory = (data) =>
    (Array.isArray(data?.values) ? data.values : Array.isArray(data?.data) ? data.data : [])
      .map((entry) => ({
        date: entry.datetime || entry.date || entry.time || "",
        close: entry.close !== undefined ? Number(entry.close) : Number(entry.price),
      }))
      .filter((point) => point.date && Number.isFinite(point.close))
      .sort((a, b) => new Date(a.date) - new Date(b.date));

  const baseUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&start_date=${encodeURIComponent(startDateIso)}&outputsize=${outputSize}&apikey=${apiKey}`;
  const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(baseUrl)}`;
  const recentUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(sym)}&interval=1day&outputsize=${recentOutputSize}&apikey=${apiKey}`;
  const recentProxyUrl = `https://corsproxy.io/?${encodeURIComponent(recentUrl)}`;

  for (const url of [baseUrl, proxyUrl, recentUrl, recentProxyUrl]) {
    try {
      const data = await fetchJsonCached(url);
      const parsed = parseHistory(data);
      if (parsed.length) return parsed;
    } catch (error) {
      console.warn("History fetch attempt failed", url, error);
    }
  }

  return [];
};

export const fetchSymbolSearch = async ({ apiKey, query, outputSize = 8 }) => {
  const sym = normalizeSymbol(query || "");
  if (!apiKey || !sym) return [];

  const baseUrl = `https://api.twelvedata.com/symbol_search?symbol=${encodeURIComponent(sym)}&outputsize=${outputSize}&apikey=${apiKey}`;
  const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(baseUrl)}`;

  try {
    const data = await fetchFirstSuccessfulJson([baseUrl, proxyUrl]);
    const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
    return list
      .slice(0, outputSize)
      .map((item) => ({
        ticker: item.symbol || item.ticker || item.code || item.name,
        name: item.instrument_name || item.name || item.symbol || "",
      }));
  } catch (error) {
    console.error("Ticker lookup failed", error);
    throw error;
  }
};
