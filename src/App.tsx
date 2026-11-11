import { useState } from "react";
import { StoreProvider, useStore } from "./store";
import { useT } from "./ui";
import { languageNames } from "./i18n";
import type { Lang, Tab } from "./types";
import { visibleTabs } from "./types";
import { Dashboard, Login, Reports, SearchOverlay, Transactions, Admin, Budgets } from "./views";

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const { db, session, logout, lang, setLang } = useStore();
  const t = useT();
  const [tab, setTab] = useState<Tab>("dashboard");
  const [term, setTerm] = useState("");

  if (!session) return <Login />;

  const user = db.users.find((u) => u.id === session.userId) ?? db.users[0];
  // One rule decides which doors are drawn, and the same rule is checked by the
  // store before any write, so a tab never promises an action the role lacks.
  const tabs = visibleTabs(session.role);
  const activeTab = tabs.includes(tab) ? tab : "dashboard";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand compact">
          <span className="brand-mark">₸</span>
          <div>
            <span className="brand-name">{t("appName")}</span>
            <span className="brand-sub muted small">{t("tagline")}</span>
          </div>
        </div>

        <div className="search-box">
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t("search_placeholder")}
            aria-label={t("search_placeholder")}
          />
          {term.trim().length > 0 && <SearchOverlay term={term} onClose={() => setTerm("")} />}
        </div>

        <div className="topbar-right">
          <div className="lang-row compact">
            {(["en", "ru", "kk"] as Lang[]).map((l) => (
              <button key={l} className={`lang-btn ${lang === l ? "on" : ""}`} onClick={() => setLang(l)}>
                {languageNames[l]}
              </button>
            ))}
          </div>
          <button className="user-chip" onClick={logout} title={t("logout")}>
            <span className="avatar sm">{user.fullName.slice(0, 1)}</span>
            <span className="user-chip-text">
              <span className="user-chip-name">{user.fullName}</span>
              <span className="muted small">{t("your_role")}: {t(`role_${session.role}`)}</span>
            </span>
          </button>
        </div>
      </header>

      <nav className="tabs">
        {tabs.map((x) => (
          <button key={x} className={`tab ${activeTab === x ? "on" : ""}`} onClick={() => setTab(x)}>
            {t(`nav_${x}`)}
          </button>
        ))}
        {!tabs.includes("admin") && (
          <span className="tab-note muted small">
            {t("you_cannot")}: {t("perm_manageMembers")}
          </span>
        )}
      </nav>

      <main className="main">
        {activeTab === "dashboard" && <Dashboard onOpenTransactions={() => setTab("transactions")} />}
        {activeTab === "transactions" && <Transactions />}
        {activeTab === "budgets" && <Budgets />}
        {activeTab === "reports" && <Reports />}
        {activeTab === "admin" && <Admin />}
      </main>

      <footer className="foot">
        <span className="dot-live" />
        {t("offline_note")} · Team 4 · {t("appName")}
      </footer>
    </div>
  );
}
