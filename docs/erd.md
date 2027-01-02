# Entity relationship diagram

Schema v1 (Step 9). Later steps add their tables here.

```mermaid
erDiagram
  users ||--o{ refresh_tokens : has
  users ||--o{ projects : owns
  users ||--o{ project_members : joins
  projects ||--o{ project_members : has
  projects ||--|| project_counters : numbers
  projects ||--o{ workflow_states : has
  projects ||--o{ labels : has
  issues ||--o{ issue_comments : has
  users ||--o{ issue_comments : writes
  projects ||--o{ events : logs
  users ||--o{ events : causes
  projects ||--o{ pull_requests : has
  users ||--o{ pull_requests : opens
  pull_requests ||--o{ pull_request_files : changes
  pull_requests ||--o{ pr_reviews : receives
  users ||--o{ api_tokens : creates
  projects ||--o{ branch_protection_rules : has
  pull_requests ||--o{ check_runs : has
  api_tokens ||--o{ check_runs : reports
  pull_requests ||--o{ pr_comments : has
  pr_comments ||--o{ pr_comments : replies

  users {
    uuid id PK
    bigint github_id UK "null for demo users"
    text login
    text display_name
    text avatar_url
    text email
    boolean is_demo
    timestamptz created_at
    timestamptz updated_at
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid family_id
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
    timestamptz created_at
  }
  projects {
    uuid id PK
    uuid owner_id FK
    text slug UK
    text name
    text description
    text default_branch
    text repo_url
    timestamptz created_at
    timestamptz updated_at
  }
  project_members {
    uuid project_id PK, FK
    uuid user_id PK, FK
    text role
    timestamptz created_at
  }
  project_counters {
    uuid project_id PK, FK
    int last_number
  }
  workflow_states {
    uuid id PK
    uuid project_id FK
    text name
    text category
    int position
    timestamptz created_at
  }
  labels {
    uuid id PK
    uuid project_id FK
    text name
    text color
    timestamptz created_at
  }
  issues {
    uuid id PK
    uuid project_id FK
    int number "unique per project"
    text title
    text body
    uuid state_id FK
    text priority
    uuid assignee_id FK
    uuid reporter_id FK
    text board_rank "COLLATE C"
    timestamptz closed_at
    tsvector search_vector
    timestamptz created_at
    timestamptz updated_at
  }
  issue_labels {
    uuid issue_id PK, FK
    uuid label_id PK, FK
  }
  issue_comments {
    uuid id PK
    uuid issue_id FK
    uuid author_id FK
    text body
    timestamptz created_at
    timestamptz edited_at
  }
  events {
    bigint id PK
    uuid project_id FK
    uuid actor_id FK
    text type
    text entity_type
    uuid entity_id
    jsonb payload
    timestamptz created_at
  }
  jobs {
    uuid id PK
    text type
    jsonb payload
    text status
    timestamptz run_at
    int attempts
    int max_attempts
    timestamptz locked_at
    text locked_by
    text last_error
    timestamptz created_at
    timestamptz finished_at
  }
  pull_requests {
    uuid id PK
    uuid project_id FK
    int number "shared with issues"
    text title
    text body
    uuid author_id FK
    text source_branch
    text target_branch
    text head_sha
    text status
    boolean is_draft
    timestamptz merged_at
    uuid merged_by FK
    timestamptz closed_at
    timestamptz created_at
  }
  pull_request_files {
    uuid id PK
    uuid pull_request_id FK
    text path
    text old_path
    text change_type
    boolean is_binary
    boolean is_truncated
    int additions
    int deletions
    text patch
  }
  pr_reviews {
    uuid id PK
    uuid pull_request_id FK
    uuid reviewer_id FK
    text state
    text body
    text head_sha
    timestamptz submitted_at
  }
  pr_comments {
    uuid id PK
    uuid pull_request_id FK
    uuid review_id FK
    uuid author_id FK
    text file_path
    int line
    text side
    text head_sha
    text body
    uuid parent_id FK
    timestamptz resolved_at
    timestamptz created_at
  }
  api_tokens {
    uuid id PK
    uuid user_id FK
    text name
    text token_prefix
    text token_hash UK
    text_array scopes
    timestamptz expires_at
    timestamptz last_used_at
    timestamptz revoked_at
    timestamptz created_at
  }
  check_runs {
    uuid id PK
    uuid pull_request_id FK
    text head_sha
    text name
    text status
    text conclusion
    text summary
    text details_url
    uuid created_by_token_id FK
    timestamptz created_at
    timestamptz updated_at
  }
  branch_protection_rules {
    uuid id PK
    uuid project_id FK
    text branch_pattern
    int required_approvals
    text_array required_check_names
    boolean dismiss_stale_reviews
    boolean block_on_changes_requested
  }
```

## Webhooks

```mermaid
erDiagram
  projects ||--o{ webhook_subscriptions : has
  users ||--o{ webhook_subscriptions : creates
  webhook_subscriptions ||--o{ webhook_deliveries : logs
  events ||--o{ webhook_deliveries : "is sent as"
  webhook_subscriptions {
    uuid id PK
    uuid project_id FK
    text url
    text secret_encrypted
    text_array event_types
    boolean is_active
  }
  webhook_deliveries {
    uuid id PK
    uuid subscription_id FK
    bigint event_id FK
    jsonb payload
    text status
    int attempts
    int retries_from
    timestamptz next_attempt_at
    int response_status
  }
```

## AI runs

```mermaid
erDiagram
  projects ||--o{ ai_runs : records
  ai_runs {
    uuid id PK
    uuid project_id FK
    text kind
    uuid subject_id
    text provider
    text model
    text prompt_version
    int input_tokens
    int output_tokens
    int latency_ms
    text status
    text error
  }
```

## AI summaries

```mermaid
erDiagram
  pull_requests ||--o{ ai_summaries : "one per head"
  ai_runs |o--o{ ai_summaries : produced
  ai_summaries {
    uuid pull_request_id PK
    text head_sha PK
    text status
    jsonb result
    uuid ai_run_id FK
    int omitted_files
    text error
  }
```

## Issue embeddings

```mermaid
erDiagram
  issues ||--o| issue_embeddings : "indexed as"
  issue_embeddings {
    uuid issue_id PK
    vector embedding
    text model
    text content_hash
  }
```
