export type AlertTier = 'Normal' | 'Watch' | 'High Priority' | 'Corporate Action';
export type MlOutput = 'Normal' | 'Anomaly' | 'Excluded';
export type EligibilityStatus = 'Eligible' | 'Corporate Action Excluded' | 'Warm-up / Incomplete';

export type InvestigationStatus =
  | 'Open'
  | 'In Review'
  | 'Escalated'
  | 'Closed - False Positive'
  | 'Closed - Confirmed';

export interface ObservationRecord {
  id: string; // `${symbol}_${date}`
  date: string; // YYYY-MM-DD
  symbol: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;

  // Financial features
  dailyReturn: number | null;
  volumeRatio: number | null;
  rollingVolatility: number | null;
  returnZScore: number | null;
  priceZScore: number | null;
  volumeZScore: number | null;
  priceRangePct: number | null;
  volatilityRatio: number | null;

  // Rule-based engine (kept strictly separate from ML)
  priceAnomalyFlag: boolean;
  volumeAnomalyFlag: boolean;
  ruleFlags: string[];
  alertTier: AlertTier;

  // Corporate action & eligibility
  corporateActionExcluded: boolean;
  corporateActionReason: string | null;
  eligibility: EligibilityStatus;

  // Isolation Forest ML output (unsupervised, no rule/tier inputs)
  mlOutput: MlOutput;
  mlAnomalyScore: number | null; // 0..1 where higher = more anomalous
  mlDecisionScore: number | null; // sklearn-style decision_function (< 0 => Anomaly)
  mlPercentile: number | null; // 0..100
}

export interface ValidationReport {
  loadedAt: string;
  sourceFiles: string[];
  rawRowsRead: number;
  validatedObservations: number;
  completeCaseMlCount: number;
  securitiesCount: number;
  symbols: string[];
  dateRange: {
    start: string;
    end: string;
  } | null;
  duplicatesDetected: number;
  duplicateSamples: Array<{ symbol: string; date: string; sourceFile: string }>;
  missingValueRowsDropped: number;
  invalidRowsDropped: number;
  validationErrors: string[];
  corporateActionsExcluded: Array<{
    symbol: string;
    date: string;
    reason: string;
    presentInDataset: boolean;
  }>;
}

export interface TierBreakdown {
  normal: number;
  watch: number;
  highPriority: number;
  corporateAction: number;
}

export interface MlStats {
  model: string;
  nEstimators: number;
  contamination: number;
  randomState: number;
  featuresUsed: string[];
  completeCaseCount: number;
  anomalyCount: number;
  normalCount: number;
  excludedCount: number;
  anomalyRatePct: number;
  decisionThreshold: number | null;
}

export interface SecuritySummary {
  symbol: string;
  observations: number;
  completeCaseCount: number;
  firstDate: string;
  lastDate: string;
  firstClose: number;
  latestClose: number;
  periodReturnPct: number | null;
  meanDailyReturnPct: number | null;
  annualizedVolatilityPct: number | null;
  latestVolume: number;
  normalCount: number;
  watchCount: number;
  highPriorityCount: number;
  corporateActionCount: number;
  mlAnomalyCount: number;
}

export interface DatasetOverviewResponse {
  loaded: boolean;
  validation: ValidationReport | null;
  totalObservations: number;
  securitiesCount: number;
  tierBreakdown: TierBreakdown;
  mlStats: MlStats;
  securities: SecuritySummary[];
}

export interface ObservationsPageResponse {
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  items: ObservationRecord[];
}

export interface EvidenceDetailResponse {
  observation: ObservationRecord;
  contextWindow: ObservationRecord[];
  ruleExplanation: {
    priceConditionMet: boolean;
    priceThreshold: number;
    absReturnZScore: number | null;
    volumeConditionMet: boolean;
    volumeThreshold: number;
    volumeZScore: number | null;
    summary: string;
  };
  mlExplanation: {
    model: string;
    nEstimators: number;
    contamination: number;
    randomState: number;
    features: Array<{ name: string; key: string; value: number | null }>;
    output: MlOutput;
    anomalyScore: number | null;
    decisionScore: number | null;
    percentile: number | null;
    note: string;
  };
  investigations: InvestigationRecord[];
}

export interface InvestigationRecord {
  id: number;
  observationId: string;
  symbol: string;
  observationDate: string;
  alertTier: AlertTier;
  mlOutput: MlOutput;
  closePrice: number;
  dailyReturn: number | null;
  status: InvestigationStatus;
  analystNotes: string;
  createdAt: string;
  updatedAt: string;
}
