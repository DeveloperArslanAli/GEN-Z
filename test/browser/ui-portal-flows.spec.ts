import { expect, Locator, Page, test } from '@playwright/test';
import {
  cleanupCreatedRecords,
  createTestDb,
  disconnectTestDb,
} from '../e2e-suite/helpers/db';
import { createValidPngBuffer } from '../e2e-suite/helpers/http';
import {
  assertCleanRuntime,
  assertNoHorizontalOverflow,
  assertThemeAndContrast,
  assertTypographyHierarchy,
  attachRuntimeMonitors,
  loginThroughUi,
} from './helpers/rubric';

async function clickFirstVisible(locator: Locator): Promise<boolean> {
  const count = await locator.count();
  for (let i = 0; i < count; i += 1) {
    const item = locator.nth(i);
    if (await item.isVisible()) {
      await item.click();
      return true;
    }
  }
  return false;
}

async function navigateAdminSection(page: Page, labelPattern: RegExp): Promise<boolean> {
  const triggers = page
    .locator(
      [
        '#main-content aside button',
        '#main-content aside a',
        '#main-content [role="tablist"] [role="tab"]',
        '#main-content [role="tab"]',
        '#main-content [data-admin-tab]',
        '#main-content .admin-nav button',
        '#main-content .admin-nav a',
        '#main-content .sidebar button',
        '#main-content .sidebar a',
        '#main-content nav button',
        '#main-content nav a',
        '#main-content [data-admin-nav] button',
        '#main-content [data-admin-nav] a',
        '#main-content .admin-tabs button',
        '#main-content .admin-tabs a',
      ].join(', '),
    )
    .filter({ hasText: labelPattern });
  return clickFirstVisible(triggers);
}

async function getVisiblePortalBodyText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const main = document.querySelector('#main-content');
    if (!main) return '';
    const navSelector =
      'aside, nav, .sidebar, .admin-nav, .admin-tabs, [role="tablist"], [data-admin-nav]';
    const chunks: string[] = [];
    const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      const text = (node.textContent || '').trim();
      if (parent && text.length > 0 && !parent.closest(navSelector)) {
        const style = getComputedStyle(parent);
        const hiddenAncestor = parent.closest('[hidden], [aria-hidden="true"]');
        if (
          !hiddenAncestor &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          parent.getClientRects().length > 0
        ) {
          chunks.push(text);
        }
      }
      node = walker.nextNode();
    }
    return chunks.join(' ').replace(/\s+/g, ' ').trim();
  });
}

