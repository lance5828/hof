// Runs the failure alert script exactly as written in sync-calendar.yml, with a fake
// GitHub and a fake Telegram.
import { afterEach, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const yml = readFileSync(new URL('../workflows/sync-calendar.yml', import.meta.url), 'utf8').replaceAll('\r\n', '\n');

// Pulls the indented text under `script: |` out of the workflow file.
function alertScript() {
  const lines = yml.split('\n');
  const at = lines.findIndex((l) => /^\s*script: \|$/.test(l));
  expect(at, 'the workflow has an inline alert script').toBeGreaterThan(-1);
  const indent = lines[at].search(/\S/);
  const rest = lines.slice(at + 1);
  const end = rest.findIndex((l) => l.trim() && l.search(/\S/) <= indent);
  return rest.slice(0, end === -1 ? undefined : end).join('\n');
}

const NOW = '2026-12-22T10:00:00Z';
const run = (id, conclusion, created_at) => ({ id, conclusion, created_at });

async function alertFor(previousRuns, { telegram = { ok: true, status: 200 } } = {}) {
  vi.useFakeTimers({ now: new Date(NOW) });
  const fetch = vi.fn(async () => telegram);
  vi.stubGlobal('fetch', fetch);
  vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
  vi.stubEnv('TELEGRAM_CHAT_ID', 'test-chat');
  const github = { rest: { actions: { listWorkflowRuns: async () => {
    if (previousRuns instanceof Error) throw previousRuns;
    return { data: { workflow_runs: [run(100, null, NOW), ...previousRuns] } };
  } } } };
  const context = { runId: 100, serverUrl: 'https://github.com', repo: { owner: 'o', repo: 'r' } };
  const core = { info: vi.fn(), warning: vi.fn(), setFailed: vi.fn() };
  const AsyncFunction = (async () => {}).constructor;
  await new AsyncFunction('github', 'context', 'core', alertScript())(github, context, core);
  return { messages: fetch.mock.calls.map((c) => JSON.parse(c[1].body).text), core };
}
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

test('the first failure sends one alert with a link to the run', async () => {
  const { messages } = await alertFor([run(99, 'success', '2026-12-22T09:30:00Z')]);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toContain('https://github.com/o/r/actions/runs/100');
});

test('a repeat failure the same day stays quiet', async () => {
  expect((await alertFor([run(99, 'failure', '2026-12-22T09:30:00Z')])).messages).toEqual([]);
});

test('a cancelled run in between does not count as a recovery', async () => {
  const runs = [run(99, 'cancelled', '2026-12-22T09:30:00Z'), run(98, 'failure', '2026-12-22T09:00:00Z')];
  expect((await alertFor(runs)).messages).toEqual([]);
});

test('a failure that is still going the next day alerts again', async () => {
  expect((await alertFor([run(99, 'failure', '2026-12-21T23:30:00Z')])).messages).toHaveLength(1);
});

test('it alerts when the run history cannot be read', async () => {
  expect((await alertFor(new Error('GitHub is down'))).messages).toHaveLength(1);
});

test('a refused Telegram message is noted without its details, since the logs are public', async () => {
  const { core } = await alertFor([], { telegram: { ok: false, status: 400 } });
  expect(core.warning).toHaveBeenCalledWith('Telegram send failed: 400');
});
