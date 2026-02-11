

md
# eSIM Platform API

Production-grade backend service for an eSIM marketplace.

Users can:
- Sign up and log in
- Browse eSIM data plans
- Purchase plans (idempotent)
- Trigger async eSIM provisioning
- Retrieve eSIM activation details (owner-only)
- Receive lifecycle updates via webhook

Built as part of a backend take-home assignment.

---

## Tech Stack

- Language: TypeScript
- Framework: Fastify
- Database: PostgreSQL
- ORM: Drizzle ORM
- Auth: JWT (@fastify/jwt)
- Async Jobs: BullMQ + Redis
- Testing: Jest + Supertest
- Logging: Pino (Fastify built-in)

---

## Architecture Overview

### Core Modules
- `auth` → signup, login, me
- `plans` → plan catalog (ADMIN protected for writes)
- `orders` → idempotent order creation + payment
- `queue` → BullMQ provisioning queue
- `worker` → async provisioning processor
- `webhooks` → eSIM lifecycle updates
- `common` → JWT, encryption, guards
- `db` → Drizzle schema + client

---

## Domain Models

### User
- `id` (UUID)
- `email` (unique)
- `password_hash`
- `role` (`CUSTOMER | ADMIN`)
- `created_at`, `updated_at`

### Plan
- `id`
- `name`
- `country_or_region`
- `data_amount_mb`
- `validity_days`
- `price`
- `currency`
- `provider_sku`
- `is_active`

### Order
- `id`
- `user_id`
- `plan_id`
- `status` (`CREATED | PAID | PROVISIONING | ACTIVE | FAILED`)
- `amount`
- `currency`
- `idempotency_key`
- `created_at`, `updated_at`

### eSIM
- `id`
- `order_id` (unique)
- `activation_code` (AES-256-GCM encrypted at rest)
- `state` (`ISSUED → INSTALLED → ACTIVE → SUSPENDED → TERMINATED`)
- `created_at`, `updated_at`

---

## Setup (Under 10 Minutes)

### 1) Install dependencies

pnpm install


### 2) Start infrastructure (Postgres + Redis)


docker compose up -d


### 3) Start API (Dev)


pnpm dev


Server runs on: `http://localhost:3000`

Health check:


curl -i http://localhost:3000/health


### 4) Start Worker (separate terminal)


pnpm worker


---

## Environment Variables

Create `.env` from `.env.example`.

Required:

```env
PORT=3000
NODE_ENV=development
LOG_LEVEL=info

DATABASE_URL=postgresql://postgres:postgres@localhost:5432/esim
REDIS_URL=redis://localhost:6379

JWT_SECRET=supersecret
JWT_EXPIRES_IN=1h

WEBHOOK_SECRET=webhook-secret

# Base64-encoded 32-byte key
ACTIVATION_CODE_ENC_KEY=<base64-32-bytes>
```

Generate encryption key:


node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Optional (retry proof):


MOCK_PROVIDER_FAIL_ONCE=true
```

---

## Running Tests


pnpm test


Test coverage includes:

* Auth tests
* Order idempotency tests
* eSIM lifecycle tests
* One end-to-end integration test

---

## API Summary

### Authentication

**POST /auth/signup**


{ "email": "user@test.com", "password": "Password123!", "role": "CUSTOMER" }
```

**POST /auth/login**


{ "email": "user@test.com", "password": "Password123!" }
```

Returns:


{ "token": "jwt..." }
```

**GET /me**
Header: `Authorization: Bearer <token>`

---

### Plans

* `GET /plans` (public)
* `POST /plans` (ADMIN only)
* `PATCH /plans/:id` (ADMIN only)

---

### Orders

**POST /orders** (CUSTOMER auth)

Headers:

* `Authorization: Bearer <token>`
* `Idempotency-Key: <unique-key>`

Idempotent per `(user_id, idempotency_key)`.

* `GET /orders/:id` (owner or ADMIN only)
* `POST /orders/:id/pay` (simulated payment; enqueues provisioning job)

---

### Activation Details (Buyer Requirement)

* `GET /orders/:id/esim` (owner-only)
  Returns activation payload (decrypted) after provisioning.

---

## Async Provisioning

After payment:

* Order moves to `PAID/PROVISIONING`
* BullMQ job enqueued
* Worker:

  * Calls mock provider
  * Retries transient failures
  * Encrypts activation code
  * Inserts eSIM record
  * Updates order/eSIM state

Idempotency enforced by:

* Unique constraint on `esims.order_id`
* Queue `jobId` derived from `orderId`

---

## eSIM Lifecycle Webhook

**POST /webhooks/esim-events**

Headers:

* `X-Webhook-Secret: <WEBHOOK_SECRET>`

Body:

```json
{ "orderId": "...", "event": "INSTALLED" }
```

Valid transitions:

* `ISSUED → INSTALLED`
* `INSTALLED → ACTIVE`
* `ACTIVE → SUSPENDED | TERMINATED`
* `SUSPENDED → ACTIVE | TERMINATED`

Invalid transitions return `409`.
Invalid secret returns `401`.

---

## Security Decisions

* JWT authentication (route-level enforcement)
* Role-based access control (ADMIN-only plan writes)
* AES-256-GCM encryption for activation codes (encrypted at rest)
* Owner-only access to orders and activation details
* Idempotent order creation via idempotency key
* DB constraints to prevent duplicates
* Structured logging via Pino

---

## Execution Plan + Acceptance Playbook (Handoff)

Global Definition of Done:

* `pnpm test` passes on a clean DB
* Buyer can retrieve activation details via API (owner-only)
* Activation code is encrypted at rest (DB never stores plaintext)
* Provisioning is async, idempotent, and retries on failure (provable in logs)

One-line clean verification:


docker compose down -v
docker compose up -d
pnpm install
pnpm test


---

## Production Considerations (Future Work)

* OpenAPI spec
* Metrics (Prometheus)
* Rate limiting
* Audit logging
* Pagination
* Real payment gateway integration
