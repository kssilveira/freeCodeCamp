import fs from 'node:fs';
import path from 'node:path';

import _ from 'lodash';

import { parseCurriculumStructure } from '../../build-curriculum.js';
import { type Filter } from '../../filter.js';
import {
  curriculumFilter,
  FCC_UPCOMING_ONLY,
  SHOW_UPCOMING_CHANGES
} from '../../config.js';
import {
  getLiveTestedBlocks,
  selectUpcomingOnlyBlocks
} from './upcoming-blocks.js';

let __dirnameCompat: string;

if (typeof __dirname !== 'undefined') {
  // CJS
  __dirnameCompat = __dirname;
} else {
  // ESM – wrap in Function so CJS parsers don't see it
  __dirnameCompat = new Function('return import.meta.dirname')() as string;
}

const GENERATED_DIR = path.resolve(__dirnameCompat, '../blocks-generated');

async function main() {
  // clean and recreate directory
  await fs.promises.rm(GENERATED_DIR, { force: true, recursive: true });
  await fs.promises.mkdir(GENERATED_DIR, { recursive: true });

  const { fullSuperblockList } =
    await parseCurriculumStructure(curriculumFilter);

  let blocks = _.uniq(
    fullSuperblockList.flatMap(({ blocks }) => blocks).map(b => b.dashedName)
  );

  if (FCC_UPCOMING_ONLY) {
    if (!SHOW_UPCOMING_CHANGES) {
      throw new Error(
        'FCC_UPCOMING_ONLY=true requires SHOW_UPCOMING_CHANGES=true'
      );
    }
    blocks = selectUpcomingOnlyBlocks(blocks, getLiveTestedBlocks());
  }

  for (const block of blocks) {
    const filePath = path.join(GENERATED_DIR, `${block}.test.js`);
    const contents = generateSingleBlockFile({ ...curriculumFilter, block });
    await fs.promises.writeFile(filePath, contents, 'utf8');
  }

  console.log(`Generated ${blocks.length} block test file(s).`);
}

function generateSingleBlockFile(filter: Filter) {
  return `import { defineTestsForBlock } from '../test-challenges.js';

await defineTestsForBlock(${JSON.stringify(filter)});
`;
}

main();
