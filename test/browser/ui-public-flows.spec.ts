import { expect, test } from '@playwright/test';
import {
  cleanupCreatedRecords,
  createTestDb,
  disconnectTestDb,
} from '../e2e-suite/helpers/db';
import { getEnvConfig } from '../e2e-suite/helpers/env';
import { assertCleanRuntime, attachRuntimeMonitors } from './helpers/rubric';

test.describe('UI-05 & UI-06 — Public 3-Pillar Browsing, Media Playback & WhatsApp Contact Flow', () => {
  test('UI-05 (/research): Renders published articles, filters by keyword/category, opens external https:// links, and pre-fills /contact', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    await page.goto('/research', { waitUntil: 'networkidle' });

    await expect(page.locator('body')).toContainText('Federated');
    const externalLinks = page.locator('a[href^="http"][target="_blank"]');
    expect(await externalLinks.count()).toBeGreaterThanOrEqual(4);
    await expect(externalLinks.first()).toHaveAttribute('rel', /noopener/);

    const contactDeepLink = page.locator('a[href^="/contact?serviceLine=RESEARCH"]').first();
    await expect(contactDeepLink).toBeVisible();

    // Filter using keyword search input or URL query
    await page.goto('/research?q=Diacritization', { waitUntil: 'networkidle' });
    await expect(page.locator('body')).toContainText(
      'Cross-Dialectal Benchmark for Classical & Modern Arabic Diacritization',
    );
    await expect(page.locator('body')).not.toContainText(
      'Low-Latency Smart Grid Load Forecasting',
    );
    await expect(page.locator('body')).not.toContainText(
      'Federated Edge Anomaly Detection',
    );
    await expect(page.locator('body')).not.toContainText(
      'Zero-Trust Identity Governance',
    );

    assertCleanRuntime(monitors);
  });

  test('UI-05 (/projects): Filters FYP/SEMESTER_PROJECT, renders local <img> with naturalWidth > 0, and loads HTML5 <video controls> cleanly', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    await page.goto('/projects', { waitUntil: 'networkidle' });

    const images = page.locator('img[src^="/uploads/projects/"]');
    expect(await images.count()).toBeGreaterThanOrEqual(2);
    const imgCount = await images.count();
    for (let i = 0; i < imgCount; i += 1) {
      const img = images.nth(i);
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(
          async () =>
            img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
          { message: `Image ${i} failed to load with naturalWidth > 0` },
        )
        .toBe(true);
    }

    const videos = page.locator('video[controls]');
    expect(await videos.count()).toBeGreaterThanOrEqual(1);
    const firstVideo = videos.first();
    await expect(firstVideo.locator('source[src^="/uploads/projects/"]')).toHaveCount(1);

    // Ensure metadata loads on first <video>
    await page.waitForFunction(() => {
      const v = document.querySelector('video');
      return Boolean(v && v.readyState >= 1 && v.error === null);
    });
    const videoInfo = await firstVideo.evaluate((v: HTMLVideoElement) => ({
      readyState: v.readyState,
      duration: v.duration,
      hasError: v.error !== null,
    }));
    expect(videoInfo.readyState).toBeGreaterThanOrEqual(1);
    expect(videoInfo.duration).toBeGreaterThan(0);
    expect(videoInfo.hasError).toBe(false);

    // Filter to SEMESTER_PROJECT and verify FYP entries are excluded
    await page.goto('/projects?tier=SEMESTER_PROJECT', { waitUntil: 'networkidle' });
    await expect(page.locator('body')).toContainText('University Clinic Queue & Appointment Scheduler');
    await expect(page.locator('body')).not.toContainText('Smart Grid Load Forecaster & Outage Simulator');
    await expect(page.locator('body')).not.toContainText('Telemedicine Triage & Clinical Queue Platform');

    assertCleanRuntime(monitors);
  });

  test('UI-05 (/islamic-teaching): Renders role="tablist" for EUROPE/ASIA/GULF, switches panels, and links to pre-filled /contact', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    await page.goto('/islamic-teaching', { waitUntil: 'networkidle' });

    const tablist = page.locator('[role="tablist"]');
    await expect(tablist).toBeVisible();

    const tabs = tablist.locator('[role="tab"]');
    expect(await tabs.count()).toBeGreaterThanOrEqual(3);

    // Default state: EUROPE visible, ASIA & GULF hidden
    await expect(page.locator('#panel-EUROPE')).toBeVisible();
    await expect(page.locator('#panel-ASIA')).toBeHidden();
    await expect(page.locator('#panel-GULF')).toBeHidden();

    // Interactive click -> #tab-ASIA
    await page.locator('#tab-ASIA').click();
    await expect(page.locator('#tab-ASIA')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-ASIA')).toBeVisible();
    await expect(page.locator('#panel-EUROPE')).toBeHidden();
    await expect(page.locator('#panel-GULF')).toBeHidden();
    const asiaCta = page
      .locator('#panel-ASIA a[href*="/contact?serviceLine=ISLAMIC_TEACHING"]')
      .first();
    await expect(asiaCta).toBeVisible();
    expect(await asiaCta.getAttribute('href')).toContain('region=ASIA');

    // Interactive click -> #tab-GULF
    await page.locator('#tab-GULF').click();
    await expect(page.locator('#tab-GULF')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#panel-GULF')).toBeVisible();
    await expect(page.locator('#panel-EUROPE')).toBeHidden();
    await expect(page.locator('#panel-ASIA')).toBeHidden();

    // Deep-link ?region=GULF renders #panel-GULF visible and #panel-EUROPE hidden
    await page.goto('/islamic-teaching?region=GULF', { waitUntil: 'networkidle' });
    await expect(page.locator('#panel-GULF')).toBeVisible();
    await expect(page.locator('#panel-EUROPE')).toBeHidden();
    const trialCta = page
      .locator('#panel-GULF a[href*="/contact?serviceLine=ISLAMIC_TEACHING"]')
      .first();
    await expect(trialCta).toBeVisible();
    const href = await trialCta.getAttribute('href');
    expect(href).toContain('region=GULF');

    assertCleanRuntime(monitors);
  });

  test('UI-06 (/contact): Pre-fills query params, validates empty submit with [role="alert"], persists valid submit in DB, and renders #whatsapp-cta-link', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    const db = createTestDb();
    let createdInquiryId: string | null = null;

    try {
      await page.goto(
        '/contact?serviceLine=ISLAMIC_TEACHING&region=EUROPE&referenceTitle=Europe%20%26%20UK%20Tajweed%20Track',
        { waitUntil: 'networkidle' },
      );

      // Verify pre-fill
      await expect(page.locator('#contact-service-line, [name="serviceLine"]').first()).toHaveValue(
        'ISLAMIC_TEACHING',
      );
      await expect(page.locator('#contact-region, [name="region"]').first()).toHaveValue('EUROPE');
      await expect(
        page.locator('#contact-reference-title, [name="referenceTitle"]').first(),
      ).toHaveValue('Europe & UK Tajweed Track');

      // Invalid empty submit must block POST and show accessible errors
      let inquiryPostCount = 0;
      page.on('request', (req) => {
        if (req.url().includes('/api/public/inquiries') && req.method() === 'POST') {
          inquiryPostCount += 1;
        }
      });

      await page.locator('#contact-form button[type="submit"], form button[type="submit"]').first().click();
      await page.waitForTimeout(200);
      expect(inquiryPostCount).toBe(0);
      await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
      await expect(page.locator('[role="alert"]:not([hidden])').first()).toBeVisible();

      // Stub window.open to avoid popup blockers while capturing call
      await page.evaluate(() => {
        window.open = () => null;
      });

      await page.locator('[name="fullName"]').fill('Playwright EU Parent');
      await page.locator('[name="phone"]').fill('+447700900777');
      await page.locator('[name="email"]').fill('playwright.eu@example.org');
      await page.locator('[name="country"]').fill('United Kingdom');
      await page
        .locator('[name="message"]')
        .fill('Automated Playwright UI-06 test inquiry for Europe Tajweed track.');

      const [res] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes('/api/public/inquiries') && r.request().method() === 'POST',
        ),
        page.locator('#contact-form button[type="submit"], form button[type="submit"]').first().click(),
      ]);

      expect(res.status()).toBe(201);
      const body = (await res.json()) as { inquiry: { id: string }; whatsappUrl: string };
      createdInquiryId = body.inquiry.id;

      const expectedWhatsappDigits = getEnvConfig().whatsappBusinessNumber.replace(/\D/g, '');
      const waLink = page.locator('#whatsapp-cta-link');
      await expect(waLink).toBeVisible();
      const waHref = await waLink.getAttribute('href');
      expect(waHref).toMatch(
        new RegExp(`^https:\\/\\/wa\\.me\\/${expectedWhatsappDigits}\\?text=.+`),
      );
      expect(waHref).toContain('Playwright');

      assertCleanRuntime(monitors);
    } finally {
      if (createdInquiryId) {
        await cleanupCreatedRecords(db.prisma, { inquiryIds: [createdInquiryId] });
      }
      await disconnectTestDb(db);
    }
  });
});
