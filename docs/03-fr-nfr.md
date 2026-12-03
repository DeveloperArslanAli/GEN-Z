# GENZ Company Website — Functional & Non-Functional Requirements (FR + NFR)

**Document ID:** `DOC-03`  
**Version:** `1.0.0`  
**Milestone:** M1 — Documentation Suite & Review Gate  
**Project Workspace:** `d:\Projects\GENZ`

---

## 1. Functional Requirements (`FR-001` – `FR-039`)

### 1.1 Foundation, Database, Storage & Seed (`INF-01` – `INF-04`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-001` | NestJS Monolith & Health Check | System / `AppModule` | Serve SSR Handlebars (`hbs`) views and JSON `/api/*` endpoints from a single NestJS process on `PORT` (`3000`). Expose `GET /health` executing a live PostgreSQL query (`SELECT 1`) and returning HTTP `200 { status: "ok", database: "up", timestamp }`. | Supertest `GET /health` -> `200` with `database: "up"`. |
| `FR-002` | PostgreSQL 13-Entity Schema & Migrations | System / `PrismaModule` | Define and migrate the 13 locked entities (`User`, `TutorProfile`, `Student`, `TuitionClass`, `ClassEnrollment`, `ClassSchedule`, `SessionNote`, `ResearchArticle`, `AcademicProject`, `ProjectMedia`, `IslamicProgram`, `ContactInquiry`, `AuditLog`) using `@prisma/adapter-pg` + `pg`. | `npx.cmd prisma migrate deploy` exits `0` on clean PostgreSQL DB. |
| `FR-003` | Local Media Upload & Allowlist Enforcement | `ADMIN` / `StorageModule` | Persist uploaded project files in `UPLOAD_DIR` (`./uploads/projects`) with UUID filenames (`<uuid>.<ext>`). Allow only `.jpg/.jpeg/.png/.webp` (`<= 10 MB`) and `.mp4/.webm` (`<= 100 MB`). Explicitly reject `.svg` and executables with `400 Bad Request`. | Unit + E2E upload tests (valid JPG/MP4 -> `201`; `.svg` / traversal -> `400`). |
| `FR-004` | Range-Capable Media Serving & Persistence | Public `User` / `StorageModule` | Serve files at `GET /uploads/projects/:filename` with `X-Content-Type-Options: nosniff`, proper MIME type, and HTTP `Range` support returning `206 Partial Content` for video streaming. Files survive server restarts. | Supertest `Range: bytes=0-1023` -> `206`; Playwright `<video>` playback + restart test. |
| `FR-005` | Idempotent Realistic Seed Script | System / `prisma/seed.ts` | Populate idempotently: 1 `ADMIN`, >= 2 `TUTOR` accounts with `TutorProfile`, >= 4 `Student` records, >= 3 `TuitionClass` + `ClassEnrollment` + `ClassSchedule` + `SessionNote` rows, >= 4 `ResearchArticle`, >= 4 `AcademicProject` (`SEMESTER_PROJECT` & `FYP`) with local `ProjectMedia`, 3 `IslamicProgram` tracks (`EUROPE`, `ASIA`, `GULF`), >= 2 `ContactInquiry`, and `AuditLog` entries. | Run `seed.ts` twice consecutively; verify zero errors and no duplicate rows. |

