import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
it('returns correct CLI exit codes and JSON', async () => {
 execFileSync('pnpm',['build']);
 const pkg = JSON.parse(readFileSync('package.json','utf8')) as { version: string; bin: Record<string, string>; scripts: { prepublishOnly: string } };
 expect(pkg.version).toBe('0.1.0');
 expect(pkg.bin).toEqual({ maptaste: 'dist/cli.js', 'maptaste-mcp': 'dist/mcp/server.js' });
 expect(pkg.scripts.prepublishOnly).toMatch(/build/);
 for (const file of Object.values(pkg.bin)) {
  expect(readFileSync(file, 'utf8').startsWith('#!/usr/bin/env node')).toBe(true);
  expect(spawnSync(process.execPath, ['--check', file]).status).toBe(0);
 }
 const run=(args:string[])=>spawnSync(process.execPath,['dist/cli.js',...args],{encoding:'utf8'});
 const bad=run(['check','test/fixtures/bad-style.json','--format','json']);expect(bad.status).toBe(1);expect(JSON.parse(bad.stdout).score).toBeLessThan(100);
 expect(run(['check','test/fixtures/good-style.json']).status).toBe(0);
 expect(run(['check','missing.json']).status).toBe(2);
 expect(run(['check','test/fixtures/good-style.json','--pack','invalid']).status).toBe(2);
 expect(run(['check','test/fixtures/good-style.json','--taste','nope']).status).toBe(2);
 expect(run(['check','test/fixtures/good-style.json','--pack','global','--taste','cn-metro']).status).toBe(2);
 const tastes = run(['tastes']);
 expect(tastes.status).toBe(0);
 for (const name of ['ink-paper', 'night-ops', 'civic', 'editorial', 'cn-metro', 'terrain-quiet']) expect(tastes.stdout).toContain(name);
 const tokens = run(['tokens','--taste','editorial','--format','json']);
 expect(tokens.status).toBe(0);
 expect(JSON.parse(tokens.stdout).id).toBe('editorial');
 expect(JSON.parse(tokens.stdout).rules).toContain('3 text layers');
 const example = run(['example','--taste','night-ops']);
 expect(example.status).toBe(0);
 expect(JSON.parse(example.stdout).metadata['maptaste:taste']).toBe('night-ops');
 const out = mkdtempSync(join(tmpdir(), 'maptaste-apply-'));
 const applied = run(['apply','--taste','editorial','--out', out]);
 expect(applied.status).toBe(0);
 expect(JSON.parse(readFileSync(join(out, 'editorial.tokens.json'), 'utf8')).stage.type).toBe('italic-headline');
 expect(JSON.parse(readFileSync(join(out, 'editorial.style.json'), 'utf8')).metadata['maptaste:taste']).toBe('editorial');
 const tasted = run(['check','test/fixtures/tastes/terrain-quiet.json','--taste','terrain-quiet','--format','json']);
 expect(tasted.status).toBe(0);
 expect(JSON.parse(tasted.stdout).score).toBe(100);
 expect(JSON.parse(tasted.stdout).taste).toBe('terrain-quiet');
 expect(run(['check','test/fixtures/tastes/rainbow.json','--taste','civic']).status).toBe(1);
 const hsl = run(['check','test/fixtures/hsl-fill.json','--format','json']);
 expect(hsl.status).toBe(0);
 const hslBody = JSON.parse(hsl.stdout);
 expect(hslBody.findings.some((finding: { id: string }) => finding.id === 'MT014')).toBe(false);
 expect(hslBody.findings.some((finding: { id: string }) => finding.id === 'MT006')).toBe(true);
 expect(hslBody.coverage.unresolved).toBe(0);
 const unsupported = run(['check','test/fixtures/unsupported-color.json','--format','json']);
 expect(unsupported.status).toBe(0);
 const unsupportedBody = JSON.parse(unsupported.stdout);
 expect(unsupportedBody.findings.some((finding: { id: string }) => finding.id === 'MT001')).toBe(false);
 expect(unsupportedBody.findings.some((finding: { id: string; evidence?: string }) => finding.id === 'MT014' && finding.evidence?.includes('color is outside'))).toBe(true);
 expect(unsupportedBody.score).toBeLessThan(100);
 const unsupportedText = run(['check','test/fixtures/unsupported-color.json']);
 expect(unsupportedText.status).toBe(0);
 expect(unsupportedText.stdout).toContain('INFO MT014 layers[1].paint.fill-color:');
 expect(unsupportedText.stdout).toContain('  evidence: color is outside');
 expect(unsupportedText.stdout).toContain('  remedy: Use a hex');
 expect(unsupportedText.stdout).toContain('Coverage: No blocking taste errors.');
 expect(unsupportedText.stdout).toContain('Not a MapLibre style validation.');
 expect(unsupportedBody.coverage.blockingErrors).toBe(0);
 expect(unsupportedBody.coverage.unresolved).toBeGreaterThan(0);
 expect(run(['check','test/fixtures/good-style.json','--pack','cn']).status).toBe(0);
 expect(run(['mcp','--extra']).status).toBe(2);

 // `maptaste fix` CLI tests
 const fixDir = mkdtempSync(join(tmpdir(), 'maptaste-fix-'));
 try {
  const fixedJson = run(['fix', 'test/fixtures/bad-style.json', '--taste', 'ink-paper', '--format', 'json']);
  expect(fixedJson.status).toBe(0);
  const fixPayload = JSON.parse(fixedJson.stdout);
  expect(fixPayload.before.coverage.blockingErrors).toBe(1);
  expect(fixPayload.after.coverage.blockingErrors).toBe(0);
  expect(fixPayload.after.score).toBeGreaterThan(fixPayload.before.score);
  expect(fixPayload.applied.length).toBeGreaterThan(0);

  const fixedText = run(['fix', 'test/fixtures/tastes/rainbow.json', '--taste', 'civic']);
  expect(fixedText.status).toBe(0);
  expect(fixedText.stdout).toContain('FIXED MT001');
  expect(fixedText.stdout).toContain('Score:');

  const copyPath = join(fixDir, 'style.json');
  copyFileSync('test/fixtures/tastes/rainbow.json', copyPath);
  const writtenInPlace = run(['fix', copyPath, '--taste', 'civic', '--write', '--format', 'json']);
  expect(writtenInPlace.status).toBe(0);
  expect(JSON.parse(writtenInPlace.stdout).wrote).toBe(copyPath);
  expect(run(['check', copyPath, '--taste', 'civic']).status).toBe(0);

  const outStylePath = join(fixDir, 'fixed-out.json');
  const writtenOut = run(['fix', 'test/fixtures/tastes/rainbow.json', '--taste', 'ink-paper', '--out', outStylePath]);
  expect(writtenOut.status).toBe(0);
  expect(run(['check', outStylePath, '--taste', 'ink-paper']).status).toBe(0);
  expect(run(['fix', copyPath, '--write', '--out', outStylePath]).status).toBe(2);

  // `maptaste classify` CLI tests
  const clsCsv = run(['classify', '--values', '1,2,3,50,51,52,200,201,202', '--method', 'jenks', '--classes', '3', '--taste', 'civic', '--property', 'rate', '--format', 'json']);
  expect(clsCsv.status).toBe(0);
  const clsPayload = JSON.parse(clsCsv.stdout);
  expect(clsPayload.breaks).toEqual([50, 200]);
  expect(clsPayload.taste).toBe('civic');
  expect(clsPayload.property).toBe('rate');
  expect(clsPayload.expression[0]).toBe('case');

  const clsText = run(['classify', '--values', '1,2,3,50,51,52', '--classes', '2']);
  expect(clsText.status).toBe(0);
  expect(clsText.stdout).toContain('Taste: ink-paper');
  expect(clsText.stdout).toContain('Expression:');

  const geoPath = join(fixDir, 'tracts.geojson');
  writeFileSync(geoPath, JSON.stringify({
   type: 'FeatureCollection',
   features: [
    { type: 'Feature', properties: { pop: 10 }, geometry: null },
    { type: 'Feature', properties: { pop: 20 }, geometry: null },
    { type: 'Feature', properties: { pop: 30 }, geometry: null },
    { type: 'Feature', properties: { pop: 400 }, geometry: null },
    { type: 'Feature', properties: { pop: null }, geometry: null },
   ],
  }));
  const clsGeo = run(['classify', geoPath, '--property', 'pop', '--classes', '2', '--format', 'json']);
  expect(clsGeo.status).toBe(0);
  expect(JSON.parse(clsGeo.stdout).stats.count).toBe(4);
  expect(run(['classify']).status).toBe(2);
  expect(run(['classify', '--values', '1,2', '--method', 'invalid']).status).toBe(2);
 } finally {
  rmSync(fixDir, { recursive: true, force: true });
 }

 const mcp = spawn(process.execPath, ['dist/cli.js', 'mcp'], { stdio: ['pipe', 'pipe', 'pipe'] });
 let stderr = '';
 mcp.stderr?.on('data', chunk => { stderr += String(chunk); });
 await new Promise(resolve => setTimeout(resolve, 500));
 expect(mcp.exitCode, stderr).toBeNull();
 mcp.kill();
}, 20_000);
