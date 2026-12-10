import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useStore } from "./store";
import { useT, Card, Button, Field, Badge, Modal, Empty } from "./ui";
import { formatMoney, currentPeriod, periodList, totalsFor, spendingByCategory, budgetRows, monthlyTrend, tagIdsFor, search, toCsv, familyDb, type SearchHit } from "./selectors";
import type { Account, PermissionKey, Recurrence, Role, Transaction, TxType } from "./types";
import { can as canRole, PERMISSIONS, periodOf, ROLES, permissionsOf } from "./types";
import type { ValidationErrors } from "./store";
import { languageNames } from "./i18n";
import type { Lang } from "./types";
import {
  EMPTY_FILTER,
  NEAR_LIMIT,
  applyFilters,
  budgetStateCounts,
  describeFilter,
  isFiltered,
  loadPresets,
  removePreset,
  savePreset,
  starterPresets,
  type BudgetState,
  type FilterPreset,
  type FilterState,
} from "./filters";
import { applyImportChoices, formatLabel, type ImportPreview } from "./import";
import { recallCategoryChoice, rememberCategoryChoice } from "./categoryMemory";
import { SAMPLE_STATEMENTS } from "./samples";
import { draftIsComplete, draftToTransaction, parseLines, type OneLineContext, type OneLineDraft } from "./oneLine";
import { applySmartHint, hintsForDraft, type SmartHint } from "./hints";
import { statementTextFromBytes, writeWorkbook } from "./xlsx";
import { categoryTotals, ledgerOf, placeList, placeSheets, type PlaceSort } from "./shops";
import { familyGoal, leaderboard, loadGoal, saveGoal, shareSummary, type MemberScore } from "./gamify";
import { memberStatistics } from "./personalStats";
import { importOverspendReport, overspendWarning, type OverspendWarning } from "./overspend";
import { memberActivities, ACTIVITY_DELETE_DAYS, ACTIVITY_WARN_DAYS } from "./activity";
import { SUPPORTED_CURRENCIES, emptyRegistration, normaliseInviteCode, registrationOk, type InviteFamily, type RegistrationInput } from "./register";
import { remoteConfig } from "./remote";

/* ------------------------------------------------- shared warning elements */

/**
 * Ikmat's warning line: the crossing is named before the movement exists,
 * with the limit, the total it would reach, and how far over. It sits above
 * Save in every entry path and blocks nothing.
 */
function OverspendChip({ warning, currency, lang }: { warning: OverspendWarning | null; currency: string; lang: Lang }) {
  const t = useT();
  if (!warning) return null;
  return (
    <p className="warn-chip" role="alert">
      {t("os_will_exceed")}: <strong>{warning.categoryName}</strong> · {warning.period} ·{" "}
      {formatMoney(warning.usedAfter, currency, lang)} / {formatMoney(warning.limit, currency, lang)} ·{" "}
      {t("os_over_by")} {formatMoney(warning.overBy, currency, lang)}
    </p>
  );
}

/** A password sentence is a message key plus, when it failed, the server detail. */
function pwMessage(t: (key: string) => string, message: string): string {
  const [key, ...rest] = message.split(":");
  const head = t(key.trim());
  const tail = rest.join(":").trim();
  return tail ? `${head}: ${tail}` : head;
}

/* ---------------------------------------------------------- register panel */

/**
 * The live tick list Arman's checks produce: every rule is recomputed on each
 * keystroke, so the person registering can see which requirement is still open
 * instead of discovering them one by one after a failed submit.
 *
 * `seedCode` opens the panel straight in "join with a code" mode: the login
 * screen hands the typed code over here, so a relative never has to find their
 * family in a list first. The panel is remounted per code, so no effect has to
 * copy a prop into state.
 */