### 1.2 Authentication, RBAC & Anti-IDOR Isolation (`AUTH-01` – `AUTH-03`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-006` | Login, `?next=` Validation & Cookie/Bearer Issuance | `TUTOR`, `ADMIN` / `AuthModule` | `GET /login` renders sign-in form and validates `?next=` strictly against `/^\/[^/\\]/` (rejecting `http://`, `https://`, `//`, `\`; fallback `/admin` or `/tutor`). `POST /api/auth/login` verifies email + password via `bcryptjs.compare` and active status (`User.isActive === true`), sets `HttpOnly`, `SameSite=Lax`, `Path=/` cookie `genz_token` (`Secure` in production), and returns `200 { user }`. Invalid credentials or inactive accounts return `401`. | Unit + Supertest `POST /api/auth/login` (`200` valid, `401` invalid/inactive) + `?next=` open-redirect test. |
| `FR-007` | Logout & Current User Inspection | `TUTOR`, `ADMIN` / `AuthModule` | `POST /api/auth/logout` clears `genz_token` cookie (`200`). `GET /api/auth/me` accepts either `genz_token` cookie or `Authorization: Bearer <jwt>` and returns `200 { user }` or `401` when unauthenticated or deactivated. | Supertest cookie & Bearer flows + logout clearance check. |
| `FR-008` | API `401` / `403` RBAC Guards | System / `JwtAuthGuard`, `RolesGuard` | All `/api/tutor/*` and `/api/admin/*` routes verify live `User.isActive === true` and return JSON `401 Unauthorized` when unauthenticated or deactivated. Authenticated `TUTOR` requests to `/api/admin/*` strictly return JSON `403 Forbidden`. | Supertest RBAC matrix across all protected endpoints. |
| `FR-009` | SSR `401` / `403` Portal Boundaries | `User`, `TUTOR`, `ADMIN` | Unauthenticated `GET /tutor` and `GET /admin` return HTTP `401` rendering `views/auth/unauthorized.hbs` containing a direct link `<a href="/login?next=...">` (with `?next=` validated against `/^\/[^/\\]/`). Authenticated `TUTOR` requesting `GET /admin` returns HTTP `403` rendering `views/auth/forbidden.hbs`. | Supertest & Playwright assertions on `GET /tutor` & `GET /admin` status + DOM link. |
| `FR-010` | Tutor `tutorProfileId` Anti-IDOR & Admin Inspection Boundary | `TUTOR`, `ADMIN` / `TutorModule` | For `Role.TUTOR`, `TutorService` resolves `tutorProfileId` exclusively from `req.user.tutorProfileId` (`403` if `null`), ignores any `?tutorProfileId=` query param, filters all queries by `where: { tutorProfileId }`, and returns `403 Forbidden` on any foreign `TuitionClass` or `SessionNote`. For `Role.ADMIN`, read/inspection routes accept optional `?tutorProfileId=<id>`, while write routes return `403 Forbidden` if `ADMIN` has no `tutorProfileId`. | Supertest cross-tutor (`tutor1` accessing `tutor2` class/note -> `403`) + `ADMIN` read vs write check. |

### 1.3 Public Website & Three Service Pillars (`PUB-01` – `PUB-05`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-011` | Storytelling Home Landing Page | Public `User` / `PublicModule` | `GET /` renders the 6-chapter storytelling narrative (Hero, GENZ Mission, 3 Service Pillars, 4-Step Process Timeline, International Regional Reach, Outreach CTA) without requiring login. | Playwright `/` load + scroll narrative + `UI-03` check. |
| `FR-012` | Public Research & Articles Catalog | Public `User` / `PublicModule` | `GET /research` and `GET /api/public/research` list published `ResearchArticle` entries without login, supporting keyword search (`?q=`) and category filter (`?category=`). | Supertest + Playwright `/research` filter verification. |
| `FR-013` | Research External Links & Inquiry Deep-Link | Public `User` / `PublicModule` | Each `ResearchArticle` card displays title, authors, category, publication date, abstract, all `externalLinks` (`label` + validated `http://`/`https://` `url` opening safely with `rel="noopener noreferrer"`), and CTA to `/contact?serviceLine=RESEARCH&referenceTitle={{urlEncode title}}`. | Playwright link attributes + `/contact` pre-fill verification (including titles with `&`). |
| `FR-014` | Public Academic Help Showcase (`SEMESTER_PROJECT` & `FYP`) | Public `User` / `PublicModule` | `GET /projects` and `GET /api/public/projects` list published `AcademicProject` records filterable by `tier` (`SEMESTER_PROJECT` or `FYP`) and keyword `q`, displaying summary, tech stack, deliverables, and CTA to `/contact?serviceLine=ACADEMIC_HELP&referenceTitle={{urlEncode title}}`. | Supertest `?tier=FYP` / `?tier=SEMESTER_PROJECT` + Playwright filter check. |
| `FR-015` | Project Media Gallery & Video Playback | Public `User` / `PublicModule` | Each `AcademicProject` card renders attached `ProjectMedia` images (`<img src="/uploads/projects/...">`) and playable HTML5 videos (`<video controls preload="metadata"><source src="/uploads/projects/..."></video>`). | Playwright `naturalWidth > 0`, `video.readyState >= 1`, `error === null`. |
| `FR-016` | International Online Islamic Teaching Abroad | Public `User` / `PublicModule` | `GET /islamic-teaching` and `GET /api/public/islamic-programs` showcase published `IslamicProgram` tracks segmented by `Region` (`EUROPE`, `ASIA`, `GULF`), displaying regional timezone windows, curriculum summary, languages, age groups, and trial CTA linking to `/contact?serviceLine=ISLAMIC_TEACHING&region={{urlEncode region}}&referenceTitle={{urlEncode title}}`. | Supertest `?region=EUROPE`, `ASIA`, `GULF` + Playwright regional tab switching. |
| `FR-017` | Responsive Navigation & Auth-Aware Header | All Roles / `views/partials/navbar.hbs` | Sticky header provides navigation across `/`, `/research`, `/projects`, `/islamic-teaching`, `/contact`, and auth-aware Portal/Login/Logout controls. Mobile (`<= 767px`) collapses into an accessible toggle drawer (`aria-expanded`). | Playwright `1440x900` & `375x812` nav + `UI-04` check. |

