# DataPulse

DataPulse is a full-stack, multi-tenant data analytics workspace. It lets authenticated organization members manage datasets, import structured files, explore analytics and administer workspace rules.

## Current implementation

- JWT authentication and role-based access (admin, analyst, viewer)
- Organization-scoped dataset, column and record APIs
- CSV and JSON import with schema/type validation and transactional inserts
- Analytics summaries, distributions and date-based trends
- Workspace data-source registry (connection metadata)
- Numeric threshold alerts evaluated against newly imported records, with trigger history
- Report definitions with on-demand JSON and CSV exports
- Audit history for dataset, column, record, import and user mutations
- Responsive React dashboard with workspace pages
- PostgreSQL schema migrations and backend validation tests

## Technology

- **Frontend:** React 19, Vite, Axios, Recharts, Lucide
- **Backend:** Node.js, Express 5, PostgreSQL, pg, JWT, bcrypt, Multer, csv-parse
- **Testing:** Node.js built-in test runner
- **CI:** GitHub Actions (backend validation tests and frontend production build)

## Repository layout

```text
DataPulse/
├── backend/
│   ├── scripts/seedAdmin.js
│   ├── src/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   └── services/
│   ├── test/
│   └── .env.example
├── database/
│   ├── schema.sql
│   └── migrations/
│       └── 002_workspace_features.sql
└── frontend/
    ├── public/
    └── src/
```

## Requirements

- Node.js 22.12+ recommended
- npm
- PostgreSQL 14+

## Local setup

### 1. Create the database

Create a PostgreSQL database named datapulse, then run the base schema and workspace migration in order:

```bash
createdb datapulse
psql -d datapulse -f database/schema.sql
psql -d datapulse -f database/migrations/002_workspace_features.sql
```

If you use pgAdmin, create the database and execute those two SQL files in the same order.

### 2. Configure and start the backend

```bash
cd backend
npm ci
```

Copy .env.example to .env and set your PostgreSQL credentials, a unique long JWT_SECRET (at least 32 random characters), and your local frontend origin:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=datapulse
DB_USER=postgres
DB_PASSWORD=your_postgres_password
JWT_SECRET=replace_with_a_long_random_secret_at_least_32_characters
PORT=3000
CORS_ORIGIN=http://localhost:5173
```

Create the first administrator using credentials that exist only in your local environment:

```env
ADMIN_NAME=Workspace Admin
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=use_a_unique_password_at_least_12_characters
ORGANIZATION_NAME=My Workspace
```

Then run:

```bash
npm run seed:admin
npm run dev
```

The API is available at http://localhost:3000; /health is a health-check endpoint. The seed command creates one organization and its administrator. It refuses to overwrite an existing account.

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm ci
```

Copy .env.example to .env.local. The defaults proxy /api to http://localhost:3000:

```env
VITE_API_BASE_URL=/api
VITE_API_PROXY_TARGET=http://localhost:3000
```

Start Vite:

```bash
npm run dev
```

Open http://localhost:5173 and sign in with the administrator credentials created above.

## Validation

From the backend directory:

```bash
npm test
npm run check
```

From the frontend directory:

```bash
npm run build
```

GitHub Actions runs backend tests/syntax checks and the frontend production build on pushes and pull requests.

## API overview

All endpoints under /api except POST /api/auth/login require a bearer token.

| Area | Routes |
|---|---|
| Authentication | POST /api/auth/login, GET /api/auth/me |
| Datasets | /api/datasets |
| Columns | /api/datasets/:id/columns |
| Records | /api/datasets/:id/records |
| Import | POST /api/datasets/:id/import (multipart field: file) |
| Analytics | /api/datasets/:id/summary, dashboard, distribution/:columnName, trend/:dateColumn/:valueColumn |
| Data sources | /api/workspace/sources |
| Alerts | /api/workspace/alerts, /api/workspace/alerts/:id/events |
| Reports | /api/workspace/reports, /api/workspace/reports/:id/generate |
| Users | /api/users, /api/workspace/users |
| Audit | /api/workspace/audit-logs |

### Role model

- **Admin:** manage workspace users and all datasets/workspace configuration.
- **Analyst:** create and manage datasets, sources, alerts and reports; view audit history.
- **Viewer:** read datasets and analytics.

Every dataset and workspace query is scoped to the organization from the verified JWT.

## Important scope notes

- Data Sources currently stores connection metadata; live database/API connector execution is not included yet.
- Alert rules evaluate numeric column values when records are imported. This version does not run a continuous background watcher for external data changes.
- Reports can be generated and downloaded on demand as JSON or CSV. The frequency field is stored as report metadata; a background scheduler and email delivery are not configured yet.
- Configure HTTPS, a strong secret manager, production CORS origins, database backups and deployment-specific environment variables before exposing an instance publicly.

## Security

Never commit .env, real passwords, JWT secrets or production connection strings. Use a different long random JWT secret per environment. Keep PostgreSQL credentials private and restrict production database/network access.
