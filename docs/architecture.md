# Architecture

## Module responsibilities

- Auth: registration, login, JWT strategy and authentication integration.
- Users: profile management, Admin operations, active-account validation, transactional account deletion and scheduled permanent cleanup.
- Tasks: owner-scoped CRUD, search/filter/sort/pagination and transaction-aware creation.
- Prisma: shared persistence service and generated client; User-to-Task one-to-many relationship.
- Common: shared pagination DTO, sort order, authentication/authorization helpers and request logging/validation infrastructure.

Controllers delegate to services; services enforce business rules and use Prisma. DTOs and guards enforce request contracts and access policies. User responses use explicit field selection.

## Architecture and data integrity

Controllers handle routing and delegate to services. DTOs validate input; JWT strategy and guards establish identity and enforce roles. Services enforce business rules and ownership, and use Prisma for persistence. User responses explicitly select safe fields rather than exposing password hashes.

The data model contains User and Task entities with a one-to-many relationship. Both contain nullable `deletedAt` and `deletedBy` fields. Account deletion marks the user and active associated tasks in one transaction. Direct owner task deletion is a hard delete.

Account deletion and role changes protect the last active Admin. Task creation validates the active user within the same Serializable transaction as insertion. These operations retry Prisma P2034 conflicts up to three total attempts; exhaustion returns HTTP 409. Actual concurrent database behavior remains to be verified by integration tests.

### Account deletion lifecycle

1. Self-deletion verifies the password; Admin deletion of another account does not require the target password.
2. The account and active tasks receive the same deletion timestamp and actor ID atomically.
3. Deleted accounts cannot log in or authenticate subsequent protected requests; ordinary reads and mutations exclude deleted records.
4. Repeated Admin deletion of a retained deleted account preserves its original deletion metadata. Email remains reserved while the account is retained.
5. A cleanup service runs at startup and daily at 02:00 Asia/Kolkata, permanently deleting eligible accounts and all their tasks in a transaction. Email becomes reusable after purge.

Retention is a minimum of 30 days, not a guaranteed deletion deadline. The process must be running for scheduled execution; startup cleanup catches up after downtime. No restore endpoint is implemented. The overlap guard is local to one application instance; distributed scheduling is not implemented.

## Persistence and transaction design

- Shared PaginationQueryDto: page 1, limit 10 (maximum 100), descending sort; explicit numeric transformation and validation.
- Users search name/email and filter role; tasks search title and filter status. Module-specific sort enums restrict sort fields.
- Offset pagination uses secondary ID sorting in the same direction. findMany and count share filters and run in a RepeatableRead array transaction. Empty results return arrays; offset drift across separate requests remains possible.

- User updates, account deletion and task creation use Serializable interactive transactions. Task creation validates the active user and creates the task with the same transaction client. This is designed to protect against concurrent account deletion and task creation, and concurrent last-Admin changes.
- Retry the entire transaction only on P2034, with three total attempts (two retries). Exhaustion returns ConflictException (409). Immediate retries chosen for simplicity; backoff/jitter and observability are future improvements.
- Task creation maps P2003 and P2025 to NotFoundException; P2005 is not a missing-record error. Task update/delete and applicable user mutations map P2025 to not found. Unexpected errors propagate. Use return await inside try/catch when catching rejected Prisma promises.
- Actual PostgreSQL isolation, rollback and concurrent invariant behavior require integration tests; mock tests verify application control flow only. Authorization is evaluated at request time, not revalidated for every in-flight transaction.

## Cleanup implementation

- UsersCleanupService uses @nestjs/schedule and OnApplicationBootstrap. Cron `0 2 * * *`, timezone Asia/Kolkata, waitForCompletion enabled. Startup cleanup catches up after downtime.
- Eligible users have deletedAt <= current time minus 30 days (30 × 24 hours). Select eligible IDs, delete all associated tasks first, then eligible users in one Serializable transaction. Return deletion counts and log outcome. Empty selection is a no-op.
- Minimum retention is 30 days; delayed purge while offline is accepted. Email is released only after physical deletion.
- A local isCleanupRunning flag prevents overlap between startup and scheduled entry points; finally resets it. Failures are logged and the application continues; next scheduled/startup run can retry. No immediate retry loop for cleanup.
- Single-instance design: no distributed lock, durable job queue or serverless scheduler. Bulk operations are appropriate for the current small dataset; indexing, batching and distributed coordination need review before scaling.

## Verification and operational boundaries

Task service and controller unit tests verify mocked control flow and delegation. They do not establish actual PostgreSQL concurrency or HTTP lifecycle behavior. Integration and E2E verification remains necessary. The project-wide type check currently reports an obsolete UsersController create mock (TS2339); a clean full build and full suite are not established. The scheduler is single-instance and does not guarantee timely purge during downtime. Review secrets, rate limiting, indexes, batching and deployment configuration before production use.

See [engineering decisions](decisions.md) and [API contract](api-contract.md).
