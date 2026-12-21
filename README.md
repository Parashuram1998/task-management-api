# Task Management API

A production-oriented REST API for managing personal tasks and user accounts, built with NestJS, TypeScript, PostgreSQL and Prisma. The project demonstrates backend architecture, authentication, role-based authorization, transactional data integrity and automated testing.

This project is under active development.

## Objective

Demonstrate practical backend engineering through a maintainable task management API with explicit access control, reliable persistence and meaningful automated tests.

## Technology stack

| Area | Technology |
|---|---|
| Runtime | Node.js 22 |
| Framework | NestJS 12, TypeScript 6 |
| Database | PostgreSQL 17 |
| ORM | Prisma 7.10 |
| Security | Passport JWT, bcrypt |
| Scheduling | @nestjs/schedule |
| Testing | Jest 30 |

## Features

- Public registration and login, bcrypt password hashing (12 rounds), JWT authentication and USER/ADMIN roles.
- Database-backed identity and role validation on protected requests, including rejection of deleted accounts using previously issued tokens.
- Owner-scoped task CRUD, pagination, status filtering, title search and sorting.
- Admin user listing with pagination, name/email search and role filtering; self-or-Admin profile access.
- Separate self-service and Admin profile updates; immutable email and Admin-only role changes.
- Password-confirmed self-account deletion and Admin-initiated account deletion, with transactional soft deletion of associated tasks.
- Last-active-Admin protection against deletion and demotion; Serializable transactions and bounded retries for conflicting writes.
- Automatic permanent cleanup of eligible deleted accounts and their tasks after a minimum 30-day retention period.
- DTO validation, safe user response selection and Prisma error mapping.

## High-level architecture

The application uses NestJS modules for authentication, users, tasks and persistence. Controllers delegate to services, DTOs validate input, guards enforce access policies, and Prisma connects the application to PostgreSQL. See the [architecture guide](docs/architecture.md) for details.

## Local development

Prerequisites: Node.js 22, npm and a running PostgreSQL instance. Clone this repository and run the following from its root:

```bash
npm ci
```

Use `npm install` if no lockfile is present. Configure the database connection and JWT signing configuration using the environment variable names defined in the repository's Prisma and Auth configuration. Use a dedicated development database and a strong signing secret; never commit real credentials or `.env` files.

```bash
npx prisma migrate dev
npx prisma generate
npm run start:dev
```

Use the port configured by the application. For an existing database, review migrations before applying them. These are development setup commands; production deployment should use reviewed migrations and `prisma migrate deploy` rather than `migrate dev`.

## Testing

Run the Task module unit tests:

```bash
npm test -- --runInBand src/tasks/tasks.service.spec.ts src/tasks/tasks.controller.spec.ts
```

Run the full suite with `npm test` and check types with `npx tsc --noEmit`. See the architecture guide for verification boundaries.

## Technical documentation

- [API contract](docs/api-contract.md) — endpoints, permissions, inputs and responses.
- [Architecture](docs/architecture.md) — modules, persistence, security and data integrity.
- [Engineering decisions](docs/decisions.md) — rationale and trade-offs.
