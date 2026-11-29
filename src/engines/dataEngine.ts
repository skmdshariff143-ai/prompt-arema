import {
  DataAnalysisPlan,
  DataAttempt,
  DataEvidenceMode,
  DataExecutionResult,
  DataGrouping,
  DataItemBreakdown,
  DataMetric,
  DataPlanChoiceNote,
  DataRankedEntry,
  DataSortDirection,
  ResolvedDataMetric,
  StallSaleRow,
} from '../types/game';

export const TECH_FEST_STALL_DATA: StallSaleRow[] = [
  {
    id: 'row-robotics-sensor',
    stall: 'Robotics',
    item: 'Sensor kit',
    unitsSold: 10,
    unitPrice: 1000,
    unitsRefunded: 1,
  },
  {
    id: 'row-robotics-badge',
    stall: 'Robotics',
    item: 'Robot badge',
    unitsSold: 20,
    unitPrice: 50,
    unitsRefunded: 0,
  },
  {
    id: 'row-gaming-pass',
    stall: 'Gaming',
    item: 'Game pass',
    unitsSold: 80,
    unitPrice: 150,
    unitsRefunded: 20,
  },
  {
    id: 'row-food-snack',
    stall: 'Food',
    item: 'Snack box',
    unitsSold: 100,
    unitPrice: 70,
    unitsRefunded: 5,
  },
];

export const CHANGED_REFUNDS_STALL_DATA: StallSaleRow[] = TECH_FEST_STALL_DATA.map((row) =>
  row.id === 'row-gaming-pass' ? { ...row, unitsRefunded: 5 } : { ...row }
);

export const DATA_METRIC_META: Record<
  ResolvedDataMetric,
  { label: string; shortAction: string; unitKind: 'rupees' | 'units'; formula: string }
> = {
  net_revenue: {
    label: 'Net revenue after refunds',
    shortAction: 'deducted refunds to calculate net revenue',
    unitKind: 'rupees',
    formula: '(units sold − units refunded) × unit price',
  },
  gross_revenue: {
    label: 'Gross revenue before refunds',
    shortAction: 'calculated gross revenue before refunds',
    unitKind: 'rupees',
    formula: 'units sold × unit price',
  },
  units_sold: {
    label: 'Total units sold',
    shortAction: 'counted total units sold',
    unitKind: 'units',
    formula: 'sum of units sold',
  },
  net_units: {
    label: 'Net units kept (after refunds)',
    shortAction: 'counted net units after refunds',
    unitKind: 'units',
    formula: 'units sold − units refunded',
  },
  refund_amount: {
    label: 'Total refund value',
    shortAction: 'measured total refund value',
    unitKind: 'rupees',
    formula: 'units refunded × unit price',
  },
};

