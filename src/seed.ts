import type { Account, Budget, Category, DB, Recurrence, Tag, Transaction, TransactionTag, User } from "./types";

/**
 * Deterministic pseudo random generator so the demo dataset is identical on
 * every machine. The final defence requires data that can be shown offline and
 * reproduced, therefore no Math.random() here.
 */
function makeRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const FAMILY_ID = "fam_001";

const periods = ["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"];

export const seedCategories: Category[] = [
  { id: "cat_salary", familyId: FAMILY_ID, name: "Salary", type: "income", color: "#16a34a", icon: "wallet", isActive: true },
  { id: "cat_freelance", familyId: FAMILY_ID, name: "Freelance", type: "income", color: "#0891b2", icon: "laptop", isActive: true },
  { id: "cat_scholarship", familyId: FAMILY_ID, name: "Scholarship", type: "income", color: "#7c3aed", icon: "cap", isActive: true },
  { id: "cat_groceries", familyId: FAMILY_ID, name: "Groceries", type: "expense", color: "#ea580c", icon: "cart", isActive: true },
  { id: "cat_utilities", familyId: FAMILY_ID, name: "Utilities", type: "expense", color: "#ca8a04", icon: "bolt", isActive: true },
  { id: "cat_transport", familyId: FAMILY_ID, name: "Transport", type: "expense", color: "#2563eb", icon: "car", isActive: true },
  { id: "cat_education", familyId: FAMILY_ID, name: "Education", type: "expense", color: "#db2777", icon: "book", isActive: true },
  { id: "cat_health", familyId: FAMILY_ID, name: "Health", type: "expense", color: "#dc2626", icon: "heart", isActive: true },
  { id: "cat_entertainment", familyId: FAMILY_ID, name: "Entertainment", type: "expense", color: "#9333ea", icon: "film", isActive: true },
  { id: "cat_clothing", familyId: FAMILY_ID, name: "Clothing", type: "expense", color: "#0d9488", icon: "shirt", isActive: true },
];

export const seedAccounts: Account[] = [
  { id: "acc_cash", familyId: FAMILY_ID, name: "Cash wallet", type: "cash", balance: 84000 },
  { id: "acc_kaspi", familyId: FAMILY_ID, name: "Kaspi Gold", type: "card", balance: 412500 },
  { id: "acc_halyk", familyId: FAMILY_ID, name: "Halyk savings", type: "bank", balance: 1250000 },
  { id: "acc_mobile", familyId: FAMILY_ID, name: "Mobile balance", type: "mobile", balance: 6200 },
];

export const seedUsers: User[] = [
  { id: "usr_aigerim", familyId: FAMILY_ID, fullName: "Aigerim Serikkyzy", email: "aigerim@family.kz", role: "owner", createdAt: "2026-06-01" },
  { id: "usr_dias", familyId: FAMILY_ID, fullName: "Dias Almasov", email: "dias@family.kz", role: "admin", createdAt: "2026-06-01" },
  { id: "usr_madina", familyId: FAMILY_ID, fullName: "Madina Diaskyzy", email: "madina@family.kz", role: "member", createdAt: "2026-06-05" },
  { id: "usr_bekzat", familyId: FAMILY_ID, fullName: "Bekzat Serikuly", email: "bekzat@family.kz", role: "viewer", createdAt: "2026-06-05" },
];

const tagDefs: Array<[string, string]> = [
  ["tag_weekly", "weekly shopping"],
  ["tag_kids", "kids"],
  ["tag_urgent", "urgent"],
  ["tag_online", "online"],
  ["tag_gift", "gift"],
  ["tag_bills", "bills"],
];

export const seedTags: Tag[] = tagDefs.map(([id, label]) => ({ id, familyId: FAMILY_ID, label }));

