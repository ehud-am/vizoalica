import { describe, expect, it, vi } from 'vitest';
import { Vault } from '../../local-ops-api/src/environments/vault.js';
import { learningModeCommand, type LearningModeDeps } from '../src/learning-mode-command.js';
import { defaultBackends, fakeWorkers, SECRETS, type FakeBackend } from './mcp-support.js';
import { tempHome, writePrivate } from './support.js';

function setup(backends: Record<string, FakeBackend> = defaultBackends()) {
  const home = tempHome();
  writePrivate(home, 'environments.json', {
    version: 1,
    environments: {
      prod: { url: 'https://prod.workers.test', role: 'admin', secret: SECRETS.prod }
    }
  });
  const { fetchMock } = fakeWorkers(backends);
  const out: string[] = [];
  const err: string[] = [];
  const deps: LearningModeDeps = {
    home,
    version: '9.9.0',
    assetDir: '/assets/dist',
    out: (text) => void out.push(text),
    err: (text) => void err.push(text),
    vault: new Vault(vi.fn() as never),
    fetch: fetchMock as never,
    now: () => new Date('2026-12-02T10:00:00Z')
  };
  return { deps, text: () => out.join(''), errors: () => err.join('') };
}

describe('vizoalica deploy --status and --learning-mode', () => {
  it('reports the window: off, open, not yet open, closed', async () => {
    const off = setup();
    expect(await learningModeCommand(['status', 'prod'], off.deps)).toBe(0);
    expect(off.text()).toContain('is off');
    expect(off.text()).toContain('Backend version:');
    expect(off.text()).toContain('Database schema:');
    expect(off.text()).toContain('Health:');
    const window = (start: string, end: string) => ({
      prod: {
        ...defaultBackends().prod!,
        learn: { startUtc: start, endUtc: end, days: 14, samplePercent: 10 }
      }
    });
    const open = setup(window('2026-12-01T00:00:00.000Z', '2026-12-15T00:00:00.000Z'));
    await learningModeCommand(['status', 'prod'], open.deps);
    expect(open.text()).toContain(
      'is open: 2026-12-01 to 2026-12-15 UTC (14 days), 10% of visits describe their pages'
    );
    const early = setup(window('2026-12-05T00:00:00.000Z', '2026-12-19T00:00:00.000Z'));
    await learningModeCommand(['status', 'prod'], early.deps);
    expect(early.text()).toContain('not open yet');
    const closed = setup(window('2026-11-01T00:00:00.000Z', '2026-11-15T00:00:00.000Z'));
    await learningModeCommand(['status', 'prod'], closed.deps);
    expect(closed.text()).toContain('closed');
  });

  it('shows the variables to set, with defaults and checks', async () => {
    const t = setup();
    expect(await learningModeCommand(['enable', 'prod'], t.deps)).toBe(0);
    expect(t.text()).toContain('VIZOALICA_LEARN_START = 2026-12-02');
    expect(t.text()).toContain('VIZOALICA_LEARN_DAYS = 14');
    expect(t.text()).toContain('VIZOALICA_LEARN_SAMPLE = 10');
    const custom = setup();
    expect(
      await learningModeCommand(
        ['enable', 'prod', '--start', '2027-01-10', '--duration', '30', '--sample-percent', '25'],
        custom.deps
      )
    ).toBe(0);
    expect(custom.text()).toContain('VIZOALICA_LEARN_SAMPLE = 25');
    for (const bad of [
      ['--duration', '400'],
      ['--sample-percent', '0'],
      ['--start', 'soon']
    ]) {
      const refused = setup();
      expect(await learningModeCommand(['enable', 'prod', ...bad], refused.deps)).toBe(1);
    }
    const disable = setup();
    expect(await learningModeCommand(['disable', 'prod'], disable.deps)).toBe(0);
    expect(disable.text()).toContain('delete the variable VIZOALICA_LEARN_START');
    expect(disable.text()).toContain('Nothing was changed');
  });

  it('prints help, rejects what it does not know, and explains an unreachable backend', async () => {
    const t = setup();
    expect(await learningModeCommand([], t.deps)).toBe(0);
    expect(t.text()).toContain('never field values');
    expect(await learningModeCommand(['wipe', 'prod'], t.deps)).toBe(1);
    expect(await learningModeCommand(['status'], t.deps)).toBe(1);
    expect(await learningModeCommand(['status', 'prod', '--duration', '3'], t.deps)).toBe(1);
    const down = setup({ prod: { fail: 'network' } });
    expect(await learningModeCommand(['status', 'prod'], down.deps)).toBe(1);
    expect(down.errors()).toContain('vizoalica env check prod');
  });
});
