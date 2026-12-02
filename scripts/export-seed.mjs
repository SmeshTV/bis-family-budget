/*
 * Writes seed/demo-data.json from the exact dataset the app boots with.
 *
 * The end-term checklist asks for a seed/ folder with the demo data. The data
 * itself lives in src/seed.ts so the browser, the tests and Supabase can never
 * drift apart; this script only snapshots it into a portable JSON file.
 * The SQL twin of the same data is supabase/seed.sql (npm run export:sql).
 *
 *   npm run export:seed
 */
import { buildSync } from "esbuild";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bundle = path.join(root, ".build", "seed-bundle.mjs");
mkdirSync(path.dirname(bundle), { recursive: true });

buildSync({
  entryPoints: [path.join(root, "scripts", "seed-bundle.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: bundle,
  logLevel: "warning",
});

const { buildSeedDb, inviteCodeFor } = await import(pathToFileURL(bundle).href);
const db = buildSeedDb();
const snapshot = {
  exportedFrom: "src/seed.ts (npm run export:seed)",
  seed: 20261105,
  inviteCode: inviteCodeFor(db.families[0]),
  ...db,
};

const out = path.join(root, "seed");
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, "demo-data.json"), `${JSON.stringify(snapshot, null, 2)}\n`);
console.log(
  `seed/demo-data.json: ${db.families.length} family, ${db.users.length} members, ` +
    `${db.categories.length} categories, ${db.accounts.length} accounts, ` +
    `${db.transactions.length} transactions, ${db.budgets.length} budget rows, ${db.tags.length} tags`,
);
