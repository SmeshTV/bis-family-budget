/*
 * A shop keeps the category the person last chose for it (Ikmat Samal).
 *
 * The parser never silently changes a statement. This memory only fills a
 * suggestion, and the person can still pick another category in the preview.
 * Keys belong to one family, categories must still be active and match the
 * movement type, and an unavailable browser storage means "no memory".
 */
import { merchantName } from "./shops";
import type { Category, TxType } from "./types";

export interface CategoryChoice {
  categoryId: string;
  type: TxType;
  updatedAt: string;
}

export type CategoryMemory = Record<string, CategoryChoice>;

function keyFor(description: string): string {
  return merchantName(description.replace(/&/g, " ")).toLocaleLowerCase("ru-RU");
}

function validChoice(choice: CategoryChoice | undefined, type: TxType, categories: Category[]): Category | undefined {
  if (!choice || choice.type !== type) return undefined;
  return categories.find((category) => category.id === choice.categoryId && category.isActive && category.type === type);
}

/** Pure part: the test suite can prove the rules without a browser. */
export function putCategoryChoice(
  memory: CategoryMemory,
  description: string,
  categoryId: string,
  type: TxType,
  categories: Category[],
  updatedAt = new Date().toISOString(),
): CategoryMemory {
  if (!validChoice({ categoryId, type, updatedAt }, type, categories)) return memory;
  return { ...memory, [keyFor(description)]: { categoryId, type, updatedAt } };
}

export function recalledCategory(
  memory: CategoryMemory,
  description: string,
  type: TxType,
  categories: Category[],
): Category | undefined {
  return validChoice(memory[keyFor(description)], type, categories);
}

function storageKey(familyId: string): string {
  return `fbt.category-memory.v1:${familyId}`;
}

function readMemory(familyId: string): CategoryMemory {
  try {
    const raw = globalThis.localStorage?.getItem(storageKey(familyId));
    if (!raw) return {};
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const clean: CategoryMemory = {};
    for (const [key, choice] of Object.entries(value)) {
      if (!choice || typeof choice !== "object") continue;
      const row = choice as Partial<CategoryChoice>;
      if (
        typeof key === "string" && key.length > 0 &&
        typeof row.categoryId === "string" && row.categoryId.length > 0 &&
        (row.type === "expense" || row.type === "income")
      ) {
        clean[key] = {
          categoryId: row.categoryId,
          type: row.type,
          updatedAt: typeof row.updatedAt === "string" ? row.updatedAt : "",
        };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function recallCategoryChoice(
  familyId: string,
  description: string,
  type: TxType,
  categories: Category[],
): Category | undefined {
  if (!description.trim()) return undefined;
  return recalledCategory(readMemory(familyId), description, type, categories);
}

export function rememberCategoryChoice(
  familyId: string,
  description: string,
  categoryId: string,
  type: TxType,
  categories: Category[],
): void {
  if (!description.trim()) return;
  const next = putCategoryChoice(readMemory(familyId), description, categoryId, type, categories);
  try {
    globalThis.localStorage?.setItem(storageKey(familyId), JSON.stringify(next));
  } catch {
    // A blocked or full storage must never stop a valid transaction.
  }
}