### 1.4 Contact Form, Persistence & Extensible WhatsApp Dispatch (`CNT-01` – `CNT-04`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-018` | Contact Pre-Fill & Client/Server Validation | Public `User` / `ContactModule` | `GET /contact` pre-populates `serviceLine`, `region`, and `referenceTitle` from URL query parameters. Form & `CreateInquiryDto` require `fullName` (2..120), `phone` (6..30), `country` (2..80), `serviceLine` (`ServiceLine` enum), and `message` (10..2000), with optional `email` (`@IsEmail`), `region` (`InquiryRegion`), and `referenceTitle` (`<= 200`). Invalid input triggers inline accessible errors (`400`). | Unit DTO tests + Playwright invalid submit validation test. |
| `FR-019` | PostgreSQL Persistence Before Channel Dispatch | System / `ContactService` | `POST /api/public/inquiries` persists the validated `ContactInquiry` row in PostgreSQL (`status = NEW`, computed `whatsappUrl`) **prior to** invoking `ContactDispatcher.dispatch()`. | Unit test verifying DB `create` precedes `dispatch` + E2E DB persistence check. |
| `FR-020` | Extensible `INotificationChannel` Dispatcher | System / `NotificationsModule` | `ContactDispatcher` injects `@Inject(NOTIFICATION_CHANNELS) channels: INotificationChannel[]`. `WhatsAppChannelService` is enabled (`status: 'READY'`); `EmailChannelService` reads `EMAIL_ENABLED=false` and reports `status: 'SKIPPED'` without blocking or requiring caller changes to enable later. | Unit tests for `ContactDispatcher`, `WhatsAppChannelService`, and `EmailChannelService`. |
| `FR-021` | Pre-Filled `wa.me` URL Generation & Fallback CTA | Public `User` / `contact.js` | `WhatsAppChannelService` strips non-digits from `WHATSAPP_BUSINESS_NUMBER` and formats `https://wa.me/<digits>?text=<encoded>` containing submitted inquiry details (`<= 1500` chars). On `201`, frontend attempts `window.open` and always renders visible `<a id="whatsapp-cta-link">` fallback button. | Unit regex/encoding test + Playwright `UI-06` assertion. |

