import { execSync } from 'node:child_process';
import path from 'node:path';

/** Builds the server and whichever web app is under test: `E2E_APP=next` picks the Vue one. */
export default function globalSetup() {
  const web = process.env.E2E_APP === 'next' ? '@sf-console/web-next' : '@sf-console/web';
  const root = path.resolve(__dirname, '..');
  for (const workspace of ['@sf-console/server', web]) {
    execSync(`npm run build -w ${workspace}`, { cwd: root, stdio: 'inherit' });
  }
}
