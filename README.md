# 🐾 Paw Prints API

[![CI](https://github.com/RafaelZacca/paw-prints-api/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/RafaelZacca/paw-prints-api/actions/workflows/ci.yml)

A backend REST API built with **NestJS**, **Prisma**, and **PostgreSQL**, designed to support the Paw Prints mobile application — helping pet owners track their pets’ medical history and details with ease.

## 🧩 Features

- 🔐 JWT-based authentication via Google OAuth
- 🐶 Create and list pets (with support for multiple types and breeds)
- 📸 Pet images sent as base64 text and stored as sent, with default pet photo handling
- 🏥 Medical records module (vaccines, surgeries, checkups)
- 📦 Prisma ORM for clean database access
- ✅ Modular and extensible structure with DTOs, services, and controllers
- 🧪 Test-ready structure using Jest

## 📁 Project Structure

```bash
src/
├── auth/               # Authentication (Google + JWT)
├── generated/prisma/   # Prisma client, created by npm install / npx prisma generate (not committed)
├── pets/               # Pet-related endpoints
├── pet-images/         # Pet image uploads
├── medical-records/    # Medical record endpoints
├── shared/
│   ├── config/         # Environment loading and validation
│   ├── prisma/         # Prisma service
│   └── validation/     # Request validation and error format
├── users/              # User-related logic
└── main.ts             # App bootstrap
test/                   # End-to-end tests
```

## 🛠️ Setup

### 1. Clone the Repository

```bash
git clone https://github.com/RafaelZacca/paw-prints-api.git
cd paw-prints-api
```

### 2. Install Dependencies

```bash
npm install
```

`npm install` also generates the Prisma client into `src/generated/prisma`. After changing `prisma/schema.prisma` (or pulling a change to it), run `npx prisma generate` to regenerate it.

### 3. Configure Environment Variables

Copy the template to `.env` at the root of the project:

```bash
cp .env.example .env
```

`.env.example` documents every variable and ships working local development defaults: database credentials, a `localhost` `DATABASE_URL`, a local-only `JWT_SECRET`, and placeholder Google credentials. Never use these defaults in production.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Prisma. |
| `JWT_SECRET` | Yes | Secret used to sign and verify the API's JWTs. |
| `GOOGLE_CLIENT_ID` | Yes | Google OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` | Yes | Google OAuth client secret. |
| `API_URL` | Yes | Public base URL of the API. The Google callback is `${API_URL}/auth/google/callback`. |
| `WEB_REDIRECT_URL` | When `PLATFORM` is `web` | Where a web login lands: `${WEB_REDIRECT_URL}/auth/callback?token=…`. Required when web is the default platform; otherwise optional, and web sign-in returns 400 without it. |
| `MOBILE_REDIRECT_URL` | When `PLATFORM` is `mobile` | Deep-link scheme for a mobile login: `${MOBILE_REDIRECT_URL}://callback?token=…`. Required when mobile is the default platform; otherwise optional, and mobile sign-in returns 400 without it. |
| `PLATFORM` | No (default `web`) | `web` or `mobile`. The default platform, used when a sign-in request does not name one (see [Authentication](#-authentication)), and the one whose redirect variable is required. Any other value is rejected. |
| `PORT` | No (default `3000`) | Port the API listens on. |

`POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` and `POSTGRES_PORT` are used by Docker Compose only.

**Where the values come from.** The API reads only the `.env` in the directory it is started from (the project root, when you follow these steps), and loads it if it exists. Starting it from another directory does not pick up the project's `.env`. A variable that is already set in the environment (even to an empty value) wins over the one in `.env`. A missing `.env` is fine when the variables come from the environment, as they do in Docker. A `.env` that exists but can't be read (for example, no read permission) is not treated as missing: it stops startup with one `[Config]` line and exit code 1. The Prisma CLI commands below (`migrate`, `generate`, `studio`) read `DATABASE_URL` from the `.env` in the project root on their own.

**Fail fast.** The API checks its configuration before it starts. An unset, empty or whitespace-only required variable, or an unknown `PLATFORM`, stops the process with exit code 1 and one message that names every problem, never their values:

```text
ERROR [Config] Invalid configuration: missing required environment variables: JWT_SECRET, GOOGLE_CLIENT_ID; PLATFORM must be one of: web, mobile
```

### 4. Run Prisma Migrations

```bash
npx prisma migrate dev
```

To view the DB schema:

```bash
npx prisma studio
```

## 🐳 Run with Docker

Run the API and a migrated PostgreSQL database with one command. You don't need Node or Postgres on your machine.

### Prerequisites

- Docker Desktop (or another engine, such as Colima) with Docker Compose v2
- git

### Start the stack

```bash
cp .env.example .env
docker compose up -d --build
```

The `.env.example` values are local development defaults, so the copy works unedited. Never use them in production.

Compose starts three services in order:

1. `db`: PostgreSQL 17, with its data in the named volume `pgdata`.
2. `migrate`: a one-shot container that runs `prisma migrate deploy` once the database is healthy, then exits with code 0.
3. `api`: the production build of the API, started only after the migrations succeed.

The API is available at http://localhost:3000:

```bash
curl http://localhost:3000/
# Hello World!
```

### Status and logs

```bash
docker compose ps -a            # db and api "healthy", migrate "Exited (0)"
docker compose logs -f api      # follow the API logs
docker compose logs migrate     # see which migrations were applied
```

### Stop and reset

```bash
docker compose down     # stop the stack; the data stays in the pgdata volume
docker compose down -v  # stop the stack and delete the data (fresh database on the next up)
```

Postgres creates its user and database only on an empty volume. If you change `POSTGRES_USER`, `POSTGRES_PASSWORD` or `POSTGRES_DB` after the first start, run `docker compose down -v` before the next `up`. Keep `POSTGRES_PASSWORD` free of URL special characters (`@`, `:`, `/`, `#`), because it is placed in the database URL as-is.

### Port clashes

The API uses host port 3000 and Postgres uses host port 5432. Postgres is published on `127.0.0.1` only, so the well-known local credentials are never reachable from your network. The API listens on all interfaces on purpose, so the mobile app on a phone or emulator on the same network can reach it. If 5432 is already taken (for example by a local Postgres), set `POSTGRES_PORT` in `.env` to a free port, and change the port in `DATABASE_URL` to match if you also run the API on the host. Inside Compose, the containers always reach the database at `db:5432`.

### Google sign-in

The API starts with the placeholder Google values, and every route other than Google sign-in works with them. To complete a real Google login, set real `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` values in `.env`, and register `${API_URL}/auth/google/callback` (by default `http://localhost:3000/auth/google/callback`) as an authorized redirect URI in Google Cloud Console.

### Develop on the host against the Compose database

```bash
nvm use                   # reads .nvmrc (Node 22)
docker compose stop api   # free port 3000 if the api container is running
docker compose up -d db   # start only the database
```

Then follow the setup steps above (`npm install`, `npx prisma migrate dev`) and run `npm run start:dev`. The `DATABASE_URL` in `.env.example` already points at `localhost`.

## 🔥 Running the App

```bash
npm run start:dev
```

The server runs by default at http://localhost:3000.

## 🧪 Running Tests

```bash
npm test             # unit tests
npm run test:e2e     # end-to-end tests (HTTP requests against the Nest app)
```

Neither suite needs a `.env` file, Google credentials or a database. The unit tests stub their dependencies. The e2e suite stubs the database and uses its own fixed, fake configuration from `test/setup-e2e-env.ts`, which overrides anything set in the shell or in `.env`, so it gives the same result on every machine. A `.env` in the project root, whatever it contains, does not change the result of either suite.

CI runs lint (check only), the unit tests with coverage, the build, the e2e tests and a Docker image build on every pull request into `main` and on every push to `main`. To run the same lint gate locally, without fixing anything, use `npx eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0`.

On a pull request, CI also checks out the base branch in the same run, measures its unit-test coverage with the same jest command, and fails if line, statement, branch or function coverage drops by more than 0.1 percentage points ([`.github/scripts/coverage-compare.js`](.github/scripts/coverage-compare.js)). On `main` it only prints the four numbers. Every source file in `src/` counts, including files no unit test imports (at 0%), so a new file without tests lowers the numbers.

## 📦 API Endpoints

Routes have no path prefix and no version. CORS allows any origin, and JSON and urlencoded bodies are accepted up to 10 MB. Routes marked JWT need `Authorization: Bearer <token>` (see [Authentication](#-authentication)). The errors every route shares are described once, in [Errors](#-errors).

| Method | Path | Auth | Success |
|---|---|---|---|
| `GET` | `/` | None | `200`, text `Hello World!` |
| `GET` | `/auth/google` | None | `302` to Google |
| `GET` | `/auth/google/callback` | None (signed `state`) | `302` to the client app with the token |
| `GET` | `/users/me` | JWT | `200`, the caller's profile |
| `POST` | `/pets` | JWT | `201`, the new pet |
| `GET` | `/pets` | JWT | `200`, the caller's pets |
| `GET` | `/pets/:id` | JWT | `200`, one of the caller's pets |
| `POST` | `/pet-images` | JWT | `201`, the new image |
| `POST` | `/medical-records` | JWT | `201`, the new record |

There are no update or delete routes. `GET /` is the default Nest route, kept because the Docker healthcheck calls it.

### ✅ Auth

Sign-in is Google OAuth in two steps. Why the state is signed and how a client uses the nonce are explained in [Authentication](#-authentication).

**`GET /auth/google`** starts the sign-in. Query parameters:

| Parameter | Required | Rule |
|---|---|---|
| `state` | No | `web` or `mobile`, exactly (lower case). Without it, `PLATFORM` is used. |
| `nonce` | No | 22 to 128 characters from `A-Z a-z 0-9 - _`. |

It answers `302` to Google's consent page. The `state` Google receives is the API's own signed value (valid for 10 minutes), never the client's. Errors, all `400` with the body `{"message":"…","error":"Bad Request","statusCode":400}`:

- `state must be one of: web, mobile`: unknown, empty or repeated `state`.
- `nonce must be 22 to 128 characters from A-Z, a-z, 0-9, - and _`
- `Sign-in for <platform> is not configured`: that platform's redirect variable is unset.

**`GET /auth/google/callback`** is where Google redirects the user's browser at the end of sign-in; clients don't call it directly. Query: `state` (required, the value the API signed), and `code` (exactly one non-empty value) or Google's `error`. It answers `302` to `${WEB_REDIRECT_URL}/auth/callback?token=<jwt>` or `${MOBILE_REDIRECT_URL}://callback?token=<jwt>`, with `&nonce=<nonce>` added when the sign-in started with one. The token is a JWT valid for 30 days. Errors:

- `400` `Invalid or expired sign-in state`
- `400` `Sign-in callback has no authorization code`: missing, empty or repeated `code`, and no `error`.
- `400` `Sign-in for <platform> is not configured`
- `401` `Google sign-in failed`: Google refused the code, sent an `error` other than `access_denied`, or the profile request failed or returned no email address. The body has `"error":"Unauthorized"`.
- `401` with the body `{"message":"Unauthorized","statusCode":401}`: Google sent `error=access_denied`, for example because the user cancelled the sign-in.

### 👤 Users

**`GET /users/me`** (JWT) answers `200` with exactly these keys: `id` (integer), `name` (string), `email` (string), `image` (picture URL or `null`), `createdAt` (ISO 8601 date-time string) and `petQuantity` (number of the caller's pets). Nothing else is sent: no Google account id and no pet rows.

`name` and `image` come from the Google account and are updated at every sign-in; the email is kept from the first one. `name` is the given and family name (each trimmed, missing parts left out), or Google's display name when both are missing, or the part of the email before `@`, or the full email when that part is empty. `image` is `null` when the Google account has no picture.

```json
{
  "id": 1,
  "name": "Ana Souza",
  "email": "ana@example.com",
  "image": "https://lh3.googleusercontent.com/a/example",
  "createdAt": "2026-01-15T12:00:00.000Z",
  "petQuantity": 2
}
```

### 🐾 Pets

**`POST /pets`** (JWT) creates a pet for the caller. Every field is a required string:

| Field | Rule |
|---|---|
| `name` | Text |
| `description` | Text |
| `type` | One of `DOG, CAT, BIRD, REPTILE, FISH, RODENT, HORSE, COW, SHEEP, GOAT, PIG`, in any letter case; stored upper-case |
| `breed` | Text |
| `birthDate` | Calendar date `YYYY-MM-DD` (`2021-04-10`), years 0001 to 9999. A date-time (`2021-04-10T08:30:00`, with or without `Z` or an offset) is still accepted for older clients: only the date as written is kept (`2021-04-10`), with no time-zone conversion. Returned as `YYYY-MM-DD`. |
| `gender` | `MALE` or `FEMALE`, in any letter case; stored upper-case |
| `location` | Text |

The owner is the caller, taken from the token. Other keys in the body, such as `userId`, are ignored. It answers `201` with the pet: `id, userId, name, type, breed, birthDate, gender, location, description, createdAt, updatedAt`.

**`GET /pets`** (JWT) answers `200` with an array of the caller's pets only, each with its `images` and `medicalRecords` arrays, or `[]` when there are none.

**`GET /pets/:id`** (JWT) takes an integer `:id` from 1 to 2147483647 and answers `200` with the pet, its `images` and its `medicalRecords`. A pet that does not exist and a pet that belongs to someone else both get `404` `Pet not found` (see [Errors](#-errors)). An invalid `:id` gets `400` `Validation failed (numeric string is expected)` or `400` `Validation failed (id must be between 1 and 2147483647)`.

Example response, with `imageBase64` shortened:

```json
{
  "id": 7,
  "userId": 1,
  "name": "Luna",
  "type": "DOG",
  "breed": "Beagle",
  "birthDate": "2021-04-10",
  "gender": "FEMALE",
  "location": "Montevideo",
  "description": "Loves the beach",
  "createdAt": "2026-01-15T12:05:00.000Z",
  "updatedAt": "2026-01-15T12:05:00.000Z",
  "images": [
    { "id": 3, "petId": 7, "imageBase64": "iVBORw0KGgo", "isDefault": true, "createdAt": "2026-01-15T12:06:00.000Z" }
  ],
  "medicalRecords": [
    {
      "id": 2,
      "petId": 7,
      "title": "Rabies shot",
      "type": "VACCINE",
      "description": "Yearly booster",
      "imageBase64": null,
      "date": "2026-01-10",
      "nextDueDate": "2027-01-10",
      "createdAt": "2026-01-15T12:07:00.000Z"
    }
  ]
}
```

### 🖼️ Pet Images

**`POST /pet-images`** (JWT) adds an image to one of the caller's pets. Body:

| Field | Rule |
|---|---|
| `petId` | Required integer from 1 to 2147483647 |
| `imageBase64` | Required, non-empty string. Stored as sent; it is not checked to be base64. |

A pet that is missing or belongs to someone else gets `404` `Pet not found`. It answers `201` with the image: `id, petId, imageBase64, isDefault, createdAt`. The pet's first image gets `isDefault: true`, later ones `false`. Other errors: see [Errors](#-errors).

### 🏥 Medical Records

**`POST /medical-records`** (JWT) adds a record to one of the caller's pets. Body:

| Field | Rule |
|---|---|
| `petId` | Required integer from 1 to 2147483647 |
| `title` | Required string |
| `type` | Required, `VACCINE`, `CHECKUP` or `SURGERY`, in any letter case; stored upper-case |
| `description` | Required string |
| `imageBase64` | Optional string; an empty string is accepted |
| `date` | Required calendar date, as for `birthDate`; returned as `YYYY-MM-DD` |
| `nextDueDate` | Optional calendar date, as for `date` (`YYYY-MM-DD`, a date-time keeps only the date as written); not before `date` (the same day is accepted). Omit it or send `null` when there is none; an empty string is rejected. Returned as `YYYY-MM-DD`, or `null` when not set. It cannot be changed after the record is created. |

A pet that is missing or belongs to someone else gets `404` `Pet not found`. It answers `201` with the record: `id, petId, title, type, description, imageBase64, date, nextDueDate, createdAt`. `imageBase64` is `null` when it was not sent. `nextDueDate` is `null` when it was not sent. Other errors: see [Errors](#-errors).

### 🚫 Errors

**Validation (`400`).** An invalid body gets one `400` that lists one violation per invalid field, in the order the fields are listed above, separated by a semicolon and a space. For each field only the first failed rule is reported: presence, then type, then characters, then the value rule (range, enum or date), and last a rule that compares two fields, checked only when both are valid. For example, `POST /medical-records` with `{"petId":"1","type":"XRAY"}` gets:

```json
{"message":"Validation failed (petId must be an integer; title is required; type must be one of: VACCINE, CHECKUP, SURGERY; description is required; date is required)","error":"Bad Request","statusCode":400}
```

The messages are `<field> is required`, `<field> must be a string`, `<field> must be an integer`, `<field> must be between 1 and 2147483647`, `<field> contains invalid characters` (a NUL character or an unpaired surrogate), `<field> must be one of: …`, `<field> must be an ISO 8601 date` and `<field> must not be before <other field>` (as in `nextDueDate must not be before date`). Errors on the `:id` path parameter use the same `Validation failed (…)` format. Unknown body keys are ignored, not rejected. Values are not converted, so `"1"` is not an integer.

**Not signed in (`401`).** A JWT route answers `{"message":"Unauthorized","statusCode":401}` when:

- the `Authorization` header is missing or is not `Bearer <token>` (the scheme is accepted in any letter case);
- the signature does not match `JWT_SECRET`, or the token has expired (tokens last 30 days);
- the token has no integer `userId` from 1 to 2147483647, or no string `email`;
- the account no longer exists or its email changed (see the account check in [Authentication](#-authentication)).

The token is checked before the body, so a request without a valid token gets `401` even when its body is invalid.

**Not found (`404`).** `{"message":"Pet not found","error":"Not Found","statusCode":404}` when a pet id in the path or in the body does not exist or belongs to another user. The two cases get the same answer on purpose, so pet ids can't be probed.

**Too large (`413`).** A body over 10 MB is refused with `413`.

## 🔐 Authentication

This app uses Google OAuth to sign in users. Sign-in ends with a redirect to the client app that carries the JWT in the `token` query parameter (see the [Auth](#-auth) endpoints). The token is valid for 30 days and must be sent on every JWT route:

```bash
Authorization: Bearer <your_token>
```

**Account check.** On every authenticated request the API also checks that the token's account still exists with the same email. A token for a deleted account, or for an id that now belongs to someone else (for example after `docker compose down -v`), gets `401` like an invalid token, and the client has to sign in again. If that check cannot reach the database, the answer is a `5xx`, not `401`.

**Google sign-in.** A client starts sign-in with `GET /auth/google?state=web` or `GET /auth/google?state=mobile`, so one API serves both clients. Without `state`, the default `PLATFORM` is used. Any other value (for example a URL, `MOBILE`, an empty or repeated `state`) is rejected with `400` and no redirect.

The API never forwards the client's value. It sends Google its own `state`: a JWT signed with `JWT_SECRET` that names the platform and expires after 10 minutes. On `GET /auth/google/callback` the API checks that state before it exchanges the code with Google, then redirects only to the configured URL for that platform (`WEB_REDIRECT_URL` or `MOBILE_REDIRECT_URL`). A missing, forged or expired state gets `400` and no token. If Google refuses the sign-in (for example an invalid or expired code), the callback returns `401` without a token.

**Sign-in nonce (optional).** A client may add `nonce=<value>` to `GET /auth/google`: 22 to 128 characters from `A–Z a–z 0–9 - _`, random (at least 16 random bytes, base64url) and new for every sign-in. The API keeps it inside the signed state and adds it to the final redirect: `<MOBILE_REDIRECT_URL>://callback?token=…&nonce=…` or `<WEB_REDIRECT_URL>/auth/callback?token=…&nonce=…`. The client must store the nonce before leaving and accept the token only if the returned nonce matches the one it stored and has not been used yet. That check is what stops someone from signing a user in to another account with a callback link that user did not start. Without `nonce`, the redirect is unchanged. A malformed `nonce` (empty, repeated, wrong length or other characters) gets `400` and no redirect.

**Callback without a code.** A callback with a valid state but no authorization code (missing, empty or repeated `code`) gets `400` and is not sent back to Google. A callback where Google reports an error still gets `401`.

## 🧑‍💻 Author

Developed by Rafael Francisco Zacca Romano

## 🐾 License

MIT
