import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

export const PORT = 8799;
export const FIXTURE_ENV = 'REVIEWER_E2E_FIXTURE';

const ROOT = process.cwd();
const WAIT_MS = 30_000;
const POLL_MS = 100;

const portOpen = (): Promise<boolean> => new Promise((resolve) => {
  const socket = net.connect(PORT, '127.0.0.1');

  socket.once('connect', () => {
    socket.destroy();
    resolve(true);
  });

  socket.once('error', () => resolve(false));
});

const sleep = (ms: number) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const answers = async (): Promise<boolean> => {
  try {
    return (await fetch(`http://127.0.0.1:${PORT}/api/state`)).ok;
  } catch {
    return false;
  }
};

const waitForServer = async (server: ChildProcess, tries = WAIT_MS / POLL_MS): Promise<void> => {
  if (server.exitCode !== null || server.signalCode !== null) {
    const how = server.exitCode ?? server.signalCode;
    throw new Error(`The server stopped (${how}) before it answered on ${PORT}.`);
  }

  if (await answers()) {
    return;
  }

  if (tries <= 0) {
    throw new Error(`The server did not answer on ${PORT} within ${WAIT_MS / 1000} seconds.`);
  }

  await sleep(POLL_MS);
  await waitForServer(server, tries - 1);
};

const setup = async () => {
  if (await portOpen()) {
    throw new Error(
      `Port ${PORT} is already in use: stop what listens on it, then run the tests again.`,
    );
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reviewer-e2e-'));
  let server: ChildProcess | undefined;

  const stop = () => {
    server?.kill();
    fs.rmSync(dir, { recursive: true, force: true });
  };

  process.once('exit', stop);

  try {
    const fixture = path.join(dir, 'books');

    execFileSync(
      'python3',
      [path.join(ROOT, 'tests/e2e/make_fixture.py'), fixture],
      { stdio: 'inherit' },
    );

    process.env[FIXTURE_ENV] = fixture;

    server = spawn('python3', [
      path.join(ROOT, 'server.py'),
      '--port', String(PORT),
      '--no-open',
      '--no-update-check',
      '--settings', path.join(dir, 'settings.json'),
    ], { stdio: 'inherit' });

    await waitForServer(server);
  } catch (error) {
    stop();
    throw error;
  }

  return async () => {
    process.off('exit', stop);
    stop();
  };
};

export default setup;