const descriptions: Record<string, string[]> = {
  cat_groceries: ["Magnit grocery run", "Sadykhan market", "Small cart at 32 Ait", "Weekly groceries", "Fruit and vegetables"],
  cat_utilities: ["Electricity bill", "Water and heating", "Internet and TV", "Kaspi utility payments"],
  cat_transport: ["Bus pass", "Taxi to university", "Gas station", "Car wash and maintenance"],
  cat_education: ["University term fee", "English course", "Textbooks", "Online course subscription"],
  cat_health: ["Pharmacy", "Dentist visit", "Family check-up", "Vitamins"],
  cat_entertainment: ["Cinema with family", "Concert tickets", "Streaming subscription", "Cafe with friends"],
  cat_clothing: ["Winter jacket", "School uniform", "Sneakers"],
  cat_salary: ["Monthly salary"],
  cat_freelance: ["Website project", "Data cleaning task"],
  cat_scholarship: ["Semester scholarship"],
};

const amountRanges: Record<string, [number, number]> = {
  cat_groceries: [4500, 42000],
  cat_utilities: [8000, 34000],
  cat_transport: [2500, 26000],
  cat_education: [15000, 135000],
  cat_health: [3500, 48000],
  cat_entertainment: [3000, 24000],
  cat_clothing: [9000, 55000],
  cat_salary: [280000, 340000],
  cat_freelance: [35000, 120000],
  cat_scholarship: [74000, 74000],
};

function pick<T>(arr: T[], r: number): T {
  return arr[Math.floor(r * arr.length) % arr.length];
}

function buildTransactions(): { transactions: Transaction[]; links: TransactionTag[] } {
  const rand = makeRandom(20261105);
  const transactions: Transaction[] = [];
  const links: TransactionTag[] = [];

  const push = (
    categoryId: string,
    accountId: string,
    createdBy: string,
    day: number,
    period: string,
    recurrence: Recurrence,
    tagIds: string[],
  ) => {
    const cat = seedCategories.find((c) => c.id === categoryId)!;
    const [min, max] = amountRanges[categoryId];
    const raw = min + rand() * (max - min);
    const amount = Math.round(raw / 100) * 100;
    const id = `tx_${period}_${categoryId}_${day}_${transactions.length}`;
    transactions.push({
      id,
      familyId: FAMILY_ID,
      categoryId,
      accountId,
      createdBy,
      type: cat.type,
      amount,
      description: pick(descriptions[categoryId], rand()),
      date: `${period}-${String(day).padStart(2, "0")}`,
      recurrence,
      isRecurring: recurrence !== "none",
    });
    for (const tagId of tagIds) links.push({ transactionId: id, tagId });
  };

  for (const period of periods) {
    const isCurrent = period === periods[periods.length - 1];

    // The current month is only partially elapsed: today is the 5th, so the
    // dataset stops there. This is what makes the "budget already burning"
    // story reproducible during the defence.
    if (isCurrent) {
      push("cat_groceries", "acc_cash", "usr_aigerim", 1, period, "none", ["tag_weekly"]);
      push("cat_transport", "acc_mobile", "usr_dias", 2, period, "none", []);
      push("cat_groceries", "acc_kaspi", "usr_dias", 2, period, "none", ["tag_weekly", "tag_kids"]);
      push("cat_entertainment", "acc_cash", "usr_madina", 3, period, "none", ["tag_online"]);
      push("cat_freelance", "acc_halyk", "usr_aigerim", 3, period, "none", ["tag_online"]);
      push("cat_utilities", "acc_kaspi", "usr_aigerim", 4, period, "monthly", ["tag_bills"]);
      push("cat_groceries", "acc_kaspi", "usr_aigerim", 4, period, "none", ["tag_weekly"]);
      push("cat_health", "acc_kaspi", "usr_madina", 4, period, "none", ["tag_urgent"]);
      push("cat_salary", "acc_kaspi", "usr_dias", 5, period, "monthly", ["tag_bills"]);
      push("cat_salary", "acc_kaspi", "usr_aigerim", 5, period, "monthly", ["tag_bills"]);
      continue;
    }

    // Fixed monthly income on the 5th and 20th.
    push("cat_salary", "acc_kaspi", "usr_dias", 5, period, "monthly", ["tag_bills"]);
    push("cat_salary", "acc_kaspi", "usr_aigerim", 5, period, "monthly", ["tag_bills"]);
    if (rand() > 0.45) push("cat_freelance", "acc_halyk", "usr_aigerim", 20, period, "none", ["tag_online"]);
    if (rand() > 0.6) push("cat_scholarship", "acc_kaspi", "usr_madina", 12, period, "monthly", ["tag_kids"]);

    // Utilities once per month on the 10th.
    push("cat_utilities", "acc_kaspi", "usr_aigerim", 10, period, "monthly", ["tag_bills"]);

    // Groceries: four runs per month.
    for (const day of [3, 9, 17, 25]) {
      const tags = rand() > 0.5 ? ["tag_weekly"] : ["tag_weekly", "tag_kids"];
      push("cat_groceries", rand() > 0.55 ? "acc_kaspi" : "acc_cash", rand() > 0.5 ? "usr_aigerim" : "usr_dias", day, period, "weekly", tags);
    }

    // Transport: three events.
    for (const day of [6, 14, 22]) {
      push("cat_transport", rand() > 0.5 ? "acc_cash" : "acc_mobile", rand() > 0.5 ? "usr_madina" : "usr_dias", day, period, "none", []);
    }

    // Entertainment: two events.
    for (const day of [13, 27]) {
      if (rand() > 0.25) push("cat_entertainment", "acc_kaspi", rand() > 0.5 ? "usr_madina" : "usr_dias", day, period, "none", rand() > 0.7 ? ["tag_gift"] : []);
    }

    // Health, clothing and education appear irregularly.
    if (rand() > 0.35) push("cat_health", "acc_kaspi", "usr_aigerim", 18, period, "none", rand() > 0.6 ? ["tag_urgent"] : []);
    if (rand() > 0.65) push("cat_clothing", "acc_kaspi", "usr_aigerim", 21, period, "none", []);
    if (["2026-06", "2026-09", "2026-10"].includes(period)) {
      push("cat_education", "acc_halyk", "usr_dias", 1, period, "monthly", ["tag_kids"]);
    }
    if (rand() > 0.7) push("cat_entertainment", "acc_cash", "usr_madina", 28, period, "none", ["tag_online"]);
  }

  return { transactions, links };
}

