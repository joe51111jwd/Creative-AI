// Recordings are only read: nothing a script writes may land inside one.
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

// Where a path really leads, also when its last folders are still to be made.
function realPath(file) {
  const full = path.resolve(file);
  return existsSync(full) ? realpathSync.native(full) : path.join(realPath(path.dirname(full)), path.basename(full));
}

export function refuseInside(folder, out, what = 'the recording, which is only read') {
  const way = path.relative(realPath(folder), realPath(out));
  if (way !== '..' && !way.startsWith(`..${path.sep}`) && !path.isAbsolute(way)) throw new Error(`${out} is inside ${what}. Choose another --out.`);
}
