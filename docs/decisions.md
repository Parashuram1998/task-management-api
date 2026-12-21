# Architecture and Product Decisions

Updated: 21 December 2026. These decisions describe the current implementation unless explicitly marked pending.

## Authentication and authorization

- Public registration and login live in AuthController; redundant POST /users was removed. Registration assigns USER by default and rejects client-supplied role. bcrypt uses 12 rounds. Unique email constraint is the final duplicate safeguard; P2002 maps to conflict.
- JWT payload contains subject, email and role. Passport verifies signature and expiration; JwtStrategy retrieves current id/email/role from UsersService for each protected request. Missing or deleted accounts are rejected. Role changes take effect on subsequent requests using existing tokens; in-flight requests are not revoked. This costs one additional database lookup per protected request.
- AuthModule imports UsersModule, which exports UsersService. TasksService uses internal ensureUserExists rather than the profile authorization method; it accepts a transaction client when required.
- Explicit Prisma select allowlists protect passwordHash in user responses. Global ValidationPipe transforms DTOs, whitelists fields and rejects unexpected properties.

See the [API contract](api-contract.md) for endpoint permissions.

## Profile updates

- Email is immutable for both roles by application policy, not merely because of the unique constraint.
- Separate UpdateProfileDto and UpdateUserDto. Name is trimmed, string, 2–100 characters; Admin fields are optional but explicit null and empty updates are rejected. Static /me routes precede dynamic /:id routes.
- Public update methods delegate to private updateUserRecord, explicitly allowlisting fields and using safe userSelect.
- Last active Admin cannot be demoted or deleted (409). Count only active Admins; the invariant applies after initial trusted Admin provisioning.

## Pagination

- Shared PaginationQueryDto: page 1, limit 10 (maximum 100), descending sort; explicit numeric transformation and validation.
- Users search name/email and filter role; tasks search title and filter status. Module-specific sort enums restrict sort fields.
- Offset pagination uses secondary ID sorting in the same direction. findMany and count share filters and run in a RepeatableRead array transaction. Empty results return arrays; offset drift across separate requests remains possible.

## Deletion and audit metadata

- Owner-initiated task deletion is permanent: a user can recreate an intentionally removed task. Ownership remains mandatory.
- Both account deletion paths share private softDeleteUser. Self-deletion verifies bcrypt password before the transaction; Admin deletion needs no target password and rejects self-deletion through /users/:id (400). Self-deletion must use /users/me.
- User and Task have nullable deletedAt and deletedBy. Active means deletedAt is null. deletedBy records the actor's numeric ID, not a foreign key, so actor removal does not erase that ID from retained records. Historical rows may have null metadata. This is deletion metadata, not a permanent audit log.
- Account deletion sets identical timestamp and actor ID on the user and active associated tasks in one transaction. Repeated Admin deletion of a retained record returns success without changing metadata. Self-repeat with an old JWT is rejected by authentication; after purge the target no longer exists.
- Ordinary reads and mutations exclude deleted records; login and JWT validation reject deleted users. Registration still checks all emails because retained rows reserve them. Email reuse is possible after purge.
- No restore endpoint. Soft deletion alone is not a compliance or privacy guarantee.

## Transactions and error handling

- User updates, account deletion and task creation use Serializable interactive transactions. Task creation validates the active user and creates the task with the same transaction client. This is designed to protect against concurrent account deletion and task creation, and concurrent last-Admin changes.
- Retry the entire transaction only on P2034, with three total attempts (two retries). Exhaustion returns ConflictException (409). Immediate retries chosen for simplicity; backoff/jitter and observability are future improvements.
- Task creation maps P2003 and P2025 to NotFoundException; P2005 is not a missing-record error. Task update/delete and applicable user mutations map P2025 to not found. Unexpected errors propagate. Use return await inside try/catch when catching rejected Prisma promises.
- Actual PostgreSQL isolation, rollback and concurrent invariant behavior require integration tests; mock tests verify application control flow only. Authorization is evaluated at request time, not revalidated for every in-flight transaction.

## Scheduled permanent cleanup

- UsersCleanupService uses @nestjs/schedule and OnApplicationBootstrap. Cron `0 2 * * *`, timezone Asia/Kolkata, waitForCompletion enabled. Startup cleanup catches up after downtime.
- Eligible users have deletedAt <= current time minus 30 days (30 × 24 hours). Select eligible IDs, delete all associated tasks first, then eligible users in one Serializable transaction. Return deletion counts and log outcome. Empty selection is a no-op.
- Minimum retention is 30 days; delayed purge while offline is accepted. Email is released only after physical deletion.
- A local isCleanupRunning flag prevents overlap between startup and scheduled entry points; finally resets it. Failures are logged and the application continues; next scheduled/startup run can retry. No immediate retry loop for cleanup.
- Single-instance design: no distributed lock, durable job queue or serverless scheduler. Bulk operations are appropriate for the current small dataset; indexing, batching and distributed coordination need review before scaling.

## Testing and architecture conventions

- Thin controllers, DTO validation, service business logic, Prisma persistence. Avoid duplicate modules or providers.
- Strongly typed Jest mocks, Awaited<ReturnType<...>> for fixtures, resetAllMocks for test isolation. Mock interactive transactions by executing callbacks against a transaction-client mock; a localized type assertion is a test boundary, not full Prisma simulation.
- Unit tests cover service behavior and controller delegation. HTTP guards/pipes and actual database behavior belong in integration/E2E tests. See [architecture](architecture.md) for verification boundaries.
