import { copyFile, readFile, appendFile } from 'node:fs/promises';
import { constants } from 'node:fs';

let current;
try {
  current = await readFile(new URL('../.env', import.meta.url), 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

if (current !== undefined) {
  const example = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  const missing = example.split(/\r?\n/).filter((line) => {
    const match = line.match(/^([A-Z_]+)=/);
    return match && !new RegExp(`^${match[1]}=`, 'm').test(current);
  });
  if (missing.length) await appendFile(new URL('../.env', import.meta.url), `\n# Additional setup fields\n${missing.join('\n')}\n`);
  console.log('.env already exists. Your settings were kept.');
  if (missing.length) console.log('Added missing configuration fields from .env.example.');
} else {
  await copyFile(new URL('../.env.example', import.meta.url), new URL('../.env', import.meta.url), constants.COPYFILE_EXCL);
  console.log('Created .env. Add your Supabase URL and publishable key.');
}
console.log('Next: run supabase/schema.sql in the Supabase SQL Editor, then npm run dev.');
console.log('See README.md for email reminders and Netlify deployment.');
