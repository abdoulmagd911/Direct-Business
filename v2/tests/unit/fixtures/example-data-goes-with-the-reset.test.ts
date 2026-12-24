import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fates, type Scope } from '../../../scripts/ops/reset.mjs';

// The example data of scripts/fixtures/enrich-test-data.mjs is for trying the pages out: the go-live reset takes it (V815).
// Which tables a run really fills is read from the log by scripts/fixtures/enrich-prove-local.mjs, on this machine only.
// Sabotage: tests/sabotage/fixtures-guard.mjs.
const fate = fates(JSON.parse(fs.readFileSync('scripts/ops/reset-scope.json', 'utf8')) as Scope);

describe('the go-live reset', () => {
  it('takes the example data of Pipeline, Projects and Reports', () => {
    const filled = [
      'pipeline.deal',
      'pipeline.tender',
      'pipeline.opportunity',
      'pipeline.stage_change',
      'work.project',
      'work.project_health',
      'work.task',
      'report.report',
      'report.line',
    ];
    expect(filled.filter((t) => fate.get(t)?.fate !== 'wipe')).toEqual([]);
  });
  it('keeps what those pages are set up with', () => {
    const setUp = ['pipeline.board', 'pipeline.stage', 'work.project_status', 'report.kind', 'report.section'];
    expect(setUp.filter((t) => fate.get(t)?.fate !== 'keep')).toEqual([]);
  });
});
