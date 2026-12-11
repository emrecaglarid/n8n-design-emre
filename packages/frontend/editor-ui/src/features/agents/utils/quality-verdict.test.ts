import { describe, expect, it } from 'vitest';

import { costShareKey } from './quality-verdict';

describe('costShareKey', () => {
	it('names a round share, and leaves others to a percent', () => {
		expect(costShareKey(0.0815, 0.0153)).toBe('fifth');
		expect(costShareKey(0.045, 0.015)).toBe('third');
		expect(costShareKey(0.1, 0.09)).toBeNull();
	});
});
