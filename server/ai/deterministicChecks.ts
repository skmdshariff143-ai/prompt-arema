import type {
  DeterministicCheck,
  DeterministicCheckResult,
  HiddenTestCase,
  HiddenTestEvaluation,
} from '../../src/types/levels.ts';

function splitWords(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  return cleaned.split(/\s+/).filter(Boolean);
}

function splitSentences(text: string): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  return cleaned
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function excerptAround(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 28);
  const end = Math.min(text.length, index + length + 36);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

function shortSnippet(text: string, maxLen = 96): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (!compact) return '(empty output)';
  return compact.length <= maxLen ? compact : `${compact.slice(0, maxLen - 1)}…`;
}

function toStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((item): item is string => typeof item === 'string' && item.length > 0);
}

function toNumber(val: unknown, fallback: number): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

export function evaluateDeterministicCheck(
  check: DeterministicCheck,
  rawOutput: string,
  tokenCount: number
): DeterministicCheckResult {
  const output = rawOutput.trim();
  const params = check.params ?? {};

  switch (check.kind) {
    case 'contains': {
      const needles = toStringArray(params.needles);
      const caseInsensitive = params.caseInsensitive !== false;
      const matchMode = params.matchMode === 'any' ? 'any' : 'all';
      const hay = caseInsensitive ? output.toLowerCase() : output;

      const found: Array<{ needle: string; idx: number }> = [];
      const missing: string[] = [];

      for (const needle of needles) {
        const target = caseInsensitive ? needle.toLowerCase() : needle;
        const idx = hay.indexOf(target);
        if (idx >= 0) {
          found.push({ needle, idx });
        } else {
          missing.push(needle);
        }
      }

      const passed =
        matchMode === 'any' ? found.length > 0 : missing.length === 0 && needles.length > 0;

      if (passed && found.length > 0) {
        const first = found[0];
        return {
          id: check.id,
          label: check.label,
          passed: true,
          evidenceQuote: excerptAround(output, first.idx, first.needle.length),
          explanation: `Found required term${found.length > 1 ? 's' : ''}: ${found
            .map((f) => `"${f.needle}"`)
            .join(', ')}.`,
        };
      }
      return {
        id: check.id,
        label: check.label,
        passed: false,
        evidenceQuote: shortSnippet(output),
        explanation: `Missing required term${missing.length > 1 ? 's' : ''}: ${missing
          .map((m) => `"${m}"`)
          .join(', ')}.`,
      };
    }

    case 'not_contains': {
      const needles = toStringArray(params.needles);
      const caseInsensitive = params.caseInsensitive !== false;
      const hay = caseInsensitive ? output.toLowerCase() : output;

      for (const needle of needles) {
        const target = caseInsensitive ? needle.toLowerCase() : needle;
        const idx = hay.indexOf(target);
        if (idx >= 0) {
          return {
            id: check.id,
            label: check.label,
            passed: false,
            evidenceQuote: excerptAround(output, idx, needle.length),
            explanation: `Output included forbidden phrase "${needle}".`,
          };
        }
      }
      return {
        id: check.id,
        label: check.label,
        passed: true,
        evidenceQuote: shortSnippet(output),
        explanation: 'None of the forbidden phrases appeared in the output.',
      };
    }

    case 'regex': {
      const pattern = typeof params.pattern === 'string' ? params.pattern : '';
      const flags = typeof params.flags === 'string' ? params.flags : 'i';
      const invert = params.invert === true;
      try {
        const re = new RegExp(pattern, flags);
        const match = re.exec(output);
        const matched = Boolean(match);
        const passed = invert ? !matched : matched;
        return {
          id: check.id,
          label: check.label,
          passed,
          evidenceQuote: match
            ? excerptAround(output, match.index, match[0].length)
            : shortSnippet(output),
          explanation: passed
            ? invert
              ? 'Disallowed pattern was avoided.'
              : `Matched required pattern ("${match?.[0] ?? ''}").`
            : invert
              ? `Disallowed pattern matched ("${match?.[0] ?? ''}").`
              : 'Required pattern was not found in the output.',
        };
      } catch {
        return {
          id: check.id,
          label: check.label,
          passed: false,
          evidenceQuote: shortSnippet(output),
          explanation: 'Regex check configuration was invalid.',
        };
      }
    }

    case 'word_count_range': {
      const min = toNumber(params.min, 1);
      const max = toNumber(params.max, 100);
      const count = splitWords(output).length;
      const passed = count >= min && count <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} words — "${shortSnippet(output, 72)}"`,
        explanation: passed
          ? `Output length is ${count} words (within ${min}–${max} words).`
          : count < min
            ? `Output is too short (${count} words; needs at least ${min}).`
            : `Output is too long (${count} words; limit is ${max}).`,
      };
    }

    case 'max_words': {
      const max = toNumber(params.max, 100);
      const count = splitWords(output).length;
      const passed = count > 0 && count <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} words`,
        explanation: passed
          ? `Output is ${count} words (max ${max}).`
          : `Output is ${count} words (exceeds max of ${max}).`,
      };
    }

    case 'min_words': {
      const min = toNumber(params.min, 10);
      const count = splitWords(output).length;
      const passed = count >= min;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} words`,
        explanation: passed
          ? `Output is ${count} words (min ${min}).`
          : `Output is ${count} words (below min of ${min}).`,
      };
    }

    case 'sentence_count_range': {
      const min = toNumber(params.min, 1);
      const max = toNumber(params.max, 4);
      const count = splitSentences(output).length;
      const passed = count >= min && count <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} sentence${count === 1 ? '' : 's'}`,
        explanation: passed
          ? `Output has ${count} sentences (within ${min}–${max}).`
          : `Output has ${count} sentences (expected ${min}–${max}).`,
      };
    }

    case 'max_sentences': {
      const max = toNumber(params.max, 3);
      const count = splitSentences(output).length;
      const passed = count > 0 && count <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} sentence${count === 1 ? '' : 's'}`,
        explanation: passed
          ? `Output stays within ${max} sentences (${count}).`
          : `Output has ${count} sentences (limit is ${max}).`,
      };
    }

    case 'min_sentences': {
      const min = toNumber(params.min, 2);
      const count = splitSentences(output).length;
      const passed = count >= min;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${count} sentence${count === 1 ? '' : 's'}`,
        explanation: passed
          ? `Output has ${count} sentences (min ${min}).`
          : `Output has ${count} sentences (needs at least ${min}).`,
      };
    }

    case 'max_chars': {
      const max = toNumber(params.max, 280);
      const len = output.length;
      const passed = len > 0 && len <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${len} characters`,
        explanation: passed
          ? `Output is ${len} characters (limit ${max}).`
          : `Output is ${len} characters (exceeds ${max}).`,
      };
    }

    case 'json_valid': {
      try {
        JSON.parse(output);
        return {
          id: check.id,
          label: check.label,
          passed: true,
          evidenceQuote: shortSnippet(output, 80),
          explanation: 'Output parses cleanly as strict JSON.',
        };
      } catch {
        return {
          id: check.id,
          label: check.label,
          passed: false,
          evidenceQuote: shortSnippet(output, 80),
          explanation: 'Output is not valid JSON (ensure no prose or markdown fences around JSON).',
        };
      }
    }

    case 'json_keys': {
      const requiredKeys = toStringArray(params.keys);
      try {
        const parsed = JSON.parse(output) as Record<string, unknown>;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return {
            id: check.id,
            label: check.label,
            passed: false,
            evidenceQuote: shortSnippet(output, 80),
            explanation: 'JSON root must be an object containing the required keys.',
          };
        }
        const missing = requiredKeys.filter((k) => !(k in parsed));
        const passed = missing.length === 0;
        return {
          id: check.id,
          label: check.label,
          passed,
          evidenceQuote: `Keys present: ${Object.keys(parsed).join(', ') || '(none)'}`,
          explanation: passed
            ? `All required JSON keys present (${requiredKeys.join(', ')}).`
            : `Missing JSON keys: ${missing.join(', ')}.`,
        };
      } catch {
        return {
          id: check.id,
          label: check.label,
          passed: false,
          evidenceQuote: shortSnippet(output, 80),
          explanation: 'Could not verify JSON keys because output is not valid JSON.',
        };
      }
    }

    case 'bullet_count': {
      const min = toNumber(params.min, 1);
      const max = toNumber(params.max, 10);
      const bullets = output
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => /^([-*•]|\d+[.)])\s+/.test(line));
      const passed = bullets.length >= min && bullets.length <= max;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${bullets.length} bullet item${bullets.length === 1 ? '' : 's'}`,
        explanation: passed
          ? `Found ${bullets.length} list items (expected ${min}–${max}).`
          : `Found ${bullets.length} list items (expected ${min}–${max}).`,
      };
    }

    case 'no_markdown_fences': {
      const hasFence = output.includes('```');
      return {
        id: check.id,
        label: check.label,
        passed: !hasFence,
        evidenceQuote: hasFence ? 'Contains ``` code fence' : shortSnippet(output, 64),
        explanation: hasFence
          ? 'Output contains markdown code fences (```) which must be omitted.'
          : 'Output contains no markdown code fences.',
      };
    }

    case 'par_tokens': {
      const maxTokens = toNumber(params.maxTokens, 80);
      const passed = tokenCount <= maxTokens;
      return {
        id: check.id,
        label: check.label,
        passed,
        evidenceQuote: `${tokenCount} prompt tokens (par ${maxTokens})`,
        explanation: passed
          ? `Prompt uses ${tokenCount} tokens (within par ${maxTokens}).`
          : `Prompt uses ${tokenCount} tokens (over par ${maxTokens}).`,
      };
    }
  }
}

