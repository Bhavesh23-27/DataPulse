# DataPulse — AI-Powered Business Intelligence & Data Analytics Platform

**Tagline:** *Your Data. Your Questions. Intelligent Answers.*

DataPulse is a full-stack, multi-tenant AI analytics and business intelligence SaaS platform. Organizations can sign up or sign in, import CSV/JSON datasets, automatically profile and understand their data, receive schema-driven interactive dashboards, ask natural-language analytical questions, uncover statistical anomalies and insights, and export executive reports as PDF, Markdown, CSV, or JSON.

## Core capabilities

- **AI Data Understanding & Profiling (`GET /api/datasets/:id/profile`)**:
  - Automatically detects column data types and semantic roles (`currency_metric`, `quantity_metric`, `date_dimension`, `category_dimension`, `geography_dimension`, `entity_dimension`, `boolean_flag`).
  - Computes dataset health scores (`0–100`), cell completeness %, missing counts, duplicate record counts, medians, standard deviations, and outlier counts.
  - Generates a plain-English narrative explanation of each dataset plus schema-aware suggested questions.
- **AI Data Analyst (`POST /api/datasets/:id/ask`)**:
  - Conversational natural-language analytics interface supporting questions like *"Which product generated the highest revenue?"*, *"What was the total revenue in March?"*, *"Which city performed best?"*, *"Compare January and February sales."*, *"What are the top five products?"*, and *"Identify unusual changes in revenue."*
  - **Safe Architecture**: Never executes raw LLM-generated SQL. Translates questions into a strict JSON Analytics Plan validated against the dataset's authorized `dataset_columns` whitelist, executes calculations against PostgreSQL `dataset_records`, and returns verified numbers, supporting Recharts charts, evidence tables, and a transparent read-only query preview.
  - Supports optional external LLM enrichment via `GEMINI_API_KEY` or `OPENAI_API_KEY`, falling back cleanly to the built-in deterministic verified analytics engine when no external LLM key is configured.
- **Automatic Dashboard Generation & Customization**:
  - Dynamically maps any dataset schema to KPIs, daily/monthly aggregated time-series trends, category/region breakdowns, and ranked top-performer tables using Recharts (`Line`, `Area`, `Bar`, `Donut`).
  - Includes a Quick Ask AI bar and per-dataset widget customization persisted in `localStorage`.
- **Intelligent Business Insights & Anomaly Detection (`GET /api/datasets/:id/insights`)**:
  - Detects significant period-over-period increases/decreases, time-series spikes/drops (z-score), record-level outliers (IQR & z-score), top/low performers, and concentration risks.
  - Explicitly separates `Statistically detected` findings from `Suggested investigation` follow-up areas.
- **AI Executive Report Generator & PDF Export (`GET /api/datasets/:id/ai-report`)**:
  - Generates a printable executive report containing Executive Summary, KPIs, Recharts Visualizations, Key Findings, Trends & Anomalies, and Suggested Investigation Areas.
  - Supports **Export PDF** (`@media print` executive layout), **Export Markdown (`.md`)**, plus saved **CSV/JSON** snapshot exports.
- **Authentication, Multi-Tenancy & Data Management**:
  - Log In (`POST /api/auth/login`), Sign Up (`POST /api/auth/register`), optional Google Sign-In (`POST /api/auth/google`), and role-based isolation (`admin`, `analyst`, `viewer`).
  - Dataset CRUD, inline column management & renaming, paginated record browser, server-backed pre-import CSV/JSON validation & preview, duplicate skipping, Data Sources (with live HTTP reachability testing for `rest_api`), Smart Alerts (import-time & on-demand evaluation with trigger history), Users, and Audit Logs.
- **Aurora Light & Dark UI**: Responsive workspace and split-screen auth UI with theme persistence (`datapulse-theme` in `localStorage`).

## Technology stack

- **Frontend:** React 19, Vite 8, Axios, Recharts 3, Lucide React
- **Backend:** Node.js, Express 5, PostgreSQL (`pg`), JSON Web Tokens (`jsonwebtoken`), `bcrypt`, `multer`, `csv-parse`
- **Testing & Linting:** Node.js built-in test runner (`node --test`), `oxlint`
- **CI:** GitHub Actions (backend syntax checks + unit tests, frontend production build)

## Repository structure

```text
DataPulse/
├── backend/
│   ├── scripts/seedAdmin.js
│   ├── src/
│   │   ├── controllers/      # auth, dataset, column, record, import, analytics, ai, workspace, user, org
│   │   ├── middleware/       # authMiddleware, roleMiddleware, auditMiddleware, uploadMiddleware
│   │   ├── routes/           # Express 5 REST route definitions
│   │   ├── services/         # analyticsService, profilingService, aiAnalystService, insightsService, aiReportService, llmClient, csvImportService, alertService
│   │   ├── db.js             # PostgreSQL connection pool
│   │   └── server.js         # Express entry point
│   ├── test/
│   │   ├── dataValidation.test.js
│   │   └── aiAnalytics.test.js
│   └── .env.example
├── database/
│   ├── schema.sql
│   └── migrations/002_workspace_features.sql
└── frontend/
    ├── public/
    └── src/
        ├── App.jsx
        ├── AuthPage.jsx
        ├── AiAnalystPage.jsx
        ├── AiReportPage.jsx
        ├── DashboardExperience.jsx
        ├── AnalyticsPage.jsx
        ├── DatasetsPage.jsx
        ├── DatasetColumnsManager.jsx
        ├── DatasetRecordsModal.jsx
        ├── ImportModal.jsx
        ├── WorkspacePages.jsx
        ├── DynamicChart.jsx
        ├── analyticsHelpers.js
        ├── api.js
        └── product-experience.css
```

