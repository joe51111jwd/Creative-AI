import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyPart } from '../src/model.js';
import { buildPrompt } from '../src/prompt.js';

test('Claude is told how and when to round a step', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const steps = prompt.slice(prompt.indexOf('\nSTEPS'), prompt.indexOf('\nLIMITS'));
  assert.match(steps, /"round":"edge_r"/);
  assert.match(steps, /"round":\{"r":"edge_r","edges":SELECT\}/);
  assert.match(steps, /Prefer it over a later fillet/);
  assert.match(steps, /only for edges that exist once steps are joined/);
  assert.match(prompt, /outer edges in the pictures are sharp or soft/);
  assert.match(prompt, /Moulded and cast bodies .* without being told/);
});
