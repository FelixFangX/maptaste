function round2(value) {
  return Math.round(value * 100) / 100;
}

function uniqueRules(findings) {
  const seen = new Set();
  const ids = [];
  for (const finding of findings) {
    if (!seen.has(finding.id)) {
      seen.add(finding.id);
      ids.push(finding.id);
    }
  }
  return ids;
}

/**
 * Deterministic corpus evaluator.
 * Runs `check()` against all hostile/slop scenarios and all built-in named taste specimens.
 * Does NOT prove live model obedience or MapLibre GL style spec validity.
 */
export function evaluateCorpus(slopScenarios, deps) {
  const { check, tasteNames, tasteSpecimen } = deps;

  const slopResults = slopScenarios.map(scenario => {
    const result = check(scenario.style, { taste: scenario.taste });
    const firedRules = uniqueRules(result.findings);
    const missingRules = scenario.expectedRules.filter(id => !firedRules.includes(id));
    const passed = missingRules.length === 0 && result.findings.length > 0;
    return {
      id: scenario.id,
      kind: 'slop',
      taste: scenario.taste,
      title: scenario.title,
      expectedRules: [...scenario.expectedRules],
      firedRules,
      missingRules,
      passed,
      score: result.score,
      blockingErrors: result.coverage.blockingErrors,
      unresolved: result.coverage.unresolved,
      summary: result.summary,
    };
  });

  const tasteResults = tasteNames.map(taste => {
    const style = tasteSpecimen(taste);
    const result = check(style, { taste });
    const firedRules = uniqueRules(result.findings);
    const passed = result.coverage.blockingErrors === 0 && result.findings.length === 0;
    return {
      id: `taste-${taste}`,
      kind: 'taste-control',
      taste,
      title: `Built-in taste specimen: ${taste}`,
      expectedRules: [],
      firedRules,
      missingRules: [],
      passed,
      score: result.score,
      blockingErrors: result.coverage.blockingErrors,
      unresolved: result.coverage.unresolved,
      summary: result.summary,
    };
  });

  const slopCaught = slopResults.filter(item => item.passed).length;
  const slopTotal = slopResults.length;
  const tastesPassed = tasteResults.filter(item => item.passed).length;
  const tastesTotal = tasteResults.length;
  const meanSlopScore = slopTotal > 0
    ? round2(slopResults.reduce((sum, item) => sum + item.score, 0) / slopTotal)
    : 0;
  const meanTasteScore = tastesTotal > 0
    ? round2(tasteResults.reduce((sum, item) => sum + item.score, 0) / tastesTotal)
    : 0;

  return {
    kind: 'deterministic-corpus',
    provesModelObedience: false,
    provesStyleSpecValidity: false,
    unsupported: [
      'live model obedience',
      'MapLibre GL style spec validation',
      'runtime tile, glyph, or hillshade rendering',
    ],
    slopCaught,
    slopTotal,
    tastesPassed,
    tastesTotal,
    meanSlopScore,
    meanTasteScore,
    scenarios: [...slopResults, ...tasteResults],
  };
}
