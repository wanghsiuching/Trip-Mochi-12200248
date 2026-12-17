export type SignupDecision = 'active' | 'pending';
export type SignupProvider = 'google' | 'password' | 'other';

export interface DecideSignupStatusInput {
  autoApproveGoogle: boolean;
  autoApproveEmail: boolean;
  provider: string;
}

export function decideSignupStatus({
  autoApproveGoogle,
  autoApproveEmail,
  provider,
}: DecideSignupStatusInput): SignupDecision {
  if (provider === 'google') {
    return autoApproveGoogle === true ? 'active' : 'pending';
  }
  if (provider === 'password') {
    return autoApproveEmail === true ? 'active' : 'pending';
  }
  return 'pending';
}

export function resolveSignupProvider(user: {
  isAnonymous?: boolean;
  providerData?: ReadonlyArray<{ providerId?: string | null } | null> | null;
}): SignupProvider {
  if (!user || user.isAnonymous) {
    return 'other';
  }
  if (user.providerData?.some((p) => p?.providerId === 'google.com')) {
    return 'google';
  }
  if (user.providerData?.some((p) => p?.providerId === 'password')) {
    return 'password';
  }
  return 'other';
}
