import { waitFor } from '@testing-library/preact';

// WHY: a review probe's lines, "record: r1", are the test's own markup with no class of their own.
export const probeReading = (label: string, root: ParentNode = document.body): string | null => {
  const prefix = `${label}: `;

  const line = [...root.querySelectorAll('p')]
    .find((candidate) => candidate.textContent?.startsWith(prefix));

  return line ? (line.textContent ?? '').slice(prefix.length) : null;
};

export const findProbeReading = async (label: string, reading: string) => waitFor(() => {
  const found = probeReading(label);

  if (found !== reading) {
    throw new Error(`The probe reads ${label}: ${found}, not ${reading}`);
  }
});
