import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FULL_OUTPUT = {
  run_build: 'true',
  run_e2e_mode: 'full',
  e2e_specs: '',
  run_test_curriculum: 'full',
  curriculum_blocks: '',
  run_test_api: 'true',
  run_test_packages: 'true',
  run_test_upcoming: 'true'
};

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key?.startsWith('--') && i + 1 < argv.length) {
      args[key.slice(2)] = argv[i + 1];
      i += 1;
    }
  }
  return args;
}

function getChangedFiles(args) {
  if (args['files-file']) {
    return fs
      .readFileSync(args['files-file'], 'utf8')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
  }

  if (args.event && args.event !== 'pull_request') {
    return null;
  }

  const base = args.base || 'HEAD^1';
  const head = args.head || 'HEAD';
  try {
    const stdout = execFileSync('git', ['diff', '--name-only', base, head], {
      encoding: 'utf8'
    });
    return stdout
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
  } catch {
    return null;
  }
}

function walkFiles(dir, suffix) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, suffix));
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      results.push(fullPath);
    }
  }
  return results;
}

function buildE2EBlockMap() {
  const blockToSpecs = new Map();
  const specs = walkFiles('e2e', '.spec.ts').sort();

  for (const specPath of specs) {
    const relSpec = specPath.replace(/^e2e\//, '');
    const contents = fs.readFileSync(specPath, 'utf8');
    const regex = /\/learn\/[^/\s'"`]+\/([a-z0-9-]+)/g;
    let match = regex.exec(contents);
    while (match !== null) {
      const block = match[1];
      if (!blockToSpecs.has(block)) {
        blockToSpecs.set(block, new Set());
      }
      blockToSpecs.get(block).add(relSpec);
      match = regex.exec(contents);
    }
  }

  return blockToSpecs;
}

function extractBlocksFromSuperblockJson(data) {
  const blocks = [];
  if (Array.isArray(data.blocks)) {
    blocks.push(...data.blocks);
  }
  if (Array.isArray(data.chapters)) {
    for (const chapter of data.chapters) {
      if (!Array.isArray(chapter?.modules)) continue;
      for (const mod of chapter.modules) {
        if (Array.isArray(mod?.blocks)) {
          blocks.push(...mod.blocks);
        }
      }
    }
  }
  return blocks;
}

function getUpcomingBlocks() {
  const upcomingBlocks = new Set();

  try {
    const configPath = path.join(
      'packages',
      'shared',
      'src',
      'config',
      'curriculum.ts'
    );
    const configSrc = fs.readFileSync(configPath, 'utf8');

    const enumMatch = configSrc.match(
      /export enum SuperBlocks\s*\{([\s\S]*?)\n\}/
    );
    const superBlockMap = new Map();
    if (enumMatch) {
      const entryRegex = /(\w+)\s*=\s*'([^']+)'/g;
      let match = entryRegex.exec(enumMatch[1]);
      while (match !== null) {
        superBlockMap.set(match[1], match[2]);
        match = entryRegex.exec(enumMatch[1]);
      }
    }

    const upcomingStageMatch = configSrc.match(
      /\[SuperBlockStage\.Upcoming\]:\s*\[([\s\S]*?)\]/
    );
    if (upcomingStageMatch) {
      const refRegex = /SuperBlocks\.(\w+)/g;
      let match = refRegex.exec(upcomingStageMatch[1]);
      while (match !== null) {
        const slug = superBlockMap.get(match[1]);
        if (slug) {
          const sbPath = path.join(
            'curriculum',
            'structure',
            'superblocks',
            `${slug}.json`
          );
          if (fs.existsSync(sbPath)) {
            const sbData = JSON.parse(fs.readFileSync(sbPath, 'utf8'));
            for (const block of extractBlocksFromSuperblockJson(sbData)) {
              upcomingBlocks.add(block);
            }
          }
        }
        match = refRegex.exec(upcomingStageMatch[1]);
      }
    }
  } catch {
    return null;
  }

  return upcomingBlocks;
}

function isBlockUpcoming(blockName, upcomingSuperblockBlocks) {
  if (!upcomingSuperblockBlocks) return true;
  if (upcomingSuperblockBlocks.has(blockName)) return true;

  const blockPath = path.join(
    'curriculum',
    'structure',
    'blocks',
    `${blockName}.json`
  );
  if (!fs.existsSync(blockPath)) return true;

  try {
    const data = JSON.parse(fs.readFileSync(blockPath, 'utf8'));
    return Boolean(data.isUpcomingChange);
  } catch {
    return true;
  }
}

