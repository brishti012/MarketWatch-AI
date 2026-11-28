import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';
import { runIsolationForest } from './isolationForest.js';
import type {
  AlertTier,
  DatasetOverviewResponse,
  EligibilityStatus,
  MlOutput,
  MlStats,
  ObservationRecord,
  SecuritySummary,
  TierBreakdown,
  ValidationReport,
} from '../src/types/market.js';

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const CORPORATE_ACTION_EXCLUSIONS: ReadonlyArray<{
  symbol: string;
  date: string;
  reason: string;
}> = [
  {
    symbol: 'RELIANCE',
    date: '2024-10-28',
    reason: 'Corporate Action Exclusion (RELIANCE bonus issue ex-date, 28 Oct 2024)',
  },
  {
    symbol: 'HDFCBANK',
    date: '2025-08-26',
    reason: 'Corporate Action Exclusion (HDFCBANK bonus issue ex-date, 26 Aug 2025)',
  },
];

const ML_FEATURE_NAMES: ReadonlyArray<{ key: keyof ObservationRecord; label: string }> = [
  { key: 'dailyReturn', label: 'Daily Return' },
  { key: 'volumeRatio', label: 'Volume Ratio' },
  { key: 'rollingVolatility', label: 'Rolling Volatility' },
  { key: 'returnZScore', label: 'Return Z-Score' },
  { key: 'priceZScore', label: 'Price Z-Score' },
  { key: 'volumeZScore', label: 'Volume Z-Score' },
  { key: 'priceRangePct', label: 'Price Range %' },
  { key: 'volatilityRatio', label: 'Volatility Ratio' },
];

export interface MarketDatasetState {
  loaded: boolean;
  observations: ObservationRecord[];
  byId: Map<string, ObservationRecord>;
  bySymbol: Map<string, ObservationRecord[]>;
  validation: ValidationReport | null;
  tierBreakdown: TierBreakdown;
  mlStats: MlStats;
  securities: SecuritySummary[];
}

const emptyState: MarketDatasetState = {
  loaded: false,
  observations: [],
  byId: new Map(),
  bySymbol: new Map(),
  validation: null,
  tierBreakdown: { normal: 0, watch: 0, highPriority: 0, corporateAction: 0 },
  mlStats: {
    model: 'Isolation Forest',
    nEstimators: 300,
    contamination: 0.02,
    randomState: 42,
    featuresUsed: ML_FEATURE_NAMES.map((f) => f.label),
    completeCaseCount: 0,
    anomalyCount: 0,
    normalCount: 0,
    excludedCount: 0,
    anomalyRatePct: 0,
    decisionThreshold: null,
  },
  securities: [],
};

let currentState: MarketDatasetState = { ...emptyState };

export function getDatasetState(): MarketDatasetState {
  return currentState;
}

