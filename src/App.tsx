import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Briefcase,
  Building2,
  Database,
  FileSearch,
  FolderKanban,
  Menu,
  Moon,
  ShieldAlert,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import { AlertRegister } from './components/AlertRegister';
import { DatasetImportPanel } from './components/DatasetImportPanel';
import { EvidenceDetail } from './components/EvidenceDetail';
import { InvestigationsView } from './components/InvestigationsView';
import { MarketOverview } from './components/MarketOverview';
import { SecuritiesView } from './components/SecuritiesView';
import { SurveillanceTable } from './components/SurveillanceTable';
import type { DatasetOverviewResponse } from './types/market';

type SectionKey =
  | 'overview'
  | 'surveillance'
  | 'securities'
  | 'alerts'
  | 'evidence'
  | 'investigations';

const NAV_ITEMS: ReadonlyArray<{
  key: SectionKey;
  label: string;
  icon: typeof Activity;
}> = [
  { key: 'overview', label: 'Market Overview', icon: Activity },
  { key: 'surveillance', label: 'Surveillance', icon: Table2 },
  { key: 'securities', label: 'Securities', icon: Building2 },
  { key: 'alerts', label: 'Alert Register', icon: AlertOctagon },
  { key: 'evidence', label: 'Evidence Detail', icon: FileSearch },
  { key: 'investigations', label: 'Investigations', icon: FolderKanban },
];

