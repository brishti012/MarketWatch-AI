import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DatasetOverviewResponse, ObservationRecord } from '../types/market';
import { AlertTierTag, MlOutputTag } from './StatusBadge';

type DateRangePreset = '1M' | '3M' | '6M' | '1Y' | '2Y' | 'MAX' | 'CUSTOM';

interface MarketOverviewProps {
  overview: DatasetOverviewResponse;
  isDark: boolean;
  onSelectObservation: (id: string) => void;
  onNavigateTab: (tab: 'surveillance' | 'alerts' | 'securities') => void;
}

interface ChartPoint extends ObservationRecord {
  watchPrice: number | null;
  highPriorityPrice: number | null;
  corporateActionPrice: number | null;
  mlAnomalyPrice: number | null;
}

export function MarketOverview({
  overview,
  isDark,
  onSelectObservation,
  onNavigateTab,
}: MarketOverviewProps) {
  const symbols = overview.securities.map((s) => s.symbol);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(symbols[0] ?? '');
  const [range, setRange] = useState<DateRangePreset>('MAX');
  const [customStart, setCustomStart] = useState<string>(
    overview.validation?.dateRange?.start ?? ''
  );
  const [customEnd, setCustomEnd] = useState<string>(overview.validation?.dateRange?.end ?? '');
  const [series, setSeries] = useState<ObservationRecord[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);

  useEffect(() => {
    if (symbols.length > 0 && !symbols.includes(selectedSymbol)) {
      setSelectedSymbol(symbols[0]);
    }
  }, [symbols, selectedSymbol]);

  useEffect(() => {
    if (!selectedSymbol) return;
    let cancelled = false;
    setLoadingChart(true);
    setChartError(null);

    const params = new URLSearchParams({ range });
    if (range === 'CUSTOM') {
      if (customStart) params.set('startDate', customStart);
      if (customEnd) params.set('endDate', customEnd);
    }

    fetch(`/api/charts/security/${encodeURIComponent(selectedSymbol)}?${params.toString()}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? 'Failed to load chart series');
        return data.series as ObservationRecord[];
      })
      .then((rows) => {
        if (!cancelled) setSeries(rows);
      })
      .catch((err) => {
        if (!cancelled) setChartError(err instanceof Error ? err.message : 'Chart fetch error');
      })
      .finally(() => {
        if (!cancelled) setLoadingChart(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSymbol, range, customStart, customEnd]);

  const chartData: ChartPoint[] = useMemo(
    () =>
      series.map((o) => ({
        ...o,
        watchPrice: o.alertTier === 'Watch' ? o.close : null,
        highPriorityPrice: o.alertTier === 'High Priority' ? o.close : null,
        corporateActionPrice: o.alertTier === 'Corporate Action' ? o.close : null,
        mlAnomalyPrice: o.mlOutput === 'Anomaly' ? o.close : null,
      })),
    [series]
  );

  const selectedSecSummary = overview.securities.find((s) => s.symbol === selectedSymbol);

  const perSecurityChartData = useMemo(
    () =>
      overview.securities.map((s) => ({
        symbol: s.symbol,
        Watch: s.watchCount,
        'High Priority': s.highPriorityCount,
        'Corporate Action': s.corporateActionCount,
        'ML Anomaly': s.mlAnomalyCount,
      })),
    [overview.securities]
  );

  const flaggedInWindow = useMemo(
    () =>
      series
        .filter((o) => o.alertTier !== 'Normal' || o.mlOutput === 'Anomaly')
        .slice(-8)
        .reverse(),
    [series]
  );

  const gridStroke = isDark ? '#1F242D' : '#E4E4E7';
  const tickFill = isDark ? '#9CA3AF' : '#52525B';

  const { tierBreakdown, mlStats } = overview;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Validated Observations
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
              {overview.totalObservations.toLocaleString()}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              {overview.securitiesCount} securities
            </span>
          </div>
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400 font-mono">
            {overview.validation?.dateRange
              ? `${overview.validation.dateRange.start} – ${overview.validation.dateRange.end}`
              : 'Historical span'}
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Rule-Based Alert Distribution
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-rose-600 dark:text-rose-400">
              {tierBreakdown.highPriority.toLocaleString()}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">High Priority</span>
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs text-zinc-600 dark:text-zinc-400 font-mono">
            <span>Watch: {tierBreakdown.watch.toLocaleString()}</span>
            <span aria-hidden="true">·</span>
            <span>Normal: {tierBreakdown.normal.toLocaleString()}</span>
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Isolation Forest ML Dataset
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-emerald-600 dark:text-emerald-400">
              {mlStats.anomalyCount.toLocaleString()}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              {mlStats.anomalyRatePct.toFixed(2)}% of {mlStats.completeCaseCount.toLocaleString()}
            </span>
          </div>
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            300 trees · 2% contamination · seed 42
          </div>
        </div>

        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Corporate-Action Exclusions
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-sky-600 dark:text-sky-400">
              {tierBreakdown.corporateAction.toLocaleString()}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">Excluded events</span>
          </div>
          <div className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            RELIANCE (2024-10-28) · HDFCBANK (2025-08-26)
          </div>
        </div>
      </div>

      {/* Main Closing-Price Surveillance Chart */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                Historical Closing Price &amp; Anomaly Markers
              </h2>
              {selectedSecSummary && (
                <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  Latest: ₹{selectedSecSummary.latestClose.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ·{' '}
                  {selectedSecSummary.observations} obs
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Select a security and timeframe. Click any flagged session in the list below to inspect its evidence record.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Security Selector */}
            <label className="sr-only" htmlFor="overview-security-select">
              Select Security
            </label>
            <select
              id="overview-security-select"
              value={selectedSymbol}
              onChange={(e) => setSelectedSymbol(e.target.value)}
              className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] px-3 py-1.5 text-xs font-mono font-medium text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              {symbols.map((sym) => (
                <option key={sym} value={sym}>
                  {sym}
                </option>
              ))}
            </select>

            {/* Date Range Filter Tabs */}
            <div className="flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#0B0D11] p-0.5">
              {(['1M', '3M', '6M', '1Y', '2Y', 'MAX', 'CUSTOM'] as DateRangePreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setRange(preset)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                    range === preset
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
        </div>

        {range === 'CUSTOM' && (
          <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <span>From</span>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1 font-mono text-zinc-900 dark:text-zinc-100"
              />
            </label>
            <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
              <span>To</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] px-2.5 py-1 font-mono text-zinc-900 dark:text-zinc-100"
              />
            </label>
          </div>
        )}

        {/* Legend */}
        <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-zinc-600 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-emerald-500 inline-block" /> Closing Price (₹)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-rose-500 rounded-xs inline-block" /> Rule: High Priority
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-amber-500 rounded-xs inline-block" /> Rule: Watch
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 bg-sky-500 rounded-xs inline-block" /> Corporate Action
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 border-2 border-emerald-400 rounded-xs inline-block" /> ML: Isolation Forest Anomaly
          </span>
        </div>

        <div className="mt-4 h-[340px] w-full">
          {chartError ? (
            <div className="h-full flex items-center justify-center text-xs text-rose-500">
              {chartError}
            </div>
          ) : loadingChart ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
              Loading historical series...
            </div>
          ) : chartData.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-zinc-500 dark:text-zinc-400">
              No observations found within the selected date range.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="priceGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: tickFill, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  minTickGap={42}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tick={{ fill: tickFill, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={68}
                  tickFormatter={(v: number) => `₹${v.toLocaleString('en-IN')}`}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const p = payload[0].payload as ChartPoint;
                    return (
                      <div className="rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] p-3 text-xs shadow-lg">
                        <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                          {p.symbol} · {p.date}
                        </div>
                        <div className="mt-1.5 space-y-1 font-mono text-zinc-600 dark:text-zinc-300">
                          <div>Close: ₹{p.close.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                          <div>
                            Return:{' '}
                            {p.dailyReturn !== null
                              ? `${(p.dailyReturn * 100).toFixed(2)}%`
                              : 'N/A'}
                          </div>
                          <div>
                            Vol Ratio: {p.volumeRatio !== null ? `${p.volumeRatio.toFixed(2)}x` : 'N/A'}
                          </div>
                          <div>Rule Tier: {p.alertTier}</div>
                          <div>ML Output: {p.mlOutput}</div>
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="close"
                  stroke="#10B981"
                  strokeWidth={1.75}
                  fill="url(#priceGradient)"
                  isAnimationActive={false}
                />
                <Scatter dataKey="watchPrice" fill="#F59E0B" isAnimationActive={false} />
                <Scatter dataKey="highPriorityPrice" fill="#EF4444" isAnimationActive={false} />
                <Scatter dataKey="corporateActionPrice" fill="#0EA5E9" isAnimationActive={false} />
                <Scatter
                  dataKey="mlAnomalyPrice"
                  fill="#10B981"
                  stroke="#FFFFFF"
                  strokeWidth={1.5}
                  isAnimationActive={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Bottom 2-column grid: Cross-security distribution + Recent Flagged in Selected Security */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Rule Alerts vs. Isolation Forest Anomalies by Security
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Rule-based triggers and unsupervised ML outputs remain independently computed.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('securities')}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              View All Securities
            </button>
          </div>

          <div className="mt-4 h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={perSecurityChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                <XAxis
                  dataKey="symbol"
                  tick={{ fill: tickFill, fontSize: 10, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: gridStroke }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: tickFill, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0B0D11' : '#FFFFFF',
                    borderColor: isDark ? '#27272A' : '#E4E4E7',
                    fontSize: '12px',
                    fontFamily: 'JetBrains Mono',
                  }}
                />
                <Bar dataKey="Watch" fill="#F59E0B" radius={[2, 2, 0, 0]} />
                <Bar dataKey="High Priority" fill="#EF4444" radius={[2, 2, 0, 0]} />
                <Bar dataKey="ML Anomaly" fill="#10B981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Flagged Sessions · {selectedSymbol}
              </h3>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Most recent rule or ML flagged dates in active range
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('alerts')}
              className="text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline whitespace-nowrap shrink-0"
            >
              Open Register
            </button>
          </div>

          <div className="mt-3 flex-1 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-800">
            {flaggedInWindow.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 dark:text-zinc-400">
                No Watch, High Priority, Corporate Action, or ML Anomaly flags in this timeframe.
              </div>
            ) : (
              flaggedInWindow.map((obs) => (
                <button
                  key={obs.id}
                  type="button"
                  onClick={() => onSelectObservation(obs.id)}
                  className="w-full py-2.5 px-2 text-left flex items-center justify-between gap-3 hover:bg-zinc-50 dark:hover:bg-[#161B22] rounded transition-colors"
                >
                  <div>
                    <div className="font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                      {obs.date}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                      ₹{obs.close.toFixed(2)} ·{' '}
                      {obs.dailyReturn !== null
                        ? `${obs.dailyReturn >= 0 ? '+' : ''}${(obs.dailyReturn * 100).toFixed(2)}%`
                        : 'N/A'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <AlertTierTag tier={obs.alertTier} />
                    <MlOutputTag output={obs.mlOutput} />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
