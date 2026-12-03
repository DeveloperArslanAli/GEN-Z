# GENZ Company Website — Business & Product Requirement Document (BRD + PRD)

**Document ID:** `DOC-01`  
**Version:** `1.0.0`  
**Milestone:** M1 — Documentation Suite & Review Gate  
**Project Workspace:** `d:\Projects\GENZ`  
**Target Stack:** NestJS (`@nestjs/platform-express`) + Handlebars (`hbs`) SSR + PostgreSQL (`@prisma/adapter-pg` + `pg`) + Local Media Storage (`./uploads/projects`)

---

## 1. Executive Summary

GENZ is a multidisciplinary technology, academic, and educational services company serving clients globally across three core verticals:

1. **Research & Articles Write-up and Publishing:** Authoring, curating, and publishing technical/academic research articles (`ResearchArticle`) with structured abstracts, author credits, publication metadata, and verified external reference links (`externalLinks`).
2. **Academic Help (Semester Projects & Final Year Projects):** Showcasing practical software, engineering, and applied research projects (`AcademicProject`) across `SEMESTER_PROJECT` and `FYP` tiers, backed by locally persisted project demonstration videos (`VIDEO`) and screenshots/diagrams (`IMAGE`) (`ProjectMedia`).
3. **International Online Islamic Teaching Abroad:** Delivering structured one-on-one and small-group online Islamic education (`IslamicProgram`) tailored to families and learners in **Europe (`EUROPE`)**, **Asia (`ASIA`)**, and **Gulf (`GULF`)** regions across respective timezones and curricula.

The GENZ Company Website serves two tightly integrated purposes:
- **Client Outreach & Showcase:** Allow unauthenticated prospective clients (`User`) to inspect GENZ's real work across all three service pillars, understand GENZ's execution process through a clean light-white flat storytelling experience, and initiate an inquiry that persists in PostgreSQL (`ContactInquiry`) before opening a pre-filled WhatsApp conversation (`https://wa.me/<digits>?text=<encoded>`) backed by an extensible `INotificationChannel` abstraction ready for future email integration.
- **Role-Based Operations Portal:** Provide a strictly isolated tuition workspace (`/tutor`) for **Tutors (`TUTOR`)** to manage only their assigned classes, schedules, student rosters, external `meetingUrl` links, and `SessionNote` logs, while giving **Administrators (`ADMIN`)** full platform control (`/admin`) over portfolio publishing, media uploads, user/class provisioning, platform analytics, inquiry triage, and complete cross-tutor monitoring (`AuditLog` + schedule adherence).

---

## 2. Business Requirement Document (BRD)

### 2.1 Business Vision & Problem Statement
Prospective clients seeking research support, semester/FYP engineering mentorship, or trustworthy online Islamic tutors abroad need immediate, verifiable proof of capability before initiating contact. Relying on scattered social links or static brochures causes lead drop-off, obscures GENZ's breadth across three specialized pillars, and provides no operational accountability for ongoing tuition delivery.

The GENZ platform resolves this by unifying:
1. **Credibility through Public Proof:** Publicly browsable research articles with external references, semester/FYP project demos with playable local video and image galleries, and region-specific Islamic teaching tracks.
2. **Frictionless WhatsApp-First Lead Capture:** Prospective clients submit structured inquiries on `/contact` without creating an account. Every inquiry is stored reliably in PostgreSQL first, then routed immediately to WhatsApp via a pre-filled `wa.me` link—while decoupling channel delivery behind `INotificationChannel` so an email channel (`EmailChannelService`) can be activated later with zero caller rewrites.
3. **Operational Governance & Tutor Accountability:** Tutors focus solely on teaching their assigned students without exposure to administrative controls or unrelated student data, while Admins maintain end-to-end visibility over tutor session notes, schedule adherence, and immutable audit trails.

### 2.2 Business Objectives & Key Performance Indicators (KPIs)

