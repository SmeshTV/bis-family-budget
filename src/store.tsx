import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Account, Budget, Category, DB, Lang, Role, Session, Tag, Transaction, User } from "./types";
import { can, uid } from "./types";
import { canActInFamily, countFamilyOwners } from "./access";
import { buildSeedDb } from "./seed";
import { dedupePlan, hasDuplicate, type DedupePlan } from "./dedupe";
import { analyzeBankImport, applyImportChoices, importDrafts, type ImportPreview } from "./import";
import { recallCategoryChoice } from "./categoryMemory";
import { familyDb } from "./selectors";
import {
  buildJoiningMember,
  checkRegistration,
  familyForInvite,
  householdByCode,
  householdsFromDb,
  inviteCodeFor,
  inviteFamilyFromResult,
  mergeHouseholds,
  MIN_PASSWORD_LENGTH,
  normaliseInviteCode,
  registrationFailure,
  registrationOk,
  withNewHousehold,
  withRememberedHouseholds,
  type KnownHousehold,
  type InviteFamily,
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
  parseRecoveryLink,
  readAuthSession,
  remoteConfig,
  requestPasswordRecovery,
  setPassword,
  signIn,
  signOut,
  transactionRow,
  userRow,
  verifyRecoveryToken,
  writeAuthSession,
  type AuthSession,
  type ImportResult,
  type OutboxOp,
  type RecoveryTarget,
  type RegisterResult,
  type RemoteConfig,
  type SyncStatus,
} from "./remote";
import { memberActivity, readLoginDates, recordLogin, retentionDue } from "./activity";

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
  /** Forget one household on this device only: no row is touched, the list is memory. */
  removeHousehold: (familyId: string) => void;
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
  registrationChecks: (input: RegistrationInput, confirmedInvite?: InviteFamily | null) => ReturnType<typeof checkRegistration>;
  /** Anonymous, read-only family card for an invite code. */
  lookupInvite: (code: string) => Promise<InviteFamily | null>;
  /** Creating a household or joining one; cloud when configured, local always. */
  register: (input: RegistrationInput, confirmedInvite?: InviteFamily | null) => Promise<{ ok: boolean; message: string; inviteCode?: string }>;
  /** The invite code of the family a person belongs to, printed for relatives. */
  inviteCodeOf: (familyId: string) => string;
  /** Azamat's password flow: the e-mail goes to GoTrue, the answer never confirms existence. */
  recoverPassword: (email: string) => Promise<{ ok: boolean; message: string }>;
  /** Non-null when the page was opened from a recovery link in an e-mail. */
  pendingRecovery: RecoveryTarget | null;
  completeRecovery: (newPassword: string, confirm: string) => Promise<{ ok: boolean; message: string }>;
  changeOwnPassword: (newPassword: string, confirm: string) => Promise<{ ok: boolean; message: string }>;
  /** Arman's retention rule: the member's last activity per device, refreshed on login. */
  loginDates: Record<string, string>;
  activityFor: (userId: string) => ReturnType<typeof memberActivity>;
  /** Removes a dormant member with their movements; only after the announced period and explicit confirm. */
  removeDormantMember: (id: string, confirm: boolean) => ValidationErrors;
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
  // Azamat's recovery link: the app may be opened straight from the e-mail, so
  // the token is read once on start-up and then wiped from the address bar.
  const [pendingRecovery, setPendingRecovery] = useState<RecoveryTarget | null>(() =>
    typeof window === "undefined" ? null : parseRecoveryLink(window.location.href),
  );
  // Arman's activity clock: per device, which day each member last opened the app.
  const [loginDates, setLoginDates] = useState<Record<string, string>>(() => readLoginDates());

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
      // Arman's activity clock: opening the app today is activity today.
      recordLogin(user.id, new Date().toISOString().slice(0, 10));
      setLoginDates(readLoginDates());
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
        setHouseholds((prev) => mergeHouseholds(prev, householdsFromDb(remote, "cloud")));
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
          recordLogin(match.id, new Date().toISOString().slice(0, 10));
          setLoginDates(readLoginDates());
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
      if (!session || !can(session.role, "addTransaction") || draft.familyId !== session.familyId || draft.createdBy !== session.userId) {
        return { familyId: "denied" };
      }
      if (tagIds.some((id) => !db.tags.some((tag) => tag.id === id && tag.familyId === draft.familyId))) {
        return { tagIds: "validation_required" };
      }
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
    [db, session, push],
  );

  const updateTransaction = useCallback<StoreValue["updateTransaction"]>((id, patch, tagIds) => {
    if (!session) return { familyId: "denied" };
    let errors: ValidationErrors = {};
    let saved: Transaction | null = null;
    setDb((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing) return prev;
      if (existing.familyId !== session.familyId) {
        errors = { familyId: "denied" };
        return prev;
      }
      if (!can(session.role, "editOwnTransaction") || (existing.createdBy !== session.userId && !can(session.role, "deleteTransaction"))) {
        errors = { familyId: "denied" };
        return prev;
      }
      if (tagIds.some((tagId) => !prev.tags.some((tag) => tag.id === tagId && tag.familyId === existing.familyId))) {
        errors = { tagIds: "validation_required" };
        return prev;
      }
      const next = { ...existing, ...patch, familyId: existing.familyId, createdBy: existing.createdBy };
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
  }, [session, push]);

  const deleteTransaction = useCallback((id: string) => {
    if (!session || !can(session.role, "deleteTransaction")) return;
    let removed: Transaction | null = null;
    setDb((prev) => {
      const existing = prev.transactions.find((t) => t.id === id);
      if (!existing || existing.familyId !== session.familyId) return prev;
      removed = existing;
      return {
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== id),
        transactionTags: prev.transactionTags.filter((l) => l.transactionId !== id),
        accounts: applyBalance(prev.accounts, existing, -1),
      };
    });
    if (!removed) return;
    push({ table: "transactions", action: "delete", id });
    push({ table: "transaction_tags", action: "delete", id });
  }, [session, push]);

  const addCategory = useCallback<StoreValue["addCategory"]>(
    (draft) => {
      if (!session || !canActInFamily(session, session.familyId, "manageCategories") || draft.familyId !== session.familyId) {
        return { familyId: "denied" };
      }
      const name = draft.name.trim();
      const clash = db.categories.some(
        (c) => c.familyId === session.familyId && c.name.trim().toLowerCase() === name.toLowerCase() && c.type === draft.type,
      );
      if (!name) return { name: "validation_required" };
      if (clash) return { name: "validation_unique_category" };
      const cat: Category = { ...draft, id: uid("cat"), familyId: session.familyId };
      setDb((prev) => ({ ...prev, categories: [...prev.categories, cat] }));
      push({ table: "categories", action: "insert", id: cat.id, row: categoryRow(cat) });
      return {};
    },
    [db.categories, session, push],
  );

  const updateCategory = useCallback<StoreValue["updateCategory"]>(
    (id, patch) => {
      if (!session || !canActInFamily(session, session.familyId, "manageCategories")) return { familyId: "denied" };
      let errors: ValidationErrors = {};
      let saved: Category | null = null;
      setDb((prev) => {
        const existing = prev.categories.find((c) => c.id === id);
        if (!existing || existing.familyId !== session.familyId) {
          errors = { familyId: "denied" };
          return prev;
        }
        if (patch.name !== undefined && !patch.name.trim()) {
          errors = { name: "validation_required" };
          return prev;
        }
        const name = patch.name ?? existing.name;
        const type = patch.type ?? existing.type;
        if (prev.categories.some((c) =>
          c.id !== id && c.familyId === session.familyId
          && c.name.trim().toLowerCase() === name.trim().toLowerCase() && c.type === type,
        )) {
          errors = { name: "validation_unique_category" };
          return prev;
        }
        const next = { ...existing, ...patch, id: existing.id, familyId: existing.familyId };
        saved = next;
        return { ...prev, categories: prev.categories.map((c) => (c.id === id ? next : c)) };
      });
      if (!saved) return errors;
      const row: Record<string, unknown> = {};
      if (patch.name !== undefined) row.name = patch.name;
      if (patch.type !== undefined) row.type = patch.type;
      if (patch.color !== undefined) row.color = patch.color;
      if (patch.icon !== undefined) row.icon = patch.icon;
      if (patch.isActive !== undefined) row.is_active = patch.isActive;
      if (Object.keys(row).length) push({ table: "categories", action: "update", id, row });
      return {};
    },
    [session, push],
  );

  const deleteCategory = useCallback((id: string) => {
    if (!session || !canActInFamily(session, session.familyId, "manageCategories")) return;
    let removed = false;
    setDb((prev) => {
      const existing = prev.categories.find((c) => c.id === id);
      if (!existing || existing.familyId !== session.familyId) return prev;
      if (prev.transactions.some((t) => t.categoryId === id)) return prev;
      removed = true;
      return {
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
        budgets: prev.budgets.filter((b) => b.categoryId !== id),
      };
    });
    if (!removed) return;
    push({ table: "categories", action: "delete", id });
  }, [session, push]);

  const addAccount = useCallback<StoreValue["addAccount"]>((draft) => {
    if (!session || !canActInFamily(session, session.familyId, "manageCategories") || draft.familyId !== session.familyId) {
      return { familyId: "denied" };
    }
    const name = draft.name.trim();
    if (!name) return { name: "validation_required" };
    if (db.accounts.some((a) => a.familyId === session.familyId && a.name.trim().toLowerCase() === name.toLowerCase())) {
      return { name: "validation_required" };
    }
    const acc: Account = { ...draft, id: uid("acc"), familyId: session.familyId };
    setDb((prev) => ({ ...prev, accounts: [...prev.accounts, acc] }));
    push({ table: "accounts", action: "insert", id: acc.id, row: accountRow(acc) });
    return {};
  }, [db.accounts, session, push]);

  const deleteAccount = useCallback((id: string) => {
    if (!session || !canActInFamily(session, session.familyId, "manageCategories")) return;
    let removed = false;
    setDb((prev) => {
      const existing = prev.accounts.find((a) => a.id === id);
      if (!existing || existing.familyId !== session.familyId) return prev;
      if (prev.transactions.some((t) => t.accountId === id)) return prev;
      removed = true;
      return { ...prev, accounts: prev.accounts.filter((a) => a.id !== id) };
    });
    if (!removed) return;
    push({ table: "accounts", action: "delete", id });
  }, [session, push]);

  const addMember = useCallback<StoreValue["addMember"]>(
    (draft) => {
      if (!session || !canActInFamily(session, session.familyId, "manageMembers") || draft.familyId !== session.familyId) {
        return { familyId: "denied" };
      }
      if (!draft.fullName.trim()) return { fullName: "validation_required" };
      if (!draft.email.trim()) return { email: "validation_required" };
      const email = draft.email.trim().toLowerCase();
      if (db.users.some((u) => u.email.trim().toLowerCase() === email)) return { email: "validation_unique_email" };
      if (draft.role === "owner" && countFamilyOwners(db.users, session.familyId) > 0) return { role: "validation_required" };
      const user: User = { ...draft, id: uid("usr"), familyId: session.familyId, createdAt: new Date().toISOString().slice(0, 10) };
      setDb((prev) => ({
        ...prev,
        users: [...prev.users, user],
        preferences: [...prev.preferences, { userId: user.id, language: "en", monthlyReminderDay: 10 }],
      }));
      push({ table: "users", action: "insert", id: user.id, row: userRow(user) });
      push({ table: "user_preferences", action: "insert", id: user.id, row: { user_id: user.id, language: "en", monthly_reminder_day: 10 } });
      return {};
    },
    [db.users, session, push],
  );

  const setMemberRole = useCallback((id: string, role: Role) => {
    if (!session || !canActInFamily(session, session.familyId, "manageMembers")) return;
    let updated = false;
    setDb((prev) => {
      const existing = prev.users.find((u) => u.id === id);
      if (!existing || existing.familyId !== session.familyId || existing.role === role) return prev;
      const owners = countFamilyOwners(prev.users, session.familyId);
      if ((role === "owner" && owners > 0) || (existing.role === "owner" && owners <= 1)) return prev;
      updated = true;
      return { ...prev, users: prev.users.map((u) => (u.id === id ? { ...u, role } : u)) };
    });
    if (!updated) return;
    push({ table: "users", action: "update", id, row: { role } });
  }, [session, push]);

  const deleteMember = useCallback((id: string) => {
    if (!session || !canActInFamily(session, session.familyId, "manageMembers")) return;
    let removed = false;
    setDb((prev) => {
      const existing = prev.users.find((u) => u.id === id);
      if (!existing || existing.familyId !== session.familyId) return prev;
      if (prev.transactions.some((t) => t.createdBy === id)) return prev;
      if (existing.role === "owner" && countFamilyOwners(prev.users, session.familyId) <= 1) return prev;
      removed = true;
      return {
        ...prev,
        users: prev.users.filter((u) => u.id !== id),
        preferences: prev.preferences.filter((p) => p.userId !== id),
      };
    });
    if (!removed) return;
    push({ table: "users", action: "delete", id });
  }, [session, push]);

  const setBudget = useCallback<StoreValue["setBudget"]>((categoryId, period, limitAmount) => {
    if (!session || !canActInFamily(session, session.familyId, "manageBudgets")) return { familyId: "denied" };
    if (!(limitAmount > 0)) return { limitAmount: "validation_amount_positive" };
    let errors: ValidationErrors = {};
    let saved: Budget | null = null;
    let updating = false;
    setDb((prev) => {
      const category = prev.categories.find((c) => c.id === categoryId);
      if (!category || category.familyId !== session.familyId) {
        errors = { categoryId: "validation_required" };
        return prev;
      }
      const current = prev.budgets.find((b) => b.categoryId === categoryId && b.period === period);
      if (prev.budgets.some((b) => b.categoryId === categoryId && b.familyId !== session.familyId)) {
        errors = { familyId: "denied" };
        return prev;
      }
      if (current?.limitAmount === limitAmount) return prev;
      // The same accepted row drives local state and the outbox conversion.
      const row: Budget = current
        ? { ...current, limitAmount }
        : { id: uid("bud"), familyId: session.familyId, categoryId, period, limitAmount };
      saved = row;
      updating = !!current;
      return {
        ...prev,
        budgets: current
          ? prev.budgets.map((b) => (b.id === current.id ? row : b))
          : [...prev.budgets, row],
      };
    });
    if (!saved) return errors;
    const accepted = saved as Budget;
    push({ table: "budgets", action: updating ? "update" : "insert", id: accepted.id, row: budgetRow(accepted) });
    return {};
  }, [session, push]);

  const addTag = useCallback<StoreValue["addTag"]>(
    (label) => {
      if (!session || !canActInFamily(session, session.familyId, "addTransaction")) return { familyId: "denied" };
      if (!label.trim()) return { label: "validation_required" };
      if (db.tags.some((t) => t.familyId === session.familyId && t.label.trim().toLowerCase() === label.trim().toLowerCase())) {
        return { label: "validation_required" };
      }
      const tag: Tag = { id: uid("tag"), familyId: session.familyId, label: label.trim() };
      setDb((prev) => ({ ...prev, tags: [...prev.tags, tag] }));
      push({ table: "tags", action: "insert", id: tag.id, row: { id: tag.id, family_id: tag.familyId, label: tag.label } });
      return {};
    },
    [db.tags, session, push],
  );

  const deleteTag = useCallback((id: string) => {
    if (!session || !canActInFamily(session, session.familyId, "addTransaction")) return;
    let removed = false;
    setDb((prev) => {
      const existing = prev.tags.find((t) => t.id === id);
      if (!existing || existing.familyId !== session.familyId) return prev;
      removed = true;
      return {
        ...prev,
        tags: prev.tags.filter((t) => t.id !== id),
        transactionTags: prev.transactionTags.filter((l) => l.tagId !== id),
      };
    });
    if (!removed) return;
    push({ table: "tags", action: "delete", id });
  }, [session, push]);

  /* ------------------------------------------------- registration (Arman) */

  /** The household list as the registration rules see it: loaded rows first, remembered ones fill the gaps. */
  const scopeDb = useMemo(() => withRememberedHouseholds(db, households), [db, households]);

  const registrationChecks = useCallback(
    (input: RegistrationInput, confirmedInvite?: InviteFamily | null) => checkRegistration(input, scopeDb, confirmedInvite),
    [scopeDb],
  );

  const inviteCodeOf = useCallback(
    (familyId: string) => {
      const family = scopeDb.families.find((f) => f.id === familyId);
      if (!family) return "";
      return family.inviteCode ?? inviteCodeFor(family);
    },
    [scopeDb.families],
  );

  /* ------------------------------------------ Azamat: passwords, recovery */

  /**
   * The e-mail goes to GoTrue and the answer is deliberately vague. Whether or
   * not the address belongs to a member, the screen says the same sentence, so
   * a visitor cannot use the login page to list registered people.
   */
  const recoverPassword = useCallback(async (email: string) => {
    const q = email.trim().toLowerCase();
    if (!q || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q)) return { ok: false, message: "pw_email_missing" };
    const base = remoteConfig();
    if (!base) return { ok: false, message: "pw_offline" };
    try {
      await requestPasswordRecovery(base, q);
      return { ok: true, message: "pw_recovery_sent" };
    } catch (e) {
      return { ok: false, message: `pw_recovery_failed: ${(e as Error).message}` };
    }
  }, []);

  /**
   * Finishing what the e-mail started: trade the recovery token for a session,
   * set the new password, keep that session the way a sign-in would.
   */
  const completeRecovery = useCallback(
    async (newPassword: string, confirm: string) => {
      const base = remoteConfig();
      if (!base || !pendingRecovery) return { ok: false, message: "pw_recovery_missing" };
      if (newPassword.length < MIN_PASSWORD_LENGTH) return { ok: false, message: "pw_too_short" };
      if (newPassword !== confirm) return { ok: false, message: "pw_mismatch" };
      try {
        const token: AuthSession =
          pendingRecovery.kind === "token_hash"
            ? await verifyRecoveryToken(base, pendingRecovery.tokenHash ?? "")
            : { accessToken: pendingRecovery.accessToken ?? "", refreshToken: "", userId: "", email: "", expiresAt: Date.now() + 3600_000 };
        if (!token.accessToken) return { ok: false, message: "pw_recovery_missing" };
        const updated = await setPassword(base, token.accessToken, newPassword);
        const issued: AuthSession = {
          accessToken: updated.accessToken || token.accessToken,
          refreshToken: updated.refreshToken || token.refreshToken,
          userId: updated.userId || token.userId,
          email: updated.email || token.email,
          expiresAt: Date.now() + (updated.expiresIn || 3600) * 1000,
        };
        writeAuthSession(issued);
        setAuth(issued);
        setPendingRecovery(null);
        await connectRemote(issued);
        return { ok: true, message: "pw_recovery_done" };
      } catch (e) {
        return { ok: false, message: `pw_recovery_failed: ${(e as Error).message}` };
      }
    },
    [pendingRecovery, connectRemote],
  );

  /** A signed-in member changes their own password; the offline demo stores no passwords. */
  const changeOwnPassword = useCallback(
    async (newPassword: string, confirm: string) => {
      const base = remoteConfig();
      if (!base) return { ok: false, message: "pw_offline" };
      if (!auth) return { ok: false, message: "pw_signin_first" };
      if (newPassword.length < MIN_PASSWORD_LENGTH) return { ok: false, message: "pw_too_short" };
      if (newPassword !== confirm) return { ok: false, message: "pw_mismatch" };
      try {
        const updated = await setPassword(base, auth.accessToken, newPassword);
        if (updated.accessToken) {
          const issued: AuthSession = {
            ...auth,
            accessToken: updated.accessToken,
            refreshToken: updated.refreshToken || auth.refreshToken,
            userId: updated.userId || auth.userId,
            email: updated.email || auth.email,
            expiresAt: Date.now() + (updated.expiresIn || 3600) * 1000,
          };
          writeAuthSession(issued);
          setAuth(issued);
        }
        return { ok: true, message: "pw_change_done" };
      } catch (e) {
        return { ok: false, message: `pw_change_failed: ${(e as Error).message}` };
      }
    },
    [auth],
  );

  /* --------------------------------- Arman: activity and retention removal */

  const activityFor = useCallback(
    (userId: string) => memberActivity(db, userId, loginDates, new Date().toISOString().slice(0, 10)),
    [db, loginDates],
  );

  // The recovery token sits in the address bar only until the app has read it.
  useEffect(() => {
    if (pendingRecovery && typeof window !== "undefined") {
      window.history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * The announced consequence of dormancy, run only by hand: the guard is the
   * same retention clock the warning shows, so a member who was active last
   * week cannot be swept away, and the owner themselves is never removed.
   */
  const removeDormantMember = useCallback(
    (id: string, confirm: boolean) => {
      if (!session || !canActInFamily(session, session.familyId, "manageMembers")) return { familyId: "denied" };
      if (!confirm) return { confirm: "act_confirm_required" };
      if (id === session.userId) return { self: "act_self" };
      const activity = activityFor(id);
      if (!activity) return { userId: "act_unknown" };
      if (!retentionDue(activity)) return { activity: "act_not_due" };
      let removedUser: User | null = null;
      let takenRows: Transaction[] = [];
      setDb((prev) => {
        const existing = prev.users.find((u) => u.id === id);
        if (!existing || existing.familyId !== session.familyId || existing.role === "owner") return prev;
        removedUser = existing;
        takenRows = prev.transactions.filter((t) => t.createdBy === id && t.familyId === session.familyId);
        const txIds = new Set(takenRows.map((t) => t.id));
        let accounts = prev.accounts;
        for (const t of takenRows) accounts = applyBalance(accounts, t, -1);
        return {
          ...prev,
          users: prev.users.filter((u) => u.id !== id),
          preferences: prev.preferences.filter((p) => p.userId !== id),
          transactions: prev.transactions.filter((t) => !txIds.has(t.id)),
          transactionTags: prev.transactionTags.filter((l) => !txIds.has(l.transactionId)),
          accounts,
        };
      });
      if (!removedUser) return { familyId: "denied" };
      for (const t of takenRows) {
        push({ table: "transactions", action: "delete", id: t.id });
        push({ table: "transaction_tags", action: "delete", id: t.id });
      }
      push({ table: "users", action: "delete", id });
      return {};
    },
    [session, activityFor, push],
  );

  /** Looks a typed code up in the households this device knows, no list required. */
  const householdOfCode = useCallback((code: string) => householdByCode(households, code), [households]);

  /** Drops one entry from the device's memory; the family's rows live on untouched. */
  const removeHousehold = useCallback((familyId: string) => {
    setHouseholds((prev) => prev.filter((h) => h.familyId !== familyId));
  }, []);

  /** A new device can resolve a code without reading any protected family table. */
  const lookupInvite = useCallback(async (code: string): Promise<InviteFamily | null> => {
    const q = normaliseInviteCode(code);
    if (q.length < 3) return null;
    const base = remoteConfig();
    if (base) {
      const result = await callRpc<unknown>(base, "invite_family", { p_code: q });
      return inviteFamilyFromResult(result);
    }
    const known = householdByCode(households, q);
    if (!known) return null;
    return {
      familyId: known.familyId,
      name: known.name,
      inviteCode: known.inviteCode,
      currency: known.currency,
      createdAt: known.createdAt,
      memberCount: known.members.length,
      hasOwner: known.members.some((member) => member.role === "owner"),
    };
  }, [households]);

  /**
   * One entry point for both paths. With Supabase configured the server is the
   * authority: a failed cloud write is reported as a failure, never disguised as
   * a local account that would be unable to sign in later.
   */
  const register = useCallback<StoreValue["register"]>(
    async (input, confirmedInvite) => {
      const base = remoteConfig();
      let invite = confirmedInvite;
      if (base && input.mode === "join_family") {
        try {
          invite = await lookupInvite(input.inviteCode);
        } catch (e) {
          setSyncMessage(`Invite lookup failed: ${(e as Error).message}`);
          return { ok: false, message: "reg_cloud_unavailable" };
        }
      }
      const checks = checkRegistration(input, scopeDb, invite);
      const failure = registrationFailure(checks);
      if (!registrationOk(checks) || failure) return { ok: false, message: failure ?? "validation_required" };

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
          return {
            ok: true,
            message: input.mode === "new_family" ? "reg_cloud_done" : "reg_join_done",
            inviteCode: result.invite_code ? String(result.invite_code) : input.mode === "join_family" ? normaliseInviteCode(input.inviteCode) : undefined,
          };
        } catch (e) {
          setSyncMessage(`Registration in the cloud did not complete: ${(e as Error).message}`);
          return { ok: false, message: "reg_cloud_unavailable" };
        }
      }

      if (input.mode === "new_family") {
        const created = withNewHousehold(db, input, lang);
        setDb(created.db);
        setHouseholds((prev) => mergeHouseholds(prev, householdsFromDb(created.db)));
        setSession({ userId: created.owner.id, familyId: created.family.id, role: "owner" });
        recordLogin(created.owner.id, new Date().toISOString().slice(0, 10));
        setLoginDates(readLoginDates());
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
          source: prev.find((h) => h.familyId === family.id)?.source ?? ("offline" as const),
        }]),
      );
      setSession({ userId: member.id, familyId: family.id, role: "member" });
      recordLogin(member.id, new Date().toISOString().slice(0, 10));
      setLoginDates(readLoginDates());
      return { ok: true, message: "reg_join_done", inviteCode: inviteCodeOf(family.id) };
    },
    [db, scopeDb, lang, households, connectRemote, inviteCodeOf, lookupInvite],
  );

  /* --------------------------------------------------- bank import (Ikmat) */

  const importContext = useCallback(() => {
    if (!session) return null;
    return { familyId: session.familyId, createdBy: session.userId };
  }, [session]);

  const previewImport = useCallback<StoreValue["previewImport"]>(
    (text) => {
      const ctx = importContext();
      if (!ctx || !text.trim()) return null;
      const scoped = familyDb(db, ctx.familyId);
      const base = analyzeBankImport(text, scoped, ctx);
      const choices: Record<number, string> = {};
      for (const row of base.rows) {
        if (row.suggestion.categoryId) continue;
        const remembered = recallCategoryChoice(ctx.familyId, row.source.description, row.source.direction, scoped.categories);
        if (remembered) choices[row.source.line] = remembered.id;
      }
      return applyImportChoices(base, choices, scoped, ctx.familyId);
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
      if (!session || !can(session.role, "importBank")) return { inserted: 0, skipped: 0, message: "validation_required" };
      const ctx = importContext();
      if (!ctx) return { inserted: 0, skipped: 0, message: "validation_required" };
      // Recheck against the current household and ledger. A stale preview cannot
      // carry a deleted or another family's category into the database.
      const checked = applyImportChoices(preview, {}, familyDb(db, ctx.familyId), ctx.familyId);
      const drafts = importDrafts(checked, ctx);
      if (!drafts.length) return { inserted: 0, skipped: checked.counts.duplicate + checked.counts.needs_category + checked.counts.invalid, message: "import_nothing_new" };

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
    [db, importContext, push, session],
  );

  /* -------------------------------------------------- duplicates (Almansur) */

  const duplicates = useCallback<StoreValue["duplicates"]>(() => {
    if (!session) return dedupePlan([]);
    return dedupePlan(db.transactions.filter((t) => t.familyId === session.familyId));
  }, [db.transactions, session]);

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
      removeHousehold,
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
      lookupInvite,
      register,
      inviteCodeOf,
      recoverPassword,
      pendingRecovery,
      completeRecovery,
      changeOwnPassword,
      loginDates,
      activityFor,
      removeDormantMember,
      previewImport,
      commitImport,
      duplicates,
      dropDuplicate,
    }),
    [db, households, householdOfCode, removeHousehold, session, lang, currency, setLang, login, logout, resetDemoData, sync, syncMessage, connectRemote, signInAndConnect, disconnectCloud, auth, allowed, addTransaction, updateTransaction, deleteTransaction, addCategory, updateCategory, deleteCategory, addAccount, deleteAccount, addMember, setMemberRole, deleteMember, setBudget, addTag, deleteTag, registrationChecks, lookupInvite, register, inviteCodeOf, recoverPassword, pendingRecovery, completeRecovery, changeOwnPassword, loginDates, activityFor, removeDormantMember, previewImport, commitImport, duplicates, dropDuplicate],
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
 *  - valid foreign keys, all belonging to the movement's family
 *  - the referenced category must agree with the type
 */
