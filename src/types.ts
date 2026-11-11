export type Lang = "en" | "ru" | "kk";

export type Role = "owner" | "admin" | "member" | "viewer";

export type TxType = "income" | "expense";

export type AccountType = "cash" | "card" | "bank" | "mobile";

export type Recurrence = "none" | "weekly" | "monthly" | "yearly";

export interface Family {
  id: string;
  name: string;
  currency: string;
  createdAt: string;
  /**
   * The short code a relative types in to join an existing household instead of
   * creating a second family with the same people in it. Derived from the id, so
   * it is reproducible offline and storable in the cloud.
   */
  inviteCode?: string;
}

export interface User {
  id: string;
  familyId: string;
  fullName: string;
  email: string;
  role: Role;
  createdAt: string;
}

/** 1:1 with User. Holds per-member display preferences. */
export interface UserPreference {
  userId: string;
  language: Lang;
  monthlyReminderDay: number;
}

export interface Category {
  id: string;
  familyId: string;
  name: string;
  type: TxType;
  color: string;
  icon: string;
  isActive: boolean;
}

export interface Account {
  id: string;
  familyId: string;
  name: string;
  type: AccountType;
  balance: number;
}

export interface Tag {
  id: string;
  familyId: string;
  label: string;
}

/** Bridge table resolving transactions M:N tags. */
export interface TransactionTag {
  transactionId: string;
  tagId: string;
}

export interface Transaction {
  id: string;
  familyId: string;
  categoryId: string;
  accountId: string;
  createdBy: string;
  type: TxType;
  amount: number;
  description: string;
  date: string;
  recurrence: Recurrence;
  isRecurring: boolean;
  /**
   * Set when the row came from a bank statement. PostgreSQL keeps a unique
   * index on (family_id, import_key), so uploading the same statement twice
   * inserts nothing the second time: the database, not the interface, decides
   * that a movement is already there.
   */
  importKey?: string | null;
}

/** One fact per category per month: the spending limit. */
export interface Budget {
  id: string;
  familyId: string;
  categoryId: string;
  period: string; // YYYY-MM
  limitAmount: number;
}

export interface DB {
  families: Family[];
  users: User[];
  preferences: UserPreference[];
  categories: Category[];
  accounts: Account[];
  tags: Tag[];
  transactionTags: TransactionTag[];
  transactions: Transaction[];
  budgets: Budget[];
}

export type TableName = keyof DB;

export interface Session {
  userId: string;
  familyId: string;
  role: Role;
}

export const PERMISSIONS = {
  manageMembers: ["owner", "admin"] as Role[],
  manageCategories: ["owner", "admin"] as Role[],
  manageBudgets: ["owner", "admin"] as Role[],
  addTransaction: ["owner", "admin", "member"] as Role[],
  editOwnTransaction: ["owner", "admin", "member"] as Role[],
  deleteTransaction: ["owner", "admin"] as Role[],
  viewReports: ["owner", "admin", "member", "viewer"] as Role[],
  exportData: ["owner", "admin"] as Role[],
  importBank: ["owner", "admin", "member"] as Role[],
};

export const ROLES: Role[] = ["owner", "admin", "member", "viewer"];

export type PermissionKey = keyof typeof PERMISSIONS;

export function can(role: Role, permission: PermissionKey): boolean {
  return PERMISSIONS[permission].includes(role);
}

export type Tab = "dashboard" | "transactions" | "budgets" | "reports" | "admin";

export const ALL_TABS: Tab[] = ["dashboard", "transactions", "budgets", "reports", "admin"];

/**
 * Which tabs a role is shown. The Admin panel is only offered to a role that can
 * manage people or categories, so a member and a viewer never see a door that
 * would refuse them on the other side of it.
 */
export function visibleTabs(role: Role): Tab[] {
  return ALL_TABS.filter(
    (tab) => tab !== "admin" || can(role, "manageMembers") || can(role, "manageCategories"),
  );
}

/** Every action a role may take, used by the on-screen permission matrix. */
export function permissionsOf(role: Role): PermissionKey[] {
  return (Object.keys(PERMISSIONS) as PermissionKey[]).filter((p) => can(role, p));
}

export function uid(prefix: string): string {
  // Rows created at runtime may be pushed straight into PostgreSQL, where every
  // primary key is a uuid, so a generated id is a uuid whenever the browser can
  // make one. The prefix stays as the fallback for older engines.
  const engine = globalThis.crypto;
  if (engine && typeof engine.randomUUID === "function") return engine.randomUUID();
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function periodOf(date: string): string {
  return date.slice(0, 7);
}
