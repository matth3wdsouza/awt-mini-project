# SECURITY.md

Threat write-up. Includes the mandatory items from brief §11.2 / §10.7:

- NoSQL injection — what does `{"email": {"$ne": null}}` do to a naive login query, and what stops it here
- Mass assignment — the field whitelist that closes role-client-settable
- IDOR — the before/after `curl` transcripts for this project's IDOR target
- Rate limiting — the `/api/auth/login` 5-per-15-min choice and why

> *Skeleton status:* to be written once auth and authorization are implemented (week 3).
