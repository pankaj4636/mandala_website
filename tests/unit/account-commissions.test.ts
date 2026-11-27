import { describe, expect, it } from 'vitest';
import { balancePaise, describeCommission } from '@/lib/account-commissions';

describe('account commissions', () => {
  it('words each status, with a safe fallback', () => {
    expect(describeCommission('quoted').label).toBe('Quote sent');
    expect(describeCommission('declined').label).toBe('Could not take this on');
    expect(describeCommission('mystery').label).toBe('Received');
  });
  it('balance is the quote until the advance is paid', () => {
    expect(balancePaise({ status: 'new', quote_paise: null, advance_paise: null })).toBeNull();
    expect(balancePaise({ status: 'quoted', quote_paise: 1000000, advance_paise: 400000 })).toBe(1000000);
    expect(balancePaise({ status: 'advance_paid', quote_paise: 1000000, advance_paise: 400000 })).toBe(
      600000,
    );
    expect(balancePaise({ status: 'completed', quote_paise: 100, advance_paise: 500 })).toBe(0);
  });
});
