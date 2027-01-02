# Security

## What is tested

| Area             | Test                                                 | What it proves                                                      |
| ---------------- | ---------------------------------------------------- | ------------------------------------------------------------------- |
| Route inventory  | `security/authorization.test.ts`                     | Every route Express registers has a written access rule             |
| Roles            | same                                                 | Anonymous gets 401, outsiders 404, too low a role 403               |
| API tokens       | same                                                 | Tokens work only on routes that opt in, with the right scope        |
| IDOR             | `security/idor.test.ts`                              | Another project's ids find nothing                                  |
| CSRF             | `security/csrf.test.ts`                              | Cookie routes need a custom header; the cookie alone writes nothing |
| SSRF             | `webhooks/address-guard.test.ts`, `webhooks.test.ts` | Private targets are refused on save and on send                     |
| Markdown XSS     | `web/components/markdown-security.test.tsx`          | Scripts, handlers and unsafe URLs never reach the page              |
| Prompt injection | `security/prompt-injection.test.ts`                  | Text cannot leave its wrapper or change the answer's shape          |

A new route fails the inventory test until it is added to `security/route-policy.ts`.

## Known limits

- Rate limits are held in memory, so they reset on restart and are per instance.
- Secret redaction before AI calls matches known patterns only.
- Prompt injection can still make a summary say something false. It cannot merge, change data or add fields.
- A request sent straight to the API domain has one proxy hop fewer, so its client IP can be spoofed.
- Vulnerable dependencies are reported by `npm audit` in CI but do not block a merge.
