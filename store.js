// Where tasks are kept: one JSON file per task, named <task id>.json, and one per person for their
// preferences, in preferences/. Everyone who uses the page is in users/users.json. To move to a bucket,
// reimplement these functions with one object per file (list + get, put, delete). Nothing else in the app
// touches storage.
import { createHash } from 'node:crypto';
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

// Writes then renames, so a crash never leaves a half-written file.
async function write(file, value) {
  const temp = `${file}.tmp`;
  await writeFile(temp, JSON.stringify(value, null, 2));
  await rename(temp, file);
}

export const putTask = (task) => write(fileFor(task.id), task);

export async function deleteTask(id) {
  await rm(fileFor(id), { force: true });
}

// Names are compared ignoring case. One that wouldn't be safe as a file name is replaced by a hash of it.
function preferencesFor(name) {
  const key = name.toLowerCase().normalize();
  const safe = /^[\p{L}\p{N}_-]{1,50}$/u.test(key);
  return join(DIR, 'preferences', `${safe ? key : createHash('sha256').update(key).digest('hex')}.json`);
}

// Returns null if nothing has been saved.
export async function loadPreferences(name) {
  try {
    return JSON.parse(await readFile(preferencesFor(name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

export async function putPreferences(name, preferences) {
  await mkdir(join(DIR, 'preferences'), { recursive: true });
  await write(preferencesFor(name), preferences);
}

const USERS = join(DIR, 'users', 'users.json');

// Returns null if there is no list yet.
export async function loadUsers() {
  try {
    return JSON.parse(await readFile(USERS, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new Error(`Could not read ${USERS}: ${error.message}`);
  }
}

export async function putUsers(users) {
  await mkdir(dirname(USERS), { recursive: true });
  await write(USERS, users);
}
