import * as path from 'node:path';
import * as fs from 'node:fs';
import Mocha from 'mocha';

export async function run(): Promise<void> {
  const mocha = new Mocha({ ui: 'tdd', color: true, timeout: 15_000 });
  const testsRoot = path.resolve(__dirname);

  for (const entry of fs.readdirSync(testsRoot)) {
    if (entry.endsWith('.test.js')) {
      mocha.addFile(path.join(testsRoot, entry));
    }
  }

  return new Promise((resolve, reject) => {
    mocha.run((failures) => {
      if (failures > 0) {
        reject(new Error(`${failures} integration test(s) failed.`));
      } else {
        resolve();
      }
    });
  });
}
