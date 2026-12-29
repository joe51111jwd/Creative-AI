// Which side a sentence says is being shown, and which it talks about.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainWords } from '../src/model.js';
import { VIEWS, insideAsked, movementShown, movementWords, nearestView, overAsked, sideAsked, sideShown, sidesMentioned, turnAsked, viewAsked, viewFrom } from '../src/sides.js';

const check = (cases) => {
  for (const [sentence, side] of cases) assert.equal(sideShown(sentence), side, sentence);
};

test('saying which side is shown gives that side', () => check([
  ["That's more the back", 'back'],
  ["Oh also let's check out the bottom", 'bottom'],
  ["Let's look at the front look at that front of the skateboard", 'front'],
  ["That's the side profile", 'edge'],
  ['And that’s the back of it.', 'back'],
  ['right side', 'right'],
  ['this is the right side', 'right'],
  ['Okay, this is the right', 'right'],
]));

test('the short ways of saying it still work', () => check([
  ['back', 'back'],
  ['the top', 'top'],
  ['okay now the left side', 'left'],
  ['this is the back', 'back'],
  ['underneath', 'bottom'],
  ['Edge-on', 'edge'],
  ['holes', 'details'],
]));

test('a side that is only mentioned gives nothing', () => check([
  ['Right', null],
  ['Okay, right.', null],
  ["That's right", null],
  ['Right here', null],
  ['The hinge right', null],
  ["That's the right size", null],
  ["There's a hole in the bottom", null],
  ['No good see the spring back there', null],
  ["That's the back hinge", null],
  ['back there', null],
]));

test('correcting a side gives the one that is affirmed, with or without the commas', () => {
  for (const [sentence, side] of [
    ["That's the back, not the front.", 'back'],
    ['No, this is the left side, not the right.', 'left'],
    ["This isn't the front, it's the back.", 'back'],
    ["That's not the top, that's the bottom.", 'bottom'],
    ['No, that’s the right side, not the left-hand side.', 'right'],
    ['It is not the bottom, but the top.', 'top'],
    ["That's the back of the tape measure, not the front.", 'back'],
    ["Wait, that's actually the underside, not the top.", 'bottom'],
    ["That's not the back, this is the inside.", 'inside'],
    ["That's not the front, that's the back, so there's a hole.", 'back'],
    ["That's not the front.", null],
    ["No, this isn't the left side.", null],
    ["That's not the front, not the back.", null],
    ["That's not the front or the back.", null],
    ["That's the front and the back.", null],
    ["That's the front, and that's the back.", null],
    ['This is the left or the right.', null],
    ["That's right, not the left.", null],
    ["That's the back hinge, not the front hinge.", null],
    ["That's not the front, that's the back hinge.", null],
    ["That's not the front, but the back is flat.", null],
    ['The hole is on the back, not the front.', null],
  ]) {
    check([[sentence, side], [sentence.replaceAll(',', ''), side], [plainWords(sentence), side]]);
  }
});

test('so do the ways they say it in a recording, for every side', () => {
  check([
    ['This is what the front looks like', 'front'],
    ['So the front looks like', 'front'],
    ['Look at this you can also see the front of the stapler', 'front'],
    ['This is what the front of the stapler looks like.', 'front'],
    ['the front looks like it is too flat', null],
    ['you can see right here', null],
    ['Look at this you can also see the back hinge', null],
  ]);
  for (const [name, side] of [['front', 'front'], ['back', 'back'], ['left side', 'left'], ['right', 'right'], ['top', 'top'], ['bottom', 'bottom'], ['side profile', 'edge']]) {
    check([[`This is what the ${name} looks like`, side], [`So the ${name} looks like`, side], [`Look at this you can also see the ${name} of the stapler`, side]]);
  }
});

