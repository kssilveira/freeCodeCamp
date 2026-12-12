import {
  addBlockStructure,
  addSuperblockStructure
} from '../../build-curriculum.js';
import { getCurriculumStructure } from '../../file-handler.js';
import { getSuperOrder } from '../../super-order.js';

export function getLiveTestedBlocks(): Set<string> {
  const { superblocks } = getCurriculumStructure();
  const liveSuperblocks = addBlockStructure(
    addSuperblockStructure(superblocks, false)
  ).filter(({ name }) => getSuperOrder(name, false) !== undefined);

  return new Set(
    liveSuperblocks.flatMap(({ blocks }) =>
      blocks.filter(block => !block.isUpcomingChange).map(b => b.dashedName)
    )
  );
}

export function selectUpcomingOnlyBlocks(
  allBlocks: string[],
  liveTestedBlocks: ReadonlySet<string>
): string[] {
  return allBlocks.filter(block => !liveTestedBlocks.has(block));
}
