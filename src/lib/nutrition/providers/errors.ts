/** Thrown by a provider that exists in the code but has no data source configured yet (e.g. ExternalProvider). */
export class NotConfiguredError extends Error {
  readonly code = "NOT_CONFIGURED" as const;

  constructor(public readonly providerId: string) {
    super(`Food provider "${providerId}" is not configured`);
    this.name = "NotConfiguredError";
  }
}

export const isNotConfigured = (e: unknown): e is NotConfiguredError => e instanceof NotConfiguredError;