test('a side they talk about is known by its name', () => {
  for (const [sentence, ...sides] of [
    ['the front is too flat', 'front'],
    ['The front should be rounder', 'front'],
    ['Make the top flatter, and the back too', 'top', 'back'],
    ['the front and back are too flat', 'front', 'back'],
    ['the left and right sides are the same', 'left', 'right'],
    ["There's a hole in the bottom", 'bottom'],
    ['the right side is longer', 'right'],
    ['The side profile is wrong', 'edge'],
    ['Right, make it longer'],
    ["That's right"],
    ['the hinge right there'],
    ["That's the right size"],
    ['the top hinge is too big'],
    ['the front edge is sharp'],
    ['it slides back and forth'],
    ['the front, right, that one', 'front'],
  ]) assert.deepEqual(sidesMentioned(sentence), sides, sentence);
});

test('our, my, its and your count like the', () => {
  check([
    ["Okay um here's our bottom", 'bottom'],
    ["here's our bottom", 'bottom'],
    ['This is my front', 'front'],
    ["That's its back", 'back'],
    ['this is your left side', 'left'],
    ['This is what our front looks like', 'front'],
    ["Here's our top hinge", null],
    ['our top hinge', null],
    ["That's my right size", null],
    ['Your right', null],
    ["You're right", null],
    ["It's back there", null],
  ]);
  for (const [sentence, ...sides] of [
    ["Okay um here's our bottom", 'bottom'],
    ['This is my front.', 'front'],
    ["That's its back", 'back'],
    ['your left side is too flat', 'left'],
    ['our top and bottom are flat', 'top', 'bottom'],
    ['its left and right are flat', 'left', 'right'],
    ['your right side is too flat', 'right'],
    ['our top hinge is loose'],
    ['Your right, that is better'],
    ["you're right"],
    ["it's back again"],
  ]) assert.deepEqual(sidesMentioned(sentence), sides, sentence);
});

test('the left-hand side is the left side, but a hand is no side', () => {
  for (const side of ['left', 'right']) {
    for (const name of [`${side} hand side`, `${side}-hand side`]) {
      for (const lead of ['this is the', "here's the", 'here is the']) {
        check([[`${lead} ${name}`, side]]);
        assert.deepEqual(sidesMentioned(`${lead} ${name}`), [side], `${lead} ${name}`);
      }
      assert.deepEqual(sidesMentioned(`The ${name} is too flat`), [side], name);
    }
  }
  for (const sentence of ['in my left hand', 'I hold it in the right hand', 'the left hand hole', 'Right']) {
    check([[sentence, null]]);
    assert.deepEqual(sidesMentioned(sentence), [], sentence);
  }
});

test('the inside counts as a side, but not as a place', () => {
  check([
    ['this is the inside', 'inside'],
    ['Here is the inside.', 'inside'],
    ['This is what the inside looks like', 'inside'],
    ["Here's the inside of the stapler", 'inside'],
    ['the inside', 'inside'],
    ['This is the inside edge', null],
    ['the inside edge', null],
    ['Inside you got the spring', null],
    ['There is a spring inside', null],
    ["That's inside", null],
    ['Inside', null],
    ['the inside is not right', null],
  ]);
  for (const [sentence, ...sides] of [
    ['the inside is not right', 'inside'],
    ['The inside has ribs', 'inside'],
    ['the inside and back are wrong', 'inside', 'back'],
    ['the inside edge is sharp'],
    ['inside you got the spring'],
    ['there is a spring inside'],
  ]) assert.deepEqual(sidesMentioned(sentence), sides, sentence);
});

test('asking for a view of the model gives that view', () => {
  for (const [sentence, view] of [
    ['Show me the right.', 'right'], ['Show me the left.', 'left'], ['Show me the side.', 'right'], ['Show me the right side of the model.', 'right'],
    ['Show me the back of it.', 'back'], ['Show me the back of the model.', 'back'], ['Show me the underside view.', 'bottom'], ['Show me the under side.', 'bottom'],
    ['Show me it from the left.', 'left'], ['Show me the model from the left.', 'left'],
    ['Turn the model to the back.', 'back'], ['Go to the top view.', 'top'], ['Back view.', 'back'], ['Okay, top view please.', 'top'],
    ['Show it from above.', 'top'], ['Show it from below.', 'bottom'],
    ['Show me the whole thing.', 'iso'], ['Show me the whole model.', 'iso'],
  ]) assert.equal(viewAsked(plainWords(sentence)), view, sentence);
});

