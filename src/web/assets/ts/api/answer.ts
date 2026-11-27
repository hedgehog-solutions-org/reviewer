// The server's answer to one request: what was asked for, or why not.
import Enums from '../core/enums.js';
import type { Refusal } from './types.js';

export enum HttpStatus {
  Ok = 200,
  Conflict = 409,
}

export class Answer<T> {
  constructor(
    readonly status: number,
    private readonly payload: unknown,
  ) {}

  get ok(): boolean {
    return Enums.parse(HttpStatus, this.status) === HttpStatus.Ok && this.payload !== null;
  }

  get conflict(): boolean {
    return Enums.parse(HttpStatus, this.status) === HttpStatus.Conflict;
  }

  // What was asked for; only after `ok` says there is one.
  get data(): T {
    if (!this.ok) throw new Error(`no answer: ${this.status}`);
    return this.payload as T;
  }

  // Why the request was refused; null when the answer was not JSON.
  get refusal(): Refusal | null {
    return this.ok || this.payload === null ? null : this.payload as Refusal;
  }
}
