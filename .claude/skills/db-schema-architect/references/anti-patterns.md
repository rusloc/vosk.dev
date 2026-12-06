# Common Anti-Patterns to Push Back On

When the user proposes one of these, say so and offer the alternative.

| Anti-pattern                                                       | Why it's bad                                             | Better                                                                                                    |
| ------------------------------------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `id SERIAL PRIMARY KEY` exposed in URLs                            | Enumerable, leaks growth/order, painful to migrate later | UUID v4, or UUID v7 if sortability matters                                                                |
| Storing money as `float` / `double`                                | Floating-point math on currency is broken by definition  | `bigint` cents, or `numeric(19,4)`                                                                        |
| Storing dates as `varchar`                                         | Can't sort, can't filter by range, can't do arithmetic   | `date` or `timestamptz`                                                                                   |
| `varchar(255)` for everything                                      | Premature constraint with no semantic meaning            | `text` (PG `text` and `varchar` perform identically; use `text` unless you have a real length constraint) |
| Booleans encoded as `'Y'/'N'` strings or `0/1` ints                | Not type-safe, harder to read                            | `boolean`                                                                                                 |
| One giant `users` table with 80 columns of optional profile fields | Painful migrations, sparse data, hard to reason about    | Split: `users` (auth) + `user_profiles` (profile) + `user_preferences` (settings JSONB)                   |
| EAV (entity-attribute-value) by default                            | Kills query performance and observability                | JSONB for flex attributes, typed columns for stable ones                                                  |
| Storing files in `bytea` columns                                   | Bloats tables, kills backup/restore times, no CDN        | Object storage + metadata table                                                                           |
| Hard delete by default                                             | Lost audit trail, lost undo, lost analytics history      | Soft delete (`deleted_at`); hard delete on schedule via job                                               |
| RLS disabled "for now"                                             | "For now" becomes "forever"; data leaks at staging       | RLS from the first migration on every user-data table                                                     |
| `auth.uid()` checks done in app code only                          | Bypassed by any direct DB connection                     | Enforce in RLS too (defense in depth)                                                                     |
| No `updated_at` trigger; relying on app to set it                  | App code drifts; some clients forget                     | Trigger-based, single function reused everywhere                                                          |
| `cascade delete` on every FK                                       | Accidental mass deletes; loss of audit                   | `ON DELETE RESTRICT` by default; `CASCADE` only when the child has no independent meaning                 |
| Mixing snake_case and camelCase                                    | API serializers fight the schema; bugs at the boundary   | Pick snake_case in the DB; let the API layer convert                                                      |
