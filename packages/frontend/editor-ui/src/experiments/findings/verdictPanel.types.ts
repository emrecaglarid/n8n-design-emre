/**
 * AI Trust prototype: the props contract of the docked reject panel.
 *
 * One panel serves two hosts — the workflow canvas (outputs anchored to nodes,
 * provenance available) and the agent preview stage (one reply anchored to a
 * turn, no nodes). Everything host-specific comes in through these types, so
 * the panel itself imports no workflow or agent store; it reads only the
 * variants store for the annotation/localization axes.
 */
import type { Finding } from '@/experiments/findings/findings';
import type { ProvenanceResult } from '@/experiments/outputProvenance/outputProvenance';
import type { OutputVerdict } from '@/experiments/simulatedOutputPreview/simulatedOutputPreview.store';

export type VerdictPanelOutputKind = 'slack' | 'email' | 'chat';

/** Where a judged output sits: a canvas node, or a turn in a conversation */
export type VerdictPanelAnchor =
	| { kind: 'node'; nodeName: string }
	| { kind: 'turn'; index: number; request: string };

export interface VerdictPanelOutput {
	id: string;
	/** Tab label: "Slack", "Gmail", or the agent's display name */
	title: string;
	kind: VerdictPanelOutputKind;
	/** For NodeIcon; the agent host omits it and gets a generic icon */
	nodeType?: string;
	text: string;
	meta?: { channel?: string; to?: string; from?: string; subject?: string };
	anchor: VerdictPanelAnchor;
}

/** What the host could find out about where a span came from */
export interface ProvenanceTrace {
	result: ProvenanceResult;
	/** Field-level detail for the traced card, when the host can supply it */
	field?: { nodeName: string; fieldName: string; expression?: string };
	/** Ranked rows for the guessed card: node plus best-guess field */
	candidates?: Array<{ nodeName: string; fieldName?: string }>;
}

export interface ProvenanceHighlight {
	nodeName: string;
	/** Pill text on the canvas node ("due_date"), or the rank number as text */
	label: string;
	rank?: number;
	certain: boolean;
}

/** The host's side of localization: trace a span, and show where it points */
export interface VerdictPanelProvenance {
	trace(span: string, anchor: VerdictPanelAnchor): ProvenanceTrace;
	/** Called with the nodes to highlight, or null when the scope is cleared */
	onHighlight?(nodes: ProvenanceHighlight[] | null): void;
}

export interface ReasonChip {
	label: string;
	/** Deterministic rewrite applied to the output; chips without one only tag the reason */
	rewrite?: (text: string) => string;
}

export interface VerdictPanelSave {
	outputId: string;
	verdict: OutputVerdict;
	reason: string;
	correction?: string;
	findings: Finding[];
	/** Which chips were tapped, in order — not the intermediate rewrites */
	chipsTapped: string[];
}

export type VerdictPanelPhase = 'editing' | 'saved';

export interface VerdictPanelLadder {
	/** "You and N others gave similar feedback" */
	similarCount: number;
	canTryPastRuns: boolean;
}

export interface VerdictPanelProps {
	outputs: VerdictPanelOutput[];
	activeId: string;
	theme?: 'light' | 'dark';
	/** Defaults to "Fix the response or select part of it to troubleshoot" */
	title?: string;
	chips?: ReasonChip[];
	notePlaceholder?: string;
	/** Absent → no cause step; every finding gets cause { kind: 'model', certain: true } */
	provenance?: VerdictPanelProvenance;
	phase: VerdictPanelPhase;
	/** Shown in the saved phase, when the host has something to offer */
	ladder?: VerdictPanelLadder;
}

export interface VerdictPanelEmits {
	'update:activeId': [id: string];
	save: [details: VerdictPanelSave];
	cancel: [];
	'fix-node': [nodeName: string];
	'try-on-past-runs': [outputId: string];
	'add-note': [outputId: string];
}

export const DEFAULT_VERDICT_PANEL_TITLE = 'Fix the response or select part of it to troubleshoot';
export const SAVED_VERDICT_PANEL_TITLE = 'Saved';
