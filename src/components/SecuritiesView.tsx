import { useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DatasetOverviewResponse,
  ObservationRecord,
  ObservationsPageResponse,
  SecuritySummary,
} from '../types/market';
import { AlertTierTag, MlOutputTag } from './StatusBadge';

interface SecuritiesViewProps {
  overview: DatasetOverviewResponse;
  isDark: boolean;
  onSelectObservation: (id: string) => void;
}

export function SecuritiesView({
  overview,
  isDark,
  onSelectObservation,
}: SecuritiesViewProps) {
  const [selectedSecurity, setSelectedSecurity] = useState<SecuritySummary | null>(null);
  const [series, setSeries] = useState<ObservationRecord[]>([]);
  const [alerts, setAlerts] = useState<ObservationRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    if (!selectedSecurity) return;
    let cancelled = false;
    setLoadingDetail(true);

    Promise.all([
      fetch(`/api/charts/security/${encodeURIComponent(selectedSecurity.symbol)}?range=MAX`).then(
        (r) => r.json()
      ),
      fetch(
        `/api/observations?symbol=${encodeURIComponent(selectedSecurity.symbol)}&onlyAlerts=true&pageSize=100`
      ).then((r) => r.json() as Promise<ObservationsPageResponse>),
    ])
      .then(([chartRes, obsRes]) => {
        if (!cancelled) {
          setSeries(chartRes.series ?? []);
          setAlerts(obsRes.items ?? []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSecurity]);

  if (selectedSecurity) {
    const gridStroke = isDark ? '#1F242D' : '#E4E4E7';
    const tickFill = isDark ? '#9CA3AF' : '#52525B';

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedSecurity(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              All Securities
            </button>
            <div>
              <h2 className="text-lg font-semibold font-mono text-zinc-900 dark:text-zinc-100">
                {selectedSecurity.symbol}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 font-mono">
                {selectedSecurity.firstDate} – {selectedSecurity.lastDate} ·{' '}
                {selectedSecurity.observations.toLocaleString()} observations
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 font-mono text-xs">
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Latest Close: </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                ₹{selectedSecurity.latestClose.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Period Return: </span>
              <span
                className={
                  (selectedSecurity.periodReturnPct ?? 0) >= 0
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                {selectedSecurity.periodReturnPct !== null
                  ? `${selectedSecurity.periodReturnPct >= 0 ? '+' : ''}${selectedSecurity.periodReturnPct.toFixed(2)}%`
                  : 'N/A'}
              </span>
            </div>
            <div>
              <span className="text-zinc-500 dark:text-zinc-400">Ann. Volatility: </span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                {selectedSecurity.annualizedVolatilityPct !== null
                  ? `${selectedSecurity.annualizedVolatilityPct.toFixed(2)}%`
                  : 'N/A'}
              </span>
            </div>
          </div>
        </div>

        {/* Security Chart */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-4">
            Full Historical Price Trajectory · {selectedSecurity.symbol}
          </h3>
          <div className="h-[300px] w-full">
            {loadingDetail ? (
              <div className="h-full flex items-center justify-center text-xs text-zinc-500">
                Loading security profile...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={series} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="secGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: tickFill, fontSize: 11, fontFamily: 'JetBrains Mono' }}
                    minTickGap={48}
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
                    contentStyle={{
                      backgroundColor: isDark ? '#0B0D11' : '#FFFFFF',
                      borderColor: isDark ? '#27272A' : '#E4E4E7',
                      fontSize: '12px',
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="close"
                    stroke="#10B981"
                    strokeWidth={1.75}
                    fill="url(#secGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Security Rule & Corporate Action Log */}
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Historical Rule &amp; Corporate Action Events · {selectedSecurity.symbol}
            </h3>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {alerts.length} records
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4 text-right">Close (₹)</th>
                  <th className="py-2.5 px-4 text-right">Daily Return</th>
                  <th className="py-2.5 px-4 text-right">Vol Ratio</th>
                  <th className="py-2.5 px-4">Alert Tier</th>
                  <th className="py-2.5 px-4">ML Output</th>
                  <th className="py-2.5 px-4 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {alerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-zinc-500 dark:text-zinc-400">
                      No Watch, High Priority, or Corporate Action records for {selectedSecurity.symbol}.
                    </td>
                  </tr>
                ) : (
                  alerts.map((obs) => (
                    <tr key={obs.id} className="hover:bg-zinc-50 dark:hover:bg-[#161B22]">
                      <td className="py-2.5 px-4 font-mono">{obs.date}</td>
                      <td className="py-2.5 px-4 font-mono text-right">
                        {obs.close.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right">
                        {obs.dailyReturn !== null
                          ? `${obs.dailyReturn >= 0 ? '+' : ''}${(obs.dailyReturn * 100).toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-right">
                        {obs.volumeRatio !== null ? `${obs.volumeRatio.toFixed(2)}x` : '—'}
                      </td>
                      <td className="py-2.5 px-4">
                        <AlertTierTag tier={obs.alertTier} />
                      </td>
                      <td className="py-2.5 px-4">
                        <MlOutputTag output={obs.mlOutput} />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectObservation(obs.id)}
                          className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                        >
                          Evidence <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {overview.securities.map((sec) => {
        const retPositive = (sec.periodReturnPct ?? 0) >= 0;
        return (
          <button
            key={sec.symbol}
            type="button"
            onClick={() => setSelectedSecurity(sec)}
            className="text-left rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5 hover:border-emerald-500/60 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-mono text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {sec.symbol}
                </div>
                <div className="mt-0.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {sec.firstDate} – {sec.lastDate}
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  ₹{sec.latestClose.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </div>
                <div
                  className={`text-xs ${
                    retPositive
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {sec.periodReturnPct !== null
                    ? `${retPositive ? '+' : ''}${sec.periodReturnPct.toFixed(2)}%`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-4 gap-2 text-xs font-mono">
              <div>
                <div className="text-zinc-500 dark:text-zinc-400 font-sans">Obs</div>
                <div className="font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                  {sec.observations}
                </div>
              </div>
              <div>
                <div className="text-zinc-500 dark:text-zinc-400 font-sans">High</div>
                <div className="font-semibold text-rose-600 dark:text-rose-400 mt-0.5">
                  {sec.highPriorityCount}
                </div>
              </div>
              <div>
                <div className="text-zinc-500 dark:text-zinc-400 font-sans">Watch</div>
                <div className="font-semibold text-amber-600 dark:text-amber-400 mt-0.5">
                  {sec.watchCount}
                </div>
              </div>
              <div>
                <div className="text-zinc-500 dark:text-zinc-400 font-sans">ML Anom</div>
                <div className="font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {sec.mlAnomalyCount}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 font-mono">
              <span>
                Ann. Vol:{' '}
                {sec.annualizedVolatilityPct !== null
                  ? `${sec.annualizedVolatilityPct.toFixed(1)}%`
                  : 'N/A'}
              </span>
              {sec.corporateActionCount > 0 && (
                <span className="text-sky-600 dark:text-sky-400">
                  {sec.corporateActionCount} CA excluded
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}