test.describe('UI-07 — Auth, RBAC (401/403), Tutor Portal & Admin Console Flows', () => {
  test('Unauthenticated /tutor and /admin return 401 SSR HTML with /login?next=... links', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page, {
      allowResponse: (res) =>
        res.status() === 401 &&
        (res.url().endsWith('/tutor') || res.url().endsWith('/admin')),
    });

    const tutorResp = await page.goto('/tutor', { waitUntil: 'networkidle' });
    expect(tutorResp?.status()).toBe(401);
    await expect(page.locator('a[href="/login?next=%2Ftutor"]')).toBeVisible();

    const adminResp = await page.goto('/admin', { waitUntil: 'networkidle' });
    expect(adminResp?.status()).toBe(401);
    await expect(page.locator('a[href="/login?next=%2Fadmin"]')).toBeVisible();

    assertCleanRuntime(monitors);
  });

  test('Tutor flow: Login -> /tutor displays assigned classes/schedules/students/meeting links, creates SessionNote, receives 403 on /admin, and logs out', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page, {
      allowResponse: (res) => res.status() === 403 && res.url().endsWith('/admin'),
    });
    const db = createTestDb();
    const testStartedAt = new Date();
    let createdNoteId: string | null = null;

    try {
      await loginThroughUi(page, 'tutor1@genz.test', 'Tutor@123456', '/tutor');
      await page.waitForLoadState('networkidle');

      await assertThemeAndContrast(page);
      await assertTypographyHierarchy(page);
      await assertNoHorizontalOverflow(page);

      // Strictly own classes visible, foreign class absent (scoped inside #main-content)
      await expect(page.locator('#main-content')).toContainText('Tajweed Foundations');
      await expect(page.locator('#main-content')).not.toContainText(
        'Arabic & Islamic Studies — Asia',
      );
      await expect(
        page.locator(
          '#main-content a[href="https://meet.google.com/genz-tajweed-eu"][target="_blank"]',
        ),
      ).toBeVisible();

      // Locate Session Note form semantically inside #main-content; reveal via Session Notes tab or + New Session Note trigger if hidden
      const noteForm = page
        .locator('#main-content form:has([name="tuitionClassId"]):has([name="topicsCovered"])')
        .first();
      if (!(await noteForm.isVisible())) {
        await clickFirstVisible(
          page
            .locator('#main-content [role="tab"], #main-content button, #main-content a')
            .filter({ hasText: /Session\s+Notes/i }),
        );
      }
      if (!(await noteForm.isVisible())) {
        await clickFirstVisible(
          page
            .locator('#main-content button, #main-content a')
            .filter({ hasText: /\+?\s*(New|Add)\s+Session\s+Note/i }),
        );
      }
      await expect(noteForm).toBeVisible();

      // Create Session Note through UI
      const uniqueTopic = `Playwright UI-07 Tajweed Session ${Date.now()}`;
      await noteForm.locator('[name="tuitionClassId"]').selectOption('seed-class-1');
      const dateInput = noteForm.locator('[name="sessionDate"]');
      await expect(dateInput).toBeVisible();
      const inputType = ((await dateInput.getAttribute('type')) || 'date').toLowerCase();
      const formattedDate =
        inputType === 'datetime-local' ? '2026-11-28T17:00' : '2026-11-28';
      await dateInput.fill(formattedDate);
      await noteForm.locator('[name="attendanceStatus"]').selectOption('COMPLETED');
      await noteForm.locator('[name="topicsCovered"]').fill(uniqueTopic);
      const homeworkInput = noteForm.locator('[name="homework"]');
      if ((await homeworkInput.count()) > 0) {
        await homeworkInput.fill('Practice Tajweed rules 1-5.');
      }
      await noteForm.locator('[name="notes"]').fill('Verified via Playwright UI-07 tutor portal.');

      const [noteRes] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/tutor/session-notes') && r.request().method() === 'POST',
        ),
        noteForm.locator('button[type="submit"]').click(),
      ]);
      expect(noteRes.status()).toBe(201);
      const createdNote = (await noteRes.json()) as { id: string };
      createdNoteId = createdNote.id;

      // Visiting /admin as TUTOR must return 403 SSR Access Denied
      const adminResp = await page.goto('/admin', { waitUntil: 'networkidle' });
      expect(adminResp?.status()).toBe(403);
      await expect(page.locator('h1')).toContainText('Access Denied (403)');

      // Logout clears session
      await page.goto('/tutor', { waitUntil: 'networkidle' });
      const mobileToggle = page.locator('#mobile-nav-toggle');
      if (await mobileToggle.isVisible()) {
        await mobileToggle.click();
      }
      const logoutBtn = page.locator('[data-logout-btn]:visible').first();
      await expect(logoutBtn).toBeVisible();
      await Promise.all([
        page.waitForURL((u) => u.pathname === '/login'),
        logoutBtn.click(),
      ]);

      assertCleanRuntime(monitors);
    } finally {
      await cleanupCreatedRecords(db.prisma, {
        createdAfter: testStartedAt,
        sessionNoteIds: createdNoteId ? [createdNoteId] : [],
      });
      await disconnectTestDb(db);
    }
  });

  test('Admin flow: Login -> /admin verifies analytics, uploads local media (201 -> visible on /projects), triages inquiry status, inspects Tutor Monitoring, and logs out cleanly', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    const db = createTestDb();
    const testStartedAt = new Date();
    const ts = Date.now();
    let tempProjectId: string | null = null;
    let tempInquiryId: string | null = null;

    try {
      await loginThroughUi(page, 'admin@genz.test', 'Admin@123456', '/admin');
      await page.waitForLoadState('networkidle');

      await assertThemeAndContrast(page);
      await assertTypographyHierarchy(page);
      await assertNoHorizontalOverflow(page);

      // Seed test-scoped project and inquiry via authenticated API so seed records stay untouched
      const tempProjectTitle = `UI-07 Media Upload Project ${ts}`;
      const createProjRes = await page.request.post('/api/admin/projects', {
        data: {
          slug: `ui07-media-proj-${ts}`,
          title: tempProjectTitle,
          tier: 'FYP',
          domain: 'Software Verification',
          techStack: ['NestJS', 'Playwright'],
          summary: 'Ephemeral project for UI-07 Admin media upload verification.',
          deliverables: 'Uploaded local PNG preview.',
          isPublished: true,
        },
      });
      expect(createProjRes.status()).toBe(201);
      const createdProj = (await createProjRes.json()) as { id: string };
      tempProjectId = createdProj.id;

      const tempInquiryName = `UI-07 Triage Lead ${ts}`;
      const createInqRes = await page.request.post('/api/public/inquiries', {
        data: {
          fullName: tempInquiryName,
          phone: '+447700900888',
          email: 'ui07.lead@example.org',
          country: 'United Kingdom',
          region: 'EUROPE',
          serviceLine: 'ACADEMIC_HELP',
          referenceTitle: tempProjectTitle,
          message: 'Automated UI-07 test inquiry for Admin inbox status triage.',
        },
      });
      expect(createInqRes.status()).toBe(201);
      const createdInq = (await createInqRes.json()) as { inquiry: { id: string } };
      tempInquiryId = createdInq.inquiry.id;

      await page.reload({ waitUntil: 'networkidle' });

      // 1. Analytics section check (excluding sidebar/nav labels so menu text alone cannot pass)
      await navigateAdminSection(page, /Analytics|Overview/i);
      await expect(page).toHaveURL(/\/admin/);
      await expect
        .poll(async () => getVisiblePortalBodyText(page), {
          message: 'Analytics KPI labels and numeric metrics did not render inside #main-content',
        })
        .toMatch(
          /(?=.*(?:Articles|Research|Projects))(?=.*(?:Tutors|Students|Inquiries|Completion|Adherence))(?=.*\b\d+\b)/i,
        );

      // 2. Projects & Local Media upload (201 -> visible on /projects)
      const clickedProjects = await navigateAdminSection(page, /Projects/i);
      await expect(page).toHaveURL(/\/admin/);
      await expect
        .poll(async () => getVisiblePortalBodyText(page), {
          message: `Projects section did not render ${tempProjectTitle} inside #main-content`,
        })
        .toContain(tempProjectTitle);

      const resolveUploadForm = async (): Promise<Locator> => {
        const candidates: Locator[] = [
          page
            .locator('#main-content form:has(input[type="file"])')
            .filter({ has: page.locator(`option[value="${tempProjectId}"]`) })
            .first(),
          page
            .locator(
              `#main-content [data-project-id="${tempProjectId}"] form:has(input[type="file"])`,
            )
            .first(),
          page
            .locator(
              '#main-content tr, #main-content article, #main-content li, #main-content [data-project-id]',
            )
            .filter({ hasText: tempProjectTitle })
            .filter({ has: page.locator('form:has(input[type="file"])') })
            .last()
            .locator('form:has(input[type="file"])')
            .first(),
          page
            .locator('#main-content .card')
            .filter({ hasText: tempProjectTitle })
            .filter({ has: page.locator('form:has(input[type="file"])') })
            .last()
            .locator('form:has(input[type="file"])')
            .first(),
          page.locator('dialog[open] form:has(input[type="file"])').first(),
          page.locator('dialog form:has(input[type="file"])').first(),
        ];
        for (const candidate of candidates) {
          if ((await candidate.count()) > 0) {
            return candidate;
          }
        }
        const fallbackForms = page.locator('#main-content form:has(input[type="file"])');
        const fallbackCount = await fallbackForms.count();
        for (let i = 0; i < fallbackCount; i += 1) {
          const item = fallbackForms.nth(i);
          if (await item.isVisible()) {
            return item;
          }
        }
        return fallbackForms.first();
      };

      let uploadForm = await resolveUploadForm();
      if (!(await uploadForm.isVisible())) {
        const mediaTriggerPattern = /Upload\s+Media|Add\s+Media/i;
        const scopedTriggerContainers: Locator[] = [
          page.locator(`#main-content [data-project-id="${tempProjectId}"]`),
          page
            .locator(
              '#main-content tr, #main-content article, #main-content li, #main-content [data-project-id]',
            )
            .filter({ hasText: tempProjectTitle })
            .filter({
              has: page.locator('button, a').filter({ hasText: mediaTriggerPattern }),
            })
            .last(),
          page
            .locator('#main-content .card')
            .filter({ hasText: tempProjectTitle })
            .filter({
              has: page.locator('button, a').filter({ hasText: mediaTriggerPattern }),
            })
            .last(),
        ];

        let clickedTrigger = false;
        for (const container of scopedTriggerContainers) {
          if ((await container.count()) > 0) {
            clickedTrigger = await clickFirstVisible(
              container.locator('button, a').filter({ hasText: mediaTriggerPattern }),
            );
            if (clickedTrigger) break;
          }
        }
        if (!clickedTrigger) {
          await clickFirstVisible(
            page
              .locator('#main-content button, #main-content a')
              .filter({ hasText: mediaTriggerPattern }),
          );
        }
        uploadForm = await resolveUploadForm();
      }
      expect(
        clickedProjects || (await uploadForm.isVisible()),
        'Projects navigation trigger or visible upload form expected on /admin',
      ).toBe(true);
      await expect(uploadForm).toBeVisible();

      let projectSelect = uploadForm
        .locator('select')
        .filter({ has: page.locator(`option[value="${tempProjectId}"]`) })
        .first();
      if ((await projectSelect.count()) === 0) {
        projectSelect = uploadForm.locator('select[name*="project" i]').first();
      }
      if ((await projectSelect.count()) > 0 && (await projectSelect.isVisible())) {
        await projectSelect.selectOption(tempProjectId);
      }

      const fileInput = uploadForm.locator('input[type="file"]').first();
      await fileInput.setInputFiles({
        name: 'ui07-upload.png',
        mimeType: 'image/png',
        buffer: createValidPngBuffer(),
      });

      const captionInput = uploadForm.locator('[name="caption"]');
      if ((await captionInput.count()) > 0) {
        await captionInput.fill(`UI-07 Uploaded Preview ${ts}`);
      }

      const [uploadRes] = await Promise.all([
        page.waitForResponse(
          (r) =>
            r.url().includes(`/api/admin/projects/${tempProjectId}/media`) &&
            r.request().method() === 'POST',
        ),
        uploadForm.locator('button[type="submit"]').click(),
      ]);
      expect(uploadRes.status()).toBe(201);
      const uploadedMedia = (await uploadRes.json()) as { publicUrl: string };
      expect(uploadedMedia.publicUrl).toMatch(/^\/uploads\/projects\/.+\.png$/);

      // Confirm uploaded image renders on public /projects page
      await page.goto('/projects', { waitUntil: 'networkidle' });
      await expect(page.locator('body')).toContainText(tempProjectTitle);
      const uploadedImg = page.locator(`img[src="${uploadedMedia.publicUrl}"]`).first();
      await uploadedImg.scrollIntoViewIfNeeded();
      await expect
        .poll(
          async () =>
            uploadedImg.evaluate(
              (el: HTMLImageElement) => el.complete && el.naturalWidth > 0,
            ),
          { message: 'Admin-uploaded PNG did not render on /projects with naturalWidth > 0' },
        )
        .toBe(true);

      // 3. Inquiry status triage (NEW -> CONTACTED -> ARCHIVED)
      await page.goto('/admin', { waitUntil: 'networkidle' });
      const clickedInquiries = await navigateAdminSection(page, /Inquiries/i);
      await expect(page).toHaveURL(/\/admin/);
      await expect
        .poll(async () => getVisiblePortalBodyText(page), {
          message: `Inquiries section did not render ${tempInquiryName} inside #main-content`,
        })
        .toContain(tempInquiryName);

      const inquiryCandidates: Locator[] = [
        page.locator(`#main-content [data-inquiry-id="${tempInquiryId}"]`).first(),
        page.locator('#main-content tbody tr').filter({ hasText: tempInquiryName }).first(),
        page
          .locator('#main-content tr, #main-content li, #main-content article')
          .filter({ hasText: tempInquiryName })
          .first(),
        page.locator('#main-content .card').filter({ hasText: tempInquiryName }).last(),
      ];
      let inquiryRow = inquiryCandidates[0];
      for (const candidate of inquiryCandidates) {
        if ((await candidate.count()) > 0) {
          inquiryRow = candidate;
          break;
        }
      }
      expect(
        clickedInquiries || (await inquiryRow.isVisible()),
        'Inquiries navigation trigger or visible inquiry row expected on /admin',
      ).toBe(true);
      await expect(inquiryRow).toBeVisible();

      for (const nextStatus of ['CONTACTED', 'ARCHIVED'] as const) {
        let patchSettled = false;
        const patchPromise = page
          .waitForResponse(
            (r) =>
              r.url().includes(`/api/admin/inquiries/${tempInquiryId}`) &&
              r.request().method() === 'PATCH',
          )
          .then((r) => {
            patchSettled = true;
            return r;
          });

        const statusSelect = inquiryRow.locator('select[name="status"], select').first();
        if ((await statusSelect.count()) > 0) {
          await statusSelect.selectOption(nextStatus);
          await page.waitForTimeout(250);
          if (!patchSettled) {
            const saveBtn = inquiryRow
              .locator('button[type="submit"], button')
              .filter({ hasText: /Save|Update|Apply/i })
              .first();
            if ((await saveBtn.count()) > 0 && (await saveBtn.isVisible())) {
              await saveBtn.click();
            }
          }
        } else {
          const actionBtn = inquiryRow
            .locator('button')
            .filter({ hasText: new RegExp(nextStatus, 'i') })
            .first();
          await actionBtn.click();
        }

        const patchRes = await patchPromise;
        expect(patchRes.status()).toBe(200);
        const updatedInq = (await patchRes.json()) as { status: string };
        expect(updatedInq.status).toBe(nextStatus);
      }

      // 4. Tutor Monitoring section (requires navigating to Monitoring tab/sidebar)
      await navigateAdminSection(page, /Monitoring|Adherence/i);
      await expect(page).toHaveURL(/\/admin/);
      await expect
        .poll(async () => getVisiblePortalBodyText(page), {
          message: 'Tutor Monitoring section did not render inside #main-content',
        })
        .toMatch(/(?=.*Dr\. Tariq Mahmood)(?=.*(?:Adherence|Audit|Session))/i);

      // Delete temporary project via Admin API so uploaded disk media is unlinked cleanly
      const delProjRes = await page.request.delete(`/api/admin/projects/${tempProjectId}`);
      expect(delProjRes.status()).toBe(200);
      tempProjectId = null;

      // Logout via visible button (handle mobile drawer if in mobile viewport)
      const mobileToggle = page.locator('#mobile-nav-toggle');
      if (await mobileToggle.isVisible()) {
        await mobileToggle.click();
      }
      const logoutBtn = page.locator('[data-logout-btn]:visible').first();
      await Promise.all([
        page.waitForURL((u) => u.pathname === '/login'),
        logoutBtn.click(),
      ]);

      assertCleanRuntime(monitors);
    } finally {
      if (tempProjectId) {
        await page.request.delete(`/api/admin/projects/${tempProjectId}`).catch(() => undefined);
      }
      await cleanupCreatedRecords(db.prisma, {
        createdAfter: testStartedAt,
        projectIds: tempProjectId ? [tempProjectId] : [],
        inquiryIds: tempInquiryId ? [tempInquiryId] : [],
      });
      await disconnectTestDb(db);
    }
  });
});
