# Architecture

## Project roles

| Action                        | viewer | contributor | maintainer | owner |
| ----------------------------- | :----: | :---------: | :--------: | :---: |
| Read the project and members  |  yes   |     yes     |    yes     |  yes  |
| Create and update issues      |   no   |     yes     |    yes     |  yes  |
| Comment; edit own comments    |   no   |     yes     |    yes     |  yes  |
| Delete anyone's comment       |   no   |     no      |    yes     |  yes  |
| Manage labels and states      |   no   |     no      |    yes     |  yes  |
| Change project settings       |   no   |     no      |    yes     |  yes  |
| Add, change or remove members |   no   |     no      |     no     |  yes  |

- Non-members get 404, members with too low a role get 403.
- A project has exactly one owner, its creator. The owner cannot be changed or removed.
- Demo users can only add demo users, and GitHub users can only add GitHub users.

## Board and state rules

- Allowed moves: between `todo` and `in_progress` freely, either of them to `done`, and `done` only back to `todo`.
- A card's place is a fractional index (`board_rank`), so a move writes one row. When a key would exceed 32 characters the whole column is rewritten with short keys.
- Moves, creates and state changes lock the project's counter row, so two cards never get the same key.
- A state cannot be deleted while it has issues, or if it is the last of its category. Its category never changes.

## Events

- `recordEvent(tx, …)` writes the event in the same transaction as the change, so both commit or neither does.
- Events so far: `issue.created`, `issue.updated`, `issue.moved`, `issue.commented`. Comment edits and settings changes are not recorded.
- It takes a per-project advisory lock until commit, so event ids become visible in order. It must be the last write in a transaction.
- The table is append-only: a trigger rejects updates, and no code deletes rows except by deleting a project.

## Job queue

```
queued --claim--> running --success--> succeeded
                     |--permanent error--> failed
                     |--error, attempts left--> queued (after backoff)
                     |--error, no attempts left--> dead
                     |--worker vanished--> queued or dead (stale reclaim)
```

- Locally, compose runs a separate `worker` service. On Render's free tier the API process runs the same loop (`RUN_WORKER_IN_API=true`), so jobs pause while the service sleeps.
- A job may run for 20 s, shutdown waits 25 s, and a job locked for over 2 minutes is treated as abandoned.
- Jobs are enqueued inside the business transaction, so a rollback leaves none behind.
- Workers claim with `FOR UPDATE SKIP LOCKED`, one job per claim.
- Delivery is at least once: a worker can finish the work and crash before recording it. Handlers must be idempotent.
- Finishing a job requires the worker id and attempt number of the claim, so a worker that lost its lease cannot overwrite a newer attempt.

## Real-time

```
transaction: change + event + pg_notify  --commit-->  LISTEN connection  -->  read events after cursor  -->  Socket.IO room
```

- The notification carries ids only and is just a wake-up. Events are read from the table, so a lost notification loses nothing once the next one arrives.
- Each API instance listens and serves its own sockets, so no Redis adapter is needed. WebSocket-only transport needs no sticky sessions.
- A reconnecting client sends `lastEventId` and gets up to 200 missed events, or is told to reload.
- Membership is checked at subscribe and at every send. A socket is closed when its access token expires.

## Pull requests

- DevFlow hosts no git. A pull request is a record with a pasted unified diff; `head_sha` is the SHA sent by the caller, or a SHA-1 of the diff.
- A new push is `POST …/pulls/:number/revisions`, which replaces the files and the head SHA.
- The diff is limited to 1.5 million characters and 300 files. A file's patch is cut at 2,000 lines or 100,000 characters, while its line counts stay complete.

## Reviews

- A reviewer's standing is their latest approval or change request. A later plain comment does not replace it.
- Only current contributors and above count. Authors cannot approve or block their own pull request.
- A review and a new line comment carry the `head_sha` the person saw; if the diff has changed they get 409.
- A line comment is anchored to (file, line, side). After a new push it is marked outdated and leaves the diff view.

## Merge

One transaction locks the pull request row, compares `expectedHeadSha`, marks it merged, closes the open issues named in its title or description (`fixes`, `closes`, `resolves`), then records the events. Maintainers merge; authors or maintainers may close without merging, which closes no issues.

## API tokens and checks

- A token is `dfp_` plus 32 random bytes. Only its SHA-256 and an 8-character prefix are stored.
- Routes accept sessions only unless they opt in with a scope. Tokens reach issues, pull requests and checks. They cannot merge, manage projects or members, or create tokens.
- A token acts as its user, so project roles still apply.
- A check is identified by pull request, head SHA and name. Only checks for the current head are shown.

## Branch protection and merge gating

- All rules whose pattern matches the target branch apply together, so the strictest wins.
- Merge locks the pull request row, then evaluates the rules inside that transaction. Pushes, reviews and check reports take the same lock, so none can change while the decision is made.
- Isolation is READ COMMITTED: each statement after the lock sees what the previous holder committed.
- A rule edit does not take that lock. A merge already evaluating uses the rules as they were when it read them.

## Outbound webhooks

The transaction that records an event also writes one `webhook_deliveries` row and one job for each subscribed webhook (`queueDeliveries`, called by `recordEvent`). The worker sends the stored body, signed with the webhook's secret. A rolled-back change therefore sends nothing, and no request is made while a transaction is open.

A failed send is recorded and its next job queued in one transaction, guarded by the attempt number so a repeated job cannot start a second retry chain. The sender resolves DNS through its own lookup function, so the addresses it checks are the ones it connects to.

## Failure handling

| Failure                            | What happens                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| A handler throws                   | Retried with exponential backoff and jitter, then `dead`                                                     |
| Retrying cannot help (bad payload) | `failed` at once                                                                                             |
| The process dies mid-job           | The lease expires and the job is queued again; the last attempt ends as `dead`                               |
| A job gives up                     | Its give-up hook marks the delivery or summary in the same transaction, so nothing stays "pending"           |
| `SIGTERM`                          | The worker stops claiming at once and finishes the jobs in hand                                              |
| A job runs twice                   | Handlers check state first: attempt number (webhooks), pending status (summaries), content hash (embeddings) |

Operators listed in `ADMIN_LOGINS` can inspect and retry jobs at `/app/admin/jobs`.

A worker that is killed without `SIGTERM` can repeat work already done outside the database, such as a sent webhook. Receivers should ignore a delivery id they have handled, as `scripts/webhook-receiver.mjs` does.
