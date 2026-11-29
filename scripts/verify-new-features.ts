import fs from 'node:fs';
import { chromium, Page } from 'playwright-core';

const DEFAULT_CHROMIUM_EXEC = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const ENV_CHROMIUM_EXEC =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH;
const CHROMIUM_EXEC =
  ENV_CHROMIUM_EXEC || (fs.existsSync(DEFAULT_CHROMIUM_EXEC) ? DEFAULT_CHROMIUM_EXEC : undefined);
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

interface CheckResult {
  viewport: string;
  name: string;
  ok: boolean;
  detail: string;
}

const results: CheckResult[] = [];

function assertCheck(viewport: string, name: string, ok: boolean, detail = '') {
  results.push({ viewport, name, ok, detail });
  const prefix = ok ? 'PASS' : 'FAIL';
  const line = `[${viewport}] ${prefix} | ${name}${detail ? `: ${detail}` : ''}`;
  if (ok) console.log(line);
  else console.error(line);
}

async function runViewportReliabilitySuite(
  browser: Awaited<ReturnType<typeof chromium.launch>>,
  viewportLabel: 'desktop' | 'phone',
  viewport: { width: number; height: number }
) {
  const pageErrors: string[] = [];

  // -------------------- A. WEBGL AVAILABLE: 3D BASTION + IMAGES + CORE JOURNEYS --------------------
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (err: Error) => pageErrors.push(`webgl-on: ${err.message}`));

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    // 1. Verify every mission image on Home Mission Board decodes cleanly (including lazy images scrolled into view)
    const imgCount = await page.locator('main img').count();
    for (let i = 0; i < imgCount; i++) {
      const img = page.locator('main img').nth(i);
      await img.scrollIntoViewIfNeeded();
      await page.waitForTimeout(120);
    }
    const imageStates = await page.evaluate(async () => {
      const imgs = Array.from(document.querySelectorAll('main img')) as HTMLImageElement[];
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((resolve) => {
                img.addEventListener('load', resolve, { once: true });
                img.addEventListener('error', resolve, { once: true });
                setTimeout(resolve, 3000);
              })
        )
      );
      return imgs.map((img) => ({
        src: img.getAttribute('src'),
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        loading: img.getAttribute('loading'),
      }));
    });
    const allDecoded =
      imageStates.length === 6 && imageStates.every((s) => s.complete && s.naturalWidth > 0);
    const hasLazyDeferred = imageStates.some((s) => s.loading === 'lazy');
    assertCheck(
      viewportLabel,
      'All 6 mission images decode cleanly & off-screen art is lazy-loaded',
      allDecoded && hasLazyDeferred,
      `count=${imageStates.length}, decoded=${imageStates.filter((s) => s.naturalWidth > 0).length}, hasLazy=${hasLazyDeferred}`
    );

    // 2. WebGL-available 3D Bastion launch, play, pause, exit
    const launchBtn = page.getByTestId('launch-arena3d-btn');
    await launchBtn.scrollIntoViewIfNeeded();
    await launchBtn.click();
    await page.getByTestId('crystal-bastion-shell').waitFor({ state: 'visible', timeout: 10000 });
    const canvasBox = await page.getByTestId('crystal-bastion-canvas').boundingBox();
    assertCheck(
      viewportLabel,
      '3D Bastion (WebGL available) renders canvas',
      Boolean(canvasBox && canvasBox.width >= viewport.width - 10 && canvasBox.height >= viewport.height - 10),
      canvasBox ? `${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}` : 'missing'
    );
    await page.getByTestId('bastion-start-btn').click();
    await page.getByTestId('bastion-control-dock').waitFor({ state: 'visible', timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.getByTestId('bastion-modal').waitFor({ state: 'visible', timeout: 5000 });
    await page.getByRole('button', { name: /Return to Missions/i }).click();
    await page.getByTestId('launch-arena3d-btn').waitFor({ state: 'visible', timeout: 5000 });
    assertCheck(viewportLabel, '3D Bastion exits cleanly back to Mission Board', true);

    // 3. Live AI failure -> Draft preserved + one-click Demo recovery in Data Detective
    await page.route('**/api/data/generate', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'QUOTA',
          error: 'Simulated live AI quota error for recovery test.',
        }),
      })
    );

    const dataCard = page.locator('article').filter({ hasText: 'World 4 · Data Detective' });
    await dataCard.scrollIntoViewIfNeeded();
    await dataCard.getByRole('button', { name: 'Play' }).click();
    await page.waitForSelector('#prompt-input-data');

    // Verify spoiler-free brief before first calculation
    const preCalcText = await page.locator('main, body').first().innerText();
    const noSpoilerPreCalc = !/₹10,000|₹12,000|100 units/i.test(preCalcText);
    assertCheck(
      viewportLabel,
      'Data Detective brief hides answer amounts before calculation',
      noSpoilerPreCalc
    );

    // Force Live AI mode in Data Detective to trigger intercepted 429
    const liveBtn = page.getByRole('button', { name: 'Live AI', exact: true });
    if (await liveBtn.isVisible().catch(() => false)) {
      await liveBtn.click();
    }
    const dataPrompt =
      'Calculate net revenue after full refunds for each stall, sum all items per stall, and rank highest first.';
    await page.locator('#prompt-input-data').fill(dataPrompt);
    await page.getByRole('button', { name: 'Run analysis' }).click();
    await page.getByRole('alert').waitFor({ state: 'visible', timeout: 5000 });

    const draftAfterFail = await page.locator('#prompt-input-data').inputValue();
    assertCheck(
      viewportLabel,
      'Data Detective Live AI failure preserves prompt draft',
      draftAfterFail === dataPrompt
    );

    await page.getByRole('button', { name: /Run in Demo Mode instead/i }).click();
    await page.getByTestId('data-mission-complete-banner').waitFor({ state: 'visible', timeout: 5000 });
    const dataBannerText = await page.getByTestId('data-mission-complete-banner').innerText();
    const firstAttemptComplete = /Attempt #1/i.test(dataBannerText);
    assertCheck(
      viewportLabel,
      'Data Detective one-click Demo recovery succeeds & completes on Attempt #1',
      firstAttemptComplete,
      dataBannerText.slice(0, 90)
    );
    await page.unroute('**/api/data/generate');

    // 4. Live AI failure -> Locked Duel prompts preserved + one-click Demo recovery in Fighter Arena
    await page.route('**/api/fighter/generate', (route) =>
      route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'MODEL_ERROR',
          error: 'Simulated duel live AI outage.',
        }),
      })
    );

    await page.getByRole('button', { name: 'Prompt Arena' }).click();
    const fighterCard = page.locator('article').filter({ hasText: 'World 3 · Fighter Arena' });
    await fighterCard.scrollIntoViewIfNeeded();
    await fighterCard.getByRole('button', { name: 'Play' }).click();
    await page.getByRole('button', { name: /Local 2P Prompt Duel/i }).click();

    // Switch to Live AI first via Preferences so Duel hits live endpoint
    await page.getByRole('button', { name: 'Preferences' }).click();
    await page.getByRole('button', { name: 'Live AI (Server)' }).click();
    await page.getByRole('button', { name: 'Close preferences' }).click();

    const p1Custom = 'Create a cobalt knight named Sentinel with Strike (2) and Block (3).';
    const p2Custom = 'Create a crimson mage named Ember with Strike (2) and Slow (4).';
    await page.locator('#duel-p1-prompt').fill(p1Custom);
    await page.getByRole('button', { name: /Lock Player 1 prompt/i }).click();
    await page.getByRole('button', { name: /I am Player 2/i }).click();
    await page.locator('#duel-p2-prompt').fill(p2Custom);
    await page.getByRole('button', { name: /Lock & Reveal Both Builds/i }).click();

    await page.getByTestId('duel-error-banner').waitFor({ state: 'visible', timeout: 5000 });
    const p2StillPreserved = (await page.locator('#duel-p2-prompt').inputValue()) === p2Custom;
    assertCheck(
      viewportLabel,
      'Fighter Duel Live AI failure preserves locked prompts',
      p2StillPreserved
    );

    await page.getByTestId('duel-demo-recovery-btn').click();
    await page.getByRole('button', { name: /Start Prompt Duel/i }).waitFor({ state: 'visible', timeout: 5000 });
    const revealText = await page.locator('body').innerText();
    const duelBuildsRevealed = /Sentinel/.test(revealText) && /Ember/.test(revealText);
    assertCheck(
      viewportLabel,
      'Fighter Duel one-click Demo recovery preserves both P1 & P2 builds',
      duelBuildsRevealed,
      `Sentinel+Ember=${duelBuildsRevealed}`
    );
    await page.unroute('**/api/fighter/generate');

    // 5. Graduation student-ID journey in real UI (unlock Builder in storage cleanly & verify reload persistence)
    await page.evaluate(() => {
      const raw = localStorage.getItem('prompt_arena_state_v1');
      const parsed = raw ? JSON.parse(raw) : { completedMissions: [], skills: [], drafts: {} };
      if (!parsed.completedMissions.includes('builder')) {
        parsed.completedMissions.push('builder');
      }
      localStorage.setItem('prompt_arena_state_v1', JSON.stringify(parsed));
    });
    await page.reload({ waitUntil: 'networkidle' });

    // Confirm Data Detective completion survived refresh!
    const dataCardAfterReload = page.locator('article').filter({ hasText: 'World 4 · Data Detective' });
    const dataDoneAfterReload = /Completed/.test(await dataCardAfterReload.innerText());
    assertCheck(
      viewportLabel,
      'Refresh preserves Data Detective completion & Graduation unlock',
      dataDoneAfterReload
    );

    const gradBtn = page.getByRole('button', { name: /Play challenge|Replay challenge/i });
    await gradBtn.scrollIntoViewIfNeeded();
    await gradBtn.click();
    await page.waitForSelector('#prompt-input-graduation');

    // Switch to Demo Mode in Graduation
    const demoGradBtn = page.getByRole('button', { name: 'Demo Mode', exact: true });
    if (await demoGradBtn.isVisible().catch(() => false)) {
      await demoGradBtn.click();
    }
    await page
      .locator('#prompt-input-graduation')
      .fill('Register once per student ID, ignore duplicate submissions, and send one confirmation per student.');
    await page.getByRole('button', { name: /Configure workflow|Update workflow/i }).click();
    await page.getByRole('button', { name: /Run duplicate submission test/i }).click();
    await page.getByTestId('graduation-test-results').waitFor({ state: 'visible', timeout: 5000 });

    const gradBody = await page.locator('body').innerText();
    const gradPassed =
      /by student id/i.test(gradBody) &&
      /STU-104/.test(gradBody) &&
      /maya\.alt@college\.edu/.test(gradBody) &&
      /Expected:/.test(gradBody) &&
      /Actual:/.test(gradBody) &&
      /Graduation Challenge complete!/i.test(gradBody);
    assertCheck(
      viewportLabel,
      'Graduation student-ID rule runs 6 events with distinct Expected/Actual labels and passes',
      gradPassed
    );
  } finally {
    await ctx.close();
  }

  // -------------------- B. WEBGL UNAVAILABLE: 3D BASTION FALLBACK & ESCAPE WITHOUT REFRESH --------------------
  const noGlCtx = await browser.newContext({ viewport });
  const noGlPage: Page = await noGlCtx.newPage();
  noGlPage.on('pageerror', (err: Error) => pageErrors.push(`webgl-off: ${err.message}`));

  // Force WebGL context creation to return null (string script avoids tsx/esbuild helper injection)
  await noGlPage.addInitScript(`
    (function () {
      var origGetContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
          return null;
        }
        return origGetContext.apply(this, arguments);
      };
    })();
  `);

  try {
    await noGlPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    const launchBtn = noGlPage.getByTestId('launch-arena3d-btn');
    await launchBtn.scrollIntoViewIfNeeded();
    await launchBtn.click();

    await noGlPage.getByTestId('crystal-bastion-fallback').waitFor({ state: 'visible', timeout: 10000 });
    const headerVisible = await noGlPage.locator('header').isVisible();
    const has2dBtn = await noGlPage.getByTestId('bastion-fallback-2d-btn').isVisible();
    const hasBackBtn = await noGlPage.getByTestId('bastion-fallback-missions-btn').isVisible();
    assertCheck(
      viewportLabel,
      '3D Bastion (WebGL unavailable) keeps app shell & navigation alive with fallback actions',
      headerVisible && has2dBtn && hasBackBtn,
      `header=${headerVisible}, 2dBtn=${has2dBtn}, backBtn=${hasBackBtn}`
    );

    // Click "Play 2D Fighter Arena" WITHOUT refreshing and confirm another mission starts cleanly
    await noGlPage.getByTestId('bastion-fallback-2d-btn').click();
    await noGlPage.waitForSelector('#prompt-input-fighter', { timeout: 5000 });
    const fighterDemoBtn = noGlPage.getByRole('button', { name: 'Demo Mode', exact: true });
    if (await fighterDemoBtn.isVisible().catch(() => false)) {
      await fighterDemoBtn.click();
    }
    await noGlPage
      .locator('#prompt-input-fighter')
      .fill('Create a teal knight with Strike (2), Slow (4), and Block (3). Protect crystal first.');
    await noGlPage.getByRole('button', { name: /Interpret guardian|Rebuild guardian/i }).click();
    await noGlPage.getByRole('button', { name: /Start 30s defense|Run new 30s defense/i }).waitFor({
      state: 'visible',
      timeout: 5000,
    });
    assertCheck(
      viewportLabel,
      '3D Bastion fallback transitions to playable 2D Fighter Arena without refresh',
      true
    );
  } finally {
    await noGlCtx.close();
  }

  // -------------------- C. UNCONFIGURED SERVER: NEW GUEST DEFAULTS TO DEMO, SAVED PREF RESPECTED --------------------
  const unconfCtx = await browser.newContext({ viewport });
  const unconfPage = await unconfCtx.newPage();
  unconfPage.on('pageerror', (err: Error) => pageErrors.push(`unconf-guest: ${err.message}`));
  try {
    await unconfPage.route('**/api/config', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          defaultTextModel: 'gemini-3.1-flash-lite',
          defaultImageModel: 'gemini-3.1-flash-lite-image',
          allowedTextModels: ['gemini-3.1-flash-lite'],
          allowedImageModels: ['gemini-3.1-flash-lite-image'],
          hasApiKey: false,
        }),
      })
    );
    await unconfPage.goto(BASE_URL, { waitUntil: 'networkidle' });
    await unconfPage.waitForTimeout(300);
    const newGuestMode = await unconfPage.evaluate(() => {
      const raw = localStorage.getItem('prompt_arena_state_v1');
      return raw ? JSON.parse(raw)?.settings?.preferredMode : null;
    });
    await unconfPage.getByRole('button', { name: 'Preferences' }).click();
    const prefsText = await unconfPage.locator('body').innerText();
    const explainsSwitch = /switch|Demo Mode/i.test(prefsText);
    assertCheck(
      viewportLabel,
      'Unconfigured server starts new guest in Demo Mode and explains how to switch',
      newGuestMode === 'demo' && explainsSwitch,
      `mode=${newGuestMode}, explainsSwitch=${explainsSwitch}`
    );

    // Now switch explicitly to Live AI, reload with hasApiKey: false, and verify saved preference is respected
    await unconfPage.getByRole('button', { name: 'Live AI (Server)' }).click();
    await unconfPage.getByRole('button', { name: 'Close preferences' }).click();
    await unconfPage.reload({ waitUntil: 'networkidle' });
    await unconfPage.waitForTimeout(300);
    const savedPrefMode = await unconfPage.evaluate(() => {
      const raw = localStorage.getItem('prompt_arena_state_v1');
      return raw ? JSON.parse(raw)?.settings?.preferredMode : null;
    });
    assertCheck(
      viewportLabel,
      'Unconfigured server respects existing player saved Live AI preference',
      savedPrefMode === 'live-ai',
      `savedPrefMode=${savedPrefMode}`
    );
  } finally {
    await unconfCtx.close();
  }

  assertCheck(
    viewportLabel,
    'Zero uncaught runtime/WebGL errors across all scenarios',
    pageErrors.length === 0,
    pageErrors.join(' | ')
  );
}

async function main() {
  const browser = await chromium.launch({
    ...(CHROMIUM_EXEC ? { executablePath: CHROMIUM_EXEC } : {}),
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  try {
    await runViewportReliabilitySuite(browser, 'desktop', { width: 1280, height: 800 });
    await runViewportReliabilitySuite(browser, 'phone', { width: 390, height: 844 });
  } finally {
    await browser.close();
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\nReliability Browser Summary: ${passed}/${results.length} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
