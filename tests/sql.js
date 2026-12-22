import { readdir, readFile } from 'node:fs/promises';

const dir = new URL('../supabase/migrations/', import.meta.url);

// Tests name a migration by its short name ('setup.sql'); the file is '<timestamp>_setup.sql'.
export async function sql(name) {
  const base = name.replace(/\.sql$/, '').replaceAll('-', '_');
  const file = (await readdir(dir)).find((entry) => entry.replace(/^\d+_/, '').replace(/\.sql$/, '') === base);
  if (!file) throw new Error(`No migration named ${name}`);
  return readFile(new URL(file, dir), 'utf8');
}

// Every migration, in the order the database runs them.
export async function allMigrations() {
  const files = (await readdir(dir)).filter((entry) => entry.endsWith('.sql')).sort();
  return Promise.all(files.map(async (file) => [file, await readFile(new URL(file, dir), 'utf8')]));
}
