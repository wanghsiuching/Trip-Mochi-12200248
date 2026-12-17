import { describe, expect, it } from 'vitest';
import { decideSignupStatus, resolveSignupProvider } from './signupPolicy';

describe('decideSignupStatus', () => {
  const combinations: Array<{
    autoApproveGoogle: boolean;
    autoApproveEmail: boolean;
    provider: string;
    expected: 'active' | 'pending';
  }> = [
    // Both false
    { autoApproveGoogle: false, autoApproveEmail: false, provider: 'google', expected: 'pending' },
    { autoApproveGoogle: false, autoApproveEmail: false, provider: 'password', expected: 'pending' },
    { autoApproveGoogle: false, autoApproveEmail: false, provider: 'other', expected: 'pending' },
    // Google true, Email false
    { autoApproveGoogle: true, autoApproveEmail: false, provider: 'google', expected: 'active' },
    { autoApproveGoogle: true, autoApproveEmail: false, provider: 'password', expected: 'pending' },
    { autoApproveGoogle: true, autoApproveEmail: false, provider: 'other', expected: 'pending' },
    // Google false, Email true
    { autoApproveGoogle: false, autoApproveEmail: true, provider: 'google', expected: 'pending' },
    { autoApproveGoogle: false, autoApproveEmail: true, provider: 'password', expected: 'active' },
    { autoApproveGoogle: false, autoApproveEmail: true, provider: 'other', expected: 'pending' },
    // Both true
    { autoApproveGoogle: true, autoApproveEmail: true, provider: 'google', expected: 'active' },
    { autoApproveGoogle: true, autoApproveEmail: true, provider: 'password', expected: 'active' },
    { autoApproveGoogle: true, autoApproveEmail: true, provider: 'other', expected: 'pending' },
    // Edge providers
    { autoApproveGoogle: true, autoApproveEmail: true, provider: 'anonymous', expected: 'pending' },
    { autoApproveGoogle: true, autoApproveEmail: true, provider: '', expected: 'pending' },
  ];

  it.each(combinations)(
    'returns $expected for google=$autoApproveGoogle, email=$autoApproveEmail, provider=$provider',
    ({ autoApproveGoogle, autoApproveEmail, provider, expected }) => {
      expect(
        decideSignupStatus({ autoApproveGoogle, autoApproveEmail, provider })
      ).toBe(expected);
    }
  );
});

describe('resolveSignupProvider', () => {
  it('identifies google, password, and other/anonymous providers safely', () => {
    expect(
      resolveSignupProvider({
        isAnonymous: false,
        providerData: [{ providerId: 'google.com' }],
      })
    ).toBe('google');

    expect(
      resolveSignupProvider({
        isAnonymous: false,
        providerData: [{ providerId: 'password' }],
      })
    ).toBe('password');

    expect(
      resolveSignupProvider({
        isAnonymous: true,
        providerData: [{ providerId: 'google.com' }],
      })
    ).toBe('other');

    expect(
      resolveSignupProvider({
        isAnonymous: false,
        providerData: [{ providerId: 'phone' }],
      })
    ).toBe('other');

    expect(
      resolveSignupProvider({
        isAnonymous: false,
        providerData: [],
      })
    ).toBe('other');
  });
});
