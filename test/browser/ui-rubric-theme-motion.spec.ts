import { expect, test } from '@playwright/test';
import {
  assertCleanRuntime,
  assertNoHorizontalOverflow,
  assertResponsiveNavigation,
  assertThemeAndContrast,
  assertTypographyHierarchy,
  attachRuntimeMonitors,
} from './helpers/rubric';

const PUBLIC_AND_AUTH_ROUTES = [
  '/',
  '/research',
  '/projects',
  '/islamic-teaching',
  '/contact',
  '/login',
];

test.describe('UI-01, UI-02, UI-03, UI-04, UI-08 — Theme, Typography, Storytelling Motion, Navigation & Clean Runtime', () => {
  for (const route of PUBLIC_AND_AUTH_ROUTES) {
    test(`UI-01/02/04/08: ${route} satisfies light-white flat palette, sans-serif typography, responsive nav, zero overflow, and zero errors`, async ({
      page,
    }, testInfo) => {
      const monitors = attachRuntimeMonitors(page);
      const isMobile = testInfo.project.name === 'mobile';

      await page.goto(route, { waitUntil: 'networkidle' });

      await assertThemeAndContrast(page);
      await assertTypographyHierarchy(page);
      await assertNoHorizontalOverflow(page);
      await assertResponsiveNavigation(page, isMobile);

      // Verify sticky header remains anchored near top after scrolling
      await page.evaluate(() => window.scrollTo(0, 300));
      const headerTop = await page.evaluate(() => {
        const header = document.querySelector('.site-header');
        return header ? header.getBoundingClientRect().top : -1;
      });
      expect(headerTop).toBeGreaterThanOrEqual(0);
      expect(headerTop).toBeLessThanOrEqual(2);

      assertCleanRuntime(monitors);
    });
  }

  test('UI-03: / hero is immediately visible, [data-reveal] chapters transition on scroll without blocking clicks, and reducedMotion forces immediate visibility', async ({
    page,
  }) => {
    const monitors = attachRuntimeMonitors(page);
    await page.goto('/', { waitUntil: 'networkidle' });

    const heroH1 = page.locator('h1').first();
    await expect(heroH1).toBeVisible();
    const heroOpacity = await heroH1.evaluate((el) => getComputedStyle(el).opacity);
    expect(heroOpacity).toBe('1');

    const revealCount = await page.locator('[data-reveal]').count();
    expect(revealCount).toBeGreaterThanOrEqual(3);

    // Scroll down page in steps so IntersectionObserver & scroll fallback reveal all chapters
    const totalHeight = await page.evaluate(() => document.body.scrollHeight);
    for (let y = 0; y <= totalHeight; y += 350) {
      await page.evaluate((scrollY) => window.scrollTo(0, scrollY), y);
      await page.waitForTimeout(120);
    }
    await page.waitForTimeout(550);

    const revealStates = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('[data-reveal]'));
      return nodes.map((el) => {
        const st = getComputedStyle(el);
        return {
          hasVisibleClass: el.classList.contains('is-visible'),
          opacity: st.opacity,
          pointerEvents: st.pointerEvents,
        };
      });
    });

    for (const state of revealStates) {
      expect(state.hasVisibleClass).toBe(true);
      expect(state.opacity).toBe('1');
      expect(state.pointerEvents).not.toBe('none');
    }

    // Verify prefers-reduced-motion: reduce forces immediate opacity: 1 & transform: none
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });

    const reducedStates = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('[data-reveal]'));
      return nodes.map((el) => {
        const st = getComputedStyle(el);
        return {
          opacity: st.opacity,
          transform: st.transform,
        };
      });
    });

    for (const state of reducedStates) {
      expect(state.opacity).toBe('1');
      expect(state.transform).toBe('none');
    }

    assertCleanRuntime(monitors);
  });
});
