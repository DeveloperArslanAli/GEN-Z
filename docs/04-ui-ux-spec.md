# GENZ Company Website — UI & UX Specification

**Document ID:** `DOC-04`  
**Version:** `1.0.0`  
**Milestone:** M1 — Documentation Suite & Review Gate  
**Project Workspace:** `d:\Projects\GENZ`

---

## 1. Architectural Guarantee: Zero Google Stitch Dependency

GENZ Company Website is designed and built **100% directly in code** with **zero external Google Stitch connection**—neither at build time nor at runtime:
- **No External Design-Tool Runtime:** Zero Google Stitch SDKs, APIs, CLI exports, iframes, embeds, webhooks, or external CDN font/design fetches.
- **Self-Hosted Templates, Styles & Scripts:**
  - Server-side Handlebars views: `views/layouts/main.hbs`, `views/partials/*.hbs`, `views/public/*.hbs`, `views/auth/*.hbs`, `views/tutor/*.hbs`, `views/admin/*.hbs`.
  - Self-hosted stylesheets: `public/css/tokens.css`, `public/css/base.css`, `public/css/animations.css`.
  - Self-hosted client scripts: `public/js/storytelling.js`, `public/js/contact.js`, `public/js/tutor.js`, `public/js/admin.js`.
- **Verification Invariant (`UI-08`):** Inspecting source files and Playwright network logs confirms zero outbound network requests to external design services or third-party font CDNs.

---

## 2. Design System & CSS Tokens (`public/css/tokens.css`)

### 2.1 Light-White Flat Color Palette (WCAG AA `>= 4.5:1` Verified)

| CSS Custom Property | Hex Value | Semantic Role | Verified Contrast Pair | Ratio |
|---|---|---|---|---|
| `--bg-primary` | `#FFFFFF` | Primary page & card surface | Base surface | — |
| `--bg-subtle` | `#F8FAFC` | Alternating section, table header, & portal shell background | Subtle surface | — |
| `--bg-muted` | `#F1F5F9` | Hover state, muted pill, & code surface | Muted surface | — |
| `--border-subtle` | `#E2E8F0` | Crisp `1px solid` card, divider, table, & input border | Structural edge | — |
| `--border-strong` | `#CBD5E1` | Input hover & active divider border | Strong edge | — |
| `--text-primary` | `#0F172A` | Headings, primary copy, active nav text | on `#FFFFFF` / `#F1F5F9` | `17.85:1` / `16.30:1` |
| `--text-secondary` | `#475569` | Body descriptions, metadata, captions, sub-labels | on `#FFFFFF` / `#F8FAFC` / `#F1F5F9` | `7.58:1` / `7.24:1` / `6.92:1` |
| `--brand-primary` | `#2563EB` | Primary CTA button background, active link, focus ring | `#FFFFFF` on `#2563EB` | `5.17:1` |
| `--brand-hover` | `#1D4ED8` | Primary CTA hover background & link hover | `#FFFFFF` on `#1D4ED8` | `6.70:1` |
| `--brand-tint` | `#EFF6FF` | Active nav pill & active filter chip background | `--brand-ink` on `#EFF6FF` | `8.01:1` |
| `--brand-ink` | `#1E40AF` | Text inside `--brand-tint` badges/pills | on `#EFF6FF` | `8.01:1` |
| `--whatsapp-bg` | `#15803D` | Flat WhatsApp CTA button background (contrast-safe green) | `#FFFFFF` on `#15803D` | `5.02:1` |
| `--whatsapp-hover` | `#166534` | Flat WhatsApp CTA hover background | `#FFFFFF` on `#166534` | `7.13:1` |
| `--status-success-bg` | `#DCFCE7` | `COMPLETED` / `ACTIVE` / `PUBLISHED` badge bg | `--status-success-text` (`#15803D`) | `4.57:1` |
| `--status-success-text` | `#15803D` | Success alert & badge text | on `#FFFFFF` / `#DCFCE7` | `5.02:1` / `4.57:1` |
| `--status-warning-bg` | `#FEF3C7` | `RESCHEDULED` / `NEW` / `PAUSED` badge bg | `--status-warning-text` (`#92400E`) | `6.37:1` |
| `--status-warning-text` | `#92400E` | Warning alert & badge text | on `#FFFFFF` / `#FEF3C7` | `7.09:1` / `6.37:1` |
| `--status-danger-bg` | `#FEE2E2` | `MISSED` / `STUDENT_ABSENT` / error alert bg | `--status-danger-text` (`#B91C1C`) | `5.30:1` |
| `--status-danger-text` | `#B91C1C` | Error message & destructive button border/text | on `#FFFFFF` / `#FEE2E2` | `6.47:1` / `5.30:1` |
| `--status-info-bg` | `#DBEAFE` | `CONTACTED` / regional info badge bg | `--status-info-text` (`#1E40AF`) | `7.15:1` |
| `--status-info-text` | `#1E40AF` | Info alert & badge text | on `#FFFFFF` / `#DBEAFE` | `8.72:1` / `7.15:1` |

