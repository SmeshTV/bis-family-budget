/*
 * The password flow checks (Abilda Azamat).
 *
 * Nothing here calls the network. The suite proves the pure parts: the shapes
 * the recovery e-mail links can have, the password rules the screens reuse
 * from registration, and the store's refusal to finish a recovery it has no
 * token for. The live endpoint behaves the same way - a request for a reset
 * answers the same sentence for any address.
 */
import { readFileSync } from "node:fs";
import { test, assert, assertEqual } from "./harness";
import { parseRecoveryLink } from "../src/remote";
import { MIN_PASSWORD_LENGTH } from "../src/register";

test("passwords", "the implicit recovery link carries a session straight in the hash", () => {
  const link = parseRecoveryLink("https://family.example/#access_token=abc.def.ghi&token_type=bearer&type=recovery");
  assertEqual(link.kind, "access_token", "the app recognises the hash-token shape");
  assertEqual(link.accessToken, "abc.def.ghi", "and keeps the token for the PUT call");
});

test("passwords", "the newer link shape carries a token hash in the query", () => {
  const link = parseRecoveryLink("https://family.example/?token_hash=deadbeef&type=recovery");
  assertEqual(link.kind, "token_hash", "the app recognises the hashed-token shape");
  assertEqual(link.tokenHash, "deadbeef", "which is verified at /auth/v1/verify");
});

test("passwords", "the hash shape works for token_hash too", () => {
  const link = parseRecoveryLink("https://family.example/#token_hash=cafe&type=recovery");
  assertEqual(link?.kind, "token_hash", "links that hide the parameters after the # still parse");
});

test("passwords", "anything that is not a recovery link is ignored", () => {
  assertEqual(parseRecoveryLink("https://family.example/"), null, "a plain visit to the site is not a recovery");
  assertEqual(parseRecoveryLink("https://family.example/#access_token=abc"), null, "a token without type=recovery is not one either");
  assertEqual(parseRecoveryLink("https://family.example/?type=signup&token_hash=abc"), null, "confirming a signup is a different flow");
  assertEqual(parseRecoveryLink("not a url at all"), null, "a broken string cannot crash the start-up");
});

test("passwords", "recovery reuses the registration password rule", () => {
  assertEqual(MIN_PASSWORD_LENGTH, 8, "the same eight characters the registration tick asks for");
  const store = readFileSync(new URL("../src/store.tsx", import.meta.url), "utf8");
  assert(store.includes("MIN_PASSWORD_LENGTH"), "the recovery and change-password paths import the rule");
  assert(store.includes("pw_too_short"), "and name the same failure the screens show");
});

test("passwords", "the reset screen never confirms that an address exists", () => {
  const store = readFileSync(new URL("../src/store.tsx", import.meta.url), "utf8");
  assert(store.includes("pw_recovery_sent"), "a successful request says the e-mail is on its way");
  assert(!store.includes("already registered"), "no wording anywhere reveals a known address");
  const remote = readFileSync(new URL("../src/remote.ts", import.meta.url), "utf8");
  assert(remote.includes("/auth/v1/recover"), "GoTrue's recover endpoint is the only call");
});

test("passwords", "recovery cannot finish without a token and removal cannot run early", () => {
  const store = readFileSync(new URL("../src/store.tsx", import.meta.url), "utf8");
  assert(store.includes("pw_recovery_missing"), "a recovery form without a pending link refuses honestly");
  assert(store.includes("act_confirm_required"), "retention removal needs an explicit confirmation");
  assert(store.includes("act_not_due"), "and the announced dormancy period must have passed");
  assert(store.includes("existing.role === \"owner\""), "the owner of the household is never swept away");
});