## Prerequisites

- Node.js 22.12+ recommended
- npm
- PostgreSQL 14+

## Local setup

### 1. Create the database

```bash
createdb datapulse
psql -d datapulse -f database/schema.sql
psql -d datapulse -f database/migrations/002_workspace_features.sql
```

### 2. Configure and start the backend

```bash
cd backend
npm ci
```

Copy `backend/.env.example` to `backend/.env` and configure your PostgreSQL credentials and a unique `JWT_SECRET` (32+ random characters):

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=datapulse
DB_USER=postgres
DB_PASSWORD=your_postgres_password
JWT_SECRET=replace_with_a_long_random_secret_at_least_32_characters
PORT=3000
CORS_ORIGIN=http://localhost:5173
# Optional: enable Google Sign-In
# GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
# Optional: enable external LLM narration/NLU (otherwise uses built-in verified analytics engine)
# GEMINI_API_KEY=your_gemini_api_key
# OPENAI_API_KEY=your_openai_api_key
```

Optionally seed an initial administrator (or create a workspace via Sign Up in the UI):

```bash
npm run seed:admin
npm run dev
```

The API listens on `http://localhost:3000` (health check: `GET /health`).

### 3. Configure and start the frontend

```bash
cd frontend
npm ci
```

Copy `frontend/.env.example` to `frontend/.env.local`:

```env
VITE_API_BASE_URL=/api
VITE_API_PROXY_TARGET=http://localhost:3000
# Optional: must match backend GOOGLE_CLIENT_ID
# VITE_GOOGLE_CLIENT_ID=your_google_oauth_client_id.apps.googleusercontent.com
```

Start Vite:

```bash
npm run dev
```

Open `http://localhost:5173` to log in or sign up.

## API overview

All `/api/*` endpoints except `/api/auth/login`, `/api/auth/register`, `/api/auth/google`, and `/api/auth/providers` require a `Bearer` token.

| Area | Routes |
|---|---|
| Authentication | `GET /api/auth/providers`, `POST /api/auth/login`, `POST /api/auth/register`, `POST /api/auth/google`, `GET /api/auth/me` |
| Datasets | `GET / POST /api/datasets`, `GET / PUT / DELETE /api/datasets/:id` |
| Columns | `GET / POST /api/datasets/:id/columns`, `PUT /api/datasets/:id/columns/:columnId` |
| Records | `GET / POST /api/datasets/:id/records`, `GET / PUT / DELETE /api/datasets/:id/records/:recordId` |
| Import | `POST /api/datasets/:id/import/preview`, `POST /api/datasets/:id/import` (`file`, optional `skip_duplicates=true`) |
| Analytics | `GET /api/datasets/:id/summary`, `dashboard`, `distribution/:columnName`, `trend/:dateColumn/:valueColumn` |
| AI Platform | `GET /api/ai/status`, `GET /api/datasets/:id/profile`, `GET /api/datasets/:id/insights`, `GET /api/datasets/:id/ai-report`, `POST /api/datasets/:id/ask` |
| Data sources | `GET / POST /api/workspace/sources`, `PATCH / DELETE /api/workspace/sources/:id`, `POST /api/workspace/sources/:id/test` |
| Alerts | `GET / POST /api/workspace/alerts`, `PATCH / DELETE /api/workspace/alerts/:id`, `POST /api/workspace/alerts/:id/evaluate`, `GET /api/workspace/alerts/:id/events` |
| Reports | `GET / POST /api/workspace/reports`, `DELETE /api/workspace/reports/:id`, `GET /api/workspace/reports/:id/preview`, `GET /api/workspace/reports/:id/generate` |
| Users & Audit | `GET / POST /api/users`, `GET /api/workspace/users`, `GET /api/workspace/audit-logs` |

## Testing & verification

Backend:

```bash
cd backend
npm run check
npm test
```

Frontend:

```bash
cd frontend
npm run lint
npm run build
```

## Known limitations

- **External LLM Integration**: When `GEMINI_API_KEY` or `OPENAI_API_KEY` is not set in `backend/.env`, DataPulse operates in `verified_engine` mode using deterministic natural-language plan parsing and verified PostgreSQL statistical computation (no fabricated statistics).
- **Data Sources**: `rest_api` sources perform real HTTP reachability checks (`GET`). `postgresql`, `mysql`, `csv`, `json`, and `other` entries store connection metadata only; live external SQL database connectors are not executed by the server.
- **Saved Report Schedules**: Frequency (`manual`, `daily`, `weekly`, `monthly`) is stored as metadata; background email/cron scheduling is not configured.
- **Google Sign-In**: Requires configuring a valid Google OAuth 2.0 Web Client ID (`GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`).
