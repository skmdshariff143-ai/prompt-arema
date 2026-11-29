import { chromium } from 'playwright-core';

const CHROMIUM_EXEC = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE_URL = 'http://127.0.0.1:3000';

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROMIUM_EXEC,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });

  const pageErrors: string[] = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', (err: Error) => pageErrors.push(err.message));

  let passed = 0;
  let failed = 0;

  function assertCheck(name: string, ok: boolean, detail = '') {
    if (ok) {
      passed++;
      console.log(`PASS | ${name}${detail ? `: ${detail}` : ''}`);
    } else {
      failed++;
      console.error(`FAIL | ${name}${detail ? `: ${detail}` : ''}`);
    }
  }

  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });

    // 1. Verify TopBar Sign in button & 3D Bastion launch card on Mission Board
    const signInVisible = await page.getByTestId('topbar-signin-btn').isVisible();
    assertCheck('TopBar Google Sign-In button visible', signInVisible);

    const launchBtn = page.getByTestId('launch-arena3d-btn');
    await launchBtn.scrollIntoViewIfNeeded();
    assertCheck('Crystal Bastion 3D card visible on Mission Board', await launchBtn.isVisible());

    // 2. Launch Crystal Bastion 3D full-viewport Game Shell
    await launchBtn.click();
    await page.getByTestId('crystal-bastion-shell').waitFor({ state: 'visible', timeout: 10000 });

    // Verify TopBar is hidden inside 3D Game Shell
    const topBarCount = await page.locator('header').count();
    assertCheck('3D Game Shell hides website TopBar', topBarCount === 0, `headers=${topBarCount}`);

    // Verify Three.js WebGL canvas rendered with full-viewport dimensions
    const canvasBox = await page.getByTestId('crystal-bastion-canvas').boundingBox();
    assertCheck(
      'Three.js WebGL canvas mounts full viewport',
      Boolean(canvasBox && canvasBox.width >= 1200 && canvasBox.height >= 760),
      canvasBox ? `${Math.round(canvasBox.width)}x${Math.round(canvasBox.height)}` : 'missing'
    );

    // 3. Start Defense from Title Screen
    await page.getByTestId('bastion-start-btn').click();
    await page.getByTestId('bastion-control-dock').waitFor({ state: 'visible', timeout: 5000 });
    assertCheck('Crystal Bastion enters Playing phase with control dock', true);

    // Test collapsible bottom dock toggle
    await page.getByTestId('bastion-dock-toggle').click();
    const dockHidden = !(await page.getByTestId('bastion-control-dock').isVisible());
    await page.keyboard.press('KeyH');
    const dockReopened = await page.getByTestId('bastion-control-dock').isVisible();
    assertCheck(
      'Collapsible control dock toggles via click & H shortcut',
      dockHidden && dockReopened,
      `hidden=${dockHidden}, reopened=${dockReopened}`
    );

    // Test real-time keyboard controls (WASD, Space, Shift, E) without errors
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(220);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('Space');
    await page.keyboard.press('ShiftLeft');
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(300);

    // Test Esc Pause modal + Return to Missions
    await page.keyboard.press('Escape');
    const modalVisible = await page.getByTestId('bastion-modal').isVisible();
    assertCheck('Escape opens Pause modal with Leaderboard section', modalVisible);

    await page.getByRole('button', { name: /Return to Missions/i }).click();
    await page.getByTestId('launch-arena3d-btn').waitFor({ state: 'visible', timeout: 5000 });
    assertCheck('Return to Missions exits 3D shell cleanly', true);

    // 4. Verify Research Desk Live Web Grounding Panel
    await page.getByRole('button', { name: 'Research Desk' }).first().click();
    const groundingPanel = page.getByTestId('web-grounding-panel');
    await groundingPanel.scrollIntoViewIfNeeded();
    assertCheck('Research Desk Live Web Grounding panel visible', await groundingPanel.isVisible());

    await page.getByTestId('web-grounding-input').fill('What is the capital of Japan?');
    await page.getByTestId('web-grounding-submit').click();
    await page.getByTestId('web-grounding-result').waitFor({ state: 'visible', timeout: 25000 });
    const resultText = (await page.getByTestId('web-grounding-result').textContent()) ?? '';
    assertCheck(
      'Live Google Search Grounding returns verified answer in UI',
      /Tokyo/i.test(resultText) && /Verified Web Sources/i.test(resultText),
      `hasTokyo=${/Tokyo/i.test(resultText)}`
    );

    // 5. Verify zero uncaught page errors
    assertCheck('Zero uncaught runtime/WebGL errors', pageErrors.length === 0, pageErrors.join('; '));
  } finally {
    await browser.close();
  }

  console.log(`\nNew Features Summary: ${passed}/${passed + failed} checks passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
