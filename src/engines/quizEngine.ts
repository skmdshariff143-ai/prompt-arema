import { TECH_FEST_QUIZ_QUESTIONS } from '../missions/registry';
import {
  QuizConfig,
  QuizLayoutMode,
  QuizLockBehavior,
  QuizQuestion,
  QuizTestResult,
} from '../types/game';

export const QUIZ_DOCUMENTED_DEFAULTS = {
  layoutMode: 'one-at-a-time' as QuizLayoutMode,
  pointsPerCorrect: 1,
  pointsPerWrong: 0,
  lockBehavior: 'lock-after-first' as QuizLockBehavior,
  hasRestartButton: true,
  restartClearsScore: true,
  restartReturnsToFirst: true,
  showAnswerFeedback: true,
  showProgressCounter: true,
};

export interface QuizRuntimeState {
  currentIndex: number;
  score: number;
  selectedAnswers: Record<number, number>;
  lockedQuestions: Record<number, boolean>;
  scoredQuestions: Record<number, boolean>;
  clickCounts: Record<number, number>;
  completed: boolean;
}

export type QuizAction =
  | { type: 'select'; questionIndex: number; optionIndex: number }
  | { type: 'next' }
  | { type: 'restart' };

export function createInitialQuizState(): QuizRuntimeState {
  return {
    currentIndex: 0,
    score: 0,
    selectedAnswers: {},
    lockedQuestions: {},
    scoredQuestions: {},
    clickCounts: {},
    completed: false,
  };
}

/**
 * Shared deterministic reducer used by BOTH the playable quiz preview
 * and the automated "Test my app" suite.
 */
export function applyQuizAction(
  state: QuizRuntimeState,
  action: QuizAction,
  config: QuizConfig,
  questions: QuizQuestion[] = TECH_FEST_QUIZ_QUESTIONS
): QuizRuntimeState {
  if (action.type === 'restart') {
    if (!config.hasRestartButton) {
      return state;
    }
    return {
      currentIndex: config.restartReturnsToFirst ? 0 : state.currentIndex,
      score: config.restartClearsScore ? 0 : state.score,
      selectedAnswers: {},
      lockedQuestions: {},
      scoredQuestions: {},
      clickCounts: {},
      completed: false,
    };
  }

  if (action.type === 'next') {
    if (config.layoutMode !== 'one-at-a-time') {
      return state;
    }
    const nextIdx = state.currentIndex + 1;
    if (nextIdx >= questions.length) {
      return { ...state, completed: true };
    }
    return { ...state, currentIndex: nextIdx };
  }

  if (action.type === 'select') {
    const { questionIndex, optionIndex } = action;
    const question = questions[questionIndex];
    if (!question) return state;

    if (
      config.lockBehavior === 'lock-after-first' &&
      state.lockedQuestions[questionIndex]
    ) {
      return state;
    }

    const isCorrect = optionIndex === question.correctIndex;
    let nextScore = state.score;
    const nextScored = { ...state.scoredQuestions };
    const nextLocked = { ...state.lockedQuestions };

    if (config.lockBehavior === 'lock-after-first') {
      nextLocked[questionIndex] = true;
      nextScore += isCorrect ? config.pointsPerCorrect : config.pointsPerWrong;
      nextScored[questionIndex] = true;
    } else if (config.lockBehavior === 'allow-change-without-double-score') {
      if (!state.scoredQuestions[questionIndex]) {
        nextScore += isCorrect ? config.pointsPerCorrect : config.pointsPerWrong;
        nextScored[questionIndex] = true;
      }
    } else if (config.lockBehavior === 'allow-repeat-scoring') {
      nextScore += isCorrect ? config.pointsPerCorrect : config.pointsPerWrong;
      nextScored[questionIndex] = true;
    }

    const nextSelected = {
      ...state.selectedAnswers,
      [questionIndex]: optionIndex,
    };
    const nextClicks = {
      ...state.clickCounts,
      [questionIndex]: (state.clickCounts[questionIndex] ?? 0) + 1,
    };

    const allAnswered =
      config.layoutMode === 'all-at-once' &&
      questions.every((_, idx) => nextSelected[idx] !== undefined);

    return {
      ...state,
      score: nextScore,
      selectedAnswers: nextSelected,
      lockedQuestions: nextLocked,
      scoredQuestions: nextScored,
      clickCounts: nextClicks,
      completed: allAnswered ? true : state.completed,
    };
  }

  return state;
}

