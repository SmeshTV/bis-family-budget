# ER diagram

![Entity-relationship diagram](../img/erd.png)

Nine entities, one bridge table that resolves a many-to-many, and the
cardinalities the database itself enforces. The authoritative definition is
`supabase/schema.sql`; the same model is mirrored offline in `src/types.ts`
and seeded in `seed/demo-data.json`.

## Entities and keys

| Table | Primary key | Foreign keys | Notes |
| --- | --- | --- | --- |
| `families` | `id` | - | one household; carries the invite code |
| `users` | `id` | `family_id -> families` | a member; `role` in owner/admin/member/viewer; unique e-mail; exactly one owner per family |
| `user_preferences` | `user_id` (also FK) | `user_id -> users` | 1:1 with a user; language and reminder day |
| `categories` | `id` | `family_id -> families` | expense/income type, colour, active flag |
| `accounts` | `id` | `family_id -> families` | cash/card/bank/mobile with a running balance |
| `tags` | `id` | `family_id -> families` | free labels, M:N with transactions |
| `transactions` | `id` | `family_id`, `category_id`, `account_id`, `created_by` | the movement; `type`, `amount`, `tx_date`, `recurrence` |
| `transaction_tags` | (`transaction_id`, `tag_id`) | both -> transactions, tags | the bridge resolving transactions M:N tags |
| `budgets` | `id` | `family_id`, `category_id` | a monthly limit for one category in one period |

## Cardinalities

- `families` 1 : M every family-scoped table (users, categories, accounts,
  tags, transactions, budgets).
- `users` 1 : 1 `user_preferences` (the primary key is also the foreign key).
- `categories` 1 : M `transactions` and 1 : M `budgets`.
- `accounts` 1 : M `transactions`.
- `users` 1 : M `transactions` through `created_by` (the author).
- `transactions` M : N `tags`, resolved by the `transaction_tags` bridge.

## Rules the database enforces, not just the screen

- `amount > 0` and `amount <= 100 000 000`; `category.type` must equal
  `transaction.type`.
- Unique e-mail; unique `(family_id, name, type)` category; one owner per
  family.
- `ON DELETE RESTRICT` on category, account and author so a movement cannot
  lose its meaning; a balance trigger keeps account totals consistent.
- Every foreign key is checked to belong to the same family, so a movement
  cannot borrow another household's category, account or author. This is the
  same boundary the 20 live RLS checks prove.
