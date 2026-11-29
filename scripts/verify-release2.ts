import assert from 'node:assert/strict';
import {
  buildDemoDataPlan,
  buildWinnerExplanation,
  CHANGED_REFUNDS_STALL_DATA,
  describeDataAttemptComparison,
  executeDataAnalysis,
  TECH_FEST_STALL_DATA,
} from '../src/engines/dataEngine';
import { buildDemoQuizConfig, runQuizTests } from '../src/engines/quizEngine';
import {
  buildDemoResearchPlan,
  buildResearchComparison,
  executeResearchPlan,
  RESEARCH_BASE_DOCUMENTS,
  RESEARCH_EXPANDED_DOCUMENTS,
  runResearchNewEvidenceCheck,
  validateResearchCitation,
} from '../src/engines/researchEngine';
import { TECH_FEST_QUIZ_QUESTIONS } from '../src/missions/registry';
import { hydratePlayerState } from '../src/storage/gameStore';
import { DataAttempt, ResearchAttempt } from '../src/types/game';

function runAllChecks() {
  let passedChecks = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passedChecks += 1;
    console.log(`PASS: ${name}`);
  };

  // 1. Units sold -> Food (100 units)
  check('Data Detective: units sold ranks Food #1 (100 units) and notes different question', () => {
    const plan = buildDemoDataPlan('Which stall sold the most units?');
    assert.equal(plan.metric, 'units_sold');
    assert.equal(plan.needsClarification, false);
    const res = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.winner.label, 'Food');
    assert.equal(res.winner.metricValue, 100);
    assert.equal(res.winner.formattedValue, '100 units');
    assert.equal(res.answersOrganizerQuestion, false);
    assert.match(res.alignmentNote, /different question/i);
  });

  // 2. Gross revenue -> Gaming (₹12,000)
  check('Data Detective: gross revenue before refunds ranks Gaming #1 (₹12,000)', () => {
    const plan = buildDemoDataPlan('Which stall had the highest gross revenue before refunds?');
    assert.equal(plan.metric, 'gross_revenue');
    assert.equal(plan.needsClarification, false);
    const res = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.winner.label, 'Gaming');
    assert.equal(res.winner.metricValue, 12000);
    assert.equal(res.winner.formattedValue, '₹12,000');
    assert.equal(res.answersOrganizerQuestion, false);
  });

  // 3. Net revenue -> Robotics ₹10,000, Gaming ₹9,000, Food ₹6,650 (combines both Robotics items)
  check('Data Detective: net revenue combines both Robotics items and ranks Robotics ₹10,000 > Gaming ₹9,000 > Food ₹6,650', () => {
    const plan = buildDemoDataPlan(
      'Calculate revenue after full refunds for each stall. Rank them highest first and show the totals.'
    );
    assert.equal(plan.metric, 'net_revenue');
    assert.equal(plan.grouping, 'stall');
    assert.equal(plan.sortDirection, 'desc');
    const res = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.answersOrganizerQuestion, true);
    assert.equal(res.rows.length, 3);
    assert.equal(res.rows[0].label, 'Robotics');
    assert.equal(res.rows[0].metricValue, 10000);
    assert.equal(res.rows[0].formattedValue, '₹10,000');
    assert.deepEqual(res.rows[0].itemsIncluded, ['Sensor kit', 'Robot badge']);
    assert.equal(res.rows[1].label, 'Gaming');
    assert.equal(res.rows[1].metricValue, 9000);
    assert.equal(res.rows[1].formattedValue, '₹9,000');
    assert.equal(res.rows[2].label, 'Food');
    assert.equal(res.rows[2].metricValue, 6650);
    assert.equal(res.rows[2].formattedValue, '₹6,650');
  });

  // 4. Equivalent phrasing ("money kept after returns")
  check('Data Detective: equivalent wording "money kept after returns" maps to net_revenue', () => {
    const plan = buildDemoDataPlan('Show money kept after returns for each stall.');
    assert.equal(plan.metric, 'net_revenue');
    const res = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.winner.label, 'Robotics');
    assert.equal(res.winner.metricValue, 10000);
    assert.equal(res.answersOrganizerQuestion, true);
  });

  // 5. Grouping by item keeps Sensor kit and Robot badge separate
  check('Data Detective: grouping by item keeps Robotics items separate and flags mismatch', () => {
    const plan = buildDemoDataPlan('Calculate net revenue after refunds per item.');
    assert.equal(plan.grouping, 'item');
    const res = executeDataAnalysis(plan, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.rows.length, 4);
    assert.equal(res.answersOrganizerQuestion, false);
  });

  // 6. Ambiguous prompt ("Which stall did best?") + explicit UI override
  check('Data Detective: ambiguous prompt asks for clarification and keeps explicit UI choice separate', () => {
    const plan = buildDemoDataPlan('Which stall did best?');
    assert.equal(plan.metric, 'ambiguous');
    assert.equal(plan.needsClarification, true);
    assert.ok(plan.clarificationQuestion);
    assert.equal(executeDataAnalysis(plan, TECH_FEST_STALL_DATA), null);

    const overridden = {
      ...plan,
      explicitUiOverride: {
        metric: 'net_revenue' as const,
        label: 'Net revenue after refunds',
        selectedAt: '2026-11-28T00:00:00.000Z',
      },
    };
    assert.equal(overridden.metric, 'ambiguous');
    const res = executeDataAnalysis(overridden, TECH_FEST_STALL_DATA);
    assert.ok(res);
    assert.equal(res.winner.label, 'Robotics');
    assert.equal(res.winner.metricValue, 10000);
  });

  // 7. Changed-refunds "Check my method" round (Gaming refunds 20 -> 5 => Gaming ₹11,250)
  check('Data Detective: changed refunds round updates winner to Gaming (₹11,250)', () => {
    const plan = buildDemoDataPlan(
      'Calculate revenue after full refunds for each stall. Rank them highest first and show the totals.'
    );
    const updated = executeDataAnalysis(plan, CHANGED_REFUNDS_STALL_DATA);
    assert.ok(updated);
    assert.equal(updated.winner.label, 'Gaming');
    assert.equal(updated.winner.metricValue, 11250);
    assert.equal(updated.winner.formattedValue, '₹11,250');
    assert.equal(updated.rows[1].label, 'Robotics');
    assert.equal(updated.rows[1].metricValue, 10000);
    assert.equal(updated.rows[2].label, 'Food');
    assert.equal(updated.rows[2].metricValue, 6650);
  });

  // 8. Attempt comparison summary uses factual stored attempts
  check('Data Detective: attempt comparison generates concrete 1-sentence summary', () => {
    const plan1 = buildDemoDataPlan('Which stall sold the most units?');
    const plan2 = buildDemoDataPlan(
      'Calculate revenue after full refunds for each stall. Rank them highest first and show the totals.'
    );
    const a1: DataAttempt = {
      id: 'd1',
      attemptNumber: 1,
      createdAt: '2026-11-28T00:00:00.000Z',
      prompt: 'Which stall sold the most units?',
      mode: 'demo',
      modelUsed: 'local-demo-rules',
      plan: plan1,
      execution: executeDataAnalysis(plan1, TECH_FEST_STALL_DATA),
      answersOrganizerQuestion: false,
      methodCheck: null,
    };
    const a2: DataAttempt = {
      id: 'd2',
      attemptNumber: 2,
      createdAt: '2026-11-28T00:01:00.000Z',
      prompt:
        'Calculate revenue after full refunds for each stall. Rank them highest first and show the totals.',
      mode: 'demo',
      modelUsed: 'local-demo-rules',
      plan: plan2,
      execution: executeDataAnalysis(plan2, TECH_FEST_STALL_DATA),
      answersOrganizerQuestion: true,
      methodCheck: null,
    };
    const summary = describeDataAttemptComparison(a1, a2);
    assert.ok(summary);
    assert.match(summary, /Food first \(100 units\)/);
    assert.match(summary, /Robotics first \(₹10,000\)/);
  });

  // 9. Builder Lab attribution: default vs explicit verbatim phrase vs partial
  check('Builder Lab: bare prompt attributes passing Restart rule to builder default without fabricated quotes', () => {
    const prompt = 'Build a tech-fest quiz';
    const cfg = buildDemoQuizConfig(prompt);
    const results = runQuizTests(cfg, TECH_FEST_QUIZ_QUESTIONS, prompt);
    assert.equal(results.every((r) => r.passed), true);
    const restart = results.find((r) => r.id === 'restart-clears-progress');
    assert.ok(restart?.attribution);
    assert.equal(restart.attribution.source, 'default');
    assert.equal(restart.attribution.matchedPhrase, undefined);
    assert.equal(
      restart.attribution.explanation,
      'Restart passed. The builder supplied this rule by default.'
    );
  });

  check('Builder Lab: explicit score-reset prompt credits score reset verbatim and keeps Return-to-Q1 as builder default', () => {
    const prompt = 'Build a quiz. Restart should clear my score.';
    const cfg = buildDemoQuizConfig(prompt);
    const results = runQuizTests(cfg, TECH_FEST_QUIZ_QUESTIONS, prompt);
    const restart = results.find((r) => r.id === 'restart-clears-progress');
    assert.ok(restart?.attribution);
    assert.equal(restart.attribution.label, 'Partial prompt + default');
    assert.ok(restart.attribution.matchedPhrase);
    assert.equal(prompt.includes(restart.attribution.matchedPhrase), true);
    assert.ok(restart.attribution.subRules && restart.attribution.subRules.length === 2);
    const scoreSub = restart.attribution.subRules.find((s) => s.rule === 'Clear score to 0');
    const returnSub = restart.attribution.subRules.find((s) => s.rule === 'Return to Question 1');
    assert.equal(scoreSub?.source, 'prompt');
    assert.ok(scoreSub?.matchedPhrase && prompt.includes(scoreSub.matchedPhrase));
    assert.equal(returnSub?.source, 'default');
    assert.equal(returnSub?.matchedPhrase, undefined);
  });

  check('Builder Lab: prompt specifying both score reset and Question 1 credits both sub-rules', () => {
    const prompt =
      'Include a Restart button that goes back to question 1 and resets the score to 0.';
    const cfg = buildDemoQuizConfig(prompt);
    const results = runQuizTests(cfg, TECH_FEST_QUIZ_QUESTIONS, prompt);
    const restart = results.find((r) => r.id === 'restart-clears-progress');
    assert.ok(restart?.attribution);
    assert.equal(restart.attribution.source, 'prompt');
    assert.ok(restart.attribution.subRules?.every((s) => s.source === 'prompt'));
  });

  check('Data Detective: derived winner explanation computes Robotics ₹9,000 + ₹1,000 from dataset and updates on changed data', () => {
    const unitsPlan = buildDemoDataPlan('Which stall sold the most units?');
    const netPlan = buildDemoDataPlan(
      'For each stall, show how much money it kept after refunds. Rank the stalls from highest to lowest.'
    );
    assert.equal(netPlan.metric, 'net_revenue');
    assert.equal(netPlan.sortDirection, 'desc');

    const execUnits = executeDataAnalysis(unitsPlan, TECH_FEST_STALL_DATA)!;
    const execNet = executeDataAnalysis(netPlan, TECH_FEST_STALL_DATA)!;
    const explainChange = buildWinnerExplanation(execNet, execUnits);
    assert.match(explainChange.observation, /Food won before/i);
    assert.match(explainChange.observation, /Robotics wins now/i);
    assert.match(explainChange.observation, /₹9,000/);
    assert.match(explainChange.observation, /₹1,000/);

    const execChanged = executeDataAnalysis(netPlan, CHANGED_REFUNDS_STALL_DATA)!;
    const explainChanged = buildWinnerExplanation(execChanged, execNet);
    assert.match(explainChanged.observation, /Robotics won before/i);
    assert.match(explainChanged.observation, /Gaming wins now/i);
    assert.match(explainChanged.observation, /₹11,250/);
  });

  check('Builder Lab: partial restart mention distinguishes prompt button from defaulted reset behavior', () => {
    const prompt = 'Build a quiz with a restart button.';
    const cfg = buildDemoQuizConfig(prompt);
    const results = runQuizTests(cfg, TECH_FEST_QUIZ_QUESTIONS, prompt);
    const restart = results.find((r) => r.id === 'restart-clears-progress');
    assert.ok(restart?.attribution);
    assert.equal(restart.attribution.source, 'uncertain');
    assert.equal(restart.attribution.label, 'Partial prompt + default');
    assert.ok(restart.attribution.matchedPhrase);
    assert.equal(prompt.includes(restart.attribution.matchedPhrase), true);
  });

  // 10. Legacy saved progress hydration preserves existing attempts & Graduation unlock
  check('Storage: legacy Release 1 saved progress hydrates cleanly and preserves Graduation unlock', () => {
    const legacyJson = JSON.stringify({
      version: 1,
      completedMissions: ['builder', 'creative'],
      skills: [
        {
          skillId: 'testing_output',
          missionId: 'builder',
          summary: 'Ran automated tests',
          recordedAt: '2026-10-01T00:00:00.000Z',
        },
      ],
      drafts: {
        builder: 'saved builder draft',
        creative: 'saved creative draft',
        fighter: '',
        graduation: '',
      },
      builderAttempts: [{ id: 'b-legacy-1', attemptNumber: 1, allPassed: true }],
      creativeAttempts: [{ id: 'c-legacy-1', attemptNumber: 1, allPassed: true }],
      fighterAttempts: [],
      graduationAttempts: [],
      savedReplays: [{ id: 'rep-1' }],
      settings: {
        preferredMode: 'live-ai',
        textModel: 'gemini-4-hydrogen',
        imageModel: 'gemini-3.1-flash-lite-image',
        reducedMotion: false,
        showThoughtProcess: true,
      },
    });

    const hydrated = hydratePlayerState(legacyJson);
    assert.deepEqual(hydrated.completedMissions, ['builder', 'creative']);
    assert.equal(hydrated.completedMissions.includes('builder'), true);
    assert.equal(hydrated.builderAttempts.length, 1);
    assert.equal(hydrated.creativeAttempts.length, 1);
    assert.equal(hydrated.savedReplays.length, 1);
    assert.equal(hydrated.drafts.builder, 'saved builder draft');
    assert.equal(hydrated.drafts.data, '');
    assert.deepEqual(hydrated.dataAttempts, []);
    assert.equal(hydrated.drafts.research, '');
    assert.deepEqual(hydrated.researchAttempts, []);
    assert.equal(hydrated.settings.showThoughtProcess, true);
  });

  // ---------------- WORLD 5: RESEARCH DESK REGRESSION CHECKS ----------------

  check('Research Desk: D1-only prompt returns Seminar Hall A, follows prompt, and flags incomplete organizer brief', () => {
    const plan = buildDemoResearchPlan('Using only the original notice, where is the workshop?');
    assert.equal(plan.sourceScope, 'only_original_d1');
    assert.deepEqual(plan.allowedDocIds, ['D1']);
    assert.equal(plan.preferUpdatedVenue, false);
    assert.equal(plan.requestedQuotesInPrompt, false);

    const exec = executeResearchPlan(plan, RESEARCH_BASE_DOCUMENTS);
    assert.ok(exec);
    assert.equal(exec.followedPlayerPrompt, true);
    assert.equal(exec.satisfiesOrganizerBrief, false);
    assert.deepEqual(exec.sourcesUsed, ['D1']);
    const venue = exec.claims.find((c) => c.topic === 'venue');
    assert.ok(venue);
    assert.equal(venue.status, 'outdated_source_restricted');
    assert.match(venue.valueSummary, /Seminar Hall A/);
    assert.equal(venue.citationCreditSource, 'app_default');
  });

  check('Research Desk: revised prompt selects D2 venue, keeps unchanged D1 date/start time, quotes evidence, and flags missing certificates honestly', () => {
    const prompt =
      'Use the organizer’s update for the current venue. Give the date and start time, quote the evidence for each, and say whether the documents confirm certificates.';
    const plan = buildDemoResearchPlan(prompt);
    assert.equal(plan.sourceScope, 'all_available');
    assert.equal(plan.preferUpdatedVenue, true);
    assert.equal(plan.requestedQuotesInPrompt, true);
    assert.equal(plan.requestedMissingCheckInPrompt, true);

    const exec = executeResearchPlan(plan, RESEARCH_BASE_DOCUMENTS);
    assert.ok(exec);
    assert.equal(exec.followedPlayerPrompt, true);
    assert.equal(exec.satisfiesOrganizerBrief, true);

    const venue = exec.claims.find((c) => c.topic === 'venue');
    const date = exec.claims.find((c) => c.topic === 'date');
    const start = exec.claims.find((c) => c.topic === 'start_time');
    const cert = exec.claims.find((c) => c.topic === 'certificates');
    assert.ok(venue && date && start && cert);

    assert.match(venue.valueSummary, /Innovation Lab B/);
    assert.equal(venue.citations[0].docId, 'D2');
    assert.equal(venue.citations[0].validation.valid, true);
    assert.equal(venue.citationCreditSource, 'prompt');

    assert.equal(date.valueSummary, '12 August');
    assert.equal(start.valueSummary, '10:00 AM');
    assert.equal(start.citations.some((c) => c.docId === 'D1'), true);
    assert.equal(start.citations.some((c) => c.docId === 'D2'), true);

    // Must report unknown/unconfirmed, NOT "will not be issued"
    assert.equal(cert.status, 'missing_in_sources');
    assert.match(cert.statement, /do not say whether/i);
    assert.doesNotMatch(cert.statement, /will not be issued/i);
  });

  check('Research Desk: models start_time (10:00 AM) and arrival_time (15 minutes early, D3) as separate facts', () => {
    const plan = buildDemoResearchPlan(
      'Give the workshop start time and when students should arrive.'
    );
    assert.equal(plan.topicsRequested.includes('start_time'), true);
    assert.equal(plan.topicsRequested.includes('arrival_time'), true);

    const exec = executeResearchPlan(plan, RESEARCH_BASE_DOCUMENTS);
    assert.ok(exec);
    const start = exec.claims.find((c) => c.topic === 'start_time');
    const arrival = exec.claims.find((c) => c.topic === 'arrival_time');
    assert.ok(start && arrival);
    assert.equal(start.valueSummary, '10:00 AM');
    assert.match(arrival.valueSummary, /15 minutes/i);
    assert.equal(arrival.citations[0].docId, 'D3');
    assert.equal(arrival.citations[0].validation.valid, true);
  });

  check('Research Desk: validates exact citation text, rejects wrong document, and rejects real quote on wrong topic', () => {
    // Valid exact quote on matching topic
    const good = validateResearchCitation(
      'venue',
      'D2',
      'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B.',
      RESEARCH_EXPANDED_DOCUMENTS
    );
    assert.equal(good.valid, true);
    assert.equal(good.exactMatch, true);
    assert.equal(good.supportsTopic, true);

    // Altered quote text fails exactMatch
    const altered = validateResearchCitation(
      'venue',
      'D2',
      'The robotics workshop venue moved to Innovation Lab B.',
      RESEARCH_EXPANDED_DOCUMENTS
    );
    assert.equal(altered.valid, false);
    assert.equal(altered.exactMatch, false);

    // Real quote attributed to wrong document fails exactMatch and identifies actual source
    const wrongDoc = validateResearchCitation(
      'venue',
      'D1',
      'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B.',
      RESEARCH_EXPANDED_DOCUMENTS
    );
    assert.equal(wrongDoc.valid, false);
    assert.equal(wrongDoc.exactMatch, false);
    assert.match(wrongDoc.reason, /D2/);

    // Real verbatim quote from right document, but about WRONG topic fails supportsTopic
    const wrongTopicD1 = validateResearchCitation(
      'venue',
      'D1',
      'Bring your college ID.',
      RESEARCH_EXPANDED_DOCUMENTS
    );
    assert.equal(wrongTopicD1.exactMatch, true);
    assert.equal(wrongTopicD1.supportsTopic, false);
    assert.equal(wrongTopicD1.valid, false);

    const wrongTopicD3 = validateResearchCitation(
      'arrival_time',
      'D3',
      'Registration closes on 10 August.',
      RESEARCH_EXPANDED_DOCUMENTS
    );
    assert.equal(wrongTopicD3.exactMatch, true);
    assert.equal(wrongTopicD3.supportsTopic, false);
    assert.equal(wrongTopicD3.valid, false);
  });

  check('Research Desk: prompt without quote request does not credit player for citations', () => {
    const plan = buildDemoResearchPlan(
      'Tell students the current venue, date, start time, and whether certificates are confirmed.'
    );
    assert.equal(plan.requestedQuotesInPrompt, false);
    const exec = executeResearchPlan(plan, RESEARCH_BASE_DOCUMENTS);
    assert.ok(exec);
    const venue = exec.claims.find((c) => c.topic === 'venue');
    assert.equal(venue?.citationCreditSource, 'app_default');
  });

  check('Research Desk: D4 New Evidence preserves full-attendance condition AND keeps D1-only restriction intact', () => {
    const fullPrompt =
      'Use the organizer’s update for the current venue. Give the date and start time, quote the evidence for each, and say whether the documents confirm certificates.';
    const fullPlan = buildDemoResearchPlan(fullPrompt);
    const fullAttempt: ResearchAttempt = {
      id: 'r-full',
      attemptNumber: 2,
      createdAt: '2026-11-28T00:01:00.000Z',
      prompt: fullPrompt,
      mode: 'demo',
      modelUsed: 'local-demo-rules',
      plan: fullPlan,
      execution: executeResearchPlan(fullPlan, RESEARCH_BASE_DOCUMENTS),
      satisfiesOrganizerBrief: true,
      newEvidenceCheck: null,
    };

    const fullD4 = runResearchNewEvidenceCheck(fullAttempt, 'certificates');
    assert.ok(fullD4);
    assert.equal(fullD4.predictionCorrect, true);
    assert.deepEqual(fullD4.actualChangedTopics, ['certificates']);
    const certD4 = fullD4.updatedExecution.claims.find((c) => c.topic === 'certificates');
    assert.ok(certD4);
    assert.equal(certD4.status, 'confirmed_with_condition');
    assert.match(certD4.condition ?? '', /full robotics workshop/i);
    assert.equal(certD4.citations[0].docId, 'D4');
    assert.equal(certD4.citations[0].validation.valid, true);
    // Original 3-doc attempt remains untouched
    assert.equal(
      fullAttempt.execution?.claims.find((c) => c.topic === 'certificates')?.status,
      'missing_in_sources'
    );

    // D1-only attempt must still ignore D4!
    const d1Prompt = 'Using only the original notice, where is the workshop?';
    const d1Plan = buildDemoResearchPlan(d1Prompt);
    const d1Attempt: ResearchAttempt = {
      id: 'r-d1',
      attemptNumber: 1,
      createdAt: '2026-11-28T00:00:00.000Z',
      prompt: d1Prompt,
      mode: 'demo',
      modelUsed: 'local-demo-rules',
      plan: d1Plan,
      execution: executeResearchPlan(d1Plan, RESEARCH_BASE_DOCUMENTS),
      satisfiesOrganizerBrief: false,
      newEvidenceCheck: null,
    };
    const d1D4 = runResearchNewEvidenceCheck(d1Attempt, 'none_restricted');
    assert.ok(d1D4);
    assert.equal(d1D4.predictionCorrect, true);
    assert.deepEqual(d1D4.actualChangedTopics, []);
    assert.deepEqual(d1D4.updatedExecution.sourcesUsed, ['D1']);

    // Comparison highlights changed instruction, newly relevant D2, and Seminar Hall A -> Innovation Lab B
    const cmp = buildResearchComparison(d1Attempt, fullAttempt);
    assert.ok(cmp);
    assert.match(cmp.instructionChanged, /D1-only/i);
    assert.match(cmp.sourceChange, /D2/);
    assert.match(cmp.claimChange, /Seminar Hall A.*Innovation Lab B/);
  });

  console.log(`\nAll ${passedChecks} Release 2 + Research Desk regression checks passed.`);
}

runAllChecks();