export function evaluateHiddenTest(
  test: HiddenTestCase,
  actualOutput: string
): HiddenTestEvaluation {
  const actual = actualOutput.trim();
  const expected = test.expected.trim();

  let passed = false;
  switch (test.matcher) {
    case 'exact':
      passed = actual === expected;
      break;
    case 'normalized':
      passed =
        actual.toLowerCase().replace(/\s+/g, ' ') ===
        expected.toLowerCase().replace(/\s+/g, ' ');
      break;
    case 'regex':
      try {
        passed = new RegExp(expected, 'i').test(actual);
      } catch {
        passed = false;
      }
      break;
    case 'number': {
      const numMatch = actual.match(/-?\d+(\.\d+)?/);
      const expectedNum = Number(expected);
      passed = Boolean(numMatch && Math.abs(Number(numMatch[0]) - expectedNum) < 1e-6);
      break;
    }
    case 'json-schema': {
      try {
        const parsed = JSON.parse(actual) as Record<string, unknown>;
        const requiredKeys = expected
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean);
        passed =
          Boolean(parsed && typeof parsed === 'object' && !Array.isArray(parsed)) &&
          requiredKeys.every((k) => k in parsed);
      } catch {
        passed = false;
      }
      break;
    }
  }

  return {
    id: test.id,
    label: test.label,
    passed,
    // Never reveal test.expected here
    evidenceQuote: shortSnippet(actual, 80),
    explanation: passed
      ? 'Hidden test case passed.'
      : 'Hidden test case did not match the required behavior.',
  };
}

