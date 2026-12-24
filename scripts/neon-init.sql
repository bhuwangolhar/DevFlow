-- Run once in the Neon SQL Editor, on database "workhub", as neondb_owner.
-- Replace PASTE_APP_PASSWORD in the editor only. Never commit the real value.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE ROLE workhub_app WITH LOGIN NOBYPASSRLS PASSWORD 'PASTE_APP_PASSWORD';
GRANT CONNECT ON DATABASE workhub TO workhub_app;
GRANT USAGE ON SCHEMA public TO workhub_app;

-- Tables and sequences the owner creates later (through migrations) are granted automatically.
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO workhub_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO workhub_app;

-- Covers anything that already exists.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO workhub_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO workhub_app;

SELECT rolname, rolsuper, rolbypassrls,
       pg_has_role(rolname, 'neon_superuser', 'member') AS neon_superuser
FROM pg_roles
WHERE rolname IN ('workhub_app', 'neondb_owner');