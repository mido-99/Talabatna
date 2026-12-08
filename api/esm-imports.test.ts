import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Vercel compiles each file under api/ on its own and Node loads the result as
// ESM, which resolves nothing without a full file extension. Vite, Vitest and
// tsx accept bare paths, so only this scan catches a missing extension.
const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));
const scannedDirectories = ['api', 'shared'];
const testSuffix = '.test.ts';

const relativeImportPattern = /(?:from|import)\s*\(?\s*'(\.\.?\/[^']*)'(?:\s+with\s*\{[^}]*\})?/g;

function sourceFilePaths(directory: string): string[] {
  return readdirSync(join(repositoryRoot, directory), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((path) => path.endsWith('.ts') && !path.endsWith(testSuffix));
}

function problems(path: string): string[] {
  const source = readFileSync(path, 'utf8');
  return [...source.matchAll(relativeImportPattern)].flatMap((match) => {
    const specifier = match[1] ?? '';
    if (specifier.endsWith('.json')) {
      return /with\s*\{\s*type:\s*'json'\s*\}/.test(match[0])
        ? []
        : [`${path}: ${specifier} needs "with { type: 'json' }"`];
    }
    return specifier.endsWith('.js') ? [] : [`${path}: ${specifier} needs a .js extension`];
  });
}

describe('server imports load as ESM on Vercel', () => {
  it('uses .js extensions and JSON import attributes in api/ and shared/', () => {
    const found = scannedDirectories.flatMap(sourceFilePaths).flatMap(problems);

    expect(found).toEqual([]);
  });
});
