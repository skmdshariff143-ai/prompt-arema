import fs from 'node:fs';
import { chromium, Page } from 'playwright-core';

const DEFAULT_CHROMIUM_EXEC = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
const ENV_CHROMIUM_EXEC =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || process.env.CHROMIUM_PATH;
const CHROMIUM_EXEC =
  ENV_CHROMIUM_EXEC || (fs.existsSync(DEFAULT_CHROMIUM_EXEC) ? DEFAULT_CHROMIUM_EXEC : undefined);
const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000';

interface CheckLog {
  viewport: string;
  step: string;
  status: 'PASS' | 'ISSUE';
  detail: string;
}

const logs: CheckLog[] = [];

function record(viewport: string, step: string, status: 'PASS' | 'ISSUE', detail: string) {
  logs.push({ viewport, step, status, detail });
  console.log(`[${viewport}] ${status} | ${step}: ${detail}`);
}

async function checkHorizontalOverflow(page: Page, viewport: string, label: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  if (scrollWidth > innerWidth + 1) {
    record(
      viewport,
      `Overflow (${label})`,
      'ISSUE',
      `scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`
    );
  } else {
    record(
      viewport,
      `Overflow (${label})`,
      'PASS',
      `scrollWidth=${scrollWidth} <= innerWidth=${innerWidth}`
    );
  }
}

