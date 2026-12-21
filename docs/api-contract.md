# API Contract

This document describes the implemented REST interface. Paths are relative to the configured application base URL; check the local port and any global prefix in the application configuration. Examples are illustrative, not captured HTTP responses.

## Authentication and access

All endpoints except registration and login require a valid Bearer JWT and an active account. Task CRUD is scoped to the authenticated owner, including when the caller is an Admin.

| Method | Path | Access / purpose |
|---|---|---|
| POST | `/auth/register` | Public; create USER account |
| POST | `/auth/login` | Public; obtain access token |
| GET | `/tasks` | Owner; list tasks |
| POST | `/tasks` | Owner; create task |
| GET | `/tasks/:id` | Owner; retrieve task |
| PATCH | `/tasks/:id` | Owner; update task |
| DELETE | `/tasks/:id` | Owner; permanently delete task |
| GET | `/users` | ADMIN; list active users |
| GET | `/users/:id` | Self or ADMIN; view profile |
| GET | `/users/:id/tasks` | ADMIN; view active tasks of active user |
| PATCH | `/users/me` | Self; update name |
| PATCH | `/users/:id` | ADMIN; update name and/or role |
| DELETE | `/users/me` | Self; soft-delete account with password confirmation |
| DELETE | `/users/:id` | ADMIN; soft-delete another account |

### Example request bodies

Registration: `{"name":"Example User","email":"user@example.com","password":"ExamplePassword123!"}`

Login: `{"email":"user@example.com","password":"ExamplePassword123!"}`

Create task: `{"title":"Learn NestJS","description":"Practice unit testing"}`

Update own profile: `{"name":"Updated Name"}`

Admin role update: `{"role":"ADMIN"}`

Delete own account: `{"password":"ExamplePassword123!"}` (JSON body on DELETE request).

Use `Authorization: Bearer <accessToken>` for protected endpoints. Login returns an `accessToken`. Registration does not accept a role. The first Admin must be provisioned through a trusted administrative process; no public self-promotion endpoint exists.

### Pagination and filtering

| Parameter | Tasks | Users |
|---|---|---|
| `page` | Default 1 | Default 1 |
| `limit` | Default 10, max 100 | Default 10, max 100 |
| `search` | Title | Name or email |
| `status` | PENDING, IN_PROGRESS, COMPLETED | — |
| `role` | — | USER, ADMIN |
| `sortBy` | createdAt, title | createdAt, name, email |
| `sortOrder` | asc, desc (default desc) | asc, desc (default desc) |

Default sorting is by creation time, descending, with ID as a deterministic tie-breaker. Searches are case-insensitive. Example: `GET /tasks?page=1&limit=10&status=PENDING&search=NestJS&sortBy=createdAt&sortOrder=desc`.

List responses contain `data` and `pagination` (`total`, `page`, `limit`, `totalPages`). Empty results return an empty array. 

## Endpoint response and validation reference

Successful POST operations normally return 201 and GET, PATCH and DELETE return 200 under NestJS defaults. Verify actual status overrides and response serialization against controllers before treating these as a frozen contract.

| Operation | Input | Successful response |
|---|---|---|
| Register | name, email, password | id, name, email, role, createdAt |
| Login | email, password | accessToken |
| List tasks | Query parameters above | Paginated task records |
| Create task | title, description (example above) | Created task record |
| Get task | Integer id | Task record with user (id, name, email) |
| Update task | Integer id; task update DTO | Updated task record |
| Delete task | Integer id | message and deleted task record in data |
| List users | Query parameters above | Paginated safe user records |
| Get profile | Integer id | Safe user record |
| Get user tasks | Integer user id | Active user's tasks; verify exact enclosing response shape in service |
| Update own profile | name | Updated safe user record |
| Admin update | Integer id; name and/or role | Updated safe user record |
| Delete own account | password | Success message |
| Admin delete | Integer id | Success message |

Safe user records contain id, name, email, role, createdAt and updatedAt. Task records contain id, title, description (nullable), status, userId, createdAt, updatedAt, deletedAt and deletedBy. Active task deletion metadata is null. Password hashes are not returned. Dates are represented as ISO timestamps in JSON.

### Example list response

```json
{
  "data": [{
    "id": 11,
    "title": "Learn NestJS",
    "description": "Practice unit testing",
    "status": "PENDING",
    "userId": 5,
    "createdAt": "2026-12-21T00:00:00.000Z",
    "updatedAt": "2026-12-21T00:00:00.000Z",
    "deletedAt": null,
    "deletedBy": null
  }],
  "pagination": {"total": 1, "page": 1, "limit": 10, "totalPages": 1}
}
```

### Validation and errors

JSON bodies use application/json. Unknown DTO properties are rejected. Page and limit must be positive integers; limit cannot exceed 100. Profile names are trimmed and must contain 2–100 characters. Admin updates require at least one of name or role; explicit null is rejected. Email cannot be updated. Self-deletion requires a nonempty password string. Exact registration and task DTO length constraints should be verified against source before publishing a stricter schema.

| HTTP status | Meaning / examples |
|---|---|
| 400 | Invalid DTO or route ID; Admin attempting self-deletion through /users/:id |
| 401 | Missing/invalid token, deleted account, invalid login or deletion password |
| 403 | Insufficient role or unauthorized profile access |
| 404 | Missing active record or task not owned by caller |
| 409 | Duplicate email, last-active-Admin protection, exhausted transaction retries |
| 500 | Unexpected server failure |

Error body details depend on NestJS exception handling; exact serialized envelopes are not yet verified by HTTP E2E tests.

### Account deletion contract

`DELETE /users/me` requires the current password in the JSON body. `DELETE /users/:id` is Admin-only and does not require the target password. Admins must use the self route for their own account. Both return a message such as:

```json
{"message":"User with ID 5 and associated tasks have been deleted successfully."}
```

Deleted accounts cannot authenticate subsequent requests. Their tasks are excluded from ordinary reads. Repeating Admin deletion while the account is retained succeeds without changing deletion metadata; after purge the account is not found. Email remains reserved until purge. Retention is at least 30 days, not a guaranteed purge deadline. There is no restore endpoint. Individual owner task deletion is permanent.

See [architecture](architecture.md) for internal implementation and [decisions](decisions.md) for rationale.
