// Started by feeds.js as a separate process: reads the very large bus timetable, writes a small file, and ends,
// so its memory is given back and the website keeps answering meanwhile.
import { readFile, writeFile } from 'node:fs/promises';
import { loadBusTimetable } from './gtfs.js';
const [, , from, to, bbox] = process.argv;
await writeFile(to, JSON.stringify(await loadBusTimetable(await readFile(from), bbox.split(',').map(Number))));
