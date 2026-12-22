# Instructions for Claude

## Commits and pull requests

- Do not add `Co-Authored-By: Claude ...`, `Claude-Session: ...` or any other Claude attribution lines to commit messages.
- Do not add "Generated with Claude Code" or similar attribution to pull request descriptions.

## Database changes

- Every database change is a new file in `supabase/migrations/`, named `<UTC timestamp YYYYMMDDHHMMSS>_<snake_case_name>.sql`, with a timestamp later than every existing file.
- Never edit, rename or delete a migration that is already in `main`: the live database has recorded it. Fix mistakes with a new migration.
- No `begin;` or `commit;` in migration files: each file already runs in its own transaction.
- The Supabase GitHub integration applies new migrations to the live project when they are merged into `main`. Don't apply them to the live project by hand (SQL Editor or the Supabase MCP `apply_migration`/`execute_sql`) unless the user asks: a hand-applied change gets a different version in the migration history and breaks the automatic deploy.
- `npm test` must pass: `tests/migrations.test.js` builds a fresh database from every migration in order and checks the file names.
- After a merge that adds a migration, confirm it with the Supabase MCP `list_migrations` (read-only) and tell the user whether it applied.
