import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { AlertTier, InvestigationRecord, InvestigationStatus, MlOutput } from '../src/types/market.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'investigations.db');

let dbInstance: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    CREATE TABLE IF NOT EXISTS investigations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      observation_id TEXT NOT NULL,
      symbol TEXT NOT NULL,
      observation_date TEXT NOT NULL,
      alert_tier TEXT NOT NULL,
      ml_output TEXT NOT NULL,
      close_price REAL NOT NULL,
      daily_return REAL,
      status TEXT NOT NULL DEFAULT 'Open',
      analyst_notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_investigations_obs ON investigations(observation_id);
    CREATE INDEX IF NOT EXISTS idx_investigations_status ON investigations(status);
  `);
  dbInstance = db;
  return db;
}

interface RawInvestigationRow {
  id: number;
  observation_id: string;
  symbol: string;
  observation_date: string;
  alert_tier: string;
  ml_output: string;
  close_price: number;
  daily_return: number | null;
  status: string;
  analyst_notes: string;
  created_at: string;
  updated_at: string;
}

function mapRow(row: RawInvestigationRow): InvestigationRecord {
  return {
    id: row.id,
    observationId: row.observation_id,
    symbol: row.symbol,
    observationDate: row.observation_date,
    alertTier: row.alert_tier as AlertTier,
    mlOutput: row.ml_output as MlOutput,
    closePrice: row.close_price,
    dailyReturn: row.daily_return,
    status: row.status as InvestigationStatus,
    analystNotes: row.analyst_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const ALLOWED_INVESTIGATION_STATUSES: ReadonlyArray<InvestigationStatus> = [
  'Open',
  'In Review',
  'Escalated',
  'Closed - False Positive',
  'Closed - Confirmed',
];

export function listInvestigations(filters?: {
  status?: string;
  search?: string;
  observationId?: string;
}): InvestigationRecord[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (filters?.status && filters.status !== 'All') {
    clauses.push('status = ?');
    params.push(filters.status);
  }
  if (filters?.observationId) {
    clauses.push('observation_id = ?');
    params.push(filters.observationId);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push('(symbol LIKE ? OR observation_date LIKE ? OR analyst_notes LIKE ?)');
    params.push(q, q, q);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const stmt = db.prepare(`SELECT * FROM investigations ${where} ORDER BY updated_at DESC, id DESC`);
  const rows = stmt.all(...params) as unknown as RawInvestigationRow[];
  return rows.map(mapRow);
}

export function createInvestigation(input: {
  observationId: string;
  symbol: string;
  observationDate: string;
  alertTier: AlertTier;
  mlOutput: MlOutput;
  closePrice: number;
  dailyReturn: number | null;
  status: InvestigationStatus;
  analystNotes: string;
}): InvestigationRecord {
  const db = getDb();
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO investigations (
      observation_id, symbol, observation_date, alert_tier, ml_output,
      close_price, daily_return, status, analyst_notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const res = stmt.run(
    input.observationId,
    input.symbol,
    input.observationDate,
    input.alertTier,
    input.mlOutput,
    input.closePrice,
    input.dailyReturn,
    input.status,
    input.analystNotes,
    now,
    now
  );
  const created = db
    .prepare('SELECT * FROM investigations WHERE id = ?')
    .get(Number(res.lastInsertRowid)) as unknown as RawInvestigationRow;
  return mapRow(created);
}

export function updateInvestigation(
  id: number,
  updates: { status?: InvestigationStatus; analystNotes?: string }
): InvestigationRecord | null {
  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM investigations WHERE id = ?')
    .get(id) as unknown as RawInvestigationRow | undefined;
  if (!existing) return null;

  const nextStatus = updates.status ?? existing.status;
  const nextNotes = updates.analystNotes ?? existing.analyst_notes;
  const now = new Date().toISOString();

  db.prepare(
    'UPDATE investigations SET status = ?, analyst_notes = ?, updated_at = ? WHERE id = ?'
  ).run(nextStatus, nextNotes, now, id);

  const updated = db
    .prepare('SELECT * FROM investigations WHERE id = ?')
    .get(id) as unknown as RawInvestigationRow;
  return mapRow(updated);
}

export function deleteInvestigation(id: number): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM investigations WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}