### 1.5 Tutor Tuition Portal (`TUT-01` – `TUT-05`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-022` | Tutor Dashboard Summary | `TUTOR`, `ADMIN` (inspect) / `TutorModule` | `GET /tutor` and `GET /api/tutor/dashboard` render the tutor's `TutorProfile`, assigned class count, weekly schedule count, and enrolled student count, with zero links or data from `/admin`. When `ADMIN` has `tutorProfileId === null` and omits `?tutorProfileId=`, `tutorProfile` is `null` and collections/stats aggregate across all active tutors. | Supertest + Playwright `/tutor` render check (`TUTOR` and `ADMIN`). |
| `FR-023` | Assigned Classes List | `TUTOR` / `TutorModule` | `GET /api/tutor/classes` returns only `TuitionClass` records where `tutorProfileId` equals the authenticated tutor's profile ID (`title`, `subject`, `region`, `status`, `meetingUrl`, `schedules`, student count), or all/filtered for `ADMIN` inspection. | Supertest verifying `tutor1` sees only `tutor1` classes. |
| `FR-024` | Assigned Class Enrolled Student List | `TUTOR` / `TutorModule` | `GET /api/tutor/classes/:classId/students` returns enrolled `Student` details (`fullName`, `country`, `region`, `timezone`, `programTrack`) only if `:classId` belongs to the caller's `tutorProfileId` (or any class for `ADMIN` inspection); foreign `:classId` for `TUTOR` returns `403`. | Supertest own class (`200`) vs foreign class (`403`). |
| `FR-025` | Assigned Weekly Schedules & Timezones | `TUTOR` / `TutorModule` | `GET /api/tutor/schedules` returns `ClassSchedule` entries (`dayOfWeek`, `startTimeUtc`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`) strictly for the tutor's assigned classes (or all/filtered for `ADMIN` inspection). | Supertest + Playwright schedule table verification. |
| `FR-026` | External Online Meeting Link Access | `TUTOR` / `TutorModule` | Tutor portal renders each assigned class's `TuitionClass.meetingUrl` as a safe external link (`target="_blank" rel="noopener noreferrer"`). | Playwright verifying `href` matches `https://...` on `/tutor`. |
| `FR-027` | Tutor Session Notes CRUD + AuditLog | `TUTOR` / `TutorModule` | `GET /api/tutor/session-notes`, `POST /api/tutor/session-notes`, and `PATCH /api/tutor/session-notes/:id` let tutors log/update `sessionDate`, `attendanceStatus` (`COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED`), `topicsCovered`, `homework`, and `notes` for their own classes, creating an `AuditLog` entry on every mutation. Foreign class/note IDs for `TUTOR` and write attempts by `ADMIN` without a `tutorProfileId` return `403 Forbidden`. | Supertest CRUD + `AuditLog` verification + cross-tutor `403` + `ADMIN` write `403` test. |

### 1.6 Admin Portal, Content/Media CRUD & Complete Tutor Monitoring (`ADM-01` – `ADM-09`)

| FR ID | Title | Actor / Module | Detailed Specification | Verification Method |
|---|---|---|---|---|
| `FR-028` | Platform Analytics Overview | `ADMIN` / `AdminModule` | `GET /api/admin/analytics` returns counts of published `ResearchArticle`s, `AcademicProject`s, `ProjectMedia` items, active `TutorProfile`s, active `Student`s, `ContactInquiry` breakdowns by `serviceLine`/`region`/`status`, and overall `adherenceRatePct = totalNotes === 0 ? 0 : Math.round((completedCount / totalNotes) * 1000) / 10`. | Supertest + Playwright `/admin` analytics KPI cards. |
| `FR-029` | Academic Projects CRUD | `ADMIN` / `AdminModule` | `GET /api/admin/projects`, `POST /api/admin/projects`, `PATCH /api/admin/projects/:id`, `DELETE /api/admin/projects/:id` manages `AcademicProject` entries (`title`, `slug`, `tier`, `domain`, `techStack`, `summary`, `deliverables`, `isPublished`) and logs mutations in `AuditLog`. | Supertest CRUD + public `/projects` reflection test. |
| `FR-030` | Project Video & Image Local Upload / Delete | `ADMIN` / `AdminModule` | `POST /api/admin/projects/:id/media` accepts multipart image/video uploads, stores files in `./uploads/projects`, creates `ProjectMedia`, and logs `AuditLog`. `DELETE /api/admin/projects/:id/media/:mediaId` removes DB row and unlinks disk file. | Supertest + Playwright upload -> verify visible/playable on `/projects` -> delete. |
| `FR-031` | Research Articles CRUD & URL Validation | `ADMIN` / `AdminModule` | `GET /api/admin/research`, `POST /api/admin/research`, `PATCH /api/admin/research/:id`, `DELETE /api/admin/research/:id` creates/updates/deletes `ResearchArticle` entries, validating every item in `externalLinks` has `http://` or `https://` protocol (`400` on `javascript:`/`data:`), and logs `AuditLog`. | Supertest CRUD + malicious URL rejection (`400`). |
| `FR-032` | Islamic Programs Management | `ADMIN` / `AdminModule` | `GET /api/admin/islamic-programs`, `POST /api/admin/islamic-programs`, `PATCH /api/admin/islamic-programs/:id` manages regional programs (`EUROPE`, `ASIA`, `GULF`), timezone windows, curriculum summaries, and languages (deactivation/unpublishing via `PATCH /api/admin/islamic-programs/:id` `{ isPublished: false }`), and logs `AuditLog`. | Supertest CRUD/PATCH + `/islamic-teaching` reflection check. |
| `FR-033` | Tutor Account & Profile Management | `ADMIN` / `AdminModule` | `GET /api/admin/tutors`, `POST /api/admin/tutors`, `PATCH /api/admin/tutors/:id` creates `User` (`role: TUTOR`, `bcryptjs` hashed password) + `TutorProfile` (`specialization`, `bio`, `languages`, `timezone`, `isActive`) and updates activation/profile fields, writing `AuditLog`. Updating `isActive` atomically updates both `TutorProfile.isActive` and `User.isActive` in a `prisma.$transaction(...)` so deactivated tutors fail login and `JwtAuthGuard` with `401`. | Supertest create tutor -> login (`200`) -> deactivate -> login & API (`401`). |
| `FR-034` | Student Profile Management | `ADMIN` / `AdminModule` | `GET /api/admin/students`, `POST /api/admin/students`, `PATCH /api/admin/students/:id` creates and updates `Student` profiles (`fullName`, `email`, `guardianContact`, `country`, `region`, `timezone`, `programTrack`, `isActive`) and logs `AuditLog`. | Supertest create/update student verification. |
| `FR-035` | Class & Student Enrollment Assignment | `ADMIN` / `AdminModule` | `GET /api/admin/classes`, `POST /api/admin/classes`, `PATCH /api/admin/classes/:id`, `DELETE /api/admin/classes/:id` creates/updates/deletes `TuitionClass` records, assigns `tutorProfileId`, sets validated `meetingUrl` (`http://`/`https://`), manages `ClassEnrollment` student IDs, and logs `AuditLog`. | Supertest assign class + verify tutor sees assigned class & students. |
| `FR-036` | Class Schedule Slot Assignment | `ADMIN` / `AdminModule` | `POST /api/admin/classes/:id/schedules` adds `ClassSchedule` slots (`dayOfWeek` `0..6`, `startTimeUtc` `HH:mm`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`) and logs `AuditLog`. | Supertest create schedule + verify `/api/tutor/schedules`. |
| `FR-037` | Complete Tutor Monitoring — Adherence & Notes | `ADMIN` / `AdminModule` | `GET /api/admin/monitoring` (filterable by `tutorProfileId`, `attendanceStatus`, `from`, `to`) computes per-tutor schedule adherence metrics (expected weekly slot counts vs logged `COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED` counts and `adherenceRatePct = totalNotes === 0 ? 0 : Math.round((completedCount / totalNotes) * 1000) / 10`) and returns cross-tutor `SessionNote` records. | Unit adherence math test + Supertest `/api/admin/monitoring` filter checks. |
| `FR-038` | Complete Tutor Monitoring — Immutable `AuditLog` Feed | `ADMIN` / `AdminModule` | `GET /api/admin/monitoring` includes chronological `AuditLog` entries (`actorEmail`, `actorRole`, `action`, `entityType`, `entityId`, `summary`, `createdAt`) covering tutor session note edits and admin mutations. | Supertest verifying tutor `POST /api/tutor/session-notes` appears in Admin monitoring feed. |
| `FR-039` | Admin Contact Inquiry Inbox & Status Triage | `ADMIN` / `AdminModule` | `GET /api/admin/inquiries` lists submitted `ContactInquiry` rows filterable by `serviceLine`, `region`, `status`. `PATCH /api/admin/inquiries/:id` updates `status` (`NEW`, `CONTACTED`, or `ARCHIVED`) and logs `AuditLog`. | Supertest inquiry triage `NEW` -> `CONTACTED` -> `ARCHIVED`. |

---

## 2. Non-Functional Requirements (NFR)

### 2.1 Security (`NFR-SEC`)
- **`NFR-SEC-01` Password Hashing:** All user passwords MUST be hashed using pure-JS `bcryptjs` with salt rounds `>= 10`. Plaintext passwords are never logged or returned in API responses.
- **`NFR-SEC-02` Cookie & Session Hardening:** `genz_token` cookie MUST set `HttpOnly: true`, `SameSite: 'lax'`, `Path: '/'`, and `Secure: true` when `NODE_ENV === 'production'`.
- **`NFR-SEC-03` Strict RBAC & Anti-IDOR:** Every `/api/tutor/*` and `/api/admin/*` route MUST enforce `JwtAuthGuard` and `RolesGuard`, and every Tutor data query/mutation MUST scope strictly by JWT-derived `tutorProfileId`.
- **`NFR-SEC-04` XSS & Template Escaping:** All Handlebars templates MUST use double-brace `{{...}}` escaping for dynamic/user-supplied strings (never triple-brace `{{{...}}}`).
- **`NFR-SEC-05` URL Protocol Whitelisting & Open Redirect Guard:** `ResearchArticle.externalLinks[].url` and `TuitionClass.meetingUrl` MUST reject non-`http://`/`https://` schemes (e.g., `javascript:`, `data:`, `vbscript:`) via `class-validator` `@IsUrl({ protocols: ['http', 'https'], require_protocol: true })`. Login `?next=` parameters MUST accept only relative paths matching `/^\/[^/\\]/` (rejecting `http://`, `https://`, `//`, `\`), falling back to `/admin` or `/tutor`.
- **`NFR-SEC-06` Upload Security:** File uploads MUST validate both extension and MIME allowlist, reject `.svg` files to prevent stored XSS, assign server-generated UUID filenames, enforce path traversal checks within `UPLOAD_DIR`, and serve media with `X-Content-Type-Options: nosniff`.
- **`NFR-SEC-07` Strict Input Validation:** Global `ValidationPipe` MUST enforce `whitelist: true` and `forbidNonWhitelisted: true` to block mass-assignment attacks.

### 2.2 Reliability & Persistence (`NFR-REL`)
- **`NFR-REL-01` Persistence-First Lead Safety:** `ContactInquiry` rows MUST commit to PostgreSQL before external channel dispatch (`WhatsAppChannelService` / `EmailChannelService`), ensuring channel failures never lose client inquiries.
- **`NFR-REL-02` Media Durability Across Restarts:** Uploaded files in `./uploads/projects` and their `ProjectMedia` metadata MUST remain intact and servable across full NestJS server stop/start cycles.
- **`NFR-REL-03` Idempotent Migrations & Seed:** Database migrations and `prisma/seed.ts` MUST succeed cleanly on both fresh and already-seeded PostgreSQL databases without duplicate key errors.
- **`NFR-REL-04` Health Probe:** `GET /health` MUST reflect live PostgreSQL connectivity (`SELECT 1`), returning `503` if the database is unreachable.

### 2.3 Performance & Media Streaming (`NFR-PERF`)
- **`NFR-PERF-01` SSR & API Latency:** Seeded public SSR pages (`/`, `/research`, `/projects`, `/islamic-teaching`, `/contact`) and JSON API queries MUST respond in `< 500 ms` p95 on local hardware.
- **`NFR-PERF-02` HTTP Range Video Streaming:** `GET /uploads/projects/:filename` MUST support `Accept-Ranges: bytes` and `206 Partial Content` so MP4/WebM project demo videos seek and stream smoothly without buffering the entire file upfront.
- **`NFR-PERF-03` Zero External Render-Blocking Assets:** CSS and JS assets MUST be self-hosted under `public/` with zero external font CDNs or Google Stitch runtime calls, keeping page loads deterministic offline and in sandboxed environments.

### 2.4 Usability, Visual Design & Accessibility (`NFR-A11Y`)
- **`NFR-A11Y-01` WCAG AA Contrast:** All text/background pairs in the light-white flat theme MUST meet `>= 4.5:1` contrast (normal text) and `>= 3:1` (large text/UI indicators).
- **`NFR-A11Y-02` Responsive Viewports:** All public and portal pages MUST render with zero horizontal overflow (`document.documentElement.scrollWidth <= window.innerWidth`) at both Desktop (`1440x900`) and Mobile (`375x812`).
- **`NFR-A11Y-03` Reduced Motion Compliance:** All scroll-triggered storytelling animations MUST respect `@media (prefers-reduced-motion: reduce)` by disabling transforms/transitions and immediately revealing all content (`opacity: 1`).
- **`NFR-A11Y-04` Semantic HTML & Keyboard Access:** Forms MUST pair `<label for>` with controls, surface errors via `role="alert"` and `aria-invalid="true"`, support keyboard focus rings (`:focus-visible`), and maintain `>= 44px` touch targets on mobile.

### 2.5 Maintainability & Windows Host Compatibility (`NFR-MAINT`)
- **`NFR-MAINT-01` Clean Notification Abstraction:** Adding a new messaging channel (e.g., activating `EmailChannelService` or adding SMS) MUST require only implementing `INotificationChannel` and registering it in `NotificationsModule`, with zero edits to `ContactService` or public views.
- **`NFR-MAINT-02` Windows Node v26 & PostgreSQL 19 Compatibility:** Dependencies MUST avoid native C++ compilation (`bcryptjs` instead of native `bcrypt`), and tooling scripts MUST operate cleanly via `npm.cmd` / `npx.cmd` on Windows as well as standard POSIX environments (`docker-compose.yml`).
- **`NFR-MAINT-03` Module Isolation:** Feature modules (`PublicModule`, `ContactModule`, `NotificationsModule`, `TutorModule`, `AdminModule`, `StorageModule`, `AuditModule`) MUST maintain clear service boundaries to support parallel milestone implementation without merge conflicts.

---

## 3. Full Bidirectional Traceability Matrix

| `ORIGINAL_REQUEST` Req / AC | `PROJECT.md` Feature ID | Mapped `FR` / `NFR` IDs | Target Artifacts / Routes | Verification Suite & Rubric |
|---|---|---|---|---|
| `R1.1` PRD + BRD | `DOC-01` | `NFR-MAINT-03` | `docs/01-prd-brd.md` | `DR-01..DR-04`, `DR-07`, `DR-08` |
| `R1.2` TRD + SRD | `DOC-02` | `FR-001..FR-010`, `NFR-SEC-*` | `docs/02-trd-srd.md` | `DR-01`, `DR-03..DR-05`, `DR-08`, `DR-09` |
| `R1.3` FR + Non-FR | `DOC-03` | `FR-001..FR-039`, `NFR-*` | `docs/03-fr-nfr.md` | `DR-01..DR-03`, `DR-07..DR-09` |
| `R1.4` UI & UX Spec (No Google Stitch) | `DOC-04` | `NFR-A11Y-01..04`, `NFR-PERF-03` | `docs/04-ui-ux-spec.md` | `DR-01`, `DR-06`, `UI-01..UI-08` |
| `R2.1` Research / Articles + External Links | `PUB-02`, `ADM-02` | `FR-012`, `FR-013`, `FR-031`, `NFR-SEC-05` | `/research`, `/api/public/research`, `/api/admin/research` | Unit + Supertest + `UI-05` |
| `R2.2` Academic Help (Semester + FYP + Media) | `INF-03`, `PUB-03`, `ADM-01` | `FR-003`, `FR-004`, `FR-014`, `FR-015`, `FR-029`, `FR-030` | `/projects`, `/uploads/projects/*`, `/api/admin/projects*` | Unit + Supertest + `UI-05` |
| `R2.3` Online Islamic Teaching (Europe, Asia, Gulf) | `PUB-04`, `ADM-03` | `FR-016`, `FR-032` | `/islamic-teaching`, `/api/public/islamic-programs`, `/api/admin/islamic-programs` | Supertest + `UI-05` |
| `R3` Admin Full Access & Tutor Monitoring | `ADM-01..ADM-09` | `FR-028..FR-039`, `NFR-SEC-03` | `/admin`, `/api/admin/*` | Supertest Admin CRUD/Monitoring + `UI-07` |
| `R3` Tutor Tuition-Only & Anti-IDOR | `AUTH-02`, `AUTH-03`, `TUT-01..TUT-05` | `FR-008..FR-010`, `FR-022..FR-027`, `NFR-SEC-03` | `/tutor`, `/api/tutor/*` | Supertest RBAC/IDOR + `UI-07` |
| `R3` Public User Unauthenticated Browse & Contact | `PUB-01..05`, `CNT-01..02` | `FR-011..FR-019` | `/`, `/research`, `/projects`, `/islamic-teaching`, `/contact` | Supertest + `UI-04..UI-06` |
| `R4` Light-White Flat Theme + Storytelling + `wa.me` + `INotificationChannel` | `PUB-01`, `PUB-05`, `CNT-03`, `CNT-04` | `FR-011`, `FR-017`, `FR-020`, `FR-021`, `NFR-A11Y-01..04` | `public/css/*`, `public/js/*`, `src/notifications/*` | Jest Unit + Supertest + `UI-01..UI-03`, `UI-06`, `UI-08` |
| `R5` NestJS + PG + Local Media + Seed + Tests + Rubrics | `INF-01..04`, `DOC-05`, `VER-01..03` | `FR-001..FR-005`, `NFR-REL-*`, `NFR-MAINT-*` | `prisma/*`, `uploads/projects/*`, `test/*`, `docs/review-rubrics.md` | Jest + Supertest + Playwright (`DR-*`, `UI-*`) |
| `AC1.1`, `AC1.2` Complete Docs & Rubric Review | `DOC-01..DOC-05` | `DOC-01..05` | `d:\Projects\GENZ\docs\*` | `DR-01..DR-09` |
| `AC2.1`, `AC2.2` Clean DB Seed & Persistent Media | `INF-02..INF-04`, `ADM-01` | `FR-002..FR-005`, `FR-030`, `NFR-REL-02..03` | `prisma/seed.ts`, `uploads/projects/*` | Migration + Double-Seed + Restart E2E |
| `AC3.1`, `AC3.2` Public Browse & `wa.me` + Extensible Interface | `PUB-02..04`, `CNT-01..04` | `FR-012..FR-021`, `NFR-REL-01`, `NFR-MAINT-01` | `/api/public/*`, `/contact`, `INotificationChannel` | Supertest + `UI-05`, `UI-06` |
| `AC4.1`, `AC4.2` Auth/RBAC (`401`/`403`), Tutor Isolation, Admin CRUD/Monitoring | `AUTH-01..03`, `TUT-01..05`, `ADM-01..09` | `FR-006..FR-010`, `FR-022..FR-039` | `/login`, `/tutor`, `/admin`, `/api/tutor/*`, `/api/admin/*` | Supertest RBAC/IDOR + `UI-07` |
| `AC5.1`, `AC5.2` Automated Tests & Headless UI Rubric | `VER-01..VER-03` | `NFR-A11Y-01..04`, `NFR-PERF-03` | `test/unit/*`, `test/e2e/*`, `test/browser/*` | `UI-01..UI-08` (0 console/network errors) |
