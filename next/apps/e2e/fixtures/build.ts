import { execFileSync } from 'node:child_process';

export default function buildWeb() {
  execFileSync(
    'pnpm',
    ['--filter', '@lyvely/web-app', 'build', '--logLevel', 'error', '--outDir', '../e2e/dist'],
    {
      stdio: 'inherit',
      env: { ...process.env, VITE_APP_API_URL: '' },
    }
  );
}
