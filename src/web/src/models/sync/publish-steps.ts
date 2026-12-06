export enum PublishStep {
  Details = 'details',
  Choose = 'choose',
  Checking = 'checking',
  Confirm = 'confirm',
  Duplicates = 'duplicates',
  Unknown = 'unknown',
  UnknownUnlisted = 'unknown-unlisted',
  Closed = 'closed',
}

export enum PublishOutcome {
  Saved = 'saved',
  Unchanged = 'unchanged',
  Cancelled = 'cancelled',
  Chosen = 'chosen',
  Found = 'found',
  NotFound = 'not-found',
  Refused = 'refused',
  Unknown = 'unknown',
  UnknownUnlisted = 'unknown-unlisted',
  Published = 'published',
}

class PublishSteps {
  static readonly first = PublishStep.Details;

  constructor(private readonly repositories: number) {}

  next(step: PublishStep, outcome: PublishOutcome): PublishStep {
    if (outcome === PublishOutcome.Cancelled || outcome === PublishOutcome.Published) {
      return PublishStep.Closed;
    }

    if (outcome === PublishOutcome.Unknown) {
      return PublishStep.Unknown;
    }

    if (outcome === PublishOutcome.UnknownUnlisted) {
      return PublishStep.UnknownUnlisted;
    }

    if (step === PublishStep.Details
      && (outcome === PublishOutcome.Saved || outcome === PublishOutcome.Unchanged)) {
      return this.repositories > 1 ? PublishStep.Choose : PublishStep.Checking;
    }

    if (step === PublishStep.Choose && outcome === PublishOutcome.Chosen) {
      return PublishStep.Checking;
    }

    if (step === PublishStep.Checking) {
      return outcome === PublishOutcome.Found ? PublishStep.Duplicates : PublishStep.Confirm;
    }

    return step;
  }
}

export default PublishSteps;