| Objective ID | Business Objective | Measurable KPI / Target | Supported By |
|---|---|---|---|
| `BO-01` | Establish transparent public proof across all 3 service verticals | 100% of active service pillars (`RESEARCH`, `ACADEMIC_HELP`, `ISLAMIC_TEACHING`) inspectable without login; >= 4 seeded articles, >= 4 seeded projects with playable media, and 3 regional Islamic programs | `/`, `/research`, `/projects`, `/islamic-teaching` |
| `BO-02` | Maximize client inquiry conversion with zero lost leads | 100% of validated `/contact` submissions persisted in PostgreSQL (`ContactInquiry`) prior to generating `https://wa.me/<digits>?text=<encoded>` redirect URL | `/contact`, `POST /api/public/inquiries`, `WhatsAppChannelService` |
| `BO-03` | Future-proof outreach notifications for email expansion | Zero changes required in `ContactService` or public UI when enabling `EmailChannelService` (`EMAIL_ENABLED=true`) alongside `WhatsAppChannelService` | `INotificationChannel`, `ContactDispatcher` |
| `BO-04` | Enforce strict tenant/tutor data isolation for tuition operations | 0 cross-tutor data leaks; 100% of unauthenticated portal requests rejected (`401`) and 100% of unauthorized/foreign resource requests rejected (`403`) | `JwtAuthGuard`, `RolesGuard`, `tutorProfileId` scoping |
| `BO-05` | Provide full administrative oversight & tutor monitoring | 100% of tutor session note mutations logged in `AuditLog`; Admin dashboard surfaces adherence rates, cross-tutor notes, and platform KPIs | `/admin`, `GET /api/admin/monitoring`, `GET /api/admin/analytics` |

### 2.3 Three Company Service Pillars (Business Scope)

#### Pillar 1: Research & Articles Write-up and Publishing (`ServiceLine.RESEARCH`)
- **Business Goal:** Showcase GENZ's scholarly and technical writing capabilities to academic researchers, graduate students, and industry clients.
- **Public Offering:** Browsable and searchable catalog of published `ResearchArticle` entries showing title, category, authors, publication date, structured abstract, and external reference/publication links (`externalLinks`: array of `{ label, url }`).
- **Conversion Path:** Each article card includes an `"Inquire About Similar Research"` CTA linking to `/contact?serviceLine=RESEARCH&referenceTitle=<articleTitle>`.

#### Pillar 2: Academic Help — Semester Projects & Final Year Projects (`ServiceLine.ACADEMIC_HELP`)
- **Business Goal:** Demonstrate practical engineering competence across university-level coursework and capstone systems.
- **Public Offering:** Filterable showcase of `AcademicProject` entries segmented into two explicit tiers (`ProjectTier`):
  - `SEMESTER_PROJECT`: Focused mid-program software, hardware, or data projects.
  - `FYP`: Comprehensive Final Year Projects / capstones with architecture depth.
- **Media Proof:** Each project renders locally stored `ProjectMedia` attachments—both `IMAGE` galleries (screenshots, architecture diagrams) and `VIDEO` demonstrations (HTML5 `<video controls>` playback via Range-capable streaming from `/uploads/projects/:filename`)—persisting across server restarts.
- **Conversion Path:** Each project includes a `"Request Similar Project"` CTA linking to `/contact?serviceLine=ACADEMIC_HELP&referenceTitle=<projectTitle>`.

#### Pillar 3: International Online Islamic Teaching Abroad (`ServiceLine.ISLAMIC_TEACHING`)
- **Business Goal:** Attract international families and adult learners in diaspora and Muslim-majority hubs needing structured online Quranic, Tajweed, Hifz, Arabic, and Islamic Studies instruction.
- **Regional Segmentation (`Region`):**
  - `EUROPE`: Tailored for UK & European learners (e.g., `GMT` / `CET` / `CEST` evening and weekend scheduling, English/multilingual instruction).
  - `ASIA`: Tailored for South/Southeast Asian learners (e.g., `PKT` / `IST` / `SGT` / `MYT` flexible after-school slots).
  - `GULF`: Tailored for GCC learners in UAE, Saudi Arabia, Qatar, Kuwait, Bahrain, and Oman (e.g., `AST` / `GST` alignment, Arabic-first and bilingual tracks).
- **Public Offering:** Dedicated `/islamic-teaching` page with accessible regional tabs (`Europe`, `Asia`, `Gulf`), displaying curriculum summary, target age groups, languages, timezone windows, and `"Book Free Trial"` CTAs linking to `/contact?serviceLine=ISLAMIC_TEACHING&region=<REGION>&referenceTitle=<programTitle>`.

