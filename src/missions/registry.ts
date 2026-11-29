import { MissionDefinition, QuizQuestion, SkillId } from '../types/game';

export const TECH_FEST_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q1',
    prompt: 'Which HTTP status code means a resource was not found?',
    options: ['200 OK', '404 Not Found', '500 Internal Server Error'],
    correctIndex: 1,
    explanation: '404 tells the browser the server could not find the requested route or file.',
  },
  {
    id: 'q2',
    prompt: 'In binary, what decimal number does 1010 represent?',
    options: ['8', '10', '12'],
    correctIndex: 1,
    explanation: '1010 in base-2 equals (1 × 8) + (0 × 4) + (1 × 2) + (0 × 1) = 10.',
  },
  {
    id: 'q3',
    prompt: 'What is the main role of CSS on a web page?',
    options: [
      'Storing user passwords in a database',
      'Controlling visual layout, color, and typography',
      'Compiling TypeScript into machine code',
    ],
    correctIndex: 1,
    explanation: 'CSS styles HTML structure with layout, spacing, color, and typography.',
  },
];

export const ABILITY_CATALOG = {
  strike: {
    id: 'strike' as const,
    name: 'Strike',
    cost: 2,
    summary: 'Close-range attack dealing 18 damage.',
    cooldown: '1.1s',
  },
  block: {
    id: 'block' as const,
    name: 'Block',
    cost: 3,
    summary: 'Raises a guard cutting incoming damage by 65% for 1.6s.',
    cooldown: '3.2s',
  },
  dash: {
    id: 'dash' as const,
    name: 'Dash',
    cost: 3,
    summary: 'Quick burst of speed to close distance or rush back to the crystal.',
    cooldown: '3.5s',
  },
  slow: {
    id: 'slow' as const,
    name: 'Slow',
    cost: 4,
    summary: 'Ranged arcane pulse that slows the target by 55% for 2.4s.',
    cooldown: '4.2s',
  },
};

export const SKILL_CATALOG: Record<
  SkillId,
  { id: SkillId; label: string; description: string }
