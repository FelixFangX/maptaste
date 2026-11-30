import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check, tasteNames, tasteSpecimen } from '../src/index.js';
import { evaluateCorpus } from '../evals/runner.mjs';

const scenarios = JSON.parse(
  readFileSync(new URL('../evals/scenarios.json', import.meta.url), 'utf8'),
);
const committed = JSON.parse(
  readFileSync(new URL('../evals/results-corpus.json', import.meta.url), 'utf8'),
);

describe('deterministic corpus eval harness', () => {
  it('matches committed evals/results-corpus.json with zero drift', () => {
    const live = evaluateCorpus(scenarios, { check, tasteNames, tasteSpecimen });
    expect(live).toEqual(committed);
  });

  it('catches all 10 slop scenarios and passes all 6 clean taste specimens', () => {
    const live = evaluateCorpus(scenarios, { check, tasteNames, tasteSpecimen });

    expect(live.kind).toBe('deterministic-corpus');
    expect(live.provesModelObedience).toBe(false);
    expect(live.slopTotal).toBe(10);
    expect(live.slopCaught).toBe(10);
    expect(live.tastesTotal).toBe(6);
    expect(live.tastesPassed).toBe(6);
    expect(live.meanTasteScore).toBe(100);
    expect(live.meanSlopScore).toBeLessThan(live.meanTasteScore);

    const slop = live.scenarios.filter(item => item.kind === 'slop');
    const controls = live.scenarios.filter(item => item.kind === 'taste-control');
    expect(slop).toHaveLength(10);
    expect(controls).toHaveLength(6);

    for (const item of slop) {
      expect(item.passed, `${item.id} missing [${item.missingRules.join(', ')}]`).toBe(true);
      expect(item.missingRules, item.id).toEqual([]);
      expect(item.firedRules.length, item.id).toBeGreaterThan(0);
    }

    for (const item of controls) {
      expect(item.passed, item.id).toBe(true);
      expect(item.blockingErrors, item.id).toBe(0);
      expect(item.firedRules, item.id).toEqual([]);
      expect(item.score, item.id).toBe(100);
    }
  });
});
