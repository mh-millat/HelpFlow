import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import dotenv from 'dotenv';

if (process.env.HF_RUN_DATABASE_INTEGRATION === '1') {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      dotenv.config({ path: candidate });
      break;
    }
  }
}
