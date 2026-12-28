import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';

import { startFixtureServer } from './fixture-server.ts';
import { loadWorkspaceEnv, resolveSetup, WORKSPACE_DIR } from './workspace.ts';

loadWorkspaceEnv();
const parameters = process.argv.slice(2);
const setup = resolveSetup(parameters);
const outputDir = join(
  WORKSPACE_DIR,
  '../maestro-output',
  new Date().toISOString().replaceAll(/[:.]/g, '-'),
);

await using fixtures = await startFixtureServer(setup);
const environment: NodeJS.ProcessEnv = { ...process.env, MAESTRO_FIXTURE_URL: fixtures?.url ?? '' };
delete environment.DATABASE_URL;
const maestro = spawn(
  'maestro',
  [
    'test',
    '--test-output-dir',
    outputDir,
    '--format',
    'HTML',
    '--output',
    join(outputDir, 'report.html'),
    ...parameters,
    WORKSPACE_DIR,
  ],
  {
    stdio: 'inherit',
    env: environment,
  },
);

const [code] = await once(maestro, 'exit');
process.exitCode = typeof code === 'number' ? code : 1;