### 2.4 Stakeholders & User Personas

| Role / Persona | Authentication State | Primary Goals | Explicit Access Boundaries |
|---|---|---|---|
| **Prospective Client (`User` / Public Visitor)** | Unauthenticated (no account required) | Inspect GENZ's research articles, semester/FYP projects (watch demo videos/images), review Islamic teaching programs for Europe/Asia/Gulf, and contact GENZ via WhatsApp. | Full read access to public pages & `/api/public/*`; write access limited to `POST /api/public/inquiries`. Cannot access `/tutor`, `/admin`, `/api/tutor/*`, or `/api/admin/*`. |
| **Tuition Tutor (`Role.TUTOR`)** | Authenticated (`genz_token` cookie or Bearer JWT) | View only assigned `TuitionClass` records, weekly `ClassSchedule` slots (in both `tutorTimezone` and `studentTimezone`), enrolled `Student` roster for assigned classes, external `meetingUrl` links, and manage `SessionNote` records for their sessions. | Strictly isolated to records matching their own `tutorProfileId`. Zero access to `/admin`, `/api/admin/*`, other tutors' classes/students/notes, analytics, inquiries, or portfolio publishing. |
| **Platform Administrator (`Role.ADMIN`)** | Authenticated (`genz_token` cookie or Bearer JWT) | Manage all portfolio content (upload/delete local project videos & images, publish research articles, manage regional Islamic programs), provision tutors & students, assign classes/schedules/`meetingUrl`, view platform analytics, triage contact inquiries (`NEW`, `CONTACTED`, `ARCHIVED`), and perform complete cross-tutor monitoring. | Unrestricted platform access across `/admin`, `/api/admin/*`, and `/tutor` inspection views. All critical administrative and tutor note mutations are recorded in `AuditLog`. |

### 2.5 Business Rules & Scope Boundaries

#### In Scope
- Single-process NestJS web application serving both server-rendered HTML (`hbs`) and JSON REST APIs (`/api/*`) on a unified port (`3000`).
- Local PostgreSQL persistence via Prisma ORM (`@prisma/adapter-pg` + `pg`) with reproducible migrations and an idempotent seed script.
- Local disk media storage (`./uploads/projects`) for Admin-uploaded project images and videos, surviving server restarts.
- Pre-filled WhatsApp (`wa.me`) lead generation persisted in PostgreSQL (`ContactInquiry`) and wrapped in `INotificationChannel` for future email activation.
- Direct-in-code light-white flat UI design system with storytelling scroll animations (`prefers-reduced-motion` compliant) and zero external Google Stitch dependency.

#### Out of Scope (Explicitly Excluded in v1.0)
- Self-registration / public sign-up for clients, students, or tutors (accounts are provisioned exclusively by `ADMIN`).
- Built-in WebRTC audio/video classroom hosting (tutors launch external meeting platforms via `TuitionClass.meetingUrl` such as Zoom, Google Meet, or Teams).
- Live SMTP/API email transmission on contact submission (`EmailChannelService` is implemented and registered behind `EMAIL_ENABLED=false` ready for future activation without code refactoring).
- Cloud object storage (AWS S3/GCS) or third-party design-tool runtime integrations (no Google Stitch).
- Online payment gateway / automated tuition billing.

---

## 3. Product Requirement Document (PRD)

### 3.1 Product Architecture Overview
The GENZ Company Website operates as a modular NestJS monolith (`@nestjs/platform-express`):
- **Presentation Layer:** Server-side Handlebars (`hbs`) templates using a shared layout (`views/layouts/main.hbs`) and reusable partials (`navbar`, `footer`, `flash-alert`), styled with direct-in-code CSS (`tokens.css`, `base.css`, `animations.css`) and progressive vanilla JavaScript (`storytelling.js`, `contact.js`, `tutor.js`, `admin.js`).
- **API & Domain Layer:** Dedicated NestJS modules (`AuthModule`, `PublicModule`, `ContactModule`, `NotificationsModule`, `TutorModule`, `AdminModule`, `StorageModule`, `AuditModule`, `PrismaModule`) enforcing `class-validator` DTO validation, `JwtAuthGuard`, `RolesGuard`, and `tutorProfileId` anti-IDOR guards.
- **Persistence & Media Layer:** PostgreSQL relational schema (13 Prisma entities) + local filesystem directory (`./uploads/projects`) with Range-capable video/image delivery.

