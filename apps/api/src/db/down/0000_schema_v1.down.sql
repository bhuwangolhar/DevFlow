-- Apply down files newest first, by hand.
BEGIN;
DROP TABLE IF EXISTS labels, workflow_states, project_counters, project_members, projects, refresh_tokens, users;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