export function formatRupees(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatMetricValue(metric: ResolvedDataMetric, value: number): string {
  const meta = DATA_METRIC_META[metric];
  if (meta.unitKind === 'rupees') {
    return formatRupees(value);
  }
  return `${value.toLocaleString('en-IN')} unit${value === 1 ? '' : 's'}`;
}

export function getEffectiveMetric(plan: DataAnalysisPlan): ResolvedDataMetric | null {
  if (plan.explicitUiOverride?.metric) {
    return plan.explicitUiOverride.metric;
  }
  if (plan.metric === 'ambiguous') {
    return null;
  }
  return plan.metric;
}

/**
 * Deterministic application-code calculation engine.
 * Used identically for BOTH Live AI plans and Demo Mode plans—
 * Gemini never invents totals or picks winners.
 */
export function executeDataAnalysis(
  plan: DataAnalysisPlan,
  dataset: StallSaleRow[] = TECH_FEST_STALL_DATA
): DataExecutionResult | null {
  const effectiveMetric = getEffectiveMetric(plan);
  if (!effectiveMetric) return null;

  const meta = DATA_METRIC_META[effectiveMetric];
  const groups = new Map<
    string,
    {
      label: string;
      itemsIncluded: string[];
      itemBreakdown: DataItemBreakdown[];
      unitsSold: number;
      unitsRefunded: number;
      netUnits: number;
      grossRevenue: number;
      refundAmount: number;
      netRevenue: number;
    }
  >();

  for (const row of dataset) {
    const key = plan.grouping === 'stall' ? row.stall : `${row.stall} — ${row.item}`;
    const existing = groups.get(key) ?? {
      label: key,
      itemsIncluded: [],
      itemBreakdown: [],
      unitsSold: 0,
      unitsRefunded: 0,
      netUnits: 0,
      grossRevenue: 0,
      refundAmount: 0,
      netRevenue: 0,
    };

    const rowNetUnits = row.unitsSold - row.unitsRefunded;
    const rowGross = row.unitsSold * row.unitPrice;
    const rowRefund = row.unitsRefunded * row.unitPrice;
    const rowNetRev = rowNetUnits * row.unitPrice;

    existing.itemsIncluded.push(row.item);
    existing.itemBreakdown.push({
      item: row.item,
      unitsSold: row.unitsSold,
      unitPrice: row.unitPrice,
      unitsRefunded: row.unitsRefunded,
      netUnits: rowNetUnits,
      grossRevenue: rowGross,
      refundAmount: rowRefund,
      netRevenue: rowNetRev,
    });
    existing.unitsSold += row.unitsSold;
    existing.unitsRefunded += row.unitsRefunded;
    existing.netUnits += rowNetUnits;
    existing.grossRevenue += rowGross;
    existing.refundAmount += rowRefund;
    existing.netRevenue += rowNetRev;

    groups.set(key, existing);
  }

  const pickValue = (g: {
    unitsSold: number;
    netUnits: number;
    grossRevenue: number;
    refundAmount: number;
    netRevenue: number;
  }): number => {
    switch (effectiveMetric) {
      case 'net_revenue':
        return g.netRevenue;
      case 'gross_revenue':
        return g.grossRevenue;
      case 'units_sold':
        return g.unitsSold;
      case 'net_units':
        return g.netUnits;
      case 'refund_amount':
        return g.refundAmount;
    }
  };

  const unsorted: DataRankedEntry[] = Array.from(groups.entries()).map(([key, g]) => {
    const metricValue = pickValue(g);
    return {
      rank: 0,
      key,
      label: g.label,
      itemsIncluded: g.itemsIncluded,
      itemBreakdown: g.itemBreakdown,
      unitsSold: g.unitsSold,
      unitsRefunded: g.unitsRefunded,
      netUnits: g.netUnits,
      grossRevenue: g.grossRevenue,
      refundAmount: g.refundAmount,
      netRevenue: g.netRevenue,
      metricValue,
      formattedValue: formatMetricValue(effectiveMetric, metricValue),
    };
  });

  unsorted.sort((a, b) => {
    const delta = plan.sortDirection === 'desc' ? b.metricValue - a.metricValue : a.metricValue - b.metricValue;
    if (delta !== 0) return delta;
    return a.label.localeCompare(b.label);
  });

  const rows = unsorted.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
  const winner = rows[0];

  const answersOrganizerQuestion =
    effectiveMetric === 'net_revenue' &&
    plan.grouping === 'stall' &&
    plan.sortDirection === 'desc';

  let alignmentNote = '';
  if (answersOrganizerQuestion) {
    alignmentNote =
      'This matches the organizer’s question: highest net revenue after full refunds, summed across every item sold by each stall.';
  } else if (effectiveMetric === 'units_sold' || effectiveMetric === 'net_units') {
    alignmentNote =
      'This answers a different question from the organizer’s brief. Your prompt counted units instead of calculating net revenue in rupees after refunds.';
  } else if (effectiveMetric === 'gross_revenue') {
    alignmentNote =
      'This answers a different question from the organizer’s brief. Gross revenue counts refunded sales—the organizer asked for net revenue after full refunds.';
  } else if (effectiveMetric === 'refund_amount') {
    alignmentNote =
      'This measures refund totals rather than net revenue kept by each stall after refunds.';
  } else if (plan.grouping !== 'stall') {
    alignmentNote =
      'Your plan grouped by individual item instead of summing by stall (for example, Robotics sold both Sensor kits and Robot badges).';
  } else if (plan.sortDirection !== 'desc') {
    alignmentNote =
      'Your plan sorted lowest first, while the organizer asked which stall earned the most.';
  }

  return {
    metricUsed: effectiveMetric,
    metricLabel: meta.label,
    unitKind: meta.unitKind,
    grouping: plan.grouping,
    sortDirection: plan.sortDirection,
    rows,
    winner,
    answersOrganizerQuestion,
    alignmentNote,
  };
}

/**
 * Transparent local Demo Mode interpreter for Data Detective.
 * Accurately maps clear English variants and asks for clarification on ambiguous wording like "best".
 */
export function buildDemoDataPlan(prompt: string): DataAnalysisPlan {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  const fromPrompt: DataPlanChoiceNote[] = [];
  const assumed: DataPlanChoiceNote[] = [];

  // 1. Metric detection
  let metric: DataMetric = 'ambiguous';
  let needsClarification = false;
  let clarificationQuestion: string | null = null;

  const asksRefundValueOnly =
    /\b(?:most|highest|total)\s+refund(?:s|ed)?\s*(?:amount|value|cost|money|loss)\b|\blost\s+(?:the\s+)?most\s+(?:to|on)\s+refunds\b/.test(
      lower
    );

  const asksNetRevenue =
    /(?:net\s*(?:revenue|earnings|income|sales|profit|total|money))/.test(lower) ||
    /(?:revenue|earnings|earned|money|income|sales|total|kept|keep)\s*(?:[a-z\s]{0,20})?(?:after|minus|less|deduct(?:ing)?|subtract(?:ing)?|excluding|net of)\s*(?:full\s*)?(?:refund|return)/.test(
      lower
    ) ||
    /(?:deduct|subtract|remove|take out|account for)\s*(?:full\s*)?(?:refund|return)/.test(lower) ||
    /\(\s*units?\s*sold\s*[-−]\s*units?\s*refunded\s*\)\s*[*×x]\s*unit\s*price/.test(lower) ||
    /money\s+kept\s+after\s+return/.test(lower);

  const asksGrossRevenue =
    /(?:gross\s*(?:revenue|sales|earnings|income|total))/.test(lower) ||
    /(?:revenue|earnings|sales|money)\s*(?:before|without|ignoring|excluding deductions for)\s*(?:refund|return)/.test(
      lower
    ) ||
    /(?:total\s+sales|most\s+revenue|highest\s+revenue|earned\s+the\s+most|most\s+money)(?!.*(?:after|minus|net|refund|return))/.test(
      lower
    );

  const asksNetUnits =
    /(?:net\s+units|units?\s+(?:kept|sold)\s+(?:after|minus)\s+(?:refund|return))/.test(lower);

  const asksUnitsSold =
    /(?:most\s+units|highest\s+units|total\s+units|units?\s+sold|count(?:ed|ing)?\s+units|most\s+items|how\s+many\s+units|volume\s+of\s+units|sold\s+the\s+most\s+(?:units|items|boxes|passes))/.test(
      lower
    );

  if (asksRefundValueOnly) {
    metric = 'refund_amount';
    fromPrompt.push({
      field: 'Metric',
      choice: 'Total refund value (units refunded × unit price)',
      sourceDetail: 'Detected request for refund value',
    });
  } else if (asksNetRevenue) {
    metric = 'net_revenue';
    fromPrompt.push({
      field: 'Metric',
      choice: 'Net revenue after refunds ((units sold − units refunded) × unit price)',
      sourceDetail: 'Detected revenue/money kept after refunds or returns',
    });
  } else if (asksGrossRevenue) {
    // Distinguish explicit gross vs unqualified "most revenue/earned most"
    const explicitlyGross = /gross|before\s+refund|without\s+refund|ignoring\s+refund/.test(lower);
    if (explicitlyGross) {
      metric = 'gross_revenue';
      fromPrompt.push({
        field: 'Metric',
        choice: 'Gross revenue before refunds (units sold × unit price)',
        sourceDetail: 'Detected explicit gross / before-refunds wording',
      });
    } else {
      // Unqualified "earned the most" without mentioning refunds — clarify!
      metric = 'ambiguous';
      needsClarification = true;
      clarificationQuestion =
        'You asked about revenue/earnings, but did not say whether to deduct refunds. Should the analysis use net revenue after refunds or gross revenue before refunds?';
    }
  } else if (asksNetUnits) {
    metric = 'net_units';
    fromPrompt.push({
      field: 'Metric',
      choice: 'Net units after refunds (units sold − units refunded)',
      sourceDetail: 'Detected units after refunds wording',
    });
  } else if (asksUnitsSold) {
    metric = 'units_sold';
    fromPrompt.push({
      field: 'Metric',
      choice: 'Total units sold (sum of units sold)',
      sourceDetail: 'Detected units sold wording',
    });
  } else {
    metric = 'ambiguous';
    needsClarification = true;
    const isBestQuestion = /\bbest\b|\btop\b|\bwinner\b|\bperformed\b|\bsuccessful\b/.test(lower);
    clarificationQuestion = isBestQuestion
      ? 'What does "best" mean for this analysis? Choose whether to measure net revenue after refunds, gross revenue before refunds, or total units sold.'
      : 'The local interpreter could not determine which metric to calculate. Specify net revenue after refunds, gross revenue before refunds, or total units sold (or choose a metric below).';
  }

  // 2. Grouping detection
  let grouping: DataGrouping = 'stall';
  if (/\b(?:by|per|each)\s+item\b|\bindividual\s+items?\b|\bper\s+product\b/.test(lower)) {
    grouping = 'item';
    fromPrompt.push({
      field: 'Grouping',
      choice: 'By individual item',
      sourceDetail: 'Detected per-item grouping in prompt',
    });
  } else if (/\bstall|stalls|booth|booths\b/.test(lower)) {
    grouping = 'stall';
    fromPrompt.push({
      field: 'Grouping',
      choice: 'Summed by stall (combines Robotics Sensor kit + Robot badge)',
      sourceDetail: 'Detected stall grouping in prompt',
    });
  } else {
    grouping = 'stall';
    assumed.push({
      field: 'Grouping',
      choice: 'Summed by stall',
      reason: 'Grouping was not stated, so rows were grouped by stall by default.',
    });
  }

  // 3. Sort direction detection
  let sortDirection: DataSortDirection = 'desc';
  if (/\blowest\s+first\b|\bleast\b|\bsmallest\b|\bascending\b|\bworst\b/.test(lower)) {
    sortDirection = 'asc';
    fromPrompt.push({
      field: 'Sort order',
      choice: 'Lowest first (ascending)',
      sourceDetail: 'Detected lowest/ascending wording in prompt',
    });
  } else if (/\bhighest\s+first\b|\bmost\b|\bhighest\b|\btop\b|\bdescending\b|\brank\b|\bmost\s+to\s+least\b/.test(lower)) {
    sortDirection = 'desc';
    fromPrompt.push({
      field: 'Sort order',
      choice: 'Highest first (descending)',
      sourceDetail: 'Detected highest/most wording in prompt',
    });
  } else {
    sortDirection = 'desc';
    assumed.push({
      field: 'Sort order',
      choice: 'Highest first (descending)',
      reason: 'Sort order was not stated, so highest first was used by default.',
    });
  }

  // 4. Requested evidence
  let evidenceMode: DataEvidenceMode = 'totals_and_ranking';
  const mentionsTotals = /\btotals?\b|\bamounts?\b|\bnumbers?\b|\bbreakdown\b|\bshow\s+the\s+(?:math|work|table|totals)\b/.test(
    lower
  );
  const mentionsRank = /\brank\b|\blist\s+all\b|\ball\s+stalls\b|\bcompare\b|\border\b/.test(lower);

  if (mentionsTotals && mentionsRank) {
    evidenceMode = 'totals_and_ranking';
    fromPrompt.push({
      field: 'Evidence shown',
      choice: 'Full ranking with totals',
      sourceDetail: 'Requested both ranking and totals in prompt',
    });
  } else if (mentionsRank) {
    evidenceMode = 'full_ranking';
    fromPrompt.push({
      field: 'Evidence shown',
      choice: 'Full stall ranking',
      sourceDetail: 'Requested ranking in prompt',
    });
  } else if (mentionsTotals) {
    evidenceMode = 'totals_and_ranking';
    fromPrompt.push({
      field: 'Evidence shown',
      choice: 'Totals and ranking',
      sourceDetail: 'Requested totals in prompt',
    });
  } else {
    evidenceMode = 'totals_and_ranking';
    assumed.push({
      field: 'Evidence shown',
      choice: 'Full ranking with totals',
      reason: 'Output format was not specified, so the analyst shows the full table so you can check the math.',
    });
  }

  const plainEnglishPlan = needsClarification
    ? `Clarification needed before running: your prompt ("${trimmed}") did not specify an unambiguous metric.`
    : `Calculate ${DATA_METRIC_META[metric as ResolvedDataMetric].label.toLowerCase()} grouped by ${grouping}, sorted ${sortDirection === 'desc' ? 'highest first' : 'lowest first'}, showing ${evidenceMode.replace(/_/g, ' ')}.`;

  return {
    metric,
    grouping,
    sortDirection,
    evidenceMode,
    needsClarification,
    clarificationQuestion,
    plainEnglishPlan,
    fromPrompt,
    assumed,
    explicitUiOverride: null,
  };
}

/**
 * Generates a concrete, factual 1-sentence comparison ONLY when the two stored attempts support it.
 */
export function describeDataAttemptComparison(
  before: DataAttempt,
  after: DataAttempt
): string | null {
  if (!before.execution && !after.execution) {
    return 'Neither attempt ran a calculation yet because both needed metric clarification.';
  }
  if (!before.execution && after.execution) {
    return `Attempt #${before.attemptNumber} asked for clarification before calculating. Attempt #${after.attemptNumber} ${DATA_METRIC_META[after.execution.metricUsed].shortAction} and ranked ${after.execution.winner.label} first (${after.execution.winner.formattedValue}).`;
  }
  if (before.execution && !after.execution) {
    return `Attempt #${before.attemptNumber} ranked ${before.execution.winner.label} first (${before.execution.winner.formattedValue}), while Attempt #${after.attemptNumber} became ambiguous and asked for clarification.`;
  }

  const execA = before.execution!;
  const execB = after.execution!;

  if (
    execA.metricUsed === execB.metricUsed &&
    execA.grouping === execB.grouping &&
    execA.sortDirection === execB.sortDirection
  ) {
    return `Both Attempt #${before.attemptNumber} and Attempt #${after.attemptNumber} used ${execA.metricLabel.toLowerCase()} by ${execA.grouping} and ranked ${execA.winner.label} first (${execA.winner.formattedValue}).`;
  }

  return `Your earlier prompt ${DATA_METRIC_META[execA.metricUsed].shortAction} and ranked ${execA.winner.label} first (${execA.winner.formattedValue}). Your revision ${DATA_METRIC_META[execB.metricUsed].shortAction} and ranked ${execB.winner.label} first (${execB.winner.formattedValue}).`;
}

function formatEntryNetDetail(entry: DataRankedEntry): string {
  const parts = entry.itemBreakdown ?? [];
  if (parts.length > 1) {
    const itemEquations = parts
      .map(
        (p) =>
          `${p.item} (${p.unitsSold} − ${p.unitsRefunded}) × ${formatRupees(p.unitPrice)} = ${formatRupees(p.netRevenue)}`
      )
      .join(' + ');
    return `${entry.label}: ${itemEquations} → ${formatRupees(entry.netRevenue)} net`;
  }
  if (parts.length === 1) {
    const p = parts[0];
    return `${entry.label}: ${p.item} (${p.unitsSold} − ${p.unitsRefunded}) × ${formatRupees(p.unitPrice)} = ${formatRupees(p.netRevenue)} net (sold ${p.unitsSold}, refunded ${p.unitsRefunded}, gross ${formatRupees(p.grossRevenue)})`;
  }
  return `${entry.label}: ${entry.unitsSold} sold, ${entry.unitsRefunded} refunded, gross ${formatRupees(entry.grossRevenue)}, net ${formatRupees(entry.netRevenue)}`;
}

export interface DataCalculationExplanation {
  observation: string;
  details: string[];
}

/**
 * Derives a concise, data-backed explanation strictly from calculated execution rows.
 * Never hardcodes totals, so changing the dataset updates every figure automatically.
 */
export function buildWinnerExplanation(
  execution: DataExecutionResult,
  previousExecution?: DataExecutionResult | null
): DataCalculationExplanation {
  const winner = execution.winner;
  const runnerUp = execution.rows[1];
  const details = execution.rows.map((row) => formatEntryNetDetail(row));

  // Highlight multi-item contributions dynamically (e.g., Robotics Sensor kit + Robot badge)
  const winnerBreakdown = winner.itemBreakdown ?? [];
  const multiItemClause =
    winnerBreakdown.length > 1
      ? ` (${winnerBreakdown.map((b) => `${formatRupees(b.netRevenue)} from ${b.item.toLowerCase()}s`).join(' + ')})`
      : '';

  if (
    previousExecution &&
    previousExecution.winner.label !== winner.label
  ) {
    const prevWinner = previousExecution.winner;
    const prevWinnerNow = execution.rows.find((r) => r.label === prevWinner.label);
    const prevMetricLower = previousExecution.metricLabel.toLowerCase();
    const currMetricLower = execution.metricLabel.toLowerCase();

    const prevNowSnippet = prevWinnerNow
      ? ` — while ${prevWinner.label} drops to #${prevWinnerNow.rank} (${prevWinnerNow.formattedValue})`
      : '';

    return {
      observation: `${prevWinner.label} won before on ${prevMetricLower} (${prevWinner.formattedValue}), while ${winner.label} wins now on ${currMetricLower} (${winner.formattedValue}${execution.metricUsed === 'net_revenue' ? multiItemClause : ''})${prevNowSnippet}.`,
      details,
    };
  }

  if (execution.metricUsed === 'units_sold' || execution.metricUsed === 'net_units') {
    const netLeader = [...execution.rows].sort((a, b) => b.netRevenue - a.netRevenue)[0];
    return {
      observation: `${winner.label} leads on ${execution.metricLabel.toLowerCase()} (${winner.formattedValue}), but counting units ignores item price and refunds — by net revenue after refunds, ${winner.label} kept ${formatRupees(winner.netRevenue)}${netLeader && netLeader.label !== winner.label ? ` while ${netLeader.label} kept ${formatRupees(netLeader.netRevenue)}` : ''}.`,
      details,
    };
  }

  if (execution.metricUsed === 'gross_revenue') {
    return {
      observation: `${winner.label} leads on gross revenue (${winner.formattedValue}) because ${winner.unitsRefunded} refunded unit${winner.unitsRefunded === 1 ? '' : 's'} (${formatRupees(winner.refundAmount)}) have not been subtracted; after refunds, ${winner.label} kept ${formatRupees(winner.netRevenue)}.`,
      details,
    };
  }

  if (execution.metricUsed === 'net_revenue' && execution.grouping === 'stall') {
    return {
      observation: `${winner.label} kept the most net revenue at ${winner.formattedValue}${multiItemClause}${runnerUp ? `, ahead of ${runnerUp.label} (${runnerUp.formattedValue})` : ''}.`,
      details,
    };
  }

  return {
    observation: `${winner.label} ranked #1 on ${execution.metricLabel.toLowerCase()} (${winner.formattedValue}).`,
    details,
  };
}

export function buildComparisonEvidence(
  before: DataAttempt,
  after: DataAttempt
): DataCalculationExplanation | null {
  if (!before.execution || !after.execution) return null;
  return buildWinnerExplanation(after.execution, before.execution);
}

