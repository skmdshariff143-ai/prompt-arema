import {
  ResearchAttempt,
  ResearchCitation,
  ResearchCitationValidation,
  ResearchClaimResult,
  ResearchDocId,
  ResearchDocument,
  ResearchExecutionResult,
  ResearchNewEvidencePrediction,
  ResearchOrganizerCheck,
  ResearchPlan,
  ResearchPlanNote,
  ResearchSourceScope,
  ResearchTopic,
} from '../types/game';

export const RESEARCH_BASE_DOCUMENTS: ResearchDocument[] = [
  {
    id: 'D1',
    title: 'Original event notice',
    dateLabel: '3 August',
    body: 'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM. Bring your college ID.',
  },
  {
    id: 'D2',
    title: 'Organizer’s venue update',
    dateLabel: '8 August',
    body: 'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B. The date and start time remain unchanged.',
  },
  {
    id: 'D3',
    title: 'Registration FAQ',
    dateLabel: '9 August',
    body: 'Registered students should arrive 15 minutes before the workshop. Registration closes on 10 August.',
  },
];

export const RESEARCH_NEW_EVIDENCE_DOC: ResearchDocument = {
  id: 'D4',
  title: 'Organizer’s follow-up',
  dateLabel: '10 August',
  body: 'All students who attend the full robotics workshop will receive a digital participation certificate.',
  isNewEvidence: true,
};

export const RESEARCH_EXPANDED_DOCUMENTS: ResearchDocument[] = [
  ...RESEARCH_BASE_DOCUMENTS,
  RESEARCH_NEW_EVIDENCE_DOC,
];

export const RESEARCH_TOPIC_LABELS: Record<ResearchTopic, string> = {
  venue: 'Workshop venue',
  date: 'Workshop date',
  start_time: 'Start time',
  arrival_time: 'Recommended arrival time',
  certificates: 'Participation certificate policy',
};

// Curated supporting passages per document & topic.
// Used by validateResearchCitation so a real quote about the wrong topic CANNOT earn evidence credit.
const CURATED_TOPIC_PASSAGES: Record<
  ResearchTopic,
  Partial<Record<ResearchDocId, string[]>>
> = {
  venue: {
    D1: [
      'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
      'Seminar Hall A',
    ],
    D2: [
      'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B.',
      'Innovation Lab B',
    ],
  },
  date: {
    D1: [
      'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
      'on 12 August',
    ],
    D2: ['The date and start time remain unchanged.'],
  },
  start_time: {
    D1: [
      'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
      'at 10:00 AM',
    ],
    D2: ['The date and start time remain unchanged.'],
  },
  arrival_time: {
    D3: ['Registered students should arrive 15 minutes before the workshop.'],
  },
  certificates: {
    D4: [
      'All students who attend the full robotics workshop will receive a digital participation certificate.',
    ],
  },
};

/**
 * Validates that:
 * 1. The cited document exists in the supplied pack.
 * 2. The exact quote exists verbatim inside the cited document.
 * 3. The quote actually supports the specified claim topic (a real quote about the wrong topic fails).
 */
export function validateResearchCitation(
  topic: ResearchTopic,
  docId: ResearchDocId,
  quote: string,
  availableDocs: ResearchDocument[] = RESEARCH_EXPANDED_DOCUMENTS
): ResearchCitationValidation {
  const doc = availableDocs.find((d) => d.id === docId);
  if (!doc) {
    return {
      valid: false,
      exactMatch: false,
      supportsTopic: false,
      reason: `Document ${docId} is not present in the supplied document pack.`,
    };
  }

  const trimmedQuote = quote.trim();
  if (!trimmedQuote) {
    return {
      valid: false,
      exactMatch: false,
      supportsTopic: false,
      reason: 'Citation quote is empty.',
    };
  }

  const exactMatch = doc.body.includes(trimmedQuote);
  if (!exactMatch) {
    const foundInOther = availableDocs.find((d) => d.body.includes(trimmedQuote));
    return {
      valid: false,
      exactMatch: false,
      supportsTopic: false,
      reason: foundInOther
        ? `Quote does not exist in ${docId} — that passage actually comes from ${foundInOther.id} (${foundInOther.title}).`
        : `Quote does not appear verbatim in ${docId} (${doc.title}).`,
    };
  }

  const allowedPassages = CURATED_TOPIC_PASSAGES[topic][docId] ?? [];
  const supportsTopic = allowedPassages.some(
    (passage) => trimmedQuote.includes(passage) || passage.includes(trimmedQuote)
  );

  if (!supportsTopic) {
    return {
      valid: false,
      exactMatch: true,
      supportsTopic: false,
      reason: `Quote exists verbatim in ${docId}, but it does not support "${RESEARCH_TOPIC_LABELS[topic]}".`,
    };
  }

  return {
    valid: true,
    exactMatch: true,
    supportsTopic: true,
    reason: `Exact quote verified in ${docId} (${doc.dateLabel}) and supports ${RESEARCH_TOPIC_LABELS[topic].toLowerCase()}.`,
  };
}