export function getOverviewResponse(): DatasetOverviewResponse {
  return {
    loaded: currentState.loaded,
    validation: currentState.validation,
    totalObservations: currentState.observations.length,
    securitiesCount: currentState.securities.length,
    tierBreakdown: currentState.tierBreakdown,
    mlStats: currentState.mlStats,
    securities: currentState.securities,
  };
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

const MONTHS: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  sept: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

export function parseDateToIso(raw: string): string | null {
  const s = raw.trim().replace(/^["']|["']$/g, '');
  if (!s) return null;

  // Strip time component if ISO datetime
  const datePart = s.split(/[T ]/)[0];

  // YYYY-MM-DD or YYYY/MM/DD
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(datePart);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (isValidCalendarDate(y, mo, d)) {
      return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g. 02-Jan-2023)
  m = /^(\d{1,2})[-\s/]([A-Za-z]{3,4})[-\s/](\d{2,4})$/.exec(s);
  if (m) {
    const d = Number(m[1]);
    const moStr = MONTHS[m[2].toLowerCase()];
    const yRaw = Number(m[3]);
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (moStr && isValidCalendarDate(y, Number(moStr), d)) {
      return `${y}-${moStr}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(datePart);
  if (m) {
    const p1 = Number(m[1]);
    const p2 = Number(m[2]);
    const y = Number(m[3]);
    // Prefer DD/MM/YYYY (standard NSE India format); fallback to MM/DD/YYYY if p2 > 12
    if (p2 <= 12 && isValidCalendarDate(y, p2, p1)) {
      return `${y}-${String(p2).padStart(2, '0')}-${String(p1).padStart(2, '0')}`;
    }
    if (p1 <= 12 && isValidCalendarDate(y, p1, p2)) {
      return `${y}-${String(p1).padStart(2, '0')}-${String(p2).padStart(2, '0')}`;
    }
    return null;
  }

  return null;
}

function parseNumber(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).trim().replace(/,/g, '');
  if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'na' || cleaned.toLowerCase() === 'nan' || cleaned.toLowerCase() === 'null') {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseBooleanFlag(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0;
  const s = String(val ?? '').trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y' || s === 'excluded';
}

function normalizeSymbol(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\.NS$/i, '')
    .replace(/\.BO$/i, '')
    .replace(/\s+/g, '');
}

function inferSymbolFromFilename(filename: string): string | null {
  const base = path.basename(filename, path.extname(filename)).trim();
  const cleaned = base
    .replace(/^nse_/i, '')
    .replace(/_historical$/i, '')
    .replace(/_data$/i, '')
    .replace(/\.ns$/i, '');
  if (/^[A-Za-z0-9&-]{2,20}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return null;
}

function findColumnKey(headerMap: Map<string, string>, aliases: string[]): string | undefined {
  for (const alias of aliases) {
    const found = headerMap.get(alias);
    if (found) return found;
  }
  return undefined;
}

function meanAndStd(values: number[]): { mean: number; std: number } {
  const n = values.length;
  if (n === 0) return { mean: 0, std: 0 };
  let sum = 0;
  for (let i = 0; i < n; i++) sum += values[i];
  const mean = sum / n;
  if (n < 2) return { mean, std: 0 };
  let sq = 0;
  for (let i = 0; i < n; i++) {
    const diff = values[i] - mean;
    sq += diff * diff;
  }
  // Sample standard deviation (ddof=1, matching Pandas rolling().std())
  const std = Math.sqrt(sq / (n - 1));
  return { mean, std };
}

interface ParsedInputRow {
  date: string;
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sourceFile: string;
  precomputed: {
    dailyReturn: number | null;
    volumeRatio: number | null;
    rollingVolatility: number | null;
    returnZScore: number | null;
    priceZScore: number | null;
    volumeZScore: number | null;
    priceRangePct: number | null;
    volatilityRatio: number | null;
    corporateActionFlag: boolean;
  };
}

export function ingestCsvSources(
  sources: Array<{ filename: string; content: string }>
): MarketDatasetState {
  if (sources.length === 0) {
    currentState = { ...emptyState };
    return currentState;
  }

  let rawRowsRead = 0;
  let missingValueRowsDropped = 0;
  let invalidRowsDropped = 0;
  let duplicatesDetected = 0;
  const duplicateSamples: Array<{ symbol: string; date: string; sourceFile: string }> = [];
  const validationErrors: string[] = [];
  const dedupeMap = new Map<string, ParsedInputRow>();

  for (const source of sources) {
    let records: Array<Record<string, string>>;
    try {
      records = parse(source.content, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      }) as Array<Record<string, string>>;
    } catch (err) {
      validationErrors.push(
        `Failed to parse CSV "${source.filename}": ${err instanceof Error ? err.message : String(err)}`
      );
      continue;
    }

    if (records.length === 0) {
      validationErrors.push(`File "${source.filename}" contains no data rows.`);
      continue;
    }

    const headerMap = new Map<string, string>();
    for (const rawKey of Object.keys(records[0])) {
      headerMap.set(normalizeHeader(rawKey), rawKey);
    }

    const dateCol = findColumnKey(headerMap, ['date', 'timestamp', 'tradingdate', 'tradedate']);
    const symbolCol = findColumnKey(headerMap, ['symbol', 'ticker', 'scrip', 'stock', 'security']);
    const openCol = findColumnKey(headerMap, ['open', 'openprice']);
    const highCol = findColumnKey(headerMap, ['high', 'highprice']);
    const lowCol = findColumnKey(headerMap, ['low', 'lowprice']);
    const closeCol = findColumnKey(headerMap, ['close', 'closeprice', 'adjclose', 'ltp']);
    const volumeCol = findColumnKey(headerMap, [
      'volume',
      'tottrdqty',
      'totaltradedquantity',
      'qty',
      'sharestraded',
    ]);

    // Optional pre-computed feature columns
    const retCol = findColumnKey(headerMap, ['dailyreturn', 'return', 'ret', 'pctchange']);
    const volRatioCol = findColumnKey(headerMap, ['volumeratio', 'volratio']);
    const rollVolCol = findColumnKey(headerMap, ['rollingvolatility', 'volatility', 'rollvol']);
    const retZCol = findColumnKey(headerMap, ['returnzscore', 'retzscore', 'returnz']);
    const priceZCol = findColumnKey(headerMap, ['pricezscore', 'closezscore', 'pricez']);
    const volZCol = findColumnKey(headerMap, ['volumezscore', 'volzscore', 'volumez']);
    const rangePctCol = findColumnKey(headerMap, ['pricerangepct', 'pricerange', 'rangepct']);
    const volRatio2Col = findColumnKey(headerMap, ['volatilityratio', 'volratio2']);
    const caCol = findColumnKey(headerMap, [
      'corporateaction',
      'corporateactionexcluded',
      'caexcluded',
      'iscooperateaction',
      'iscorporateaction',
    ]);

    const inferredSymbol = !symbolCol ? inferSymbolFromFilename(source.filename) : null;

    if (!dateCol || !closeCol || !volumeCol || (!symbolCol && !inferredSymbol)) {
      validationErrors.push(
        `File "${source.filename}" is missing required columns (need Date, Symbol [or symbol filename], Close, Volume).`
      );
      continue;
    }

    for (let i = 0; i < records.length; i++) {
      rawRowsRead++;
      const row = records[i];
      const dateIso = parseDateToIso(row[dateCol] ?? '');
      const rawSym = symbolCol ? row[symbolCol] ?? '' : inferredSymbol ?? '';
      const symbol = normalizeSymbol(rawSym);

      if (!dateIso || !symbol) {
        invalidRowsDropped++;
        if (validationErrors.length < 15) {
          validationErrors.push(
            `${source.filename} row ${i + 2}: Invalid date or symbol ("${row[dateCol] ?? ''}", "${rawSym}").`
          );
        }
        continue;
      }

      const close = parseNumber(row[closeCol]);
      const volume = parseNumber(row[volumeCol]);
      const open = openCol ? parseNumber(row[openCol]) ?? close : close;
      const high = highCol ? parseNumber(row[highCol]) ?? close : close;
      const low = lowCol ? parseNumber(row[lowCol]) ?? close : close;

      if (close === null || volume === null || open === null || high === null || low === null) {
        missingValueRowsDropped++;
        continue;
      }

      if (close <= 0 || open <= 0 || high <= 0 || low <= 0 || volume < 0) {
        invalidRowsDropped++;
        if (validationErrors.length < 15) {
          validationErrors.push(
            `${source.filename} row ${i + 2} (${symbol} ${dateIso}): Non-positive price or negative volume.`
          );
        }
        continue;
      }

      const key = `${symbol}_${dateIso}`;
      if (dedupeMap.has(key)) {
        duplicatesDetected++;
        if (duplicateSamples.length < 20) {
          duplicateSamples.push({ symbol, date: dateIso, sourceFile: source.filename });
        }
        continue;
      }

      dedupeMap.set(key, {
        date: dateIso,
        symbol,
        open,
        high,
        low,
        close,
        volume,
        sourceFile: source.filename,
        precomputed: {
          dailyReturn: retCol ? parseNumber(row[retCol]) : null,
          volumeRatio: volRatioCol ? parseNumber(row[volRatioCol]) : null,
          rollingVolatility: rollVolCol ? parseNumber(row[rollVolCol]) : null,
          returnZScore: retZCol ? parseNumber(row[retZCol]) : null,
          priceZScore: priceZCol ? parseNumber(row[priceZCol]) : null,
          volumeZScore: volZCol ? parseNumber(row[volZCol]) : null,
          priceRangePct: rangePctCol ? parseNumber(row[rangePctCol]) : null,
          volatilityRatio: volRatio2Col ? parseNumber(row[volRatio2Col]) : null,
          corporateActionFlag: caCol ? parseBooleanFlag(row[caCol]) : false,
        },
      });
    }
  }

  if (dedupeMap.size === 0) {
    currentState = {
      ...emptyState,
      validation: {
        loadedAt: new Date().toISOString(),
        sourceFiles: sources.map((s) => s.filename),
        rawRowsRead,
        validatedObservations: 0,
        completeCaseMlCount: 0,
        securitiesCount: 0,
        symbols: [],
        dateRange: null,
        duplicatesDetected,
        duplicateSamples,
        missingValueRowsDropped,
        invalidRowsDropped,
        validationErrors:
          validationErrors.length > 0
            ? validationErrors
            : ['No valid market observations found in the supplied CSV file(s).'],
        corporateActionsExcluded: CORPORATE_ACTION_EXCLUSIONS.map((c) => ({
          ...c,
          presentInDataset: false,
        })),
      },
    };
    return currentState;
  }

  // Group by symbol and sort chronologically
  const grouped = new Map<string, ParsedInputRow[]>();
  for (const row of dedupeMap.values()) {
    const list = grouped.get(row.symbol);
    if (list) list.push(row);
    else grouped.set(row.symbol, [row]);
  }

  const allObservations: ObservationRecord[] = [];
  const byId = new Map<string, ObservationRecord>();
  const bySymbol = new Map<string, ObservationRecord[]>();

  const SHORT_WINDOW = 20;
  const LONG_VOL_WINDOW = 90;

  const sortedSymbols = Array.from(grouped.keys()).sort();

  for (const symbol of sortedSymbols) {
    const rows = grouped.get(symbol)!;
    rows.sort((a, b) => a.date.localeCompare(b.date));

    const returns: Array<number | null> = new Array(rows.length).fill(null);
    const rollVol20: Array<number | null> = new Array(rows.length).fill(null);

    // Determine whether dataset uses long 90d baseline or short 20d if small dataset (<120 rows)
    const useLongVolWindow = rows.length >= 120;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const dailyRet =
        r.precomputed.dailyReturn !== null
          ? r.precomputed.dailyReturn
          : i > 0
            ? (r.close - rows[i - 1].close) / rows[i - 1].close
            : null;
      returns[i] = dailyRet;
    }

    const symbolObservations: ObservationRecord[] = [];

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const dailyReturn = returns[i];

      const priceRangePct =
        r.precomputed.priceRangePct !== null
          ? r.precomputed.priceRangePct
          : r.close > 0
            ? ((r.high - r.low) / r.close) * 100
            : null;

      // 20-day rolling Price Z-Score & Volume Ratio / Volume Z-Score
      let priceZScore = r.precomputed.priceZScore;
      let volumeRatio = r.precomputed.volumeRatio;
      let volumeZScore = r.precomputed.volumeZScore;

      if (priceZScore === null || volumeRatio === null || volumeZScore === null) {
        if (i >= SHORT_WINDOW - 1) {
          const closeSlice = rows.slice(i - SHORT_WINDOW + 1, i + 1).map((x) => x.close);
          const volSlice = rows.slice(i - SHORT_WINDOW + 1, i + 1).map((x) => x.volume);
          const closeStats = meanAndStd(closeSlice);
          const volStats = meanAndStd(volSlice);

          if (priceZScore === null) {
            priceZScore =
              closeStats.std > 1e-12 ? (r.close - closeStats.mean) / closeStats.std : 0;
          }
          if (volumeRatio === null) {
            volumeRatio = volStats.mean > 0 ? r.volume / volStats.mean : 1;
          }
          if (volumeZScore === null) {
            volumeZScore =
              volStats.std > 1e-12 ? (r.volume - volStats.mean) / volStats.std : 0;
          }
        }
      }

      // 20-day rolling Return Z-Score & Rolling Volatility
      let rollingVolatility = r.precomputed.rollingVolatility;
      let returnZScore = r.precomputed.returnZScore;

      if (i >= SHORT_WINDOW) {
        const retSlice = returns
          .slice(i - SHORT_WINDOW + 1, i + 1)
          .filter((v): v is number => v !== null);
        if (retSlice.length === SHORT_WINDOW) {
          const retStats = meanAndStd(retSlice);
          rollVol20[i] = retStats.std;
          if (rollingVolatility === null) {
            rollingVolatility = retStats.std;
          }
          if (returnZScore === null && dailyReturn !== null) {
            returnZScore =
              retStats.std > 1e-12 ? (dailyReturn - retStats.mean) / retStats.std : 0;
          }
        }
      }

      // Volatility Ratio = 20d Rolling Vol / 90d Rolling Vol (or 20d / expanding if < 120 rows)
      let volatilityRatio = r.precomputed.volatilityRatio;
      if (volatilityRatio === null && rollingVolatility !== null) {
        if (useLongVolWindow) {
          if (i >= LONG_VOL_WINDOW) {
            const longRetSlice = returns
              .slice(i - LONG_VOL_WINDOW + 1, i + 1)
              .filter((v): v is number => v !== null);
            if (longRetSlice.length === LONG_VOL_WINDOW) {
              const longStats = meanAndStd(longRetSlice);
              volatilityRatio = longStats.std > 1e-12 ? rollingVolatility / longStats.std : 1;
            }
          }
        } else if (i >= SHORT_WINDOW) {
          const expRetSlice = returns
            .slice(1, i + 1)
            .filter((v): v is number => v !== null);
          if (expRetSlice.length >= SHORT_WINDOW) {
            const expStats = meanAndStd(expRetSlice);
            volatilityRatio = expStats.std > 1e-12 ? rollingVolatility / expStats.std : 1;
          }
        }
      }

      // Corporate Action Exclusion check
      const knownCA = CORPORATE_ACTION_EXCLUSIONS.find(
        (ca) => ca.symbol === symbol && ca.date === r.date
      );
      const corporateActionExcluded = Boolean(knownCA) || r.precomputed.corporateActionFlag;
      const corporateActionReason = knownCA
        ? knownCA.reason
        : r.precomputed.corporateActionFlag
          ? `Corporate Action Exclusion flagged in source dataset (${symbol} ${r.date})`
          : null;

      // Complete-case check across all 8 ML features
      const hasAllFeatures =
        dailyReturn !== null &&
        volumeRatio !== null &&
        rollingVolatility !== null &&
        returnZScore !== null &&
        priceZScore !== null &&
        volumeZScore !== null &&
        priceRangePct !== null &&
        volatilityRatio !== null;

      let eligibility: EligibilityStatus = 'Warm-up / Incomplete';
      if (corporateActionExcluded) {
        eligibility = 'Corporate Action Excluded';
      } else if (hasAllFeatures) {
        eligibility = 'Eligible';
      }

      // Rule-Based Engine (strictly deterministic, excluded if corporate action or incomplete)
      const priceAnomalyFlag =
        !corporateActionExcluded &&
        returnZScore !== null &&
        Math.abs(returnZScore) >= 3.0;
      const volumeAnomalyFlag =
        !corporateActionExcluded && volumeZScore !== null && volumeZScore >= 3.0;

      const ruleFlags: string[] = [];
      if (priceAnomalyFlag) ruleFlags.push('|Return Z-Score| >= 3');
      if (volumeAnomalyFlag) ruleFlags.push('Volume Z-Score >= 3');
      if (corporateActionExcluded) ruleFlags.push('Corporate Action Excluded');

      let alertTier: AlertTier = 'Normal';
      if (corporateActionExcluded) {
        alertTier = 'Corporate Action';
      } else if (priceAnomalyFlag && volumeAnomalyFlag) {
        alertTier = 'High Priority';
      } else if (priceAnomalyFlag || volumeAnomalyFlag) {
        alertTier = 'Watch';
      }

      const round6 = (v: number | null) =>
        v === null ? null : Number(v.toFixed(6));

      const obs: ObservationRecord = {
        id: `${symbol}_${r.date}`,
        date: r.date,
        symbol,
        open: Number(r.open.toFixed(2)),
        high: Number(r.high.toFixed(2)),
        low: Number(r.low.toFixed(2)),
        close: Number(r.close.toFixed(2)),
        volume: Math.round(r.volume),
        dailyReturn: round6(dailyReturn),
        volumeRatio: round6(volumeRatio),
        rollingVolatility: round6(rollingVolatility),
        returnZScore: round6(returnZScore),
        priceZScore: round6(priceZScore),
        volumeZScore: round6(volumeZScore),
        priceRangePct: round6(priceRangePct),
        volatilityRatio: round6(volatilityRatio),
        priceAnomalyFlag,
        volumeAnomalyFlag,
        ruleFlags,
        alertTier,
        corporateActionExcluded,
        corporateActionReason,
        eligibility,
        mlOutput: corporateActionExcluded || !hasAllFeatures ? 'Excluded' : 'Normal',
        mlAnomalyScore: null,
        mlDecisionScore: null,
        mlPercentile: null,
      };

      symbolObservations.push(obs);
      allObservations.push(obs);
      byId.set(obs.id, obs);
    }

    bySymbol.set(symbol, symbolObservations);
  }

  // Isolation Forest on strictly eligible complete-case observations
  // Input features: Daily Return, Volume Ratio, Rolling Volatility, Return Z-Score,
  // Price Z-Score, Volume Z-Score, Price Range %, Volatility Ratio
  // NEVER use alertTier, ruleFlags, or anomaly flags as ML input features!
  const eligibleObs = allObservations.filter((o) => o.eligibility === 'Eligible');
  const featureMatrix = eligibleObs.map((o) => [
    o.dailyReturn!,
    o.volumeRatio!,
    o.rollingVolatility!,
    o.returnZScore!,
    o.priceZScore!,
    o.volumeZScore!,
    o.priceRangePct!,
    o.volatilityRatio!,
  ]);

  const ifResult = runIsolationForest(featureMatrix, {
    nEstimators: 300,
    contamination: 0.02,
    randomState: 42,
  });

  let mlAnomalyCount = 0;
  let mlNormalCount = 0;
  for (let i = 0; i < eligibleObs.length; i++) {
    const obs = eligibleObs[i];
    const pred: MlOutput = ifResult.predictions[i];
    obs.mlOutput = pred;
    obs.mlAnomalyScore = ifResult.anomalyScores[i];
    obs.mlDecisionScore = ifResult.decisionScores[i];
    obs.mlPercentile = ifResult.percentiles[i];
    if (pred === 'Anomaly') mlAnomalyCount++;
    else mlNormalCount++;
  }

  // Sort global list newest-first by date, then symbol for default viewing
  allObservations.sort((a, b) => {
    const d = b.date.localeCompare(a.date);
    return d !== 0 ? d : a.symbol.localeCompare(b.symbol);
  });

  // Compute tier breakdown dynamically
  const tierBreakdown: TierBreakdown = {
    normal: 0,
    watch: 0,
    highPriority: 0,
    corporateAction: 0,
  };
  for (const obs of allObservations) {
    if (obs.alertTier === 'Normal') tierBreakdown.normal++;
    else if (obs.alertTier === 'Watch') tierBreakdown.watch++;
    else if (obs.alertTier === 'High Priority') tierBreakdown.highPriority++;
    else if (obs.alertTier === 'Corporate Action') tierBreakdown.corporateAction++;
  }

  // Build per-security summaries dynamically
  const securities: SecuritySummary[] = sortedSymbols.map((symbol) => {
    const list = bySymbol.get(symbol)!; // already chronological ascending
    const first = list[0];
    const last = list[list.length - 1];
    const periodReturnPct =
      first.close > 0 ? Number((((last.close - first.close) / first.close) * 100).toFixed(2)) : null;

    const validReturns = list
      .filter((o) => !o.corporateActionExcluded && o.dailyReturn !== null)
      .map((o) => o.dailyReturn!);
    const retStats = meanAndStd(validReturns);

    let normalCount = 0;
    let watchCount = 0;
    let highPriorityCount = 0;
    let corporateActionCount = 0;
    let mlSymAnomalyCount = 0;
    let completeCaseCount = 0;

    for (const o of list) {
      if (o.eligibility === 'Eligible') completeCaseCount++;
      if (o.alertTier === 'Normal') normalCount++;
      else if (o.alertTier === 'Watch') watchCount++;
      else if (o.alertTier === 'High Priority') highPriorityCount++;
      else if (o.alertTier === 'Corporate Action') corporateActionCount++;
      if (o.mlOutput === 'Anomaly') mlSymAnomalyCount++;
    }

    return {
      symbol,
      observations: list.length,
      completeCaseCount,
      firstDate: first.date,
      lastDate: last.date,
      firstClose: first.close,
      latestClose: last.close,
      periodReturnPct,
      meanDailyReturnPct:
        validReturns.length > 0 ? Number((retStats.mean * 100).toFixed(4)) : null,
      annualizedVolatilityPct:
        validReturns.length > 1
          ? Number((retStats.std * Math.sqrt(252) * 100).toFixed(2))
          : null,
      latestVolume: last.volume,
      normalCount,
      watchCount,
      highPriorityCount,
      corporateActionCount,
      mlAnomalyCount: mlSymAnomalyCount,
    };
  });

  // Global date range
  let minDate = allObservations[0].date;
  let maxDate = allObservations[0].date;
  for (const o of allObservations) {
    if (o.date < minDate) minDate = o.date;
    if (o.date > maxDate) maxDate = o.date;
  }

  const mlStats: MlStats = {
    model: 'Isolation Forest',
    nEstimators: 300,
    contamination: 0.02,
    randomState: 42,
    featuresUsed: ML_FEATURE_NAMES.map((f) => f.label),
    completeCaseCount: eligibleObs.length,
    anomalyCount: mlAnomalyCount,
    normalCount: mlNormalCount,
    excludedCount: allObservations.length - eligibleObs.length,
    anomalyRatePct:
      eligibleObs.length > 0
        ? Number(((mlAnomalyCount / eligibleObs.length) * 100).toFixed(2))
        : 0,
    decisionThreshold: ifResult.threshold,
  };

  const validation: ValidationReport = {
    loadedAt: new Date().toISOString(),
    sourceFiles: sources.map((s) => s.filename),
    rawRowsRead,
    validatedObservations: allObservations.length,
    completeCaseMlCount: eligibleObs.length,
    securitiesCount: securities.length,
    symbols: sortedSymbols,
    dateRange: { start: minDate, end: maxDate },
    duplicatesDetected,
    duplicateSamples,
    missingValueRowsDropped,
    invalidRowsDropped,
    validationErrors,
    corporateActionsExcluded: CORPORATE_ACTION_EXCLUSIONS.map((ca) => ({
      ...ca,
      presentInDataset: byId.has(`${ca.symbol}_${ca.date}`),
    })),
  };

  currentState = {
    loaded: true,
    observations: allObservations,
    byId,
    bySymbol,
    validation,
    tierBreakdown,
    mlStats,
    securities,
  };

  return currentState;
}

export function scanLocalDataDirectory(): MarketDatasetState {
  const candidateDirs = [UPLOAD_DIR, DATA_DIR];
  const sources: Array<{ filename: string; content: string }> = [];
  const seenNames = new Set<string>();

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.toLowerCase().endsWith('.csv')) {
        const fullPath = path.resolve(dir, entry.name);
        if (!fullPath.startsWith(dir + path.sep)) continue;
        if (seenNames.has(entry.name)) continue;
        seenNames.add(entry.name);
        sources.push({
          filename: entry.name,
          content: fs.readFileSync(fullPath, 'utf-8'),
        });
      }
    }
    // If uploads has CSVs, prioritize uploads so newly uploaded datasets aren't mixed with old root files
    if (dir === UPLOAD_DIR && sources.length > 0) {
      break;
    }
  }

  return ingestCsvSources(sources);
}

export function clearDataset(): void {
  if (fs.existsSync(UPLOAD_DIR)) {
    for (const file of fs.readdirSync(UPLOAD_DIR)) {
      if (file.toLowerCase().endsWith('.csv')) {
        const target = path.resolve(UPLOAD_DIR, file);
        if (target.startsWith(UPLOAD_DIR + path.sep)) {
          fs.unlinkSync(target);
        }
      }
    }
  }
  currentState = { ...emptyState };
}
