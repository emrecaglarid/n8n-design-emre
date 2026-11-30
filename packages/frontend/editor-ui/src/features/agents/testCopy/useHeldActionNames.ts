import type { AgentTestChange } from '@n8n/api-types';
import { useI18n } from '@n8n/i18n';

function channelLabel(channel: string): string {
	return channel.startsWith('#') || channel.length === 0 ? channel : `#${channel}`;
}

function hostOf(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

/**
 * The words for a held action, shared by the run dialog and the rows in the
 * thread, so both name an action the same way.
 */
export function useHeldActionNames() {
	const i18n = useI18n();

	/** What happens, in a few words, for example "Send email". It never wraps. */
	function actionTitle(change: AgentTestChange): string {
		switch (change.kind) {
			case 'email':
				return i18n.baseText('agents.testCopy.apply.action.email');
			case 'message':
				return i18n.baseText(
					change.message?.inThread
						? 'agents.testCopy.apply.action.reply'
						: 'agents.testCopy.apply.action.message',
				);
			case 'row':
				return i18n.baseText('agents.testCopy.apply.action.row');
			case 'record':
				return change.record
					? i18n.baseText('agents.testCopy.apply.action.record', {
							interpolate: { object: change.record.object.toLowerCase() },
						})
					: i18n.baseText('agents.testCopy.apply.action.other');
			default:
				return i18n.baseText('agents.testCopy.apply.action.other');
		}
	}

	/** The target and detail, for example "maja.k@mail.test, Update on order #1006". */
	function actionDetail(change: AgentTestChange): string {
		if (change.kind === 'email' && change.email) {
			return [change.email.to.join(', '), change.email.subject].filter(Boolean).join(', ');
		}
		if (change.kind === 'message' && change.message) return channelLabel(change.message.channel);
		if (change.kind === 'row' && change.row) return change.row.sheet;
		if (change.kind === 'record' && change.record) return change.record.label;
		if (change.other) return hostOf(change.other.url);
		return change.title;
	}

	/** What the agent would do, on one line, for example "Would send an email to maja.k@mail.test". */
	function actionName(change: AgentTestChange, options: { alsoPost?: boolean } = {}): string {
		if (change.kind === 'email' && change.email) {
			return i18n.baseText('agents.testCopy.held.email', {
				interpolate: { target: change.email.to.join(', ') },
			});
		}
		if (change.kind === 'message' && change.message) {
			return i18n.baseText(
				change.message.inThread
					? 'agents.testCopy.held.reply'
					: options.alsoPost
						? 'agents.testCopy.held.messageAlso'
						: 'agents.testCopy.held.message',
				{ interpolate: { target: channelLabel(change.message.channel) } },
			);
		}
		if (change.kind === 'row' && change.row) {
			return i18n.baseText('agents.testCopy.held.row', {
				interpolate: { target: change.row.sheet },
			});
		}
		if (change.kind === 'record' && change.record) {
			return i18n.baseText('agents.testCopy.held.record', {
				interpolate: { app: change.app, object: change.record.object.toLowerCase() },
			});
		}
		if (change.other) {
			return i18n.baseText('agents.testCopy.held.other', {
				interpolate: { target: hostOf(change.other.url) },
			});
		}
		return actionTitle(change);
	}

	return { actionTitle, actionDetail, actionName };
}
