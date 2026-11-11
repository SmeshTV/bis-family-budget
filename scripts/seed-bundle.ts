/*
 * Single entry point for the seed exporter.
 *
 * esbuild bundles this file instead of src/seed.ts directly because the SQL
 * generator needs two things from the application: the deterministic demo
 * dataset, and the exact rule that turns a family id into the short invite code
 * the login screen prints. Importing both from the app source means the
 * generated seed cannot drift from the code that reads it.
 */
export { buildSeedDb } from "../src/seed";
export { inviteCodeFor } from "../src/register";