### 2.2 Simple Sans-Serif Typography Scale
- **Primary Sans-Serif Stack (`--font-sans`):** `'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif` (offline-safe, zero external font requests).
- **Monospace Stack (`--font-mono`):** `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`.
- **Measure & Container:** `--reading-max: 68ch` for prose/abstracts; `--container-max: 1200px` for layout grids.

| Element / Token | Desktop Size | Mobile (`<= 640px`) Size | Line Height | Font Weight | Letter Spacing |
|---|---|---|---|---|---|
| `h1` (`--text-h1`) | `2.5rem` (`40px`) | `1.875rem` (`30px`) | `1.15` | `700` | `-0.02em` |
| `h2` (`--text-h2`) | `1.875rem` (`30px`) | `1.5rem` (`24px`) | `1.25` | `600` | `-0.015em` |
| `h3` (`--text-h3`) | `1.25rem` (`20px`) | `1.125rem` (`18px`) | `1.35` | `600` | `-0.01em` |
| `h4` (`--text-h4`) | `1rem` (`16px`) | `1rem` (`16px`) | `1.40` | `600` | `0` |
| `body` (`--text-body`) | `1rem` (`16px`) | `1rem` (`16px`) | `1.60` | `400` | `0` |
| `small` (`--text-sm`) | `0.875rem` (`14px`) | `0.875rem` (`14px`) | `1.50` | `400` / `500` | `0` |
| `code` (`--text-code`) | `0.875rem` (`14px`) | `0.8125rem` (`13px`) | `1.50` | `500` | `0` |

### 2.3 Flat UI Rules, Spacing, Radii & Accessibility
- **Zero Heavy Shadows / Zero Visual Clutter:**
  - `--shadow-none: none;` enforced across `.card`, `.btn`, `.badge`, `.navbar`, `.table-wrap`, `.stat-card`, and `<dialog>` modals.
  - Strictly flat surfaces separated by alternating backgrounds (`#FFFFFF` vs `#F8FAFC`) and crisp `1px solid var(--border-subtle)` (`#E2E8F0`) borders—zero 3D bevels, zero `backdrop-filter` glassmorphism, zero neon glows.
- **Border Radii:**
  - `--radius-sm: 4px` (checkboxes, inline code)
  - `--radius-md: 6px` (buttons, inputs, badges, nav links)
  - `--radius-lg: 8px` (cards, video containers, modals, alert banners)
  - `--radius-pill: 9999px` (regional & project tier filter chips)
- **Spacing Scale (`4px` Base):**
  - `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-6: 24px`, `--space-8: 32px`, `--space-12: 48px`, `--space-16: 64px`, `--space-24: 96px`.
- **Keyboard Focus & Touch Targets:**
  - Global `:focus-visible`: `outline: 2px solid var(--brand-primary); outline-offset: 2px;`.
  - Interactive touch targets (buttons, nav links, tabs, form inputs): minimum height `44px` on mobile (`375x812`) and `40px` on desktop (`1440x900`).

---

## 3. Storytelling Animations (`public/css/animations.css` + `public/js/storytelling.js`)

### 3.1 Six-Chapter Progressive Narrative on `/`
1. **Chapter 1 — Hero Banner (Above-the-Fold):** Headline, concise GENZ positioning statement, primary CTA (`Explore Services`) + flat WhatsApp CTA (`Contact via WhatsApp`). Immediately `opacity: 1` on initial paint.
2. **Chapter 2 — GENZ Mission & Philosophy (`data-reveal`):** Focused narrative band detailing GENZ's blend of scholarly rigor, practical engineering, and global Islamic mentorship.
3. **Chapter 3 — Three Service Pillars (`data-reveal` + `data-stagger="1..3"`):** 3-column flat card grid linking directly to `/research`, `/projects`, and `/islamic-teaching`.
4. **Chapter 4 — How GENZ Works Timeline (`data-reveal` + `data-stagger="1..4"`):** 4-step numbered flat stepper (`1. Inspect Work -> 2. Select Service Line -> 3. Connect on WhatsApp -> 4. Dedicated Execution / Live Tuition`).
5. **Chapter 5 — International Regional Reach (`data-reveal` + `data-stagger="1..3"`):** `EUROPE`, `ASIA`, and `GULF` cards showing timezone alignment and deep-linking to `/islamic-teaching?region=EUROPE|ASIA|GULF`.
6. **Chapter 6 — Outreach Conversion Band (`data-reveal`):** `#F8FAFC` bordered callout leading to `/contact`.

