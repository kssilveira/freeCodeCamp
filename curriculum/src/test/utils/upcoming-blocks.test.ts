import { describe, it, expect } from 'vitest';

import { getBlockStructure } from '../../file-handler.js';
import {
  getLiveTestedBlocks,
  selectUpcomingOnlyBlocks
} from './upcoming-blocks.js';

describe('selectUpcomingOnlyBlocks', () => {
  it('returns only blocks not already tested in live mode', () => {
    const live = new Set(['live-a', 'live-b']);
    expect(
      selectUpcomingOnlyBlocks(['live-a', 'upcoming-1', 'live-b'], live)
    ).toEqual(['upcoming-1']);
  });

  it('returns an empty array when all blocks are already live', () => {
    const live = new Set(['live-a', 'live-b']);
    expect(selectUpcomingOnlyBlocks(['live-a', 'live-b'], live)).toEqual([]);
  });
});

describe('getLiveTestedBlocks', () => {
  it('returns live blocks and excludes isUpcomingChange blocks', () => {
    const liveBlocks = getLiveTestedBlocks();
    expect(liveBlocks.size).toBeGreaterThan(0);

    for (const block of liveBlocks) {
      expect(getBlockStructure(block).isUpcomingChange).not.toBe(true);
    }
  });
});
