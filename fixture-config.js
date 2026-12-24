// Never let a test fixture update the running server's learned profiles or replay.
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {config as live} from './config.js';
const cacheDir=mkdtempSync(join(tmpdir(),'firenze-tests-'));
export const config={...live,cacheDir,bus:{...live.bus,positionsAlt:null},
  reports:{...live.reports,file:join(cacheDir,'reports.json')}};
