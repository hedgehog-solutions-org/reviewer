export enum RowControl {
  SignIn = 'sign-in',
  SignOut = 'sign-out',
  Remove = 'remove',
  ConfirmRemove = 'confirm-remove',
  Keep = 'keep',
}

export interface FocusRequest {
  readonly address: string | null;
  readonly control: RowControl | null;
  readonly tick: number;
}

export const NO_FOCUS: FocusRequest = { address: null, control: null, tick: 0 };
