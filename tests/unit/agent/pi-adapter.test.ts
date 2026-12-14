import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PiAdapter } from '../../../src/agent/pi/adapter';

describe('PiAdapter session process bookkeeping', () => {
  const adapters: PiAdapter[] = [];

  afterEach(async () => {
    await Promise.all(adapters.splice(0).map((adapter) => adapter.dispose()));
  });

  it('moves a first-run temporary key to the native session id without an alias', () => {
    const agentDir = mkdtempSync(join(tmpdir(), 'pi-adapter-'));
    writeFileSync(join(agentDir, 'models.json'), '{}');
    const adapter = new PiAdapter({ binary: process.execPath, agentDir });
    adapters.push(adapter);

    const child = { pid: 1234, kill: () => true };
    const processState = { child, exited: false, active: undefined } as never;
    const processes = (adapter as unknown as { processes: Map<string, unknown> }).processes;
    processes.set('new:run-1', processState);

    (adapter as unknown as { adoptSessionKey: (from: string, to: string, state: unknown) => void })
      .adoptSessionKey('new:run-1', 'native-session-1', processState);

    expect([...processes.keys()]).toEqual(['native-session-1']);
    expect(processes.get('native-session-1')).toBe(processState);
  });
});
