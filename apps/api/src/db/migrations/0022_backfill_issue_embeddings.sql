-- Issues written before Step 30 have no vector. The worker picks these jobs up after boot.
INSERT INTO jobs (type, payload, max_attempts)
SELECT 'issue.embed', jsonb_build_object('issueId', id), 5 FROM issues;
