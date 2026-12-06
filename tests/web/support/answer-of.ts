import { z } from 'zod';
import { Answer } from '@api/answer';

const answerOf = <T = object>(status: number, payload: unknown): Answer<T> => (
  Answer.parse<T>({ status, payload }, z.custom<T>(() => true))
);

export default answerOf;
