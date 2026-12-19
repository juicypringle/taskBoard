// Where tasks are kept: one JSON file per task, named <task id>.json.
// To move to a bucket, reimplement these three functions with one object per task
// (list + get, put, delete). Nothing else in the app touches storage.
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = process.env.DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), 'data', 'tasks');
const fileFor = (id) => join(DIR, `${id}.json`);

export async function loadTasks() {
  await mkdir(DIR, { recursive: true });
  const names = (await readdir(DIR)).filter((name) => name.endsWith('.json'));
  return Promise.all(names.map(async (name) => {
    try {
      return JSON.parse(await readFile(join(DIR, name), 'utf8'));
    } catch (error) {
      // Stop rather than start with a task silently missing.
      throw new Error(`Could not read ${join(DIR, name)}: ${error.message}`);
    }
  }));
}

export async function putTask(task) {
  // Write then rename, so a crash never leaves a half-written task.
  const temp = `${fileFor(task.id)}.tmp`;
  await writeFile(temp, JSON.stringify(task, null, 2));
  await rename(temp, fileFor(task.id));
}

export async function deleteTask(id) {
  await rm(fileFor(id), { force: true });
}
