# Database conventions

## Naming

- Tables are plural snake_case; columns are snake_case. TypeScript uses camelCase (`casing: 'snake_case'`).
- Primary key: `id uuid default gen_random_uuid()`. Exception: `app_metadata` is a key/value table.
- Foreign keys are `<singular>_id`. Booleans are `is_*` or `has_*`. Money is integer paise.
- Enums are `text` plus a `CHECK`.
- Name every constraint and index: `pk_`, `fk_<table>_<col>`, `uq_<table>_<cols>`, `idx_<table>_<cols>`, `ck_<table>_<rule>`.
- `created_at` and `updated_at` are `timestamptz not null default now()`. Soft delete only where truly needed.

## Migrations

- Change a `*.schema.ts` file, generate, review the SQL, then migrate.
- Use `--custom` migrations for what Drizzle can't express (RLS, triggers, partial indexes, extensions).
- Never edit an applied migration. Each has a hand-written down file in `src/db/down/`.

## Access

- Only repositories query tables. Use the query builder with explicit joins, not Relational Queries.
- Transactions go through `unitOfWork`. Repositories accept a database or a transaction.
- Every foreign key is indexed. Other indexes come from real query patterns.
- Use the database clock (`now()`). Store UTC; format IST only in the UI.
