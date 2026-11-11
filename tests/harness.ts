/*
 * The smallest test runner that prints a table a lecturer can read.
 *
 * No framework: esbuild turns the TypeScript suites into one ES module and Node
 * runs it, so the checks use the very functions the browser uses. The same file
 * powers the regression checklist (Alikhan), the role layer security suite
 * (Abilda) and the duplicate import proof (Almansur).
 */
export interface TestCase {
  suite: string;
  name: string;
  run: () => void | Promise<void>;
}

const registry: TestCase[] = [];

export function test(suite: string, name: string, run: TestCase["run"]): void {
  registry.push({ suite, name, run });
}

export function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

export function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`);
  }
}

export function assertClose(actual: number, expected: number, message: string, tolerance = 0.01): void {
  if (Math.abs(actual - expected) > tolerance) {
    throw new Error(`${message}: expected ${expected}, got ${actual}`);
  }
}

export interface RunResult {
  passed: number;
  failed: number;
  lines: string[];
}

export async function runRegistered(filterSuite?: string): Promise<RunResult> {
  const lines: string[] = [];
  let passed = 0;
  let failed = 0;
  let currentSuite = "";

  for (const testCase of registry) {
    if (filterSuite && testCase.suite !== filterSuite) continue;
    if (testCase.suite !== currentSuite) {
      currentSuite = testCase.suite;
      lines.push("");
      lines.push(`# ${currentSuite}`);
    }
    try {
      await testCase.run();
      passed++;
      lines.push(`  pass  ${testCase.name}`);
    } catch (error) {
      failed++;
      lines.push(`  FAIL  ${testCase.name} -> ${(error as Error).message}`);
    }
  }

  lines.push("");
  lines.push(`${passed} passed, ${failed} failed`);
  return { passed, failed, lines };
}

export function suites(): string[] {
  return Array.from(new Set(registry.map((t) => t.suite)));
}

export function caseCount(): number {
  return registry.length;
}