async function runDataDetectiveJourney(page: Page, viewport: 'desktop' | 'phone') {
  const isPhone = viewport === 'phone';
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    localStorage.clear();
  });
  await page.reload({ waitUntil: 'networkidle' });

  await checkHorizontalOverflow(page, viewport, 'Home Mission Board');

  // Switch to Demo Mode via Preferences modal
  await page.getByRole('button', { name: 'Preferences' }).click();
  await page.getByRole('button', { name: 'Demo Mode (Local)' }).click();
  await page.getByRole('button', { name: 'Close preferences' }).click();

  // Open Data Detective from mission board
  const dataCard = page.locator('article').filter({ hasText: 'World 4 · Data Detective' });
  await dataCard.getByRole('button', { name: 'Play' }).click();
  await page.waitForSelector('#prompt-input-data');
  await checkHorizontalOverflow(page, viewport, 'Data Detective initial');

  // 1. Enter "Which stall sold the most units?" using keyboard focus + button
  const textarea = page.locator('#prompt-input-data');
  await textarea.focus();
  await textarea.fill('Which stall sold the most units?');
  const runBtn = page.getByRole('button', { name: 'Run analysis' });
  await runBtn.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);

  const textAfter1 = await page.locator('body').innerText();
  const hasFood100 = textAfter1.includes('#1 Food — 100 units');
  const hasDiffQuestion = /different question/i.test(textAfter1);
  record(
    viewport,
    'Data Detective Attempt 1 (units sold)',
    hasFood100 && hasDiffQuestion ? 'PASS' : 'ISSUE',
    `Food 100 units=${hasFood100}, explains different question=${hasDiffQuestion}`
  );
  await checkHorizontalOverflow(page, viewport, 'Data Detective Attempt 1');

  // Click direct "Revise prompt" CTA right after Attempt 1 and verify focus + draft preserved
  const reviseBtn = page.getByRole('button', { name: 'Revise prompt' });
  const reviseBtnVisible = await reviseBtn.isVisible().catch(() => false);
  let draftPreservedAndFocused = false;
  if (reviseBtnVisible) {
    await reviseBtn.click();
    await page.waitForTimeout(150);
    const val = await textarea.inputValue();
    const focusedId = await page.evaluate(() => document.activeElement?.id ?? '');
    draftPreservedAndFocused =
      val === 'Which stall sold the most units?' && focusedId === 'prompt-input-data';
  }
  record(
    viewport,
    'Data Detective Revise prompt CTA + draft preservation + keyboard focus',
    reviseBtnVisible && draftPreservedAndFocused ? 'PASS' : 'ISSUE',
    `reviseVisible=${reviseBtnVisible}, draftPreservedAndFocused=${draftPreservedAndFocused}`
  );

  // 2. Revise to net revenue prompt
  await textarea.fill(
    'For each stall, show how much money it kept after refunds. Rank the stalls from highest to lowest.'
  );
  await page.getByRole('button', { name: 'Run analysis' }).click();
  await page.waitForTimeout(200);

  const textAfter2 = await page.locator('body').innerText();
  const hasRobotics10k = textAfter2.includes('#1 Robotics — ₹10,000');
  const explainsWhyChanged =
    /Food won before/i.test(textAfter2) &&
    /Robotics wins now/i.test(textAfter2) &&
    /₹9,000/.test(textAfter2) &&
    /₹1,000/.test(textAfter2);

  // Open optional calculation details toggle
  const calcDetailsBtn = page.getByRole('button', { name: 'Show calculation details' }).first();
  await calcDetailsBtn.click();
  await page.waitForTimeout(100);
  const textWithCalc = await page.locator('body').innerText();
  const hasRowEquations =
    textWithCalc.includes('Sensor kit (10 − 1) × ₹1,000 = ₹9,000') &&
    textWithCalc.includes('Robot badge (20 − 0) × ₹50 = ₹1,000');

  record(
    viewport,
    'Data Detective Attempt 2 (net revenue + derived ₹9,000 + ₹1,000 explanation)',
    hasRobotics10k && explainsWhyChanged && hasRowEquations ? 'PASS' : 'ISSUE',
    `Robotics ₹10,000=${hasRobotics10k}, explainsChange=${explainsWhyChanged}, rowEquations=${hasRowEquations}`
  );
  await checkHorizontalOverflow(page, viewport, 'Data Detective Attempt 2');

  // 3. Open Compare Attempts via the next-action button directly below the result
  await page.getByRole('button', { name: 'Compare attempts (2)', exact: true }).click();
  await page.waitForTimeout(200);

  const compareText = await page.locator('body').innerText();
  const hasPrompt1Exact = compareText.includes('Which stall sold the most units?');
  const hasPrompt2Exact = compareText.includes(
    'For each stall, show how much money it kept after refunds. Rank the stalls from highest to lowest.'
  );
  const hasBothWinners =
    compareText.includes('Food') &&
    compareText.includes('100 units') &&
    compareText.includes('Robotics') &&
    compareText.includes('₹10,000');
  const hasChangeReason =
    /deducted refunds to calculate net revenue/i.test(compareText) &&
    /Why the winner changed/i.test(compareText);
  record(
    viewport,
    'Data Detective Compare Attempts (both prompts + both winners + reason)',
    hasPrompt1Exact && hasPrompt2Exact && hasBothWinners && hasChangeReason ? 'PASS' : 'ISSUE',
    `prompt1Exact=${hasPrompt1Exact}, prompt2Exact=${hasPrompt2Exact}, bothWinners=${hasBothWinners}, reason=${hasChangeReason}`
  );
  await checkHorizontalOverflow(page, viewport, 'Data Detective Compare');

  // 4. Return to Analysis tab and run "Check my method" predicting Gaming
  if (isPhone) {
    await page.getByRole('button', { name: 'Analyze', exact: true }).click();
  } else {
    await page.getByRole('button', { name: /Analysis & Method Check/i }).click();
  }
  await page.waitForTimeout(200);

  await page.getByRole('button', { name: /Yes — Gaming takes #1/i }).click();
  await page.getByRole('button', { name: 'Rerun my saved method' }).click();
  await page.waitForTimeout(200);

  const methodText = await page.locator('body').innerText();
  const hasGaming11250 = methodText.includes('Updated #1: Gaming (₹11,250)');
  const originalStillRobotics = methodText.includes('#1 Robotics — ₹10,000');
  record(
    viewport,
    'Data Detective Check my method (Gaming ₹11,250 + original Robotics preserved)',
    hasGaming11250 && originalStillRobotics ? 'PASS' : 'ISSUE',
    `Gaming ₹11,250=${hasGaming11250}, original Robotics ₹10,000 intact=${originalStillRobotics}`
  );
  await checkHorizontalOverflow(page, viewport, 'Data Detective Check my method');

  // 5. Separate attempt: "Which stall did best?" -> pick clarification button
  await page.getByRole('button', { name: 'Revise prompt' }).click();
  await page.waitForTimeout(150);
  await textarea.fill('Which stall did best?');
  await page.getByRole('button', { name: 'Run analysis' }).click();
  await page.waitForTimeout(200);

  const ambigText = await page.locator('body').innerText();
  const asksClarify = /Clarification needed before calculating/i.test(ambigText);
  record(
    viewport,
    'Data Detective Ambiguous prompt asks clarification',
    asksClarify ? 'PASS' : 'ISSUE',
    `asksClarify=${asksClarify}`
  );

  await page.getByRole('button', { name: /Gross revenue before refunds/i }).click();
  await page.waitForTimeout(200);
  const afterClarify = await page.locator('body').innerText();
  const distinguishesOriginalAndUi =
    afterClarify.includes('Original prompt wording:') &&
    afterClarify.includes('Which stall did best?') &&
    afterClarify.includes('Explicit UI choice applied:') &&
    afterClarify.includes('Gross revenue before refunds') &&
    afterClarify.includes('#1 Gaming — ₹12,000');
  record(
    viewport,
    'Data Detective Clarification distinguishes typed words vs button choice',
    distinguishesOriginalAndUi ? 'PASS' : 'ISSUE',
    `distinguishes=${distinguishesOriginalAndUi}`
  );

  // 6. Refresh page, reopen Data Detective, confirm saved attempts & comparison recovered
  await page.reload({ waitUntil: 'networkidle' });
  const dataCardAfterReload = page.locator('article').filter({ hasText: 'World 4 · Data Detective' });
  await dataCardAfterReload.getByRole('button', { name: /Play/i }).click();
  await page.waitForTimeout(200);

  if (isPhone) {
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Compare Attempts (3)', exact: true }).click();
  }
  await page.waitForTimeout(200);
  const recoveredText = await page.locator('body').innerText();
  const recoveredAttempts =
    recoveredText.includes('Attempt #1') &&
    recoveredText.includes('Attempt #2') &&
    recoveredText.includes('Attempt #3') &&
    recoveredText.includes('Explicit UI button choice applied separately: Gross revenue before refunds');
  record(
    viewport,
    'Data Detective persistence across reload (attempts + compare + UI choice)',
    recoveredAttempts ? 'PASS' : 'ISSUE',
    `recovered=${recoveredAttempts}`
  );

  record(
    viewport,
    'Data Detective runtime page errors',
    pageErrors.length === 0 ? 'PASS' : 'ISSUE',
    pageErrors.length === 0 ? '0 uncaught page errors' : pageErrors.join('; ')
  );
}

async function runBuilderLabJourney(page: Page, viewport: 'desktop' | 'phone') {
  const isPhone = viewport === 'phone';
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // Switch to Demo Mode
  await page.getByRole('button', { name: 'Preferences' }).click();
  await page.getByRole('button', { name: 'Demo Mode (Local)' }).click();
  await page.getByRole('button', { name: 'Close preferences' }).click();

  // Open Builder Lab
  const builderCard = page.locator('article').filter({ hasText: 'World 1 · Builder Lab' });
  await builderCard.getByRole('button', { name: 'Play' }).click();
  await page.waitForSelector('#prompt-input-builder');

  // 1. "Build a tech-fest quiz."
  const textarea = page.locator('#prompt-input-builder');
  await textarea.fill('Build a tech-fest quiz.');
  await page.getByRole('button', { name: 'Build quiz' }).click();
  await page.waitForTimeout(200);

  await page.getByRole('button', { name: 'Test my app' }).click();
  await page.waitForTimeout(200);

  const builderText1 = await page.locator('body').innerText();
  const restartDefaultVisible = builderText1.includes(
    'Restart passed. The builder supplied this rule by default.'
  );
  record(
    viewport,
    'Builder Lab Attempt 1 ("Build a tech-fest quiz.") default attribution',
    restartDefaultVisible ? 'PASS' : 'ISSUE',
    `restartDefaultVisible=${restartDefaultVisible}`
  );
  await checkHorizontalOverflow(page, viewport, 'Builder Lab Attempt 1');

  // 2. Revise to "Build a quiz. Restart should clear my score."
  if (isPhone) {
    await page.getByRole('button', { name: 'Create', exact: true }).click();
  }
  await textarea.fill('Build a quiz. Restart should clear my score.');
  await page.getByRole('button', { name: 'Rebuild quiz' }).click();
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Test my app' }).click();
  await page.waitForTimeout(200);

  const builderText2 = await page.locator('body').innerText();
  const quotesScoreReset =
    builderText2.includes('Clear score to 0 · Prompt instruction') &&
    builderText2.includes('Restart should clear my score');
  const distinguishesReturnToQ1Default =
    builderText2.includes('Return to Question 1 · Builder default') &&
    builderText2.includes('Returning to Question 1 was supplied by builder default.');
  record(
    viewport,
    'Builder Lab Attempt 2 quotes exact score-reset instruction',
    quotesScoreReset ? 'PASS' : 'ISSUE',
    `quotesScoreReset=${quotesScoreReset}`
  );
  record(
    viewport,
    'Builder Lab Attempt 2 distinguishes Return-to-Q1 as builder default',
    distinguishesReturnToQ1Default ? 'PASS' : 'ISSUE',
    `distinguishesReturnToQ1Default=${distinguishesReturnToQ1Default}`
  );
  await checkHorizontalOverflow(page, viewport, 'Builder Lab Attempt 2');

  // Verify Builder Lab Compare tab also works cleanly on both desktop and phone
  if (isPhone) {
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
  } else {
    await page.getByRole('button', { name: /Compare Attempts \(2\)/i }).click();
  }
  await page.waitForTimeout(200);
  const builderCompareText = await page.locator('body').innerText();
  const builderCompareOk =
    builderCompareText.includes('Build a tech-fest quiz.') &&
    builderCompareText.includes('Build a quiz. Restart should clear my score.');
  record(
    viewport,
    'Builder Lab Compare Attempts shows both original prompts',
    builderCompareOk ? 'PASS' : 'ISSUE',
    `builderCompareOk=${builderCompareOk}`
  );
  await checkHorizontalOverflow(page, viewport, 'Builder Lab Compare');

  // 3. Refresh page and verify Graduation Challenge remains unlocked & accessible
  await page.reload({ waitUntil: 'networkidle' });
  const gradBtn = page.getByRole('button', { name: /Play challenge|Replay challenge/i });
  const gradVisible = await gradBtn.isVisible().catch(() => false);
  let gradOpened = false;
  if (gradVisible) {
    await gradBtn.click();
    await page.waitForTimeout(200);
    const gradBody = await page.locator('body').innerText();
    gradOpened = gradBody.includes('One registration, one confirmation');
  }
  record(
    viewport,
    'Graduation Challenge remains unlocked & accessible after refresh',
    gradVisible && gradOpened ? 'PASS' : 'ISSUE',
    `gradVisible=${gradVisible}, gradOpened=${gradOpened}`
  );

  record(
    viewport,
    'Builder Lab runtime page errors',
    pageErrors.length === 0 ? 'PASS' : 'ISSUE',
    pageErrors.length === 0 ? '0 uncaught page errors' : pageErrors.join('; ')
  );
}

async function runResearchDeskJourney(page: Page, viewport: 'desktop' | 'phone') {
  const isPhone = viewport === 'phone';
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // Switch to Demo Mode
  await page.getByRole('button', { name: 'Preferences' }).click();
  await page.getByRole('button', { name: 'Demo Mode (Local)' }).click();
  await page.getByRole('button', { name: 'Close preferences' }).click();

  // Open Research Desk from mission board
  const researchCard = page.locator('article').filter({ hasText: 'World 5 · Research Desk' });
  await researchCard.getByRole('button', { name: 'Play' }).click();
  await page.waitForSelector('#prompt-input-research');
  await checkHorizontalOverflow(page, viewport, 'Research Desk initial');

  // 1. Open quick-reopen Sources (3) modal, verify D1-D3 readable, close with Escape
  const sourcesBtn = page.getByRole('button', { name: 'Sources (3)' });
  await sourcesBtn.click();
  await page.waitForTimeout(150);
  const sourcesDialog = page.getByRole('dialog', { name: 'Robotics Workshop Source Documents' });
  const sourcesVisible = await sourcesDialog.isVisible();
  const sourcesText = sourcesVisible ? await sourcesDialog.innerText() : '';
  const allThreeDocsReadable =
    sourcesText.includes('D1 · Original event notice') &&
    sourcesText.includes('Seminar Hall A') &&
    sourcesText.includes('D2 · Organizer’s venue update') &&
    sourcesText.includes('Innovation Lab B') &&
    sourcesText.includes('D3 · Registration FAQ') &&
    sourcesText.includes('15 minutes before the workshop');
  await checkHorizontalOverflow(page, viewport, 'Research Desk Sources reader');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const sourcesClosed = !(await sourcesDialog.isVisible().catch(() => false));
  record(
    viewport,
    'Research Desk open/close Sources (3) reader',
    sourcesVisible && allThreeDocsReadable && sourcesClosed ? 'PASS' : 'ISSUE',
    `opened=${sourcesVisible}, docsReadable=${allThreeDocsReadable}, closedOnEscape=${sourcesClosed}`
  );

  // 2. Submit D1-only prompt
  const textarea = page.locator('#prompt-input-research');
  await textarea.fill('Using only the original notice, where is the workshop?');
  await page.getByRole('button', { name: 'Draft & verify announcement' }).click();
  await page.waitForTimeout(200);

  const textAfter1 = await page.locator('body').innerText();
  const hasSeminarHallA = textAfter1.includes('Seminar Hall A');
  const separatesPromptVsBrief =
    textAfter1.includes('Followed your prompt') &&
    textAfter1.includes('Organizer’s brief still incomplete');
  const appDefaultCredit = textAfter1.includes('Citations shown by app default');
  record(
    viewport,
    'Research Desk Attempt 1 (D1-only -> Seminar Hall A + dual feedback)',
    hasSeminarHallA && separatesPromptVsBrief && appDefaultCredit ? 'PASS' : 'ISSUE',
    `SeminarHallA=${hasSeminarHallA}, dualFeedback=${separatesPromptVsBrief}, appDefaultCredit=${appDefaultCredit}`
  );
  await checkHorizontalOverflow(page, viewport, 'Research Desk Attempt 1');

  // 3. Revise prompt to full brief with quotes and certificate check
  await page.getByRole('button', { name: 'Revise prompt' }).click();
  await page.waitForTimeout(150);
  const revisedPrompt =
    'Use the organizer’s update for the current venue. Give the date and start time, quote the evidence for each, and say whether the documents confirm certificates.';
  await textarea.fill(revisedPrompt);
  await page.getByRole('button', { name: 'Draft & verify announcement' }).click();
  await page.waitForTimeout(200);

  const textAfter2 = await page.locator('body').innerText();
  const hasUpdatedVenueAndSchedule =
    textAfter2.includes('Innovation Lab B') &&
    textAfter2.includes('12 August') &&
    textAfter2.includes('10:00 AM');
  const hasMissingCertHonest =
    textAfter2.includes('Not confirmed in supplied documents') &&
    textAfter2.includes('do not say whether participation certificates will be issued');
  const hasBriefSatisfied = textAfter2.includes('Satisfies organizer’s brief');
  const hasPromptQuoteCredit = textAfter2.includes('Quotes requested in your prompt');
  record(
    viewport,
    'Research Desk Attempt 2 (Innovation Lab B, 12 Aug 10:00 AM, missing cert, brief satisfied)',
    hasUpdatedVenueAndSchedule && hasMissingCertHonest && hasBriefSatisfied && hasPromptQuoteCredit
      ? 'PASS'
      : 'ISSUE',
    `venueAndTime=${hasUpdatedVenueAndSchedule}, missingCert=${hasMissingCertHonest}, briefSatisfied=${hasBriefSatisfied}, quoteCredit=${hasPromptQuoteCredit}`
  );
  await checkHorizontalOverflow(page, viewport, 'Research Desk Attempt 2');

  // 4. Inspect a citation via keyboard/click: focus moves into modal, <mark> highlights exact quote, wraps cleanly, Escape restores focus to trigger button!
  const inspectD2Btn = page.getByRole('button', { name: 'Inspect quote in D2' }).first();
  await inspectD2Btn.focus();
  await inspectD2Btn.click();
  await page.waitForTimeout(150);

  const inspectorDialog = page.getByRole('dialog');
  const inspectorOpen = await inspectorDialog.isVisible();
  const markText = inspectorOpen ? await inspectorDialog.locator('mark').innerText() : '';
  const exactHighlight =
    markText === 'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B.';
  const focusMovedIntoModal = await page.evaluate(() => {
    const dialog = document.querySelector('[role="dialog"]');
    return Boolean(dialog && document.activeElement && dialog.contains(document.activeElement));
  });
  await checkHorizontalOverflow(page, viewport, 'Research Desk Citation Inspector');

  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const inspectorClosed = !(await inspectorDialog.isVisible().catch(() => false));
  const focusReturnedToTrigger = await page.evaluate(() => {
    return document.activeElement?.textContent?.includes('Inspect quote in D2') ?? false;
  });
  record(
    viewport,
    'Research Desk Citation Inspector (exact highlight + keyboard focus open/close return)',
    inspectorOpen && exactHighlight && focusMovedIntoModal && inspectorClosed && focusReturnedToTrigger
      ? 'PASS'
      : 'ISSUE',
    `open=${inspectorOpen}, exactHighlight=${exactHighlight}, focusIn=${focusMovedIntoModal}, closed=${inspectorClosed}, focusReturn=${focusReturnedToTrigger}`
  );

  // 5. Open Compare Attempts and verify instruction, newly relevant source D2, and changed venue claim
  await page.getByRole('button', { name: 'Compare attempts (2)', exact: true }).click();
  await page.waitForTimeout(200);
  const compareText = await page.locator('body').innerText();
  const compareValid =
    compareText.includes('Using only the original notice, where is the workshop?') &&
    compareText.includes(revisedPrompt) &&
    compareText.includes('Instruction changed:') &&
    compareText.includes('Source that became relevant:') &&
    compareText.includes('D2 · Organizer’s venue update') &&
    compareText.includes('Claim that changed:') &&
    compareText.includes('Seminar Hall A') &&
    compareText.includes('Innovation Lab B');
  record(
    viewport,
    'Research Desk Compare Attempts (prompts + changed instruction + D2 source + venue claim)',
    compareValid ? 'PASS' : 'ISSUE',
    `compareValid=${compareValid}`
  );
  await checkHorizontalOverflow(page, viewport, 'Research Desk Compare');

  // 6. Return to Verify view and complete New Evidence (D4) round
  if (isPhone) {
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Announcement & Evidence', exact: true }).click();
  }
  await page.waitForTimeout(200);

  await page
    .getByRole('button', { name: /Certificate policy updates \(with full-attendance condition\)/i })
    .click();
  await page.getByRole('button', { name: 'Rerun saved prompt with D1–D4' }).click();
  await page.waitForTimeout(200);

  const d4Text = await page.locator('body').innerText();
  const hasD4Condition =
    d4Text.includes('Prediction matched!') &&
    d4Text.includes('attend the full robotics workshop') &&
    d4Text.includes('Digital certificate (full attendance required)');
  const original3DocIntact =
    d4Text.includes('Student Announcement (3-document pack)') &&
    d4Text.includes('Not confirmed in supplied documents');
  record(
    viewport,
    'Research Desk New Evidence (D4 full-attendance condition + original 3-doc result intact)',
    hasD4Condition && original3DocIntact ? 'PASS' : 'ISSUE',
    `hasD4Condition=${hasD4Condition}, original3DocIntact=${original3DocIntact}`
  );
  await checkHorizontalOverflow(page, viewport, 'Research Desk New Evidence D4');

  // 7. Refresh page, reopen Research Desk, and reopen Attempt #1 (original D1-only attempt)
  await page.reload({ waitUntil: 'networkidle' });
  const researchCardReload = page.locator('article').filter({ hasText: 'World 5 · Research Desk' });
  await researchCardReload.getByRole('button', { name: /Play/i }).click();
  await page.waitForTimeout(200);

  if (isPhone) {
    await page.getByRole('button', { name: 'Verify', exact: true }).click();
    await page.waitForTimeout(150);
    await page.locator('#research-attempt-select-mobile').selectOption({ index: 0 });
  } else {
    await page.locator('#research-attempt-select').selectOption({ index: 0 });
  }
  await page.waitForTimeout(200);

  const reopenedAttempt1Text = await page.locator('body').innerText();
  const recoveredAttempt1 =
    reopenedAttempt1Text.includes('Attempt #1') &&
    reopenedAttempt1Text.includes('Seminar Hall A (per D1, 3 August)') &&
    reopenedAttempt1Text.includes('Restricted to D1');
  record(
    viewport,
    'Research Desk reload & reopen original Attempt #1',
    recoveredAttempt1 ? 'PASS' : 'ISSUE',
    `recoveredAttempt1=${recoveredAttempt1}`
  );

  record(
    viewport,
    'Research Desk runtime page errors',
    pageErrors.length === 0 ? 'PASS' : 'ISSUE',
    pageErrors.length === 0 ? '0 uncaught page errors' : pageErrors.join('; ')
  );
}

async function main() {
  const browser = await chromium.launch({
    ...(CHROMIUM_EXEC ? { executablePath: CHROMIUM_EXEC } : {}),
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const desktopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const desktopPage = await desktopCtx.newPage();
    await runResearchDeskJourney(desktopPage, 'desktop');
    await runDataDetectiveJourney(desktopPage, 'desktop');
    await runBuilderLabJourney(desktopPage, 'desktop');
    await desktopCtx.close();

    const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const phonePage = await phoneCtx.newPage();
    await runResearchDeskJourney(phonePage, 'phone');
    await runDataDetectiveJourney(phonePage, 'phone');
    await runBuilderLabJourney(phonePage, 'phone');
    await phoneCtx.close();
  } finally {
    await browser.close();
  }

  const issues = logs.filter((l) => l.status === 'ISSUE');
  console.log(`\nSummary: ${logs.length - issues.length}/${logs.length} checks passed, ${issues.length} issues found.`);
  if (issues.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Playtest script error:', err);
  process.exit(1);
});
