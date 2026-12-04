import type { AgentTwinReportRow } from '@n8n/api-types';
import type { BadgeVariant, IconName } from '@n8n/design-system';
import type { BaseTextKey } from '@n8n/i18n';

/** What the improvement did to one session. */
export type TwinOutcome = 'fixed' | 'notFixed' | 'worse' | 'unchanged';

export const twinRowOutcome = (row: AgentTwinReportRow): TwinOutcome => {
	if (row.kind === 'flagged') return row.fixed ? 'fixed' : 'notFixed';
	return row.worse ? 'worse' : 'unchanged';
};

/** The order of the session bar and of the legend. */
export const TWIN_OUTCOME_ORDER: TwinOutcome[] = ['fixed', 'notFixed', 'worse', 'unchanged'];

/** The groups of the session bar: improved, then not improved or worse, then unchanged. */
export const TWIN_OUTCOME_GROUPS: TwinOutcome[][] = [
	['fixed'],
	['notFixed', 'worse'],
	['unchanged'],
];

/** Groups the sessions by outcome, improved first. Keeps the order inside each group. */
export const orderTwinRows = (rows: AgentTwinReportRow[]) =>
	TWIN_OUTCOME_ORDER.flatMap((outcome) => rows.filter((row) => twinRowOutcome(row) === outcome));

export const TWIN_OUTCOME_ICONS: Record<TwinOutcome, IconName> = {
	fixed: 'check',
	notFixed: 'x',
	worse: 'x',
	unchanged: 'minus',
};

export const TWIN_OUTCOME_STATUS_KEYS: Record<TwinOutcome, BaseTextKey> = {
	fixed: 'agents.builder.twin.outcome.fixed',
	notFixed: 'agents.builder.twin.outcome.notFixed',
	worse: 'agents.builder.twin.outcome.worse',
	unchanged: 'agents.builder.twin.outcome.unchanged',
};

export const TWIN_OUTCOME_LEGEND_KEYS: Record<TwinOutcome, BaseTextKey> = {
	fixed: 'agents.builder.twin.legend.fixed',
	notFixed: 'agents.builder.twin.legend.notFixed',
	worse: 'agents.builder.twin.legend.worse',
	unchanged: 'agents.builder.twin.legend.unchanged',
};

export const TWIN_OUTCOME_BADGE_VARIANTS: Record<TwinOutcome, BadgeVariant> = {
	fixed: 'success',
	notFixed: 'danger',
	worse: 'danger',
	unchanged: 'subtle',
};
