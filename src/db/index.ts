import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { SCHEMA, SCHEMA_VERSION } from './schema.ts';

export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Param = string | number | bigint | null | Uint8Array;

/** Thin repository facade over node:sqlite. All values are bound parameters (no string interpolation of data). */
export class Db {
  raw: DatabaseSync;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.raw.exec(SCHEMA);
    this.run('INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'schema_version', String(SCHEMA_VERSION));
  }
  run(sql: string, ...p: Param[]): { changes: number; lastId: number } {
    const r = this.raw.prepare(sql).run(...p);
    return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) };
  }
  get<T = Row>(sql: string, ...p: Param[]): T | undefined {
    return this.raw.prepare(sql).get(...p) as T | undefined;
  }
  all<T = Row>(sql: string, ...p: Param[]): T[] {
    return this.raw.prepare(sql).all(...p) as T[];
  }
  tx<T>(fn: () => T): T {
    this.raw.exec('BEGIN');
    try {
      const r = fn();
      this.raw.exec('COMMIT');
      return r;
    } catch (e) {
      this.raw.exec('ROLLBACK');
      throw e;
    }
  }
  close(): void {
    this.raw.close();
  }
}
