import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderSearch,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DatasetOverviewResponse, ValidationReport } from '../types/market';

interface DatasetImportPanelProps {
  overview: DatasetOverviewResponse | null;
  isModal?: boolean;
  onClose?: () => void;
  onDatasetUpdated: (next: DatasetOverviewResponse) => void;
}

export function DatasetImportPanel({
  overview,
  isModal = false,
  onClose,
  onDatasetUpdated,
}: DatasetImportPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validationErrorReport, setValidationErrorReport] = useState<ValidationReport | null>(
    null
  );

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setError(null);
    setValidationErrorReport(null);
    setUploading(true);

    try {
      const formData = new FormData();
      Array.from(fileList).forEach((file) => {
        formData.append('files', file);
      });

      const res = await fetch('/api/dataset/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to ingest uploaded CSV files.');
        if (data.validation) setValidationErrorReport(data.validation);
        return;
      }
      onDatasetUpdated(data as DatasetOverviewResponse);
      if (isModal && onClose) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error during CSV upload.');
    } finally {
      setUploading(false);
    }
  };

  const handleScanLocal = async () => {
    setError(null);
    setValidationErrorReport(null);
    setScanning(true);
    try {
      const res = await fetch('/api/dataset/scan-local', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'No valid CSV files found in ./data directory.');
        if (data.validation) setValidationErrorReport(data.validation);
        return;
      }
      onDatasetUpdated(data as DatasetOverviewResponse);
      if (isModal && onClose) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to scan local data folder.');
    } finally {
      setScanning(false);
    }
  };

  const handleClearDataset = async () => {
    setError(null);
    try {
      const res = await fetch('/api/dataset', { method: 'DELETE' });
      const data = await res.json();
      onDatasetUpdated(data as DatasetOverviewResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear dataset.');
    }
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    void handleFiles(e.dataTransfer.files);
  };

  const onFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    void handleFiles(e.target.files);
    e.target.value = '';
  };

  const activeValidation = validationErrorReport ?? overview?.validation ?? null;

  return (
    <div
      className={
        isModal
          ? 'bg-white dark:bg-[#101318] border border-zinc-200 dark:border-zinc-800 rounded-lg max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6'
          : 'bg-white dark:bg-[#101318] border border-zinc-200 dark:border-zinc-800 rounded-lg p-6 lg:p-8'
      }
    >
      <div className="flex items-start justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div>
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            Historical NSE Dataset Import & Validation
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            MarketWatch AI operates exclusively on actual historical NSE equity CSV data you provide. No simulated or hardcoded market records are substituted.
          </p>
        </div>
        {isModal && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="p-2 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Required schema documentation */}
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Required CSV Columns
          </div>
          <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
            Upload a single combined CSV or up to 20 per-security CSV files (e.g., <span className="font-mono">RELIANCE.csv</span>, <span className="font-mono">HDFCBANK.csv</span>). Required headers:
          </p>
          <div className="mt-2 font-mono text-xs text-zinc-800 dark:text-zinc-200 bg-white dark:bg-[#101318] border border-zinc-200 dark:border-zinc-800 rounded px-2.5 py-2">
            Date, Symbol, Open, High, Low, Close, Volume
          </div>
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
            Supports <span className="font-mono">YYYY-MM-DD</span>, <span className="font-mono">DD-MMM-YYYY</span>, or <span className="font-mono">DD/MM/YYYY</span> dates. If <span className="font-mono">Symbol</span> is omitted in single-stock files, the filename is used.
          </p>
        </div>

        <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0B0D11] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            <Database className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Automated Pipeline Controls
          </div>
          <ul className="mt-2 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
            <li>• Validates calendar dates, symbols, missing values, and duplicate <span className="font-mono">(Symbol, Date)</span> pairs.</li>
            <li>• Preserves corporate-action exclusions for <span className="font-mono">RELIANCE</span> (2024-10-28) &amp; <span className="font-mono">HDFCBANK</span> (2025-08-26).</li>
            <li>• Evaluates Rule-Based Z-Score triggers and runs Isolation Forest (300 trees, 2% contamination, seed 42).</li>
          </ul>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-5 rounded-lg border border-dashed p-6 text-center transition-colors ${
          dragging
            ? 'border-emerald-500 bg-emerald-500/10'
            : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-[#0B0D11]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          onChange={onFileChange}
          className="hidden"
        />
        <Upload className="w-7 h-7 mx-auto text-emerald-600 dark:text-emerald-400" />
        <p className="mt-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
          Drop historical NSE CSV file(s) here, or browse from disk
        </p>
        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
          Accepts 1 combined CSV or multiple symbol CSVs up to 25 MB each.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {uploading ? 'Validating & Scoring...' : 'Select CSV File(s)'}
          </button>

          <button
            type="button"
            disabled={scanning}
            onClick={handleScanLocal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            {scanning ? 'Scanning ./data...' : 'Scan Server ./data Folder'}
          </button>

          <a
            href="/api/dataset/template"
            download="nse_historical_template.csv"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Header Template
          </a>

          {overview?.loaded && (
            <button
              type="button"
              onClick={handleClearDataset}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Unload Dataset
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-md border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>{error}</div>
        </div>
      )}

      {activeValidation && (
        <div className="mt-5 rounded-md border border-zinc-200 dark:border-zinc-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Latest Validation Audit
            </div>
            <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
              {activeValidation.sourceFiles.join(', ')}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-xs">
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Raw Rows</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {activeValidation.rawRowsRead.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Validated</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {activeValidation.validatedObservations.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Complete-Case ML</div>
              <div className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                {activeValidation.completeCaseMlCount.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Securities</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {activeValidation.securitiesCount}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Duplicates Dropped</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {activeValidation.duplicatesDetected}
              </div>
            </div>
            <div>
              <div className="text-zinc-500 dark:text-zinc-400">Missing/Invalid</div>
              <div className="font-mono font-semibold text-zinc-900 dark:text-zinc-100 mt-0.5">
                {activeValidation.missingValueRowsDropped + activeValidation.invalidRowsDropped}
              </div>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 flex flex-wrap gap-x-6 gap-y-1">
            {activeValidation.corporateActionsExcluded.map((ca) => (
              <span key={`${ca.symbol}_${ca.date}`}>
                <span className="font-mono text-zinc-800 dark:text-zinc-200">
                  {ca.symbol} ({ca.date})
                </span>
                {' · '}
                {ca.presentInDataset ? 'Excluded in dataset' : 'Rule active (not in current date span)'}
              </span>
            ))}
          </div>

          {activeValidation.validationErrors.length > 0 && (
            <div className="mt-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
              <div className="text-xs font-medium text-amber-700 dark:text-amber-300">
                Validation Notices ({activeValidation.validationErrors.length})
              </div>
              <ul className="mt-1 space-y-1 text-xs text-zinc-600 dark:text-zinc-400 font-mono max-h-28 overflow-y-auto">
                {activeValidation.validationErrors.map((msg, idx) => (
                  <li key={idx}>{msg}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
