import type { Language } from '@hiveshelf/shared';

export const USER_REGISTERED_EVENT = 'user.registered' as const;

export type UserRegisteredEvent = Readonly<{
  type: typeof USER_REGISTERED_EVENT;
  payload: Readonly<{
    userId: string;
    locale: Language;
  }>;
}>;

export const USER_REGISTERED_PUBLISHER = Symbol('USER_REGISTERED_PUBLISHER');

export interface UserRegisteredPublisher {
  /**
   * Only call after transaction creating user + READER has been commited
   *
   * Dispatch in progress, not guaranteed sustainable delivery.
   * Don't wait for the email handler to complete.
   * Implementation must catch sync/async errors of each handler
   */
  publish(event: UserRegisteredEvent): void;
}

export interface UserRegisteredHandler {
  /** Fixed name declared by the code, used to identify the error handler. */
  readonly name: string;

  /**
   * The Handler must handle receiving the same event again without creating
   * unintended business impacts.
   *
   * Retry/resend and retry service data
   * Dispatcher currently does not retry automatically.
   */
  handle(event: UserRegisteredEvent): Promise<void>;
}

export const USER_REGISTERED_HANDLERS = Symbol('USER_REGISTERED_HANDLERS');
