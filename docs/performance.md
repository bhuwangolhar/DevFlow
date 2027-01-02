# Performance

Measured on a local machine, never against the hosted app. Reproduce with:

```bash
docker compose up -d --wait postgres
npm run perf
```

`npm run perf` recreates a separate `devflow_perf` database, so development data is untouched. It writes:

- [Endpoint latency](perf/api.md) and [query plans](perf/explain.md)
- [Job queue throughput and webhook retries](perf/jobs.md)
- [500 concurrent WebSocket connections](perf/sockets.md)

These are single-machine figures with no network delay. They show how the code behaves at this size, not what the free hosting will do.
