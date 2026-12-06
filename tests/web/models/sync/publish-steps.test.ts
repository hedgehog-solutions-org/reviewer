import { describe, expect, it } from 'vitest';

import PublishSteps, { PublishOutcome, PublishStep } from '@models/sync/publish-steps';

const one = new PublishSteps(1);
const two = new PublishSteps(2);

describe('publish-steps', () => {
  it('publishing starts with the book\'s details', () => {
    expect(PublishSteps.first).toBe(PublishStep.Details);
  });

  it('the details saved, or with nothing to save, go on to the duplicate check', () => {
    expect(one.next(PublishStep.Details, PublishOutcome.Saved)).toBe(PublishStep.Checking);
    expect(one.next(PublishStep.Details, PublishOutcome.Unchanged)).toBe(PublishStep.Checking);
  });

  it('with several repositories the details go on to the choice of one first', () => {
    expect(two.next(PublishStep.Details, PublishOutcome.Saved)).toBe(PublishStep.Choose);
    expect(two.next(PublishStep.Details, PublishOutcome.Unchanged)).toBe(PublishStep.Choose);
    expect(two.next(PublishStep.Choose, PublishOutcome.Chosen)).toBe(PublishStep.Checking);
  });

  it('the details cancelled end it', () => {
    expect(one.next(PublishStep.Details, PublishOutcome.Cancelled)).toBe(PublishStep.Closed);
    expect(two.next(PublishStep.Details, PublishOutcome.Cancelled)).toBe(PublishStep.Closed);
  });

  it('a duplicate check that finds books shows them', () => {
    expect(one.next(PublishStep.Checking, PublishOutcome.Found)).toBe(PublishStep.Duplicates);
  });

  it('a duplicate check that finds none asks to confirm', () => {
    expect(one.next(PublishStep.Checking, PublishOutcome.NotFound)).toBe(PublishStep.Confirm);
  });

  it('a duplicate check that is refused goes on to confirm', () => {
    expect(one.next(PublishStep.Checking, PublishOutcome.Refused)).toBe(PublishStep.Confirm);
  });

  it('an earlier attempt whose outcome is not known is settled first', () => {
    [PublishStep.Confirm, PublishStep.Duplicates, PublishStep.UnknownUnlisted].forEach((step) => {
      expect(one.next(step, PublishOutcome.Unknown)).toBe(PublishStep.Unknown);
      expect(one.next(step, PublishOutcome.UnknownUnlisted)).toBe(PublishStep.UnknownUnlisted);
    });
  });

  it('a refusal keeps the step; a publication or a cancel ends it', () => {
    [PublishStep.Confirm, PublishStep.Duplicates, PublishStep.Unknown].forEach((step) => {
      expect(one.next(step, PublishOutcome.Refused)).toBe(step);
      expect(one.next(step, PublishOutcome.Published)).toBe(PublishStep.Closed);
      expect(one.next(step, PublishOutcome.Cancelled)).toBe(PublishStep.Closed);
    });
  });

  it('an earlier attempt to a repository no longer in the list leaves only publishing anyway', () => {
    const step = PublishStep.UnknownUnlisted;
    expect(one.next(step, PublishOutcome.Refused)).toBe(step);
    expect(one.next(step, PublishOutcome.Published)).toBe(PublishStep.Closed);
    expect(one.next(step, PublishOutcome.Cancelled)).toBe(PublishStep.Closed);
  });
});
