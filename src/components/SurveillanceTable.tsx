import { useEffect, useState } from 'react';
import { ArrowDownUp, BookmarkPlus, ChevronLeft, ChevronRight, ExternalLink, Search } from 'lucide-react';
import type { DatasetOverviewResponse, ObservationsPageResponse } from '../types/market';
import { AlertTierTag, EligibilityTag, MlOutputTag } from './StatusBadge';

interface SurveillanceTableProps {
  overview: DatasetOverviewResponse;
  onSelectObservation: (id: string) => void;
  onSaveInvestigation: (observationId: string) => Promise<void>;
}

export function SurveillanceTable({
  overview,
  onSelectObservation,
  onSaveInvestigation,
}: SurveillanceTableProps) {
  const [search, setSearch] = useState('');
  const [symbol, setSymbol] = useState('ALL');
  const [tier, setTier] = useState('ALL');
  const [mlOutput, setMlOutput] = useState('ALL');
  const [eligibility, setEligibility] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [data, setData] = useState<ObservationsPageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    setPage(1);
  }, [search, symbol, tier, mlOutput, eligibility, startDate, endDate, pageSize]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      search,
      symbol,
      tier,
      mlOutput,
      eligibility,
      startDate,
      endDate,
      sortBy,
      sortDir,
      page: String(page),
      pageSize: String(pageSize),
    });

    fetch(`/api/observations?${params.toString()}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Failed to load observations');
        return json as ObservationsPageResponse;
      })
      .then((resData) => {
        if (!cancelled) setData(resData);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Query error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [search, symbol, tier, mlOutput, eligibility, startDate, endDate, sortBy, sortDir, page, pageSize]);

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const handleQuickSave = async (id: string) => {
    setSavingId(id);
    try {
      await onSaveInvestigation(id);
      setSavedIds((prev) => new Set(prev).add(id));
    } finally {
      setSavingId(null);
    }
  };

  const symbols = overview.securities.map((s) => s.symbol);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, date, or rule flag..."
              className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <select
            aria-label="Filter by security"
            value={symbol}
            onChange={(e) => setSymbol(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Securities ({symbols.length})</option>
            {symbols.map((sym) => (
              <option key={sym} value={sym}>
                {sym}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by alert tier"
            value={tier}
            onChange={(e) => setTier(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Rule Tiers</option>
            <option value="High Priority">High Priority</option>
            <option value="Watch">Watch</option>
            <option value="Corporate Action">Corporate Action</option>
            <option value="Normal">Normal</option>
          </select>

          <select
            aria-label="Filter by ML output"
            value={mlOutput}
            onChange={(e) => setMlOutput(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All ML Outputs</option>
            <option value="Anomaly">ML: Anomaly</option>
            <option value="Normal">ML: Normal</option>
            <option value="Excluded">ML: Excluded</option>
          </select>

          <select
            aria-label="Filter by eligibility"
            value={eligibility}
            onChange={(e) => setEligibility(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Eligibility</option>
            <option value="Eligible">Eligible (Complete Case)</option>
            <option value="Corporate Action Excluded">Corporate Action Excluded</option>
            <option value="Warm-up / Incomplete">Warm-up / Incomplete</option>
          </select>
        </div>

        <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
              <span>From</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2 py-1 font-mono text-zinc-900 dark:text-zinc-100"
              />
            </label>
            <label className="flex items-center gap-1.5 text-zinc-600 dark:text-zinc-400">
              <span>To</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2 py-1 font-mono text-zinc-900 dark:text-zinc-100"
              />
            </label>
            {(search || symbol !== 'ALL' || tier !== 'ALL' || mlOutput !== 'ALL' || eligibility !== 'ALL' || startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setSymbol('ALL');
                  setTier('ALL');
                  setMlOutput('ALL');
                  setEligibility('ALL');
                  setStartDate('');
                  setEndDate('');
                }}
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="font-mono text-zinc-500 dark:text-zinc-400">
            {data ? `${data.total.toLocaleString()} matching observations` : 'Loading...'}
          </div>
        </div>
      </div>

      {/* Data Table */}
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] overflow-hidden">
        {error ? (
          <div className="p-8 text-center text-xs text-rose-500">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('date')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Date <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('symbol')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Security <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('close')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Close (₹) <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('dailyReturn')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Daily Return <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('volumeRatio')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Vol Ratio <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Rule Flags</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ML Output</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('alertTier')}
                      className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      Alert Tier <ArrowDownUp className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Eligibility</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/80 text-xs">
                {loading && !data ? (
                  Array.from({ length: 8 }).map((_, idx) => (
                    <tr key={idx} className="h-10">
                      <td colSpan={10} className="px-3 py-2 text-zinc-400">
                        Loading rows...
                      </td>
                    </tr>
                  ))
                ) : !data || data.items.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-zinc-500 dark:text-zinc-400">
                      No observations match the selected filters.
                    </td>
                  </tr>
                ) : (
                  data.items.map((obs) => (
                    <tr
                      key={obs.id}
                      className="hover:bg-zinc-50 dark:hover:bg-[#161B22] transition-colors h-10"
                    >
                      <td className="py-2 px-3 font-mono text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {obs.date}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                        {obs.symbol}
                      </td>
                      <td className="py-2 px-3 font-mono text-right text-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                        {obs.close.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </td>
                      <td
                        className={`py-2 px-3 font-mono text-right whitespace-nowrap ${
                          obs.dailyReturn === null
                            ? 'text-zinc-400'
                            : obs.dailyReturn >= 0
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {obs.dailyReturn !== null
                          ? `${obs.dailyReturn >= 0 ? '+' : ''}${(obs.dailyReturn * 100).toFixed(2)}%`
                          : '—'}
                      </td>
                      <td className="py-2 px-3 font-mono text-right text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                        {obs.volumeRatio !== null ? `${obs.volumeRatio.toFixed(2)}x` : '—'}
                      </td>
                      <td className="py-2 px-3 text-zinc-600 dark:text-zinc-400 max-w-[200px] truncate">
                        {obs.ruleFlags.length > 0 ? obs.ruleFlags.join(' · ') : 'None'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <MlOutputTag output={obs.mlOutput} />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <AlertTierTag tier={obs.alertTier} />
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <EligibilityTag status={obs.eligibility} />
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectObservation(obs.id)}
                            className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                          >
                            Evidence
                            <ExternalLink className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={savingId === obs.id}
                            onClick={() => handleQuickSave(obs.id)}
                            title="Save to Investigations"
                            className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                          >
                            <BookmarkPlus
                              className={`w-3.5 h-3.5 ${
                                savedIds.has(obs.id) ? 'text-emerald-500' : ''
                              }`}
                            />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {data && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#0B0D11] px-2 py-1 font-mono text-zinc-900 dark:text-zinc-100"
              >
                {[25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3 font-mono">
              <span>
                Page {data.page} of {data.totalPages}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.totalPages}
                  onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                  className="p-1.5 rounded border border-zinc-300 dark:border-zinc-700 disabled:opacity-40 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