/**
 * Runs real interaction tests against applyQuizAction and returns
 * factual expected-vs-actual evidence with replayable click scripts.
 */
export function runQuizTests(
  config: QuizConfig,
  questions: QuizQuestion[] = TECH_FEST_QUIZ_QUESTIONS
): QuizTestResult[] {
  const results: QuizTestResult[] = [];
  const q0 = questions[0];
  const wrongOption0 = q0.correctIndex === 0 ? 1 : 0;

  // Test 0: One question at a time layout
  results.push({
    id: 'layout-single',
    name: 'Shows one question at a time',
    passed: config.layoutMode === 'one-at-a-time',
    expected: 'One question visible at a time with Next navigation',
    actual:
      config.layoutMode === 'one-at-a-time'
        ? 'One question visible at a time'
        : `All ${questions.length} questions rendered on one page at once`,
    replaySteps: [],
  });

  // Test 1: Correct answer earns exactly 1 point
  {
    let st = createInitialQuizState();
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: q0.correctIndex },
      config,
      questions
    );
    results.push({
      id: 'correct-one-point',
      name: 'Correct answer earns exactly 1 point',
      passed: st.score === 1,
      expected: 'Score after 1 correct answer: 1',
      actual: `Score after 1 correct answer: ${st.score}`,
      replaySteps: [
        {
          type: 'select',
          questionIndex: 0,
          optionIndex: q0.correctIndex,
          label: `Click correct answer "${q0.options[q0.correctIndex]}" on Q1`,
        },
      ],
    });
  }

  // Test 2: Wrong answer earns 0 points
  {
    let st = createInitialQuizState();
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: wrongOption0 },
      config,
      questions
    );
    results.push({
      id: 'wrong-zero-points',
      name: 'Wrong answer earns 0 points',
      passed: st.score === 0,
      expected: 'Score after 1 wrong answer: 0',
      actual: `Score after 1 wrong answer: ${st.score}`,
      replaySteps: [
        {
          type: 'select',
          questionIndex: 0,
          optionIndex: wrongOption0,
          label: `Click wrong answer "${q0.options[wrongOption0]}" on Q1`,
        },
      ],
    });
  }

  // Test 3: Clicking the same correct answer twice cannot earn a second point
  {
    let st = createInitialQuizState();
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: q0.correctIndex },
      config,
      questions
    );
    const scoreAfterFirst = st.score;
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: q0.correctIndex },
      config,
      questions
    );
    const expectedAfterTwo = scoreAfterFirst;
    const passed = st.score === 1 && st.score === expectedAfterTwo;
    results.push({
      id: 'no-double-score',
      name: 'Clicking the same correct answer twice cannot earn a second point',
      passed,
      expected: 'Expected score after two clicks: 1',
      actual: `Actual score after two clicks: ${st.score}`,
      replaySteps: [
        {
          type: 'select',
          questionIndex: 0,
          optionIndex: q0.correctIndex,
          label: `Click "${q0.options[q0.correctIndex]}" (1st time)`,
        },
        {
          type: 'select',
          questionIndex: 0,
          optionIndex: q0.correctIndex,
          label: `Click "${q0.options[q0.correctIndex]}" again (2nd time)`,
        },
      ],
    });
  }

  // Test 4: Restart returns to question 1 and resets score to 0
  {
    let st = createInitialQuizState();
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: q0.correctIndex },
      config,
      questions
    );
    st = applyQuizAction(st, { type: 'next' }, config, questions);
    st = applyQuizAction(st, { type: 'restart' }, config, questions);
    const passed =
      config.hasRestartButton && st.currentIndex === 0 && st.score === 0;
    const actualDesc = !config.hasRestartButton
      ? 'No Restart button available'
      : `Question ${st.currentIndex + 1}, Score ${st.score}`;
    results.push({
      id: 'restart-clears-progress',
      name: 'Restart returns to Question 1 and resets score to 0',
      passed,
      expected: 'Question 1, Score 0 after Restart',
      actual: actualDesc,
      replaySteps: [
        {
          type: 'select',
          questionIndex: 0,
          optionIndex: q0.correctIndex,
          label: `Answer Q1 correctly ("${q0.options[q0.correctIndex]}")`,
        },
        { type: 'next', label: 'Advance to Question 2' },
        { type: 'restart', label: 'Click Restart' },
      ],
    });
  }

  return results;
}

