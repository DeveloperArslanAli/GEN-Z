import { expect, Page, Request, Response } from '@playwright/test';

export interface RuntimeMonitors {
  consoleErrors: string[];
  pageErrors: string[];
  requestFailures: string[];
  badResponses: string[];
  externalRequests: string[];
}

export interface MonitorOptions {
  allowResponse?: (res: Response) => boolean;
}

export function attachRuntimeMonitors(
  page: Page,
  options: MonitorOptions = {},
): RuntimeMonitors {
  const monitors: RuntimeMonitors = {
    consoleErrors: [],
    pageErrors: [],
    requestFailures: [],
    badResponses: [],
    externalRequests: [],
  };

  const allowedConsoleStatuses = new Set<number>();

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      const match = text.match(/responded with a status of (\d{3})/);
      if (match && allowedConsoleStatuses.has(Number(match[1]))) {
        return;
      }
      monitors.consoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    monitors.pageErrors.push(err.message);
  });

  page.on('request', (req: Request) => {
    const url = req.url();
    if (url.startsWith('data:') || url.startsWith('blob:')) {
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') {
        monitors.externalRequests.push(url);
      }
    } catch {
      monitors.externalRequests.push(url);
    }
  });

  page.on('requestfailed', (req: Request) => {
    const failure = req.failure()?.errorText || 'unknown failure';
    // Ignore aborted media range probes if browser cancels prefetch on teardown
    if (!failure.includes('ERR_ABORTED')) {
      monitors.requestFailures.push(`${req.method()} ${req.url()} -> ${failure}`);
    }
  });

  page.on('response', (res: Response) => {
    if (res.status() >= 400) {
      if (options.allowResponse && options.allowResponse(res)) {
        allowedConsoleStatuses.add(res.status());
        return;
      }
      monitors.badResponses.push(`${res.status()} ${res.url()}`);
    }
  });

  return monitors;
}

export function assertCleanRuntime(monitors: RuntimeMonitors): void {
  expect(monitors.externalRequests, 'Zero external CDN/Stitch requests allowed').toEqual([]);
  expect(monitors.pageErrors, 'Zero uncaught page errors allowed').toEqual([]);
  expect(monitors.consoleErrors, 'Zero console.error messages allowed').toEqual([]);
  expect(monitors.requestFailures, 'Zero failed network requests allowed').toEqual([]);
  expect(monitors.badResponses, 'Zero >=400 responses allowed on valid journeys').toEqual([]);
}

export async function assertThemeAndContrast(page: Page): Promise<void> {
  const result = await page.evaluate(() => {
    function parseRgb(str: string): [number, number, number, number] | null {
      const m = str.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
      if (!m) return null;
      return [
        Number(m[1]),
        Number(m[2]),
        Number(m[3]),
        m[4] !== undefined ? Number(m[4]) : 1,
      ];
    }

    function channelLum(c: number): number {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    }

    function relLum(rgb: [number, number, number]): number {
      return (
        0.2126 * channelLum(rgb[0]) +
        0.7152 * channelLum(rgb[1]) +
        0.0722 * channelLum(rgb[2])
      );
    }

    function contrast(fg: [number, number, number], bg: [number, number, number]): number {
      const l1 = relLum(fg);
      const l2 = relLum(bg);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return (lighter + 0.05) / (darker + 0.05);
    }

    function resolveEffectiveBg(el: Element | null): [number, number, number] {
      let cur: Element | null = el;
      while (cur) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg[3] > 0) {
          return [bg[0], bg[1], bg[2]];
        }
        cur = cur.parentElement;
      }
      return [255, 255, 255];
    }

    const bodyStyle = getComputedStyle(document.body);
    const header = document.querySelector('.site-header');
    const headerShadow = header ? getComputedStyle(header).boxShadow : 'none';

    const card = document.querySelector('.card');
    const cardStyle = card ? getComputedStyle(card) : null;

    const btn = document.querySelector('.btn');
    const btnShadow = btn ? getComputedStyle(btn).boxShadow : 'none';

    const contrastSamples: Array<{ selector: string; ratio: number }> = [];
    for (const sel of ['h1', 'p', '.btn--primary', '.btn--whatsapp', '.nav-link--active']) {
      const el = document.querySelector(sel);
      if (el) {
        const st = getComputedStyle(el);
        const fg = parseRgb(st.color);
        const bg = resolveEffectiveBg(el);
        if (fg) {
          contrastSamples.push({
            selector: sel,
            ratio: contrast([fg[0], fg[1], fg[2]], bg),
          });
        }
      }
    }

    return {
      bodyBg: bodyStyle.backgroundColor,
      bodyColor: bodyStyle.color,
      headerShadow,
      btnShadow,
      cardBorderStyle: cardStyle?.borderTopStyle ?? null,
      cardBorderWidth: cardStyle?.borderTopWidth ?? null,
      cardBorderColor: cardStyle?.borderTopColor ?? null,
      cardShadow: cardStyle?.boxShadow ?? null,
      contrastSamples,
    };
  });

  expect(result.bodyBg).toBe('rgb(255, 255, 255)');
  expect(result.bodyColor).toBe('rgb(15, 23, 42)');
  expect(result.headerShadow).toBe('none');
  expect(result.btnShadow).toBe('none');

  if (result.cardShadow !== null) {
    expect(result.cardShadow).toBe('none');
    expect(result.cardBorderStyle).toBe('solid');
    expect(result.cardBorderWidth).toBe('1px');
    expect(result.cardBorderColor).toBe('rgb(226, 232, 240)');
  }

  for (const sample of result.contrastSamples) {
    expect(
      sample.ratio,
      `WCAG AA contrast >= 4.5:1 failed for ${sample.selector} (got ${sample.ratio.toFixed(2)})`,
    ).toBeGreaterThanOrEqual(4.5);
  }
}

