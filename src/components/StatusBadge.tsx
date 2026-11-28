import type { AlertTier, EligibilityStatus, InvestigationStatus, MlOutput } from '../types/market';

export function AlertTierTag({ tier }: { tier: AlertTier }) {
  const styles: Record<AlertTier, string> = {
    Normal:
      'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-800/70 dark:text-zinc-300',
    Watch:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
    'High Priority':
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300',
    'Corporate Action':
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[tier]}`}
    >
      {tier}
    </span>
  );
}

export function MlOutputTag({ output }: { output: MlOutput }) {
  const styles: Record<MlOutput, string> = {
    Normal:
      'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-800/70 dark:text-zinc-300',
    Anomaly:
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
    Excluded:
      'border-zinc-300/70 bg-transparent text-zinc-500 dark:border-zinc-700/60 dark:text-zinc-400',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[output]}`}
    >
      {output}
    </span>
  );
}

export function EligibilityTag({ status }: { status: EligibilityStatus }) {
  const styles: Record<EligibilityStatus, string> = {
    Eligible:
      'text-emerald-700 dark:text-emerald-400',
    'Corporate Action Excluded':
      'text-sky-700 dark:text-sky-400',
    'Warm-up / Incomplete':
      'text-zinc-500 dark:text-zinc-400',
  };

  return (
    <span className={`text-xs font-medium whitespace-nowrap ${styles[status]}`}>
      {status}
    </span>
  );
}

export function InvestigationStatusTag({ status }: { status: InvestigationStatus }) {
  const styles: Record<InvestigationStatus, string> = {
    Open:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
    'In Review':
      'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300',
    Escalated:
      'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300',
    'Closed - False Positive':
      'border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
    'Closed - Confirmed':
      'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
  };

  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[status]}`}
    >
      {status}
    </span>
  );
}
