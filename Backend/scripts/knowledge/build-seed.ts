import { writeFileSync } from 'node:fs';

import { buildSeedSql, loadKnowledgePack, seedMigrationPath } from './pack.js';

const files = loadKnowledgePack();
writeFileSync(seedMigrationPath, buildSeedSql(files));
const counts = files.reduce<Record<string, number>>((total, file) => {
  total[file.sourceType] = (total[file.sourceType] ?? 0) + 1;
  return total;
}, {});
console.log(`Wrote ${seedMigrationPath} with ${files.length} documents`, counts);
