# GenZ Innovators — Company Website & Operations Portal

<p align="center">
  <img src="public/images/genz-logo.svg" alt="GenZ Innovators Logo" width="240" />
</p>

**Innovate • Develop • Achieve**

A full-stack NestJS (`@nestjs/platform-express`) + Handlebars (`hbs`) SSR + PostgreSQL (`@prisma/adapter-pg`) platform serving **GenZ Innovators** across three core service pillars and two role-isolated operations portals.

---

## Website Overview

![GenZ Innovators Website Overview](docs/images/website-overview.jpg)

---

## Core Service Pillars & Portals

- **Public Showcase (No Login Required):**
  - **Home (`/`):** Editorial landing page with live showcase stats, asymmetric portfolio highlight, interactive FAQ accordion, and 3-pillar overview.
  - **Research & Articles (`/research`):** Searchable, category-filterable research catalog with verified external reference links.
  - **Academic Help (`/projects`):** Filterable Semester Projects & Final Year Projects (`FYP`) with local image galleries and Range-capable HTML5 video walkthroughs.
  - **Online Islamic Teaching (`/islamic-teaching`):** Regional tracks for **Europe**, **Asia**, and **Gulf** timezones.
  - **Contact (`/contact`):** Validated inquiry form persisted in PostgreSQL (`ContactInquiry`) with pre-filled WhatsApp (`wa.me`) dispatch.
- **Role-Based Portals (`/login`):**
  - **Tutor Portal (`/tutor`):** Strictly isolated to the tutor's assigned classes, schedules, enrolled students, meeting links, and `SessionNote` CRUD.
  - **Admin Portal (`/admin`):** Full CRUD for projects (+ local media upload/delete), research articles, Islamic programs, tutors, students, classes/schedules, inquiry triage, and cross-tutor monitoring (`AuditLog` + adherence).

---

## Quick Start

### 1. Start Containerized PostgreSQL
```powershell
npm.cmd run db:up
```

### 2. Apply Migrations & Seed Data
```powershell
npx.cmd prisma migrate deploy
npm.cmd run prisma:seed
```

### 3. Run the Application
```powershell
npm.cmd run dev
```
*(Or use `.\start-dev.bat` on Windows PowerShell.)*

---

## Seeded Portal Credentials

- **Admin (`/admin`):** `admin@genz.test` / `Admin@123456`
- **Tutor 1 (`/tutor`):** `tutor1@genz.test` / `Tutor@123456`
- **Tutor 2 (`/tutor`):** `tutor2@genz.test` / `Tutor@123456`

---

## Testing

```powershell
# Unit tests
npm.cmd test

# E2E suite (requires running PostgreSQL)
npm.cmd run test:e2e:suite

# Playwright browser rubric (1440x900 & 375x812)
npm.cmd run test:browser
```
