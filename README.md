# Portfolio Intelligence Platform

> A browser-native portfolio analytics system that reconstructs transaction-aware performance, learns cross-sectional equity factor rewards, ranks holdings, and augments quantitative signals with current market context.

[![JavaScript](https://img.shields.io/badge/JavaScript-ES_Modules-F7DF1E?logo=javascript&logoColor=111)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Modules)
[![Firebase](https://img.shields.io/badge/Firebase-Firestore-FFCA28?logo=firebase&logoColor=111)](https://firebase.google.com/docs/firestore)
[![Chart.js](https://img.shields.io/badge/Chart.js-Visualization-FF6384?logo=chartdotjs&logoColor=fff)](https://www.chartjs.org/)
[![Node.js](https://img.shields.io/badge/Node.js-Quant_Pipeline-339933?logo=nodedotjs&logoColor=fff)](https://nodejs.org/)

## Why this project exists

Most personal portfolio trackers answer one question: **what is the portfolio worth now?** This project explores the harder questions behind that number:

- How did the portfolio perform after separating market movement from deposits and withdrawals?
- Which holdings and asset classes are driving value, profit/loss, and concentration?
- Which fundamental characteristics has the market rewarded across a broad equity universe?
- How can those estimated factor rewards be translated into an explainable ranking of the stocks actually held?
- How can recent company news and investor discussion complement—without being confused with—the quantitative model?

The result is an end-to-end research prototype spanning transaction modeling, market-data ingestion, time-series reconstruction, cross-sectional regression, explainable ranking, cloud persistence, and interactive visualization.

## System at a glance

```mermaid
flowchart LR
    A[Transactions and positions] --> B[Canonical portfolio model]
    C[Twelve Data daily prices] --> CP[Server-side market-data proxy]
    CP --> D[Gap-aware history synchronizer]
    D --> B
    B --> E[Transaction-aware performance engine]
    B --> F[Holdings and allocation analytics]

    G[Yahoo monthly prices and fundamentals] --> H[Factor construction]
    H --> I[Monthly cross-sectional OLS]
    I --> J[Explainable stock ranking]
    J --> F

    B --> KP[Server-side AI proxy]
    KP --> K[Gemini + Google Search]
    K --> L[Current market-context analysis]

    E --> M[Chart.js dashboard]
    F --> M
    L --> M
    B <--> N[(Firestore + local cache)]
```

## Core capabilities

### Transaction-aware portfolio engine

The application models a position as a sequence of dated `base`, `buy`, and `sell` transactions instead of treating it as a single static quantity. It supports stocks, ETFs, cash-like assets, options, and custom asset classes. A shared position-value model handles ordinary shares and contract multipliers (for example, 100 underlying units per options contract).

From those records, the dashboard reconstructs:

- Daily position and portfolio value from historical closes and time-varying quantities
- Asset-class and holding-level allocation
- Open lots and unrealized dollar/percentage P&L
- Available buying power from liquid asset classes
- Contribution-aware portfolio performance across 30-day, 90-day, 180-day, one-year, YTD, and full-history windows
- Holding and asset-class drill-downs with interactive ranking and hover state

For day \(t\), portfolio return is computed after removing external transaction flow:

$$
r_t = \frac{V_t - F_t - V_{t-1}}{V_{t-1}},
\qquad
R_{0:T} = \prod_{t=1}^{T}(1+r_t)-1
$$

where \(V_t\) is end-of-day invested value and \(F_t\) is the net buy/sell cash flow recorded that day. This prevents a deposit from being reported as investment performance.

### Gap-aware market-data synchronization

The market-data adapter can retrieve daily price history from Twelve Data through a server-side integration and merge it into the local portfolio record. The static public build contains no Twelve Data credential, so live refresh remains disabled until that proxy is configured. The synchronizer is designed to minimize unnecessary requests and repair incomplete histories:

1. Normalize ticker symbols and ISO dates.
2. Determine the earliest transaction date and last completed business day.
3. Detect leading gaps, internal business-day gaps, and histories below a 90% coverage threshold.
4. Fetch only the missing interval when possible.
5. Deduplicate points by date, merge them in sorted order, and update the latest position price.
6. Cache identical in-flight requests and isolate failures with `Promise.allSettled`.

Network calls use timeouts and fallback endpoints where appropriate. Firestore operations also use bounded waits so the UI can fall back to its user-scoped local cache instead of hanging on a slow connection.

### Cross-sectional equity factor model

The quantitative pipeline analyzes a configurable universe of 100 large-cap U.S. equities over a rolling six-year window. It combines adjusted monthly prices with historical fundamental time series and constructs three signals using information available at the signal month:

| Factor | Construction | Intuition |
| --- | --- | --- |
| Forward earnings yield | \(1 / \text{Forward P/E}\) | Relative valuation |
| ROIC | \(\text{EBIT}(1-\text{tax rate}) / \text{invested capital}\) | Business quality and capital efficiency |
| Business momentum | \(\text{ROIC}_{t} - \text{ROIC}_{t-12m}\) | Direction of fundamental improvement |

Fundamental construction uses trailing values when available, then falls back to four-quarter sums or annual observations. Before each regression, every factor is z-scored **within the same signal-month cross section**, which makes coefficients comparable and avoids mixing scale differences across companies.

For each target month, the model estimates:

$$
R_{i,t} = \beta_{1,t}z(\text{Forward E/P}_{i,t-1})
        + \beta_{2,t}z(\text{ROIC}_{i,t-1})
        + \beta_{3,t}z(\Delta_{12m}\text{ROIC}_{i,t-1})
        + \varepsilon_{i,t}
$$

The implementation includes:

- A concurrency-limited ingestion worker pool
- Per-request abort timeouts and partial-failure reporting
- Cross-sectional standardization by signal month
- An in-project matrix inversion and OLS solver
- A small diagonal ridge term (`1e-8`) for numerical stability
- Residual variance, coefficient standard errors, and t-statistics
- CSV serialization and a reproducible JSON build artifact

The latest coefficient vector is then applied to each stock's standardized factors:

$$
\text{score}_{i,t} = \sum_{k=1}^{3}\beta_{k,t}\,z_{i,k,t}
$$

The UI exposes both the final score and each factor contribution, so a ranking can be traced back to valuation, quality, and business-momentum inputs rather than presented as a black box.

### AI-assisted market context

The Market Analysis module builds a structured prompt from current holdings and available cash for a server-side Gemini integration with Google Search grounding. The static public build contains no Gemini credential, and the feature remains disabled until an authenticated proxy is configured. The model is intentionally separated from the quantitative score: it produces a short-horizon qualitative view and does not issue buy/sell instructions.

Reliability mechanisms include:

- A fallback sequence across Gemini models for transient `429` and `5xx` failures
- Low-temperature generation for more stable output
- A strict JSON contract for summary, positive evidence, watch items, and risks
- Fence stripping and defensive JSON extraction
- A second, schema-constrained repair pass when the first response is malformed
- Per-user analysis history persisted to Firestore with a local fallback

## Data and application architecture

The project is intentionally framework-free. Each page is a static HTML entry point with ES modules for shared domain logic. This keeps deployment simple while still separating reusable concerns.

```text
My_Portfolio/
├── index.html                     # Dashboard shell
├── performance.html               # Performance reconstruction and analytics UI
├── portfolio structure.html       # Position, transaction, and asset-class editor
├── quant valuation.html           # Factor coefficients and stock-ranking views
├── market analysis.html           # Gemini-backed qualitative analysis
├── data console.html              # Import, export, sample data, and maintenance tools
├── price history.html             # Historical-price inspection
├── app-shell.js                   # Session, demo mode, cache routing, shared header
├── portfolio-model.js             # Units, multipliers, and position valuation
├── portfolio-import.js            # Validated text-to-portfolio parser
├── twelve-data.js                 # Market-data API adapter and request cache
├── price-history-sync.js          # Business-day coverage and incremental repair
├── firebase-core.js               # Firestore initialization and user document routing
├── quant-analysis.mjs             # Factor construction, regression, and ranking
├── scripts/build-quant-analysis.mjs
└── data/quant-analysis.json       # Reproducible model artifact consumed by the UI
```

### Persistence strategy

Authenticated users are routed to a Firestore document keyed by their Firebase Authentication UID. The committed Firestore rules require `request.auth.uid` to match that document ID. The application maintains a user-scoped `localStorage` cache for responsiveness and offline-tolerant fallback. Demo sessions are isolated under a separate cache key and never write to the authenticated user's record.

A normalized portfolio payload has three principal collections:

```js
{
  assetClasses: [{ id, name, color }],
  investments: [{
    id, ticker, assetClassId, price, shares,
    unitLabel, priceMultiplier,
    transactions: [{ id, type, date, price, shares }]
  }],
  priceHistory: [{
    investmentId,
    history: [{ date, close }]
  }]
}
```

The Data Console can validate and import a compact text representation, load a sample portfolio, inspect synchronized history, export workbook-compatible data, or clear the active profile's data.

## Running locally

### Prerequisites

- A modern browser with ES module support
- Python 3 **or** another static HTTP server
- Node.js 18+ only if rebuilding the quantitative artifact
- A Firebase project with Google Authentication enabled if testing authenticated cloud sync

Because the app loads modules and shared HTML fragments with `fetch`, opening `index.html` directly through `file://` is not supported.

```bash
git clone https://github.com/Shibx12/My_Portfolio.git
cd My_Portfolio
python3 -m http.server 8000
```

Open `http://localhost:8000/login.html`, then choose **Demo** to explore the application without creating an account.

The public source intentionally contains no Gemini or Twelve Data secret. Do not add keys to browser code: privileged integrations require authenticated server-side endpoints. Before enabling cloud sync, deploy `firestore.rules`, restrict the Firebase browser key to the required Firebase APIs and approved origins, and enable Firebase App Check. See [SECURITY.md](SECURITY.md).

### Rebuild the factor analysis

```bash
node scripts/build-quant-analysis.mjs
```

This command fetches the configured universe, runs the full monthly analysis, reports symbol-level progress/failures, and writes `data/quant-analysis.json`. Yahoo's endpoints are used as research data sources and may be rate-limited or changed without notice.

## Engineering decisions and trade-offs

- **Static, browser-native architecture.** The core dashboard needs no application server. Integrations that require privileged credentials are intentionally disabled in the public build and must be provided by authenticated server-side proxies.
- **Local-first with cloud synchronization.** The UI remains usable during transient Firestore failures, at the cost of explicit cache reconciliation logic.
- **Explainability over model complexity.** Three economically interpretable factors and linear contributions are easier to inspect than an opaque prediction model.
- **Temporal alignment.** Returns for month \(t\) use factors from month \(t-1\), reducing direct look-ahead leakage. A production research pipeline should additionally model filing availability dates and survivorship bias.
- **Fault-tolerant ingestion.** One failed symbol does not invalidate the full model build; errors are retained in the output artifact for inspection.
- **Business-day approximation.** The history repair logic excludes weekends but does not yet use an exchange-holiday calendar.

## Current limitations

This is an engineering and research project, not an investment product.

- Results are informational and are not financial advice.
- The factor universe is a fixed present-day large-cap list, so historical estimates may contain survivorship bias.
- Fundamental timestamps are aligned by reported `asOfDate`; a stricter backtest would enforce public filing/availability timestamps.
- The OLS implementation reports conventional standard errors, not heteroskedasticity- or cluster-robust errors.
- Market-data providers can revise schemas, throttle requests, or return incomplete observations.
- There is not yet an automated test suite or CI pipeline.
- Gemini and live market-data requests require server-side proxies before those features can be enabled in a public deployment.

## Next steps

- Add deterministic unit tests for transaction reconstruction, cash-flow adjustment, gap detection, and factor construction
- Introduce CI for linting, tests, and scheduled model-artifact refreshes
- Replace the fixed universe with point-in-time membership data
- Add robust/Newey-West inference and out-of-sample portfolio evaluation
- Benchmark factor-ranked portfolios against market and sector-neutral baselines
- Add an exchange calendar for holidays and half-days
- Move third-party API calls to a minimal backend with secret management, rate limiting, and observability
- Split the larger page controllers into smaller view and service modules

## What this project demonstrates

Beyond the financial domain, this repository demonstrates the ability to connect algorithmic work to a usable system: formalize imperfect user data, build failure-aware ingestion, reason about temporal leakage, implement numerical methods, preserve explainability, synchronize state across local and cloud storage, and present the result through an interactive product.

---

Built as an independent full-stack quantitative systems project. Contributions and technical discussion are welcome through GitHub Issues.
