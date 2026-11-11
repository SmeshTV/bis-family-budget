/*
 * Writes the four sample bank statements to docs/fixtures/*.csv.
 *
 * The screen and the test suite read the statements out of src/samples.ts; the
 * defence papers quote the same text. Keeping the folder generated rather than
 * typed means a receipt changed in the source cannot silently disagree with the
 * file a reviewer opens.
 *
 *   npx esbuild scripts/export-fixtures.ts --bundle --format=esm --platform=node --outfile=.build/fixtures.mjs
 *   node .build/fixtures.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { KASPI_CSV, HALYK_CSV, FREEDOM_CSV, GENERIC_CSV } from "../src/samples";

const files: Array<[string, string]> = [
  ["kaspi.csv", KASPI_CSV],
  ["halyk.csv", HALYK_CSV],
  ["freedom.csv", FREEDOM_CSV],
  ["generic.csv", GENERIC_CSV],
];

mkdirSync("docs/fixtures", { recursive: true });
for (const [name, text] of files) {
  writeFileSync(`docs/fixtures/${name}`, `${text}\n`, "utf8");
  console.log(`docs/fixtures/${name}: ${text.split("\n").length} lines`);
}
