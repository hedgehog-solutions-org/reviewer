import type { SignInRequest } from '@typings/repository';

export enum SignInStep {
  Email = 'email',
  Code = 'code',
}

export enum SignInField {
  Email = 'email',
  Code = 'code',
  Name = 'name',
  Rules = 'rules',
}

export enum Complaint {
  NameMissing = 'signInNameMissing',
  RulesMissing = 'signInRulesMissing',
}

export interface Typed {
  readonly email: string;
  readonly code: string;
  readonly name: string;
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

// WHY: a first sign-in is the one a repository asks a name for.
export const checkSignIn = (typed: Typed, first: boolean): Problem | null => {
  if (!typed.code.trim()) {
    return { field: SignInField.Code, complaint: null };
  }

  if (first && !typed.name.trim()) {
    return { field: SignInField.Name, complaint: Complaint.NameMissing };
  }

  // WHY: signing in is agreeing to the rules; only a first sign-in says so with a tick.
  if (first && !typed.rules) {
    return { field: SignInField.Rules, complaint: Complaint.RulesMissing };
  }

  return null;
};

export const signInRequest = (address: string, typed: Typed, first: boolean): SignInRequest => ({
  repository: address,
  email: typed.email.trim(),
  code: typed.code.trim(),
  ...(first ? { name: typed.name.trim() } : {}),
  rules: true,
});
