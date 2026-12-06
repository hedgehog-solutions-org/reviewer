class NoAnswer extends Error {
  constructor(readonly path: string, cause: unknown) {
    super(`no answer: ${path}`, { cause });
  }
}

export default NoAnswer;
