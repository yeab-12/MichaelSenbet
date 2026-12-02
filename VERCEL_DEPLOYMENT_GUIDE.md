# Manual Vercel Deployment Guide — Alemgena Debre Mihret St. Michael Sunday School Platform

This guide covers manual deployment from GitHub to **Vercel** using only the free default `*.vercel.app` domain — **without** requiring a custom domain, DNS records, or Resend domain verification.

---

## Architecture Summary

The repository deploys as a **single unified Vercel project**:
- **Frontend SPA**: Built with Vite (`npm run build`) into `dist/` — includes Amharic (`am`), Afaan Oromoo (`om`), and English (`en`) UI, Service Worker/PWA offline support, and client Google Sign-In (`firebase-applet-config.json`).
- **Backend API**: Express REST API (`/api/v1/*`, `/robots.txt`, `/sitemap.xml`) sourced in `server/vercelHandler.ts`, bundled into pure Node.js ESM `api/index.mjs` during `npm run build`, and routed via `vercel.json`.
- **Same-Origin HTTPS Cookies**: Because both the React frontend and `/api/v1/*` run on your `https://<project>.vercel.app` origin, `HttpOnly`, `SameSite=Lax`, `Secure` session cookies (`stmichael_sid`) and CSRF tokens (`stmichael_csrf`) work natively across browsers without third-party cookie blocking.
- **Persistent Production Database**: Cloud Firestore (project `alemgena-saint-michael`, database `(default)`) accessed exclusively from server routes via Firebase Admin SDK.

---

## 1. Push the Existing Project to GitHub

Before pushing, confirm that no local secret files or development data snapshots are staged:

