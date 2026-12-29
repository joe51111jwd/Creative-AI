// Removing a recording from the list takes two presses, and the review page says when one is gone.
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { bench, openPage, test, text, until } from './page.js';

const { TALK_CAD_RECORDINGS: HOME, TALK_CAD_TRASH: TRASH } = process.env;
const [BRACKET, LID] = ['20261201-101500', '20261202-111600'];
for (const [id, name] of [[BRACKET, 'Shelf bracket'], [LID, 'Lid']]) {
  mkdirSync(path.join(HOME, id));
  writeFileSync(path.join(HOME, id, 'session.json'), JSON.stringify({ name, seconds: 4, finished: true }));
  writeFileSync(path.join(HOME, id, 'events.ndjson'), '');
}

openPage();
const button = (name) => bench.page.getByRole('button', { name, exact: true });
const review = (query) => bench.page.goto(new URL(`/review.html${query}`, bench.page.url()).href);

test('one press moves nothing, and Escape or a press elsewhere takes it back', async () => {
  for (const back of [() => bench.page.keyboard.press('Escape'), () => bench.page.click('#record h2')]) {
    await button('Delete Lid').click();
    assert.equal(await button('Move to Trash? Lid').innerText(), 'Move to Trash?');
    await back();
    await button('Delete Lid').waitFor();
  }
  assert.deepEqual(readdirSync(HOME).sort(), [BRACKET, LID]);
});

test('when it fails the row stays, with the reason', async () => {
  await bench.page.route('**/trash', (route) => route.fulfill({ status: 409, json: { error: 'It is still being written.' } }));
  await button('Delete Lid').click();
  await button('Move to Trash? Lid').click();
  await until(() => /Lid is still here\. It is still being written\./.test(document.querySelector('#record').textContent));
  assert.equal(await bench.page.locator('.sessions a').count(), 2);
  await bench.page.unroute('**/trash');
});

test('two presses move it to the Trash, and the free space is read again', async () => {
  await bench.page.route('**/rec/info', (route) => route.fulfill({ json: { free: 123e9 } }));
  await button('Delete Lid').click();
  await button('Move to Trash? Lid').click();
  await until(() => /Lid is in the Trash\. To put it back/.test(document.querySelector('#record').textContent));
  await until(() => /123\.0 GB free/.test(document.querySelector('#record').textContent));
  assert.equal(await text('.sessions b'), 'Shelf bracket');
  assert.deepEqual([readdirSync(HOME), readdirSync(TRASH)], [[BRACKET], [LID]]);
  await bench.page.unroute('**/rec/info');
});

test('the review page says that a recording is gone, or that there are none', async () => {
  await review(`?id=${LID}`);
  await until(() => /That recording is not here any more\./.test(document.body.innerText));
  await bench.page.selectOption('#which', BRACKET);
  await until(() => /^Shelf bracket /.test(document.querySelector('#title').textContent)); // and when it was made
  await bench.page.goto(new URL('/', bench.page.url()).href);
  await button('Delete Shelf bracket').click();
  await button('Move to Trash? Shelf bracket').click();
  await until(() => document.querySelector('.sessions .none'));
  await review('');
  await until(() => /There are no recordings yet\./.test(document.body.innerText));
  await bench.page.getByRole('link', { name: 'Back to Talk CAD' }).click();
  await until(() => document.querySelector('.sessions .none'));
});

test('the page logged no errors', () => assert.deepEqual(bench.errors.filter((e) => !/fonts\.|ERR_|409/.test(e)), []));
