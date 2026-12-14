import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clearOpencodeSessionMessages } from '../../../src/agent/opencode/desktop';

const require = createRequire(import.meta.url);
const sqlite = (() => {
  try {
    return require('node:sqlite') as typeof import('node:sqlite');
  } catch {
    return undefined;
  }
})();
const DatabaseSync = sqlite?.DatabaseSync;

function openDatabase(path: string): import('node:sqlite').DatabaseSync {
  if (!DatabaseSync) throw new Error('node:sqlite is unavailable');
  return new DatabaseSync(path);
}

const homes: string[] = [];
const originalHome = process.env.HOME;

afterEach(() => {
  if (originalHome === undefined) delete process.env.HOME;
  else process.env.HOME = originalHome;
  for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
});

function makeHome(schema: 'modern' | 'legacy' | 'unknown'): string {
  if (!DatabaseSync) throw new Error('node:sqlite is unavailable');
  const home = mkdtempSync(join(tmpdir(), 'opencode-desktop-'));
  homes.push(home);
  const data = join(home, '.local', 'share', 'opencode');
  mkdirSync(data, { recursive: true });
  const db = openDatabase(join(data, 'opencode.db'));
  if (schema === 'modern') {
    db.exec(`
      CREATE TABLE session_v2 (id TEXT PRIMARY KEY, tokens_input INTEGER, tokens_output INTEGER, tokens_reasoning INTEGER, tokens_cache_read INTEGER, tokens_cache_write INTEGER, cost REAL, time_updated INTEGER);
      CREATE TABLE session_message (id TEXT PRIMARY KEY, session_id TEXT);
      CREATE TABLE session_part (id TEXT PRIMARY KEY, session_id TEXT);
      INSERT INTO session_v2 VALUES ('ses_modern', 2, 3, 4, 5, 6, 7, 8);
      INSERT INTO session_message VALUES ('msg', 'ses_modern');
      INSERT INTO session_part VALUES ('part', 'ses_modern');
    `);
  } else if (schema === 'legacy') {
    db.exec(`
      CREATE TABLE session (id TEXT PRIMARY KEY);
      CREATE TABLE message (id TEXT PRIMARY KEY, session_id TEXT);
      CREATE TABLE part (id TEXT PRIMARY KEY, message_id TEXT, session_id TEXT);
      INSERT INTO session VALUES ('ses_legacy');
      INSERT INTO message VALUES ('msg', 'ses_legacy');
      INSERT INTO part VALUES ('part', 'msg', 'ses_legacy');
    `);
  } else {
    db.exec('CREATE TABLE random (id TEXT PRIMARY KEY);');
  }
  db.close();
  process.env.HOME = home;
  return join(data, 'opencode.db');
}

describe.skipIf(!DatabaseSync)('OpenCode session clearing', () => {
  it('clears modern schema rows and keeps the session', () => {
    const path = makeHome('modern');
    expect(clearOpencodeSessionMessages('ses_modern')).toMatchObject({ ok: true, clearedMessages: 1 });
    const db = openDatabase(path);
    expect(db.prepare('SELECT COUNT(*) AS n FROM session_message').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM session_part').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT id FROM session_v2').get()).toEqual({ id: 'ses_modern' });
    db.close();
  });

  it('clears legacy schema rows and keeps the session', () => {
    const path = makeHome('legacy');
    expect(clearOpencodeSessionMessages('ses_legacy')).toMatchObject({ ok: true, clearedMessages: 1 });
    const db = openDatabase(path);
    expect(db.prepare('SELECT COUNT(*) AS n FROM message').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT COUNT(*) AS n FROM part').get()).toEqual({ n: 0 });
    expect(db.prepare('SELECT id FROM session').get()).toEqual({ id: 'ses_legacy' });
    db.close();
  });

  it('fails closed for an unknown schema', () => {
    makeHome('unknown');
    expect(clearOpencodeSessionMessages('ses_unknown')).toMatchObject({ ok: false });
  });
});
