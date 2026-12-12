import type { SignInStep, FocusRequest } from '@models/sign-in-model';
import type { RepositoryRef } from '@typings/repository';

export interface SignInForm {
  readonly repository: RepositoryRef;
  readonly showAddress: boolean;
  readonly hasRules: boolean;
  readonly step: SignInStep;
  readonly busy: boolean;
  readonly submitting: boolean;
  readonly error: string;
  readonly email: string;
  readonly code: string;
  readonly name: string;
  readonly consent: boolean;
  readonly rules: boolean;
  readonly asksName: boolean;
  readonly asksConsent: boolean;
  readonly focus: FocusRequest;
  setEmail(value: string): void;
  setCode(value: string): void;
  setName(value: string): void;
  setConsent(value: boolean): void;
  setRules(value: boolean): void;
  openRules(): void;
  submit(): void;
  sendCode(): void;
  otherAddress(): void;
  cancel(): void;
}
