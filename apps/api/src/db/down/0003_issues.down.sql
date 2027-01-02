-- Apply down files newest first, by hand.
BEGIN;
DROP TABLE IF EXISTS issue_labels, issues;
ALTER TABLE workflow_states DROP CONSTRAINT IF EXISTS uq_workflow_states_project_id_id;
DELETE FROM drizzle.__drizzle_migrations WHERE id = (SELECT max(id) FROM drizzle.__drizzle_migrations);
COMMIT;
