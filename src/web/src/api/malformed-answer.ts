export default class MalformedAnswer extends Error {
  constructor(readonly status: number) {
    super(`malformed answer: ${status}`);
  }
}