### 3.2 Technical Motion Guarantees
- **Progressive Enhancement Guard:** `views/layouts/main.hbs` injects `<script>document.documentElement.classList.add('js-anim');</script>` in `<head>` so non-JS environments never stay hidden at `opacity: 0`.
- **CSS Reveal Rules (`public/css/animations.css`):**
  ```css
  .js-anim [data-reveal] {
    opacity: 0;
    transform: translateY(16px);
    transition: opacity 480ms cubic-bezier(0.22, 1, 0.36, 1),
                transform 480ms cubic-bezier(0.22, 1, 0.36, 1);
    will-change: opacity, transform;
  }
  .js-anim [data-reveal].is-visible {
    opacity: 1;
    transform: translateY(0);
    will-change: auto;
  }
  .js-anim [data-stagger="1"] { transition-delay: 0ms; }
  .js-anim [data-stagger="2"] { transition-delay: 80ms; }
  .js-anim [data-stagger="3"] { transition-delay: 160ms; }
  .js-anim [data-stagger="4"] { transition-delay: 240ms; }
  ```
- **Click & Fast-Scroll Safety (`public/js/storytelling.js`):**
  - `pointer-events` is NEVER set to `none` on `[data-reveal]` containers.
  - On `DOMContentLoaded`, any `[data-reveal]` with `getBoundingClientRect().top < window.innerHeight * 0.98` immediately receives `.is-visible`.
  - Remaining sections use `IntersectionObserver` (`threshold: 0.12`, `rootMargin: '0px 0px -32px 0px'`).
  - A debounced scroll listener plus a `1200ms` post-load safety fallback ensures sections scrolled past rapidly never remain invisible.
- **Mandatory Reduced-Motion Support:**
  ```css
  @media (prefers-reduced-motion: reduce) {
    .js-anim [data-reveal],
    .js-anim [data-reveal].is-visible {
      opacity: 1 !important;
      transform: none !important;
      transition: none !important;
      transition-delay: 0ms !important;
    }
    * {
      scroll-behavior: auto !important;
      animation-duration: 0.01ms !important;
      transition-duration: 0.01ms !important;
    }
  }
  ```
  Additionally, `storytelling.js` inspects `window.matchMedia('(prefers-reduced-motion: reduce)').matches` and immediately marks all `[data-reveal]` nodes `.is-visible` without creating observers.

---

## 4. Common User-Friendly UI Patterns

1. **Sticky Responsive Navbar (`views/partials/navbar.hbs`):**
   - `position: sticky; top: 0; z-index: 40; height: 64px; background: #FFFFFF; border-bottom: 1px solid #E2E8F0;`.
   - Desktop (`>= 768px`): Brand `GENZ` (`/`), `Home` (`/`), `Research` (`/research`), `Academic Projects` (`/projects`), `Islamic Teaching` (`/islamic-teaching`), `Contact` (`/contact`), plus auth slot (`Portal Login` -> `/login`, or `Tutor Portal` -> `/tutor` + `Logout`, or `Admin Portal` -> `/admin` + `Logout`).
   - Active link state: `aria-current="page"` + `.nav-link--active` (`background: #EFF6FF; color: #1E40AF; font-weight: 600`).
   - Mobile (`< 768px`, verified at `375x812`): Hamburger toggle button (`aria-expanded="false"`, `aria-controls="mobile-nav-drawer"`, `aria-label="Toggle navigation menu"`) opening a full-width `#FFFFFF` drawer with `44px` minimum link height and `Escape` dismissal.
2. **Inline Form Validation & Error Surfacing:**
   - Every form input pairs `<label for="...">`, required asterisk, `aria-invalid="true"` on error, and `<p class="field-error" id="...-error" role="alert">` beneath invalid inputs. Server `400` validation errors map cleanly to field messages and a top summary banner.
