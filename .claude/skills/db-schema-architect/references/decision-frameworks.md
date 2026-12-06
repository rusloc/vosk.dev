# Quick Decision Frameworks

## Where does this attribute go?

| Attribute shape                                  | Goes in                                                                | Rationale                                     |
| ------------------------------------------------ | ---------------------------------------------------------------------- | --------------------------------------------- |
| Always present, queried/filtered, fixed type     | **Typed column**                                                       | Indexable, type-safe, visible in schema       |
| Sometimes present (sparse), rarely queried       | **`metadata` JSONB**                                                   | Avoids dozens of nullable columns             |
| Per-tenant custom attribute (varies by customer) | **Custom-fields side table** or **typed JSONB with per-tenant schema** | See `references/flexibility-and-evolution.md` |
| Bounded set of values, stable                    | **Enum** (or `CHECK (col IN (...))`)                                   | Type-safe, self-documenting                   |
| Bounded set of values, will grow                 | **Lookup table with FK**                                               | Adding values doesn't require migration       |
| Computed from other columns                      | **Generated column** (`GENERATED ALWAYS AS ... STORED`)                | Single source of truth, indexable             |
| Append-only event/log data                       | **Separate event table** with partitioning                             | Don't mutate audit history                    |
| Large text (>~2KB) frequently read               | **Same row** (PG TOAST handles it)                                     | TOAST is transparent and efficient            |
| Files / images / audio / video / PDFs            | **Object storage** + metadata table                                    | See `references/blob-and-files.md`            |

## Should I use JSONB or a side table?

Use **JSONB** when:

- The shape varies per row (sparse, per-tenant, per-integration)
- You rarely filter or join on inner fields
- The data travels together — you fetch the whole blob with the parent row
- Schema changes here would otherwise be weekly migrations

Use a **side table** when:

- You filter, join, or aggregate on the inner data regularly
- The data has its own lifecycle (created/updated independently)
- Multiple consumers care about individual fields (typed columns help)
- You need referential integrity to other tables
- Analysts will be querying it

Hybrid is fine: a typed `settings` JSONB for app config, plus a typed `user_preferences` table for the things you actually filter on.

## Should I use single-table inheritance, polymorphic FK, or separate tables?

| Pattern                                                                     | Use when                                                                                           |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| **Single table** with `type` discriminator + nullable type-specific columns | Subtypes share most columns, are queried together, and have small differences                      |
| **Separate tables** (one per subtype), no shared parent                     | Subtypes barely share columns, are queried separately, have their own lifecycle                    |
| **Parent table + subtype tables** (class-table inheritance)                 | Strong identity + shared FKs needed across all subtypes, but subtypes have substantial differences |
| **Polymorphic FK** (`commentable_type` + `commentable_id`)                  | A child entity attaches to many parent types; gives up referential integrity (avoid if you can)    |
| **Junction table per parent type**                                          | Same use case as polymorphic FK but preserves FK integrity (preferred)                             |

Default: **separate tables** unless the subtypes share most behavior. Avoid polymorphic FKs in greenfield Postgres design — you lose foreign key constraints, and PG's lack of polymorphic FK support is a feature, not a bug.

## Should I store this BLOB in PG?

Almost never. Use object storage (Supabase Storage / S3 / R2) and store metadata in PG. The exceptions:

- Tiny binary data (<8KB) tightly coupled to a row, like a generated barcode
- Cryptographic material that must travel transactionally with row updates

For everything else (avatars, attachments, audio, video, generated PDFs, AI-produced media): object store + metadata table. See `references/blob-and-files.md` for the full pattern.
