import { execSync } from 'node:child_process';
import path from 'node:path';

/** Builds the server and the web app, which the tests run as they ship. */
export default function globalSetup() {
  const root = path.resolve(__dirname, '..');
  for (const workspace of ['@sf-console/server', '@sf-console/web']) {
    execSync(`npm run build -w ${workspace}`, { cwd: root, stdio: 'inherit' });
  }
}
