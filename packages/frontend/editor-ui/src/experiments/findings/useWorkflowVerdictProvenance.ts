import { injectWorkflowDocumentStore } from '@/app/stores/workflowDocument.store';
import { useOutputProvenance } from '@/experiments/outputProvenance/useOutputProvenance';
import { useSetupPanelStore } from '@/features/setupPanel/setupPanel.store';
import { canvasEventBus } from '@/features/workflows/canvas/canvas.eventBus';

import { useNodeTraceStore } from './nodeTrace.store';
import type {
	ProvenanceHighlight,
	ProvenanceTrace,
	VerdictPanelAnchor,
	VerdictPanelProvenance,
} from './verdictPanel.types';

/**
 * AI Trust prototype: the workflow canvas's side of localization. The panel
 * asks where a span came from; this answers from the run data, then points the
 * canvas at it — dimming everything else, badging the traced node and panning
 * so it is in view.
 */
export function useWorkflowVerdictProvenance(): VerdictPanelProvenance {
	const workflowDocumentStore = injectWorkflowDocumentStore();
	const provenance = useOutputProvenance();
	const setupPanelStore = useSetupPanelStore();
	const nodeTrace = useNodeTraceStore();

	function trace(span: string, anchor: VerdictPanelAnchor): ProvenanceTrace {
		if (anchor.kind !== 'node') return { result: { kind: 'unknown' } };
		const result = provenance.trace(span, anchor.nodeName);

		if (result.kind === 'passed-through') {
			const located = provenance.locateField(result.nodeName, span);
			return {
				result,
				field: located.fieldName
					? {
							nodeName: result.nodeName,
							fieldName: located.fieldName,
							expression: located.expression,
						}
					: undefined,
			};
		}

		if (result.kind === 'candidates') {
			return {
				result,
				candidates: result.nodeNames.map((nodeName) => ({
					nodeName,
					fieldName: provenance.locateField(nodeName, span, { loose: true }).fieldName,
				})),
			};
		}

		return { result };
	}

	function onHighlight(nodes: ProvenanceHighlight[] | null) {
		if (!nodes || nodes.length === 0) {
			setupPanelStore.clearHighlightedNodes();
			nodeTrace.clear();
			return;
		}
		const doc = workflowDocumentStore.value;
		const ids = nodes
			.map((node) => doc?.getNodeByName(node.nodeName)?.id)
			.filter((id): id is string => typeof id === 'string');
		setupPanelStore.setHighlightedNodes(ids);
		nodeTrace.setFromHighlights(nodes);
		if (ids.length > 0) canvasEventBus.emit('nodes:select', { ids, panIntoView: true });
	}

	return { trace, onHighlight };
}