function RegisterPanel({ seedCode }: { seedCode?: string }) {
  const { db, register, registrationChecks, lookupInvite, inviteCodeOf } = useStore();
  const t = useT();
  const [open, setOpen] = useState(Boolean(seedCode));
  const [input, setInput] = useState<RegistrationInput>(() =>
    seedCode ? { ...emptyRegistration(), mode: "join_family", inviteCode: seedCode } : emptyRegistration(),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [invite, setInvite] = useState<InviteFamily | null>(null);
  const [lookup, setLookup] = useState<"idle" | "checking" | "found" | "unknown" | "error">("idle");
  const [copiedCode, setCopiedCode] = useState(false);
  const code = normaliseInviteCode(input.inviteCode);

  useEffect(() => {
    if (input.mode !== "join_family" || code.length < 3) {
      setInvite(null);
      setLookup("idle");
      return;
    }
    let active = true;
    setInvite(null);
    setLookup("checking");
    const timer = window.setTimeout(() => {
      void lookupInvite(code).then((found) => {
        if (!active) return;
        setInvite(found);
        setLookup(found ? "found" : "unknown");
      }).catch(() => {
        if (!active) return;
        setLookup("error");
      });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [input.mode, code, lookupInvite]);

  const checks = registrationChecks(input, invite);
  const ready = registrationOk(checks) && lookup !== "checking" && lookup !== "error";
  const knownCodes = db.families.map((f) => inviteCodeOf(f.id));

  function set<K extends keyof RegistrationInput>(key: K, value: RegistrationInput[K]) {
    setInput((prev) => ({ ...prev, [key]: value }));
  }

  async function submit() {
    setBusy(true);
    const res = await register(input, invite);
    setBusy(false);
    setMessage(res.ok ? `${t(res.message)}${res.inviteCode ? ` · ${t("invite_code")}: ${res.inviteCode}` : ""}` : t(res.message));
    // A successful registration signs the person in, so the app leaves this
    // screen by itself; the message only stays for the refused attempts.
  }

  if (!open) {
    return (
      <button className="link-btn" onClick={() => setOpen(true)}>
        {t("reg_heading")}
      </button>
    );
  }

  return (
    <div className="register-panel">
      <div className="seg">
        <button className={input.mode === "new_family" ? "on" : ""} onClick={() => set("mode", "new_family")}>
          {t("reg_mode_new")}
        </button>
        <button className={input.mode === "join_family" ? "on" : ""} onClick={() => set("mode", "join_family")}>
          {t("reg_mode_join")}
        </button>
      </div>

      <div className="form-grid">
        {input.mode === "new_family" ? (
          <Field label={t("reg_family_name")}>
            <input value={input.familyName} onChange={(e) => set("familyName", e.target.value)} placeholder="Nurmakhanbetov family" />
          </Field>
        ) : (
          <Field label={t("reg_invite")}>
            <input value={input.inviteCode} onChange={(e) => set("inviteCode", e.target.value.toUpperCase())} placeholder={knownCodes[0] ?? "F0000"} />
          </Field>
        )}
        <Field label={t("name")}>
          <input value={input.fullName} onChange={(e) => set("fullName", e.target.value)} placeholder="Arman Nurmakhanbetov" />
        </Field>
        <Field label={t("email")}>
          <input value={input.email} onChange={(e) => set("email", e.target.value)} placeholder="you@example.kz" />
        </Field>
        <Field label={t("cloud_password")}>
          <input type="password" value={input.password} onChange={(e) => set("password", e.target.value)} />
        </Field>
        <Field label={t("reg_password_confirm")}>
          <input type="password" value={input.confirm} onChange={(e) => set("confirm", e.target.value)} />
        </Field>
        {input.mode === "new_family" && (
          <Field label={t("reg_currency")}>
            <select value={input.currency} onChange={(e) => set("currency", e.target.value)}>
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
        )}
      </div>

      {input.mode === "join_family" && code.length >= 3 && (
        <p className="muted small">
          {lookup === "checking" && t("reg_invite_checking")}
          {lookup === "unknown" && t("reg_invite_unknown")}
          {lookup === "error" && t("reg_invite_lookup_failed")}
          {lookup === "found" && invite && (
            <>
              {`${t("login_code_found")}: ${invite.name} · ${t("admin_members")}: ${invite.memberCount} / 10 · `}
              <button
                className="link-btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(invite.inviteCode);
                  setCopiedCode(true);
                }}
              >
                {t("copy_code")}
              </button>
              {copiedCode && ` ✓ ${t("copied")}`}
            </>
          )}
        </p>
      )}

      <p className="muted small">{t("reg_checklist")}</p>
      <ul className="check-list">
        {checks.map((c) => (
          <li key={c.key} className={c.ok ? "ok" : "open"}>
            <span className="tick">{c.ok ? "✓" : "·"}</span>
            {t(c.message)}
          </li>
        ))}
      </ul>

      <div className="modal-foot">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>{t("cancel")}</Button>
        <Button size="sm" onClick={() => void submit()} disabled={!ready || busy}>
          {busy ? t(input.mode === "new_family" ? "reg_cloud_creating" : "reg_cloud_joining") : input.mode === "new_family" ? t("reg_submit_new") : t("reg_submit_join")}
        </Button>
      </div>
      {message && <p className="muted small">{message}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ login */

export function Login() {
  const { households, householdOfCode, removeHousehold, login, lang, setLang, signInAndConnect, cloudEmail, recoverPassword, pendingRecovery, completeRecovery } = useStore();
  const t = useT();
  const cloud = remoteConfig() !== null;
  const [creds, setCreds] = useState({ email: "", password: "" });
  const [code, setCode] = useState("");
  const [seedCode, setSeedCode] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotBusy, setForgotBusy] = useState(false);
  const [forgotMessage, setForgotMessage] = useState("");
  const [recovery, setRecovery] = useState({ next: "", confirm: "", message: "", busy: false });
  const found = householdOfCode(code);

  async function enter() {
    setBusy(true);
    await signInAndConnect(creds.email.trim(), creds.password);
    setBusy(false);
  }

  // The page may have been opened straight from a recovery e-mail. That link
  // replaces the sign-in boxes with one honest question: set the new password.
  if (pendingRecovery) {
    return (
      <div className="login-wrap">
        <div className="login-panel">
          <div className="brand">
            <span className="brand-mark">₸</span>
            <div>
              <h1>{t("appName")}</h1>
              <p className="muted">{t("pw_recovery_heading")}</p>
            </div>
          </div>
          <div className="form-grid">
            <Field label={t("pw_new")}>
              <input type="password" value={recovery.next} onChange={(e) => setRecovery({ ...recovery, next: e.target.value, message: "" })} autoComplete="new-password" />
            </Field>
            <Field label={t("pw_confirm")}>
              <input type="password" value={recovery.confirm} onChange={(e) => setRecovery({ ...recovery, confirm: e.target.value, message: "" })} autoComplete="new-password" />
            </Field>
          </div>
          <Button size="sm" disabled={recovery.busy} onClick={() => {
            setRecovery({ ...recovery, busy: true });
            void completeRecovery(recovery.next, recovery.confirm).then((res) => {
              setRecovery({ ...recovery, busy: false, message: pwMessage(t, res.message) });
            });
          }}>
            {recovery.busy ? t("pw_saving") : t("pw_save")}
          </Button>
          {recovery.message && <p className="muted small">{recovery.message}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="login-wrap">
      <div className="login-panel">
        <div className="brand">
          <span className="brand-mark">₸</span>
          <div>
            <h1>{t("appName")}</h1>
            <p className="muted">{t("tagline")}</p>
          </div>
        </div>
        <div className="lang-row">
          {(["en", "ru", "kk"] as Lang[]).map((l) => (
            <button key={l} className={`lang-btn ${lang === l ? "on" : ""}`} onClick={() => setLang(l)}>
              {languageNames[l]}
            </button>
          ))}
        </div>

        {cloud && (
          <div className="login-block">
            <p className="hint">{t("login_by_password")}</p>
            <div className="form-grid">
              <Field label={t("email")}>
                <input
                  value={creds.email}
                  onChange={(e) => setCreds({ ...creds, email: e.target.value })}
                  placeholder={cloudEmail ?? "aigerim@family.kz"}
                  autoComplete="username"
                />
              </Field>
              <Field label={t("cloud_password")}>
                <input
                  type="password"
                  value={creds.password}
                  onChange={(e) => setCreds({ ...creds, password: e.target.value })}
                  onKeyDown={(e) => e.key === "Enter" && void enter()}
                  autoComplete="current-password"
                />
              </Field>
            </div>
            <Button size="sm" onClick={() => void enter()} disabled={busy || !creds.email.trim() || !creds.password}>
              {busy ? t("reg_cloud_creating") : t("sign_in_cloud")}
            </Button>
            <div>
              <button className="link-btn" onClick={() => setForgotOpen((open) => !open)}>
                {t("pw_forgot")}
              </button>
            </div>
            {forgotOpen && (
              <div className="inline-form">
                <input
                  placeholder={t("email")}
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  autoComplete="username"
                />
                <Button
                  size="sm"
                  disabled={forgotBusy}
                  onClick={() => {
                    setForgotBusy(true);
                    void recoverPassword(forgotEmail).then((res) => {
                      setForgotMessage(pwMessage(t, res.message));
                      setForgotBusy(false);
                    });
                  }}
                >
                  {forgotBusy ? t("pw_sending") : t("pw_send")}
                </Button>
              </div>
            )}
            {forgotMessage && <p className="muted small">{forgotMessage}</p>}
          </div>
        )}

        <div className="login-block">
          <p className="hint">{t("login_by_code")}</p>
          <div className="code-row">
            <input
              className="code-input"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="F0008"
              maxLength={8}
            />
            <Button size="sm" variant="subtle" onClick={() => setSeedCode(code.trim().toUpperCase())} disabled={code.trim().length < 3}>
              {t("login_continue")}
            </Button>
          </div>
          {code.trim() && (
            <p className="muted small">{found ? `${t("login_code_found")}: ${found.name}` : t("login_code_unknown")}</p>
          )}
        </div>

        {households.length > 0 && (
          <div className="login-block">
            <p className="hint">{t("login_known_families")}</p>
            <ul className="household-list">
              {households.map((h) => (
                <li key={h.familyId} className="household">
                  <div className="household-head">
                    <span className="household-name">{h.name}</span>
                    <Badge tone="neutral">{h.inviteCode}</Badge>
                    <Badge tone={h.source === "cloud" ? "good" : "warn"}>{t(h.source === "cloud" ? "household_cloud" : "household_offline")}</Badge>
                    <button className="household-remove" onClick={() => removeHousehold(h.familyId)}>{t("household_remove")}</button>
                  </div>
                  <ul className="account-list">
                    {h.members.map((m) => (
                      <li key={m.id}>
                        <button
                          className="account-btn"
                          onClick={() => {
                            setCreds({ email: m.email, password: creds.password });
                            login(m.id);
                          }}
                        >
                          <span className="avatar">{m.fullName.slice(0, 1)}</span>
                          <span className="account-name">{m.fullName}</span>
                          <Badge tone={m.role === "viewer" ? "warn" : "good"}>{t(`role_${m.role}`)}</Badge>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        )}

        <RegisterPanel key={seedCode ?? "register"} seedCode={seedCode} />
        <p className="muted small">{t("demo_note")}</p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- dashboard */

const CHART_COLORS = ["#34d399", "#60a5fa", "#f59e0b", "#f472b6", "#a78bfa", "#22d3ee", "#fb7185"];

function donutBackground(rows: Array<{ amount: number; category?: { color: string } }>, total: number): string {
  if (total <= 0) return "var(--line)";
  let cursor = 0;
  const stops = rows.map((row, index) => {
    const start = cursor;
    cursor += (row.amount / total) * 100;
    return `${row.category?.color ?? CHART_COLORS[index % CHART_COLORS.length]} ${start}% ${cursor}%`;
  });
  return `conic-gradient(${stops.join(",")})`;
}

export function Dashboard({ onOpenTransactions }: { onOpenTransactions: () => void }) {
  const { db, currency, lang, session, activityFor } = useStore();
  const t = useT();
  const period = currentPeriod(db);
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const today = isoToday();
  const board = useMemo(() => leaderboard(scoped, today, period, lang, familyId), [scoped, today, period, lang, familyId]);
  const me = board.find((row) => row.userId === session?.userId);
  const totals = totalsFor(scoped, period);
  const periods = periodList(scoped);
  const prev = periods.length > 1 ? periods[periods.length - 2] : periods[0] ?? currentPeriod(scoped);
  const prevTotals = totalsFor(scoped, prev);
  const allCat = spendingByCategory(scoped, period);
  const byCat = allCat.slice(0, 7);
  const expenseTotal = allCat.reduce((sum, row) => sum + row.amount, 0);
  const chartBackground = donutBackground(allCat, expenseTotal);
  const trend = monthlyTrend(scoped, 6);
  const maxTrend = Math.max(...trend.map((x) => Math.max(x.income, x.expense)), 1);
  const maxCat = Math.max(...byCat.map((c) => c.amount), 1);
  const [shareMessage, setShareMessage] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  // Arman's clock: a member who has been silent for a month reads the retention
  // sentence the moment they open the Dashboard, before anyone has to explain it.
  const selfActivity = session ? activityFor(session.userId) : null;

  async function copySummary() {
    const text = shareSummary({
      db: scoped,
      board,
      familyName: scoped.families[0]?.name ?? "",
      period,
      lang,
      currency,
    });
    try {
      await navigator.clipboard.writeText(text);
      setShareMessage(null);
      setShareStatus(t("gam_share_done"));
    } catch {
      setShareMessage(text);
      setShareStatus(t("gam_share_failed"));
    }
  }

  return (
    <div className="grid">
      <div className="stat-row">
        <Stat label={t("total_income")} value={formatMoney(totals.income, currency, lang)} tone="good" />
        <Stat label={t("total_expense")} value={formatMoney(totals.expense, currency, lang)} tone="bad" />
        <Stat label={t("net_result")} value={formatMoney(totals.net, currency, lang)} tone={totals.net >= 0 ? "good" : "bad"} />
        <Stat
          label={t("balance")}
          value={formatMoney(scoped.accounts.reduce((s, a) => s + a.balance, 0), currency, lang)}
          tone="neutral"
        />
      </div>

      {selfActivity && selfActivity.level !== "active" && (
        <p className={`warn-chip ${selfActivity.level === "dormant" ? "danger" : ""}`} role="alert">
          {t("act_idle_notice")} <strong>{selfActivity.daysIdle}</strong> {t("act_days")}.{" "}
          {selfActivity.level === "warn"
            ? t("act_warn_tail")
            : `${t("act_dormant_tail")} ${ACTIVITY_DELETE_DAYS} ${t("act_days")}.`}
        </p>
      )}

      <div className="two-col">
        <Card title={`${t("spending_by_category")} · ${period}`}>
          {allCat.length === 0 && <Empty text={t("no_data")} />}
          {allCat.length > 0 && (
            <div className="category-visual">
              <div className="donut" style={{ background: chartBackground }} role="img" aria-label={`${t("spending_by_category")}: ${formatMoney(expenseTotal, currency, lang)}`}>
                <div className="donut-hole">
                  <strong>{formatMoney(expenseTotal, currency, lang)}</strong>
                  <span className="muted small">{t("total_expense")}</span>
                </div>
              </div>
              <ul className="bar-list">
                {byCat.map((row, index) => (
                  <li key={row.categoryId}>
                    <div className="bar-head">
                      <span className="dot" style={{ background: row.category?.color ?? CHART_COLORS[index % CHART_COLORS.length] }} />
                      <span className="bar-name">{row.category?.name ?? row.categoryId}</span>
                      <span className="bar-value">{Math.round((row.amount / expenseTotal) * 100)}%</span>
                    </div>
                    <div className="track">
                      <div className="fill" style={{ width: `${(row.amount / maxCat) * 100}%`, background: row.category?.color ?? CHART_COLORS[index % CHART_COLORS.length] }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title={t("trend")}>
          <ul className="trend">
            {trend.map((row) => (
              <li key={row.period}>
                <div className="trend-bars">
                  <div className="tbar in" style={{ height: `${(row.income / maxTrend) * 100}%` }} title={t("total_income")} />
                  <div className="tbar out" style={{ height: `${(row.expense / maxTrend) * 100}%` }} title={t("total_expense")} />
                </div>
                <span className="trend-label">{row.period.slice(5)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            {t("lastMonth")}: {formatMoney(prevTotals.expense, currency, lang)} · {t("thisMonth")}: {formatMoney(totals.expense, currency, lang)}
          </p>
        </Card>
      </div>

      <div className="two-col">
        <Card title={t("accounts")}>
          <ul className="rows">
            {scoped.accounts.map((a) => (
              <li key={a.id} className="row">
                <span>{a.name}</span>
                <span className="muted">{a.type}</span>
                <strong>{formatMoney(a.balance, currency, lang)}</strong>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title={t("recent_activity")}
          actions={<Button size="sm" variant="subtle" onClick={onOpenTransactions}>{t("add_transaction")}</Button>}
        >
          <ul className="rows">
            {[...scoped.transactions]
              .sort((a, b) => (a.date < b.date ? 1 : -1))
              .slice(0, 8)
              .map((tx) => (
                <TxRow key={tx.id} tx={tx} />
              ))}
          </ul>
        </Card>
      </div>

      <PersonalStatsCard />

      <div className="two-col">
        <Card title={`${t("gam_your_score")} · ${period}`}>
          <ScoreRow me={me} />
          <p className="muted small">{t("gam_rule")}</p>
          <p className="sub-head">{t("gam_badges")}</p>
          <BadgeRow badges={me?.badges ?? board[0]?.badges ?? []} />
          <p className="sub-head">{t("gam_goal")}</p>
          <GoalCard period={period} currency={currency} lang={lang} />
        </Card>
        <Card title={t("gam_board")}>
          <BoardCard board={board} meId={session?.userId} />
        </Card>
      </div>

      <div className="scope-row">
        <Button size="sm" variant="subtle" onClick={() => void copySummary()}>{t("gam_share")}</Button>
        {shareStatus && <span className="muted small">{shareStatus}</span>}
      </div>
      {shareMessage && <textarea className="code-area" rows={8} readOnly value={shareMessage} />}
    </div>
  );
}

/** Arman's member card: one person, one chosen month, the same family ledger. */
function PersonalStatsCard() {
  const { db, currency, lang, session } = useStore();
  const t = useT();
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const periods = Array.from(new Set([...periodList(scoped), currentPeriod(scoped)])).sort().reverse();
  const [memberId, setMemberId] = useState(session?.userId ?? scoped.users[0]?.id ?? "");
  const [period, setPeriod] = useState(currentPeriod(scoped));
  const selectedId = scoped.users.some((user) => user.id === memberId)
    ? memberId
    : session?.userId ?? scoped.users[0]?.id ?? "";
  const selectedPeriod = periods.includes(period) ? period : periods[0];
  const stats = memberStatistics(scoped, selectedId, selectedPeriod);
  const flowTotal = stats ? stats.income + stats.expense : 0;
  const incomeShare = flowTotal > 0 && stats ? Math.round(stats.income / flowTotal * 100) : 0;
  const expenseShare = flowTotal > 0 && stats ? 100 - incomeShare : 0;
  // Ikmat's promise: the same month split by category, one bar each, biggest
  // first, computed from the member's own rows only.
  const categoryBars = useMemo(() => {
    if (!stats) return [];
    const totals = new Map<string, number>();
    for (const tx of scoped.transactions) {
      if (tx.createdBy !== stats.userId || tx.type !== "expense" || periodOf(tx.date) !== stats.period) continue;
      totals.set(tx.categoryId, (totals.get(tx.categoryId) ?? 0) + tx.amount);
    }
    const max = Math.max(...totals.values(), 1);
    return Array.from(totals.entries())
      .map(([categoryId, amount]) => ({
        name: scoped.categories.find((category) => category.id === categoryId)?.name ?? categoryId,
        amount,
        width: Math.round((amount / max) * 100),
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);
  }, [scoped, stats]);

  return (
    <Card title={t("member_stats")}>
      <div className="filter-bar">
        <Field label={t("filter_member")}>
          <select value={selectedId} onChange={(event) => setMemberId(event.target.value)}>
            {scoped.users.map((user) => (
              <option key={user.id} value={user.id}>{user.fullName}</option>
            ))}
          </select>
        </Field>
        <Field label={t("member_period")}>
          <select value={selectedPeriod} onChange={(event) => setPeriod(event.target.value)}>
            {periods.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </Field>
      </div>
      {stats ? (
        <>
          <div className="scope-row">
            <strong>{stats.name}</strong>
            <Badge>{t(`role_${stats.role}`)}</Badge>
            <Badge tone={stats.status === "active" ? "good" : "neutral"}>
              {t(`member_status_${stats.status}`)}
            </Badge>
          </div>
          <div className="stat-row">
            <Stat label={t("total_income")} value={formatMoney(stats.income, currency, lang)} tone="good" />
            <Stat label={t("total_expense")} value={formatMoney(stats.expense, currency, lang)} tone="bad" />
            <Stat label={t("net_result")} value={formatMoney(stats.net, currency, lang)} tone={stats.net >= 0 ? "good" : "bad"} />
            <Stat label={t("count_records")} value={String(stats.movements)} tone="neutral" />
          </div>
          <div className="member-flow">
            <div
              className="member-flow-track"
              role="img"
              aria-label={`${t("total_income")} ${incomeShare}% · ${t("total_expense")} ${expenseShare}%`}
            >
              {flowTotal > 0 && <>
                <span className="member-flow-in" style={{ width: `${incomeShare}%` }} />
                <span className="member-flow-out" style={{ width: `${expenseShare}%` }} />
              </>}
            </div>
            <div className="member-flow-legend">
              <span><i className="flow-dot in" />{t("total_income")} <strong>{incomeShare}%</strong></span>
              <span><i className="flow-dot out" />{t("total_expense")} <strong>{expenseShare}%</strong></span>
            </div>
          </div>
          {categoryBars.length > 0 && (
            <div className="member-cat-bars">
              <p className="muted small">{t("member_month_categories")} · {stats.period}</p>
              {categoryBars.map((bar) => (
                <div key={bar.name} className="cat-bar-row">
                  <span className="cat-bar-name">{bar.name}</span>
                  <div className="track"><div className="fill badge-fill" style={{ width: `${bar.width}%` }} /></div>
                  <strong>{formatMoney(bar.amount, currency, lang)}</strong>
                </div>
              ))}
            </div>
          )}
          <ul className="rows">
            <li className="row"><span>{t("member_active_days")}</span><strong>{stats.activeDays}</strong></li>
            <li className="row"><span>{t("member_last_activity")}</span><strong>{stats.lastDate || t("member_no_activity")}</strong></li>
            <li className="row"><span>{t("member_imported")}</span><strong>{stats.imported}</strong></li>
            <li className="row">
              <span>{t("member_top_category")}</span>
              <strong>{stats.topCategoryId ? scoped.categories.find((category) => category.id === stats.topCategoryId)?.name ?? t("member_no_activity") : t("member_no_activity")}</strong>
            </li>
          </ul>
          <p className="muted small">{t("member_stats_hint")}</p>
        </>
      ) : <Empty text={t("no_data")} />}
    </Card>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone: "good" | "bad" | "neutral" }) {
  return (
    <div className={`stat stat-${tone}`}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

function TxRow({ tx }: { tx: Transaction }) {
  const { db, currency, lang } = useStore();
  const t = useT();
  const scoped = familyDb(db, tx.familyId);
  const category = scoped.categories.find((c) => c.id === tx.categoryId);
  const author = scoped.users.find((u) => u.id === tx.createdBy);
  const tags = tagIdsFor(scoped, tx.id).map((id) => scoped.tags.find((x) => x.id === id)?.label).filter(Boolean);
  return (
    <li className="row tx-row">
      <span className="dot" style={{ background: category?.color }} />
      <span className="tx-main">
        <span className="tx-desc">{tx.description}</span>
        <span className="muted small">
          {category?.name} · {tx.date} · {t("created_by")}: {author?.fullName}
        </span>
        {tags.length > 0 && (
          <span className="tag-line">
            {tags.map((tag) => (
              <Badge key={tag as string}>{tag}</Badge>
            ))}
          </span>
        )}
      </span>
      <strong className={tx.type === "income" ? "pos" : "neg"}>
        {tx.type === "income" ? "+" : "−"}
        {formatMoney(tx.amount, currency, lang)}
      </strong>
    </li>
  );
}

/* --------------------------------------------------------- one line entry */

/** The day the screen writes with, shared by the entry panel and the score. */
function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

/** The store generates its own id, so the parsed draft hands over the rest. */
function withoutId(tx: Transaction): Omit<Transaction, "id"> {
  const { familyId, categoryId, accountId, createdBy, type, amount, description, date, recurrence, isRecurring, importKey } = tx;
  return { familyId, categoryId, accountId, createdBy, type, amount, description, date, recurrence, isRecurring, importKey };
}

/**
 * Almansur's entry: one line writes one movement. A person who just came back
 * from the shops remembers "twelve eleven, four thousand two hundred,
 * groceries, Kaspi" and nothing else, so the screen takes that sentence and
 * shows what it understood before a single row is written. A line it cannot
 * finish is reported as unfinished rather than guessed into the ledger.
 */
function OneLinePanel() {
  const { db, session, addTransaction, currency, lang } = useStore();
  const t = useT();
  const [text, setText] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [picked, setPicked] = useState<Record<number, SmartHint[]>>({});
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);

  const ctx = useMemo<OneLineContext>(
    () => ({
      categories: scoped.categories.filter((c) => c.isActive),
      accounts: scoped.accounts,
      today: isoToday(),
      defaultAccountId: scoped.accounts[0]?.id,
    }),
    [scoped],
  );

  const parsed = useMemo(() => parseLines(text, ctx), [text, ctx]);
  const drafts = useMemo(
    () => parsed.map((draft, i) => (picked[i] ?? []).reduce((current, hint) => applySmartHint(current, hint, ctx.categories), draft)),
    [parsed, picked, ctx.categories],
  );
  const ready = drafts.filter(draftIsComplete).length;

  function save() {
    const ids = { familyId, userId: session?.userId ?? scoped.users[0].id };
    let saved = 0;
    let already = 0;
    for (const draft of drafts) {
      const tx = draftToTransaction(draft, ctx, ids);
      if (!tx) continue;
      const errors = addTransaction(withoutId(tx), []);
      if (errors.duplicate) already += 1;
      else if (Object.keys(errors).length === 0) {
        rememberCategoryChoice(familyId, tx.description, tx.categoryId, tx.type, scoped.categories);
        saved += 1;
      }
    }
    setResult(`${saved} ${t("one_line_saved")}${already ? ` · ${already} ${t("import_status_duplicate")}` : ""}`);
    if (saved > 0) {
      setText("");
      setPicked({});
    }
  }

  return (
    <Card title={t("one_line_title")}>
      <p className="muted small">{t("one_line_hint")}</p>
      <textarea
        className="code-area"
        rows={3}
        value={text}
        placeholder={t("one_line_placeholder")}
        onChange={(e) => { setText(e.target.value); setResult(null); setPicked({}); }}
      />
      <p className="muted small">{t("one_line_examples")}</p>
      {drafts.length > 0 && (
        <ul className="line-list">
          {drafts.map((draft, i) => (
            <DraftLine
              key={`${draft.raw}-${i}`}
              draft={draft}
              ctx={ctx}
              hints={hintsForDraft(scoped, familyId, draft)}
              overspend={
                draft.categoryId && draft.amount !== null
                  ? overspendWarning(scoped, { type: draft.type, amount: draft.amount, date: draft.date, categoryId: draft.categoryId })
                  : null
              }
              currency={currency}
              lang={lang}
              onPick={(hint) => setPicked((prev) => ({
                ...prev,
                [i]: [...(prev[i] ?? []).filter((h) => h.kind !== hint.kind), hint],
              }))}
            />
          ))}
        </ul>
      )}
      <div className="modal-foot">
        <span className="muted small">{ready > 0 ? `${ready} ${t("count_records")}` : t("one_line_nothing")}</span>
        <Button size="sm" onClick={save} disabled={ready === 0}>{t("one_line_save")}</Button>
      </div>
      {result && <p className="muted small">{result}</p>}
    </Card>
  );
}

/** One parsed line: the words as typed, then what the parser read out of them. */
function DraftLine({
  draft,
  ctx,
  hints,
  overspend,
  currency,
  lang,
  onPick,
}: {
  draft: OneLineDraft;
  ctx: OneLineContext;
  hints: SmartHint[];
  overspend: OverspendWarning | null;
  currency: string;
  lang: Lang;
  onPick: (hint: SmartHint) => void;
}) {
  const t = useT();
  const category = ctx.categories.find((c) => c.id === draft.categoryId);
  const account = ctx.accounts.find((a) => a.id === draft.accountId);
  const chips = [
    draft.date,
    `${draft.type === "income" ? "+" : "−"}${draft.amount === null ? "?" : draft.amount.toLocaleString("ru-RU")}`,
    category?.name ?? null,
    account?.name ?? null,
    draft.description || null,
  ].filter((x): x is string => Boolean(x));
  return (
    <li className={`line-item ${draftIsComplete(draft) ? "ok" : "open"}`}>
      <span className="line-raw">{draft.raw}</span>
      <span className="line-found">
        {chips.map((chip) => (
          <Badge key={chip} tone={draftIsComplete(draft) ? "good" : "neutral"}>{chip}</Badge>
        ))}
      </span>
      {draft.missing.length > 0 && (
        <Badge tone="warn">
          {t("one_line_missing")}: {draft.missing.map((m) => t(m)).join(" / ")}
        </Badge>
      )}
      {hints.length > 0 && (
        <span className="hint-row">
          <span className="muted small">{t("hint_title")}:</span>
          {hints.map((hint) => (
            <button
              key={hint.kind}
              className="chip"
              title={`${t(hint.reason)} · ${hint.count}`}
              onClick={() => onPick(hint)}
            >
              {hint.label} · {t(hint.reason)} ({hint.count})
            </button>
          ))}
        </span>
      )}
      {overspend && <OverspendChip warning={overspend} currency={currency} lang={lang} />}
    </li>
  );
}

/* ------------------------------------------------------------ gamification */

/**
 * Alikhan's part of the dashboard. The habit of writing things down is what
 * makes a family budget work, so the numbers that measure it sit on the first
 * screen rather than behind a tab: the score of the person looking at it, how
 * the score is computed, the household leaderboard, and the month's goal.
 *
 * Nothing here is stored. Every point is recomputed from the movements in the
 * database, which is why deleting one takes its points with it.
 */
function ScoreRow({ me }: { me: MemberScore | undefined }) {
  const t = useT();
  if (!me) {
    return <p className="muted small">{t("gam_board_hint")}</p>;
  }
  return (
    <div className="stat-row">
      <Stat label={t("gam_your_score")} value={String(me.points)} tone="neutral" />
      <Stat label={t("gam_streak")} value={`${me.streak} ${t("gam_days")}`} tone={me.streak > 0 ? "good" : "neutral"} />
      <Stat label={t("gam_best")} value={`${me.bestStreak} ${t("gam_days")}`} tone="neutral" />
      <Stat label={t("gam_movements")} value={String(me.movements)} tone="neutral" />
      <Stat label={t("budget_limit")} value={`${me.budgetKept} / ${me.budgetsTotal}`} tone={me.budgetKept === me.budgetsTotal ? "good" : "neutral"} />
    </div>
  );
}

function BadgeRow({ badges }: { badges: MemberScore["badges"] }) {
  return (
    <ul className="badge-list">
      {badges.map((b) => (
        <li key={b.id} className={b.earned ? "earned" : "open"} title={b.detail}>
          <span className="badge-name">{b.name}</span>
          <span className="badge-detail">{b.detail}</span>
          <div className="track">
            <div className="fill badge-fill" style={{ width: `${Math.round(b.progress * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function BoardCard({ board, meId }: { board: MemberScore[]; meId?: string }) {
  const t = useT();
  if (!board.length) return <Empty text={t("no_data")} />;
  return (
    <>
      <table className="table">
        <thead>
          <tr>
            <th>#</th>
            <th>{t("name")}</th>
            <th>{t("gam_points")}</th>
            <th>{t("gam_streak")}</th>
            <th>{t("gam_movements")}</th>
            <th>{t("gam_badges")}</th>
          </tr>
        </thead>
        <tbody>
          {board.map((row, i) => (
            <tr key={row.userId} className={row.userId === meId ? "me" : undefined}>
              <td>{i + 1}</td>
              <td>{row.name}</td>
              <td>{row.points}</td>
              <td>{row.streak}</td>
              <td>{row.movements}</td>
              <td>{row.badges.filter((b) => b.earned).length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">{t("gam_board_hint")}</p>
    </>
  );
}

/**
 * The household's savings goal. It is a decision, not a number that comes out
 * of the bank, so only a role that sets budgets may set it, and clearing it
 * takes the claim of success with it.
 */
function GoalCard({ period, currency, lang }: { period: string; currency: string; lang: Lang }) {
  const { db, session, can } = useStore();
  const t = useT();
  const familyId = session?.familyId ?? db.families[0].id;
  const [target, setTarget] = useState(() => loadGoal(familyId));
  const goal = familyGoal(db, period, target, familyId);
  const left = Math.max(0, goal.target - goal.saved);
  return (
    <>
      <div className="goal-line">
        <span className="bar-name">{t("gam_goal_saved")}</span>
        <strong>{formatMoney(goal.saved, currency, lang)}</strong>
        {goal.target > 0 && <span className="muted"> / {formatMoney(goal.target, currency, lang)}</span>}
      </div>
      <div className="track big">
        <div className="fill good" style={{ width: `${Math.round(goal.share * 100)}%` }} />
      </div>
      <p className="muted small">
        {goal.target === 0
          ? t("gam_goal_none")
          : goal.reached
            ? t("gam_goal_reached")
            : `${formatMoney(left, currency, lang)} ${t("gam_goal_left")}`}
      </p>
      {can("manageBudgets") && (
        <div className="goal-set">
          <Field label={t("gam_goal_target")}>
            <input
              type="number"
              min="0"
              value={target || ""}
              placeholder="0"
              onChange={(e) => setTarget(Number(e.target.value) || 0)}
            />
          </Field>
          <Button size="sm" variant="subtle" onClick={() => setTarget(saveGoal(familyId, target))}>
            {t("gam_goal_set")}
          </Button>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------ transactions */

export function Transactions() {
  const { db, currency, lang, session, can, deleteTransaction, previewImport, commitImport, duplicates, dropDuplicate } = useStore();
  const t = useT();
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  // Alikhan's filter object: one state, serialisable, restorable, testable.
  const [filter, setFilter] = useState<FilterState>(EMPTY_FILTER);
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const starters = useMemo(() => starterPresets(scoped), [scoped]);
  const [presets, setPresets] = useState<FilterPreset[]>(() => loadPresets());
  const [presetName, setPresetName] = useState("");

  const rows = useMemo(() => applyFilters(scoped, filter), [scoped, filter]);
  const chips = describeFilter(scoped, filter);
  const states = budgetStateCounts(scoped, rows);
  const plan = useMemo(() => duplicates(), [duplicates]);
  const set = <K extends keyof FilterState>(key: K, value: FilterState[K]) => setFilter((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="grid">
      <Card
        title={`${t("nav_transactions")} · ${rows.length} / ${scoped.transactions.length} ${t("count_records")}`}
        actions={
          <>
            {can("importBank") && (
              <Button size="sm" variant="subtle" onClick={() => setImporting(true)}>
                {t("import_bank")}
              </Button>
            )}
            {can("addTransaction") ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                {t("add_transaction")}
              </Button>
            ) : (
              <Badge tone="warn">{t("you_cannot")}: {t("perm_addTransaction")}</Badge>
            )}
          </>
        }
      >
        <div className="filter-bar">
          <Field label={t("filter_from")}>
            <input type="date" value={filter.from} onChange={(e) => set("from", e.target.value)} />
          </Field>
          <Field label={t("filter_to")}>
            <input type="date" value={filter.to} onChange={(e) => set("to", e.target.value)} />
          </Field>
          <Field label={t("filter_type")}>
            <select value={filter.type} onChange={(e) => set("type", e.target.value)}>
              <option value="all">{t("all")}</option>
              <option value="income">{t("income")}</option>
              <option value="expense">{t("expense")}</option>
            </select>
          </Field>
          <Field label={t("filter_category")}>
            <select value={filter.categoryId} onChange={(e) => set("categoryId", e.target.value)}>
              <option value="all">{t("all")}</option>
              {scoped.categories.filter((c) => c.isActive).map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_member")}>
            <select value={filter.memberId} onChange={(e) => set("memberId", e.target.value)}>
              <option value="all">{t("all")}</option>
              {scoped.users.map((u) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_tag")}>
            <select value={filter.tagId} onChange={(e) => set("tagId", e.target.value)}>
              <option value="all">{t("all")}</option>
              {scoped.tags.map((tag) => (
                <option key={tag.id} value={tag.id}>{tag.label}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_budget")}>
            <select value={filter.budgetState} onChange={(e) => set("budgetState", e.target.value)}>
              <option value="">{t("budget_all")}</option>
              <option value="over">{t("budget_state_over")}</option>
              <option value="near">{t("budget_state_near")}</option>
              <option value="under">{t("budget_state_under")}</option>
              <option value="no_budget">{t("budget_state_no_budget")}</option>
            </select>
          </Field>
          <Field label={t("filter_min")}>
            <input type="number" min="0" value={filter.minAmount} onChange={(e) => set("minAmount", e.target.value)} />
          </Field>
          <Field label={t("filter_max")}>
            <input type="number" min="0" value={filter.maxAmount} onChange={(e) => set("maxAmount", e.target.value)} />
          </Field>
          <Field label={t("filter_term")}>
            <input value={filter.term} onChange={(e) => set("term", e.target.value)} placeholder={t("search_placeholder")} />
          </Field>
        </div>

        <div className="scope-row">
          <span className="muted small">{isFiltered(filter) ? t("filter_active") : t("filter_none")}:</span>
          {chips.length === 0 && <Badge>{t("all")}</Badge>}
          {chips.map((chip) => (
            <Badge key={chip} tone="neutral">{chip}</Badge>
          ))}
          {isFiltered(filter) && (
            <button className="link-btn" onClick={() => setFilter(EMPTY_FILTER)}>{t("reset_filters")}</button>
          )}
          <span className="muted small">
            {t("budget_state_over")}: {states.over} · {t("budget_state_near")}: {states.near} · {t("budget_state_under")}: {states.under}
          </span>
        </div>

        <div className="scope-row">
          <span className="muted small">{t("filter_presets")}:</span>
          {starters.map((p) => (
            <button key={p.id} className="chip" onClick={() => setFilter({ ...EMPTY_FILTER, ...p.state })}>
              {p.name}
            </button>
          ))}
          {presets.map((p) => (
            <span key={p.id} className="preset">
              <button className="chip" onClick={() => setFilter({ ...EMPTY_FILTER, ...p.state })}>{p.name}</button>
              <button
                className="link-btn"
                title={t("delete")}
                onClick={() => setPresets(removePreset(p.id))}
              >
                ×
              </button>
            </span>
          ))}
          {presets.length === 0 && <span className="muted small">{t("filter_saved_empty")}</span>}
          <input
            className="mini"
            placeholder={t("filter_preset_name")}
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
          />
          <Button
            size="sm"
            variant="subtle"
            disabled={!presetName.trim() || !isFiltered(filter)}
            onClick={() => {
              setPresets(savePreset(presetName, filter));
              setPresetName("");
            }}
          >
            {t("filter_save")}
          </Button>
        </div>

        <ul className="rows">
          {rows.slice(0, 40).map((tx) => {
            const category = scoped.categories.find((c) => c.id === tx.categoryId);
            return (
              <li key={tx.id} className="row tx-row">
                <span className="dot" style={{ background: category?.color }} />
                <span className="tx-main">
                  <span className="tx-desc">
                    {tx.description}
                    {tx.importKey && <span className="muted small"> · {t("imported")}</span>}
                  </span>
                  <span className="muted small">
                    {category?.name} · {tx.date} · {scoped.accounts.find((a) => a.id === tx.accountId)?.name} · {scoped.users.find((u) => u.id === tx.createdBy)?.fullName}
                    {tx.isRecurring && ` · ${t(`recurrence_${tx.recurrence}`)}`}
                  </span>
                </span>
                <strong className={tx.type === "income" ? "pos" : "neg"}>
                  {tx.type === "income" ? "+" : "−"}
                  {formatMoney(tx.amount, currency, lang)}
                </strong>
                <span className="row-actions">
                  {can("addTransaction") && (session?.userId === tx.createdBy || can("deleteTransaction")) && (
                    <Button size="sm" variant="ghost" onClick={() => setEditing(tx)}>
                      {t("edit")}
                    </Button>
                  )}
                  {can("deleteTransaction") && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        if (confirm(t("confirm_delete"))) deleteTransaction(tx.id);
                      }}
                    >
                      {t("delete")}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
          {rows.length === 0 && <Empty text={t("search_noResults")} />}
        </ul>
        {rows.length > 40 && <p className="muted small">40 · {rows.length}</p>}
      </Card>

      {can("addTransaction") && <OneLinePanel />}

      <Card title={t("dup_heading")}>
        {plan.groups.length === 0 ? (
          <p className="muted">{t("dup_clean")}</p>
        ) : (
          <>
            <p className="muted small">
              {plan.groups.length} {t("dup_groups")} · {formatMoney(plan.overstatement, currency, lang)} {t("dup_wasted")}
            </p>
            <ul className="rows">
              {plan.groups.map((g) => (
                <li key={g.key} className="row">
                  <span className="tx-main">
                    <span className="tx-desc">{g.rows[0].description}</span>
                    <span className="muted small">
                      {g.rows.length} × {formatMoney(g.rows[0].amount, currency, lang)} · {g.key}
                    </span>
                  </span>
                  <Badge tone="warn">{t("dup_keep")}: {g.rows.find((r) => r.id === g.keeperId)?.date}</Badge>
                  <Button size="sm" variant="danger" onClick={() => g.rows.filter((r) => r.id !== g.keeperId).forEach((r) => dropDuplicate(r.id))}>
                    {t("dup_fix")}
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      {(creating || editing) && (
        <TransactionForm initial={editing} onClose={() => { setCreating(false); setEditing(null); }} />
      )}
      {importing && <ImportModal preview={previewImport} commit={commitImport} onClose={() => setImporting(false)} />}
    </div>
  );
}

/**
 * Ikmat's import screen. Nothing is written until the preview has been shown:
 * the format, the row count, the direction of every line, the category the
 * decision table suggested, and which lines the duplicate detector already
 * recognises.
 *
 * The file button takes what the bank actually hands out. A Kaspi .xlsx and a
 * Halyk .csv of the same week have to end as the same preview and the same
 * rows, so the workbook is only turned into the text grid the CSV pipeline
 * already understands; the parsing itself is never repeated here.
 */
function ImportModal({
  preview,
  commit,
  onClose,
}: {
  preview: (text: string) => ImportPreview | null;
  commit: (preview: ImportPreview) => { inserted: number; skipped: number; message: string };
  onClose: () => void;
}) {
  const { db, session, currency, lang } = useStore();
  const t = useT();
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [file, setFile] = useState<{ name: string; problems: string[] } | null>(null);
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const base = useMemo(() => preview(text), [preview, text]);
  const shown = useMemo(
    () => base ? applyImportChoices(base, choices, scoped, familyId) : null,
    [base, choices, scoped, familyId],
  );
  // Ikmat's warning also covers the import: which new rows, taken in file
  // order, would push a category over its limit once the whole batch lands.
  const importOverspend = useMemo(() => {
    if (!shown) return null;
    const accepted = shown.rows
      .filter((r) => r.status === "new" && r.suggestion.categoryId)
      .map((r) => ({ line: r.source.line, type: r.source.direction, amount: r.source.amount, date: r.source.date, categoryId: r.suggestion.categoryId }));
    return importOverspendReport(scoped, accepted);
  }, [shown, scoped]);

  function chooseCategory(line: number, description: string, type: TxType, categoryId: string) {
    setChoices((prev) => ({ ...prev, [line]: categoryId }));
    if (categoryId) rememberCategoryChoice(familyId, description, categoryId, type, scoped.categories);
  }

  async function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    const bytes = new Uint8Array(await picked.arrayBuffer());
    const parsed = statementTextFromBytes(bytes, picked.name);
    setFile({ name: picked.name, problems: parsed.problems });
    setText(parsed.text);
    setChoices({});
    setResult(null);
    e.target.value = "";
  }

  return (
    <Modal title={t("import_bank")} onClose={onClose}>
      <div className="scope-row">
        {SAMPLE_STATEMENTS.map((s) => (
          <button key={s.id} className={`chip ${text === s.text ? "on" : ""}`} onClick={() => { setText(s.text); setChoices({}); setResult(null); setFile(null); }}>
            {s.label}
          </button>
        ))}
      </div>
      <Field label={t("import_file")}>
        <input type="file" accept=".xlsx,.xlsm,.xltx,.xltm,.csv,.txt" onChange={(e) => void pickFile(e)} />
      </Field>
      <p className="muted small">{t("import_file_hint")}</p>
      {file && (
        <p className="muted small">
          {t("import_file_name")}: <strong>{file.name}</strong>
          {file.problems.length > 0 && ` · ${t("import_problems")}: ${file.problems.join(", ")}`}
        </p>
      )}
      <Field label={t("import_paste")}>
        <textarea className="code-area" rows={6} value={text} onChange={(e) => { setText(e.target.value); setChoices({}); setResult(null); }} placeholder="Дата,Описание,Сумма" />
      </Field>

      {shown && (
        <>
          <p className="muted small">
            {t("import_detected")}: <strong>{formatLabel(shown.format)}</strong> · {t("import_counts")}:{" "}
            {shown.counts.new} / {shown.counts.duplicate} / {shown.counts.needs_category} / {shown.counts.invalid}
          </p>
          {shown.problems.length > 0 && (
            <p className="field-error">
              {t("import_problems")}: {shown.problems.slice(0, 6).join(", ")}
            </p>
          )}
          {importOverspend && importOverspend.lines.length > 0 && (
            <p className="warn-chip" role="alert">
              {importOverspend.lines.length} {t("os_import_rows")}:{" "}
              {importOverspend.lines.map((line) => `#${line}`).join(" ")} ·{" "}
              {formatMoney(importOverspend.amount, currency, lang)}
            </p>
          )}
          <div className="table-scroll">
            <table className="table import-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t("date")}</th>
                  <th>{t("description")}</th>
                  <th>{t("amount")}</th>
                  <th>{t("category")}</th>
                  <th>{t("account")}</th>
                  <th>{t("tx_type")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.rows.map((r) => (
                  <tr key={r.source.line}>
                    <td>{r.source.line}</td>
                    <td>{r.source.date}</td>
                    <td>{r.source.description}</td>
                    <td>{r.source.amount.toLocaleString()} {r.source.direction === "income" ? "↑" : "↓"}</td>
                    <td>
                      <select
                        className="import-category"
                        aria-label={`${t("category")} · ${r.source.line}`}
                        value={r.suggestion.categoryId}
                        onChange={(e) => chooseCategory(r.source.line, r.source.description, r.source.direction, e.target.value)}
                      >
                        <option value="">{t("import_status_needs_category")}</option>
                        {scoped.categories.filter((c) => c.isActive && c.type === r.source.direction).map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </td>
                    <td>{r.suggestion.accountName}</td>
                    <td>
                      <Badge tone={r.status === "new" ? "good" : r.status === "duplicate" ? "warn" : "bad"}>
                        {t(`import_status_${r.status}`)}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">{t("import_help")}</p>
        </>
      )}

      <div className="modal-foot">
        <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
        <Button
          disabled={!shown || shown.counts.new === 0}
          onClick={() => {
            if (!shown) return;
            const res = commit(shown);
            setResult(`${res.inserted} ${t("import_done")}${res.skipped ? ` · ${res.skipped} ${t("import_status_duplicate")}` : ""}`);
          }}
        >
          {t("import_accept")}
        </Button>
      </div>
      {result && <p className="muted small">{result}</p>}
    </Modal>
  );
}

function TransactionForm({ initial, onClose }: { initial: Transaction | null; onClose: () => void }) {
  const { db, session, addTransaction, updateTransaction, currency, lang } = useStore();
  const t = useT();
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const [type, setType] = useState<TxType>(initial?.type ?? "expense");
  const [categoryId, setCategoryId] = useState(
    initial?.categoryId ??
    recallCategoryChoice(familyId, initial?.description ?? "", initial?.type ?? "expense", scoped.categories)?.id ??
    scoped.categories.find((c) => c.type === (initial?.type ?? "expense") && c.isActive)?.id ?? "",
  );
  const [categoryTouched, setCategoryTouched] = useState(Boolean(initial));
  const [accountId, setAccountId] = useState(initial?.accountId ?? scoped.accounts[0]?.id ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [date, setDate] = useState(initial?.date ?? new Date().toISOString().slice(0, 10));
  const [recurrence, setRecurrence] = useState<Recurrence>(initial?.recurrence ?? "none");
  const [tagIds, setTagIds] = useState<string[]>(initial ? tagIdsFor(db, initial.id) : []);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [sureItIsNew, setSureItIsNew] = useState(false);

  const visibleCategories = scoped.categories.filter((c) => c.type === type && c.isActive);

  // Ikmat's rule: warn the moment this draft would pass a monthly limit, with
  // the row being edited excluded so a downward fix clears the warning.
  const overspend = useMemo(
    () =>
      overspendWarning(
        scoped,
        { type, amount: Number(amount) || 0, date, categoryId },
        initial?.id ?? "",
      ),
    [scoped, type, amount, date, categoryId, initial],
  );

  function submit() {
    const draft = {
      familyId,
      categoryId,
      accountId,
      createdBy: session?.userId ?? scoped.users[0].id,
      type,
      amount: Number(amount),
      description: description.trim() || t(type),
      date,
      recurrence,
      isRecurring: recurrence !== "none",
    };
    const res = initial
      ? updateTransaction(initial.id, draft, tagIds)
      : addTransaction(draft, tagIds, sureItIsNew);
    if (Object.keys(res).length) {
      setErrors(res);
      return;
    }
    if (!initial) rememberCategoryChoice(familyId, draft.description, categoryId, type, scoped.categories);
    onClose();
  }

  return (
    <Modal title={initial ? t("edit_transaction") : t("add_transaction")} onClose={onClose}>
      <div className="form-grid">
        <Field label={t("tx_type")}>
          <div className="seg">
            <button className={type === "expense" ? "on" : ""} onClick={() => { setType("expense"); setCategoryTouched(true); setCategoryId(scoped.categories.find((c) => c.type === "expense" && c.isActive)?.id ?? ""); }}>
              {t("expense")}
            </button>
            <button className={type === "income" ? "on" : ""} onClick={() => { setType("income"); setCategoryTouched(true); setCategoryId(scoped.categories.find((c) => c.type === "income" && c.isActive)?.id ?? ""); }}>
              {t("income")}
            </button>
          </div>
        </Field>
        <Field label={t("amount")} error={errors.amount ? t(errors.amount) : undefined}>
          <input type="number" min="1" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </Field>
        <Field label={t("category")} error={errors.categoryId ? t(errors.categoryId) : undefined}>
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setCategoryTouched(true); }}>
            {visibleCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label={t("account")}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {scoped.accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
        <Field label={t("date")}>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t("recurring")}>
          <select value={recurrence} onChange={(e) => setRecurrence(e.target.value as Recurrence)}>
            {(["none", "weekly", "monthly", "yearly"] as Recurrence[]).map((r) => (
              <option key={r} value={r}>{t(`recurrence_${r}`)}</option>
            ))}
          </select>
        </Field>
        <Field label={t("description")}>
          <input
            value={description}
            onChange={(e) => {
              const value = e.target.value;
              setDescription(value);
              if (!initial && !categoryTouched) {
                const remembered = recallCategoryChoice(familyId, value, type, scoped.categories);
                if (remembered) setCategoryId(remembered.id);
              }
            }}
            placeholder={t("description")}
          />
        </Field>
        <Field label={t("tags")}>
          <div className="chip-row">
            {scoped.tags.map((tag) => (
              <button
                key={tag.id}
                className={`chip ${tagIds.includes(tag.id) ? "on" : ""}`}
                onClick={() => setTagIds((prev) => (prev.includes(tag.id) ? prev.filter((x) => x !== tag.id) : [...prev, tag.id]))}
              >
                {tag.label}
              </button>
            ))}
          </div>
        </Field>
      </div>
      <OverspendChip warning={overspend} currency={currency} lang={lang} />
      {errors.duplicate && (
        <label className="confirm-dup">
          <input
            type="checkbox"
            checked={sureItIsNew}
            onChange={(e) => { setSureItIsNew(e.target.checked); setErrors({}); }}
          />
          <span>{t("validation_duplicate_suspect")}</span>
        </label>
      )}
      <div className="modal-foot">
        <Button variant="ghost" onClick={onClose}>{t("cancel")}</Button>
        <Button onClick={submit}>{t("save")}</Button>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ budgets */

function budgetRowState(r: { limit: number; used: number }): BudgetState {
  if (r.limit <= 0) return "no_budget";
  const ratio = r.used / r.limit;
  if (ratio > 1) return "over";
  if (ratio >= NEAR_LIMIT) return "near";
  return "under";
}

const BUDGET_STATES: BudgetState[] = ["over", "near", "under", "no_budget"];

export function Budgets() {
  const { db, currency, lang, can, setBudget, session } = useStore();
  const t = useT();
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const [period, setPeriod] = useState(currentPeriod(scoped));
  const [state, setState] = useState("");
  const [query, setQuery] = useState("");

  const all = useMemo(() => budgetRows(scoped, period), [scoped, period]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all
      .filter((r) => (state === "" ? true : budgetRowState(r) === state))
      .filter((r) => (q ? r.category.name.toLowerCase().includes(q) : true));
  }, [all, state, query]);

  const totalLimit = all.reduce((s, r) => s + r.limit, 0);
  const totalUsed = all.reduce((s, r) => s + r.used, 0);
  const stateCounts = useMemo(() => {
    const counts: Record<BudgetState, number> = { over: 0, near: 0, under: 0, no_budget: 0 };
    for (const r of all) counts[budgetRowState(r)]++;
    return counts;
  }, [all]);

  return (
    <Card
      title={t("nav_budgets")}
      actions={
        <select className="mini" value={period} onChange={(e) => setPeriod(e.target.value)}>
          {periodList(scoped).map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>
      }
    >
      <div className="stat-row">
        <Stat label={t("budget_limit")} value={formatMoney(totalLimit, currency, lang)} tone="neutral" />
        <Stat label={t("spent")} value={formatMoney(totalUsed, currency, lang)} tone="bad" />
        <Stat label={t("remaining")} value={formatMoney(totalLimit - totalUsed, currency, lang)} tone={totalLimit - totalUsed >= 0 ? "good" : "bad"} />
      </div>
      <div className="filter-bar">
        <Field label={t("budget_search")}>
          <input
            type="search"
            className="grow"
            value={query}
            placeholder={t("budget_search")}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Field label={t("filter_budget")}>
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">{t("budget_all")}</option>
            {BUDGET_STATES.map((s) => (
              <option key={s} value={s}>
                {t(`budget_state_${s}`)} ({stateCounts[s]})
              </option>
            ))}
          </select>
        </Field>
        <div className="chip-row">
          {BUDGET_STATES.map((s) => (
            <button
              key={s}
              type="button"
              className={`chip ${state === s ? "on" : ""}`}
              onClick={() => setState(state === s ? "" : s)}
            >
              {t(`budget_state_${s}`)} <b>{stateCounts[s]}</b>
            </button>
          ))}
        </div>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>{t("category")}</th>
            <th>{t("spent")}</th>
            <th>{t("budget_limit")}</th>
            <th>{t("usage")}</th>
            <th>{t("remaining")}</th>
            <th>{t("filter_budget")}</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.category.id}>
              <td>
                <span className="dot" style={{ background: r.category.color }} /> {r.category.name}
              </td>
              <td>{formatMoney(r.used, currency, lang)}</td>
              <td>
                {can("manageBudgets") ? (
                  <input
                    className="inline-num"
                    type="number"
                    min="0"
                    value={r.limit || ""}
                    placeholder={t("set_limit")}
                    onChange={(e) => setBudget(r.category.id, period, Number(e.target.value))}
                  />
                ) : (
                  r.limit ? formatMoney(r.limit, currency, lang) : <span className="muted">{t("no_budget_set")}</span>
                )}
              </td>
              <td>
                <div className="track slim">
                  <div className={`fill ${r.over ? "over" : ""}`} style={{ width: `${Math.min(r.ratio * 100, 100)}%`, background: r.category.color }} />
                </div>
              </td>
              <td>
                {r.over ? <Badge tone="bad">{t("over_budget")}</Badge> : r.limit > 0 ? formatMoney(r.remaining, currency, lang) : <span className="muted">{t("no_budget_set")}</span>}
              </td>
              <td>
                <Badge tone={budgetRowState(r) === "over" ? "bad" : budgetRowState(r) === "near" ? "warn" : budgetRowState(r) === "under" ? "good" : "neutral"}>
                  {t(`budget_state_${budgetRowState(r)}`)}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 && <p className="muted">{t("filter_nothing")}</p>}
    </Card>
  );
}

/* ------------------------------------------------------------------ reports */

/** Last calendar day of YYYY-MM, so reports include the 29th, 30th and 31st. */
function periodEnd(period: string): string {
  const [year, month] = period.split("-").map(Number);
  const day = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${period}-${String(day).padStart(2, "0")}`;
}

export function Reports() {
  const { db, currency, lang, can, session } = useStore();
  const t = useT();
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const [filter, setFilter] = useState<FilterState>({
    ...EMPTY_FILTER,
    from: `${periodList(scoped)[0] ?? "2026-06"}-01`,
    to: periodEnd(currentPeriod(scoped)),
  });
  const { from, to } = filter;
  const [sort, setSort] = useState<PlaceSort>("total");

  // The report range runs through the same engine as the transaction list, so a
  // number on this screen and the rows behind it cannot disagree.
  const rows = useMemo(() => applyFilters(scoped, filter), [scoped, filter]);
  const expense = rows.filter((r) => r.type === "expense").reduce((s, r) => s + r.amount, 0);
  const income = rows.filter((r) => r.type === "income").reduce((s, r) => s + r.amount, 0);
  const days = Math.max(1, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000));
  const byCat = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows.filter((x) => x.type === "expense")) map.set(r.categoryId, (map.get(r.categoryId) ?? 0) + r.amount);
    return Array.from(map.entries()).map(([id, amount]) => ({ name: scoped.categories.find((c) => c.id === id)?.name ?? id, amount })).sort((a, b) => b.amount - a.amount);
  }, [rows, scoped.categories]);

  // Ikmat's list. The same period boundaries as the charts above, the same
  // ledger the tests add up, so a shop total here is a number the reports tab
  // already agrees with. Income is not a shop, so the merchant list reads the
  // expense rows only, while the category totals keep both sides apart.
  const shopRows = useMemo(
    () => ledgerOf(scoped, familyId).filter((r) => r.date >= from && r.date <= to),
    [scoped, familyId, from, to],
  );
  const places = useMemo(() => placeList(shopRows, sort), [shopRows, sort]);
  const placeCategories = useMemo(() => categoryTotals(shopRows), [shopRows]);

  function save(name: string, data: BlobPart, mime: string) {
    const url = URL.createObjectURL(new Blob([data], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadXlsx() {
    const bytes = writeWorkbook(placeSheets(places, placeCategories, currency));
    // The packer hands back a view; a download wants its own buffer, so the
    // bytes are copied before they go into the Blob.
    save(`family-budget-${from}_${to}.xlsx`, bytes.slice().buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  }

  function download() {
    save(`family-budget-${from}_${to}.csv`, toCsv(rows, scoped), "text/csv;charset=utf-8");
  }

  const set = (patch: Partial<FilterState>) => setFilter((prev) => ({ ...prev, ...patch }));

  return (
    <div className="grid">
      <Card title={t("reports_title")}>
        <div className="filter-bar">
          <Field label={t("filter_from")}>
            <input type="date" value={from} onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label={t("filter_to")}>
            <input type="date" value={to} onChange={(e) => set({ to: e.target.value })} />
          </Field>
          <Field label={t("filter_type")}>
            <select value={filter.type} onChange={(e) => set({ type: e.target.value })}>
              <option value="all">{t("all")}</option>
              <option value="income">{t("income")}</option>
              <option value="expense">{t("expense")}</option>
            </select>
          </Field>
          <Field label={t("filter_category")}>
            <select value={filter.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              <option value="all">{t("all")}</option>
              {scoped.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_member")}>
            <select value={filter.memberId} onChange={(e) => set({ memberId: e.target.value })}>
              <option value="all">{t("all")}</option>
              {scoped.users.map((u) => (
                <option key={u.id} value={u.id}>{u.fullName}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_budget")}>
            <select value={filter.budgetState} onChange={(e) => set({ budgetState: e.target.value })}>
              <option value="">{t("budget_all")}</option>
              {(["over", "near", "under", "no_budget"] as BudgetState[]).map((s) => (
                <option key={s} value={s}>{t(`budget_state_${s}`)}</option>
              ))}
            </select>
          </Field>
          <Field label={t("filter_term")}>
            <input type="search" value={filter.term} onChange={(e) => set({ term: e.target.value })} />
          </Field>
        </div>
        <div className="stat-row">
          <Stat label={t("total_income")} value={formatMoney(income, currency, lang)} tone="good" />
          <Stat label={t("total_expense")} value={formatMoney(expense, currency, lang)} tone="bad" />
          <Stat label={t("net_result")} value={formatMoney(income - expense, currency, lang)} tone={income - expense >= 0 ? "good" : "bad"} />
          <Stat label={t("avg_daily")} value={formatMoney(expense / days, currency, lang)} tone="neutral" />
          <Stat label={t("top_category")} value={byCat[0]?.name ?? "—"} tone="neutral" />
        </div>
        <ul className="bar-list">
          {byCat.map((c) => (
            <li key={c.name}>
              <div className="bar-head">
                <span className="bar-name">{c.name}</span>
                <span className="bar-value">{formatMoney(c.amount, currency, lang)}</span>
              </div>
              <div className="track">
                <div className="fill" style={{ width: `${(c.amount / Math.max(byCat[0]?.amount ?? 1, 1)) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <div className="modal-foot">
          <span className="muted small">{rows.length} {t("count_records")}</span>
          {can("exportData") ? (
            <>
              <Button variant="subtle" onClick={download}>{t("export_csv")}</Button>
              <Button variant="subtle" onClick={downloadXlsx}>{t("export_xlsx")}</Button>
            </>
          ) : (
            <Badge tone="warn">{t("denied")}: {t("perm_exportData")}</Badge>
          )}
        </div>
      </Card>

      <Card
        title={`${t("shops_title")} · ${from} → ${to}`}
        actions={
          <Field label={t("shops_sort")}>
            <select value={sort} onChange={(e) => setSort(e.target.value as PlaceSort)}>
              {(["total", "name", "visits", "recent"] as PlaceSort[]).map((s) => (
                <option key={s} value={s}>{t(`shop_sort_${s}`)}</option>
              ))}
            </select>
          </Field>
        }
      >
        <p className="muted small">{t("shops_hint")} {t("shops_name_note")}</p>
        {places.length === 0 ? (
          <Empty text={t("shops_none")} />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("shop_col_shop")}</th>
                <th>{t("shop_col_total")}</th>
                <th>{t("shop_col_visits")}</th>
                <th>{t("shop_col_last")}</th>
                <th>{t("shop_col_categories")}</th>
              </tr>
            </thead>
            <tbody>
              {places.slice(0, 25).map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td>{formatMoney(p.total, currency, lang)}</td>
                  <td>{p.visits}</td>
                  <td>{p.lastDate}</td>
                  <td>{p.categoryNames.join(" / ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {places.length > 25 && <p className="muted small">25 / {places.length}</p>}
        <p className="sub-head">{t("category_totals")}</p>
        <ul className="bar-list">
          {placeCategories.map((c) => (
            <li key={c.name}>
              <div className="bar-head">
                <span className="bar-name">{c.name}</span>
                <span className="bar-value">{formatMoney(c.total, currency, lang)} · {Math.round(c.share * 100)}%</span>
              </div>
              <div className="track">
                <div className="fill" style={{ width: `${Math.round(c.share * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
        <p className="muted small">{t("export_xlsx_hint")}</p>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------- admin */

export function Admin() {
  const { db, session, currency, lang, can, addMember, setMemberRole, deleteMember, addCategory, updateCategory, deleteCategory, addAccount, deleteAccount, addTag, deleteTag, resetDemoData, sync, syncMessage, connectRemote, signInAndConnect, disconnectCloud, cloudEmail, inviteCodeOf, loginDates, changeOwnPassword, removeDormantMember } = useStore();
  const t = useT();
  const [member, setMember] = useState({ fullName: "", email: "", role: "member" as Role });
  const [cat, setCat] = useState({ name: "", type: "expense" as TxType });
  const [acc, setAcc] = useState({ name: "", type: "cash" as Account["type"], balance: 0 });
  const [tagLabel, setTagLabel] = useState("");
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [cloud, setCloud] = useState({ email: "", password: "" });
  const [pw, setPw] = useState({ next: "", confirm: "", message: "" });
  const [removing, setRemoving] = useState<{ userId: string; confirm: boolean; message: string } | null>(null);
  const familyId = session?.familyId ?? db.families[0].id;
  const scoped = useMemo(() => familyDb(db, familyId), [db, familyId]);
  const cloudMode = remoteConfig() !== null;
  const activity = useMemo(() => memberActivities(scoped, familyId, loginDates, isoToday()), [scoped, familyId, loginDates]);

  const MATRIX_PERMISSIONS: PermissionKey[] = Object.keys(PERMISSIONS) as PermissionKey[];
  const ROLES_LIST: Role[] = ROLES;

  function report(res: ValidationErrors) {
    setErrors(res);
  }

  return (
    <div className="grid">
      <Card
        title={t("data_source")}
        actions={
          cloudEmail ? (
            <Button size="sm" variant="subtle" onClick={() => void disconnectCloud()}>
              {t("sign_out_cloud")}
            </Button>
          ) : (
            <Button size="sm" variant="subtle" onClick={() => void connectRemote()} disabled={sync === "syncing"}>
              {t("connect_supabase")}
            </Button>
          )
        }
      >
        <div className="stat-row">
          <Stat label={t("data_source")} value={t(`source_${sync}`)} tone={sync === "live" ? "good" : sync === "error" ? "bad" : "neutral"} />
          <Stat label={t("count_records")} value={String(scoped.transactions.length)} tone="neutral" />
          <Stat label={t("admin_categories")} value={String(scoped.categories.length)} tone="neutral" />
          <Stat label={t("admin_members")} value={String(scoped.users.length)} tone="neutral" />
        </div>
        {cloudEmail ? (
          <p className="muted small" style={{ marginTop: 10 }}>
            {t("cloud_signed_in")}: <strong>{cloudEmail}</strong>
          </p>
        ) : (
          <div className="inline-form" style={{ marginTop: 10 }}>
            <input
              placeholder={t("cloud_email")}
              value={cloud.email}
              onChange={(e) => setCloud({ ...cloud, email: e.target.value })}
            />
            <input
              type="password"
              placeholder={t("cloud_password")}
              value={cloud.password}
              onChange={(e) => setCloud({ ...cloud, password: e.target.value })}
            />
            <Button size="sm" onClick={() => void signInAndConnect(cloud.email, cloud.password)} disabled={sync === "syncing"}>
              {t("sign_in_cloud")}
            </Button>
          </div>
        )}
        {!cloudEmail && (
          <>
            <p className="muted small" style={{ marginTop: 10 }}>{t("cloud_quick_fill")}</p>
            <div className="stat-row">
              {scoped.users.map((u) => (
                <Button key={u.id} size="sm" variant="subtle" onClick={() => setCloud({ ...cloud, email: u.email })}>
                  {u.fullName.split(" ")[0]} · {t(`role_${u.role}`)}
                </Button>
              ))}
            </div>
          </>
        )}
        <p className="muted small" style={{ marginTop: 10 }}>
          {t("technical_note")}: {syncMessage}
        </p>
        <p className="muted small">{t("cloud_anon_hint")}</p>
      </Card>

      <Card title={t("access_rights")}>
        <div className="matrix-wrap">
          <table className="table matrix">
            <thead>
              <tr>
                <th>{t("role")}</th>
                {MATRIX_PERMISSIONS.map((p) => (
                  <th key={p}>{t(`perm_${p}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROLES_LIST.map((r) => (
                <tr key={r}>
                  <td>{t(`role_${r}`)}</td>
                  {MATRIX_PERMISSIONS.map((p) => (
                    <td key={p}>{canRole(r, p) ? <Badge tone="good">{t("yes")}</Badge> : <Badge tone="bad">{t("no")}</Badge>}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">
          {t("access_rights_note")}: {ROLES_LIST.map((r) => `${t(`role_${r}`)} = ${permissionsOf(r).length}`).join(" · ")}
        </p>
      </Card>

      <Card title={t("admin_members")}>
        <div className="invite-box">
          <div>
            <span className="muted small">{t("invite_hint")}</span>
            <div className="invite-code">{session ? inviteCodeOf(session.familyId) : "—"}</div>
          </div>
          <Button
            size="sm"
            variant="subtle"
            onClick={() => {
              const code = session ? inviteCodeOf(session.familyId) : "";
              if (code) void navigator.clipboard?.writeText(code);
            }}
          >
            {t("copy")}
          </Button>
        </div>
        <ul className="rows">
          {scoped.users.map((u) => (
            <li key={u.id} className="row">
              <span className="avatar sm">{u.fullName.slice(0, 1)}</span>
              <span className="tx-main">
                <span className="tx-desc">{u.fullName}</span>
                <span className="muted small">{u.email}</span>
              </span>
              {can("manageMembers") ? (
                <select className="mini" value={u.role} onChange={(e) => setMemberRole(u.id, e.target.value as Role)}>
                  {(["owner", "admin", "member", "viewer"] as Role[]).map((r) => (
                    <option key={r} value={r}>{t(`role_${r}`)}</option>
                  ))}
                </select>
              ) : (
                <Badge>{t(`role_${u.role}`)}</Badge>
              )}
              {can("manageMembers") && (
                <Button size="sm" variant="danger" onClick={() => deleteMember(u.id)}>{t("delete")}</Button>
              )}
            </li>
          ))}
        </ul>
        {can("manageMembers") && cloudMode && <p className="muted small">{t("admin_invite_only")}</p>}
        {can("manageMembers") && !cloudMode && (
          <div className="inline-form">
            <input placeholder={t("name")} value={member.fullName} onChange={(e) => setMember({ ...member, fullName: e.target.value })} />
            <input placeholder={t("email")} value={member.email} onChange={(e) => setMember({ ...member, email: e.target.value })} />
            <select value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value as Role })}>
              {(["admin", "member", "viewer"] as Role[]).map((r) => (
                <option key={r} value={r}>{t(`role_${r}`)}</option>
              ))}
            </select>
            <Button
              size="sm"
              onClick={() =>
                report(addMember({ ...member, familyId: session?.familyId ?? db.families[0].id, createdAt: new Date().toISOString().slice(0, 10) }))
              }
            >
              {t("add_member")}
            </Button>
          </div>
        )}
        {errors.email && <p className="field-error">{t(errors.email)}</p>}
      </Card>

      <Card title={t("act_heading")}>
        <p className="muted small">{t("act_intro")}</p>
        <ul className="rows">
          {activity.map((a) => (
            <li key={a.userId} className="row">
              <span className="avatar sm">{a.name.slice(0, 1)}</span>
              <span className="tx-main">
                <span className="tx-desc">{a.name}</span>
                <span className="muted small">
                  {t("act_last")}: {a.lastAction || t("member_no_activity")} · {a.daysIdle} {t("act_days")}
                </span>
              </span>
              <Badge tone={a.level === "active" ? "good" : a.level === "warn" ? "warn" : "bad"}>
                {t(`act_level_${a.level}`)}
              </Badge>
              {can("manageMembers") && a.level === "dormant" && (
                <Button size="sm" variant="danger" onClick={() => setRemoving({ userId: a.userId, confirm: false, message: "" })}>
                  {t("act_retire")}
                </Button>
              )}
            </li>
          ))}
        </ul>
        {can("manageMembers") && (
          <p className="muted small">
            {t("act_rule")}: {ACTIVITY_WARN_DAYS} {t("act_days")} · {ACTIVITY_DELETE_DAYS} {t("act_days")}.
          </p>
        )}
        {removing && (
          <div className="confirm-dup">
            <label>
              <input type="checkbox" checked={removing.confirm} onChange={(e) => setRemoving({ ...removing, confirm: e.target.checked })} />
              <span>{t("act_retire_confirm")}</span>
            </label>
            <div className="inline-form">
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  const res = removeDormantMember(removing.userId, removing.confirm);
                  const message = Object.keys(res).length ? t(Object.values(res)[0] as string) : t("act_retired");
                  setRemoving({ ...removing, message });
                }}
              >
                {t("act_retire")}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>{t("cancel")}</Button>
            </div>
            {removing.message && <p className="field-error">{removing.message}</p>}
          </div>
        )}
      </Card>

      <Card title={t("pw_change_title")}>
        <p className="muted small">{t("pw_change_intro")}</p>
        <div className="inline-form">
          <input type="password" placeholder={t("pw_new")} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value, message: "" })} />
          <input type="password" placeholder={t("pw_confirm")} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value, message: "" })} />
          <Button
            size="sm"
            onClick={() => void changeOwnPassword(pw.next, pw.confirm).then((res) => setPw({ ...pw, message: pwMessage(t, res.message) }))}
          >
            {t("pw_change")}
          </Button>
        </div>
        {pw.message && <p className="muted small">{pw.message}</p>}
      </Card>

      <Card title={t("admin_categories")}>
        <ul className="rows">
          {scoped.categories.map((c) => {
            const used = scoped.transactions.some((tx) => tx.categoryId === c.id);
            return (
              <li key={c.id} className="row">
                <span className="dot" style={{ background: c.color }} />
                <span className="tx-main">
                  <span className="tx-desc">{c.name}</span>
                  <span className="muted small">{c.type} · {formatMoney(scoped.transactions.filter((tx) => tx.categoryId === c.id).reduce((s, tx) => s + tx.amount, 0), currency, lang)}</span>
                </span>
                <button className="link-btn" onClick={() => can("manageCategories") && updateCategory(c.id, { isActive: !c.isActive })}>
                  {c.isActive ? t("active") : t("inactive")}
                </button>
                {can("manageCategories") && (
                  <Button size="sm" variant="danger" onClick={() => deleteCategory(c.id)} disabled={used}>
                    {t("delete")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {can("manageCategories") && (
          <div className="inline-form">
            <input placeholder={t("name")} value={cat.name} onChange={(e) => setCat({ ...cat, name: e.target.value })} />
            <select value={cat.type} onChange={(e) => setCat({ ...cat, type: e.target.value as TxType })}>
              <option value="expense">{t("expense")}</option>
              <option value="income">{t("income")}</option>
            </select>
            <Button size="sm" onClick={() => report(addCategory({ ...cat, familyId: session?.familyId ?? db.families[0].id, color: "#475569", icon: "tag", isActive: true }))}>
              {t("add_category")}
            </Button>
          </div>
        )}
        {errors.name && <p className="field-error">{t(errors.name)}</p>}
      </Card>

      <div className="two-col">
        <Card title={t("admin_accounts")}>
          <ul className="rows">
            {scoped.accounts.map((a) => (
              <li key={a.id} className="row">
                <span className="tx-main">
                  <span className="tx-desc">{a.name}</span>
                  <span className="muted small">{a.type}</span>
                </span>
                <strong>{formatMoney(a.balance, currency, lang)}</strong>
                {can("manageCategories") && <Button size="sm" variant="danger" onClick={() => deleteAccount(a.id)}>{t("delete")}</Button>}
              </li>
            ))}
          </ul>
          {can("manageCategories") && (
            <div className="inline-form">
              <input placeholder={t("name")} value={acc.name} onChange={(e) => setAcc({ ...acc, name: e.target.value })} />
              <select value={acc.type} onChange={(e) => setAcc({ ...acc, type: e.target.value as Account["type"] })}>
                {(["cash", "card", "bank", "mobile"] as Account["type"][]).map((x) => (
                  <option key={x} value={x}>{x}</option>
                ))}
              </select>
              <Button size="sm" onClick={() => report(addAccount({ ...acc, familyId: session?.familyId ?? db.families[0].id }))}>{t("add_account")}</Button>
            </div>
          )}
        </Card>

        <Card title={t("admin_tags")}>
          <ul className="rows">
            {scoped.tags.map((tag) => (
              <li key={tag.id} className="row">
                <span className="tx-desc">{tag.label}</span>
                <span className="muted small">{scoped.transactionTags.filter((l) => l.tagId === tag.id).length}</span>
                <Button size="sm" variant="danger" onClick={() => deleteTag(tag.id)}>{t("delete")}</Button>
              </li>
            ))}
          </ul>
          <div className="inline-form">
            <input placeholder={t("add_tag")} value={tagLabel} onChange={(e) => setTagLabel(e.target.value)} />
            <Button size="sm" onClick={() => { report(addTag(tagLabel)); setTagLabel(""); }}>{t("add_tag")}</Button>
          </div>
          <Button variant="ghost" size="sm" onClick={resetDemoData}>{t("reset_demo")}</Button>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ search */

const SEARCH_SCOPE_LABEL: Record<string, string> = {
  transaction: "search_transactions",
  category: "search_categories",
  member: "search_members",
  tag: "search_tags",
};


export function SearchOverlay({ term, onClose }: { term: string; onClose: () => void }) {
  const { db, currency, lang, session } = useStore();
  const t = useT();
  const [scopes, setScopes] = useState<string[]>(["transaction", "category", "member", "tag"]);
  const scoped = useMemo(() => familyDb(db, session?.familyId ?? db.families[0]?.id ?? ""), [db, session]);
  const hits = useMemo(() => search(scoped, term, scopes, currency, lang), [scoped, term, scopes, currency, lang]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!term.trim() || !session) return null;

  const groups: Record<string, SearchHit[]> = {};
  for (const h of hits) (groups[h.kind] ??= []).push(h);

  return (
    <div className="search-panel">
      <div className="scope-row">
        {(["transaction", "category", "member", "tag"] as const).map((s) => (
          <button
            key={s}
            className={`chip ${scopes.includes(s) ? "on" : ""}`}
            onClick={() => setScopes((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]))}
          >
            {t(SEARCH_SCOPE_LABEL[s])}
          </button>
        ))}
        <span className="muted small">{hits.length} {t("search_results")}</span>
        <button className="link-btn" onClick={onClose}>{t("cancel")}</button>
      </div>
      {hits.length === 0 && <Empty text={t("search_noResults")} />}
      {Object.entries(groups).map(([kind, list]) => (
        <div key={kind} className="hit-group">
          <h4>{t(SEARCH_SCOPE_LABEL[kind] ?? "search_results")}</h4>
          <ul className="rows">
            {list.slice(0, 8).map((h) => (
              <li key={`${kind}-${h.id}`} className="row">
                <span className="tx-main">
                  <span className="tx-desc">{h.title}</span>
                  <span className="muted small">{h.subtitle}</span>
                </span>
                {h.amount !== undefined && (
                  <strong className={h.amount >= 0 ? "pos" : "neg"}>
                    {h.amount >= 0 ? "+" : "−"}
                    {formatMoney(Math.abs(h.amount), currency, lang)}
                  </strong>
                )}
                {h.date && <span className="muted small">{h.date}</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
