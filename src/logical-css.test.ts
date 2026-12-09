import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const scannedDirectories = ['src', 'shared', 'api'];
const scannedRootFiles = ['index.html'];
const sourceExtensions = ['.ts', '.tsx', '.css'];
const testSuffix = '.test.ts';
const componentTestSuffix = '.test.tsx';

const physicalDirectionPattern = new RegExp(
  [
    String.raw`(?<!\w)-?(?:m[lr]|p[lr]|left|right)-`,
    String.raw`(?<!\w)(?:border|rounded)-[lr]\b`,
    String.raw`(?<!\w)(?:space|divide)-x-`,
    String.raw`text-(?:left|right)\b`,
    String.raw`(?:margin|padding|border)-(?:left|right)`,
    String.raw`(?:margin|padding)(?:Left|Right)\b`,
    // A swipe side keyed to a swipe action is a Member's physical hand, not CSS.
    String.raw`\b(?:left|right)\s*:(?!\s*(?:SwipeAction\b|['"]?(?:bought|later|remove|none)\b))`,
    String.raw`\b(?:float|clear|text-align)\s*:\s*(?:left|right)`,
  ].join('|'),
);

function sourceFilePaths(directory: string): string[] {
  const entries = readdirSync(join(repositoryRoot, directory), {
    recursive: true,
    withFileTypes: true,
  });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => sourceExtensions.some((extension) => path.endsWith(extension)))
    .filter((path) => !path.endsWith(testSuffix) && !path.endsWith(componentTestSuffix));
}

function physicalDirectionUsages(path: string): string[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .map((line, index) => ({ line, number: index + 1 }))
    .filter(({ line }) => physicalDirectionPattern.test(line))
    .map(({ number }) => `${path.slice(repositoryRoot.length)}:${number}`);
}

describe('CSS direction', () => {
  it('uses only logical direction properties', () => {
    const paths = [
      ...scannedDirectories.flatMap(sourceFilePaths),
      ...scannedRootFiles.map((file) => join(repositoryRoot, file)),
    ];

    expect(paths.flatMap(physicalDirectionUsages)).toEqual([]);
  });

  it.each([
    'ml-4',
    'md:pr-4',
    'hover:ml-2',
    '-ml-2',
    '!pl-2',
    '-right-1',
    'text-left',
    'border-l-2',
    'rounded-r-lg',
    'space-x-2',
    'float: left',
    'margin-left: 4px',
    'style={{ marginLeft: 4 }}',
    'text-align: right',
    'left: 0',
    "right: '0'",
  ])('flags the physical form %s', (usage) => {
    expect(physicalDirectionPattern.test(usage)).toBe(true);
  });

  it.each([
    'ms-4',
    "right: 'bought'",
    'readonly left: SwipeAction;',
    'md:pe-4',
    'text-start',
    'border-s-2',
    'rounded-e-lg',
    'inset-s-0',
    'px-6',
  ])('accepts the logical form %s', (usage) => {
    expect(physicalDirectionPattern.test(usage)).toBe(false);
  });
});
