import type { TechniqueCard } from '../types/levels';

export const TECHNIQUE_CARDS: TechniqueCard[] = [
  {
    id: 'explicit-details',
    name: 'Explicit Details',
    category: 'Foundations',
    tagline: 'State the exact names, facts, and context instead of hoping the model guesses.',
    whenToUse:
      'Whenever an output must reflect real people, facts, or specific context that the model cannot infer.',
    examplePattern:
      'Recipient: Maya (turning 21). Interests: stargazing and robotics. Relationship: close college friend.',
  },
  {
    id: 'audience-tone',
    name: 'Audience & Tone',
    category: 'Foundations',
    tagline: 'Name who is reading and how the message should feel.',
    whenToUse:
      'Whenever default model prose sounds too formal, robotic, or mismatched to the reader.',
    examplePattern:
      'Write in a warm, upbeat tone for a close friend—conversational, never corporate.',
  },
  {
    id: 'output-constraints',
    name: 'Length & Format Constraints',
    category: 'Foundations',
    tagline: 'Give concrete numeric bounds on sentences, words, or structure.',
    whenToUse:
      'When you need concise copy, strict word limits, or predictable output shapes.',
    examplePattern: 'Keep the reply to 2–3 short sentences under 65 words.',
  },
  {
    id: 'negative-constraints',
    name: 'Negative Constraints',
    category: 'Foundations',
    tagline: 'Explicitly forbid clichés, jargon, or filler phrases you do not want.',
    whenToUse:
      'When the model habitually adds boilerplate greetings, sign-offs, or unwanted clichés.',
    examplePattern: 'Avoid formal sign-offs like "Best regards" or corporate buzzwords.',
  },
  {
    id: 'role-persona',
    name: 'Role & Persona',
    category: 'Control',
    tagline: 'Assign a clear perspective or craft role to anchor vocabulary and priorities.',
    whenToUse:
      'When expert framing, domain vocabulary, or a specific voice improves output quality.',
    examplePattern: 'Act as a concise science communicator writing for high school students.',
  },
  {
    id: 'delimiters',
    name: 'Structural Delimiters',
    category: 'Reliability',
    tagline: 'Separate instructions from data with clear markers like quotes, XML tags, or headings.',
    whenToUse:
      'When passing untrusted text, documents, or multiple inputs alongside instructions.',
    examplePattern: 'Summarize only the facts inside <source>...</source>.',
  },
  {
    id: 'few-shot',
    name: 'Few-Shot Examples',
    category: 'Reliability',
    tagline: 'Show 2–3 input/output pairs so the model mirrors your exact pattern.',
    whenToUse:
      'When rules are nuanced or formatting must stay consistent across unseen test cases.',
    examplePattern: 'Input: ... -> Output: ... (repeat 2–3 times before the new input).',
  },
  {
    id: 'structured-json',
    name: 'Structured JSON Schema',
    category: 'Data & APIs',
    tagline: 'Specify exact JSON keys, types, and nullability for machine-readable output.',
    whenToUse:
      'When downstream code parses the response automatically.',
    examplePattern: 'Return valid JSON only with keys: { "name": string, "score": number }.',
  },
];

export const TECHNIQUE_CARD_MAP: Record<string, TechniqueCard> = Object.fromEntries(
  TECHNIQUE_CARDS.map((card) => [card.id, card])
);

export function getTechniqueCard(id: string): TechniqueCard | undefined {
  return TECHNIQUE_CARD_MAP[id];
}