1. Verify `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `.data/`, `node_modules/`, and `dist/`.
2. Run in your project root:
   ```bash
   git status
   ```
   Confirm `.env` and `.data/runtime-store.json` do **not** appear in `git status`.
3. Stage, commit, and push your branch to GitHub:
   ```bash
   git add .
   git commit -m "Prepare Alemgena St. Michael Sunday School platform for Vercel deployment"
   git push origin main
   ```
   *(Replace `main` with your repository's default branch if different.)*

---

## 2. Import the Repository into Vercel

1. Sign in to [Vercel](https://vercel.com/) with your GitHub account.
2. Click **Add New… → Project**.
3. Locate your GitHub repository (`Alemgena Debre Mihret St. Michael Sunday School Platform`) and click **Import**.
4. Keep the project as a single deployment (do **not** split frontend and backend into separate projects so `HttpOnly` session cookies remain same-origin).

---

## 3. Exact Vercel Build & Output Settings

Vercel automatically reads `vercel.json`, which configures the build and SPA/API rewrites. Verify these exact settings in **Project Settings → Build and Deployment**:

| Setting | Exact Value |
| --- | --- |
| **Framework Preset** | `Vite` |
| **Root Directory** | `./` |
| **Build Command** | `npm run build` |
| **Output Directory** | `dist` |
| **Install Command** | `npm install` |
| **Node.js Runtime** | `20.x` or `22.x` (Vercel default LTS) |

Do **not** delete `vercel.json` or `server/vercelHandler.ts` — `npm run build` bundles `server/vercelHandler.ts` into `api/index.mjs`, and `vercel.json` guarantees that `/api/*`, `/robots.txt`, and `/sitemap.xml` route to `api/index.mjs`, while static files and deep SPA routes (`/courses`, `/mezmurs`, etc.) fall back cleanly to `/index.html`.

---

## 4. Environment Variables (Required & Optional)

Configure these in **Vercel Project → Settings → Environment Variables** (select **Production**, and optionally **Preview**). **Never commit secrets to Git or place private keys in `VITE_*` variables.**

### A. Required Production Security Variables
| Variable | Required | Description & Exact Value | Where to Obtain / Generate |
| --- | --- | --- | --- |
| `SESSION_SIGNING_SECRET` | **Yes** | High-entropy secret (`>= 32` characters) used to HMAC-sign file download tokens and server-side security tokens. | Run `openssl rand -hex 32` in your terminal (never reuse dev placeholders). |
| `ALLOWED_ORIGINS` | **Yes** | Comma-separated list of permitted HTTPS browser origins (CORS allowlist). Example: `https://alemgena-stmichael.vercel.app` | Assigned by Vercel on your first deploy (`Project → Domains`). Add `https://` without a trailing slash. |
| `ENABLE_DEMO_ROLE_SWITCHER` | **Yes** | Must be `"false"` in production so the public demo role-switcher bar and `/api/v1/auth/switch-role` stay disabled (`403`). Server refuses to boot in production if `"true"`. | Set literally to `false`. |

### B. Required Persistent Database Credentials (Vercel Production)
Because Vercel's serverless filesystem (`/var/task`) is read-only and `/tmp` is ephemeral across invocations, production fails closed unless Cloud Firestore Admin SDK can authenticate:
| Variable | Required on Vercel | Description & Exact Value | Where to Obtain |
| --- | --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | **Yes** | Single-line JSON credentials for a Firebase Service Account with Firestore access to `alemgena-saint-michael` (`(default)`). | [Firebase Console](https://console.firebase.google.com/) → Project `alemgena-saint-michael` → **Project Settings → Service Accounts → Generate New Private Key**, then minify with `jq -c . < key.json`. |
| `ALLOW_GCP_ADC_IN_PRODUCTION` | Keep `false` | Enables Google Cloud Application Default Credentials when deployed on GCP Cloud Run/Workload Identity instead of Vercel. | Set `false` (or omit) on Vercel. |

### C. Optional Feature & Override Variables (App Boots & Runs Cleanly Without Them)
| Variable | Required | Behavior When Unset | Where to Obtain (If Enabling Later) |
| --- | --- | --- | --- |
| `RESEND_API_KEY` | No | Transactional email disabled (`DisabledEmailProvider`). Registration, login, and admin approvals continue using in-app notifications. | [Resend Dashboard](https://resend.com/api-keys) (starts with `re_...`). |
| `EMAIL_FROM` | No | Keep unset until you own and verify a custom domain in Resend. Forgot Password honestly displays that email delivery is unavailable. | Formatted sender using your verified Resend domain, e.g. `St. Michael Sunday School <noreply@yourdomain.org>`. |
| `GEMINI_API_KEY` | No | AI Learning Assistant remains online using grounded offline Ethiopian Orthodox curriculum guidance (`fallback: true`). | [Google AI Studio](https://aistudio.google.com/apikey) (kept server-side only). |
| `APP_URL` | No | Base URL for links derives automatically from `ALLOWED_ORIGINS` and Vercel headers (`VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL`). | Your `https://<project>.vercel.app` URL. |
| `FIREBASE_PROJECT_ID` | No | Defaults to `"alemgena-saint-michael"` from `firebase-applet-config.json`. | Firebase Console → Project Settings. |
| `FIRESTORE_DATABASE_ID` | No | Defaults to `"(default)"` from `firebase-applet-config.json`. | Firebase Console → Firestore Database. |
| `FIREBASE_STORAGE_BUCKET` | No | Optional Firebase Storage bucket override (`alemgena-saint-michael.firebasestorage.app`) for uploaded files larger than 700 KB. | Firebase Console → Storage. |
| `VITE_FIREBASE_API_KEY` | Recommended for Google Sign-In | Firebase Web App `apiKey` (public client identifier) if not populated in `firebase-applet-config.json`. Google Sign-In stays disabled until set. | Firebase Console → Project Settings → General → Your apps. |
| `VITE_API_BASE_URL` | No | Keep **unset** (`""`) for same-origin Vercel deployments so cookies work reliably. | Leave blank. |

---

## 5. Configure Firebase Authorized Domains (For Google Sign-In)

Client-side Google Sign-In (`signInWithPopup`) rejects unknown production hostnames unless registered in Firebase Authentication:

1. Deploy your project in Vercel first (or note your exact assigned domain, e.g., `alemgena-stmichael.vercel.app`).
2. Open [Firebase Console](https://console.firebase.google.com/) → project **`alemgena-saint-michael`**.
3. Go to **Build → Authentication → Settings → Authorized domains**.
4. Click **Add domain** and enter your exact Vercel hostname **without** `https://` (e.g., `alemgena-stmichael.vercel.app`).
5. Also ensure **Google** is enabled under **Authentication → Sign-in method**.
6. Ensure `ALLOWED_ORIGINS` in Vercel includes `https://alemgena-stmichael.vercel.app` and redeploy if you updated it after the first deploy.

---

## 6. Firestore Credentials, IAM Permissions & Data Migration

### Service Account & Least-Privilege IAM
- If you generated a key via **Firebase Console → Project Settings → Service Accounts → Generate New Private Key**, that service account (`firebase-adminsdk-...@alemgena-saint-michael.iam.gserviceaccount.com`) has Firebase Admin SDK access to read/write Cloud Firestore, manage Firebase Auth users, and verify ID tokens.
- If you create a dedicated custom Google Cloud Service Account instead, grant it at minimum:
  - `roles/datastore.user` (`Cloud Datastore User`) — required to read and write all Firestore collections in `(default)`.
  - `roles/firebaseauth.admin` (`Firebase Authentication Admin`) — **required** for student registration (`getUserByEmail` / `createUser`) and rollback checks (a Firestore role alone does not grant Firebase Auth user-management access).
- Under **Firebase Console → Build → Authentication → Sign-in method**, ensure **Email/Password** (and **Google**, if used) is enabled so Identity Toolkit API is active for `alemgena-saint-michael`.

### Migrating / Seeding Firestore Data
The server automatically seeds default Orthodox Tewahedo courses, lessons, Mezmurs, academic terms, and initial role accounts into Firestore the first time an empty database initializes (`repo.init()`). If you already have existing local `.data/runtime-store.json` or an exported System Admin backup JSON file (`stmichael-backup-*.json`) to transfer:

```bash
# 1. Dry-run preview (reads source & target Firestore without writing anything):
FIREBASE_SERVICE_ACCOUNT_JSON='<single-line-json>' npx tsx scripts/migrate-to-firestore.ts [path/to/stmichael-backup.json] --dry-run

# 2. Live idempotent migration:
FIREBASE_SERVICE_ACCOUNT_JSON='<single-line-json>' npx tsx scripts/migrate-to-firestore.ts [path/to/stmichael-backup.json]
```

**Production Backups**: Signed-in `SYSTEM_ADMIN` users can download full JSON snapshots anytime via **System Admin → Download Full Backup** (`GET /api/v1/admin/backup`) and restore snapshots via `POST /api/v1/admin/restore`.

---

## 7. Verify the Deployed API & SPA Routing

Replace `<your-app>` with your assigned Vercel subdomain and run these checks after deployment:

1. **API Health & Firestore Mode**:
   ```bash
   curl -i https://<your-app>.vercel.app/api/v1/health
   ```
   Expected: `HTTP/2 200`, `{"success":true,"status":"ok","timestamp":"..."}` (security headers `x-content-type-options: nosniff`, `content-security-policy`, `permissions-policy` present; `x-powered-by` absent).
2. **Public Courses Feed**:
   ```bash
   curl -s https://<your-app>.vercel.app/api/v1/courses | head -c 400
   ```
   Expected: JSON `{"success":true,"courses":[...]}` showing only published courses.
3. **CORS Enforcement Check**:
   ```bash
   # Allowed origin:
   curl -i -H "Origin: https://<your-app>.vercel.app" https://<your-app>.vercel.app/api/v1/health
   # Disallowed origin (must return 403 CORS_ORIGIN_DENIED):
   curl -i -H "Origin: https://evil.example.com" https://<your-app>.vercel.app/api/v1/courses
   ```
4. **SEO Endpoints & Nested SPA Refresh**:
   - `curl -s https://<your-app>.vercel.app/robots.txt` -> returns valid `robots.txt` pointing to `https://<your-app>.vercel.app/sitemap.xml`.
   - `curl -s https://<your-app>.vercel.app/sitemap.xml` -> returns XML sitemap listing published courses.
   - Open `https://<your-app>.vercel.app/courses` directly in a browser and hard-refresh (`Ctrl+Shift+R`) -> renders the app cleanly without a Vercel `404`.

---

## 8. Post-Deployment Testing Guide (All 6 User Roles)

Wait until initial admin approval / login verification passes before opening registration to parishioners. Note that **the quick demo role switcher is intentionally disabled in production (`ENABLE_DEMO_ROLE_SWITCHER=false`)** — sign in using real email/password credentials in the login modal.

### 1. Public Visitor (`PUBLIC`)
- Load `https://<your-app>.vercel.app/`.
- Toggle the language selector between **አማርኛ (`am`)**, **Afaan Oromoo (`om`)**, and **English (`en`)** and verify hero, courses, Mezmurs, announcements, and events translate cleanly.
- Play a public Mezmur audio track and confirm lyrics/streaming work.
- Submit a new student registration (test both adult and minor `<18` guardian consent fields). Confirm `201 Created` and a pending-approval message without claiming an email was sent (when `RESEND_API_KEY` is unset).
- Open **Forgot Password** -> submit a test email -> confirm it clearly informs the user that automated email delivery is unavailable and instructs contacting System Administration.
- Also verify Google Sign-In popup completes without `auth/unauthorized-domain`.

### 2. Student (`STUDENT`)
- Sign in as an approved active student (`student@stmichael.org` or a newly approved test student).
- Enroll in a published course, open a lesson, mark completion, save a private lesson note, and refresh the page to confirm progress persists in Firestore.
- Open a Quiz/Exam, verify countdown timer and draft autosave, submit answers, and view grades/report card.
- Submit an absence excuse under Attendance and open the **AI Learning Assistant** (`LESSON_QA`, `BIBLE_SIMPLE`, `QUIZ_PREP`) — verify responses in `am` / `om` / `en`.

### 3. Teacher (`TEACHER`)
- Sign in as a teacher (`teacher@stmichael.org`).
- Open a cohort/course roster, record attendance (`PRESENT`, `LATE`, `ABSENT`, `EXCUSED`), approve/reject a student's excuse request, grade a pending assessment submission with feedback, and verify the student sees updated grade & notification.

### 4. Course Administrator (`COURSE_ADMIN`)
- Sign in as Course Admin (`courseadmin@stmichael.org`).
- Create a draft course -> confirm a Student **cannot** view its modules/lessons while unpublished -> publish the course -> add a module, lesson, and assessment question -> reload the page to confirm Firestore persistence.

### 5. Mezmur Administrator (`MEZMUR_ADMIN`)
- Sign in as Mezmur Admin (`mezmur@stmichael.org`).
- Add or edit a Mezmur with Amharic/Ge'ez/Oromo lyrics and category metadata, verify audio playback and public visibility toggle, and reload to confirm persistence.

### 6. System Administrator (`SYSTEM_ADMIN`)
- Sign in as System Admin (`admin@stmichael.org`) — **immediately change all default seeded staff/admin passwords** in production via Profile/Account Security or User Management!
- Open **Pending Registrations** -> approve the test student created in Step 1 -> confirm the student can now log in and receives an in-app approval notification.
- Open **Platform Diagnostics** (`GET /api/v1/admin/diagnostics`) and verify:
  - `storage.mode === "firestore"`
  - `emailProvider === "disabled"` (or `"resend"` once configured)
  - `demoRoleSwitcherEnabled === false`
- Check **Audit Logs**, **CSV Student Export**, **AI Governance Settings**, and **Download Full Backup** (`GET /api/v1/admin/backup`).

---

## 9. Troubleshooting Common Deployment Errors

| Symptom / Error | Root Cause | Exact Resolution |
| --- | --- | --- |
| **`503 SERVER_CONFIG_OR_DB_ERROR`** or **`FUNCTION_INVOCATION_FAILED`** on `/api/v1/*` | Missing or invalid production env vars (`SESSION_SIGNING_SECRET`, `ALLOWED_ORIGINS`, `ENABLE_DEMO_ROLE_SWITCHER`, or unreachable Firestore because `FIREBASE_SERVICE_ACCOUNT_JSON` is missing/malformed). | Check **Vercel → Deployments → Functions → Logs** (`[Startup Validation]` or `[Repository] FATAL:`). Ensure `FIREBASE_SERVICE_ACCOUNT_JSON` is valid single-line JSON (`jq -c . < key.json`), `SESSION_SIGNING_SECRET` is `>= 32` chars, `ALLOWED_ORIGINS` uses `https://`, and `ENABLE_DEMO_ROLE_SWITCHER=false`. Redeploy. |
| **`403 CORS_ORIGIN_DENIED`** in browser DevTools | The browser's `Origin` header (`https://...vercel.app`) is missing from `ALLOWED_ORIGINS` (common when using a custom alias or when `ALLOWED_ORIGINS` has a trailing `/` or `http://`). | Copy the exact browser origin (`https://<your-app>.vercel.app`, no trailing slash) into `ALLOWED_ORIGINS` in Vercel and redeploy. Preview deployment URLs matching `VERCEL_URL` / `VERCEL_BRANCH_URL` are also trusted automatically. |
| **`403 CSRF_MISMATCH`** or session drops after login | `VITE_API_BASE_URL` was accidentally set to a different domain, or browser blocked cross-origin cookies, or `stmichael_csrf` cookie was not read on the first `POST`. | Leave `VITE_API_BASE_URL` **unset** in Vercel so frontend and `/api/v1/*` share the same HTTPS origin. Confirm `ALLOWED_ORIGINS` matches the address bar URL. |
| **`7 PERMISSION_DENIED`** in Firestore logs | The Service Account lacks Firestore IAM permission on project `alemgena-saint-michael` or database `(default)`. | Verify you generated the JSON key from project `alemgena-saint-michael`, or grant the service account **`Cloud Datastore User` (`roles/datastore.user`)** in Google Cloud IAM. |
| **`503 FIREBASE_AUTH_PERMISSION_DENIED` or `FIREBASE_AUTH_NOT_CONFIGURED`** during registration | Service Account lacks `roles/firebaseauth.admin`, `FIREBASE_SERVICE_ACCOUNT_JSON` belongs to another project, or Firebase Authentication / Email-Password sign-in is not yet enabled on `alemgena-saint-michael`. | Grant **`Firebase Authentication Admin` (`roles/firebaseauth.admin`)** to the service account, ensure `FIREBASE_SERVICE_ACCOUNT_JSON` matches `alemgena-saint-michael`, enable **Email/Password** in Firebase Console → Authentication → Sign-in method, and check Identity Toolkit API (`identitytoolkit.googleapis.com`). |
| **Google Sign-In fails (`auth/unauthorized-domain` or `503 GOOGLE_AUTH_UNAVAILABLE`)** | Vercel domain isn't listed in Firebase Authorized Domains, or Admin SDK failed to initialize (`FIREBASE_SERVICE_ACCOUNT_JSON` missing). | Add `<your-app>.vercel.app` to Firebase Console → Authentication → Settings → Authorized domains, and verify `FIREBASE_SERVICE_ACCOUNT_JSON` is set in Vercel. |
| **File upload fails above ~700 KB on Vercel** | Direct inline base64 uploads stored inside the Firestore `fileBlobs` document have a `~700 KB` limit when `FIREBASE_STORAGE_BUCKET` / persistent disk is unavailable. | Keep document/image uploads under `700 KB` for Firestore blob storage, or configure Firebase Storage (`FIREBASE_STORAGE_BUCKET`) + link external CDN/YouTube URLs for large video/audio files. |
| **Stale `/api/` route served by browser cache / PWA** | Older Service Worker cached a navigation path before update. | `vite.config.ts` excludes `/^\/api\//`, `/^\/robots\.txt$/`, and `/^\/sitemap\.xml$/` from `navigateFallbackDenylist`. Hard-refresh (`Ctrl+Shift+R`) or unregister old service workers in DevTools → Application. |

---

## 10. Enabling Resend Email Later (Once You Have a Domain)

When you later purchase a custom domain and verify DNS (`SPF` / `DKIM`) in [Resend](https://resend.com/):
1. Add **`RESEND_API_KEY`** (`re_...`) in Vercel Environment Variables.
2. Add **`EMAIL_FROM`** (e.g. `St. Michael Sunday School <noreply@yourdomain.org>`) matching your verified Resend domain.
3. Add your custom domain to **`ALLOWED_ORIGINS`** (comma-separated alongside your `*.vercel.app` origin) and Firebase Authorized Domains.
4. Trigger a **Redeploy** — the server automatically switches from `DisabledEmailProvider` (`disabled`) to `ResendEmailProvider` (`resend`), enabling registration confirmation emails, approval/rejection emails, and Forgot Password reset emails.

