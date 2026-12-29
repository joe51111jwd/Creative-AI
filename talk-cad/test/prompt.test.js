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

test('Claude is told to make one body hollow, and to model an inside it was shown', () => {
  const prompt = buildPrompt({ part: emptyPart() });
  const steps = prompt.slice(prompt.indexOf('\nSTEPS'), prompt.indexOf('\nLIMITS'));
  assert.match(steps, /"hollow":\{"t":"wall","open":\["-Z"\]\}/);
  assert.match(steps, /housings, covers, channels and arms whose inside can be seen in a picture/);
  assert.match(steps, /shown the inside of something, model it.*\n?.*A note about it is not enough/);
});

const conversation = (input) => {
  const prompt = buildPrompt({ part: emptyPart(), ...input });
  return prompt.slice(prompt.indexOf('---- THE CONVERSATION'), prompt.indexOf('---- PICTURES'));
};

test('what Claude asked is listed oldest first, with repeats counted', () => {
  const same = ['Close the stapler, then show me the top.', 'close the stapler then show me the top', 'Close the stapler, then show me the TOP!'];
  const repeated = conversation({ asks: same, lastAsk: same[2] });
  assert.equal(repeated.match(/show me the top/gi).length, 1);
  assert.match(repeated, /You have already asked, oldest first:\n- Close the stapler, then show me the TOP! \(3 times\)\n/);
  assert.match(conversation({ asks: ['Show the top.', 'Show the base.', 'Show the hinge.'] }), /oldest first:\n- Show the top\.\n- Show the base\.\n- Show the hinge\.\n/);
  assert.match(conversation({ asks: ['Show the top.', 'Show the base.', 'Show the top.'] }), /oldest first:\n- Show the base\.\n- Show the top\. \(2 times\)\n/, 'the latest is always last');
  assert.doesNotMatch(conversation({ asks: [] }), /asked|asks/);
});

test('a question of the page itself is told apart from what Claude asked', () => {
  const both = conversation({ asks: ['Show the top.'], lastAsk: 'Next, measure this: width.' });
  assert.match(both, /oldest first:\n- Show the top\.\n\nThe page itself now asks them: Next, measure this: width\./);
});

test('Claude is told to stop repeating itself, and that words need no question', () => {
  const prompt = buildPrompt({ part: emptyPart(), task: 'words' });
  assert.match(prompt, /Never ask for something that is twice or more in the list/);
  assert.match(prompt.slice(prompt.indexOf('---- NOW')), /\{"ask"\} is optional/);
});

test('a phrase that changed nothing is read together with the new words', () => {
  const talk = [{ who: 'person', text: 'staple part', fresh: true }];
  assert.match(conversation({ talk, unfinished: ['the circles on the'] }), /read them together:\nthe circles on the\n\nNEW words:\nstaple part\n/);
  assert.doesNotMatch(conversation({ talk }), /read them together/);
  assert.doesNotMatch(conversation({ unfinished: ['the circles on the'] }), /read them together/, 'only new words can finish it');
});
