# 🐾 Paw Prints API

A backend REST API built with **NestJS**, **Prisma**, and **PostgreSQL**, designed to support the Paw Prints mobile application — helping pet owners track their pets’ medical history and details with ease.

## 🧩 Features

- 🔐 JWT-based authentication via Google OAuth
- 🐶 CRUD operations for pets (with support for multiple types and breeds)
- 📸 Image support (base64-encoded), with default pet photo handling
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
├── shared/             # Shared like prisma service, etc.
├── users/              # User-related logic
└── main.ts             # App bootstrap
```

## 🛠️ Setup

### 1. Clone the Repository

```bash
git clone https://github.com/your-username/paw-prints-backend.git
cd paw-prints-backend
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

`.env.example` documents every variable and ships working local development defaults: database credentials, a `localhost` `DATABASE_URL`, a local-only `JWT_SECRET`, and placeholder Google credentials. Set `PLATFORM` to `mobile` or `web` to choose where the Google login redirects. Never use these defaults in production.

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
npm run test
```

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

## 🧑‍💻 Author

Developed by Rafael Francisco Zacca Romano

## 🐾 License

MIT
