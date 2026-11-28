import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  ALLOWED_INVESTIGATION_STATUSES,
  createInvestigation,
  deleteInvestigation,
  listInvestigations,
  updateInvestigation,
} from './server/db.js';
import {
  DATA_DIR,
  UPLOAD_DIR,
  clearDataset,
  getDatasetState,
  getOverviewResponse,
  ingestCsvSources,
  scanLocalDataDirectory,
} from './server/pipeline.js';
import type {
  EvidenceDetailResponse,
  InvestigationStatus,
  ObservationRecord,
} from './src/types/market.js';

const PORT = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25MB per CSV
    files: 20,
  },
});

function sanitizeCsvFilename(rawName: string): string {
  const base = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.toLowerCase().endsWith('.csv') ? base : `${base}.csv`;
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.trunc(num)));
}

function compareValues(a: number | string | null, b: number | string | null, dir: 'asc' | 'desc'): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') {
    return dir === 'asc' ? a - b : b - a;
  }
  const cmp = String(a).localeCompare(String(b));
  return dir === 'asc' ? cmp : -cmp;
}

function sortObservations(
  items: ObservationRecord[],
  sortBy: string,
  sortDir: 'asc' | 'desc'
): ObservationRecord[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'date':
        return compareValues(a.date, b.date, sortDir);
      case 'symbol':
        return compareValues(a.symbol, b.symbol, sortDir);
      case 'close':
        return compareValues(a.close, b.close, sortDir);
      case 'dailyReturn':
        return compareValues(a.dailyReturn, b.dailyReturn, sortDir);
      case 'volumeRatio':
        return compareValues(a.volumeRatio, b.volumeRatio, sortDir);
      case 'absReturnZScore':
        return compareValues(
          a.returnZScore !== null ? Math.abs(a.returnZScore) : null,
          b.returnZScore !== null ? Math.abs(b.returnZScore) : null,
          sortDir
        );
      case 'volumeZScore':
        return compareValues(a.volumeZScore, b.volumeZScore, sortDir);
      case 'mlAnomalyScore':
        return compareValues(a.mlAnomalyScore, b.mlAnomalyScore, sortDir);
      case 'alertTier': {
        const rank: Record<string, number> = {
          'High Priority': 4,
          Watch: 3,
          'Corporate Action': 2,
          Normal: 1,
        };
        return compareValues(rank[a.alertTier] ?? 0, rank[b.alertTier] ?? 0, sortDir);
      }
      default:
        return compareValues(a.date, b.date, sortDir);
    }
  });
  return copy;
}

