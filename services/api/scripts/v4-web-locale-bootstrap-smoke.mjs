// Compatibility entrypoint for the superseded inline-locale-guard contract.
// The current implementation uses a shared runtime script loaded before
// Flutter bootstrap in all four mobile web portals.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const contract = fileURLToPath(new URL('../../../.ci/v4-flutter-browser-locale-contract.mjs', import.meta.url));
const result = spawnSync(process.execPath, [contract, '--self-test'], { stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
