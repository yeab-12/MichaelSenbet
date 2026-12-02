# Deployment & Operations Runbook — Debre Mihret St. Michael Sunday School Platform

## 1. Architecture Summary
- **Frontend**: React + TypeScript + Vite SPA with PWA offline Mezmur caching (`dist/`).
- **Backend**: Node.js + Express REST API (`server.ts`, `/api/v1/*`) serving SPA assets on `PORT` (default `3000`).
- **Authoritative Database**: Cloud Firestore via Firebase Admin SDK (`projectId` & `firestoreDatabaseId` configured in `firebase-applet-config.json`).
  - **Fail-Closed Production Rule**: When `NODE_ENV=production`, the server validates all required environment variables at startup and **refuses to boot** if Cloud Firestore Admin SDK connectivity fails. Local JSON storage (`.data/runtime-store.json`) is strictly restricted to non-production local/dev sandboxes.
- **AI Learning Assistant**: Server-side `@google/genai` calls in `/api/v1/ai/*` using `GEMINI_API_KEY` (never shipped in the frontend bundle).
- **Transactional Email**: Resend HTTPS API (`RESEND_API_KEY` + `EMAIL_FROM`) with 3-attempt exponential backoff retry and verified provider message-ID confirmation.

---

## 2. Required Production Environment Variables
Set these in your Cloud Run / secret manager before booting `NODE_ENV=production`:

| Variable | Requirement | Notes |
| --- | --- | --- |
| `NODE_ENV` | **Required (`production`)** | Disables demo role switcher, enforces Secure cookies, enables fail-closed DB & env checks. |
| `SESSION_SIGNING_SECRET` | **Required (>= 32 chars)** | High-entropy random hex string (`openssl rand -hex 32`). Used for HMAC file URL signing. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | **Required** | Single-line JSON credentials for Firebase Admin SDK with `roles/datastore.user` & Firebase Auth verify permissions (or set `ALLOW_GCP_ADC_IN_PRODUCTION=true` on GCP Workload Identity). |
| `GEMINI_API_KEY` | **Required** | Server-side Google Gemini API key for Orthodox Learning Assistant. |
| `RESEND_API_KEY` | **Required** | Resend transactional email API key. |
| `EMAIL_FROM` | **Required** | Verified sender address, e.g. `St. Michael Sunday School <noreply@yourdomain.org>`. |
| `APP_URL` | **Required (`https://...`)** | Canonical HTTPS URL for password reset links, CORS origin checks, `robots.txt`, and `sitemap.xml`. |
| `ENABLE_DEMO_ROLE_SWITCHER` | Optional (`false`) | Must NOT be `true` in production; startup validation aborts if enabled in production. |

---

## 3. HTTPS / TLS & Proxy Requirements
- Run behind an HTTPS-terminating reverse proxy or Cloud Run ingress (`app.set('trust proxy', 1)` is configured).
- Ensure proxy forwards `X-Forwarded-Proto: https` so `Secure` HttpOnly cookies (`stmichael_sid`) and HSTS headers (`Strict-Transport-Security`) activate properly.
- Ensure `APP_URL` matches the public origin (and add any alternate domains to `ALLOWED_ORIGINS`) so strict CORS checks permit frontend requests while rejecting unauthorized cross-site origins (`403 CORS_ORIGIN_DENIED`).

---

## 4. File Storage Persistence (`.data/uploads`)
- Uploaded student avatars, course PDFs, and Mezmur MP3s are written to `.data/uploads` with MIME + magic-byte validation (`application/pdf`, PNG/JPEG/WEBP/GIF, MP3/M4A, MP4) and served via expiring HMAC-signed URLs (`/api/v1/files/:id`).
- In containerized deployments (e.g., Cloud Run), mount persistent shared storage (GCS FUSE / persistent volume) at `/app/.data/uploads` or sync media to Firebase Storage (`alemgena-saint-michael.firebasestorage.app`), because container local disk is ephemeral across revisions.

---

## 5. Firestore Rules, Indexes & Migration
- **Client Firestore Rules (`firestore.rules`)**: Client SDK writes are denied (`allow write: if false`); all mutations go through the authenticated Express REST API using Firebase Admin SDK.
- Deploy Firestore rules cleanly before production cutover:
  ```bash
  firebase deploy --only firestore:rules,firestore:indexes
  ```
- **Migrating Existing JSON / Backup Snapshots to Firestore**:
  1. Dry-run validation first (writes nothing):
     ```bash
     npx tsx scripts/migrate-to-firestore.ts .data/runtime-store.json --dry-run
     ```
  2. Execute migration with credentials loaded:
     ```bash
     FIREBASE_SERVICE_ACCOUNT_JSON='...' npx tsx scripts/migrate-to-firestore.ts path/to/backup.json
     ```

---

## 6. Build, Verification & Production Startup Commands
```bash
npm install
npm run lint         # Validates i18n key parity (am/om/en) and TypeScript (tsc --noEmit)
npm test             # Runs unit, RBAC matrix, security, email retry, and persistence tests
npm run test:e2e     # Runs Playwright headless E2E flows + axe-core WCAG accessibility checks
npm run build        # Builds production SPA + PWA bundle into dist/
NODE_ENV=production npm start
```

---

## 7. Backup, Recovery & Rollback Procedures
- **Routine & Pre-Release Backup**: Sign in as `SYSTEM_ADMIN` -> **Backup & Diagnostics** -> click **Download JSON Backup** (`GET /api/v1/admin/backup`), or automate authenticated backup fetches to encrypted off-site storage.
- **Disaster Recovery Restore**: Sign in as `SYSTEM_ADMIN` -> upload validated backup JSON and enter confirmation phrase `RESTORE_STMICHAEL_DATA` (`POST /api/v1/admin/restore`). Active user sessions are automatically purged during restore.
- **Monitoring**:
  - Unauthenticated liveness probe: `GET /api/v1/health` (minimal, secret-free).
  - Admin diagnostics: `GET /api/v1/admin/diagnostics` (`SYSTEM_ADMIN` only; inspects Firestore sync status, last error, email provider, Gemini key presence, and env validation counts).
  - Security & email failure audit trail: Review `EMAIL_DELIVERY_FAILED`, `PASSWORD_RESET_EMAIL_FAILED`, `ACCOUNT_LOCKED`, and `SENSITIVE_*` events in the System Admin **Audit Logs** console.
- **Deployment Rollback**: Redeploy the previous container revision (`gcloud run services update-traffic ... --to-revisions=...`) and, if schema/data changes occurred, restore the pre-release snapshot via `POST /api/v1/admin/restore` or `scripts/migrate-to-firestore.ts`.
