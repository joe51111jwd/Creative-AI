// Turns a photo the browser cannot read, such as an iPhone's HEIC, into a JPEG with the Mac's own sips.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

export const SIPS = '/usr/bin/sips';
export const MOST = 50 * 1024 * 1024; // bytes in one photo
const LONGEST = 20000; // ms

const run = promisify(execFile);

async function convert(photo) {
  const dir = await mkdtemp(path.join(tmpdir(), 'talk-cad-photo-'));
  try {
    const [from, to] = [path.join(dir, 'photo'), path.join(dir, 'photo.jpg')];
    await writeFile(from, photo);
    await run(SIPS, ['-s', 'format', 'jpeg', '-s', 'formatOptions', '90', from, '--out', to], { timeout: LONGEST, killSignal: 'SIGKILL' });
    return await readFile(to);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function toJpeg(req, res) {
  const parts = [];
  let size = 0;
  // One that is too big is read to its end all the same, or the page would see a broken connection and no answer.
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MOST) parts.push(chunk);
    else parts.length = 0;
  }
  if (size > MOST) return res.writeHead(413).end('too big');
  let jpeg;
  try {
    jpeg = await convert(Buffer.concat(parts));
  } catch (err) {
    console.error(`photo: ${err.message}`);
    return res.writeHead(422).end('could not be converted');
  }
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
  res.end(jpeg);
}
