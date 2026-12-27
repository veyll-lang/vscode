import * as path from 'node:path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  const extensionDevelopmentPath = path.resolve(__dirname, '../../../');
  const extensionTestsPath = path.resolve(__dirname, './suite/index');
  const fixtureWorkspace = path.resolve(__dirname, '../../../test/fixtures/sample-pkg');

  await runTests({
    extensionDevelopmentPath,
    extensionTestsPath,
    launchArgs: [fixtureWorkspace, '--disable-extensions'],
  });
}

main().catch((err) => {
  console.error('Failed to run integration tests:', err);
  process.exit(1);
});