function isInfraNonAppFile(file) {
  return (
    file.startsWith('docker/client/') ||
    file.startsWith('.github/workflows/deploy-') ||
    file.startsWith('.github/workflows/docker-docr') ||
    file === '.prettierignore' ||
    file === '.stylelintignore' ||
    file.startsWith('docs/') ||
    /^[^/]+\.md$/.test(file)
  );
}

function classifyFiles(files) {
  if (!files || files.length === 0) {
    return { ...FULL_OUTPUT, reason: 'fallback-empty-or-non-pr' };
  }

  const e2eSpecs = new Set();
  const curriculumBlocks = new Set();
  const nonInfraCategories = new Set();

  for (const file of files) {
    if (isInfraNonAppFile(file)) {
      continue;
    }

    if (/^e2e\/.+\.spec\.ts$/.test(file)) {
      e2eSpecs.add(file.replace(/^e2e\//, ''));
      nonInfraCategories.add('e2eSpec');
      continue;
    }

    const challengeMatch = file.match(
      /^curriculum\/challenges\/english\/blocks\/([^/]+)\/.+\.md$/
    );
    if (challengeMatch) {
      curriculumBlocks.add(challengeMatch[1]);
      nonInfraCategories.add('curriculumBlock');
      continue;
    }

    const blockStructMatch = file.match(
      /^curriculum\/structure\/blocks\/([^/]+)\.json$/
    );
    if (blockStructMatch) {
      curriculumBlocks.add(blockStructMatch[1]);
      nonInfraCategories.add('curriculumBlock');
      continue;
    }

    return {
      ...FULL_OUTPUT,
      reason: `fallback-unscoped-file:${file}`
    };
  }

  if (nonInfraCategories.size === 0) {
    return {
      run_build: 'false',
      run_e2e_mode: 'none',
      e2e_specs: '',
      run_test_curriculum: 'none',
      curriculum_blocks: '',
      run_test_api: 'false',
      run_test_packages: 'false',
      run_test_upcoming: 'false',
      reason: 'infra-non-app-only'
    };
  }

  if (nonInfraCategories.size === 1 && nonInfraCategories.has('e2eSpec')) {
    return {
      run_build: 'true',
      run_e2e_mode: 'specs',
      e2e_specs: [...e2eSpecs].sort().join(' '),
      run_test_curriculum: 'none',
      curriculum_blocks: '',
      run_test_api: 'false',
      run_test_packages: 'false',
      run_test_upcoming: 'false',
      reason: 'e2e-spec-only'
    };
  }

  if (
    nonInfraCategories.size === 1 &&
    nonInfraCategories.has('curriculumBlock')
  ) {
    const blocks = [...curriculumBlocks].sort();
    const blockToSpecs = buildE2EBlockMap();
    const matchedSpecs = new Set();

    for (const block of blocks) {
      const specs = blockToSpecs.get(block);
      if (specs) {
        for (const spec of specs) {
          matchedSpecs.add(spec);
        }
      }
    }

    const upcomingSuperblockBlocks = getUpcomingBlocks();
    const hasUpcoming = blocks.some(block =>
      isBlockUpcoming(block, upcomingSuperblockBlocks)
    );

    const hasE2ESpecs = matchedSpecs.size > 0;
    const reason = hasE2ESpecs
      ? 'curriculum-blocks-with-e2e'
      : 'curriculum-blocks-only';
    return {
      run_build: hasE2ESpecs ? 'true' : 'false',
      run_e2e_mode: hasE2ESpecs ? 'specs' : 'none',
      e2e_specs: [...matchedSpecs].sort().join(' '),
      run_test_curriculum: 'blocks',
      curriculum_blocks: blocks.join(','),
      run_test_api: 'false',
      run_test_packages: 'false',
      run_test_upcoming: hasUpcoming ? 'true' : 'false',
      reason
    };
  }

  return {
    ...FULL_OUTPUT,
    reason: `fallback-mixed:${[...nonInfraCategories].sort().join('+')}`
  };
}

const args = parseArgs(process.argv.slice(2));
const changedFiles = getChangedFiles(args);
const result = classifyFiles(changedFiles);

if (process.env.GITHUB_OUTPUT) {
  const lines = Object.entries(result)
    .filter(([key]) => key !== 'reason')
    .map(([key, value]) => `${key}=${value}`);
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `${lines.join('\n')}\n`, 'utf8');
}

console.log(
  JSON.stringify(
    {
      changedFileCount: changedFiles ? changedFiles.length : null,
      ...result
    },
    null,
    2
  )
);