export default function App() {
  const [isDark, setIsDark] = useState(true);
  const [activeTab, setActiveTab] = useState<SectionKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [overview, setOverview] = useState<DatasetOverviewResponse | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [selectedObservationId, setSelectedObservationId] = useState<string | null>(null);
  const [investigationsRefresh, setInvestigationsRefresh] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [isDark]);

  const fetchOverview = useCallback(() => {
    setLoadingOverview(true);
    setOverviewError(null);
    fetch('/api/overview')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to reach MarketWatch AI backend');
        return (await res.json()) as DatasetOverviewResponse;
      })
      .then((data) => {
        setOverview(data);
      })
      .catch((err) => {
        setOverviewError(err instanceof Error ? err.message : 'Backend connection error');
      })
      .finally(() => {
        setLoadingOverview(false);
      });
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleSelectObservation = useCallback((id: string) => {
    setSelectedObservationId(id);
    setActiveTab('evidence');
    setMobileMenuOpen(false);
  }, []);

  const handleSaveInvestigation = useCallback(async (observationId: string) => {
    const res = await fetch('/api/investigations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        observationId,
        status: 'Open',
        analystNotes: '',
      }),
    });
    if (res.ok) {
      setInvestigationsRefresh((n) => n + 1);
      showToast(`Saved ${observationId} to Investigations`);
    }
  }, []);

  const activeNav = NAV_ITEMS.find((n) => n.key === activeTab)!;

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-[#090B0E] text-zinc-900 dark:text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0D1015]">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-zinc-200 dark:border-zinc-800/90">
          <div className="w-7 h-7 rounded bg-emerald-600 flex items-center justify-center text-white shrink-0">
            <Briefcase className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
            MarketWatch AI
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800/90 space-y-3">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Dataset &amp; CSV Import</span>
          </button>

          <button
            type="button"
            onClick={() => setIsDark((d) => !d)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <span>{isDark ? 'Night Mode' : 'Day Mode'}</span>
            {isDark ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-full bg-white dark:bg-[#0D1015] border-r border-zinc-200 dark:border-zinc-800 flex flex-col">
            <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800">
              <span className="font-display font-bold text-sm">MarketWatch AI</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium ${
                      activeTab === item.key
                        ? 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-300'
                        : 'text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setImportModalOpen(true);
                  setMobileMenuOpen(false);
                }}
                className="w-full px-3 py-2 rounded-md border border-zinc-300 dark:border-zinc-700 text-xs font-medium"
              >
                Dataset &amp; CSV Import
              </button>
              <button
                type="button"
                onClick={() => setIsDark((d) => !d)}
                className="w-full px-3 py-2 rounded-md border border-zinc-200 dark:border-zinc-800 text-xs"
              >
                Switch to {isDark ? 'Day Mode' : 'Night Mode'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (3-zone contract) */}
        <header className="h-16 px-4 lg:px-8 border-b border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#0D1015] flex items-center justify-between gap-8 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-md border border-zinc-200 dark:border-zinc-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs whitespace-nowrap truncate">
              <span className="text-zinc-500 dark:text-zinc-400">MarketWatch AI</span>
              <span className="text-zinc-400">/</span>
              <h1 className="font-semibold text-zinc-900 dark:text-zinc-100">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
            {overview?.loaded && overview.validation?.dateRange ? (
              <>
                <span>
                  {overview.validation.dateRange.start} – {overview.validation.dateRange.end}
                </span>
                <span aria-hidden="true">·</span>
                <span>{overview.securitiesCount} Securities</span>
                <span aria-hidden="true">·</span>
                <span>{overview.totalObservations.toLocaleString()} Obs</span>
              </>
            ) : (
              <span>Historical NSE Equity Surveillance · No Dataset Loaded</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="px-4 py-2 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Import CSV
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">
          {/* Prominent Responsible AI Disclaimer */}
          <div
            role="note"
            className="rounded-lg border border-amber-300/70 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/5 px-4 py-3 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <div>
              <span className="font-semibold">Responsible AI Notice: </span>
              Anomaly detection does not establish market manipulation or unlawful activity. Alerts are intended to support further human review.
            </div>
          </div>

          {overviewError ? (
            <div className="rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 p-6 text-sm text-rose-800 dark:text-rose-200">
              {overviewError}
            </div>
          ) : loadingOverview && !overview ? (
            <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101318] p-12 text-center text-xs text-zinc-500">
              Checking loaded historical dataset...
            </div>
          ) : !overview || !overview.loaded ? (
            activeTab === 'investigations' ? (
              <InvestigationsView
                refreshSignal={investigationsRefresh}
                onSelectObservation={handleSelectObservation}
              />
            ) : (
              <DatasetImportPanel
                overview={overview}
                onDatasetUpdated={(next) => setOverview(next)}
              />
            )
          ) : (
            <>
              {activeTab === 'overview' && (
                <MarketOverview
                  overview={overview}
                  isDark={isDark}
                  onSelectObservation={handleSelectObservation}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}
              {activeTab === 'surveillance' && (
                <SurveillanceTable
                  overview={overview}
                  onSelectObservation={handleSelectObservation}
                  onSaveInvestigation={handleSaveInvestigation}
                />
              )}
              {activeTab === 'securities' && (
                <SecuritiesView
                  overview={overview}
                  isDark={isDark}
                  onSelectObservation={handleSelectObservation}
                />
              )}
              {activeTab === 'alerts' && (
                <AlertRegister
                  overview={overview}
                  onSelectObservation={handleSelectObservation}
                  onSaveInvestigation={handleSaveInvestigation}
                />
              )}
              {activeTab === 'evidence' && (
                <EvidenceDetail
                  observationId={selectedObservationId}
                  overview={overview}
                  isDark={isDark}
                  onSelectObservation={(id) => setSelectedObservationId(id)}
                  onBackToRegister={() => setActiveTab('alerts')}
                  onInvestigationCreated={() => setInvestigationsRefresh((n) => n + 1)}
                />
              )}
              {activeTab === 'investigations' && (
                <InvestigationsView
                  refreshSignal={investigationsRefresh}
                  onSelectObservation={handleSelectObservation}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Dataset Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <DatasetImportPanel
            overview={overview}
            isModal
            onClose={() => setImportModalOpen(false)}
            onDatasetUpdated={(next) => setOverview(next)}
          />
        </div>
      )}

      {/* Action Confirmation Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 rounded-md border border-emerald-500/40 bg-zinc-900 text-zinc-100 px-4 py-2.5 text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