### 3.2 Role-Based Capability Matrix

| Capability Area | Public `User` | `TUTOR` | `ADMIN` |
|---|:---:|:---:|:---:|
| Browse `/`, `/research`, `/projects`, `/islamic-teaching`, `/contact` | Yes | Yes | Yes |
| Submit contact inquiry & receive `wa.me` link | Yes | Yes | Yes |
| Login / Logout / Inspect `/api/auth/me` | Login only (`401` on `/me`) | Yes | Yes |
| View own assigned classes, schedules, students & `meetingUrl` (`/tutor`) | No (`401`) | Yes (Own `tutorProfileId` only) | Yes (Inspect; optional `?tutorProfileId=`) |
| Create / Update `SessionNote` for assigned classes | No (`401`) | Yes (Own `tutorProfileId` only) | Read via Monitoring (`403` on write without `TutorProfile`) |
| View another tutor's classes, students, or session notes | No (`401`) | No (`403 Forbidden`) | Yes (Monitoring) |
| CRUD `AcademicProject` & upload/delete local `ProjectMedia` (video/image) | No (`401`) | No (`403 Forbidden`) | Yes |
| CRUD `ResearchArticle` (with `externalLinks`) & `IslamicProgram` | No (`401`) | No (`403 Forbidden`) | Yes |
| Create/manage `TutorProfile`, `Student`, `TuitionClass`, `ClassSchedule` | No (`401`) | No (`403 Forbidden`) | Yes |
| View platform analytics (`/api/admin/analytics`) | No (`401`) | No (`403 Forbidden`) | Yes |
| View complete tutor monitoring, adherence & `AuditLog` (`/api/admin/monitoring`) | No (`401`) | No (`403 Forbidden`) | Yes |
| View & update `ContactInquiry.status` (`NEW`, `CONTACTED`, `ARCHIVED`) | No (`401`) | No (`403 Forbidden`) | Yes |

### 3.3 Core Product User Flows

#### Flow 1: Public Client Outreach & WhatsApp Conversion
1. Visitor lands on `/` and scrolls through the 6-chapter storytelling narrative introducing GENZ's mission, three service pillars, 4-step engagement workflow, regional reach (`EUROPE`, `ASIA`, `GULF`), and contact CTA.
2. Visitor explores one or more verticals:
   - `/research`: Searches by keyword (`q`) or filters by `category`, reviews abstract/authors/date, opens external publication links (`externalLinks`), or clicks `"Inquire About Similar Research"`.
   - `/projects`: Switches between `All`, `SEMESTER_PROJECT`, and `FYP`, inspects local screenshot galleries (`<img>`) and plays demonstration videos (`<video controls>`), or clicks `"Request Similar Project"`.
   - `/islamic-teaching`: Switches regional tabs (`Europe`, `Asia`, `Gulf`), inspects timezone alignment and curriculum details, and clicks `"Book Free Trial"`.
3. Deep-links carry query parameters (`?serviceLine=...&region=...&referenceTitle=...`) into `/contact`, pre-populating the inquiry form.
4. Visitor fills required fields (`fullName`, `phone`, `country`, `serviceLine`, `message`) and optional fields (`email`, `region`, `referenceTitle`) and submits.
5. Backend validates the DTO, persists `ContactInquiry` in PostgreSQL with `status = NEW`, runs `ContactDispatcher.dispatch()` across registered `INotificationChannel` providers (`WhatsAppChannelService` returns `READY` with `redirectUrl`, `EmailChannelService` returns `SKIPPED` while `EMAIL_ENABLED=false`), and responds `201 Created`.
6. Frontend displays a confirmation banner, attempts `window.open(whatsappUrl, '_blank', 'noopener,noreferrer')`, and renders an explicit high-contrast `"Continue on WhatsApp"` fallback button (`<a id="whatsapp-cta-link">`) pointing to `https://wa.me/<digits>?text=<encoded>`.

