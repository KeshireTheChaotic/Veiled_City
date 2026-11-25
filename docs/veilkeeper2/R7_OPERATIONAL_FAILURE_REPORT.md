# R4/R7 — Operational failure notice and terminal turn retirement

Completed the provider-exception recovery slice in the native root. A failed provider call becomes a fixed native operational notice through the existing durable audience/publication pipeline, provided current source and context still validate. No second inference, repeated action, invented consequence, private error detail, or fictional memory is created. A durable draft flag keeps the notice out of narrative memory after restart. Confirmed published and uncertain publication applications are retired from the in-memory runner; SQLite receipts remain authoritative.

Validation on Node v26.13.0: 30/30 tests (autonomous publication, turn store, Discord runner and chain; 6.09 s) plus 19/19 native action-authority tests (0.58 s). Includes actual committed Hope followed by provider failure, exact-once debit, notice replay, pre-send restart, and revoked audience. Mocked Discord/provider and real local SQLite. No live services.

Remaining: generation failures outside provider calls, source/context revocation and crash-uncertain claims retain the existing conservative holds; recovery of uncertain external delivery and unacknowledged memory projection remains R7 work. Unpublished/shadow drafts are not retired by terminal delivery cleanup. Native root rule readiness unchanged.