export async function assertTypographyHierarchy(page: Page): Promise<void> {
  const typo = await page.evaluate(() => {
    const bodyStyle = getComputedStyle(document.body);
    const h1 = document.querySelector('h1');
    const h2 = document.querySelector('h2');
    return {
      fontFamily: bodyStyle.fontFamily,
      bodySize: parseFloat(bodyStyle.fontSize),
      h1Size: h1 ? parseFloat(getComputedStyle(h1).fontSize) : null,
      h2Size: h2 ? parseFloat(getComputedStyle(h2).fontSize) : null,
    };
  });

  expect(typo.fontFamily.toLowerCase()).toMatch(/inter|segoe ui|roboto|helvetica|arial|sans-serif/);
  expect(typo.fontFamily.toLowerCase()).not.toMatch(/^["']?(times|georgia|serif)/);
  expect(typo.bodySize).toBeGreaterThanOrEqual(16);

  if (typo.h1Size !== null) {
    expect(typo.h1Size).toBeGreaterThan(typo.bodySize);
  }
  if (typo.h1Size !== null && typo.h2Size !== null) {
    expect(typo.h1Size).toBeGreaterThan(typo.h2Size);
    expect(typo.h2Size).toBeGreaterThanOrEqual(typo.bodySize);
  }
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
}

export async function assertResponsiveNavigation(
  page: Page,
  isMobile: boolean,
): Promise<void> {
  const headerPos = await page.evaluate(() => {
    const header = document.querySelector('.site-header');
    return header ? getComputedStyle(header).position : null;
  });
  expect(headerPos).toBe('sticky');

  if (!isMobile) {
    const desktopLinksVisible = await page.locator('.navbar__links').isVisible();
    expect(desktopLinksVisible).toBe(true);
    const activeLinks = page.locator('.navbar__links [aria-current="page"]');
    const activeCount = await activeLinks.count();
    // On subpages or home, active nav link should be highlighted when matching nav item
    if (activeCount > 0) {
      await expect(activeLinks.first()).toHaveClass(/nav-link--active/);
    }
  } else {
    const toggle = page.locator('#mobile-nav-toggle');
    await expect(toggle).toBeVisible();
    const box = await toggle.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const drawer = page.locator('#mobile-nav-drawer');
    await expect(drawer).toBeVisible();

    const firstDrawerLink = drawer.locator('a, button').first();
    const linkBox = await firstDrawerLink.boundingBox();
    expect(linkBox).not.toBeNull();
    expect(linkBox!.height).toBeGreaterThanOrEqual(44);

    await page.keyboard.press('Escape');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(drawer).toBeHidden();
  }
}

export async function loginThroughUi(
  page: Page,
  email: string,
  password: string,
  expectedPathPrefix: string,
): Promise<void> {
  await page.goto('/login');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await Promise.all([
    page.waitForURL((url) => url.pathname.startsWith(expectedPathPrefix)),
    page.locator('#login-form button[type="submit"]').click(),
  ]);
}
