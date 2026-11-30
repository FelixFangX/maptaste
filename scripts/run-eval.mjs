import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateCorpus } from '../evals/runner.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const distEntry = resolve(root, 'dist/index.js');

if (!existsSync(distEntry)) {
  console.error('Missing dist/index.js. Run `pnpm build` before `pnpm eval`.');
  process.exit(1);
}

const { check, tasteNames, tasteSpecimen } = await import(distEntry);
const scenariosPath = resolve(root, 'evals/scenarios.json');
const outputPath = resolve(root, 'evals/results-corpus.json');

const scenarios = JSON.parse(readFileSync(scenariosPath, 'utf8'));
const report = evaluateCorpus(scenarios, { check, tasteNames, tasteSpecimen });

writeFileSync(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

console.log(
  `maptaste deterministic corpus eval: slop ${report.slopCaught}/${report.slopTotal} caught (mean ${report.meanSlopScore}), ` +
  `tastes ${report.tastesPassed}/${report.tastesTotal} passed (mean ${report.meanTasteScore}) -> evals/results-corpus.json`
);

if (report.slopCaught !== report.slopTotal || report.tastesPassed !== report.tastesTotal) {
  const failed = report.scenarios.filter(item => !item.passed);
  for (const item of failed) {
    console.error(`FAIL ${item.id} (${item.kind}): expected=[${item.expectedRules.join(',')}] fired=[${item.firedRules.join(',')}] score=${item.score}`);
  }
  process.exit(1);
}
