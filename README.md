# 🐾 Paw Prints API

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

**Where the values come from.** When started from the project root, the API loads `.env` if it exists. A variable that is already set in the environment (even to an empty value) wins over the one in `.env`. A missing `.env` is fine when the variables come from the environment, as they do in Docker. A `.env` that exists but can't be read (for example, no read permission) is not treated as missing: it stops startup with one `[Config]` line and exit code 1.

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

Neither suite needs a `.env` file, Google credentials or a database. The unit tests stub their dependencies. The e2e suite stubs the database and uses its own fixed, fake configuration from `test/setup-e2e-env.ts`, which overrides anything set in the shell or in `.env`, so it gives the same result on every machine.

## 📦 API Endpoints

All endpoints below require JWT authentication unless stated otherwise.

### ✅ Auth

- `POST /auth/google` — OAuth callback

- `GET /auth/profile` — Get current user

### 🐾 Pets

- `POST /pets` — Create a new pet

- `GET /pets` — Get all pets

- `GET /pets/:id` — Get a single pet

### 🖼️ Pet Images

- `POST /pet-images` — Upload image for a pet (first image becomes default)

### 🏥 Medical Records

- `POST /medical-records` — Create medical record for a pet

## 🔐 Authentication

This app uses Google OAuth to sign in users. JWT tokens are returned and must be sent with each request:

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
