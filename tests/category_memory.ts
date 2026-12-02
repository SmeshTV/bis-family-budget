/* Category memory (Ikmat Samal): explicit choices, one household at a time. */
import { test, assert, assertEqual } from "./harness";
import { demoDb } from "./fixtures";
import {
  putCategoryChoice,
  recallCategoryChoice,
  recalledCategory,
  rememberCategoryChoice,
} from "../src/categoryMemory";

const db = demoDb();
const familyId = db.families[0].id;
const groceries = db.categories.find((c) => c.name === "Groceries" && c.type === "expense")!;
const transport = db.categories.find((c) => c.name === "Transport" && c.type === "expense")!;
const salary = db.categories.find((c) => c.type === "income")!;

test("category memory", "branch numbers and legal words do not split one shop", () => {
  const memory = putCategoryChoice({}, "MAGNUM TOO 12", groceries.id, "expense", db.categories, "2026-11-20T10:00:00Z");
  const found = recalledCategory(memory, "Magnum Cash&Carry 7", "expense", db.categories);
  assertEqual(found?.id, groceries.id, "the same merchant keeps the chosen category");
});

test("category memory", "the newest explicit choice replaces the old one", () => {
  const first = putCategoryChoice({}, "Magnum", groceries.id, "expense", db.categories, "2026-11-20T10:00:00Z");
  const second = putCategoryChoice(first, "Magnum", transport.id, "expense", db.categories, "2026-11-21T10:00:00Z");
  assertEqual(recalledCategory(second, "MAGNUM TOO 3", "expense", db.categories)?.id, transport.id, "the latest choice wins");
});

test("category memory", "a deleted or switched-off category is never recalled", () => {
  const memory = putCategoryChoice({}, "Magnum", groceries.id, "expense", db.categories);
  const parked = db.categories.map((c) => c.id === groceries.id ? { ...c, isActive: false } : c);
  assertEqual(recalledCategory(memory, "Magnum", "expense", parked), undefined, "an inactive category is not offered again");
  const removed = db.categories.filter((c) => c.id !== groceries.id);
  assertEqual(recalledCategory(memory, "Magnum", "expense", removed), undefined, "a deleted category is not offered again");
});

test("category memory", "an expense choice cannot label income", () => {
  const memory = putCategoryChoice({}, "Magnum", groceries.id, "expense", db.categories);
  assertEqual(recalledCategory(memory, "Magnum", "income", db.categories), undefined, "the movement type must still agree");
  const rejected = putCategoryChoice({}, "Magnum", groceries.id, "income", db.categories);
  assertEqual(Object.keys(rejected).length, 0, "an expense category cannot be saved as income");
});

test("category memory", "an invalid category does not overwrite good memory", () => {
  const memory = putCategoryChoice({}, "Magnum", groceries.id, "expense", db.categories);
  const unchanged = putCategoryChoice(memory, "Magnum", "cat_missing", "expense", db.categories);
  assertEqual(unchanged, memory, "the previous object is kept");
  assertEqual(recalledCategory(unchanged, "Magnum", "expense", db.categories)?.id, groceries.id, "and the valid choice survives");
});

test("category memory", "a salary category is remembered for an income shop", () => {
  const memory = putCategoryChoice({}, "Employer transfer", salary.id, "income", db.categories);
  assertEqual(recalledCategory(memory, "Employer transfer 91", "income", db.categories)?.id, salary.id, "income has its own remembered category");
});

test("category memory", "storage keeps two families apart", () => {
  const values = new Map<string, string>();
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    },
  });
  try {
    rememberCategoryChoice("fam_one", "Magnum", groceries.id, "expense", db.categories);
    rememberCategoryChoice("fam_two", "Magnum", transport.id, "expense", db.categories);
    assertEqual(recallCategoryChoice("fam_one", "Magnum 5", "expense", db.categories)?.id, groceries.id, "the first family keeps groceries");
    assertEqual(recallCategoryChoice("fam_two", "Magnum 5", "expense", db.categories)?.id, transport.id, "the second family keeps transport");
    assertEqual(recallCategoryChoice("fam_three", "Magnum 5", "expense", db.categories), undefined, "a third family inherits nothing");
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("category memory", "blocked storage does not break the entry screen", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: () => { throw new Error("storage blocked"); },
      setItem: () => { throw new Error("storage blocked"); },
    },
  });
  try {
    assertEqual(recallCategoryChoice(familyId, "Magnum", "expense", db.categories), undefined, "no memory is available");
    rememberCategoryChoice(familyId, "Magnum", groceries.id, "expense", db.categories);
    assert(true, "remembering a category still returns normally");
  } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
