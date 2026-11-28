# MarketWatch AI

MarketWatch AI is an institutional-grade historical NSE equity surveillance platform combining deterministic rule-based alerting with unsupervised Isolation Forest anomaly detection and an analyst investigation ledger.

> **Responsible AI Disclaimer:** Anomaly detection does not establish market manipulation or unlawful activity. Alerts are intended to support further human review.

---

## Architecture & Data Flow

1. **Historical Data Ingestion & Validation (`server/pipeline.ts` / `python_backend/surveillance_engine.py`)**
   - Accepts either a single combined CSV or multiple per-security CSV files (`Date, Symbol, Open, High, Low, Close, Volume`, plus optional pre-computed indicator columns).
   - Never fabricates, simulates, or hardcodes market observations or alert counts. When no dataset is loaded, the platform presents an explicit CSV upload and validation workflow.
   - Validates calendar dates (`YYYY-MM-DD`, `DD-MMM-YYYY`, `DD/MM/YYYY`), normalizes NSE symbols, drops incomplete OHLCV rows, and deduplicates `(Symbol, Date)` pairs.
   - Preserves corporate-action exclusions for **RELIANCE (28 October 2024)** and **HDFCBANK (26 August 2025)**.

2. **Rule-Based Surveillance Engine (Deterministic)**
   - **Price Anomaly:** `|Return Z-Score| >= 3.0`
   - **Volume Anomaly:** `Volume Z-Score >= 3.0`
   - **Both conditions together:** `High Priority`
   - **Single condition:** `Watch`
   - **Neither condition:** `Normal`
   - Corporate-action dates are excluded from rule-based anomaly alerting and tagged under `Corporate Action`.

3. **Unsupervised Machine Learning (`server/isolationForest.ts` / Scikit-learn `IsolationForest`)**
   - Configuration: `300` trees (`n_estimators=300`), `2%` contamination (`contamination=0.02`), `random_state=42`.
   - Trained strictly on complete-case eligible observations using 8 financial features: `Daily Return`, `Volume Ratio`, `Rolling Volatility`, `Return Z-Score`, `Price Z-Score`, `Volume Z-Score`, `Price Range %`, and `Volatility Ratio`.
   - Alert labels and rule flags are **never** used as ML input features, and ML results are stored and displayed separately from rule-based alert tiers.

4. **Analyst Investigation Ledger (`server/db.ts`)**
   - Backed by SQLite (`./data/investigations.db`), strictly isolated from the immutable historical market dataset.
   - Supports saving observations, assigning review statuses (`Open`, `In Review`, `Escalated`, `Closed - False Positive`, `Closed - Confirmed`), editing analyst notes, and exporting audit logs to CSV.

---

## Application Sections

1. **Market Overview:** Total observations, securities covered, Normal/Watch/High Priority distribution, ML anomaly statistics, and interactive closing-price charts with security selector and `1M / 3M / 6M / 1Y / 2Y / MAX / Custom` date filters.
2. **Surveillance:** Searchable, multi-filter observation grid displaying date, security, closing price, daily return, volume ratio, rule flags, ML output, alert tier, and eligibility.
3. **Securities:** Per-security cards and drill-down historical profiles with period returns, volatility, and flagged session logs.
4. **Alert Register:** Dedicated `High Priority`, `Watch`, and `Corporate Action` filters with sortable records and direct Evidence Detail navigation.
5. **Evidence Detail:** Full OHLCV breakdown, separated Rule Engine vs. Isolation Forest explanations, ±15 trading session price context chart, and inline investigation logging.
6. **Investigations:** Analyst review queue persisted in SQLite with status updates, notes, and CSV export.

---

## Running the Application

### 1. Integrated Full-Stack Server (Node.js + Express + Vite + SQLite)
This repository runs out of the box on port `3000`:

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
NODE_ENV=production npm start
```

### 2. Optional Python FastAPI + Scikit-learn Backend (`python_backend/`)
If you want to run the Python/FastAPI/Pandas/NumPy/Scikit-learn backend locally:

```bash
cd python_backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Loading Your Historical NSE Dataset
- Upload your actual NSE historical CSV file(s) directly via the **Import CSV** workflow in the web interface, or place your CSV file(s) inside the `./data/` directory and click **Scan Server ./data Folder**.
- You can download a header-only CSV template directly from the import screen (`/api/dataset/template`).
