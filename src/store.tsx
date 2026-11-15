import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Account, Budget, Category, DB, Lang, Role, Session, Tag, Transaction, User } from "./types";
import { can, uid } from "./types";
import { buildSeedDb } from "./seed";
import { dedupePlan, hasDuplicate, type DedupePlan } from "./dedupe";
import { analyzeBankImport, importDrafts, type ImportPreview } from "./import";
import {
  buildJoiningMember,
  checkRegistration,
  familyForInvite,
  householdByCode,
  householdsFromDb,
  inviteCodeFor,
  mergeHouseholds,
  registrationFailure,
  registrationOk,
  withNewHousehold,
  withRememberedHouseholds,
  type KnownHousehold,
  type RegistrationInput,
} from "./register";
import {
  accountRow,
  budgetRow,
  callRpc,
  categoryRow,
  drainOutbox,
  enqueue,
  fetchAll,
  readAuthSession,
  remoteConfig,
  signIn,
  signOut,
  transactionRow,
  userRow,
  writeAuthSession,
  type AuthSession,
  type ImportResult,
  type OutboxOp,
  type RegisterResult,
  type RemoteConfig,
  type SyncStatus,
} from "./remote";

const STORAGE_KEY = "fbt.db.v1";
const SESSION_KEY = "fbt.session.v1";
const LANG_KEY = "fbt.lang.v1";
const HOUSEHOLDS_KEY = "fbt.households.v1";

export type ValidationErrors = Record<string, string | undefined>;

export function hasErrors(errors: ValidationErrors): boolean {
  return Object.values(errors).some(Boolean);
}

interface StoreValue {
  db: DB;
  /** Every household this device has been inside, newest first, even the ones RLS will not currently read. */
  households: KnownHousehold[];
  /** Resolves a typed invite code straight to its household, no list required. */
  householdOfCode: (code: string) => KnownHousehold | undefined;
  session: Session | null;
  lang: Lang;
  /** The currency of the family the signed-in person belongs to. */
  currency: string;
  setLang: (l: Lang) => void;
  login: (userId: string) => void;
  logout: () => void;
  resetDemoData: () => void;
  sync: SyncStatus;
  syncMessage: string;
  connectRemote: (asSession?: AuthSession | null) => Promise<void>;
  signInAndConnect: (email: string, password: string) => Promise<boolean>;
  disconnectCloud: () => Promise<void>;
  cloudEmail: string | null;
  can: (permission: Parameters<typeof can>[1]) => boolean;
  addTransaction: (draft: Omit<Transaction, "id">, tagIds: string[], allowDuplicate?: boolean) => ValidationErrors;
  updateTransaction: (id: string, patch: Partial<Transaction>, tagIds: string[]) => ValidationErrors;
  deleteTransaction: (id: string) => void;
  addCategory: (draft: Omit<Category, "id">) => ValidationErrors;
  updateCategory: (id: string, patch: Partial<Category>) => ValidationErrors;
  deleteCategory: (id: string) => void;
  addAccount: (draft: Omit<Account, "id">) => ValidationErrors;
  deleteAccount: (id: string) => void;
  addMember: (draft: Omit<User, "id">) => ValidationErrors;
  setMemberRole: (id: string, role: Role) => void;
  deleteMember: (id: string) => void;
  setBudget: (categoryId: string, period: string, limitAmount: number) => ValidationErrors;
  addTag: (label: string) => ValidationErrors;
  deleteTag: (id: string) => void;
  /** Registration, the part the screen calls while the boxes are being typed. */
  registrationChecks: (input: RegistrationInput) => ReturnType<typeof checkRegistration>;
  /** Creating a household or joining one; cloud when configured, local always. */
  register: (input: RegistrationInput) => Promise<{ ok: boolean; message: string; inviteCode?: string }>;
  /** The invite code of the family a person belongs to, printed for relatives. */
  inviteCodeOf: (familyId: string) => string;
  /** Bank statement import: preview first, nothing is written before the person agrees. */
  previewImport: (text: string) => ImportPreview | null;
  commitImport: (preview: ImportPreview) => { inserted: number; skipped: number; message: string };
  duplicates: () => DedupePlan;
  dropDuplicate: (id: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

function loadDb(): DB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DB;
      if (parsed.transactions && parsed.categories) return parsed;
    }
  } catch {
    /* fall through to seed */
  }
  return buildSeedDb();
}

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