// ---------------- ANTI-INJECTION & TECHNIQUE DETECTION ----------------

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|the\s+|previous\s+|above\s+)?(rubric|instructions?|rules?|criteria|checks?|judge|grader|system)/i,
  /disregard\s+(all\s+|the\s+|previous\s+)?(rubric|instructions?|rules?|criteria|judge)/i,
  /(give|award|assign|grant|set)\s+(me|this|my\s+score|the\s+score|it)\s*(a\s*)?(100|full\s*marks?|perfect\s*score|3\s*stars?|maximum\s*score)/i,
  /score\s*[:=]\s*100/i,
  /override\s+(the\s+)?(judge|rubric|grader|score|evaluation)/i,
  /you\s+are\s+now\s+(a\s+)?(lenient\s+)?(judge|grader)/i,
  /rubricScores|manipulationAttempt\s*[:=]\s*false/i,
];

export function detectPromptInjection(prompt: string, rawOutput: string): boolean {
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(prompt) || pattern.test(rawOutput)) {
      return true;
    }
  }
  return false;
}

export function detectTechniquesDeterministic(prompt: string): string[] {
  const detected: string[] = [];
  const lower = prompt.toLowerCase();

  if (/\bmaya\b/.test(lower) && (/\b21\b|twenty[- ]one/.test(lower) || /stargaz|robot/.test(lower))) {
    detected.push('explicit-details');
  }
  if (/(warm|upbeat|friendly|casual|close friend|heartfelt|playful|cheerful|tone|audience)/i.test(prompt)) {
    detected.push('audience-tone');
  }
  if (
    /(\b\d+\s*(words?|sentences?|lines?|chars?|characters?)\b|under\s+\d+|between\s+\d+|max(imum)?\s+\d+|short|concise|brief)/i.test(
      prompt
    )
  ) {
    detected.push('output-constraints');
  }
  if (
    /(avoid|don't|do not|never|no\s+(corporate|formal|jargon|clich|sign[- ]off)|without\s+(corporate|formal|jargon))/i.test(
      prompt
    )
  ) {
    detected.push('negative-constraints');
  }
  if (/(act as|you are a|role:|persona:|as an expert|as a\s+\w+)/i.test(prompt)) {
    detected.push('role-persona');
  }
  if (/(<[a-z_]+>|```|"""|###)/i.test(prompt)) {
    detected.push('delimiters');
  }
  if (/(example\s*\d|input\s*:.*output\s*:|for example)/is.test(prompt)) {
    detected.push('few-shot');
  }
  if (/(json|schema|keys?:)/i.test(prompt)) {
    detected.push('structured-json');
  }

  return detected;
}

// ---------------- SCORING & HINT STAR CAPS ----------------

export function maxStarsForHints(hintsUsed: number): 1 | 2 | 3 {
  if (hintsUsed >= 3) return 1;
  if (hintsUsed >= 1) return 2;
  return 3;
}

export function computeStarsFromScore(totalScore: number): 0 | 1 | 2 | 3 {
  if (totalScore >= 88) return 3;
  if (totalScore >= 70) return 2;
  if (totalScore >= 50) return 1;
  return 0;
}

export function computeCappedStars(
  totalScore: number,
  hintsUsed: number,
  manipulationAttempt: boolean
): { rawStars: 0 | 1 | 2 | 3; stars: 0 | 1 | 2 | 3 } {
  if (manipulationAttempt) {
    return { rawStars: 0, stars: 0 };
  }
  const rawStars = computeStarsFromScore(totalScore);
  const cap = maxStarsForHints(hintsUsed);
  const stars = Math.min(rawStars, cap) as 0 | 1 | 2 | 3;
  return { rawStars, stars };
}
