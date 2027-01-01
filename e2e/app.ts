import { test as base, expect, type Page } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');
const FAKE_SF = path.join(__dirname, 'fake-sf');

export interface Call {
  command: string;
  args?: string[];
  stdin?: string;
  event?: 'killed';
}

export interface App {
  url: string;
  home: string;
  /** Every `sf` invocation the server has made, in order. */
  calls: () => Promise<Call[]>;
  /** The invocations of one command, e.g. `project deploy start`. */
  callsTo: (command: string) => Promise<Call[]>;
  /** Makes the fake CLI wait before answering. Keys are `command` or `org:command`. */
  delay: (delays: Record<string, number>) => Promise<void>;
}

const freePort = () =>
  new Promise<number>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

/**
 * The PATH holds only the fake CLI, Node and the system tools, and HOME is a temporary folder,
 * so a test cannot reach a real `sf`, a real org or a stored token.
 */
function environment(temp: string, port: number): NodeJS.ProcessEnv {
  const windows = process.platform === 'win32';
  const system = windows ? [path.join(process.env.SystemRoot!, 'System32')] : ['/usr/bin', '/bin'];
  const web = process.env.E2E_APP === 'next' ? 'client-next' : 'client';
  return {
    PATH: [FAKE_SF, path.dirname(process.execPath), ...system].join(path.delimiter),
    ...(windows ? { SystemRoot: process.env.SystemRoot, PATHEXT: process.env.PATHEXT } : {}),
    HOME: temp,
    USERPROFILE: temp,
    SF_CONSOLE_HOME: path.join(temp, 'console'),
    SF_CONSOLE_WEB_DIST: path.join(ROOT, web, 'dist'),
    SF_CONSOLE_NO_FAST_PATH: '1',
    SF_CONSOLE_LOG: 'off',
    FAKE_SF_DIR: temp,
    PORT: String(port),
  };
}

async function waitForServer(url: string, server: ChildProcess, output: () => string) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) break;
    try {
      if ((await fetch(`${url}/api/retrievals`)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`The server did not start.\n${output()}`);
}

export const test = base.extend<{ app: App }>({
  app: async ({}, use) => {
    const temp = await mkdtemp(path.join(os.tmpdir(), 'sf-console-e2e-'));
    await mkdir(path.join(temp, 'console'), { recursive: true });
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    let output = '';
    const server = spawn(process.execPath, [path.join(ROOT, 'server', 'dist', 'server.js')], {
      env: environment(temp, port),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', (chunk) => (output += chunk));
    server.stderr.on('data', (chunk) => (output += chunk));

    const calls = async (): Promise<Call[]> => {
      const text = await readFile(path.join(temp, 'calls.jsonl'), 'utf8').catch(() => '');
      return text.split('\n').filter(Boolean).map((line) => JSON.parse(line));
    };

    try {
      await waitForServer(url, server, () => output);
      await use({
        url,
        home: temp,
        calls,
        callsTo: async (command) => (await calls()).filter((call) => call.command === command && call.args),
        delay: (delay) => writeFile(path.join(temp, 'control.json'), JSON.stringify({ delay })),
      });
    } finally {
      const exited = new Promise((done) => server.once('exit', done));
      if (server.exitCode === null && server.kill()) await exited;
      await rm(temp, { recursive: true, force: true, maxRetries: 5 });
    }
  },
});

/** Opens a page by its `#/` address and waits until the shell has an org. */
export async function open(page: Page, app: App, hash = 'overview') {
  await page.goto(`${app.url}/#/${hash}`);
  await expect(page.getByRole('button', { name: 'Open application navigation' })).toBeVisible();
}

/** Switches org through the command palette, without reloading the page. */
export async function switchOrg(page: Page, org: string) {
  await page.keyboard.press('ControlOrMeta+k');
  const palette = page.getByRole('dialog');
  await palette.getByRole('textbox').fill(`Switch to ${org}`);
  await page.keyboard.press('Enter');
  await expect(palette).toHaveCount(0);
}

/** Navigates inside the running app, as a link or the sidebar would. */
export async function goTo(page: Page, hash: string) {
  await page.evaluate((next) => (window.location.hash = `#/${next}`), hash);
}

export { expect };