async function startServer() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  // Automatically load any real NSE CSV files already present in ./data or ./data/uploads
  scanLocalDataDirectory();

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const state = getDatasetState();
    res.json({
      status: 'ok',
      datasetLoaded: state.loaded,
      observationsCount: state.observations.length,
    });
  });

  // Overview & Dataset Status
  app.get('/api/overview', (_req: Request, res: Response) => {
    res.json(getOverviewResponse());
  });

  // Header-only CSV template (no fake market data)
  app.get('/api/dataset/template', (_req: Request, res: Response) => {
    const headers = 'Date,Symbol,Open,High,Low,Close,Volume\n';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nse_historical_template.csv"');
    res.send(headers);
  });

  // Upload one or more real NSE CSV files
  app.post('/api/dataset/upload', upload.array('files', 20), (req: Request, res: Response) => {
    const uploadedFiles = req.files as Express.Multer.File[] | undefined;
    if (!uploadedFiles || uploadedFiles.length === 0) {
      res.status(400).json({ error: 'Please upload at least one CSV file.' });
      return;
    }

    if (!fs.existsSync(UPLOAD_DIR)) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    }

    // Clear previous uploaded CSVs so the newly uploaded dataset is clean and unambiguous
    for (const existing of fs.readdirSync(UPLOAD_DIR)) {
      if (existing.toLowerCase().endsWith('.csv')) {
        const target = path.resolve(UPLOAD_DIR, existing);
        if (target.startsWith(UPLOAD_DIR + path.sep)) {
          fs.unlinkSync(target);
        }
      }
    }

    const sources: Array<{ filename: string; content: string }> = [];
    for (const file of uploadedFiles) {
      const safeName = sanitizeCsvFilename(file.originalname);
      const destPath = path.resolve(UPLOAD_DIR, safeName);
      if (!destPath.startsWith(UPLOAD_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file name.' });
        return;
      }
      const content = file.buffer.toString('utf-8');
      fs.writeFileSync(destPath, content, 'utf-8');
      sources.push({ filename: safeName, content });
    }

    const state = ingestCsvSources(sources);
    if (!state.loaded) {
      res.status(422).json({
        error: 'No valid market observations could be parsed from the uploaded CSV files.',
        validation: state.validation,
      });
      return;
    }

    res.json(getOverviewResponse());
  });

  // Scan server ./data directory
  app.post('/api/dataset/scan-local', (_req: Request, res: Response) => {
    const state = scanLocalDataDirectory();
    if (!state.loaded) {
      res.status(404).json({
        error: 'No valid CSV files found in the server data directory.',
        validation: state.validation,
      });
      return;
    }
    res.json(getOverviewResponse());
  });

  // Clear loaded dataset
  app.delete('/api/dataset', (_req: Request, res: Response) => {
    clearDataset();
    res.json(getOverviewResponse());
  });

  // Security historical chart series with date range filtering
  app.get('/api/charts/security/:symbol', (req: Request, res: Response) => {
    const state = getDatasetState();
    if (!state.loaded) {
      res.status(404).json({ error: 'No historical dataset loaded.' });
      return;
    }
    const symbol = String(req.params.symbol ?? '').trim().toUpperCase();
    const series = state.bySymbol.get(symbol);
    if (!series) {
      res.status(404).json({ error: `Security "${symbol}" not found in loaded dataset.` });
      return;
    }

    const range = String(req.query.range ?? 'MAX').toUpperCase();
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';

    let filtered = series;
    if (range === 'CUSTOM' && (startDate || endDate)) {
      filtered = series.filter((o) => {
        if (startDate && o.date < startDate) return false;
        if (endDate && o.date > endDate) return false;
        return true;
      });
    } else if (range !== 'MAX' && series.length > 0) {
      const latestStr = series[series.length - 1].date;
      const latest = new Date(`${latestStr}T00:00:00Z`);
      const cutoff = new Date(latest);
      if (range === '1M') cutoff.setUTCMonth(cutoff.getUTCMonth() - 1);
      else if (range === '3M') cutoff.setUTCMonth(cutoff.getUTCMonth() - 3);
      else if (range === '6M') cutoff.setUTCMonth(cutoff.getUTCMonth() - 6);
      else if (range === '1Y') cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 1);
      else if (range === '2Y') cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 2);
      const cutoffIso = cutoff.toISOString().slice(0, 10);
      filtered = series.filter((o) => o.date >= cutoffIso);
    }

    res.json({
      symbol,
      range,
      count: filtered.length,
      series: filtered,
    });
  });

  // Securities list / detail
  app.get('/api/securities', (_req: Request, res: Response) => {
    const state = getDatasetState();
    if (!state.loaded) {
      res.status(404).json({ error: 'No historical dataset loaded.' });
      return;
    }
    res.json({ securities: state.securities });
  });

  // Paginated, searchable, filterable Surveillance & Alert Register endpoint
  app.get('/api/observations', (req: Request, res: Response) => {
    const state = getDatasetState();
    if (!state.loaded) {
      res.status(404).json({ error: 'No historical dataset loaded.' });
      return;
    }

    const search = String(req.query.search ?? '').trim().toLowerCase();
    const symbol = String(req.query.symbol ?? 'ALL').trim().toUpperCase();
    const tier = String(req.query.tier ?? 'ALL').trim();
    const mlOutput = String(req.query.mlOutput ?? 'ALL').trim();
    const eligibility = String(req.query.eligibility ?? 'ALL').trim();
    const startDate = String(req.query.startDate ?? '').trim();
    const endDate = String(req.query.endDate ?? '').trim();
    const onlyAlerts = String(req.query.onlyAlerts ?? 'false') === 'true';
    const sortBy = String(req.query.sortBy ?? 'date');
    const sortDir = String(req.query.sortDir ?? 'desc') === 'asc' ? 'asc' : 'desc';
    const page = clampInt(req.query.page, 1, 1, 10000);
    const pageSize = clampInt(req.query.pageSize, 25, 1, 200);

    let items = state.observations.filter((o) => {
      if (symbol !== 'ALL' && o.symbol !== symbol) return false;
      if (tier !== 'ALL' && o.alertTier !== tier) return false;
      if (onlyAlerts && o.alertTier === 'Normal') return false;
      if (mlOutput !== 'ALL' && o.mlOutput !== mlOutput) return false;
      if (eligibility !== 'ALL' && o.eligibility !== eligibility) return false;
      if (startDate && o.date < startDate) return false;
      if (endDate && o.date > endDate) return false;
      if (search) {
        const haystack = `${o.symbol} ${o.date} ${o.alertTier} ${o.mlOutput} ${o.ruleFlags.join(' ')}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    items = sortObservations(items, sortBy, sortDir);

    const total = items.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const safePage = Math.min(page, totalPages);
    const startIdx = (safePage - 1) * pageSize;

    res.json({
      total,
      page: safePage,
      pageSize,
      totalPages,
      items: items.slice(startIdx, startIdx + pageSize),
    });
  });

  // Evidence detail for a specific observation
  app.get('/api/evidence/:id', (req: Request, res: Response) => {
    const state = getDatasetState();
    if (!state.loaded) {
      res.status(404).json({ error: 'No historical dataset loaded.' });
      return;
    }

    const id = String(req.params.id ?? '').trim();
    const obs = state.byId.get(id);
    if (!obs) {
      res.status(404).json({ error: `Observation "${id}" not found.` });
      return;
    }

    const symSeries = state.bySymbol.get(obs.symbol) ?? [];
    const idx = symSeries.findIndex((o) => o.id === obs.id);
    const windowStart = Math.max(0, idx - 15);
    const windowEnd = Math.min(symSeries.length, idx + 16);
    const contextWindow = idx >= 0 ? symSeries.slice(windowStart, windowEnd) : [obs];

    const absRetZ = obs.returnZScore !== null ? Math.abs(obs.returnZScore) : null;
    let ruleSummary = 'Observation falls within normal statistical thresholds.';
    if (obs.corporateActionExcluded) {
      ruleSummary =
        obs.corporateActionReason ??
        'Excluded from rule-based anomaly alerting due to a verified corporate action event.';
    } else if (obs.eligibility === 'Warm-up / Incomplete') {
      ruleSummary =
        'Observation is within the rolling baseline warm-up period and lacks complete-case z-score indicators.';
    } else if (obs.alertTier === 'High Priority') {
      ruleSummary =
        'Both Price Anomaly (|Return Z-Score| >= 3.0) and Volume Anomaly (Volume Z-Score >= 3.0) thresholds were triggered simultaneously.';
    } else if (obs.alertTier === 'Watch') {
      ruleSummary = obs.priceAnomalyFlag
        ? 'Price Anomaly threshold triggered (|Return Z-Score| >= 3.0) while Volume Z-Score remained below 3.0.'
        : 'Volume Anomaly threshold triggered (Volume Z-Score >= 3.0) while |Return Z-Score| remained below 3.0.';
    }

    const mlNote =
      obs.mlOutput === 'Excluded'
        ? 'Observation was excluded from Isolation Forest inference due to corporate action exclusion or incomplete rolling features.'
        : obs.mlOutput === 'Anomaly'
          ? 'Isolation Forest classified this observation within the most isolated 2% of complete-case trading sessions across the 8 financial features (independent of rule flags).'
          : 'Isolation Forest scored this observation within normal multi-feature density bounds (independent of rule flags).';

    const payload: EvidenceDetailResponse = {
      observation: obs,
      contextWindow,
      ruleExplanation: {
        priceConditionMet: obs.priceAnomalyFlag,
        priceThreshold: 3.0,
        absReturnZScore: absRetZ !== null ? Number(absRetZ.toFixed(4)) : null,
        volumeConditionMet: obs.volumeAnomalyFlag,
        volumeThreshold: 3.0,
        volumeZScore: obs.volumeZScore,
        summary: ruleSummary,
      },
      mlExplanation: {
        model: state.mlStats.model,
        nEstimators: state.mlStats.nEstimators,
        contamination: state.mlStats.contamination,
        randomState: state.mlStats.randomState,
        features: [
          { name: 'Daily Return', key: 'dailyReturn', value: obs.dailyReturn },
          { name: 'Volume Ratio', key: 'volumeRatio', value: obs.volumeRatio },
          { name: 'Rolling Volatility', key: 'rollingVolatility', value: obs.rollingVolatility },
          { name: 'Return Z-Score', key: 'returnZScore', value: obs.returnZScore },
          { name: 'Price Z-Score', key: 'priceZScore', value: obs.priceZScore },
          { name: 'Volume Z-Score', key: 'volumeZScore', value: obs.volumeZScore },
          { name: 'Price Range %', key: 'priceRangePct', value: obs.priceRangePct },
          { name: 'Volatility Ratio', key: 'volatilityRatio', value: obs.volatilityRatio },
        ],
        output: obs.mlOutput,
        anomalyScore: obs.mlAnomalyScore,
        decisionScore: obs.mlDecisionScore,
        percentile: obs.mlPercentile,
        note: mlNote,
      },
      investigations: listInvestigations({ observationId: obs.id }),
    };

    res.json(payload);
  });

  // Investigations CRUD (SQLite)
  app.get('/api/investigations', (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const observationId =
      typeof req.query.observationId === 'string' ? req.query.observationId : undefined;
    res.json({ items: listInvestigations({ status, search, observationId }) });
  });

  app.post('/api/investigations', (req: Request, res: Response) => {
    const state = getDatasetState();
    const { observationId, status, analystNotes } = req.body as {
      observationId?: string;
      status?: string;
      analystNotes?: string;
    };

    if (!observationId || typeof observationId !== 'string') {
      res.status(400).json({ error: 'observationId is required.' });
      return;
    }

    const obs = state.byId.get(observationId.trim());
    if (!obs) {
      res.status(404).json({ error: `Observation "${observationId}" not found in loaded dataset.` });
      return;
    }

    const safeStatus: InvestigationStatus =
      status && ALLOWED_INVESTIGATION_STATUSES.includes(status as InvestigationStatus)
        ? (status as InvestigationStatus)
        : 'Open';

    const safeNotes =
      typeof analystNotes === 'string' ? analystNotes.slice(0, 4000).trim() : '';

    const created = createInvestigation({
      observationId: obs.id,
      symbol: obs.symbol,
      observationDate: obs.date,
      alertTier: obs.alertTier,
      mlOutput: obs.mlOutput,
      closePrice: obs.close,
      dailyReturn: obs.dailyReturn,
      status: safeStatus,
      analystNotes: safeNotes,
    });

    res.status(201).json(created);
  });

  app.patch('/api/investigations/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid investigation ID.' });
      return;
    }

    const { status, analystNotes } = req.body as {
      status?: string;
      analystNotes?: string;
    };

    let validatedStatus: InvestigationStatus | undefined;
    if (status !== undefined) {
      if (!ALLOWED_INVESTIGATION_STATUSES.includes(status as InvestigationStatus)) {
        res.status(400).json({ error: 'Invalid investigation status.' });
        return;
      }
      validatedStatus = status as InvestigationStatus;
    }

    const validatedNotes =
      typeof analystNotes === 'string' ? analystNotes.slice(0, 4000) : undefined;

    const updated = updateInvestigation(id, {
      status: validatedStatus,
      analystNotes: validatedNotes,
    });
    if (!updated) {
      res.status(404).json({ error: 'Investigation record not found.' });
      return;
    }

    res.json(updated);
  });

  app.delete('/api/investigations/:id', (req: Request, res: Response) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid investigation ID.' });
      return;
    }
    const deleted = deleteInvestigation(id);
    if (!deleted) {
      res.status(404).json({ error: 'Investigation record not found.' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // Vite dev middleware or production static files
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MarketWatch AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start MarketWatch AI server:', err);
  process.exit(1);
});