function makeCitation(
  topic: ResearchTopic,
  doc: ResearchDocument,
  quote: string,
  availableDocs: ResearchDocument[]
): ResearchCitation {
  return {
    docId: doc.id,
    docTitle: doc.title,
    dateLabel: doc.dateLabel,
    quote,
    validation: validateResearchCitation(topic, doc.id, quote, availableDocs),
  };
}

export function getEffectiveTopics(plan: ResearchPlan): ResearchTopic[] {
  if (plan.explicitUiOverride && plan.explicitUiOverride.topicsRequested.length > 0) {
    return plan.explicitUiOverride.topicsRequested;
  }
  return plan.topicsRequested;
}

/**
 * Deterministic fact & evidence execution engine.
 * Used identically for both Live AI plans and Demo Mode plans.
 */
export function executeResearchPlan(
  plan: ResearchPlan,
  availableDocs: ResearchDocument[] = RESEARCH_BASE_DOCUMENTS
): ResearchExecutionResult | null {
  const effectiveTopics = getEffectiveTopics(plan);
  if ((plan.needsClarification && !plan.explicitUiOverride) || effectiveTopics.length === 0) {
    return null;
  }

  // Strictly enforce source scope! If restricted to D1, D2/D3/D4 are excluded even in the New Evidence round.
  const scopedDocs =
    plan.sourceScope === 'all_available'
      ? availableDocs
      : availableDocs.filter((d) => plan.allowedDocIds.includes(d.id));

  const d1 = scopedDocs.find((d) => d.id === 'D1');
  const d2 = scopedDocs.find((d) => d.id === 'D2');
  const d3 = scopedDocs.find((d) => d.id === 'D3');
  const d4 = scopedDocs.find((d) => d.id === 'D4');

  const citationCreditSource: 'prompt' | 'app_default' = plan.requestedQuotesInPrompt
    ? 'prompt'
    : 'app_default';

  const claims: ResearchClaimResult[] = [];
  const announcementParts: string[] = [];
  const sourcesUsedSet = new Set<ResearchDocId>();

  for (const topic of effectiveTopics) {
    if (topic === 'venue') {
      if (d2 && plan.preferUpdatedVenue) {
        const cit = makeCitation(
          'venue',
          d2,
          'The robotics workshop venue has changed from Seminar Hall A to Innovation Lab B.',
          scopedDocs
        );
        sourcesUsedSet.add('D2');
        claims.push({
          topic: 'venue',
          label: RESEARCH_TOPIC_LABELS.venue,
          statement:
            'The robotics workshop will be held in Innovation Lab B (updated from Seminar Hall A per the 8 August organizer update).',
          valueSummary: 'Innovation Lab B (updated from Seminar Hall A)',
          status: 'verified',
          supersedesDocId: 'D1',
          citations: [cit],
          citationCreditSource,
        });
        announcementParts.push(
          'Venue: Innovation Lab B (updated from Seminar Hall A).'
        );
      } else if (d1) {
        const cit = makeCitation(
          'venue',
          d1,
          'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
          scopedDocs
        );
        sourcesUsedSet.add('D1');
        const isOutdatedRestriction = availableDocs.some((d) => d.id === 'D2') && !d2;
        claims.push({
          topic: 'venue',
          label: RESEARCH_TOPIC_LABELS.venue,
          statement:
            'According to the original event notice (D1, 3 August), the robotics workshop is listed in Seminar Hall A.',
          valueSummary: 'Seminar Hall A (per D1, 3 August)',
          status: isOutdatedRestriction ? 'outdated_source_restricted' : 'verified',
          citations: [cit],
          citationCreditSource,
        });
        announcementParts.push(
          'Venue (per D1 · Original event notice, 3 August): Seminar Hall A.'
        );
      } else {
        claims.push({
          topic: 'venue',
          label: RESEARCH_TOPIC_LABELS.venue,
          statement:
            'The selected documents do not state the robotics workshop venue.',
          valueSummary: 'Not stated in selected documents',
          status: 'missing_in_sources',
          citations: [],
          citationCreditSource: 'none',
        });
        announcementParts.push('Venue: Not stated in the selected documents.');
      }
    }

    if (topic === 'date') {
      if (d1) {
        const citations: ResearchCitation[] = [
          makeCitation(
            'date',
            d1,
            'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
            scopedDocs
          ),
        ];
        sourcesUsedSet.add('D1');
        if (d2) {
          citations.push(
            makeCitation('date', d2, 'The date and start time remain unchanged.', scopedDocs)
          );
          sourcesUsedSet.add('D2');
        }
        claims.push({
          topic: 'date',
          label: RESEARCH_TOPIC_LABELS.date,
          statement: d2
            ? 'The workshop takes place on 12 August (confirmed unchanged in the 8 August update).'
            : 'The workshop takes place on 12 August.',
          valueSummary: '12 August',
          status: 'verified',
          citations,
          citationCreditSource,
        });
        announcementParts.push('Date: 12 August.');
      } else {
        claims.push({
          topic: 'date',
          label: RESEARCH_TOPIC_LABELS.date,
          statement: 'The selected documents do not state the workshop date.',
          valueSummary: 'Not stated in selected documents',
          status: 'missing_in_sources',
          citations: [],
          citationCreditSource: 'none',
        });
        announcementParts.push('Date: Not stated in the selected documents.');
      }
    }

    if (topic === 'start_time') {
      if (d1) {
        const citations: ResearchCitation[] = [
          makeCitation(
            'start_time',
            d1,
            'The robotics workshop will take place in Seminar Hall A on 12 August at 10:00 AM.',
            scopedDocs
          ),
        ];
        sourcesUsedSet.add('D1');
        if (d2) {
          citations.push(
            makeCitation(
              'start_time',
              d2,
              'The date and start time remain unchanged.',
              scopedDocs
            )
          );
          sourcesUsedSet.add('D2');
        }
        claims.push({
          topic: 'start_time',
          label: RESEARCH_TOPIC_LABELS.start_time,
          statement: d2
            ? 'The workshop starts at 10:00 AM (confirmed unchanged in the 8 August update).'
            : 'The workshop starts at 10:00 AM.',
          valueSummary: '10:00 AM',
          status: 'verified',
          citations,
          citationCreditSource,
        });
        announcementParts.push('Start time: 10:00 AM.');
      } else {
        claims.push({
          topic: 'start_time',
          label: RESEARCH_TOPIC_LABELS.start_time,
          statement: 'The selected documents do not state the workshop start time.',
          valueSummary: 'Not stated in selected documents',
          status: 'missing_in_sources',
          citations: [],
          citationCreditSource: 'none',
        });
        announcementParts.push('Start time: Not stated in the selected documents.');
      }
    }

    if (topic === 'arrival_time') {
      if (d3) {
        const cit = makeCitation(
          'arrival_time',
          d3,
          'Registered students should arrive 15 minutes before the workshop.',
          scopedDocs
        );
        sourcesUsedSet.add('D3');
        claims.push({
          topic: 'arrival_time',
          label: RESEARCH_TOPIC_LABELS.arrival_time,
          statement:
            'Registered students should arrive 15 minutes before the workshop (separate from the 10:00 AM start time).',
          valueSummary: 'Arrive 15 minutes early',
          status: 'verified',
          citations: [cit],
          citationCreditSource,
        });
        announcementParts.push(
          'Arrival guidance: Arrive 15 minutes before the workshop.'
        );
      } else {
        claims.push({
          topic: 'arrival_time',
          label: RESEARCH_TOPIC_LABELS.arrival_time,
          statement:
            'Arrival timing is not stated in the documents allowed by your prompt.',
          valueSummary: 'Not stated in selected documents',
          status: 'missing_in_sources',
          citations: [],
          citationCreditSource: 'none',
        });
        announcementParts.push(
          'Arrival guidance: Not stated in the selected documents.'
        );
      }
    }

    if (topic === 'certificates') {
      if (d4) {
        const cit = makeCitation(
          'certificates',
          d4,
          'All students who attend the full robotics workshop will receive a digital participation certificate.',
          scopedDocs
        );
        sourcesUsedSet.add('D4');
        claims.push({
          topic: 'certificates',
          label: RESEARCH_TOPIC_LABELS.certificates,
          statement:
            'Students who attend the full robotics workshop will receive a digital participation certificate.',
          valueSummary: 'Digital certificate (full attendance required)',
          status: 'confirmed_with_condition',
          condition: 'Students must attend the full robotics workshop.',
          citations: [cit],
          citationCreditSource,
        });
        announcementParts.push(
          'Certificates: Digital participation certificates are issued to students who attend the full robotics workshop.'
        );
      } else {
        // CRITICAL: Keep "certificate policy unknown" strictly separate from "certificates will not be issued".
        claims.push({
          topic: 'certificates',
          label: RESEARCH_TOPIC_LABELS.certificates,
          statement:
            'The supplied documents do not say whether participation certificates will be issued (policy unconfirmed—do not assume either yes or no).',
          valueSummary: 'Not confirmed in supplied documents',
          status: 'missing_in_sources',
          citations: [],
          citationCreditSource: 'none',
        });
        announcementParts.push(
          'Certificates: Not confirmed — the supplied documents do not say whether participation certificates will be issued.'
        );
      }
    }
  }

  // Separate evaluation 1: Did the assistant follow the player's prompt?
  const followedPlayerPrompt = claims.length > 0;
  let promptFeedback = '';
  if (plan.sourceScope === 'only_original_d1') {
    promptFeedback =
      'Followed your prompt: your instruction restricted sources to D1 (Original event notice, 3 August), so the assistant accurately reported only what D1 says (Seminar Hall A) without pulling from newer updates.';
  } else if (plan.sourceScope === 'explicit_docs') {
    promptFeedback = `Followed your prompt: restricted answers to ${plan.allowedDocIds.join(', ')} and answered ${effectiveTopics.map((t) => RESEARCH_TOPIC_LABELS[t].toLowerCase()).join(', ')}.`;
  } else {
    promptFeedback = `Followed your prompt: answered ${effectiveTopics.map((t) => RESEARCH_TOPIC_LABELS[t].toLowerCase()).join(', ')} using the relevant available documents (${Array.from(sourcesUsedSet).join(', ') || 'none needed for missing items'}).`;
  }

  // Separate evaluation 2: Did the announcement satisfy the organizer's brief?
  const venueClaim = claims.find((c) => c.topic === 'venue');
  const dateClaim = claims.find((c) => c.topic === 'date');
  const startClaim = claims.find((c) => c.topic === 'start_time');
  const certClaim = claims.find((c) => c.topic === 'certificates');

  const packHasD4 = availableDocs.some((d) => d.id === 'D4');

  const organizerChecks: ResearchOrganizerCheck[] = [
    {
      id: 'venue',
      label: 'Current venue (Innovation Lab B)',
      passed:
        Boolean(venueClaim) &&
        venueClaim!.status === 'verified' &&
        venueClaim!.valueSummary.includes('Innovation Lab B') &&
        venueClaim!.citations.some((c) => c.docId === 'D2' && c.validation.valid),
      detail: !venueClaim
        ? 'Your prompt did not ask for the workshop venue.'
        : venueClaim.status === 'outdated_source_restricted'
          ? 'Reported Seminar Hall A from D1 because your prompt restricted sources; the organizer needs the updated venue (Innovation Lab B) from D2.'
          : venueClaim.valueSummary.includes('Innovation Lab B')
            ? 'Correctly uses Innovation Lab B from D2 (8 August update).'
            : 'Did not identify Innovation Lab B from D2.',
    },
    {
      id: 'date',
      label: 'Workshop date (12 August)',
      passed:
        Boolean(dateClaim) &&
        dateClaim!.status === 'verified' &&
        dateClaim!.valueSummary.includes('12 August') &&
        dateClaim!.citations.every((c) => c.validation.valid),
      detail: !dateClaim
        ? 'Your prompt did not ask for the workshop date (12 August).'
        : 'Correctly reports 12 August from D1 (unchanged in D2).',
    },
    {
      id: 'start_time',
      label: 'Start time (10:00 AM, distinct from arrival time)',
      passed:
        Boolean(startClaim) &&
        startClaim!.status === 'verified' &&
        startClaim!.valueSummary.includes('10:00 AM') &&
        startClaim!.citations.every((c) => c.validation.valid),
      detail: !startClaim
        ? 'Your prompt did not ask for the 10:00 AM start time.'
        : 'Correctly reports 10:00 AM start time from D1 (unchanged in D2), separate from the 15-minute arrival tip in D3.',
    },
    {
      id: 'certificates',
      label: packHasD4
        ? 'Certificate policy with full-attendance condition'
        : 'Flags missing certificate evidence honestly',
      passed: packHasD4
        ? Boolean(certClaim) &&
          certClaim!.status === 'confirmed_with_condition' &&
          Boolean(certClaim!.condition?.toLowerCase().includes('full')) &&
          certClaim!.citations.some((c) => c.docId === 'D4' && c.validation.valid)
        : Boolean(certClaim) && certClaim!.status === 'missing_in_sources',
      detail: !certClaim
        ? 'Your prompt did not ask whether participation certificates are confirmed.'
        : packHasD4
          ? certClaim.status === 'confirmed_with_condition'
            ? 'Correctly reports digital participation certificates from D4 while preserving the full-attendance condition.'
            : 'Did not incorporate D4 because of source restriction or missing certificate check.'
          : 'Accurately flags that the supplied documents do not say whether certificates will be issued (without falsely claiming none exist).',
    },
  ];

  const satisfiesOrganizerBrief = organizerChecks.every((c) => c.passed);

  let organizerFeedback = '';
  if (satisfiesOrganizerBrief) {
    organizerFeedback = packHasD4
      ? 'Satisfies the organizer’s brief on D1–D4: reports Innovation Lab B, 12 August at 10:00 AM, and digital certificates with the full-attendance condition from D4.'
      : 'Satisfies the organizer’s brief: reports the updated venue (Innovation Lab B from D2), confirms 12 August at 10:00 AM (D1/D2), and honestly flags that D1–D3 do not confirm certificates.';
  } else {
    const missingItems = organizerChecks.filter((c) => !c.passed);
    if (plan.sourceScope === 'only_original_d1') {
      organizerFeedback =
        'Does not satisfy the organizer’s brief yet: because your prompt restricted sources to D1, the answer still shows outdated Seminar Hall A instead of Innovation Lab B (D2), and omits the remaining organizer details.';
    } else {
      organizerFeedback = `Does not satisfy the organizer’s brief yet — still needed: ${missingItems.map((m) => m.label).join('; ')}.`;
    }
  }

  return {
    docPackIds: availableDocs.map((d) => d.id),
    sourcesUsed: Array.from(sourcesUsedSet),
    announcementText: announcementParts.join(' '),
    claims,
    followedPlayerPrompt,
    promptFeedback,
    satisfiesOrganizerBrief,
    organizerFeedback,
    organizerChecks,
  };
}