export function validateTransaction(
  draft: Pick<Transaction, "amount" | "categoryId" | "accountId" | "date" | "type" | "familyId" | "createdBy">,
  db: DB,
): ValidationErrors {
  const errors: ValidationErrors = {};
  if (!(draft.amount > 0) || draft.amount > 100_000_000) errors.amount = "validation_amount_positive";
  if (!draft.categoryId) errors.categoryId = "validation_required";
  if (!draft.accountId) errors.accountId = "validation_required";
  if (!draft.date) errors.date = "validation_required";
  if (!draft.familyId) errors.familyId = "validation_required";
  if (!draft.createdBy) errors.createdBy = "validation_required";
  const cat = db.categories.find((c) => c.id === draft.categoryId);
  if (!cat || cat.familyId !== draft.familyId || cat.type !== draft.type) errors.categoryId = "validation_required";
  const account = db.accounts.find((a) => a.id === draft.accountId);
  if (!account || account.familyId !== draft.familyId) errors.accountId = "validation_required";
  const author = db.users.find((u) => u.id === draft.createdBy);
  if (!author || author.familyId !== draft.familyId) errors.createdBy = "validation_required";
  return errors;
}

function applyBalance(accounts: Account[], tx: Transaction, sign: 1 | -1): Account[] {
  const delta = tx.type === "income" ? tx.amount * sign : -tx.amount * sign;
  return accounts.map((a) => (a.id === tx.accountId ? { ...a, balance: Math.round((a.balance + delta) * 100) / 100 } : a));
}