const budgetLimits: Record<string, number> = {
  cat_groceries: 160000,
  cat_utilities: 40000,
  cat_transport: 45000,
  cat_education: 140000,
  cat_health: 50000,
  cat_entertainment: 35000,
  cat_clothing: 40000,
};

function buildBudgets(): Budget[] {
  const rows: Budget[] = [];
  for (const period of periods) {
    for (const [categoryId, limit] of Object.entries(budgetLimits)) {
      rows.push({ id: `bud_${period}_${categoryId}`, familyId: FAMILY_ID, categoryId, period, limitAmount: limit });
    }
  }
  return rows;
}

export function buildSeedDb(): DB {
  const { transactions, links } = buildTransactions();
  return {
    families: [{ id: FAMILY_ID, name: "Serik family", currency: "KZT", createdAt: "2026-06-01" }],
    users: seedUsers,
    preferences: [
      { userId: "usr_aigerim", language: "en", monthlyReminderDay: 10 },
      { userId: "usr_dias", language: "ru", monthlyReminderDay: 10 },
      { userId: "usr_madina", language: "kk", monthlyReminderDay: 5 },
      { userId: "usr_bekzat", language: "ru", monthlyReminderDay: 15 },
    ],
    categories: seedCategories,
    accounts: seedAccounts,
    tags: seedTags,
    transactionTags: links,
    transactions,
    budgets: buildBudgets(),
  };
}

export const FAMILY = FAMILY_ID;
export const DEMO_PERIODS = periods;