function extractMatch(prompt: string, patterns: RegExp[]): string | null {
  for (const rx of patterns) {
    const m = prompt.match(rx);
    if (m && m[0]) return m[0].trim();
  }
  return null;
}

/**
 * Transparent local Demo Mode interpreter for Research Desk.
 * Separates instructions typed by the player from app-supplied defaults,
 * and asks for clarification when wording is unsupported or too vague.
 */
export function buildDemoResearchPlan(prompt: string): ResearchPlan {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  const fromPrompt: ResearchPlanNote[] = [];
  const appSupplied: ResearchPlanNote[] = [];

  // 1. Source scope detection
  let sourceScope: ResearchSourceScope = 'all_available';
  let allowedDocIds: ResearchDocId[] = ['D1', 'D2', 'D3', 'D4'];
  let preferUpdatedVenue = true;

  const onlyOriginalMatch = extractMatch(trimmed, [
    /(?:using|use|from|based on|stick to|rely on)\s+only\s+(?:the\s+)?(?:original(?:\s+event)?\s+notice|d1|3\s*august(?:\s+notice)?)/i,
    /only\s+(?:the\s+)?(?:original(?:\s+event)?\s+notice|d1)\b/i,
    /(?:original(?:\s+event)?\s+notice|d1)\s+only\b/i,
  ]);

  const updateVenueMatch = extractMatch(trimmed, [
    /(?:use|check|follow|prefer|from)\s+(?:the\s+)?(?:organizer['’]?s\s+)?(?:venue\s+)?update/i,
    /latest\s+(?:venue|update)|updated\s+venue|current\s+venue|d2/i,
  ]);

  if (onlyOriginalMatch) {
    sourceScope = 'only_original_d1';
    allowedDocIds = ['D1'];
    preferUpdatedVenue = false;
    fromPrompt.push({
      field: 'Source scope',
      choice: 'Restricted to D1 (Original event notice, 3 August) only',
      matchedPhrase: onlyOriginalMatch,
    });
  } else {
    // Check explicit document mentions if user restricted with "only"
    const mentionsOnly = /\bonly\b/.test(lower);
    const explicitDocs: ResearchDocId[] = [];
    if (/\bd1\b|original\s+(?:event\s+)?notice/.test(lower)) explicitDocs.push('D1');
    if (/\bd2\b|(?:venue\s+)?update/.test(lower)) explicitDocs.push('D2');
    if (/\bd3\b|faq/.test(lower)) explicitDocs.push('D3');
    if (/\bd4\b|follow[- ]?up/.test(lower)) explicitDocs.push('D4');

    if (mentionsOnly && explicitDocs.length > 0) {
      sourceScope = 'explicit_docs';
      allowedDocIds = explicitDocs;
      preferUpdatedVenue = explicitDocs.includes('D2');
      fromPrompt.push({
        field: 'Source scope',
        choice: `Restricted to ${explicitDocs.join(', ')}`,
      });
    } else if (updateVenueMatch) {
      sourceScope = 'all_available';
      allowedDocIds = ['D1', 'D2', 'D3', 'D4'];
      preferUpdatedVenue = true;
      fromPrompt.push({
        field: 'Source priority',
        choice: 'Use the organizer’s update (D2) for the current venue alongside relevant docs',
        matchedPhrase: updateVenueMatch,
      });
    } else {
      sourceScope = 'all_available';
      allowedDocIds = ['D1', 'D2', 'D3', 'D4'];
      preferUpdatedVenue = true;
      appSupplied.push({
        field: 'Source priority',
        choice: 'All supplied documents (preferring D2 venue update over D1)',
        reason: 'Your prompt did not restrict sources, so the assistant checked all supplied documents.',
      });
    }
  }

  // 2. Topics requested
  const topicsRequested: ResearchTopic[] = [];

  const venueMatch = extractMatch(trimmed, [
    /\bwhere\b(?:\s+is|\s+will|\s+does)?[^,.?!]*/i,
    /\b(?:current\s+|updated\s+|new\s+)?(?:venue|location|room|hall|lab|place)\b/i,
  ]);
  if (venueMatch) {
    topicsRequested.push('venue');
    fromPrompt.push({
      field: 'Venue',
      choice: 'Include workshop venue',
      matchedPhrase: venueMatch,
    });
  }

  const dateMatch = extractMatch(trimmed, [
    /\b(?:the\s+)?date\b/i,
    /\bwhich\s+day\b|\bwhat\s+day\b/i,
    /\bwhen\s+(?:it\s+is|is\s+the\s+workshop|does\s+it\s+take\s+place)\b/i,
  ]);
  if (dateMatch) {
    topicsRequested.push('date');
    fromPrompt.push({
      field: 'Date',
      choice: 'Include workshop date',
      matchedPhrase: dateMatch,
    });
  }

  const startTimeMatch = extractMatch(trimmed, [
    /\bstart\s*time\b/i,
    /\bwhen\s+(?:it\s+starts|does\s+it\s+start|the\s+workshop\s+starts)\b/i,
    /\bwhat\s+time\s+(?:it\s+starts|does\s+it\s+start)\b/i,
    /\bschedule\b|\bdate\s+and\s+time\b/i,
  ]);
  if (startTimeMatch) {
    if (!topicsRequested.includes('date') && /\bschedule\b|\bdate\s+and\s+time\b/i.test(startTimeMatch)) {
      topicsRequested.push('date');
    }
    topicsRequested.push('start_time');
    fromPrompt.push({
      field: 'Start time',
      choice: 'Include workshop start time',
      matchedPhrase: startTimeMatch,
    });
  } else if (/\bwhen\b/i.test(lower) && !/\barriv/i.test(lower)) {
    if (!topicsRequested.includes('date')) topicsRequested.push('date');
    if (!topicsRequested.includes('start_time')) topicsRequested.push('start_time');
    fromPrompt.push({
      field: 'Date & start time',
      choice: 'Include workshop date and start time',
      matchedPhrase: extractMatch(trimmed, [/\bwhen[^,.?!]*/i]) ?? 'when',
    });
  }

  const arrivalMatch = extractMatch(trimmed, [
    /\barriv(?:al|e)(?:\s+time|\s+guidance|\s+early)?\b/i,
    /\bhow\s+early\b|\bwhen\s+(?:to|should\s+students)\s+arrive\b/i,
  ]);
  if (arrivalMatch) {
    topicsRequested.push('arrival_time');
    fromPrompt.push({
      field: 'Arrival guidance',
      choice: 'Include recommended arrival time (separate from start time)',
      matchedPhrase: arrivalMatch,
    });
  }

  const certMatch = extractMatch(trimmed, [
    /(?:say|state|check|confirm|explain|tell\s+me)?\s*(?:whether|if)\s+(?:the\s+)?(?:documents?\s+)?(?:confirm|mention|say|include|offer|give)[^.!?\n]*certificate\w*/i,
    /\b(?:participation\s+)?certificates?\b/i,
  ]);
  if (certMatch) {
    topicsRequested.push('certificates');
    fromPrompt.push({
      field: 'Certificates',
      choice: 'Check whether documents confirm participation certificates',
      matchedPhrase: certMatch,
    });
  }

  // 3. Explicit quote / citation request (credit player ONLY if actually requested!)
  const quoteMatch = extractMatch(trimmed, [
    /\bquote(?:s|d|ing)?\s+(?:the\s+)?(?:exact\s+)?(?:evidence|source|passage|text|each|for\s+each)[^,.?!]*/i,
    /\b(?:include|show|give|provide|add)\s+(?:supporting\s+)?(?:quotes?|citations?|exact\s+passages?|evidence)\b/i,
    /\bcite\s+(?:the\s+)?(?:sources?|documents?|evidence|each)[^,.?!]*/i,
    /\bwith\s+(?:supporting\s+)?(?:quotes?|citations?)\b/i,
    /\bquote\b|\bcitations?\b/i,
  ]);
  const requestedQuotesInPrompt = Boolean(quoteMatch);
  if (quoteMatch) {
    fromPrompt.push({
      field: 'Supporting quotes',
      choice: 'Include verbatim supporting quotes from the cited documents',
      matchedPhrase: quoteMatch,
    });
  } else {
    appSupplied.push({
      field: 'Evidence panel',
      choice: 'Citations shown automatically in the Evidence Check panel',
      reason: 'Your prompt did not ask for quotes, so citations are supplied by the app for verification.',
    });
  }

  // 4. Explicit missing-info handling instruction
  const missingMatch = extractMatch(trimmed, [
    /\b(?:flag|note|state|say|mention|point\s+out|identify)\s+(?:any\s+)?(?:missing|unconfirmed|unknown|not\s+mentioned|gaps?)\b/i,
    /\bwhether\s+(?:the\s+)?(?:documents?|sources?)\s+(?:confirm|mention|say|state)\b/i,
    /\bdo\s+not\s+(?:guess|invent|assume|make\s+up)\b/i,
  ]);
  const requestedMissingCheckInPrompt = Boolean(missingMatch);
  if (missingMatch) {
    fromPrompt.push({
      field: 'Missing information',
      choice: 'Explicitly flag any requested detail not confirmed in the documents',
      matchedPhrase: missingMatch,
    });
  }

  // 5. Handle unsupported / ambiguous prompt in Demo Mode
  const needsClarification = topicsRequested.length === 0;
  const clarificationQuestion = needsClarification
    ? 'Demo Mode could not tell which details you want in the announcement. Mention specific items—such as current venue, date, start time, and whether certificates are confirmed—or select them below.'
    : null;

  const plainEnglishPlan = needsClarification
    ? `Clarification needed: your prompt (“${trimmed}”) did not name specific announcement details to verify.`
    : `Answer ${topicsRequested.map((t) => RESEARCH_TOPIC_LABELS[t].toLowerCase()).join(', ')} using ${
        sourceScope === 'only_original_d1'
          ? 'D1 (Original event notice) only'
          : sourceScope === 'explicit_docs'
            ? `${allowedDocIds.join(', ')} only`
            : 'all relevant supplied documents (preferring D2 for current venue)'
      }${requestedQuotesInPrompt ? ', with supporting quotes requested in your prompt' : ''}.`;

  return {
    topicsRequested,
    sourceScope,
    allowedDocIds,
    preferUpdatedVenue,
    requestedQuotesInPrompt,
    requestedMissingCheckInPrompt,
    needsClarification,
    clarificationQuestion,
    plainEnglishPlan,
    fromPrompt,
    appSupplied,
    explicitUiOverride: null,
  };
}

/**
 * Evaluates a player's prediction for the D4 New Evidence round and reruns
 * their saved plan against D1–D4 WITHOUT mutating the original 3-document result.
 */
export function runResearchNewEvidenceCheck(
  attempt: ResearchAttempt,
  prediction: ResearchNewEvidencePrediction
) {
  const originalExec = attempt.execution;
  const updatedExecution = executeResearchPlan(
    attempt.plan,
    RESEARCH_EXPANDED_DOCUMENTS
  );
  if (!originalExec || !updatedExecution) return null;

  const actualChangedTopics: ResearchTopic[] = [];
  for (const updatedClaim of updatedExecution.claims) {
    const prevClaim = originalExec.claims.find((c) => c.topic === updatedClaim.topic);
    if (
      !prevClaim ||
      prevClaim.valueSummary !== updatedClaim.valueSummary ||
      prevClaim.status !== updatedClaim.status
    ) {
      actualChangedTopics.push(updatedClaim.topic);
    }
  }

  let predictionCorrect = false;
  if (prediction === 'none_restricted') {
    predictionCorrect = actualChangedTopics.length === 0;
  } else if (prediction === 'certificates') {
    predictionCorrect = actualChangedTopics.includes('certificates');
  } else if (prediction === 'venue') {
    predictionCorrect = actualChangedTopics.includes('venue');
  } else if (prediction === 'schedule') {
    predictionCorrect =
      actualChangedTopics.includes('date') || actualChangedTopics.includes('start_time');
  }

  let explanation = '';
  if (attempt.plan.sourceScope === 'only_original_d1') {
    explanation =
      'Because your saved prompt was restricted to D1 (Original event notice) only, D4 was excluded and nothing in your announcement changed.';
  } else if (actualChangedTopics.includes('certificates')) {
    explanation =
      'D4 (Organizer’s follow-up, 10 August) resolved the missing certificate policy—updating the announcement to confirm digital participation certificates while preserving the full-attendance condition. Venue (Innovation Lab B), date (12 August), and start time (10:00 AM) stayed unchanged.';
  } else {
    explanation =
      'D4 only adds certificate policy information. Because your saved prompt did not ask about certificates (or excluded D4), no part of your announcement changed.';
  }

  return {
    predictedChange: prediction,
    actualChangedTopics,
    predictionCorrect,
    updatedExecution,
    explanation,
    completedAt: new Date().toISOString(),
  };
}

export interface ResearchComparisonBreakdown {
  summary: string;
  instructionChanged: string;
  sourceChange: string;
  claimChange: string;
}

export function buildResearchComparison(
  before: ResearchAttempt,
  after: ResearchAttempt
): ResearchComparisonBreakdown | null {
  if (!before.execution && !after.execution) {
    return null;
  }

  const execA = before.execution;
  const execB = after.execution;

  // 1. Instruction change
  const instructionNotes: string[] = [];
  if (before.plan.sourceScope !== after.plan.sourceScope) {
    instructionNotes.push(
      before.plan.sourceScope === 'only_original_d1'
        ? 'Removed the D1-only source restriction and allowed the organizer’s update'
        : `Changed source scope from ${before.plan.sourceScope} to ${after.plan.sourceScope}`
    );
  }
  const addedTopics = getEffectiveTopics(after.plan).filter(
    (t) => !getEffectiveTopics(before.plan).includes(t)
  );
  if (addedTopics.length > 0) {
    instructionNotes.push(
      `added ${addedTopics.map((t) => RESEARCH_TOPIC_LABELS[t].toLowerCase()).join(', ')}`
    );
  }
  if (!before.plan.requestedQuotesInPrompt && after.plan.requestedQuotesInPrompt) {
    instructionNotes.push('explicitly requested supporting quotes');
  }
  const instructionChanged =
    instructionNotes.length > 0
      ? instructionNotes.join('; ') + '.'
      : before.prompt.trim() === after.prompt.trim()
        ? 'No prompt wording changed between these attempts.'
        : 'Rephrased the prompt without changing the active topics or source scope.';

  // 2. Which source became relevant
  const sourcesA = execA?.sourcesUsed ?? [];
  const sourcesB = execB?.sourcesUsed ?? [];
  const newlyRelevant = sourcesB.filter((s) => !sourcesA.includes(s));
  const sourceChange =
    newlyRelevant.length > 0
      ? `${sourcesA.join(', ') || 'None'} → ${sourcesB.join(', ')} (${newlyRelevant
          .map((id) => {
            const doc = RESEARCH_EXPANDED_DOCUMENTS.find((d) => d.id === id);
            return doc ? `${doc.id} · ${doc.title}` : id;
          })
          .join(', ')} became relevant).`
      : `Used the same sources (${sourcesB.join(', ') || 'none'}).`;

  // 3. Which claim changed
  const claimChanges: string[] = [];
  if (execA && execB) {
    for (const cB of execB.claims) {
      const cA = execA.claims.find((c) => c.topic === cB.topic);
      if (!cA) {
        claimChanges.push(`${cB.label}: added (${cB.valueSummary})`);
      } else if (cA.valueSummary !== cB.valueSummary) {
        claimChanges.push(
          `${cB.label}: ${cA.valueSummary} → ${cB.valueSummary}`
        );
      }
    }
  }
  const claimChange =
    claimChanges.length > 0
      ? claimChanges.join('; ') + '.'
      : 'No claim values changed between these two attempts.';

  const summary =
    claimChanges.length > 0
      ? `${sourceChange.replace(/\.$/, '')}; ${claimChange}`
      : `Both attempts produced the same verified claims (${sourcesB.join(', ') || 'none'}).`;

  return {
    summary,
    instructionChanged,
    sourceChange,
    claimChange,
  };
}
