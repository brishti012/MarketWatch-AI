import { useEffect, useState } from 'react';
import { ArrowDownUp, BookmarkPlus, ExternalLink } from 'lucide-react';
import type { DatasetOverviewResponse, ObservationsPageResponse } from '../types/market';
import { AlertTierTag, MlOutputTag } from './StatusBadge';

type RegisterFilter = 'ALL_ALERTS' | 'High Priority' | 'Watch' | 'Corporate Action';

interface AlertRegisterProps {
  overview: DatasetOverviewResponse;
  onSelectObservation: (id: string) => void;
  onSaveInvestigation: (observationId: string) => Promise<void>;
}

export function AlertRegister({
  overview,
  onSelectObservation,
  onSaveInvestigation,
}: AlertRegisterProps) {
  const [filterTier, setFilterTier] = useState<RegisterFilter>('ALL_ALERTS');
  const [symbol, setSymbol] = useState('ALL');
  const [sortBy, setSortBy] = useState('date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ObservationsPageResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    setPage(1);
  }, [filterTier, symbol]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    const params = new URLSearchParams({
      symbol,
      sortBy,
      sortDir,
      page: String(page),
      pageSize: '50',
    });

    if (filterTier === 'ALL_ALERTS') {
      params.set('onlyAlerts', 'true');
    } else {
      params.set('tier', filterTier);
    }

    fetch(`/api/observations?${params.toString()}`)
      .then((res) => res.json() as Promise<ObservationsPageResponse>)
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filterTier, symbol, sortBy, sortDir, page]);

  const toggleSort = (col: string) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('desc');
    }
  };

  const { tierBreakdown } = overview;
  const totalAlertCount =
    tierBreakdown.highPriority + tierBreakdown.watch + tierBreakdown.corporateAction;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'ALL_ALERTS', label: `All Flagged (${totalAlertCount})` },
              { key: 'High Priority', label: `High Priority (${tierBreakdown.highPriority})` },
              { key: 'Watch', label: `Watch (${tierBreakdown.watch})` },
              {
                key: 'Corporate Action',
                label: `Corporate Action (${tierBreakdown.corporateAction})`,
              },
            ] as Array<{ key: RegisterFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterTier(tab.key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filterTier === tab.key
                  ? 'bg-emerald-600 text-white'
                  : 'border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <select
          aria-label="Filter register by security"
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-3 py-1.5 text-xs font-mono text-zinc-900 dark:text-zinc-100"
        >
          <option value="ALL">All Securities</option>
          {overview.securities.map((s) => (
            <option key={s.symbol} value={s.symbol}>
              {s.symbol}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] text-zinc-500 dark:text-zinc-400">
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
                <th className="py-2.5 px-3 whitespace-nowrap">Alert Tier</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('absReturnZScore')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    |Return Z| <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('volumeZScore')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    Volume Z <ArrowDownUp className="w-3 h-3" />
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
                <th className="py-2.5 px-3 whitespace-nowrap">ML Output</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('mlAnomalyScore')}
                    className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    ML Score <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {loading && !data ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-zinc-500">
                    Loading alert register...
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-zinc-500 dark:text-zinc-400">
                    No alert records match the selected register filter.
                  </td>
                </tr>
              ) : (
                data.items.map((obs) => (
                  <tr
                    key={obs.id}
                    className="hover:bg-zinc-50 dark:hover:bg-[#161B22] transition-colors h-10"
                  >
                    <td className="py-2 px-3 font-mono whitespace-nowrap">{obs.date}</td>
                    <td className="py-2 px-3 font-mono font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                      {obs.symbol}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <AlertTierTag tier={obs.alertTier} />
                    </td>
                    <td className="py-2 px-3 font-mono text-right whitespace-nowrap">
                      {obs.returnZScore !== null ? Math.abs(obs.returnZScore).toFixed(2) : '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-right whitespace-nowrap">
                      {obs.volumeZScore !== null ? obs.volumeZScore.toFixed(2) : '—'}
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
                    <td className="py-2 px-3 whitespace-nowrap">
                      <MlOutputTag output={obs.mlOutput} />
                    </td>
                    <td className="py-2 px-3 font-mono text-right whitespace-nowrap">
                      {obs.mlAnomalyScore !== null ? obs.mlAnomalyScore.toFixed(3) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectObservation(obs.id)}
                          className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                        >
                          Evidence <ExternalLink className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={savingId === obs.id}
                          onClick={async () => {
                            setSavingId(obs.id);
                            try {
                              await onSaveInvestigation(obs.id);
                            } finally {
                              setSavingId(null);
                            }
                          }}
                          title="Save to Investigations"
                          className="p-1 rounded border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && data.totalPages > 1 && (
          <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs font-mono text-zinc-500">
            <span>
              Page {data.page} of {data.totalPages} ({data.total} alerts)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="px-2.5 py-1 rounded border border-zinc-300 dark:border-zinc-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