3. **Flash Alerts & Status Banners (`views/partials/flash-alert.hbs`):**
   - Non-blocking flat bordered alerts using `role="status"` (success/info) or `role="alert"` (error) with a `44x44px` dismiss button.
4. **Empty States:**
   - Centered `#F8FAFC` panel (`1px solid #E2E8F0`) with concise explanation and single recovery CTA (e.g., `"No projects match this filter — Reset filters"`).
5. **Accessible Confirmation Modals:**
   - Native `<dialog>` confirmation prompt (`Cancel` + `Confirm Delete`) with `Escape` close before destructive Admin deletes (projects, media, articles, classes). Islamic programs are unpublished/deactivated via `PATCH /api/admin/islamic-programs/:id`.
6. **Auth Error Pages (`views/auth/unauthorized.hbs` & `views/auth/forbidden.hbs`):**
   - Unauthenticated `GET /tutor` or `GET /admin` returns HTTP `401` rendering `unauthorized.hbs` with a clear explanation and direct CTA `<a class="btn btn--primary" href="/login?next=/tutor">Sign In to Continue</a>` (or `/login?next=/admin`).
   - `TUTOR` requesting `GET /admin` returns HTTP `403` rendering `forbidden.hbs` with `"Access Denied (403)"` and a safe return link `<a href="/tutor">Return to Tutor Portal</a>`.

---

## 5. Role-Based User Flows & Wireframes (`1440x900` Desktop & `375x812` Mobile)

### 5.1 Public User Flow (`/`, `/research`, `/projects`, `/islamic-teaching`, `/contact`)
- **Journey:** `/` -> inspect `/research` (`externalLinks`), `/projects` (`SEMESTER_PROJECT` / `FYP` images + `<video controls>`), `/islamic-teaching` (`EUROPE` / `ASIA` / `GULF` tabs) -> `/contact?serviceLine=...&region=...&referenceTitle=...` -> `POST /api/public/inquiries` (`201`) -> auto-open `wa.me` + explicit `<a id="whatsapp-cta-link">` fallback CTA.
- **`/research` Card Content:** Title, category badge, authors, published date, abstract, all `externalLinks` (`<a href="{{url}}" target="_blank" rel="noopener noreferrer">{{label}} &nearr;</a>`), and `Inquire About Similar Research` -> `/contact?serviceLine=RESEARCH&referenceTitle={{urlEncode title}}`.
- **`/projects` Card Content:** Tier badge (`SEMESTER_PROJECT` | `FYP`), title, domain, tech stack chips, summary, deliverables, local `<img>` gallery (`/uploads/projects/...`), `<video controls preload="metadata" width="100%"><source src="/uploads/projects/..."></video>`, and `Request Similar Project` -> `/contact?serviceLine=ACADEMIC_HELP&referenceTitle={{urlEncode title}}`.
- **`/islamic-teaching` Tab Content:** Accessible `role="tablist"` (`Europe` `EUROPE`, `Asia` `ASIA`, `Gulf` `GULF`), regional `timezoneWindow`, `ageGroup`, `languages`, `curriculumSummary`, and `Book Free Trial` -> `/contact?serviceLine=ISLAMIC_TEACHING&region={{urlEncode region}}&referenceTitle={{urlEncode title}}`.
- **`/contact` Form & Result:** Reads `serviceLine`, `region`, `referenceTitle` query params; validates `fullName`, `phone`, `country`, `serviceLine`, `message` (and optional `email`, `region`, `referenceTitle`); submits `POST /api/public/inquiries`; renders green confirmation panel + attempts `window.open(whatsappUrl, '_blank', 'noopener,noreferrer')` + displays visible `<a id="whatsapp-cta-link" class="btn btn--whatsapp" href="...">Continue on WhatsApp</a>`.

