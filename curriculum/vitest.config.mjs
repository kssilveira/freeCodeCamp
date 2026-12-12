import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { BaseSequencer } from 'vitest/node';

const blockWeights = new Map();

function getSpecPath(spec) {
  return typeof spec === 'string' ? spec : spec.moduleId;
}

function getBlockWeight(spec) {
  const filePath = getSpecPath(spec);
  const match = filePath.match(/blocks-generated\/([^/]+)\.test\.js$/);
  if (!match) return 1;

  const blockName = match[1];
  const cached = blockWeights.get(blockName);
  if (cached !== undefined) return cached;

  let weight = 1;
  try {
    const raw = readFileSync(
      resolve(import.meta.dirname, 'structure/blocks', `${blockName}.json`),
      'utf8'
    );
    const data = JSON.parse(raw);
    weight = Math.max(1, data.challengeOrder?.length ?? 1);
  } catch {
    weight = 1;
  }
  blockWeights.set(blockName, weight);
  return weight;
}

function sortSpecsByWeight(files) {
  return [...files].sort(
    (a, b) =>
      getBlockWeight(b) - getBlockWeight(a) ||
      getSpecPath(a).localeCompare(getSpecPath(b))
  );
}

class WeightedBlockSequencer extends BaseSequencer {
  async shard(files) {
    const shard = this.ctx.config.shard;
    if (!shard) return files;

    const { index, count } = shard;
    const sorted = sortSpecsByWeight(files);
    const buckets = Array.from({ length: count }, () => []);
    const loads = new Array(count).fill(0);

    for (const file of sorted) {
      let minIdx = 0;
      for (let i = 1; i < count; i++) {
        if (loads[i] < loads[minIdx]) minIdx = i;
      }
      buckets[minIdx].push(file);
      loads[minIdx] += getBlockWeight(file);
    }

    return buckets[index - 1];
  }

  async sort(files) {
    return sortSpecsByWeight(files);
  }
}

export default defineConfig({
  test: {
    projects: ['vitest.tooling.config.mjs', 'src/test/vitest.config.mjs'],
    sequence: {
      sequencer: WeightedBlockSequencer
    }
  }
});
