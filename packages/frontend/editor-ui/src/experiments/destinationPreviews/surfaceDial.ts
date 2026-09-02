/**
 * AI Trust prototype: shared vocabulary for the combined surface·destination
 * control. The surface is which chrome renders an output; the notch is how
 * real the destination is.
 */
export type PreviewSurface = 'slack' | 'email' | 'chat';
export type DestinationNotch = 'simulated' | 'draft' | 'live';

/**
 * Where an output goes: nowhere (preview), a defused test destination, or the
 * real channel. Live is a notch, so the go-live moment exists — picking it
 * asks one stakes question first (see LiveSwitchDialog).
 */
export type PreviewDestination =
	| { kind: 'preview' }
	| { kind: 'test'; channel: string; private?: boolean; dm?: boolean }
	| { kind: 'live'; channel: string };

export interface TestChannelOption {
	channel: string;
	private?: boolean;
	/** "DM yourself" — the improvised move people already make */
	dm?: boolean;
	recommended?: boolean;
}

export interface LiveChannelOption {
	channel: string;
	/** Locked until the stakes question is answered */
	locked?: boolean;
}

/** What the dropdown offers; mock data lives in destinations.store.ts */
export interface DestinationCatalogue {
	test: TestChannelOption[];
	live: LiveChannelOption[];
}

export function destinationNotch(destination: PreviewDestination): DestinationNotch {
	if (destination.kind === 'preview') return 'simulated';
	return destination.kind === 'test' ? 'draft' : 'live';
}

export function destinationLabel(destination: PreviewDestination): string {
	if (destination.kind === 'preview') return 'Preview here';
	if (destination.kind === 'test' && destination.dm) return 'DM yourself';
	return `${destination.kind === 'test' && destination.private ? '🔒' : '#'}${destination.channel}`;
}
