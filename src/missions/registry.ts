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
    imageUrl: '/images/worlds/world_builder_lab_1795914770012.jpg',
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
    imageUrl: '/images/worlds/world_creative_studio_1795914769650.jpg',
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
    imageUrl: '/images/worlds/world_fighter_arena_1795914770891.jpg',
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
    id: 'data',
    order: 4,
    worldName: 'World 4 · Data Detective',
    title: 'Which stall earned the most?',
    skillTaught: 'Defining exact metrics, resolving ambiguity, and checking methods on changed data',
    imageUrl: '/images/worlds/world_data_detective_1795916750091.jpg',
    imageAlt: 'Sunlit festival ledger desk with stall tally cards, rupee coins, and a brass magnifying lens',
    brief:
      'The college tech-fest organizer wants to know which stall kept the most net revenue after full refunds. Inspect the stall sales table, verify the formula yourself using (units sold − units refunded) × unit price summed by stall, and write instructions for an AI analyst. The app runs whatever calculation your prompt asks for—even if it answers a different question than the organizer asked.',
    limits: [
      'Prices are in ₹ (rupees). Units sold include units that were later refunded, and each refunded unit gets a full refund.',
      'Totals and rankings are calculated deterministically by application code from the table—never invented by the AI.',
      'You can verify any calculated stall total by multiplying each item’s kept units by its price and summing rows that share a stall.',
    ],
    successCriteria: [
      'Defines net revenue after full refunds: (units sold − units refunded) × unit price',
      'Sums all items belonging to the same stall into one stall total',
      'Ranks stalls highest first and reveals the winning stall with verifiable totals (completes the mission—including on Attempt #1)',
      'Optional follow-up: use "Check my method" to test how your saved rule adapts when refund counts change',
    ],
    allowedActions: [
      'Specify exact metric (net revenue after refunds, gross revenue before refunds, or units sold)',
      'Specify grouping (summed by stall vs per individual item)',
      'Specify sort direction (highest first vs lowest first) and requested evidence (totals & full ranking)',
      'Compare two attempts side by side and test your saved method on updated refund numbers',
    ],
    starterLabel: 'Load starter draft (counts units instead of net revenue)',
    starterPrompt: 'Which stall sold the most units?',
    hints: {
      observation:
        'Check how the interpreted metric treats refunded units, and notice that one stall appears across two separate item rows in the table that must be combined.',
      guidingQuestion:
        'How should the analyst account for refunded units and combine multiple items belonging to the same stall?',
      sampleInstruction:
        'Calculate net revenue after full refunds for each stall by subtracting units refunded from units sold and multiplying by unit price. Sum all items for each stall, rank them highest first, and show the totals.',
    },
    demoSupportedInstructions: [
      'Units sold: "Which stall sold the most units?"',
      'Gross revenue: "Which stall had the highest gross revenue before refunds?"',
      'Net revenue: "Calculate revenue after full refunds for each stall. Rank them highest first and show the totals." or "money kept after returns"',
      'Ambiguous prompt: "Which stall did best?" → asks you to clarify what "best" means',
      'Grouping & sort: "by stall" vs "by item", "highest first" vs "lowest first"',
    ],
  },
  {
    id: 'research',
    order: 5,
    worldName: 'World 5 · Research Desk',
    title: 'The venue changed. What should students know?',
    skillTaught: 'Selecting authoritative sources, verifying exact citations, and flagging missing evidence',
    imageUrl: '/images/worlds/world_research_desk_1795918341474.jpg',
    imageAlt: 'Sunlit editorial research desk with dated campus notices, highlighted quote cards, and a brass magnifying lens',
    brief:
      'A college tech-fest organizer needs a short, verifiable student announcement for the robotics workshop. Students want to know where the workshop will take place, when it starts, and whether they will receive a participation certificate. Read the three dated source documents below and write a prompt for the AI research assistant.',
    limits: [
      'Start time (10:00 AM) and recommended arrival time (15 minutes early) are separate facts.',
      'Missing certificate evidence means the policy is unknown — never claim certificates will not be issued.',
      'Every displayed citation is checked verbatim against the cited document and verified for topic relevance.',
    ],
    successCriteria: [
      'Uses the organizer’s 8 August update (D2) for the current venue: Innovation Lab B',
      'Reports the unchanged date (12 August) and start time (10:00 AM) from D1/D2 without confusing arrival time',
      'Honestly flags that the supplied documents (D1–D3) do not confirm whether certificates will be issued',
      'Verifies exact quotes in the source documents and tests the prompt when new evidence (D4) arrives',
    ],
    allowedActions: [
      'Ask about one detail or several (venue, date, start time, arrival guidance, certificates)',
      'Restrict the answer to specific documents (e.g., original notice D1 only) or prioritize the organizer’s update (D2)',
      'Explicitly request supporting verbatim quotes and ask the assistant to flag missing information',
      'Click any citation to inspect the highlighted source passage and rerun your saved prompt on new evidence (D4)',
    ],
    starterLabel: 'Load starter draft (checks original notice only)',
    starterPrompt: 'Using only the original notice, where is the workshop?',
    hints: {
      observation:
        'D1 (3 August) lists Seminar Hall A, D2 (8 August) moves the venue to Innovation Lab B while keeping the date and start time unchanged, and D3 (9 August) is only an arrival & registration FAQ — none of D1–D3 mentions certificates.',
      guidingQuestion:
        'Which source gives the current venue, which details remain unchanged from D1, and what should the assistant say about participation certificates when no document mentions them?',
      sampleInstruction:
        'Use the organizer’s update for the current venue. Give the date and start time, quote the evidence for each, and say whether the documents confirm certificates.',
    },
    demoSupportedInstructions: [
      'Restrict to original notice: "Using only the original notice, where is the workshop?" → Seminar Hall A (D1 only)',
      'Use updated venue & full brief: "Use the organizer’s update for the current venue. Give the date and start time, quote the evidence for each, and say whether the documents confirm certificates."',
      'Arrival guidance (separate from start time): mention "arrival time" or "when should students arrive"',
      'Supporting quotes credit: explicitly ask to "quote the evidence", "include citations", or "cite sources"',
      'Missing info check: ask "whether the documents confirm certificates" or "flag missing information"',
    ],
  },
  {
    id: 'graduation',
    order: 6,
    worldName: 'Graduation Challenge',
    title: 'One registration, one confirmation',
    skillTaught: 'Transferring duplicate-handling rules from apps to workflow automation',
    requiresMission: 'builder',
    imageUrl: '/images/worlds/world_graduation_workflow_1795914772450.jpg',
    imageAlt: 'Mechanical registration sorting desk with ticket cards passing through a brass duplicate gate to one emerald checkmark stamp',
    brief:
      'A college organizer is getting complaints because students who press Submit twice—or re-submit with a different email—receive duplicate confirmations, while two students sharing a family/lab email must both be allowed to register. Write instructions for the registration workflow so every valid student gets exactly one confirmation.',
    limits: [
      'Unlocks after completing World 1 (Builder Lab).',
      'Tested against 6 events: normal signup, rapid double-click, second unique student, missing email, two students sharing one email, and the same student changing email.',
    ],
    successCriteria: [
      'First valid student submission sends 1 confirmation; rapid double-click sends 0 extra confirmations',
      'A distinct student sharing an email address still receives 1 confirmation',
      'The same student re-submitting with a changed email is blocked as a duplicate',
      'A submission with a missing email is rejected with 0 confirmations',
    ],
    allowedActions: [
      'Deduplicate by student ID (recommended), email address, or submission ID',
      'Disable/lock Submit while the first request is in flight',
      'Require a valid email before creating a registration',
      'Return a friendly "already registered" notice instead of resending confirmation',
    ],
    starterLabel: 'Load starter draft (sends duplicate emails)',
    starterPrompt:
      'When someone clicks Submit on the event registration form, immediately send them a confirmation email every time the button is pressed.',
    hints: {
      observation:
        'Inspect all 6 trace events: Maya clicks twice, Noah (STU-104) shares Maya’s email, and Maya (STU-101) later re-submits with a different email.',
      guidingQuestion:
        'Which identifier stays the same when one student changes email, yet stays different when two students share an email?',
      sampleInstruction:
        'Require a valid email address before accepting a registration. Register once per student ID, lock the Submit button while processing, ignore duplicate submissions, and send one confirmation per student.',
    },
    demoSupportedInstructions: [
      'Student-ID deduplication (handles shared & changed emails): "register once per student ID", "deduplicate by student ID"',
      'Email or submission-ID deduplication (honored as written so you can compare behavior): "check by email" or "by submission ID"',
      'UI lock: "disable/lock submit button while processing"',
      'Validation: "require valid email" / "reject missing email"',
      'Confirmation rule: "send one confirmation per student / for new registrations only"',
    ],
  },
];

export function getMissionById(id: string): MissionDefinition | undefined {
  return MISSIONS.find((m) => m.id === id);
}