test('every side can be asked for in plain requests', () => {
  for (const [side, view] of [['front', 'front'], ['back', 'back'], ['left', 'left'], ['right', 'right'], ['top', 'top'], ['bottom', 'bottom'], ['side', 'right'], ['underside', 'bottom']]) {
    for (const sentence of [
      `Look at it from the ${side}.`, `Look from the ${side}.`, `From the ${side}.`, `What does the ${side} look like?`, `What does the ${side} of the stapler look like?`,
      `Show me what the ${side} looks like.`, `What does it look like from the ${side}?`, `Rotate it to the ${side}.`, `Rotate the model to the ${side}.`, `Go back to the ${side} view.`,
    ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
  }
  for (const [sentence, view] of [
    ['Rotate it to the left side.', 'left'], ['Show me the right hand side.', 'right'], ['Show me the left-hand side of the model.', 'left'], ['Look at it from the right-hand side.', 'right'],
    ['Go back to the normal view.', 'iso'], ['Back to the normal view.', 'iso'], ['Normal view.', 'iso'], ['Show me the normal view.', 'iso'],
    ['Show me the other side.', 'other'], ['Show me the other side of the stapler.', 'other'], ['Look at it from the other side.', 'other'], ['What does the other side look like?', 'other'],
    ['Turn the model around.', 'other'], ['Rotate the model around.', 'other'],
    ['Here is the other side.', null], ['This is the other side.', null], ['The other side.', null], ['This is what the back looks like.', null], ['What the back looks like.', null],
    ['Turn it around.', null], ['Flip it.', null], ['Turn it over.', null], ['Turn the lid around.', null],
    ['What does the back hinge look like?', null], ['What does the back of the lid look like?', null], ['What does the lid look like from the top?', null], ['Rotate the lid to the left.', null],
    ['Show me the other side of the lid.', null], ['Show me the other hole.', null], ['5 mm from the top.', null], ['From the top of the lid.', null], ['From the top it is round.', null],
  ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
  assert.equal(viewAsked('show me the front of the left-hand side cover', 'Left-hand side cover'), 'front');
});

test('the words of other CAD programs turn the model too', () => {
  for (const [side, view] of [['front', 'front'], ['back', 'back'], ['rear', 'back'], ['left', 'left'], ['right', 'right'], ['top', 'top'], ['bottom', 'bottom'], ['side', 'right'], ['underside', 'bottom']]) {
    for (const sentence of [
      `Switch to the ${side} view.`, `Change to the ${side} view.`, `Switch back to the ${side} view.`, `Switch to ${side} view.`, `Can you switch to the ${side} view please?`,
      `See it from the ${side}.`, `See the model from the ${side}.`, `See the stapler from the ${side}.`,
    ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
    for (const sentence of [
      `Switch to the ${side} hinge.`, `Change to the ${side} view window.`, `Switch to the ${side}.`, `Change the ${side} view.`, `Look at the ${side}.`, `Go to the ${side}.`,
      `See the lid from the ${side}.`, `See it from the ${side} hole.`, `I can see it from the ${side}.`,
    ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), null, sentence);
  }
  for (const [sentence, view] of [
    ['Rear view.', 'back'], ['Show me the rear.', 'back'], ['Show me the rear view.', 'back'], ['Show me the rear of the stapler.', 'back'], ['Look at it from the rear.', 'back'],
    ['Top down view.', 'top'], ['Top-down view.', 'top'], ['Show me a top down view of the stapler.', 'top'], ['Switch to the top down view.', 'top'],
    ["Bird's eye view.", 'top'], ['Bird’s-eye view.', 'top'], ['Birds eye view.', 'top'], ["Show me a bird's eye view.", 'top'], ["Go to the bird's eye view.", 'top'],
    ['Switch to the isometric view.', 'iso'], ['Change to 3D view.', 'iso'], ['See it from above.', 'top'], ['See it from below.', 'bottom'], ['See it from the other side.', 'other'],
    ['The rear view mirror.', null], ['Show me the rear view mirror.', null], ['The rear.', null], ['Show me the rear hinge.', null], ['Show me the rear of the lid.', null],
    ['Top down.', null], ['Top down view of the lid.', null], ["Bird's eye view of the lid.", null], ["The bird's eye.", null], ['Make the top down view bigger.', null],
    ['Switch to the lid.', null], ['Change to the front view and make it longer.', null], ['See it.', null], ['See the back.', null],
  ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
});

test('the other side is opposite to the view on screen, and asking again goes back', () => {
  const other = viewAsked('show me the other side');
  for (const [a, b] of [['front', 'back'], ['left', 'right'], ['top', 'bottom']]) {
    assert.equal(viewFrom(other, a), b);
    assert.equal(viewFrom(other, b), a);
  }
  assert.equal(viewFrom(other, 'iso'), 'back');
  assert.equal(viewFrom('top', 'bottom'), 'top');
});

test('asking for the underside in other words gives the bottom view', () => {
  for (const lead of ['Show me', 'Let me see', 'Can I see']) {
    for (const [rest, view] of [
      ['underneath', 'bottom'], ['it from underneath', 'bottom'], ['underneath it', 'bottom'], ['underneath the model', 'bottom'], ['underneath the stapler', 'bottom'],
      ['underneath the lid', null], ['the lid from underneath', null], ['underneath and make it longer', null],
    ]) assert.equal(viewAsked(plainWords(`${lead} ${rest}`), 'Stapler'), view, `${lead} ${rest}`);
  }
  for (const sentence of ['Underneath.', 'There is a hole underneath.']) assert.equal(viewAsked(plainWords(sentence)), null, sentence);
});

test('turning the model over shows the bottom, and the top when the bottom is on screen', () => {
  for (const sentence of ['Flip the model over.', 'Turn the model over.', 'Turn the model upside down.', 'Flip the model upside down.', 'Flip the view over.', 'Turn the view upside down.', 'Okay, flip the whole model over please.']) {
    const asked = viewAsked(plainWords(sentence), 'Stapler');
    for (const shown of Object.keys(VIEWS)) assert.equal(viewFrom(asked, shown), shown === 'bottom' ? 'top' : 'bottom', `${sentence} from ${shown}`);
  }
  for (const sentence of ['Flip it over.', 'Turn it over.', 'Turn it upside down.', 'Flip the lid over.', 'Turn the lid upside down.', 'Flip the stapler over.', 'Flip the model.', 'The model is upside down.', 'Flip the model over the edge.']) {
    assert.equal(viewAsked(plainWords(sentence), 'Stapler'), null, sentence);
  }
});

test('"flip it over" turns the model over too, but is told apart, as it may be the part in their hands', () => {
  for (const sentence of ['Turn it over.', 'Flip it over.', 'Turn it upside down.', 'Flip it upside-down.', 'Okay, flip it over please.']) {
    assert.equal(overAsked(plainWords(sentence)), 'over', sentence);
    assert.equal(viewAsked(plainWords(sentence)), null, sentence);
  }
  for (const sentence of ['Flip it.', 'Turn it.', 'Flip the lid over.', 'It is upside down.', 'Turn it over the edge.', 'Flip it over and make it longer.', 'I turn it over.']) {
    assert.equal(overAsked(plainWords(sentence)), null, sentence);
  }
});

test('a view turned by hand counts as the nearest named one', () => {
  for (const [name, dir] of Object.entries(VIEWS)) assert.equal(nearestView(dir.map((n) => n * 1000)), name);
  for (const [dir, name] of [[[0.3, -1, 0.2], 'front'], [[-0.4, 1, 0.5], 'back'], [[-1, -0.4, 0.3], 'left'], [[1, 0.5, 0.1], 'right'], [[0.2, 0.3, 1], 'top'], [[0.3, -0.4, -1], 'bottom'], [[1, -1.2, 1], 'iso']]) {
    assert.equal(nearestView(dir), name, String(dir));
  }
});

test('a sentence that only has a side in it asks for no view', () => {
  for (const sentence of [
    'The back is round.', 'Turn the back piece.', 'This is the back.', 'Make the top view window bigger.',
    'Right.', 'The back.', 'Show me the right hole.', 'Show me the inside.', 'Show me the whole.', 'Turn the model.', 'Close it.',
  ]) assert.equal(viewAsked(plainWords(sentence)), null, sentence);
});

test('asking to see a side works in other everyday words too', () => {
  for (const lead of ['Show me', 'Let me see', 'Can I see', 'Could I see', 'I want to see', "I'd like to see", 'I’d like to see', 'Okay, I would like to see']) {
    for (const [rest, view, inside = false] of [
      ['the back', 'back'], ['the bottom', 'bottom'], ['the left side of the model', 'left'], ['the front of the stapler', 'front'],
      ['it from above', 'top'], ['the stapler from the left', 'left'], ['a side view', 'right'], ['the top view', 'top'], ['a back view of it', 'back'],
      ['the whole thing', 'iso'],
      ['the inside', null, true], ['inside', null, true], ['inside it', null, true], ['the inside of the stapler', null, true],
      ['the back of the hinge', null], ['the top hole', null], ['the hinge from above', null], ['a side', null], ['a side view of the hinge', null],
      ['the inside of the hinge', null], ['inside the hinge', null], ['the inside edge', null], ['the back and make it longer', null],
    ]) {
      const sentence = `${lead} ${rest}`;
      assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
      assert.equal(insideAsked(plainWords(sentence), 'Stapler'), inside, sentence);
    }
  }
  for (const [sentence, view] of [
    ['Turn it to the back.', 'back'], ['Turn it to the left side.', 'left'], ['Turn the stapler to the front.', 'front'], ['Go to a side view.', 'right'],
    ['Turn the hinge to the back.', null], ['Turn it to the back hole.', null], ['Turn it.', null],
  ]) assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
  for (const sentence of ['See inside.', 'See inside it.']) assert.ok(insideAsked(plainWords(sentence)), sentence);
});

test('the words of people who know CAD ask for the corner view and for the inside', () => {
  for (const [sentence, view, inside = false] of [
    ['Isometric view.', 'iso'], ['Show me the isometric view.', 'iso'], ['Show me an isometric view of the stapler.', 'iso'], ['3D view.', 'iso'], ['Show me the 3-D view.', 'iso'],
    ['Corner view.', 'iso'], ['Go to the corner view.', 'iso'],
    ['Show it from behind.', 'back'], ['Show me the model from behind.', 'back'], ['Show me the stapler from behind.', 'back'], ['View from behind.', 'back'],
    ['Look at it from the side.', 'right'], ['Look at it from the top.', 'top'], ['Look at it from above.', 'top'], ['Look at it from behind.', 'back'],
    ['Look at the part from the left.', 'left'], ['Show me it from below.', 'bottom'],
    ['Cross section.', null, true], ['Cross-section view.', null, true], ['Section view.', null, true], ['Show me a cross section.', null, true], ['Show me the cross section.', null, true],
    ['Show me a section view.', null, true], ['Show me a cross section of the stapler.', null, true], ['Show me the cross section of it.', null, true],
    ['Slice it in half.', null, true], ['Slice it open.', null, true], ['Cut it through the middle.', null, true], ['Slice the model in half.', null, true], ['Cut the stapler open.', null, true],
    ['Show me a cross section of the lid.', null], ['Section view of the lid.', null], ['Slice the lid in half.', null], ['Cut the lid through the middle.', null],
    ['The cross section is a U.', null], ['This is the cross section.', null], ['Slice it in half at 20 mm.', null], ['Cut it through the middle of the lid.', null], ['Show me a section.', null],
    ['Show me the lid from behind.', null], ['Look at the lid from the side.', null], ['Look at it.', null], ['Look at it from the side of the lid.', null], ['Behind.', null],
    ['Isometric view of the lid.', null], ['Show me the corner.', null], ['Make the 3D view bigger.', null],
    ['Turn it over.', null], ['Turn it around.', null], ['Flip it.', null],
  ]) {
    assert.equal(viewAsked(plainWords(sentence), 'Stapler'), view, sentence);
    assert.equal(insideAsked(plainWords(sentence), 'Stapler'), inside, sentence);
  }
});

test('showing a side yourself is not asking to see it', () => {
  for (const [sentence, side] of [
    ['You can see the back', 'back'], ['Now you can see the inside', 'inside'], ['This is the back', 'back'], ['the back view', 'back'],
    ['I can see the back', null], ['You can see inside', null],
  ]) {
    assert.equal(viewAsked(plainWords(sentence)), null, sentence);
    assert.equal(insideAsked(plainWords(sentence)), false, sentence);
    assert.equal(sideShown(sentence), side, sentence);
  }
});

test('the whole part can be called by its name, and a piece of it is not the whole', () => {
  for (const [name, called] of [['Stapler', 'stapler'], ['Tape-measure (small)', 'tape measure small']]) {
    for (const [sentence, view] of [
      ['Show the bottom.', 'bottom'], ['View from the top.', 'top'], ['Reset the view.', 'iso'],
      [`Show me the front of the ${called}.`, 'front'], [`Show me the ${called} from the top.`, 'top'],
      ['Show me the front of the part.', 'front'], ['Show me the part from the top.', 'top'],
      ['Show me the front of the lid.', null], ['Show me the lid from the top.', null], [`Show me the front of the ${called} lid.`, null],
      [`Show me the ${called}.`, null], ['Show the bottom hinge.', null], ['Reset the view and make it longer.', null],
      ['Here is the bottom.', null], ['Turn it over.', null], ['Look at the front.', null],
    ]) assert.equal(viewAsked(plainWords(sentence), name), view, `${name}: ${sentence}`);
    for (const [sentence, asked] of [
      ['Show me the inside.', true], ['Show me the inside of the model.', true], ['Cut it open.', true],
      ['Show me the inside of it.', true], [`Show me the inside of the ${called}.`, true], ['Show the inside.', true],
      ['Look inside.', true], ['Look inside it.', true], ['Cut it in half.', true],
      ['Show me the inside of the lid.', false], ['This is the inside.', false], ['The inside.', false], ['Inside.', false],
      ['Let me look inside.', true], ['Can I look inside?', true], ['Can we look inside it?', true], [`Let me look inside the ${called}.`, true],
      ["What's inside?", true], ['What’s inside?', true], ['Whats inside', true], ['What is inside?', true], [`What's inside the ${called}?`, true],
      ['What does the inside look like?', true], [`What does the inside of the ${called} look like?`, true],
      ['X-ray.', true], ['X-ray view.', true], ['x ray view', true], ['Show me an x-ray of it.', true],
      ['Show me a cut through.', true], ['Show me a cut through the middle.', true], ['Show me a cut through the model.', true], [`Show me a cut through the middle of the ${called}.`, true],
      ['Cutaway.', true], ['Cutaway view.', true], ['Show me a cut-away view.', true], ['Show me a cutaway of the part.', true],
      ['Let me look inside the drawer.', false], ['Can we look inside the lid?', false], ["What's inside the lid?", false], ['What is inside the drawer?', false],
      ["What's inside diameter?", false], ['What does the inside of the lid look like?', false], ['What does the inside edge look like?', false], ['X-ray view of the lid.', false],
      ['Show me a cut through the lid.', false], ['Show me a cut through the middle of the lid.', false], ['Cutaway view of the lid.', false],
      ['Cut away the lid.', false], ['Cut through the middle.', false], ['Let me look.', false], [`What's inside the ${called} lid?`, false],
      ['Look inside the lid.', false], ['Show me the inside edge.', false], ['Cut it in half and make it longer.', false],
    ]) assert.equal(insideAsked(plainWords(sentence), name), asked, `${name}: ${sentence}`);
  }
  assert.equal(viewAsked('show me the front of the stapler', 'Tape measure'), null);
  assert.equal(insideAsked('show me the inside of the stapler', 'Tape measure'), false);
});

test('a sentence that shows a movement is known', () => {
  for (const sentence of [
    'it goes like this', 'It opens like this.', 'watch how it moves', 'this slides out', 'see, it opens up', 'it moves like that',
    'Okay, so the lid opens up like this', 'you turn it like this', 'and this is how you open it', "that's how it goes", 'see how the drawer slides', 'watch the lid close',
    'this little door swings open', 'It doesn’t come off, it slides like this', 'they fold this way', 'it slides out 30 mm',
    'this cap unscrews', 'the cap screws on like this', 'this is how you wind it', 'you pump it like that', 'you have to pinch it like this', 'see how the band stretches', 'this twists off', 'that lid snaps shut', "now we're gonna open it up like this", 'you can pull it out like that', 'it opens',
  ]) assert.equal(movementShown(sentence), true, sentence);
});

test('a sentence about looks, sizes, wishes or faults shows no movement', () => {
  for (const sentence of [
    'it looks like this', 'make it move 3 mm', 'move the hole up', 'open it', 'the front looks like this', 'when I open it it looks like this', 'when it opens it looks like this',
    'show me how it opens', 'I want to see how it opens', "I can't see how it moves", "let's see how it goes", 'it should not open like that', "it doesn't move like that", 'why does it move like that',
    'it opens up too far', 'it opens the wrong way', 'make sure it opens up', 'this turns out too big', 'the hole goes all the way through', 'this goes here', 'there are two slides',
    'it has two screws like this', 'see how the lower bend looks', 'the screws are like this', 'it extends down here', 'it extends 30 mm', 'it pops up too far', 'when it twists', 'show me how it twists', 'it is 3.5 mm thick',
  ]) assert.equal(movementShown(sentence), false, sentence);
});

test('a movement is also known when a pause cut its sentence in two', () => {
  for (const [before, text, words] of [
    ["now we're gonna open it up", 'like this', "now we're gonna open it up like this"],
    ["Except this time we're gonna open it up.", 'Like this.', "Except this time we're gonna open it up Like this."],
    ['you turn the knob', 'this way', 'you turn the knob this way'],
    ['and then the drawer', 'slides like that', 'slides like that'],
    ['watch how the lid', 'closes', 'watch how the lid closes'],
    ['It has a hinge', 'it opens like this', 'it opens like this'],
    ['', 'it opens like this', 'it opens like this'],
    ['it does not open', 'like this', ''], ['It does not open.', 'Like this.', ''], ["you can't slide it", 'that way', ''],
    ['', 'like this', ''], ['the front looks', 'like this', ''], ['when I open it', 'it looks like this', ''], ['it is a block', 'like this', ''],
  ]) assert.equal(movementWords(text, before), words, `${before} | ${text}`);
});

test('how far a sentence turns the view on', () => {
  for (const [sentence, around, down] of [
    ['Rotate it 90 degrees.', -90, 0], ['Turn it a bit to the right.', -15, 0], ['Rotate left.', 45, 0], ['Turn it left 45 degrees.', 45, 0],
    ['Tilt it up.', 0, 45], ['Tilt it down a bit.', 0, -15], ['Spin it around.', -180, 0], ['Spin it round.', -180, 0],
    ['Okay, turn the model 30° to the left, please.', 30, 0], ['Rotate the view to the right by twenty degrees.', -20, 0], ['Turn the part a little bit more left.', 15, 0],
    ['Tilt the view 20 degrees down.', 0, -20], ['Turn right.', -45, 0], ['Rotate 90 degrees.', -90, 0], ['Turn the view to the left.', 45, 0],
    ['Turn it 180.', -180, 0], ['Rotate it 90.', -90, 0], ['Turn it left 90.', 90, 0], ['Turn the model 45 to the left.', 45, 0], ['Rotate it by 270.', -270, 0], ['Spin it 360.', -360, 0], ['Tilt it up 30.', 0, 30],
    ['Spin it.', -180, 0], ['Can you spin the model please?', -180, 0], ['Rotate the model.', -45, 0], ['Turn the model.', -45, 0], ['Spin it left.', 45, 0], ['Spin it a bit.', -15, 0],
  ]) assert.deepEqual(turnAsked(plainWords(sentence)), { around, down }, sentence);
  for (const sentence of [
    'Turn the crank 90 degrees.', 'Rotate the lid a bit to the right.', 'Turn it.', 'Rotate it.', 'Rotate it to 45 degrees.', 'Turn it 5 mm to the left.', 'Turn it a bit to the right 20 degrees.',
    'Tilt it to the left.', 'Tilt it 45 degrees.', 'Turn it over.', 'Turn it into a box.', 'Rotate the hole 90 degrees.', 'Right.', 'Turn it left and right.', 'It should rotate 90 degrees.',
    'Turn the lid 180.', 'Spin the lid.', 'Turn it 5.', 'Turn it 90 mm.', 'Rotate it to 90.', 'Tilt it 45.', 'Tilt the model.', 'Turn the model red.', 'Spin.',
  ]) assert.equal(turnAsked(plainWords(sentence)), null, sentence);
});

test('the one side that a question asks for', () => {
  for (const [question, side] of [
    ['Tip it so I can see the top, looking straight down.', 'top'],
    ['Now tip it so I can look straight down on the top.', 'top'],
    ['Close the stapler, then show me the top, facing the camera squarely.', 'top'],
    ['Point the top of the stapler straight at the camera.', 'top'],
    ['Show it to me from directly above.', 'top'],
    ['Turn the stapler over so I can see the underside.', 'bottom'],
    ['Turn it upside down so I can see the bottom of the base.', 'bottom'],
    ['Turn the mug upside down.', 'bottom'],
    ['Show me the under-side, please.', 'bottom'],
    ['Open it up and hold the inside toward the camera.', 'inside'],
    ['Open the stapler and show me the inside, then tell me what you see.', 'inside'],
    ['Turn it round so I can see the back.', 'back'],
    ['Show me the left-hand side.', 'left'],
    ['Hold it with the right side facing me.', 'right'],
    ['Let me see it from the front.', 'front'],
  ]) assert.equal(sideAsked(question), side, question);
});

test('a question for no side, for several, or for something else on a side names none', () => {
  for (const question of [
    '',
    'Turn it slowly, so every side shows.',
    'What should we make?',
    'Turn it to the left a bit.',
    'Show me the front and the back.',
    'Show me the front, back and left side.',
    'Show me the top, then the underside.',
    'Lay a ruler along the bottom edge, end to end.',
    'Show me the bottom with a ruler along it.',
    'How wide is it, seen from the top?',
    'Hold the top closer to the camera.',
    'Show me the top, close up.',
    'Turn it so I can see the hinge in the back.',
    'Show me the slots from the top.',
    'Show me the top edge.',
    'Open and close the top slowly, side-on, so I can see it move.',
    'Show me the inside while it is moving.',
    'Point the closed front tip straight at the camera so I can see the nose.',
    'Is the bottom flat?',
  ]) assert.equal(sideAsked(question), null, question);
});
