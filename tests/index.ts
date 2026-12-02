/*
 * npm test entry point.
 *
 *   npm test          offline suites, no network at all
 *   npm run test:live the same suites plus the ten live role layer checks
 *
 * esbuild bundles this file into .build/tests.mjs, so the suites import the
 * real src modules and the numbers printed here are the numbers the browser
 * computes. Nothing is mocked.
 */
import { runRegistered, suites, caseCount } from "./harness";
import "./role_security";
import "./filter_checklist";
import "./duplicate_control";
import "./bank_import";
import "./category_memory";
import "./overspend";
import "./activity";
import "./password_flow";
import "./registration_checks";
import "./personal_stats";
import "./family_scope";
import "./one_line";
import "./smart_hints";
import "./xlsx_statements";
import "./shops";
import "./gamification";
import { liveSuiteAvailable, registerLiveRlsTests } from "./rls_live";

const wantLive = process.env.RUN_LIVE === "1" || process.argv.includes("live");
if (wantLive) registerLiveRlsTests();

const filter = process.argv[2] && process.argv[2] !== "live" ? process.argv[2] : undefined;
const result = await runRegistered(filter);
for (const line of result.lines) console.log(line);

console.log(`\nsuites: ${suites().join(", ")}`);
console.log(`cases registered: ${caseCount()}`);
if (!wantLive) console.log("live postgres suite skipped: run npm run test:live to include it");
if (wantLive && !liveSuiteAvailable()) console.log("WARNING: the live suite ran without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY");
process.exit(result.failed ? 1 : 0);
