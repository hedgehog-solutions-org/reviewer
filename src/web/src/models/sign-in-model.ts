import type { SignInRequest } from '@typings/repository';

export enum SignInStep {
  Email = 'email',
  Code = 'code',
}

export enum SignInField {
  Email = 'email',
  Code = 'code',
  Name = 'name',
  Consent = 'consent',
  Rules = 'rules',
}

export enum Complaint {
  NameMissing = 'signInNameMissing',
  ConsentMissing = 'signInConsentMissing',
  RulesMissing = 'signInRulesMissing',
}

export interface Typed {
  readonly email: string;
  readonly code: string;
  readonly name: string;
  readonly consent: boolean;
  readonly rules: boolean;
}

export interface Asks {
  readonly name: boolean;
  readonly consent: boolean;
  readonly rules: boolean;
}

export interface Problem {
  readonly field: SignInField;
  readonly complaint: Complaint | null;
}

export interface FocusRequest {
  readonly field: SignInField;
  readonly tick: number;
}

export const checkSignIn = (typed: Typed, asks: Asks): Problem | null => {
  if (!typed.code.trim()) {
    return { field: SignInField.Code, complaint: null };
  }

  if (asks.rules && !typed.rules) {
    return { field: SignInField.Rules, complaint: Complaint.RulesMissing };
  }

  if (asks.name && !typed.name.trim()) {
    return { field: SignInField.Name, complaint: Complaint.NameMissing };
  }

  if (asks.consent && !typed.consent) {
    return { field: SignInField.Consent, complaint: Complaint.ConsentMissing };
  }

  return null;
};

export const signInRequest = (address: string, typed: Typed, asks: Asks): SignInRequest => ({
  repository: address,
  email: typed.email.trim(),
  code: typed.code.trim(),
  ...(asks.name ? { name: typed.name.trim() } : {}),
  ...(asks.consent ? { consent: true } : {}),
  ...(asks.rules ? { rules: true } : {}),
});
