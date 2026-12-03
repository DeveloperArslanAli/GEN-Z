# GENZ Company Website — Technical & Specification Requirement Document (TRD + SRD)

**Document ID:** `DOC-02`  
**Version:** `1.0.0`  
**Milestone:** M1 — Documentation Suite & Review Gate  
**Project Workspace:** `d:\Projects\GENZ`

---

## 1. System Architecture & Technology Stack

### 1.1 Locked Technology Stack
The GENZ Company Website is implemented as a single-process modular monolith using the following locked stack:

| Layer | Locked Technology | Technical Rationale |
|---|---|---|
| **Runtime & Package Manager** | Node.js `v26.13.1` / npm `11.20.0` | Verified host runtime. On Windows PowerShell, invoke via `npm.cmd` / `npx.cmd` or `cmd /c npm ...`. |
| **Backend & HTTP Framework** | NestJS (TypeScript) on `@nestjs/platform-express` | Unified SSR + REST API server on port `3000`, native DI container, guards, pipes, and interceptors. |
| **Server-Side Templating** | Handlebars (`hbs`) | Double-brace `{{...}}` HTML auto-escaping by default; shared layouts and partials under `views/`. |
| **Database & ORM** | PostgreSQL `19.0` + Prisma ORM (`@prisma/adapter-pg` + `pg`) | Strongly typed schema, reproducible SQL migrations, relational integrity, plus `docker-compose.yml` for portable environments. |
| **Authentication & Password Hashing** | `@nestjs/jwt` + `bcryptjs` (pure JS, cost factor `>= 10`) | Pure-JS `bcryptjs` avoids native C++ `node-gyp` compilation issues on Windows Node `v26.13.1`. |
| **Validation** | `class-validator` + `class-transformer` (`ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) | Enforces strict DTO contracts across all API endpoints. |
| **File Upload & Media Serving** | `multer` (`diskStorage`) + Express Range-capable static/stream handler | Persists images/videos locally under `UPLOAD_DIR` (`./uploads/projects`) with `206 Partial Content` streaming for HTML5 `<video>`. |
| **Testing & Browser QA** | Jest + Supertest + Playwright (Chrome/Edge) | Unit, API/DB integration, and headless `1440x900` / `375x812` UI rubric verification. |

### 1.2 Target Repository Layout (`d:\Projects\GENZ`)

```text
d:\Projects\GENZ\
├── docs\                        # M1 documentation deliverables (01..04 + review-rubrics.md)
├── prisma\
│   ├── schema.prisma            # 13-entity PostgreSQL schema
│   ├── migrations\              # Versioned Prisma SQL migrations
│   └── seed.ts                  # Idempotent realistic seed script
├── uploads\
│   └── projects\                # Persistent local media storage (.gitkeep + seeded + uploaded files)
├── public\
│   ├── css\
│   │   ├── tokens.css           # Light-white flat UI CSS custom properties
│   │   ├── base.css             # Typography, layout grid, cards, forms, tables, modals
│   │   └── animations.css       # Storytelling reveal + @media (prefers-reduced-motion: reduce)
│   └── js\
│       ├── storytelling.js      # IntersectionObserver + scroll/reduced-motion guard + nav drawer
│       ├── contact.js           # Client validation, POST /api/public/inquiries, wa.me CTA handler
│       ├── tutor.js             # Tutor portal tabs, student roster drawer, session note CRUD
│       └── admin.js             # Admin console tabs, multipart upload, CRUD, monitoring filters
├── views\
│   ├── layouts\main.hbs         # Base HTML5 shell (<head> js-anim guard, sticky navbar, footer)
│   ├── partials\                # navbar.hbs, footer.hbs, flash-alert.hbs
│   ├── public\                  # home.hbs, research.hbs, projects.hbs, islamic-teaching.hbs, contact.hbs
│   ├── auth\                    # login.hbs, unauthorized.hbs (401), forbidden.hbs (403)
│   ├── tutor\                   # dashboard.hbs
│   └── admin\                   # dashboard.hbs (analytics, CRUD, media, monitoring)
├── src\
│   ├── main.ts                  # Express adapter, cookie-parser, hbs engine, ValidationPipe, port 3000
│   ├── app.module.ts            # Root module wiring Config, Prisma, Storage, Audit, Auth, Public, Contact, Tutor, Admin
│   ├── prisma\                  # PrismaService (@prisma/adapter-pg + pg Pool)
│   ├── common\                  # Guards, decorators, filters, DTO helpers, URL validators
│   ├── storage\                 # Local multer storage config, MIME/size/path guards, Range streaming, cleanup
│   ├── audit\                   # AuditService writing immutable AuditLog entries
│   ├── auth\                    # AuthController, AuthService, JwtStrategy/Guard, RolesGuard
│   ├── public\                  # PublicController (SSR + /api/public/*), PublicService
│   ├── notifications\           # NOTIFICATION_CHANNELS, INotificationChannel, WhatsAppChannelService, EmailChannelService, ContactDispatcher
│   ├── contact\                 # ContactController (POST /api/public/inquiries), ContactService
│   ├── tutor\                   # TutorController (SSR /tutor + /api/tutor/*), TutorService
│   └── admin\                   # AdminController (SSR /admin + /api/admin/*), AdminService
├── test\
│   ├── unit\
│   ├── e2e\
│   └── browser\
├── .env.example
├── docker-compose.yml
├── nest-cli.json
├── package.json
└── tsconfig.json
```

### 1.3 Environment Configuration & Windows / PostgreSQL Notes
- **Environment Variables (`.env.example`):**
  - `PORT=3000`
  - `NODE_ENV=development`
  - `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/genz_db?schema=public`
  - `JWT_SECRET=<strong-random-secret-min-32-chars>`
  - `JWT_EXPIRES_IN=8h`
  - `UPLOAD_DIR=./uploads/projects`
  - `WHATSAPP_BUSINESS_NUMBER=923001234567` (digits-only normalized at runtime; startup fails if stripped digit count is `0`)
  - `EMAIL_ENABLED=false`
  - `EMAIL_FROM=no-reply@genz.example`
- **Windows Host Specifics:**
  - PostgreSQL `19.0` binaries reside at `C:\Program Files\PostgreSQL\19\bin\`. If port `5432` is not active via a Windows service, local development and test runners start a user-space `initdb`/`pg_ctl` cluster or connect to the running `docker-compose.yml` PostgreSQL `16`/`19` container.
  - Scripts use `npm.cmd` / `npx.cmd` in PowerShell environments where `.ps1` execution policy blocks `npm.ps1`.

### 1.4 Handlebars (`hbs`) Configuration & Helpers (`src/main.ts`)
- **View Engine & Partials:** `app.setBaseViewsDir(join(process.cwd(), 'views'))`, `app.setViewEngine('hbs')`, with partials registered from `views/partials/`.
- **URL Encoding Helper (`urlEncode`):** `src/main.ts` registers:
  ```typescript
  hbs.registerHelper('urlEncode', (value: unknown) =>
    encodeURIComponent(String(value ?? '')),
  );
  ```
  All `/contact` deep links in `.hbs` views MUST use `{{urlEncode ...}}` (e.g., `{{urlEncode title}}`, `{{urlEncode region}}`) so characters such as `&`, `#`, `+`, and spaces never split or truncate `referenceTitle` or `region` query parameters.

---

## 2. Database Specification (13 PostgreSQL Entities via Prisma)

### 2.1 Locked Enums

| Enum Name | Exact Values | Usage |
|---|---|---|
| `Role` | `ADMIN`, `TUTOR` | `User.role` |
| `Region` | `EUROPE`, `ASIA`, `GULF` | `IslamicProgram.region`, `Student.region` |
| `InquiryRegion` | `EUROPE`, `ASIA`, `GULF`, `OTHER` | `ContactInquiry.region` |
| `ServiceLine` | `RESEARCH`, `ACADEMIC_HELP`, `ISLAMIC_TEACHING`, `GENERAL` | `ContactInquiry.serviceLine` |
| `InquiryStatus` | `NEW`, `CONTACTED`, `ARCHIVED` | `ContactInquiry.status` |
| `ProjectTier` | `SEMESTER_PROJECT`, `FYP` | `AcademicProject.tier` |
| `MediaType` | `IMAGE`, `VIDEO` | `ProjectMedia.mediaType` |
| `ClassStatus` | `ACTIVE`, `PAUSED`, `COMPLETED` | `TuitionClass.status` |
| `AttendanceStatus` | `COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED` | `SessionNote.attendanceStatus` |
| `ChannelDispatchResult.status` | `READY`, `SENT`, `SKIPPED`, `FAILED` | Runtime TypeScript status returned by `INotificationChannel.dispatch()` |

### 2.2 Entity-Relationship Diagram (13 Entities)

```text
User (1) ────────── (0..1) TutorProfile
User (1) ────────── (0..N) AuditLog (actorUserId)

TutorProfile (1) ── (0..N) TuitionClass (tutorProfileId)
TutorProfile (1) ── (0..N) SessionNote (tutorProfileId)

TuitionClass (1) ── (0..N) ClassEnrollment ── (N..1) Student
TuitionClass (1) ── (0..N) ClassSchedule
TuitionClass (1) ── (0..N) SessionNote

AcademicProject (1) ── (0..N) ProjectMedia (onDelete: Cascade)

Standalone Domain Entities:
- ResearchArticle (id, slug, title, category, authors, abstract, externalLinks, ...)
- IslamicProgram  (id, slug, title, region, timezoneWindow, curriculum, languages, ...)
- ContactInquiry  (id, fullName, phone, email, country, region, serviceLine, referenceTitle, message, status, whatsappUrl, ...)
```

### 2.3 Complete Entity & Field Specification (Exact Locked Names)

1. **`User`**
   - `id` (`String @id @default(cuid())`)
   - `email` (`String @unique`)
   - `passwordHash` (`String` — `bcryptjs` hash, cost >= 10)
   - `fullName` (`String`)
   - `role` (`Role`: `ADMIN` | `TUTOR`)
   - `isActive` (`Boolean @default(true)`)
   - `createdAt` (`DateTime @default(now())`), `updatedAt` (`DateTime @updatedAt`)
   - Relations: `tutorProfile TutorProfile?`, `auditLogs AuditLog[]`

2. **`TutorProfile`**
   - `id` (`String @id @default(cuid())`)
   - `userId` (`String @unique`, FK -> `User.id` onDelete Cascade)
   - `specialization` (`String`)
   - `bio` (`String`)
   - `languages` (`String[]`)
   - `timezone` (`String`, IANA e.g. `Asia/Karachi`, `Europe/London`)
   - `isActive` (`Boolean @default(true)`)
   - `createdAt`, `updatedAt`
   - Relations: `user User`, `tuitionClasses TuitionClass[]`, `sessionNotes SessionNote[]`

3. **`Student`**
   - `id` (`String @id @default(cuid())`)
   - `fullName` (`String`)
   - `email` (`String?`)
   - `guardianContact` (`String?`)
   - `country` (`String`)
   - `region` (`Region`: `EUROPE` | `ASIA` | `GULF`)
   - `timezone` (`String`, IANA)
   - `programTrack` (`String`)
   - `isActive` (`Boolean @default(true)`)
   - `createdAt`, `updatedAt`
   - Relations: `enrollments ClassEnrollment[]`

4. **`TuitionClass`**
   - `id` (`String @id @default(cuid())`)
   - `title` (`String`)
   - `subject` (`String`)
   - `region` (`Region`: `EUROPE` | `ASIA` | `GULF`)
   - `tutorProfileId` (`String`, FK -> `TutorProfile.id`) — **Locked name; never `tutorId`**
   - `meetingUrl` (`String`, validated `http://` or `https://`) — **Locked name**
   - `status` (`ClassStatus @default(ACTIVE)`)
   - `createdAt`, `updatedAt`
   - Relations: `tutorProfile TutorProfile`, `enrollments ClassEnrollment[]`, `schedules ClassSchedule[]`, `sessionNotes SessionNote[]`
   - Index: `@@index([tutorProfileId])`

5. **`ClassEnrollment`**
   - `id` (`String @id @default(cuid())`)
   - `tuitionClassId` (`String`, FK -> `TuitionClass.id` onDelete Cascade)
   - `studentId` (`String`, FK -> `Student.id` onDelete Cascade)
   - `enrolledAt` (`DateTime @default(now())`)
   - `isActive` (`Boolean @default(true)`)
   - Constraint: `@@unique([tuitionClassId, studentId])`

6. **`ClassSchedule`**
   - `id` (`String @id @default(cuid())`)
   - `tuitionClassId` (`String`, FK -> `TuitionClass.id` onDelete Cascade)
   - `dayOfWeek` (`Int` — `0` Sunday through `6` Saturday)
   - `startTimeUtc` (`String` — `HH:mm` 24-hour UTC format, e.g., `"17:30"`)
   - `durationMinutes` (`Int` — `15..240`)
   - `tutorTimezone` (`String`, IANA)
   - `studentTimezone` (`String`, IANA)
   - `isRecurring` (`Boolean @default(true)`)
   - `effectiveFrom` (`DateTime`)
   - `createdAt`, `updatedAt`
   - Index: `@@index([tuitionClassId, dayOfWeek])`

7. **`SessionNote`**
   - `id` (`String @id @default(cuid())`)
   - `tuitionClassId` (`String`, FK -> `TuitionClass.id` onDelete Cascade)
   - `tutorProfileId` (`String`, FK -> `TutorProfile.id`) — **Locked name; never `tutorId`**
   - `sessionDate` (`DateTime`)
   - `attendanceStatus` (`AttendanceStatus`)
   - `topicsCovered` (`String`)
   - `homework` (`String?`)
   - `notes` (`String`)
   - `createdAt`, `updatedAt`
   - Indexes: `@@index([tutorProfileId, sessionDate])`, `@@index([tuitionClassId])`

8. **`ResearchArticle`** (Locked entity name)
   - `id` (`String @id @default(cuid())`)
   - `slug` (`String @unique`)
   - `title` (`String`)
   - `category` (`String`)
   - `authors` (`String`)
   - `abstract` (`String`)
   - `publishedDate` (`DateTime`)
   - `externalLinks` (`Json` — array of `{ label: string, url: string }`, every `url` validated `http://` or `https://`)
   - `isPublished` (`Boolean @default(true)`)
   - `createdAt`, `updatedAt`
   - Index: `@@index([isPublished, category])`

9. **`AcademicProject`**
   - `id` (`String @id @default(cuid())`)
   - `slug` (`String @unique`)
   - `title` (`String`)
   - `tier` (`ProjectTier`: `SEMESTER_PROJECT` | `FYP`)
   - `domain` (`String`)
   - `techStack` (`String[]`)
   - `summary` (`String`)
   - `deliverables` (`String`)
   - `isPublished` (`Boolean @default(true)`)
   - `createdAt`, `updatedAt`
   - Relations: `media ProjectMedia[]`
   - Index: `@@index([isPublished, tier])`

10. **`ProjectMedia`**
    - `id` (`String @id @default(cuid())`)
    - `academicProjectId` (`String`, FK -> `AcademicProject.id` onDelete Cascade)
    - `mediaType` (`MediaType`: `IMAGE` | `VIDEO`)
    - `fileName` (`String` — server UUID filename `<uuid>.<ext>`)
    - `originalName` (`String`)
    - `mimeType` (`String`)
    - `sizeBytes` (`Int`)
    - `publicUrl` (`String` — `/uploads/projects/<uuid>.<ext>`)
    - `caption` (`String?`)
    - `sortOrder` (`Int @default(0)`)
    - `createdAt` (`DateTime @default(now())`)
    - Index: `@@index([academicProjectId, sortOrder])`

11. **`IslamicProgram`**
    - `id` (`String @id @default(cuid())`)
    - `slug` (`String @unique`)
    - `title` (`String`)
    - `region` (`Region`: `EUROPE` | `ASIA` | `GULF`)
    - `timezoneWindow` (`String`)
    - `ageGroup` (`String`)
    - `languages` (`String[]`)
    - `curriculumSummary` (`String`)
    - `trialCtaLabel` (`String @default("Book Free Trial")`)
    - `isPublished` (`Boolean @default(true)`)
    - `createdAt`, `updatedAt`
    - Index: `@@index([isPublished, region])`

12. **`ContactInquiry`**
    - `id` (`String @id @default(cuid())`)
    - `fullName` (`String`)
    - `phone` (`String`)
    - `email` (`String?`)
    - `country` (`String`)
    - `region` (`InquiryRegion @default(OTHER)`)
    - `serviceLine` (`ServiceLine`)
    - `referenceTitle` (`String?`)
    - `message` (`String`)
    - `status` (`InquiryStatus @default(NEW)` — `NEW` | `CONTACTED` | `ARCHIVED`)
    - `whatsappUrl` (`String`)
    - `channelSummary` (`Json?` — stored snapshot of `ChannelDispatchResult[]`)
    - `createdAt`, `updatedAt`
    - Index: `@@index([status, serviceLine, region])`

13. **`AuditLog`**
    - `id` (`String @id @default(cuid())`)
    - `actorUserId` (`String`, FK -> `User.id`)
    - `actorEmail` (`String`)
    - `actorRole` (`Role`)
    - `action` (`String` — e.g., `CREATE_SESSION_NOTE`, `UPDATE_SESSION_NOTE`, `UPLOAD_PROJECT_MEDIA`, `CREATE_TUTOR`, `UPDATE_INQUIRY_STATUS`)
    - `entityType` (`String` — e.g., `SessionNote`, `AcademicProject`, `ResearchArticle`, `TuitionClass`, `TutorProfile`, `ContactInquiry`)
    - `entityId` (`String`)
    - `summary` (`String`)
    - `metadata` (`Json?`)
    - `createdAt` (`DateTime @default(now())`)
    - Index: `@@index([entityType, createdAt])`, `@@index([actorUserId, createdAt])`

---

## 3. Authentication, RBAC & Anti-IDOR Security Specification

### 3.1 Token Issuance & Verification
- **Password Verification & Active Account Check:** `bcryptjs.compare(plain, user.passwordHash)` using cost factor `>= 10` on creation/seed. Inactive users (`User.isActive === false`) are rejected with `401 Unauthorized` at `POST /api/auth/login`. Additionally, `JwtAuthGuard` / `JwtStrategy` verifies live `User.isActive === true` from PostgreSQL on protected requests so deactivated accounts fail immediately with `401 Unauthorized`.
- **JWT Payload:** `{ sub: user.id, email: user.email, role: user.role, tutorProfileId: user.tutorProfile?.id ?? null }`.
- **Token Transport (Dual Support):**
  1. `HttpOnly`, `SameSite=Lax`, `Path=/` cookie named **`genz_token`** (`Secure: NODE_ENV === 'production'`), set on `POST /api/auth/login` and cleared on `POST /api/auth/logout`.
  2. `Authorization: Bearer <jwt>` header for programmatic API clients and Supertest integration tests.
- **Extraction Order:** Extract Bearer token if present; otherwise fall back to `req.cookies['genz_token']`. Missing, malformed, expired, or deactivated-user tokens trigger `401 Unauthorized`.

### 3.2 Locked SSR vs API `401` / `403` Semantics

| Target Route | Unauthenticated Request | Authenticated `TUTOR` | Authenticated `ADMIN` |
|---|---|---|---|
| `GET /api/tutor/*` (read/inspection) | JSON `401 Unauthorized` | `200 OK` scoped strictly to `req.user.tutorProfileId` (`403` if `tutorProfileId === null` or foreign `:classId`) | `200 OK` across all active tutors (or filtered via optional `?tutorProfileId=<id>`) |
| `POST /api/tutor/session-notes`, `PATCH /api/tutor/session-notes/:id` (write) | JSON `401 Unauthorized` | `201`/`200` if `req.user.tutorProfileId` owns target class/note; JSON `403 Forbidden` if foreign or `null` | `403 Forbidden` when `req.user.tutorProfileId === null` (session notes are authored by the assigned Tutor) |
| `GET`, `POST`, `PATCH`, `DELETE /api/admin/*` | JSON `401 Unauthorized` | JSON `403 Forbidden` | `200`/`201` |
| SSR `GET /tutor` | HTTP `401` rendering HTML `views/auth/unauthorized.hbs` with direct link `<a href="/login?next=/tutor">` | HTTP `200` rendering `views/tutor/dashboard.hbs` (own `tutorProfileId` only) | HTTP `200` rendering `views/tutor/dashboard.hbs` (read/inspection mode; optional `?tutorProfileId=<id>`) |
| SSR `GET /admin` | HTTP `401` rendering HTML `views/auth/unauthorized.hbs` with direct link `<a href="/login?next=/admin">` | HTTP `403` rendering HTML `views/auth/forbidden.hbs` | HTTP `200` rendering `views/admin/dashboard.hbs` |

> **Architectural Rationale & Open Redirect Protection:** Returning HTTP `401` (with an HTML page containing a prominent `/login?next=...` link) on unauthenticated SSR `/tutor` and `/admin` satisfies both `AC4.1` automated HTTP `401` assertions and human browser navigation without masking the unauthorized status behind a `302` redirect. Both `GET /login` and post-login redirect handling validate `?next=` strictly: accept **only** relative paths matching `/^\/[^/\\]/` (rejecting `http://`, `https://`, `//`, `\`, or non-leading-slash values), falling back to `/admin` (for `ADMIN`) or `/tutor` (for `TUTOR`) when `?next=` is absent or invalid.

### 3.3 Role-Aware Ownership & Inspection Enforcement (`TutorService`)
- **`Role.TUTOR` (Strict Anti-IDOR Isolation):**
  - `TutorService` resolves `tutorProfileId` strictly from `req.user.tutorProfileId` (verified JWT / DB `TutorProfile`). If `req.user.tutorProfileId` is `null` or missing, `TutorService` throws `ForbiddenException` (`403 Forbidden`).
  - `TutorService` NEVER accepts `tutorProfileId` from request body, query params (`?tutorProfileId=` is strictly ignored for `Role.TUTOR`), or path params.
  - Every read query (`getDashboard`, `getClasses`, `getSchedules`, `getSessionNotes`) filters strictly by `where: { tutorProfileId }`.
  - Every single-resource read or write action (`GET /api/tutor/classes/:classId/students`, `POST /api/tutor/session-notes`, `PATCH /api/tutor/session-notes/:id`) loads the target `TuitionClass` or `SessionNote`, verifies `record.tutorProfileId === req.user.tutorProfileId`, and throws `ForbiddenException` (`403 Forbidden`) on any foreign `classId` or `sessionNoteId`.
- **`Role.ADMIN` (Read/Inspection Mode & Write Guard):**
  - Permitted on read/inspection routes (`GET /tutor`, `GET /api/tutor/dashboard`, `GET /api/tutor/classes`, `GET /api/tutor/classes/:classId/students`, `GET /api/tutor/schedules`, `GET /api/tutor/session-notes`), optionally accepting `?tutorProfileId=<id>` to inspect a specific tutor (this query parameter is honored ONLY for `Role.ADMIN` and ignored for `Role.TUTOR`).
  - On `GET /api/tutor/dashboard`, when `ADMIN` has `req.user.tutorProfileId === null` and no `?tutorProfileId=` is supplied, `tutorProfile` is `null` and `classes`, `upcomingSchedules`, and `stats` aggregate across all active tutors (when `?tutorProfileId=<id>` is supplied, `tutorProfile` and collections filter to that tutor).
  - On write routes (`POST /api/tutor/session-notes`, `PATCH /api/tutor/session-notes/:id`), `ADMIN` without a `tutorProfileId` (`req.user.tutorProfileId === null`) receives `403 Forbidden` because session notes are authored by the assigned Tutor. (If an `ADMIN` user has an assigned `TutorProfile`, own-profile ownership applies.)

---

## 4. Local Media Storage & Streaming Specification

### 4.1 Upload Rules (`StorageModule`)
- **Storage Directory:** `UPLOAD_DIR` defaulting to `./uploads/projects` (resolved via `path.resolve(process.cwd(), uploadDir)`), created recursively on app boot (`fs.mkdirSync(..., { recursive: true })`).
- **Allowed Extensions & MIME Types (Strict Allowlist):**
  - **Images (`MediaType.IMAGE`):** `.jpg`, `.jpeg`, `.png`, `.webp` matching `image/jpeg`, `image/png`, `image/webp` — Max size: **`10 MB`** (`10 * 1024 * 1024` bytes).
  - **Videos (`MediaType.VIDEO`):** `.mp4`, `.webm` matching `video/mp4`, `video/webm` — Max size: **`100 MB`** (`100 * 1024 * 1024` bytes).
- **Explicit Security Blocks:**
  - `.svg` (`image/svg+xml`) and all executable/script MIME types (`.html`, `.js`, `.sh`, `.exe`, `.php`) are **explicitly rejected with `400 Bad Request`** to prevent stored XSS.
  - Client-supplied `originalname` is sanitized strictly for display metadata (`ProjectMedia.originalName`); disk filename is ALWAYS generated server-side as `<uuidv4><normalizedExt>`.
  - Path resolution asserts `resolvedFilePath.startsWith(resolvedUploadDir + path.sep)` to block `../` traversal.

### 4.2 Range-Capable Media Serving & Cleanup
- **Serving Route:** `GET /uploads/projects/:filename` validates `filename` strictly against `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|webm)$/i` (else `400`/`404`), sets `X-Content-Type-Options: nosniff` and explicit `Content-Type`, and supports HTTP `Range: bytes=start-end` requests returning **`206 Partial Content`** with `Accept-Ranges: bytes`, `Content-Range`, and `Content-Length` for smooth HTML5 `<video controls>` seeking, or `200 OK` when no `Range` header is present.
- **Disk Cleanup on Delete:** `DELETE /api/admin/projects/:id/media/:mediaId` and `DELETE /api/admin/projects/:id` unlink the corresponding disk files inside `UPLOAD_DIR` inside/after database deletion (ignoring `ENOENT` safely if file was manually removed).

---

## 5. Extensible Notification & WhatsApp Contact Specification

### 5.1 Persistence-First Dispatch Sequence
When `POST /api/public/inquiries` receives a valid `CreateInquiryDto`:
1. `ContactService` normalizes `WHATSAPP_BUSINESS_NUMBER` (digits only) and formats the deterministic inquiry message text (`Name`, `Phone`, `Email`, `Country`, `Region`, `Service`, `Reference`, `Message`), URL-encoded via `encodeURIComponent(...)` and capped so message payload remains `<= 1500` characters.
2. `ContactService` creates the `ContactInquiry` row in PostgreSQL **first** (`status: InquiryStatus.NEW`, `whatsappUrl: https://wa.me/<digits>?text=<encoded>`).
3. `ContactService` invokes `ContactDispatcher.dispatch(payload)` which iterates over `@Inject(NOTIFICATION_CHANNELS) channels: INotificationChannel[]`.
4. Enabled channels execute (`WhatsAppChannelService` returns `{ channel: 'whatsapp', status: 'READY', redirectUrl }`); disabled channels return `{ channel: 'email', status: 'SKIPPED' }` without failing the request.
5. `ContactService` updates `ContactInquiry.channelSummary` and returns `201 Created` with `{ inquiry, whatsappUrl, channelResults }`.

### 5.2 Locked `INotificationChannel` TypeScript Contract

```typescript
export const NOTIFICATION_CHANNELS = Symbol('NOTIFICATION_CHANNELS');

export interface InquiryPayload {
  inquiryId: string;
  fullName: string;
  phone: string;
  email?: string;
  country: string;
  region?: 'EUROPE' | 'ASIA' | 'GULF' | 'OTHER';
  serviceLine: 'RESEARCH' | 'ACADEMIC_HELP' | 'ISLAMIC_TEACHING' | 'GENERAL';
  referenceTitle?: string;
  message: string;
}

export interface ChannelDispatchResult {
  channel: string;
  status: 'READY' | 'SENT' | 'SKIPPED' | 'FAILED';
  redirectUrl?: string;
  error?: string;
}

export interface INotificationChannel {
  readonly name: string;
  isEnabled(): boolean;
  dispatch(payload: InquiryPayload): Promise<ChannelDispatchResult>;
}
```

- **`WhatsAppChannelService`:** Always enabled (`isEnabled() => true`), constructs `https://wa.me/<digits>?text=<encoded>`, returns `status: 'READY'`.
- **`EmailChannelService`:** Controlled by `EMAIL_ENABLED` env flag (`isEnabled() => configService.get('EMAIL_ENABLED') === 'true'`). When `false` (default), `ContactDispatcher` records `status: 'SKIPPED'`. Enabling email later requires only setting `EMAIL_ENABLED=true` and providing SMTP/API transport credentials inside `EmailChannelService.dispatch()`—zero changes to `ContactController`, `ContactService`, or `/contact` frontend.

---

## 6. Complete SSR & REST API Contracts

### 6.1 Public SSR & API Endpoints

| Method & Path | Query / Body Parameters | Response & Validation Rules |
|---|---|---|
| `GET /health` | None | `200 OK`: `{ status: 'ok', database: 'up', timestamp }` (executes `SELECT 1` via Prisma) |
| `GET /` | None | `200 OK` HTML (`views/public/home.hbs`) — 6-chapter storytelling landing page |
| `GET /research` | `?category=&q=` | `200 OK` HTML (`views/public/research.hbs`) — published `ResearchArticle` list + filters |
| `GET /projects` | `?tier=SEMESTER_PROJECT` or `FYP`, `&q=` | `200 OK` HTML (`views/public/projects.hbs`) — published `AcademicProject` + `ProjectMedia` |
| `GET /islamic-teaching` | `?region=EUROPE`, `ASIA`, or `GULF` | `200 OK` HTML (`views/public/islamic-teaching.hbs`) — 3 regional tabs & tracks |
| `GET /contact` | `?serviceLine=&region=&referenceTitle=` | `200 OK` HTML (`views/public/contact.hbs`) — pre-populated contact form |
| `GET /login` | `?next=` (validated relative path `/^\/[^/\\]/`; rejects `http://`, `https://`, `//`, `\`; fallback `/admin` or `/tutor`) | `200 OK` HTML (`views/auth/login.hbs`) |
| `GET /api/public/research` | `category?: string`, `q?: string` | `200 OK` JSON array of published `ResearchArticle` records |
| `GET /api/public/projects` | `tier?: ProjectTier`, `q?: string` | `200 OK` JSON array of published `AcademicProject` records including `media[]` |
| `GET /api/public/islamic-programs` | `region?: Region` | `200 OK` JSON array of published `IslamicProgram` records |
| `POST /api/public/inquiries` | `CreateInquiryDto`: `fullName` (2..120), `phone` (6..30), `email?` (`@IsEmail`), `country` (2..80), `region?` (`InquiryRegion`), `serviceLine` (`ServiceLine`), `referenceTitle?` (<= 200), `message` (10..2000) | `201 Created`: `{ inquiry, whatsappUrl, channelResults }` or `400 Bad Request` on DTO validation failure |

### 6.2 Auth API Endpoints

| Method & Path | Request | Response |
|---|---|---|
| `POST /api/auth/login` | `{ email: string, password: string }` | `200 OK`: sets `genz_token` `HttpOnly` cookie, returns `{ user: { id, email, fullName, role, tutorProfileId } }` or `401 Unauthorized` (including inactive `User.isActive === false`) |
| `POST /api/auth/logout` | Authenticated or unauthenticated | `200 OK`: clears `genz_token` cookie (`{ ok: true }`) |
| `GET /api/auth/me` | Cookie `genz_token` or Bearer JWT | `200 OK`: `{ user }` or `401 Unauthorized` |

### 6.3 Tutor Portal Endpoints (`Role.TUTOR` Scoped by `tutorProfileId`; `Role.ADMIN` Read/Inspection)

| Method & Path | Input / Params | Response & Security Rule |
|---|---|---|
| `GET /tutor` | Session/JWT; optional `?tutorProfileId=<id>` (`ADMIN` only, ignored for `TUTOR`) | `200` HTML `views/tutor/dashboard.hbs`; `401` HTML `unauthorized.hbs` (`<a href="/login?next=/tutor">`) |
| `GET /api/tutor/dashboard` | Optional `?tutorProfileId=<id>` (`ADMIN` only, ignored for `TUTOR`) | `200`: `{ tutorProfile, stats, classes, upcomingSchedules }` (`tutorProfile` is `null` and collections aggregate across all active tutors when `ADMIN` has `tutorProfileId === null` and omits `?tutorProfileId=`); `403` if `TUTOR` has `tutorProfileId === null`; `401` if unauthenticated |
| `GET /api/tutor/classes` | Optional `?tutorProfileId=<id>` (`ADMIN` only, ignored for `TUTOR`) | `200`: array of `TuitionClass` (`meetingUrl`, `schedules`, enrolled count) scoped to `req.user.tutorProfileId` for `TUTOR` or all/filtered for `ADMIN`; `401` |
| `GET /api/tutor/classes/:classId/students` | `:classId` | `200`: enrolled `Student[]` for class (`ADMIN` permitted on any class; `TUTOR` restricted to own `tutorProfileId`, `403` on foreign `:classId`); `401` |
| `GET /api/tutor/schedules` | Optional `?tutorProfileId=<id>` (`ADMIN` only, ignored for `TUTOR`) | `200`: `ClassSchedule[]` (`dayOfWeek`, `startTimeUtc`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`); `401` |
| `GET /api/tutor/session-notes` | `?classId=`; optional `?tutorProfileId=<id>` (`ADMIN` only, ignored for `TUTOR`) | `200`: `SessionNote[]` strictly where `tutorProfileId === req.user.tutorProfileId` for `TUTOR`, or all/filtered for `ADMIN`; `401` |
| `POST /api/tutor/session-notes` | `{ tuitionClassId, sessionDate, attendanceStatus, topicsCovered, homework?, notes }` | `201`: created `SessionNote` + writes `AuditLog`; `403` if `tuitionClassId` is foreign (`TUTOR`) or caller lacks a `tutorProfileId` (`ADMIN` without `TutorProfile`); `400`; `401` |
| `PATCH /api/tutor/session-notes/:id` | `{ attendanceStatus?, topicsCovered?, homework?, notes? }` | `200`: updated `SessionNote` + writes `AuditLog`; `403` if foreign note (`TUTOR`) or caller lacks a `tutorProfileId` (`ADMIN` without `TutorProfile`); `401` |

### 6.4 Admin Portal Endpoints (`Role.ADMIN` Only — `TUTOR` Receives `403`, Unauthenticated Receives `401`)

| Method & Path | Purpose & Key Validations |
|---|---|
| `GET /admin` | SSR Admin Console (`200` HTML, `401` HTML if unauthenticated, `403` HTML if `TUTOR`) |
| `GET /api/admin/analytics` | Aggregate KPIs: published articles, projects, media count, active tutors, active students, inquiries grouped by `serviceLine`, `region`, and `status`, session note counts, and overall `adherenceRatePct = totalNotes === 0 ? 0 : Math.round((completedCount / totalNotes) * 1000) / 10` |
| `GET /api/admin/monitoring` | Query `?tutorProfileId=&attendanceStatus=&from=&to=`: returns `{ adherenceByTutor[], sessionNotes[], auditLogs[] }` with expected weekly slot counts vs logged status breakdown (`COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED`) and `adherenceRatePct = totalNotes === 0 ? 0 : Math.round((completedCount / totalNotes) * 1000) / 10` |
| `GET /api/admin/projects`, `POST /api/admin/projects`, `PATCH /api/admin/projects/:id`, `DELETE /api/admin/projects/:id` | CRUD `AcademicProject` (`tier`: `SEMESTER_PROJECT` or `FYP`, `techStack[]`, `isPublished`); `DELETE /api/admin/projects/:id` cleans up local media files + writes `AuditLog` |
| `POST /api/admin/projects/:id/media` | `multipart/form-data` (`file`, `caption?`, `sortOrder?`); validates allowlist & size; saves to `./uploads/projects`; creates `ProjectMedia` + writes `AuditLog` |
| `DELETE /api/admin/projects/:id/media/:mediaId` | Removes `ProjectMedia` record + unlinks disk file + writes `AuditLog` |
| `GET /api/admin/research`, `POST /api/admin/research`, `PATCH /api/admin/research/:id`, `DELETE /api/admin/research/:id` | CRUD `ResearchArticle`; validates `externalLinks` array (`{ label, url }` with `http://` or `https://` protocol check) + writes `AuditLog` |
| `GET /api/admin/islamic-programs`, `POST /api/admin/islamic-programs`, `PATCH /api/admin/islamic-programs/:id` | Manage `IslamicProgram` (`region`: `EUROPE`, `ASIA`, or `GULF`; deactivation/unpublishing is handled via `PATCH /api/admin/islamic-programs/:id` with `{ isPublished: false }`) + writes `AuditLog` |
| `GET /api/admin/tutors`, `POST /api/admin/tutors`, `PATCH /api/admin/tutors/:id` | Create/update `User` (`role: TUTOR`, `bcryptjs` hash) + `TutorProfile` + writes `AuditLog`. On `PATCH /api/admin/tutors/:id`, `isActive` updates atomically update both `TutorProfile.isActive` and `User.isActive` inside a `prisma.$transaction(...)` so deactivated tutors fail login and `JwtAuthGuard` with `401` |
| `GET /api/admin/students`, `POST /api/admin/students`, `PATCH /api/admin/students/:id` | Create/update `Student` (`region`, `timezone`, `programTrack`, `isActive`) + writes `AuditLog` |
| `GET /api/admin/classes`, `POST /api/admin/classes`, `PATCH /api/admin/classes/:id`, `DELETE /api/admin/classes/:id` | CRUD `TuitionClass` (`tutorProfileId`, `meetingUrl` validated `http://` or `https://`, `studentIds[]` enrollments, `status`) + writes `AuditLog` |
| `POST /api/admin/classes/:id/schedules` | Add `ClassSchedule` slot (`dayOfWeek` `0..6`, `startTimeUtc` `HH:mm`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`) + writes `AuditLog` |
| `GET /api/admin/inquiries`, `PATCH /api/admin/inquiries/:id` | List/filter `ContactInquiry` (`serviceLine`, `region`, `status`) and update `status` (`NEW`, `CONTACTED`, or `ARCHIVED`) + writes `AuditLog` |

---

## 7. Idempotent Seed Data Specification (`prisma/seed.ts`)

`prisma/seed.ts` MUST be safe to execute repeatedly (`upsert` by `email` / `slug` / deterministic IDs) without creating duplicate records or failing on re-runs. Minimum seeded dataset:
- **Users & Tutors:**
  - 1 `ADMIN` (`admin@genz.test`)
  - `>= 2` `TUTOR` accounts (`tutor1@genz.test`, `tutor2@genz.test`) with distinct `TutorProfile` records, specializations, and timezones (`Asia/Karachi`, `Europe/London`), so cross-tutor anti-IDOR isolation can be tested directly.
- **Students & Tuition:**
  - `>= 4` `Student` records spanning `EUROPE`, `ASIA`, and `GULF` timezones.
  - `>= 3` `TuitionClass` records assigned across the seeded tutors with valid `https://` `meetingUrl` links, `ClassEnrollment` rows, `ClassSchedule` rows (`dayOfWeek`, `startTimeUtc`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`), and initial `SessionNote` rows across `COMPLETED`, `STUDENT_ABSENT`, and `RESCHEDULED` statuses.
- **Research Articles:**
  - `>= 4` published `ResearchArticle` entries across distinct categories with realistic abstracts, authors, and valid `externalLinks` (`[{ label, url }]`).
- **Academic Projects & Local Media:**
  - `>= 4` published `AcademicProject` entries covering both `SEMESTER_PROJECT` (e.g., 2) and `FYP` (e.g., 2), each linked to real local `ProjectMedia` files generated/copied into `./uploads/projects/` (both valid `.png`/`.jpg` images and a valid playable `.mp4` sample video). All seeded sample image and video files in `./uploads/projects/` MUST use deterministic 36-character UUID v4 filenames (e.g., `00000000-0000-4000-8000-000000000101.png`, `00000000-0000-4000-8000-000000000102.mp4`) matching `ProjectMedia.fileName` and `ProjectMedia.publicUrl` (`/uploads/projects/<uuid>.<ext>`) so every seeded asset satisfies the strict UUID v4 route regex in §4.2.
- **Islamic Programs:**
  - 3 published `IslamicProgram` entries—one each for `EUROPE`, `ASIA`, and `GULF` with authentic timezone windows and curricula.
- **Inquiries & Audit Logs:**
  - `>= 2` sample `ContactInquiry` rows (`NEW`, `CONTACTED`) and initial `AuditLog` entries for admin/tutor actions.
