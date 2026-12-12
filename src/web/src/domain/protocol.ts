const VERSION = /^1\.(\d+)$/;

// WHY: a repository of 1.0, or one whose version is not known, has no rules page and no messages.
const speaksRules = (protocol: string | null): boolean => {
  const found = protocol === null ? null : VERSION.exec(protocol);

  return found !== null && Number(found[1]) >= 1;
};

export default speaksRules;