#### Flow 2: Tutor Tuition Delivery (`/tutor`)
1. Tutor signs in at `/login` (`POST /api/auth/login` sets `HttpOnly` `genz_token` cookie) and navigates to `/tutor`.
2. Dashboard displays only classes where `TuitionClass.tutorProfileId` matches the authenticated tutor's `TutorProfile.id`.
3. Tutor views weekly `ClassSchedule` slots displaying `startTimeUtc`, `durationMinutes`, `tutorTimezone`, and `studentTimezone`, opens the enrolled `Student` roster per class, and launches the external classroom via `TuitionClass.meetingUrl`.
4. After or during a lesson, Tutor creates or edits a `SessionNote` (`COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED`, `topicsCovered`, `homework`, `notes`), which persists in PostgreSQL and appends an immutable `AuditLog` entry.
5. Attempting to access `/admin`, `/api/admin/*`, or another tutor's class/note ID returns strict `403 Forbidden`.

#### Flow 3: Admin Operations & Complete Tutor Monitoring (`/admin`)
1. Admin signs in at `/login` and opens `/admin`.
2. **Analytics Tab:** Inspects live counts and breakdowns (published articles, projects & media count, active tutors, enrolled students, inquiries by `serviceLine` and `region`, and overall session completion rate).
3. **Portfolio & Programs Management:** Publishes/edits `ResearchArticle` entries with validated `externalLinks`, manages `AcademicProject` entries and uploads local `IMAGE`/`VIDEO` files (`POST /api/admin/projects/:id/media`) that immediately appear on `/projects` and persist across restarts, and maintains `IslamicProgram` tracks for `EUROPE`, `ASIA`, and `GULF`.
4. **Tuition Provisioning:** Creates `TUTOR` user accounts + `TutorProfile` records, creates `Student` profiles, creates `TuitionClass` records linking tutor + enrolled students + `meetingUrl`, and assigns `ClassSchedule` slots.
5. **Inquiry Inbox:** Reviews submitted `ContactInquiry` leads, updates `status` (`NEW` -> `CONTACTED` -> `ARCHIVED`), and can trigger WhatsApp follow-up links.
6. **Complete Tutor Monitoring:** Filters by tutor, date range, or `AttendanceStatus` to inspect:
   - Per-tutor Schedule Adherence Table (expected weekly slot counts vs logged status breakdown across `COMPLETED`, `STUDENT_ABSENT`, `RESCHEDULED`, `MISSED`; `adherenceRatePct = totalNotes === 0 ? 0 : Math.round((completedCount / totalNotes) * 1000) / 10`; and last session timestamp).
   - Cross-Tutor `SessionNote` Inspector (all tutors' session notes, topics, homework).
   - Immutable `AuditLog` feed tracking system mutations across tutors and admins.

### 3.4 Release Acceptance Mapping (`ORIGINAL_REQUEST.md` Alignment)

| Original Requirement / AC | Covered By Product Feature(s) | Primary Document Verification |
|---|---|---|
| `R1` Documentation Suite First | `DOC-01..DOC-05` (`01-prd-brd.md`, `02-trd-srd.md`, `03-fr-nfr.md`, `04-ui-ux-spec.md`, `review-rubrics.md`) | `DR-01..DR-09` |
| `R2` Public 3 Service Pillars | `PUB-01..PUB-05` (`/`, `/research`, `/projects`, `/islamic-teaching`) | `UI-05`, E2E Public Suite |
| `R3` Role-Based Access (`Admin`, `Tutor`, `User`) | `AUTH-01..03`, `TUT-01..05`, `ADM-01..09` | `UI-07`, E2E RBAC & IDOR Suite |
| `R4` Light-White Flat UI + Storytelling + Extensible WhatsApp Contact | `PUB-01`, `CNT-01..04`, `tokens.css`, `animations.css`, `INotificationChannel` | `UI-01..UI-04`, `UI-06`, `UI-08` |
| `R5` NestJS + PostgreSQL + Local Media + Seed + Tests + Rubrics | `INF-01..04`, `VER-01..03`, `review-rubrics.md` | Jest Unit + Supertest E2E + Playwright |
