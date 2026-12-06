import { z } from 'zod';
import Enums from '@domain/enums';
import type { Refusal } from '@typings/app';
import { RefusalCode, SignInNeed } from '@domain/sync';
import MalformedAnswer from './malformed-answer';
import refusalSchema from './refusal-schema';

export enum HttpStatus {
  Ok = 200,
  Conflict = 409,
  Unprocessable = 422,
}

export interface RawAnswer {
  readonly status: number;
  readonly payload: unknown;
}

export class Answer<T> {
  private constructor(
    readonly status: number,
    private readonly payload: unknown,
  ) {}

  static parse<T>(raw: RawAnswer, schema: z.ZodType<T>): Answer<T> {
    const ok = Enums.parse(HttpStatus, raw.status) === HttpStatus.Ok;

    if (raw.payload === null && ok) {
      throw new MalformedAnswer(raw.status);
    }

    if (raw.payload === null) {
      return new Answer<T>(raw.status, null);
    }

    const fits = ok ? schema : refusalSchema;
    const parsed = fits.safeParse(raw.payload);

    if (!parsed.success) {
      throw new MalformedAnswer(raw.status);
    }

    return new Answer<T>(raw.status, parsed.data);
  }

  get ok(): boolean {
    return Enums.parse(HttpStatus, this.status) === HttpStatus.Ok && this.payload !== null;
  }

  get conflict(): boolean {
    return Enums.parse(HttpStatus, this.status) === HttpStatus.Conflict;
  }

  get data(): T {
    if (!this.ok) {
      throw new Error(`no answer: ${this.status}`);
    }

    return this.payload as T;
  }

  get refusal(): Refusal | null {
    return this.ok || this.payload === null ? null : this.payload as Refusal;
  }

  get code(): RefusalCode | undefined {
    return Enums.parse(RefusalCode, this.refusal?.code);
  }

  get need(): SignInNeed | undefined {
    return Enums.parse(SignInNeed, this.refusal?.need);
  }
}