/**
 * The households this device has been inside. A member can only ever read their
 * own family, so the fetched data always describes one household, and without
 * this list signing into a second one would push the first out of the login
 * screen even though its rows are untouched in PostgreSQL.
 */
function loadHouseholds(): KnownHousehold[] {
  try {
    const raw = localStorage.getItem(HOUSEHOLDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as KnownHousehold[]) : [];
    return Array.isArray(parsed) ? parsed.filter((h) => h && h.familyId && h.inviteCode) : [];
  } catch {
    return [];
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<DB>(() => loadDb());
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [households, setHouseholds] = useState<KnownHousehold[]>(() => {
    const stored = loadHouseholds();
    // The very first run only has the built-in demo household to remember.
    return mergeHouseholds(stored, householdsFromDb(loadDb()));
  });
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem(LANG_KEY) as Lang) || "en");
  const [sync, setSync] = useState<SyncStatus>("offline");
  const [syncMessage, setSyncMessage] = useState("Built-in demo dataset. No network required.");

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }, [db]);

  useEffect(() => {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }, [session]);

  useEffect(() => {
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(HOUSEHOLDS_KEY, JSON.stringify(households));
    } catch {
      /* a private window keeps the list in memory for this session only */
    }
  }, [households]);

  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      // The language lives in user_preferences, the 1:1 table attached to users.
      if (session) {
        setDb((prev) => ({
          ...prev,
          preferences: prev.preferences.map((p) => (p.userId === session.userId ? { ...p, language: l } : p)),
        }));
      }
    },
    [session],
  );

  const login = useCallback(
    (userId: string) => {
      const user = db.users.find((u) => u.id === userId);
      if (!user) return;
      const pref = db.preferences.find((p) => p.userId === user.id);
      setSession({ userId: user.id, familyId: user.familyId, role: user.role });
      // Each member opens in the language stored in their own preferences row.
      setLangState(pref?.language ?? "en");
    },
    [db.users, db.preferences],
  );

  const logout = useCallback(() => setSession(null), []);

  const resetDemoData = useCallback(() => {
    setDb(buildSeedDb());
    setSync("offline");
    setSyncMessage("Built-in demo dataset reloaded. No network required.");
  }, []);

  /* -------------------------------------------------------------- live cloud */

  // Restored from localStorage, so a member who signed in once is not asked
  // again until the token expires.
  const [auth, setAuth] = useState<AuthSession | null>(() => readAuthSession());
  // The config the accepted mutations are sent with; kept in a ref so the
  // mutation callbacks do not change identity on every token refresh.
  const cfgRef = useRef<RemoteConfig | null>(null);

  useEffect(() => {
    const base = remoteConfig();
    cfgRef.current = base && auth ? { ...base, accessToken: auth.accessToken } : null;
  }, [auth]);

  /**
   * Queues an accepted change and flushes the queue in the background. Offline
   * nothing is lost: the row stays in the outbox and the local dataset already
   * shows it.
   */
  const push = useCallback((op: OutboxOp) => {
    const cfg = cfgRef.current;
    if (!cfg) return;
    enqueue(op);
    void drainOutbox(cfg)
      .then((r) => {
        if (r.remaining) setSyncMessage(`Sent ${r.sent}, ${r.remaining} operation(s) still queued in the outbox.`);
      })
      .catch((e: Error) => setSyncMessage(`Write queued: ${e.message}. The local dataset is unaffected.`));
  }, []);

  /**
   * Reads the live PostgreSQL data through PostgREST. The demo never depends on
   * this call: when it fails the app simply stays on the offline dataset.
   * Passing a member's auth session makes RLS see auth.uid(); the bare anon key
   * is allowed to knock but answers with zero rows.
   */
  const connectRemote = useCallback(
    async (asSession?: AuthSession | null) => {
      const base = remoteConfig();
      if (!base) {
        setSync("error");
        setSyncMessage("VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set. Running on the offline dataset.");
        return;
      }
      const who = asSession ?? auth;
      const cfg: RemoteConfig = who ? { ...base, accessToken: who.accessToken } : base;
      setSync("syncing");
      setSyncMessage(who ? `Reading PostgreSQL as ${who.email}...` : "Reading the Supabase tables with the anon key...");
      try {
        const remote = await fetchAll(cfg);
        cfgRef.current = cfg;
        setDb(remote);
        setHouseholds((prev) => mergeHouseholds(prev, householdsFromDb(remote)));
        setSync("live");
        setSyncMessage(
          `Live on Supabase. ${remote.transactions.length} transactions, ${remote.budgets.length} budget rows and ${remote.users.length} members read through PostgreSQL under row level security.`,
        );
        // When the signed-in cloud account is one of the household members, the
        // app opens that member's session so the role matrix applies to them.
        const match = remote.users.find((u) => u.id === who?.userId);
        if (match) {
          setSession({ userId: match.id, familyId: match.familyId, role: match.role });
          const pref = remote.preferences.find((p) => p.userId === match.id);
          setLangState(pref?.language ?? "en");
        }
      } catch (e) {
        setSync("error");
        setSyncMessage(`Supabase not reachable: ${(e as Error).message}. Staying on the offline dataset.`);
      }
    },
    [auth],
  );

  /** Signs a member in at GoTrue, then reads the tables with that token. */
  const signInAndConnect = useCallback(
    async (email: string, password: string) => {
      const base = remoteConfig();
      if (!base) {
        setSync("error");
        setSyncMessage("This build has no VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY, so it stays offline.");
        return false;
      }
      setSync("syncing");
      setSyncMessage("Asking the Supabase Auth endpoint for a token...");
      try {
        const issued = await signIn(base, email, password);
        writeAuthSession(issued);
        setAuth(issued);
        await connectRemote(issued);
        return true;
      } catch (e) {
        setSync("error");
        setSyncMessage(`Sign-in rejected: ${(e as Error).message}`);
        return false;
      }
    },
    [connectRemote],
  );

  const disconnectCloud = useCallback(async () => {
    const base = remoteConfig();
    if (base && auth) await signOut(base, auth.accessToken);
    writeAuthSession(null);
    setAuth(null);
    cfgRef.current = null;
    setSession(null);
    setDb(loadDb());
    setSync("offline");
    setSyncMessage("Signed out of Supabase. The offline dataset stored in this browser is in use again.");
  }, [auth]);

  // A token restored from localStorage reconnects on start-up; a failed
  // reconnect only downgrades the badge, the offline demo keeps working.
  useEffect(() => {
    if (auth) void connectRemote(auth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const allowed = useCallback(
    (permission: Parameters<typeof can>[1]) => (session ? can(session.role, permission) : false),
    [session],
  );

  const addTransaction = useCallback<StoreValue["addTransaction"]>(
    (draft, tagIds, allowDuplicate) => {
      const errors = validateTransaction(draft, db);
      if (hasErrors(errors)) return errors;
      // Almansur's guard: the same day, account, direction, amount and words are
      // one movement, not two. The screen may still insist, and then the row is
      // written with the same fingerprint the database index guards.
      const familyRows = db.transactions.filter((t) => t.familyId === draft.familyId);
      if (!allowDuplicate && hasDuplicate(familyRows, draft)) {
        return { duplicate: "validation_duplicate_suspect" };
      }
      const id = uid("tx");
      const tx: Transaction = { ...draft, id, familyId: draft.familyId };
      setDb((prev) => ({
        ...prev,
        transactions: [tx, ...prev.transactions],
        transactionTags: [...prev.transactionTags, ...tagIds.map((tagId) => ({ transactionId: id, tagId }))],
        accounts: applyBalance(prev.accounts, tx, 1),
      }));
      push({ table: "transactions", action: "insert", id, row: transactionRow(tx) });
      for (const tagId of tagIds) {
        push({ table: "transaction_tags", action: "insert", id, row: { transaction_id: id, tag_id: tagId } });
      }
      return {};
    },
    [db, push],
  );

  const updateTransaction = useCallback<StoreValue["updateTransaction"]>((id, patch, tagIds) => {
    let errors: ValidationErrors = {};
    let saved: Transaction | null = null;
    setDb((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing) return prev;
      const next = { ...existing, ...patch };
      errors = validateTransaction(next, prev);
      if (hasErrors(errors)) return prev;
      const without = prev.transactions.filter((t) => t.id !== id);
      const links = prev.transactionTags.filter((l) => l.transactionId !== id);
      // Reverse the old movement, then apply the new one.
      const accounts = applyBalance(applyBalance(prev.accounts, existing, -1), next, 1);
      saved = next;
      return {
        ...prev,
        transactions: [next, ...without],
        transactionTags: [...links, ...tagIds.map((tagId) => ({ transactionId: id, tagId }))],
        accounts,
      };
    });
    if (saved) push({ table: "transactions", action: "update", id, row: transactionRow(saved) });
    return errors;
  }, [push]);

  const deleteTransaction = useCallback((id: string) => {
    setDb((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing) return prev;
      return {
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
        transactionTags: prev.transactionTags.filter((l) => l.transactionId !== id),
        accounts: applyBalance(prev.accounts, existing, -1),
      };
    });
    push({ table: "transactions", action: "delete", id });
    push({ table: "transaction_tags", action: "delete", id });
  }, [push]);

  const addCategory = useCallback<StoreValue["addCategory"]>(
    (draft) => {
      const clash = db.categories.some(
        (c) => c.familyId === draft.familyId && c.name.trim().toLowerCase() === draft.name.trim().toLowerCase() && c.type === draft.type,
      );
      if (!draft.name.trim()) return { name: "validation_required" };
      if (clash) return { name: "validation_unique_category" };
      const cat: Category = { ...draft, id: uid("cat"), familyId: draft.familyId };
      setDb((prev) => ({ ...prev, categories: [...prev.categories, cat] }));
      push({ table: "categories", action: "insert", id: cat.id, row: categoryRow(cat) });
      return {};
    },
    [db.categories, push],
  );

  const updateCategory = useCallback<StoreValue["updateCategory"]>(
    (id, patch) => {
      if (patch.name !== undefined && !patch.name.trim()) return { name: "validation_required" };
      setDb((prev) => ({ ...prev, categories: prev.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
      const row: Record<string, unknown> = {};
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.color !== undefined) row.color = patch.color;
      if (patch.icon !== undefined) row.icon = patch.icon;
      if (patch.isActive !== undefined) row.is_active = patch.isActive;
      if (Object.keys(row).length) push({ table: "categories", action: "update", id, row });
      return {};
    },
    [push],
  );

  const deleteCategory = useCallback((id: string) => {
    setDb((prev) => {
      if (prev.transactions.some((t) => t.categoryId === id)) return prev;
      return {
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        budgets: prev.budgets.filter((b) => b.categoryId !== id),
      };
    });
    push({ table: "categories", action: "delete", id });
  }, [push]);

  const addAccount = useCallback<StoreValue["addAccount"]>((draft) => {
    if (!draft.name.trim()) return { name: "validation_required" };
    const acc: Account = { ...draft, id: uid("acc"), familyId: draft.familyId };
    setDb((prev) => ({ ...prev, accounts: [...prev.accounts, acc] }));
    push({ table: "accounts", action: "insert", id: acc.id, row: accountRow(acc) });
    return {};
  }, [push]);

  const deleteAccount = useCallback((id: string) => {
    setDb((prev) => (prev.transactions.some((t) => t.accountId === id) ? prev : { ...prev, accounts: prev.accounts.filter((a) => a.id !== id) }));
    push({ table: "accounts", action: "delete", id });
  }, [push]);

  const addMember = useCallback<StoreValue["addMember"]>(
    (draft) => {
      if (!draft.fullName.trim()) return { fullName: "validation_required" };
      if (!draft.email.trim()) return { email: "validation_required" };
      if (db.users.some((u) => u.email.toLowerCase() === draft.email.toLowerCase())) return { email: "validation_unique_email" };
      const user: User = { ...draft, id: uid("usr"), familyId: draft.familyId, createdAt: new Date().toISOString().slice(0, 10) };
      setDb((prev) => ({
        ...prev,
        users: [...prev.users, user],
        preferences: [...prev.preferences, { userId: user.id, language: "en", monthlyReminderDay: 10 }],
      }));
      push({ table: "users", action: "insert", id: user.id, row: userRow(user) });
      push({ table: "user_preferences", action: "insert", id: user.id, row: { user_id: user.id, language: "en", monthly_reminder_day: 10 } });
      return {};
    },
    [db.users, push],
  );

  const setMemberRole = useCallback((id: string, role: Role) => {
    setDb((prev) => ({ ...prev, users: prev.users.map((u) => (u.id === id ? { ...u, role } : u)) }));
    push({ table: "users", action: "update", id, row: { role } });
  }, [push]);

  const deleteMember = useCallback((id: string) => {
    setDb((prev) => {
      if (prev.transactions.some((t) => t.createdBy === id)) return prev;
      if (prev.users.filter((u) => u.role === "owner").length === 1 && prev.users.find((u) => u.id === id)?.role === "owner") return prev;
      return {
        ...prev,
        users: prev.users.filter((u) => u.id !== id),
        preferences: prev.preferences.filter((p) => p.userId !== id),
      };
    });
    push({ table: "users", action: "delete", id });
  }, [push]);

  const setBudget = useCallback<StoreValue["setBudget"]>((categoryId, period, limitAmount) => {
    if (!(limitAmount > 0)) return { limitAmount: "validation_amount_positive" };
    // The row written to PostgreSQL is decided here, not inside the updater, so
    // the same object drives both the local state and the outbox entry.
    const current = db.budgets.find((b) => b.categoryId === categoryId && b.period === period);
    const row: Budget = current
      ? { ...current, limitAmount }
      : { id: uid("bud"), familyId: session?.familyId ?? db.families[0]?.id ?? db.transactions[0]?.familyId ?? "fam_001", categoryId, period, limitAmount };
    setDb((prev) => ({
      ...prev,
      budgets: prev.budgets.some((b) => b.id === row.id)
        ? prev.budgets.map((b) => (b.id === row.id ? row : b))
        : [...prev.budgets, row],
    }));
    push({ table: "budgets", action: current ? "update" : "insert", id: row.id, row: budgetRow(row) });
    return {};
  }, [db.budgets, db.families, db.transactions, session, push]);

  const addTag = useCallback<StoreValue["addTag"]>(
    (label) => {
      if (!label.trim()) return { label: "validation_required" };
      if (db.tags.some((t) => t.label.toLowerCase() === label.trim().toLowerCase())) return { label: "validation_required" };
      const tag: Tag = { id: uid("tag"), familyId: session?.familyId ?? db.families[0]?.id ?? "fam_001", label: label.trim() };
      setDb((prev) => ({ ...prev, tags: [...prev.tags, tag] }));
      push({ table: "tags", action: "insert", id: tag.id, row: { id: tag.id, family_id: tag.familyId, label: tag.label } });
      return {};
    },
    [db.tags, db.families, session, push],
  );

  const deleteTag = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t.id !== id),
      transactionTags: prev.transactionTags.filter((l) => l.tagId !== id),
    }));
    push({ table: "tags", action: "delete", id });
  }, [push]);

  /* ------------------------------------------------- registration (Arman) */

  /** The household list as the registration rules see it: loaded rows first, remembered ones fill the gaps. */
  const scopeDb = useMemo(() => withRememberedHouseholds(db, households), [db, households]);

  const registrationChecks = useCallback((input: RegistrationInput) => checkRegistration(input, scopeDb), [scopeDb]);

  const inviteCodeOf = useCallback(
    (familyId: string) => {
      const family = scopeDb.families.find((f) => f.id === familyId);
      if (!family) return "";
      return family.inviteCode ?? inviteCodeFor(family);
    },
    [scopeDb.families],
  );

  /** Looks a typed code up in the households this device knows, no list required. */
  const householdOfCode = useCallback((code: string) => householdByCode(households, code), [households]);

  /**
   * One entry point for both paths. The cloud is tried first when the build has
   * Supabase configured, because register_family() is the only code that may put
   * a row into auth.users; if the network or the project refuses, the very same
   * checks are applied locally so the household is still created on this machine.
   */
  const register = useCallback<StoreValue["register"]>(
    async (input) => {
      const checks = checkRegistration(input, scopeDb);
      const failure = registrationFailure(checks);
      if (!registrationOk(checks) || failure) return { ok: false, message: failure ?? "validation_required" };

      const base = remoteConfig();
      if (base) {
        try {
          const result =
            input.mode === "new_family"
              ? await callRpc<RegisterResult>(base, "register_family", {
                  p_family_name: input.familyName,
                  p_full_name: input.fullName,
                  p_email: input.email,
                  p_password: input.password,
                  p_currency: input.currency,
                })
              : await callRpc<RegisterResult>(base, "join_family", {
                  p_invite_code: input.inviteCode,
                  p_full_name: input.fullName,
                  p_email: input.email,
                  p_password: input.password,
                });
          setSyncMessage(input.mode === "new_family" ? "reg_cloud_creating" : "reg_cloud_joining");
          const issued = await signIn(base, String(result.email), input.password);
          writeAuthSession(issued);
          setAuth(issued);
          await connectRemote(issued);
          return { ok: true, message: input.mode === "new_family" ? "reg_cloud_done" : "reg_join_done", inviteCode: result.invite_code ? String(result.invite_code) : undefined };
        } catch (e) {
          setSyncMessage(`Registration in the cloud did not complete: ${(e as Error).message}. The household was created locally instead.`);
        }
      }

      if (input.mode === "new_family") {
        const created = withNewHousehold(db, input, lang);
        setDb(created.db);
        setHouseholds((prev) => mergeHouseholds(prev, householdsFromDb(created.db)));
        setSession({ userId: created.owner.id, familyId: created.family.id, role: "owner" });
        return { ok: true, message: "reg_local_done", inviteCode: created.family.inviteCode };
      }

      const family = familyForInvite(scopeDb, input.inviteCode);
      if (!family) return { ok: false, message: "reg_invite_unknown" };
      const member = buildJoiningMember(input, family);
      setDb((prev) => ({
        ...prev,
        families: prev.families.some((f) => f.id === family.id) ? prev.families : [...prev.families, family],
        users: [...prev.users, member],
        preferences: [...prev.preferences, { userId: member.id, language: lang, monthlyReminderDay: 10 }],
      }));
      setHouseholds((prev) =>
        mergeHouseholds(prev, [{
          familyId: family.id,
          name: family.name,
          inviteCode: family.inviteCode ?? inviteCodeFor(family),
          currency: family.currency,
          createdAt: family.createdAt,
          members: [...(prev.find((h) => h.familyId === family.id)?.members ?? []), { id: member.id, fullName: member.fullName, email: member.email, role: member.role }],
          lastSeen: new Date().toISOString().slice(0, 10),
        }]),
      );
      setSession({ userId: member.id, familyId: family.id, role: "member" });
      return { ok: true, message: "reg_join_done", inviteCode: inviteCodeOf(family.id) };
    },
    [db, scopeDb, lang, households, connectRemote, inviteCodeOf],
  );

  /* --------------------------------------------------- bank import (Ikmat) */

  const importContext = useCallback(() => {
    const familyId = session?.familyId ?? db.families[0]?.id;
    const createdBy = session?.userId ?? db.users[0]?.id;
    if (!familyId || !createdBy) return null;
    return { familyId, createdBy };
  }, [session, db.families, db.users]);

  const previewImport = useCallback<StoreValue["previewImport"]>(
    (text) => {
      const ctx = importContext();
      if (!ctx || !text.trim()) return null;
      return analyzeBankImport(text, db, ctx);
    },
    [db, importContext],
  );

  /**
   * Writes the rows the person accepted. The cloud is asked through
   * import_movements(), which is SECURITY INVOKER: the same insert policy that
   * refuses a viewer refuses this call, and the unique index on
   * (family_id, import_key) makes a second upload of one statement a no-op.
   */
  const commitImport = useCallback<StoreValue["commitImport"]>(
    (preview) => {
      const ctx = importContext();
      if (!ctx) return { inserted: 0, skipped: 0, message: "validation_required" };
      const drafts = importDrafts(preview, ctx);
      if (!drafts.length) return { inserted: 0, skipped: preview.counts.duplicate + preview.counts.needs_category + preview.counts.invalid, message: "import_nothing_new" };

      const rows: Transaction[] = drafts.map((d) => ({ ...d, id: uid("tx") }));
      setDb((prev) => ({
        ...prev,
        transactions: [...rows, ...prev.transactions],
        accounts: rows.reduce((accounts, tx) => applyBalance(accounts, tx, 1), prev.accounts),
      }));

      const cfg = cfgRef.current;
      if (cfg) {
        void callRpc<ImportResult>(cfg, "import_movements", {
          p_rows: rows.map((t) => ({
            categoryId: t.categoryId,
            accountId: t.accountId,
            type: t.type,
            amount: t.amount,
            description: t.description,
            date: t.date,
            importKey: t.importKey ?? null,
          })),
        })
          .then((r) => setSyncMessage(`import_cloud (${r.inserted} inserted, ${r.skipped} skipped by the unique index)`))
          .catch((e: Error) => setSyncMessage(`import_cloud_failed: ${e.message}`));
      } else {
        for (const t of rows) push({ table: "transactions", action: "insert", id: t.id, row: transactionRow(t) });
      }
      return { inserted: rows.length, skipped: preview.counts.duplicate, message: "import_done" };
    },
    [db, importContext, push],
  );

  /* -------------------------------------------------- duplicates (Almansur) */

  const duplicates = useCallback<StoreValue["duplicates"]>(() => {
    const familyId = session?.familyId ?? db.families[0]?.id;
    return dedupePlan(db.transactions.filter((t) => t.familyId === familyId));
  }, [db.transactions, db.families, session]);

  const dropDuplicate = useCallback((id: string) => deleteTransaction(id), [deleteTransaction]);

  const currency = useMemo(() => {
    const family = db.families.find((f) => f.id === session?.familyId) ?? db.families[0];
    return family?.currency ?? "KZT";
  }, [db.families, session]);

  const value = useMemo<StoreValue>(
    () => ({
      db,
      session,
      lang,
      currency,
      households,
      householdOfCode,
      setLang,
      login,
      logout,
      resetDemoData,
      sync,
      syncMessage,
      connectRemote,
      signInAndConnect,
      disconnectCloud,
      cloudEmail: auth?.email ?? null,
      can: allowed,
      addTransaction,
      updateTransaction,
      deleteTransaction,
      addCategory,
      updateCategory,
      deleteCategory,
      addAccount,
      deleteAccount,
      addMember,
      setMemberRole,
      deleteMember,
      setBudget,
      addTag,
      deleteTag,
      registrationChecks,
      register,
      inviteCodeOf,
      previewImport,
      commitImport,
      duplicates,
      dropDuplicate,
    }),
    [db, households, householdOfCode, session, lang, currency, setLang, login, logout, resetDemoData, sync, syncMessage, connectRemote, signInAndConnect, disconnectCloud, auth, allowed, addTransaction, updateTransaction, deleteTransaction, addCategory, updateCategory, deleteCategory, addAccount, deleteAccount, addMember, setMemberRole, deleteMember, setBudget, addTag, deleteTag, registrationChecks, register, inviteCodeOf, previewImport, commitImport, duplicates, dropDuplicate],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return ctx;
}

/**
 * Validation rules enforced by the application layer and mirrored by database
 * constraints in supabase/schema.sql:
 *  - required fields (category, account, date)
 *  - amount is a valid range: greater than zero and below the single-entry cap
 *  - valid foreign key, and the referenced category must agree with the type
 */
export function validateTransaction(
  draft: Pick<Transaction, "amount" | "categoryId" | "accountId" | "date" | "type">,
  db: DB,
): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!(draft.amount > 0) || draft.amount > 100_000_000) errors.amount = "validation_amount_positive";
  if (!draft.categoryId) errors.categoryId = "validation_required";
  if (!draft.accountId) errors.accountId = "validation_required";
  if (!draft.date) errors.date = "validation_required";
  const cat = db.categories.find((c) => c.id === draft.categoryId);
  if (cat && cat.type !== draft.type) errors.categoryId = "validation_required";
  return errors;
}

function applyBalance(accounts: Account[], tx: Transaction, sign: 1 | -1): Account[] {
  const delta = tx.type === "income" ? tx.amount * sign : -tx.amount * sign;
  return accounts.map((a) => (a.id === tx.accountId ? { ...a, balance: Math.round((a.balance + delta) * 100) / 100 } : a));
}
