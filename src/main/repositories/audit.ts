import type { Db } from '../db/types';

export interface AuditEntry {
  action: string;
  relatedTable?: string;
  relatedRecordId?: string | number;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  adminConfirmed?: boolean;
}

const asText = (v: unknown): string | null => (v === undefined || v === null ? null : typeof v === 'string' ? v : JSON.stringify(v));

export function writeAudit(db: Db, e: AuditEntry): number {
  return db.run(
    `INSERT INTO audit_log (action, related_table, related_record_id, previous_value, new_value, reason, admin_confirmed)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [e.action, e.relatedTable ?? null, e.relatedRecordId === undefined ? null : String(e.relatedRecordId), asText(e.previousValue), asText(e.newValue), e.reason ?? null, e.adminConfirmed ? 1 : 0]
  ).lastInsertRowid;
}

export function listAudit(db: Db, limit = 100): Array<Record<string, unknown>> {
  return db.all('SELECT * FROM audit_log ORDER BY audit_id DESC LIMIT ?', [limit]);
}