```text
DESKTOP (1440x900) — Public Layout & /projects
+----------------------------------------------------------------------------------+
| [GENZ]          Home  Research  Academic Projects  Islamic Teaching  Contact [Login] |
+----------------------------------------------------------------------------------+
|  Academic Help Showcase                                                          |
|  Semester Projects & Final Year Projects (FYPs) built with engineering rigor.    |
|  [All]  [Semester Projects]  [Final Year Projects (FYP)]    [ Search projects... ]|
|  +----------------------------------+  +----------------------------------+      |
|  | [FYP] Smart Grid Load Forecaster |  | [SEMESTER_PROJECT] Clinic Queue  |      |
|  | Python, TensorFlow, FastAPI      |  | NestJS, PostgreSQL, Docker       |      |
|  | +------------------------------+ |  | +------------------------------+ |      |
|  | | <video controls> /uploads/.. | |  | | <img src="/uploads/...">       | |      |
|  | +------------------------------+ |  | +------------------------------+ |      |
|  | [Request Similar Project ->]     |  | [Request Similar Project ->]     |      |
|  +----------------------------------+  +----------------------------------+      |
+----------------------------------------------------------------------------------+

MOBILE (375x812) — Sticky Header + Drawer + Single-Column Stack
+-----------------------------------+
| [GENZ]                       [=]  |  <- 64px sticky bar, zero horizontal overflow
+-----------------------------------+
| (When [=] toggled: Drawer)        |
|  Home                             |
|  Research                         |
|  Academic Projects (active)       |
|  Islamic Teaching                 |
|  Contact                          |
|  [ Portal Login ]                 |
+-----------------------------------+
| Academic Help Showcase            |
| [All] [Semester] [FYP]            |
| [ Search projects...            ] |
| +-------------------------------+ |
| | [FYP] Smart Grid Forecaster   | |
| | <video controls width=100%>   | |
| | [Request Similar Project ->]  | |
| +-------------------------------+ |
+-----------------------------------+
```

### 5.2 Tutor Flow (`/login` -> `/tutor`)
- **Isolation:** Displays ONLY `TuitionClass` records, `ClassSchedule` rows, enrolled `Student` lists, `meetingUrl` links, and `SessionNote` entries scoped to `caller.tutorProfileId`. Zero Admin navigation or analytics links.
- **Interactions (`views/tutor/dashboard.hbs` + `public/js/tutor.js`):**
  1. **Summary KPIs:** Assigned Classes, Weekly Schedule Slots, Enrolled Students.
  2. **Assigned Classes & Meeting Links:** Each class card displays title, subject, region, `<a href="{{meetingUrl}}" target="_blank" rel="noopener noreferrer">Join Online Meeting &nearr;</a>`, expandable `Enrolled Students` roster (`GET /api/tutor/classes/:classId/students`), and `+ Add Session Note`.
  3. **Weekly Schedule (`GET /api/tutor/schedules`):** Displays `dayOfWeek`, `startTimeUtc`, `durationMinutes`, `tutorTimezone`, `studentTimezone`, `isRecurring`, `effectiveFrom`.
  4. **Session Notes (`GET/POST/PATCH /api/tutor/session-notes`):** Create/edit notes (`sessionDate`, `attendanceStatus`: `COMPLETED` | `STUDENT_ABSENT` | `RESCHEDULED` | `MISSED`, `topicsCovered`, `homework`, `notes`).

```text
DESKTOP (1440x900) — /tutor
+----------------------------------------------------------------------------------+
| [GENZ]    Tutor Portal                                    [Dr. Tariq]  [Logout]  |
+----------------------------------------------------------------------------------+
| Breadcrumb: Home / Tutor Portal                                                  |
| +--------------------+  +--------------------+  +--------------------+           |
| | Assigned Classes:2 |  | Weekly Slots: 4    |  | Enrolled Students:3|           |
| +--------------------+  +--------------------+  +--------------------+           |
| [Assigned Classes]  [Weekly Schedule]  [Session Notes]       [+ New Session Note]|
| +------------------------------------------------------------------------------+ |
| | Class: Tajweed Foundations (EUROPE) | Students: 2 | [Join Meeting] [+ Note]  | |
| | Schedule: Mon 17:00 UTC (22:00 Asia/Karachi | 17:00 Europe/London)           | |
| | Enrolled Students: Amina K. (UK, Europe/London), Yusuf R. (DE, Europe/Berlin)| |
| +------------------------------------------------------------------------------+ |
+----------------------------------------------------------------------------------+

MOBILE (375x812) — /tutor
+-----------------------------------+
| [GENZ]   Tutor Portal        [=]  |
+-----------------------------------+
| [Classes: 2] [Slots: 4] [Stud: 3] |
| [Classes] [Schedule] [Notes]      |
| [+ New Session Note             ] |
| +-------------------------------+ |
| | Tajweed Foundations (EUROPE)  | |
| | Mon 17:00 UTC (60 min)        | |
| | [Join Meeting] [Students]     | |
| +-------------------------------+ |
+-----------------------------------+
```

