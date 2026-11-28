import { useEffect, useState } from 'react';
import { ArrowLeft, BookmarkCheck, CheckCircle2, XCircle } from 'lucide-react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DatasetOverviewResponse,
  EvidenceDetailResponse,
  InvestigationStatus,
  ObservationRecord,
} from '../types/market';
import { AlertTierTag, EligibilityTag, InvestigationStatusTag, MlOutputTag } from './StatusBadge';

interface EvidenceDetailProps {
  observationId: string | null;
  overview: DatasetOverviewResponse;
  isDark: boolean;
  onSelectObservation: (id: string) => void;
  onBackToRegister: () => void;
  onInvestigationCreated: () => void;
}

const INVESTIGATION_STATUSES: InvestigationStatus[] = [
  'Open',
  'In Review',
  'Escalated',
  'Closed - False Positive',
  'Closed - Confirmed',
];

export function EvidenceDetail({
  observationId,
  overview,
  isDark,
  onSelectObservation,
  onBackToRegister,
  onInvestigationCreated,
}: EvidenceDetailProps) {
  const [detail, setDetail] = useState<EvidenceDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quickList, setQuickList] = useState<ObservationRecord[]>([]);

  // Investigation creation state
  const [status, setStatus] = useState<InvestigationStatus>('Open');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  // Load recent flagged observations for quick picker if user opens Evidence Detail directly
  useEffect(() => {
    fetch('/api/observations?onlyAlerts=true&pageSize=30&sortBy=date&sortDir=desc')
      .then((r) => r.json())
      .then((json) => {
        const items = (json.items ?? []) as ObservationRecord[];
        setQuickList(items);
        if (!observationId && items.length > 0) {
          onSelectObservation(items[0].id);
        }
      })
      .catch(() => {});
  }, [observationId, onSelectObservation]);

  useEffect(() => {
    if (!observationId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSaveMessage(null);

    fetch(`/api/evidence/${encodeURIComponent(observationId)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Failed to load evidence detail');
        return json as EvidenceDetailResponse;
      })
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Error loading evidence');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [observationId]);

  const handleSaveInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    setSaveMessage(null);

    try {
      const res = await fetch('/api/investigations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          observationId: detail.observation.id,
          status,
          analystNotes: notes,
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error ?? 'Failed to save investigation');
      }
      const created = await res.json();
      setDetail((prev) =>
        prev ? { ...prev, investigations: [created, ...prev.investigations] } : prev
      );
      setNotes('');
      setSaveMessage('Observation saved to SQLite investigations log.');
      onInvestigationCreated();
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  if (!observationId && quickList.length === 0 && !loading) {
    return (
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-8 text-center">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Select an observation from Surveillance or Alert Register to inspect its evidence record.
        </p>
        <button
          type="button"
          onClick={onBackToRegister}
          className="mt-4 px-4 py-2 rounded-md text-xs font-medium bg-emerald-600 text-white hover:bg-emerald-700"
        >
          Go to Alert Register
        </button>
      </div>
    );
  }

  if (loading || !detail) {
    return (
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-10 text-center text-xs text-zinc-500">
        {error ?? 'Loading evidence record...'}
      </div>
    );
  }

  const { observation: obs, contextWindow, ruleExplanation, mlExplanation, investigations } = detail;
  const gridStroke = isDark ? '#1F242D' : '#E4E4E7';
  const tickFill = isDark ? '#9CA3AF' : '#52525B';

  return (
    <div className="space-y-6">
      {/* Top Action & Quick Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBackToRegister}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Alert Register
          </button>
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                {obs.symbol} · {obs.date}
              </h2>
              <AlertTierTag tier={obs.alertTier} />
              <MlOutputTag output={obs.mlOutput} />
            </div>
            <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Observation ID: <span className="font-mono">{obs.id}</span> ·{' '}
              <EligibilityTag status={obs.eligibility} />
            </div>
          </div>
        </div>

        {quickList.length > 0 && (
          <select
            aria-label="Jump to flagged observation"
            value={obs.id}
            onChange={(e) => onSelectObservation(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100"
          >
            {!quickList.some((q) => q.id === obs.id) && (
              <option value={obs.id}>
                {obs.symbol} · {obs.date} ({obs.alertTier})
              </option>
            )}
            {quickList.map((q) => (
              <option key={q.id} value={q.id}>
                {q.symbol} · {q.date} ({q.alertTier})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Exact Underlying Observation OHLCV */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Underlying Historical Observation (OHLCV)
        </h3>
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-4 text-xs">
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Date</div>
            <div className="mt-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {obs.date}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Symbol</div>
            <div className="mt-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {obs.symbol}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Open</div>
            <div className="mt-1 font-mono text-zinc-900 dark:text-zinc-100">
              ₹{obs.open.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">High</div>
            <div className="mt-1 font-mono text-zinc-900 dark:text-zinc-100">
              ₹{obs.high.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Low</div>
            <div className="mt-1 font-mono text-zinc-900 dark:text-zinc-100">
              ₹{obs.low.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Close</div>
            <div className="mt-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              ₹{obs.close.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
            </div>
          </div>
          <div>
            <div className="text-zinc-500 dark:text-zinc-400">Volume</div>
            <div className="mt-1 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
              {obs.volume.toLocaleString()}
            </div>
          </div>
        </div>
      </div>

      {/* Rule Engine vs. Isolation Forest (Strictly Separated Panels) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Rule-Based Engine */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Rule-Based Engine Evaluation
              </h3>
              <AlertTierTag tier={obs.alertTier} />
            </div>

            <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              {ruleExplanation.summary}
            </p>

            <div className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-zinc-800/80">
                <div className="flex items-center gap-2">
                  {ruleExplanation.priceConditionMet ? (
                    <CheckCircle2 className="w-4 h-4 text-rose-500" />
                  ) : (
                    <XCircle className="w-4 h-4 text-zinc-400" />
                  )}
                  <span className="text-zinc-700 dark:text-zinc-300">
                    Price Anomaly Rule (|Return Z-Score| ≥ 3.0)
                  </span>
                </div>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {ruleExplanation.absReturnZScore !== null
                    ? `${ruleExplanation.absReturnZScore.toFixed(3)}σ`
                    : 'N/A'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-zinc-100 dark:border-zinc-800/80">
                <div className="flex items-center gap-2">
                  {ruleExplanation.volumeConditionMet ? (
                    <CheckCircle2 className="w-4 h-4 text-amber-500" />
                  ) : (
                    <XCircle className="w-4 h-4 text-zinc-400" />
                  )}
                  <span className="text-zinc-700 dark:text-zinc-300">
                    Volume Anomaly Rule (Volume Z-Score ≥ 3.0)
                  </span>
                </div>
                <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                  {ruleExplanation.volumeZScore !== null
                    ? `${ruleExplanation.volumeZScore.toFixed(3)}σ`
                    : 'N/A'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2">
                <span className="text-zinc-700 dark:text-zinc-300">Corporate Action Exclusion</span>
                <span className="font-mono text-zinc-900 dark:text-zinc-100">
                  {obs.corporateActionExcluded ? 'Excluded' : 'None'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
            Both conditions together → High Priority · Single condition → Watch · Neither → Normal
          </div>
        </div>

        {/* Isolation Forest ML Output */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Isolation Forest ML Output (Independent)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {mlExplanation.nEstimators} trees · {(mlExplanation.contamination * 100).toFixed(0)}% contamination · random_state={mlExplanation.randomState}
              </p>
            </div>
            <MlOutputTag output={mlExplanation.output} />
          </div>

          <p className="mt-3 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
            {mlExplanation.note}
          </p>

          <div className="mt-4 grid grid-cols-3 gap-3 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] p-3 text-xs font-mono">
            <div>
              <div className="font-sans text-zinc-500 dark:text-zinc-400">Anomaly Score</div>
              <div className="mt-0.5 font-semibold text-zinc-900 dark:text-zinc-100">
                {mlExplanation.anomalyScore !== null
                  ? mlExplanation.anomalyScore.toFixed(4)
                  : 'Excluded'}
              </div>
            </div>
            <div>
              <div className="font-sans text-zinc-500 dark:text-zinc-400">Decision Score</div>
              <div className="mt-0.5 font-semibold text-zinc-900 dark:text-zinc-100">
                {mlExplanation.decisionScore !== null
                  ? mlExplanation.decisionScore.toFixed(4)
                  : 'Excluded'}
              </div>
            </div>
            <div>
              <div className="font-sans text-zinc-500 dark:text-zinc-400">Percentile Rank</div>
              <div className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
                {mlExplanation.percentile !== null
                  ? `${mlExplanation.percentile.toFixed(1)}th`
                  : 'Excluded'}
              </div>
            </div>
          </div>

          <div className="mt-4">
            <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2">
              8 Financial Input Features (No Rule/Alert Labels Used)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              {mlExplanation.features.map((f) => (
                <div
                  key={f.key}
                  className="rounded border border-zinc-200 dark:border-zinc-800 px-2.5 py-2"
                >
                  <div className="text-zinc-500 dark:text-zinc-400 truncate">{f.name}</div>
                  <div className="mt-0.5 font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {f.value !== null
                      ? f.key === 'dailyReturn' || f.key === 'rollingVolatility'
                        ? `${(f.value * 100).toFixed(2)}%`
                        : f.key === 'priceRangePct'
                          ? `${f.value.toFixed(2)}%`
                          : f.value.toFixed(3)
                      : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ±15 Trading Day Context Window Chart */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Historical Price Context (±15 Trading Sessions)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Surrounding closing price trajectory centered on {obs.date}
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
            {contextWindow.length} sessions shown
          </span>
        </div>
        <div className="mt-4 h-[250px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={contextWindow} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: tickFill, fontSize: 10, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: gridStroke }}
                tickLine={false}
              />
              <YAxis
                domain={['auto', 'auto']}
                tick={{ fill: tickFill, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={66}
                tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0B0D11' : '#FFFFFF',
                  borderColor: isDark ? '#27272A' : '#E4E4E7',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <ReferenceLine
                x={obs.date}
                stroke="#F59E0B"
                strokeDasharray="4 4"
                label={{ value: obs.date, fill: '#F59E0B', fontSize: 10, position: 'top' }}
              />
              <Line
                type="monotone"
                dataKey="close"
                stroke="#10B981"
                strokeWidth={2}
                dot={{ r: 3, fill: '#10B981' }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Save to Analyst Investigations (SQLite) */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Analyst Investigation Record
        </h3>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Save this observation to the SQLite investigation ledger with review status and notes. Original market data remains unmodified.
        </p>

        <form onSubmit={handleSaveInvestigation} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="inv-status"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Investigation Status
              </label>
              <select
                id="inv-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as InvestigationStatus)}
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
              >
                {INVESTIGATION_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="inv-notes"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1"
              >
                Analyst Notes
              </label>
              <input
                id="inv-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Document corporate announcements, sector catalysts, or review rationale..."
                className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Observation to Investigations'}
            </button>
            {saveMessage && (
              <span className="text-xs text-emerald-600 dark:text-emerald-400">{saveMessage}</span>
            )}
          </div>
        </form>

        {investigations.length > 0 && (
          <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Existing Records for {obs.id} ({investigations.length})
            </div>
            {investigations.map((inv) => (
              <div
                key={inv.id}
                className="rounded border border-zinc-200 dark:border-zinc-800 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <InvestigationStatusTag status={inv.status} />
                    <span className="font-mono text-zinc-500">
                      Updated {inv.updatedAt.slice(0, 10)}
                    </span>
                  </div>
                  <div className="text-zinc-700 dark:text-zinc-300">
                    {inv.analystNotes || 'No analyst notes recorded.'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
