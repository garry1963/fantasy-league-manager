import type { Db } from '../db/types';

export function getSetting(db: Db, name: string): string {
  const row = db.get<{ setting_value: string }>('SELECT setting_value FROM app_settings WHERE setting_name = ?', [name]);
  if (!row) throw new Error(`Missing application setting "${name}".`);
  return row.setting_value;
}

export function getIntSetting(db: Db, name: string): number {
  const n = Number(getSetting(db, name));
  if (!Number.isInteger(n)) throw new Error(`Application setting "${name}" is not a whole number.`);
  return n;
}

export function setSetting(db: Db, name: string, value: string): void {
  db.run(
    'INSERT INTO app_settings (setting_name, setting_value) VALUES (?, ?) ON CONFLICT(setting_name) DO UPDATE SET setting_value = excluded.setting_value',
    [name, value]
  );
}
