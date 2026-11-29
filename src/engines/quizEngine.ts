import { TECH_FEST_QUIZ_QUESTIONS } from '../missions/registry';
import {
  QuizConfig,
  QuizLayoutMode,
  QuizLockBehavior,
  QuizQuestion,
  QuizRuleAttribution,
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

function extractVerbatimPhrase(prompt: string, patterns: RegExp[]): string | null {
  for (const rx of patterns) {
    const match = prompt.match(rx);
    if (match && match[0]) {
      return match[0].trim();
    }
  }
  return null;
}

/**
 * Honestly distinguishes observed passing behavior from evidence in the player's prompt.
 * Never fabricates a quote; reports "default" when a rule came from QUIZ_DOCUMENTED_DEFAULTS
 * and "uncertain" when attribution cannot be verified cleanly.
 */
export function attributeQuizTestToPrompt(
  testId: string,
  prompt: string,
  config: QuizConfig,
  passed: boolean
): QuizRuleAttribution {
  const cleanPrompt = prompt.trim();
  const assumptionsLower = config.assumptions.join(' ').toLowerCase();
  const specifiedLower = config.specifiedByPlayer.join(' ').toLowerCase();

  if (!passed) {
    return {
      source: 'prompt',
      label: 'Check failed',
      explanation:
        'Observed behavior did not meet this criterion. Inspect the Expected vs Actual values and revise your prompt.',
    };
  }

  if (testId === 'layout-single') {
    const phrase = extractVerbatimPhrase(cleanPrompt, [
      /one\s+(?:quiz\s+)?question\s+at\s+a\s+time/i,
      /single\s+question(?:\s+at\s+a\s+time|\s+per\s+(?:screen|page))?/i,
      /step\s+by\s+step/i,
      /one\s+by\s+one/i,
    ]);
    if (phrase) {
      return {
        source: 'prompt',
        label: 'Prompt instruction',
        matchedPhrase: phrase,
        explanation: `Passed — matched your instruction: "${phrase}".`,
      };
    }
    if (/layout|one question/.test(assumptionsLower)) {
      return {
        source: 'default',
        label: 'Builder default',
        explanation:
          'Layout passed. The builder supplied one-question-at-a-time layout by default.',
      };
    }
    if (/layout|one question/.test(specifiedLower)) {
      return {
        source: 'uncertain',
        label: 'Attribution uncertain',
        explanation:
          'Layout passed, but attribution is uncertain—no exact layout phrase was matched verbatim in your prompt.',
      };
    }
    return {
      source: 'default',
      label: 'Builder default',
      explanation:
        'Layout passed. The builder supplied one-question-at-a-time layout by default.',
    };
  }

  if (testId === 'correct-one-point') {
    const phrase = extractVerbatimPhrase(cleanPrompt, [
      /(?:award|give|earn|worth)?\s*(?:1|one)\s*(?:point|pt)\s*(?:per|for\s+(?:each|every|a))?\s*(?:correct|right)(?:\s+answer)?/i,
      /(?:correct|right)\s+answer(?:s)?\s*(?:earns?|gives?|gets?|worth|is)\s*(?:1|one)\s*(?:point|pt)/i,
      /\b(?:1|one)\s+point\b/i,
    ]);
    if (phrase) {
      return {
        source: 'prompt',
        label: 'Prompt instruction',
        matchedPhrase: phrase,
        explanation: `Scoring passed — matched your instruction: "${phrase}".`,
      };
    }
    if (/points per correct|defaulted to 1 point|scoring/.test(assumptionsLower)) {
      return {
        source: 'default',
        label: 'Builder default',
        explanation:
          'Correct-answer scoring passed. The builder supplied 1 point per correct answer by default.',
      };
    }
    if (/scoring|1 point|points/.test(specifiedLower)) {
      return {
        source: 'uncertain',
        label: 'Attribution uncertain',
        explanation:
          'Correct-answer scoring passed, but attribution is uncertain—your prompt did not contain an exact 1-point phrase.',
      };
    }
    return {
      source: 'default',
      label: 'Builder default',
      explanation:
        'Correct-answer scoring passed. The builder supplied 1 point per correct answer by default.',
    };
  }

  if (testId === 'wrong-zero-points') {
    const phrase = extractVerbatimPhrase(cleanPrompt, [
      /(?:0|zero|no)\s*(?:point|points|pt|pts)\s*(?:for|on)?\s*(?:a\s+|each\s+)?(?:wrong|incorrect)(?:\s+answer)?/i,
      /(?:wrong|incorrect)\s+answer(?:s)?\s*(?:earns?|gives?|gets?|worth)?\s*(?:0|zero|no)\s*(?:point|points|pt|pts)/i,
    ]);
    if (phrase) {
      return {
        source: 'prompt',
        label: 'Prompt instruction',
        matchedPhrase: phrase,
        explanation: `Wrong-answer scoring passed — matched your instruction: "${phrase}".`,
      };
    }
    if (/wrong answer|0 points/.test(assumptionsLower)) {
      return {
        source: 'default',
        label: 'Builder default',
        explanation:
          'Wrong-answer scoring passed. The builder supplied 0 points for wrong answers by default.',
      };
    }
    if (/wrong/.test(specifiedLower)) {
      return {
        source: 'uncertain',
        label: 'Attribution uncertain',
        explanation:
          'Wrong-answer scoring passed, but attribution is uncertain—no exact wrong-answer score phrase was matched verbatim.',
      };
    }
    return {
      source: 'default',
      label: 'Builder default',
      explanation:
        'Wrong-answer scoring passed. The builder supplied 0 points for wrong answers by default.',
    };
  }

  if (testId === 'no-double-score') {
    const phrase = extractVerbatimPhrase(cleanPrompt, [
      /lock(?:\s+each|\s+the)?\s+(?:question|answer)s?\s+after(?:\s+the)?\s+(?:first|1st)?\s*(?:answer|click|attempt)?/i,
      /(?:only\s+)?one\s+(?:scored\s+)?attempt\s+per\s+question/i,
      /cannot\s+(?:earn|add|score)\s+a\s+(?:second|extra)\s+point/i,
      /clicking\s+(?:the\s+same\s+)?(?:answer\s+)?twice\s+(?:cannot|can't|does\s+not|should\s+not)[^.!?\n]*/i,
      /(?:only\s+score\s+once|no\s+double[- ]?scor\w+|once\s+per\s+question|disable\s+after\s+(?:first\s+)?(?:click|answer))/i,
      /\block\b[^.!?\n]{0,40}/i,
    ]);
    if (phrase) {
      return {
        source: 'prompt',
        label: 'Prompt instruction',
        matchedPhrase: phrase,
        explanation: `Single-attempt locking passed — matched your instruction: "${phrase}".`,
      };
    }
    if (/repeat-click|locking|lock/.test(assumptionsLower)) {
      return {
        source: 'default',
        label: 'Builder default',
        explanation:
          'Single-attempt locking passed. The builder supplied answer locking by default.',
      };
    }
    if (/lock|attempt|once/.test(specifiedLower)) {
      return {
        source: 'uncertain',
        label: 'Attribution uncertain',
        explanation:
          'Single-attempt locking passed, but attribution is uncertain—no exact locking phrase was matched verbatim in your prompt.',
      };
    }
    return {
      source: 'default',
      label: 'Builder default',
      explanation:
        'Single-attempt locking passed. The builder supplied answer locking by default.',
    };
  }

  if (testId === 'restart-clears-progress') {
    const scoreResetPhrase = extractVerbatimPhrase(cleanPrompt, [
      /restart(?:\s+button)?\s+(?:should|must|that|to)?[^.!?\n]*(?:clear|reset|zero|set\s+to\s+0|back\s+to\s+0)[^.!?\n]*score[^.!?\n]*/i,
      /restart(?:\s+button)?\s+(?:should|must|that|to)?[^.!?\n]*(?:clear|reset)(?:s|ing)?\s+(?:the\s+|my\s+|their\s+)?(?:score|points?)(?:\s+to\s+(?:0|zero))?/i,
      /(?:clear|reset)(?:s|ing)?\s+(?:the\s+|my\s+|their\s+)?(?:score|points?)(?:\s+to\s+(?:0|zero))?/i,
      /(?:score|points?)\s+(?:back\s+)?to\s+(?:0|zero)/i,
    ]);

    const returnQ1Phrase = extractVerbatimPhrase(cleanPrompt, [
      /(?:return|go(?:es)?|jump(?:s)?|back|start(?:s|ing)?)\s+(?:back\s+)?(?:to|at|from)\s+(?:question\s*(?:1|one)|q1|the\s+(?:first\s+question|beginning|start))/i,
      /(?:first\s+question|question\s*(?:1|one)|q1)/i,
    ]);

    const clearsAllProgressPhrase = extractVerbatimPhrase(cleanPrompt, [
      /(?:clear|reset)(?:s|ing)?\s+(?:all\s+|their\s+|my\s+|the\s+)?progress/i,
      /start\s+over\s+from\s+(?:scratch|the\s+beginning)/i,
    ]);

    const effectiveScorePhrase = scoreResetPhrase ?? clearsAllProgressPhrase;
    const effectiveReturnPhrase = returnQ1Phrase ?? clearsAllProgressPhrase;

    const buttonOnlyPhrase = extractVerbatimPhrase(cleanPrompt, [
      /(?:add|include|with)?\s*(?:a\s+)?(?:restart|reset|start\s+over)\s*(?:button)?/i,
    ]);

    if (effectiveScorePhrase && effectiveReturnPhrase) {
      const combinedMatched =
        effectiveScorePhrase === effectiveReturnPhrase
          ? effectiveScorePhrase
          : `${effectiveScorePhrase}; ${effectiveReturnPhrase}`;
      return {
        source: 'prompt',
        label: 'Prompt instruction',
        matchedPhrase: effectiveScorePhrase,
        explanation: `Restart passed — both score reset and returning to Question 1 matched your prompt ("${combinedMatched}").`,
        subRules: [
          {
            rule: 'Clear score to 0',
            source: 'prompt',
            label: 'Prompt instruction',
            matchedPhrase: effectiveScorePhrase,
            detail: `Matched your prompt: "${effectiveScorePhrase}".`,
          },
          {
            rule: 'Return to Question 1',
            source: 'prompt',
            label: 'Prompt instruction',
            matchedPhrase: effectiveReturnPhrase,
            detail: `Matched your prompt: "${effectiveReturnPhrase}".`,
          },
        ],
      };
    }

    if (effectiveScorePhrase && !effectiveReturnPhrase) {
      return {
        source: 'uncertain',
        label: 'Partial prompt + default',
        matchedPhrase: effectiveScorePhrase,
        explanation: `Score reset matched your instruction: "${effectiveScorePhrase}". Returning to Question 1 was supplied by builder default.`,
        subRules: [
          {
            rule: 'Clear score to 0',
            source: 'prompt',
            label: 'Prompt instruction',
            matchedPhrase: effectiveScorePhrase,
            detail: `Matched your instruction: "${effectiveScorePhrase}".`,
          },
          {
            rule: 'Return to Question 1',
            source: 'default',
            label: 'Builder default',
            detail: 'Not stated in your prompt — supplied by builder default.',
          },
        ],
      };
    }

    if (!effectiveScorePhrase && effectiveReturnPhrase) {
      return {
        source: 'uncertain',
        label: 'Partial prompt + default',
        matchedPhrase: effectiveReturnPhrase,
        explanation: `Returning to Question 1 matched your instruction: "${effectiveReturnPhrase}". Clearing the score to 0 was supplied by builder default.`,
        subRules: [
          {
            rule: 'Clear score to 0',
            source: 'default',
            label: 'Builder default',
            detail: 'Not stated in your prompt — supplied by builder default.',
          },
          {
            rule: 'Return to Question 1',
            source: 'prompt',
            label: 'Prompt instruction',
            matchedPhrase: effectiveReturnPhrase,
            detail: `Matched your instruction: "${effectiveReturnPhrase}".`,
          },
        ],
      };
    }

    if (buttonOnlyPhrase) {
      return {
        source: 'uncertain',
        label: 'Partial prompt + default',
        matchedPhrase: buttonOnlyPhrase,
        explanation: `Restart passed — your prompt asked for "${buttonOnlyPhrase}", while clearing the score to 0 and returning to Question 1 were supplied by builder default.`,
        subRules: [
          {
            rule: 'Clear score to 0',
            source: 'default',
            label: 'Builder default',
            detail: 'Not stated in your prompt — supplied by builder default.',
          },
          {
            rule: 'Return to Question 1',
            source: 'default',
            label: 'Builder default',
            detail: 'Not stated in your prompt — supplied by builder default.',
          },
        ],
      };
    }

    if (/restart/.test(assumptionsLower)) {
      return {
        source: 'default',
        label: 'Builder default',
        explanation: 'Restart passed. The builder supplied this rule by default.',
        subRules: [
          {
            rule: 'Clear score to 0',
            source: 'default',
            label: 'Builder default',
            detail: 'Supplied by builder default.',
          },
          {
            rule: 'Return to Question 1',
            source: 'default',
            label: 'Builder default',
            detail: 'Supplied by builder default.',
          },
        ],
      };
    }

    if (/restart/.test(specifiedLower)) {
      return {
        source: 'uncertain',
        label: 'Attribution uncertain',
        explanation:
          'Restart passed, but it is uncertain whether your prompt specified the reset details or the builder assumed them.',
      };
    }

    return {
      source: 'default',
      label: 'Builder default',
      explanation: 'Restart passed. The builder supplied this rule by default.',
      subRules: [
        {
          rule: 'Clear score to 0',
          source: 'default',
          label: 'Builder default',
          detail: 'Supplied by builder default.',
        },
        {
          rule: 'Return to Question 1',
          source: 'default',
          label: 'Builder default',
          detail: 'Supplied by builder default.',
        },
      ],
    };
  }

  return {
    source: 'uncertain',
    label: 'Attribution uncertain',
    explanation: 'This check passed, but attribution to a specific prompt phrase is uncertain.',
  };
}

/**
 * Runs real interaction tests against applyQuizAction and returns
 * factual expected-vs-actual evidence with replayable click scripts
 * and honest prompt-vs-default attribution.
 */
export function runQuizTests(
  config: QuizConfig,
  questions: QuizQuestion[] = TECH_FEST_QUIZ_QUESTIONS,
  prompt = ''
): QuizTestResult[] {
  const results: QuizTestResult[] = [];
  const q0 = questions[0];
  const wrongOption0 = q0.correctIndex === 0 ? 1 : 0;

  // Test 0: One question at a time layout
  {
    const passed = config.layoutMode === 'one-at-a-time';
    results.push({
      id: 'layout-single',
      name: 'Shows one question at a time',
      passed,
      expected: 'One question visible at a time with Next navigation',
      actual: passed
        ? 'One question visible at a time'
        : `All ${questions.length} questions rendered on one page at once`,
      replaySteps: [],
      attribution: attributeQuizTestToPrompt('layout-single', prompt, config, passed),
    });
  }

  // Test 1: Correct answer earns exactly 1 point
  {
    let st = createInitialQuizState();
    st = applyQuizAction(
      st,
      { type: 'select', questionIndex: 0, optionIndex: q0.correctIndex },
      config,
      questions
    );
    const passed = st.score === 1;
    results.push({
      id: 'correct-one-point',
      name: 'Correct answer earns exactly 1 point',
      passed,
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
      attribution: attributeQuizTestToPrompt('correct-one-point', prompt, config, passed),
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
    const passed = st.score === 0;
    results.push({
      id: 'wrong-zero-points',
      name: 'Wrong answer earns 0 points',
      passed,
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
      attribution: attributeQuizTestToPrompt('wrong-zero-points', prompt, config, passed),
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
      attribution: attributeQuizTestToPrompt('no-double-score', prompt, config, passed),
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
      attribution: attributeQuizTestToPrompt('restart-clears-progress', prompt, config, passed),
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