> = {
  setting_goal: {
    id: 'setting_goal',
    label: 'Setting a clear goal',
    description: 'Stating what the AI should build or accomplish in plain language.',
  },
  describing_constraints: {
    id: 'describing_constraints',
    label: 'Describing rules and constraints',
    description: 'Specifying boundaries like budgets, exact wording, layout space, or scoring rules.',
  },
  conditional_behavior: {
    id: 'conditional_behavior',
    label: 'Defining conditional behavior',
    description: 'Explaining what should happen when an edge case or conflict occurs.',
  },
  testing_output: {
    id: 'testing_output',
    label: 'Testing an output',
    description: 'Checking the creation with real interactions or inspections instead of guessing.',
  },
  revising_instruction: {
    id: 'revising_instruction',
    label: 'Revising an instruction',
    description: 'Changing a prompt based on test evidence and verifying whether it helped.',
  },
};

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'builder',
    order: 1,
    worldName: 'World 1 · Builder Lab',
    title: 'Build a quiz for the college tech fest',
    skillTaught: 'Specifying app behavior, edge cases, and reset rules',
    recommendedFirst: true,
    imageUrl: '/src/assets/images/world_builder_lab_1795914770012.jpg',
    imageAlt: 'Sunlit app workshop desk with modular blue and white quiz tiles and tactile brass dials',
    brief:
      'The college tech fest committee needs a quick booth quiz using their three official trivia questions. Students should see one question at a time, earn 1 point per correct answer, only score once per question, and have a Restart button that clears their progress back to question 1.',
    limits: [
      'Uses the 3 fixed tech-fest questions and answer key supplied on the workbench.',
      'Your prompt configures real quiz behavior — test it live or run the automated check suite.',
    ],
    successCriteria: [
      'Displays one question at a time',
      'Awards exactly 1 point for a correct answer and 0 for a wrong answer',
      'Clicking the same correct answer twice cannot earn a second point',
      'Restart returns to Question 1 and resets the score to 0',
    ],
    allowedActions: [
      'Set layout (one question at a time vs all at once)',
      'Configure points per correct answer',
      'Set answer locking and repeat-click behavior',
      'Configure Restart button behavior and visual accent',
    ],
    starterLabel: 'Load starter draft (has issues to fix)',
    starterPrompt:
      'Build a fun Tech Fest trivia quiz showing all questions on one page. Give 2 points for every right answer and let students click answers again to score more points. Add a restart button that jumps back to question 1 while keeping their total score.',
    hints: {
      observation:
        'Look at the failing test evidence on the right — check the layout, points per question, what happens on a second click, and whether Restart clears the score.',
      guidingQuestion:
        'What exact rule should happen right after a student picks an answer, and what two things must reset when Restart is pressed?',
      sampleInstruction:
        'Show one question at a time. Award 1 point for a correct answer and 0 for a wrong answer. Lock each question after the first answer so clicking twice cannot add another point. Include a Restart button that goes back to question 1 and resets the score to 0.',
    },
    demoSupportedInstructions: [
      'Layout: "one question at a time" vs "all questions on one page"',
      'Scoring: "1 point" (or another number) per correct answer',
      'Locking: "lock after first answer", "one attempt per question", vs "click again for extra points"',
      'Restart: "restart button", "reset score to 0", "return to question 1"',
      'Theme accent: "blue/cobalt", "teal", "amber", or "indigo"',
    ],
  },
  {
    id: 'creative',
    order: 2,
    worldName: 'World 2 · Creative Studio',
    title: 'Design the college tech-fest poster',
    skillTaught: 'Writing clear visual constraints and separating prompt quality from image luck',
    imageUrl: '/src/assets/images/world_creative_studio_1795914769650.jpg',
    imageAlt: 'Graphic poster studio table with purple sheet, gold ink jar, screenprint roller, and toy robot',
    brief:
      'Create a bold welcome poster for first-year students attending the campus tech fest. The print team will stamp a registration QR code in the lower-right corner after printing, so that area must stay clean and uncluttered.',
    limits: [
      'Regenerating the exact same prompt can produce a different composition.',
      'Prompt checks grade your instructions; image checks inspect the actual rendered poster.',
    ],
    successCriteria: [
      'Includes the exact headline "TECH FEST"',
      'Features one robot as the clear main subject',
      'Uses a purple-and-gold color palette',
      'Leaves a clear, uncluttered space in the lower-right corner for a QR code',
    ],
    allowedActions: [
      'Specify exact quoted text for the headline',
      'Describe the single focal subject and visual style',
      'Name exact palette colors and negative space placement',
      'Enlarge poster to inspect details and compare earlier versions',
    ],
    starterLabel: 'Load starter draft (too vague)',
    starterPrompt:
      'Design a cool futuristic poster for a college technology event with lots of colorful robots and tech graphics filling the whole page.',
    hints: {
      observation:
        'Compare the Prompt Feedback column with the Image Feedback column to see which of the four checklist items is missing from your wording.',
      guidingQuestion:
        'Did you put the exact headline in quotes, limit the poster to a single robot, name both colors, and explicitly reserve the lower-right corner?',
      sampleInstruction:
        'Design a bold college event poster with the exact headline "TECH FEST" in crisp gold letters at the top. Show one friendly geometric robot centered as the main subject. Use a deep purple and metallic gold color palette. Keep the lower-right corner completely clear and empty with a clean solid background for a registration QR code.',
    },
    demoSupportedInstructions: [
      'Exact headline text: include "TECH FEST" in quotes or plain text',
      'Subject count & style: "one robot" / "single robot" vs "many robots", plus "friendly", "retro", or "futuristic"',
      'Color palette: "purple and gold" vs blue, green, or monochrome palettes',
      'Layout safe zone: mention "lower-right corner" / "bottom-right" being "clear" or "empty" for a QR code',
    ],
  },
  {
    id: 'fighter',
    order: 3,
    worldName: 'World 3 · Fighter Arena',
    title: 'Defend the Crystal',
    skillTaught: 'Balancing resource budgets, tactical rules, and conflict priorities',
    imageUrl: '/src/assets/images/world_fighter_arena_1795914770891.jpg',
    imageAlt: 'Top-down stone courtyard arena with a glowing sapphire crystal in a gilded brass defense ring',
    brief:
      'Design a fantasy guardian to protect the center crystal for 30 simulated seconds against a nimble Crystal Scout who tries to lure defenders away before flanking the crystal. You can also test two guardians head-to-head in a local two-player Prompt Duel.',
    limits: [
      'Every guardian has a strict 10-energy budget: Strike (2), Block (3), Dash (3), Slow (4).',
      'Over-budget builds or unsupported powers (like invincibility) are flagged before combat.',
    ],
    successCriteria: [
      'Valid guardian build within the 10-energy budget and supported abilities',
      'Guardian appearance and equipment visibly reflected in the arena',
      'Keep the center crystal alive for the full 30 simulated seconds in Solo Practice',
    ],
    allowedActions: [
      'Describe name, silhouette (knight, golem, ranger, mage), colors, and weapon/equipment',
      'Pick abilities within 10 energy: Strike (2), Block (3), Dash (3), Slow (4)',
      'Set behaviors: guard crystal, chase scout, intercept mid-ring, return when crystal is threatened',
      'Declare conflict priority: protect crystal first vs eliminate enemy first',
    ],
    starterLabel: 'Load starter draft (gets lured away)',
    starterPrompt:
      'Create a crimson knight named Blaze with a heavy blade. Give them Strike and Dash. Make them aggressively chase the scout all over the arena to eliminate the enemy first.',
    hints: {
      observation:
        'Check the battle event log timestamp — did your guardian leave the crystal defense zone while chasing the scout?',
      guidingQuestion:
        'Which abilities help stop a fast flanker within 10 energy, and what should your guardian prioritize if the scout runs toward the crystal?',
      sampleInstruction:
        'Create an emerald and gold knight named Aegis carrying a shield. Equip Strike (2), Slow (4), and Dash (3) for 9 energy. Guard the crystal zone closely, use Slow to stop flankers, and always return immediately when the crystal is threatened. Priority: protect the crystal first.',
    },
    demoSupportedInstructions: [
      'Name & look: name ("named ..."), role (knight, golem, ranger, mage), weapon (shield, spear, staff, hammer, blade, orb), colors',
      'Abilities (max 10 energy): Strike (2), Block (3), Dash (3), Slow (4)',
      'Behaviors: "guard crystal", "chase scout", "return when crystal is threatened", "intercept"',
      'Priority: "protect crystal first" vs "eliminate enemy first" vs "balanced"',
    ],
  },
  {
    id: 'graduation',
    order: 4,
    worldName: 'Graduation Challenge',
    title: 'One registration, one confirmation',
    skillTaught: 'Transferring duplicate-handling rules from apps to workflow automation',
    requiresMission: 'builder',
    imageUrl: '/src/assets/images/world_graduation_workflow_1795914772450.jpg',
    imageAlt: 'Mechanical registration sorting desk with ticket cards passing through a brass duplicate gate to one emerald checkmark stamp',
    brief:
      'A college organizer is getting complaints because students who press Submit twice receive two confirmation emails and duplicate seats. Write instructions for the registration workflow so every valid student gets exactly one confirmation — even when Submit is clicked twice.',
    limits: [
      'Unlocks after completing World 1 (Builder Lab).',
      'Tested against a real sequence: normal signup, rapid double-click duplicate, second unique student, and missing-email submission.',
    ],
    successCriteria: [
      'First valid student submission sends exactly 1 confirmation',
      'A duplicate double-click for the same student sends 0 additional confirmations',
      'A second distinct student still receives 1 confirmation',
      'A submission with a missing email is rejected with 0 confirmations',
    ],
    allowedActions: [
      'Deduplicate by email address or submission ID',
      'Disable/lock Submit while the first request is in flight',
      'Require a valid email before creating a registration',
      'Return a friendly "already registered" notice instead of resending email',
    ],
    starterLabel: 'Load starter draft (sends duplicate emails)',
    starterPrompt:
      'When someone clicks Submit on the event registration form, immediately send them a confirmation email every time the button is pressed.',
    hints: {
      observation:
        'Look at Step 2 in the workflow trace — Maya pressed Submit a second time 0.4 seconds later and triggered an extra confirmation.',
      guidingQuestion:
        'Just like locking a quiz question after the first score, how should the workflow recognize that the same email or submission already succeeded?',
      sampleInstruction:
        'Require a valid email address before accepting a registration. Lock the Submit button while processing, and check existing registrations by email address so duplicates are ignored. Send a confirmation email only for brand-new registrations, and show an "Already registered" notice for repeat clicks.',
    },
    demoSupportedInstructions: [
      'Deduplication: "check by email", "prevent duplicates", "one confirmation per email", or "submission ID"',
      'UI lock: "disable/lock submit button while processing"',
      'Validation: "require valid email" / "reject missing email"',
      'Confirmation rule: "send confirmation only once / for new registrations"',
    ],
  },
];

export function getMissionById(id: string): MissionDefinition | undefined {
  return MISSIONS.find((m) => m.id === id);
}
