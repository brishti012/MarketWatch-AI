import { useEffect, useState } from 'react';
import { Download, ExternalLink, Save, Search, Trash2 } from 'lucide-react';
import type { InvestigationRecord, InvestigationStatus } from '../types/market';
import { AlertTierTag, InvestigationStatusTag, MlOutputTag } from './StatusBadge';

interface InvestigationsViewProps {
  refreshSignal: number;
  onSelectObservation: (id: string) => void;
}

const STATUS_OPTIONS: InvestigationStatus[] = [
  'Open',
  'In Review',
  'Escalated',
  'Closed - False Positive',
  'Closed - Confirmed',
];

export function InvestigationsView({
  refreshSignal,
  onSelectObservation,
}: InvestigationsViewProps) {
  const [items, setItems] = useState<InvestigationRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [drafts, setDrafts] = useState<
    Record<number, { status: InvestigationStatus; analystNotes: string }>
  >({});
  const [savingId, setSavingId] = useState<number | null>(null);

  const loadRecords = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (statusFilter !== 'All') params.set('status', statusFilter);
    if (search.trim()) params.set('search', search.trim());

    fetch(`/api/investigations?${params.toString()}`)
      .then((res) => res.json())
      .then((json) => {
        const rows = (json.items ?? []) as InvestigationRecord[];
        setItems(rows);
        const nextDrafts: Record<number, { status: InvestigationStatus; analystNotes: string }> = {};
        for (const r of rows) {
          nextDrafts[r.id] = { status: r.status, analystNotes: r.analystNotes };
        }
        setDrafts(nextDrafts);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadRecords();
  }, [statusFilter, search, refreshSignal]);

  const handleUpdate = async (id: number) => {
    const draft = drafts[id];
    if (!draft) return;
    setSavingId(id);
    try {
      const res = await fetch(`/api/investigations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      if (res.ok) {
        const updated = (await res.json()) as InvestigationRecord;
        setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    const res = await fetch(`/api/investigations/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'ObservationID',
      'Symbol',
      'Date',
      'AlertTier',
      'MLOutput',
      'ClosePrice',
      'Status',
      'AnalystNotes',
      'UpdatedAt',
    ];
    const rows = items.map((r) => [
      r.id,
      r.observationId,
      r.symbol,
      r.observationDate,
      r.alertTier,
      r.mlOutput,
      r.closePrice,
      r.status,
      `"${r.analystNotes.replace(/"/g, '""')}"`,
      r.updatedAt,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'marketwatch_investigations.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, date, notes..."
              className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
            />
          </div>

          <select
            aria-label="Filter investigation status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
          >
            <option value="All">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
            {items.length} investigation{items.length === 1 ? '' : 's'} (SQLite)
          </span>
          {items.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          )}
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-8 text-center text-xs text-zinc-500">
          Loading investigation ledger...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-10 text-center">
          <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            No Investigation Records Saved
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Save any flagged observation from Surveillance, Alert Register, or Evidence Detail to open an analyst review case. Investigation records are stored separately in SQLite.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const draft = drafts[item.id] ?? {
              status: item.status,
              analystNotes: item.analystNotes,
            };
            const isDirty =
              draft.status !== item.status || draft.analystNotes !== item.analystNotes;

            return (
              <div
                key={item.id}
                className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200 dark:border-zinc-800">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.symbol} · {item.observationDate}
                    </span>
                    <AlertTierTag tier={item.alertTier} />
                    <MlOutputTag output={item.mlOutput} />
                    <InvestigationStatusTag status={item.status} />
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                      Close: ₹{item.closePrice.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectObservation(item.observationId)}
                      className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
                    >
                      Evidence <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                      Status
                    </label>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: {
                            ...draft,
                            status: e.target.value as InvestigationStatus,
                          },
                        }))
                      }
                      className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-2.5 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs text-zinc-500 dark:text-zinc-400 mb-1">
                      Analyst Notes
                    </label>
                    <input
                      type="text"
                      value={draft.analystNotes}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [item.id]: {
                            ...draft,
                            analystNotes: e.target.value,
                          },
                        }))
                      }
                      placeholder="Add analyst review notes..."
                      className="w-full rounded-md border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0B0D11] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div className="flex items-end justify-end gap-2">
                    <button
                      type="button"
                      disabled={!isDirty || savingId === item.id}
                      onClick={() => handleUpdate(item.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingId === item.id ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      title="Delete investigation record"
                      className="p-1.5 rounded-md border border-zinc-300 dark:border-zinc-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
