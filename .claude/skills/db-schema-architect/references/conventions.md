# Universal Conventions

These apply to every table in every project. Pick them once at project start; never deviate without a documented reason.

The standard columns on every entity table (`id`, `created_at`, `updated_at`, `deleted_at`, `metadata`) are in `SKILL.md`.

## Naming

| Thing              | Convention                                      | Example                                      |
| ------------------ | ----------------------------------------------- | -------------------------------------------- |
| Tables             | `snake_case`, plural noun                       | `users`, `orders`, `subscription_invoices`   |
| Columns            | `snake_case`, singular                          | `email`, `created_at`, `total_cents`         |
| Foreign keys       | `{referenced_singular}_id`                      | `user_id`, `organization_id`                 |
| Booleans           | `is_*` / `has_*` prefix                         | `is_active`, `has_paid`                      |
| Timestamps         | `*_at` suffix                                   | `created_at`, `paid_at`, `cancelled_at`      |
| Counts             | `*_count` suffix                                | `seat_count`, `retry_count`                  |
| Money              | `*_cents` (integer) or `*_amount numeric(19,4)` | `price_cents`, `tax_amount`                  |
| Indexes            | `{table}_{cols}_idx`                            | `orders_user_id_idx`                         |
| Unique constraints | `{table}_{cols}_key`                            | `users_email_key`                            |
| Functions / RPC    | `snake_case`, verb-first                        | `create_invoice`, `recalculate_quota`        |
| Enums              | `{singular}_type` or `{singular}_status`        | `subscription_status`, `payment_method_type` |
| Views              | `v_*` or descriptive name                       | `v_active_subscriptions`                     |
| Materialized views | `mv_*`                                          | `mv_daily_revenue`                           |

**Why plural tables / singular columns:** rows in a `users` table are users; the column on each row is `email`. The grammar matches the cardinality. This is the convention most ORMs, PostgREST, and Supabase assume.

## Identity strategy

| Choice                                        | Use when                                                                         | Why                                                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **`uuid` v4 (`gen_random_uuid()`)** — default | Most tables                                                                      | Opaque, safe to expose in URLs, no enumeration risk, distributed-friendly                                                       |
| **`uuid` v7**                                 | Very high-write tables that also need range/sort by creation time                | Time-sortable UUIDs preserve B-tree locality (PG 18 has built-in `uuidv7()`; earlier needs an extension or app-side generation) |
| **`bigserial` / `bigint`**                    | Internal-only tables, very large fact tables, columns where index size dominates | 8 bytes vs 16 for UUID; meaningfully faster joins at scale. Never expose in URLs unless you accept enumeration.                 |
| **Natural keys** (e.g. ISO codes)             | Reference / lookup tables (`countries`, `currencies`)                            | The natural key _is_ the identity; no synthetic ID needed                                                                       |

## The `updated_at` trigger

The `updated_at` column should be auto-updated by a trigger, not by the app. One trigger function reused across every table:

```sql
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;
-- Then per table:
CREATE TRIGGER set_updated_at BEFORE UPDATE ON <table>
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```
