import { beforeEach, expect, test, vi } from 'vitest';
import { api } from './client';

const json = (data: unknown) => new Response(JSON.stringify({ success: true, data }), { headers: { 'content-type': 'application/json' } });

/** Backend up; /api/robot/selftest answers `robot` (or throws when it is null). */
function backend(robot: { ready: boolean; status: string } | null) {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/health') return new Response('{"status":"ok"}');
    if (url === '/api/robot/selftest') {
      if (!robot) throw new Error('down');
      return json(robot);
    }
    return json({});
  }));
}

beforeEach(() => vi.unstubAllGlobals());

test('booth accepts sessions once the robot self-test passed', async () => {
  backend({ ready: true, status: 'passed' });
  const h = await api.health();
  expect(h.acceptingSessions).toBe(true);
  expect(h.components.robot.status).toBe('ok');
});

test.each(['testing', 'failed', 'idle'])('robot self-test %s keeps the booth in maintenance', async (status) => {
  backend({ ready: false, status });
  const h = await api.health();
  expect(h.acceptingSessions).toBe(false);
  expect(h.components.robot.status).toBe(status);
});

test('unreachable robot readiness keeps the booth in maintenance', async () => {
  backend(null);
  expect((await api.health()).acceptingSessions).toBe(false);
});

test('backend down skips the robot check', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => {
    throw new Error('down');
  }));
  const h = await api.health();
  expect(h.acceptingSessions).toBe(false);
  expect(vi.mocked(fetch).mock.calls.map(([u]) => u)).toEqual(['/health']);
});
