import type { IDataObject, INodeParameters } from 'n8n-workflow';

import { SET_NODE_TYPE } from '@/app/constants/nodeTypes';
import { injectWorkflowDocumentStore } from '@/app/stores/workflowDocument.store';
import { injectWorkflowExecutionStateStore } from '@/app/stores/workflowExecutionState.store';
import { useVariantsStore } from '@/experiments/variants/variants.store';

import {
	rankCandidates,
	traceValue,
	type NodeOutputText,
	type ProvenanceResult,
} from './outputProvenance';

/** Which field on a node a value came out of, and how that field was set */
export interface LocatedField {
	fieldName?: string;
	/** The parameter that produced the field, when the node's settings say ("={{ $json.x }}") */
	expression?: string;
}

/**
 * AI Trust prototype: reads the last run's node outputs so a value the user
 * pointed at can be traced back to the step that produced it. Same run-data
 * path the previews themselves are built from.
 */
export function useOutputProvenance() {
	const workflowDocumentStore = injectWorkflowDocumentStore();
	const workflowExecutionStateStore = injectWorkflowExecutionStateStore();
	const variants = useVariantsStore();

	function lastRunItems(nodeName: string): IDataObject[] {
		const runData = workflowExecutionStateStore.value?.activeExecution?.data?.resultData.runData;
		const runs = runData?.[nodeName];
		if (!runs?.length) return [];
		return (runs[runs.length - 1]?.data?.main?.[0] ?? []).map((item) => item?.json ?? {});
	}

	/**
	 * The outputs of every step that actually feeds `nodeName`, as text.
	 *
	 * Ancestry matters, not document order: a sibling destination node renders
	 * the same values, so including it would name Gmail as the origin of a date
	 * that Slack also printed. `order` is graph distance inverted, so the step
	 * closest to the output ranks first among carriers.
	 */
	function collectNodeOutputs(nodeName?: string): NodeOutputText[] {
		const doc = workflowDocumentStore.value;
		const exec = workflowExecutionStateStore.value;
		const runData = exec?.activeExecution?.data?.resultData.runData;
		if (!doc || !runData) return [];

		// No node to anchor on: fall back to every step that ran, which is still
		// better than nothing but cannot rule out siblings.
		const ancestors = nodeName
			? doc.getParentNodesByDepth(nodeName, -1)
			: doc.allNodes.map((node, index) => ({ name: node.name, depth: index + 1, indicies: [] }));

		const outputs: NodeOutputText[] = [];
		for (const ancestor of ancestors) {
			if (ancestor.name === nodeName) continue;
			const text = lastRunItems(ancestor.name)
				.map((json) => flattenJson(json))
				.filter(Boolean)
				.join(' ');
			// Depth 1 is the immediate parent, so invert it into "closeness".
			if (text) outputs.push({ nodeName: ancestor.name, text, order: -ancestor.depth });
		}
		return outputs;
	}

	/** Trace one value the way the current variant says to. */
	function trace(value: string, nodeName?: string): ProvenanceResult {
		if (variants.localization === 'off') return { kind: 'unknown' };
		const outputs = collectNodeOutputs(nodeName);
		if (variants.localization === 'ranked') {
			return rankCandidates(value, outputs, variants.rankedCandidateCount);
		}
		return traceValue(value, outputs, {
			rankedCandidateCount: variants.rankedCandidateCount,
		});
	}

	/**
	 * Which field of `nodeName`'s output carries `span`, and the parameter that
	 * set it. Exact containment names the field with certainty; `loose` falls
	 * back to the field sharing the most words, for ranked guesses where nothing
	 * carries the value verbatim.
	 */
	function locateField(
		nodeName: string,
		span: string,
		options: { loose?: boolean } = {},
	): LocatedField {
		const needle = normalise(span);
		if (needle.length < 3) return {};

		const leaves = lastRunItems(nodeName).flatMap((json) => leavesOf(json));
		let fieldName = leaves.find((leaf) => normalise(leaf.value).includes(needle))?.key;

		if (!fieldName && options.loose) {
			const words = needle.split(' ').filter((word) => word.length > 2);
			const scored = leaves
				.map((leaf) => ({
					key: leaf.key,
					score: words.filter((word) => normalise(leaf.value).includes(word)).length,
				}))
				.filter((entry) => entry.score > 0)
				.sort((a, b) => b.score - a.score);
			fieldName = scored[0]?.key;
		}
		if (!fieldName) return {};

		return { fieldName, expression: expressionFor(nodeName, fieldName) };
	}

	/** How the node's own settings produce `fieldName`, when they say so plainly. */
	function expressionFor(nodeName: string, fieldName: string): string | undefined {
		const node = workflowDocumentStore.value?.getNodeByName(nodeName);
		if (!node) return undefined;
		const parameters: INodeParameters = node.parameters;

		if (node.type === SET_NODE_TYPE) {
			const assignments = readAssignments(parameters.assignments);
			const match = assignments.find((assignment) => assignment.name === fieldName);
			if (match) return match.value;
		}

		// Any other node: a string parameter named like the field is the best we can say.
		const direct = parameters[fieldName];
		return typeof direct === 'string' ? direct : undefined;
	}

	/**
	 * Whether a model runs anywhere upstream of this node. Without one, text that
	 * no step carries came from the node's own parameters — saying "the model
	 * wrote it" would be false, and would send someone to edit a prompt that
	 * does not exist.
	 */
	function hasModelUpstream(nodeName?: string): boolean {
		const doc = workflowDocumentStore.value;
		if (!doc || !nodeName) return false;
		const ancestors = doc.getParentNodesByDepth(nodeName, -1).map((entry) => entry.name);
		return doc.allNodes.some(
			(node) =>
				ancestors.includes(node.name) &&
				(node.type.includes('langchain') || node.type.toLowerCase().includes('agent')),
		);
	}

	return { trace, collectNodeOutputs, hasModelUpstream, locateField };
}

/** Loose match: whitespace and case differences shouldn't count as rewriting. */
function normalise(value: string): string {
	return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Values only — keys are n8n's vocabulary, not the output's wording. */
function flattenJson(json: IDataObject): string {
	return leavesOf(json)
		.map((leaf) => leaf.value)
		.join(' ');
}

/** Every primitive in the item, keyed by the leaf name it sits under. */
function leavesOf(json: IDataObject): Array<{ key: string; value: string }> {
	const leaves: Array<{ key: string; value: string }> = [];
	const walk = (value: unknown, key: string, depth: number) => {
		if (depth > 4 || value === null || value === undefined) return;
		if (typeof value === 'object') {
			for (const [nestedKey, nested] of Object.entries(value)) {
				// Array indices are not field names; keep the parent key instead.
				walk(nested, Array.isArray(value) ? key : nestedKey, depth + 1);
			}
			return;
		}
		leaves.push({ key, value: String(value) });
	};
	walk(json, '', 0);
	return leaves;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The Edit Fields node's `assignments.assignments[]`, defensively read. */
function readAssignments(value: unknown): Array<{ name: string; value: string }> {
	if (!isRecord(value)) return [];
	const assignments: unknown = value.assignments;
	if (!Array.isArray(assignments)) return [];
	const result: Array<{ name: string; value: string }> = [];
	for (const entry of assignments) {
		if (!isRecord(entry)) continue;
		const { name, value: assigned } = entry;
		if (typeof name === 'string') result.push({ name, value: String(assigned ?? '') });
	}
	return result;
}