/**
 * Transparent Demo Mode parser: never deliberately injects bugs for omitted details.
 * Uses documented defaults for unmentioned behaviors and reflects explicit user choices.
 */
export function buildDemoQuizConfig(prompt: string): QuizConfig {
  const lower = prompt.toLowerCase();
  const assumptions: string[] = [];
  const specifiedByPlayer: string[] = [];

  // Layout
  let layoutMode: QuizLayoutMode = QUIZ_DOCUMENTED_DEFAULTS.layoutMode;
  if (
    /all (three |3 )?questions? (on one page|at once|together|shown at once|listed together)/.test(
      lower
    ) ||
    /single page with all/.test(lower)
  ) {
    layoutMode = 'all-at-once';
    specifiedByPlayer.push('Layout: show all questions on one page');
  } else if (
    /one (question )?at a time|single question|step by step|one by one/.test(lower)
  ) {
    layoutMode = 'one-at-a-time';
    specifiedByPlayer.push('Layout: one question at a time');
  } else {
    assumptions.push(
      'Layout was not specified, so the builder used its documented default: one question at a time.'
    );
  }

  // Points per correct answer
  let pointsPerCorrect = QUIZ_DOCUMENTED_DEFAULTS.pointsPerCorrect;
  const ptsMatch = lower.match(
    /(\d+)\s*(?:point|points|pt|pts)\s*(?:for|per|each)?\s*(?:a |every )?(?:correct|right)/
  ) ?? lower.match(/(?:give|award|worth)\s*(\d+)\s*(?:point|points|pt|pts)/);
  if (ptsMatch) {
    const parsed = parseInt(ptsMatch[1], 10);
    if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 100) {
      pointsPerCorrect = parsed;
      specifiedByPlayer.push(`Scoring: ${parsed} point${parsed === 1 ? '' : 's'} per correct answer`);
    }
  } else if (/one point|1 point/.test(lower)) {
    pointsPerCorrect = 1;
    specifiedByPlayer.push('Scoring: 1 point per correct answer');
  } else {
    assumptions.push(
      'Points per correct answer was not specified, so the builder defaulted to 1 point.'
    );
  }

  // Points per wrong answer
  let pointsPerWrong = QUIZ_DOCUMENTED_DEFAULTS.pointsPerWrong;
  const penaltyMatch = lower.match(/(?:subtract|minus|lose|-)\s*(\d+)\s*(?:point|points)/);
  if (penaltyMatch) {
    pointsPerWrong = -Math.abs(parseInt(penaltyMatch[1], 10));
    specifiedByPlayer.push(`Wrong answer penalty: ${pointsPerWrong} points`);
  } else if (/0\s*(?:point|points)\s*(?:for|on)?\s*(?:wrong|incorrect)|zero points? for wrong/.test(lower)) {
    pointsPerWrong = 0;
    specifiedByPlayer.push('Wrong answer scoring: 0 points');
  } else {
    assumptions.push(
      'Wrong answer scoring was not specified, so the builder defaulted to 0 points.'
    );
  }

  // Lock behavior
  let lockBehavior: QuizLockBehavior = QUIZ_DOCUMENTED_DEFAULTS.lockBehavior;
  if (
    /click (answers? )?again|repeat scoring|more points|multiple times|unlimited clicks|keep clicking/.test(
      lower
    ) &&
    !/cannot|can't|no extra|not add|prevent|don't allow|only once/.test(lower)
  ) {
    lockBehavior = 'allow-repeat-scoring';
    specifiedByPlayer.push('Answer locking: allow clicking answers again for repeat points');
  } else if (
    /lock|one (scored )?attempt|once per question|cannot earn a second|no double|only score once|disable after/.test(
      lower
    )
  ) {
    lockBehavior = 'lock-after-first';
    specifiedByPlayer.push('Answer locking: lock each question after the first attempt');
  } else {
    assumptions.push(
      'Repeat-click behavior was not specified, so the builder defaulted to locking each question after one scored attempt.'
    );
  }

  // Restart button & behavior
  let hasRestartButton = QUIZ_DOCUMENTED_DEFAULTS.hasRestartButton;
  let restartClearsScore = QUIZ_DOCUMENTED_DEFAULTS.restartClearsScore;
  let restartReturnsToFirst = QUIZ_DOCUMENTED_DEFAULTS.restartReturnsToFirst;

  if (/no restart|without a? ?restart|hide restart|omit restart/.test(lower)) {
    hasRestartButton = false;
    specifiedByPlayer.push('Restart button: omitted');
  } else if (/restart|reset|start over|play again/.test(lower)) {
    hasRestartButton = true;
    if (/keep(?:ing)? (?:their |the )?(?:total |high )?score|don't clear score|preserve score/.test(lower)) {
      restartClearsScore = false;
      specifiedByPlayer.push('Restart button: keeps existing score');
    } else if (/clear|reset(?:s)? (?:the )?(?:score|progress)|zero|0/.test(lower)) {
      restartClearsScore = true;
      specifiedByPlayer.push('Restart button: resets score to 0 and returns to Question 1');
    } else {
      specifiedByPlayer.push('Restart button: included');
      assumptions.push(
        'Restart reset details were not specified, so Restart defaults to clearing score to 0 and returning to Question 1.'
      );
    }
    if (/stay on (?:the )?current question/.test(lower)) {
      restartReturnsToFirst = false;
    }
  } else {
    assumptions.push(
      'Restart button was not mentioned, so the builder included a default Restart button that resets to Question 1 and Score 0.'
    );
  }

  let accentColor: QuizConfig['accentColor'] = 'cobalt';
  if (/teal|green|emerald/.test(lower)) accentColor = 'teal';
  else if (/amber|gold|orange|yellow/.test(lower)) accentColor = 'amber';
  else if (/indigo|purple|violet/.test(lower)) accentColor = 'indigo';

  const summaryParts = [
    layoutMode === 'one-at-a-time'
      ? 'Shows 1 question at a time'
      : 'Shows all 3 questions together on one page',
    `awards ${pointsPerCorrect} pt per correct answer (${pointsPerWrong} for wrong)`,
    lockBehavior === 'lock-after-first'
      ? 'locks answers after 1 attempt'
      : lockBehavior === 'allow-repeat-scoring'
        ? 'allows repeated clicks to keep adding points'
        : 'allows changing selection without double-scoring',
    hasRestartButton
      ? restartClearsScore
        ? 'includes Restart (returns to Q1 and resets score to 0)'
        : 'includes Restart (returns to Q1 but keeps the previous score)'
      : 'does not include a Restart button',
  ];

  return {
    title: 'Tech Fest Trivia Quiz',
    subtitle: 'Official 3-question booth challenge',
    layoutMode,
    pointsPerCorrect,
    pointsPerWrong,
    lockBehavior,
    hasRestartButton,
    restartClearsScore,
    restartReturnsToFirst,
    showAnswerFeedback: true,
    showProgressCounter: true,
    accentColor,
    understoodSummary: `${summaryParts.join(', ')}.`,
    assumptions,
    specifiedByPlayer,
  };
}