### 5.3 Admin Flow (`/login` -> `/admin`)
- **Access:** Strictly `Role.ADMIN` (`TUTOR` receives HTTP `403`).
- **Sections (`views/admin/dashboard.hbs` + `public/js/admin.js`):**
  1. **Analytics (`GET /api/admin/analytics`):** Flat KPI cards for published articles, projects + media count, tutors, students, inquiry totals by `serviceLine`/`region`/`status`, and session completion rate.
  2. **Projects & Local Media (`GET /api/admin/projects`, `POST /api/admin/projects`, `PATCH /api/admin/projects/:id`, `DELETE /api/admin/projects/:id`, `POST /api/admin/projects/:id/media`, `DELETE /api/admin/projects/:id/media/:mediaId`):** Metadata CRUD + multipart local image/video upload with thumbnail/player preview and delete confirmation `<dialog>`.
  3. **Research Articles (`GET /api/admin/research`, `POST /api/admin/research`, `PATCH /api/admin/research/:id`, `DELETE /api/admin/research/:id`):** Title, category, authors, publishedDate, abstract, dynamic `externalLinks` (`label` + `url` list), published toggle.
  4. **Islamic Programs (`GET /api/admin/islamic-programs`, `POST /api/admin/islamic-programs`, `PATCH /api/admin/islamic-programs/:id`):** `EUROPE` / `ASIA` / `GULF` tracks, timezone windows, curricula, languages (deactivation/unpublishing via `PATCH /api/admin/islamic-programs/:id` `{ isPublished: false }`).
  5. **Tutors & Students (`GET /api/admin/tutors`, `POST /api/admin/tutors`, `PATCH /api/admin/tutors/:id`; `GET /api/admin/students`, `POST /api/admin/students`, `PATCH /api/admin/students/:id`):** Account provisioning and profile management.
  6. **Classes & Schedules (`GET /api/admin/classes`, `POST /api/admin/classes`, `PATCH /api/admin/classes/:id`, `DELETE /api/admin/classes/:id`, `POST /api/admin/classes/:id/schedules`):** Assign `tutorProfileId`, enroll students, set `meetingUrl`, add UTC/timezone schedule slots.
  7. **Inquiry Inbox (`GET /api/admin/inquiries`, `PATCH /api/admin/inquiries/:id`):** Filter by `serviceLine`, `region`, `status` (`NEW`, `CONTACTED`, `ARCHIVED`); update status + open `wa.me` follow-up.
  8. **Complete Tutor Monitoring (`GET /api/admin/monitoring`):** Tutor/date/attendance filters, per-tutor Schedule Adherence Table, Cross-Tutor Session Notes feed, and immutable `AuditLog` inspector.

```text
DESKTOP (1440x900) — /admin
+----------------------------------------------------------------------------------+
| [GENZ]    Admin Console                                   [Admin]      [Logout]  |
+------------------+---------------------------------------------------------------+
| SIDEBAR (240px)  | Breadcrumb: Home / Admin Console / Tutor Monitoring           |
|   Analytics      | +---------------+ +---------------+ +---------------+         |
|   Projects/Media | | Tutors: 2     | | Completed: 85%| | Missed: 1     |         |
|   Research       | +---------------+ +---------------+ +---------------+         |
|   Islamic Tracks | Filter: [All Tutors v] [All Statuses v]                       |
|   Tutors         | +-----------------------------------------------------------+ |
|   Students       | | Schedule Adherence Report                                 | |
|   Classes/Sched  | | Tutor      | Classes | Completed | Absent | Missed | Rate | |
|   Inquiries      | +-----------------------------------------------------------+ |
| * Monitoring     | | Cross-Tutor Session Notes Feed                            | |
|                  | +-----------------------------------------------------------+ |
|                  | | Immutable AuditLog Table                                  | |
+------------------+---------------------------------------------------------------+

MOBILE (375x812) — /admin
+-----------------------------------+
| [GENZ]   Admin Console       [=]  |
+-----------------------------------+
| [Analytics] [Projects] [Monitor]  |
| +---------------+ +-------------+ |
| | Tutors: 2     | | Rate: 85%   | |
| +---------------+ +-------------+ |
| [All Tutors v]  [All Statuses v]  |
| +-------------------------------+ |
| | Schedule Adherence Card       | |
| | Dr. Tariq — 85% Completed     | |
| +-------------------------------+ |
| | AuditLog Entry Card           | |
| +-------------------------------+ |
+-----------------------------------+
```
