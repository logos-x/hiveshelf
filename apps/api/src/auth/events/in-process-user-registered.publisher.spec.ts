import { describe, expect, it, vi } from 'vitest';
import type { PinoLogger } from 'nestjs-pino';
import { InProcessUserRegisteredPublisher } from './in-process-user-registered.publisher.ts';
import {
  USER_REGISTERED_EVENT,
  type UserRegisteredEvent,
  type UserRegisteredHandler,
} from './user-registered.event.ts';

describe('InProcessUserRegisteredPublisher', () => {
  const event: UserRegisteredEvent = {
    type: USER_REGISTERED_EVENT,
    payload: {
      userId: 'test-user-id',
      locale: 'vi',
    },
  };

  function setup(handlers: readonly UserRegisteredHandler[]) {
    const logger = { error: vi.fn() };
    const publisher = new InProcessUserRegisteredPublisher(
      handlers,
      logger as unknown as PinoLogger,
    );

    return { publisher, logger };
  }

  it('accepts publishing with no handlers', () => {
    const { publisher, logger } = setup([]);

    expect(() => publisher.publish(event)).not.toThrow();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('returns without waiting for handler completion', async () => {
    let complete!: () => void;

    const pending = new Promise<void>((resolve) => {
      complete = resolve;
    });

    const handle = vi
      .fn<UserRegisteredHandler['handle']>()
      .mockReturnValue(pending);
    const { publisher } = setup([{ name: 'pending-handler', handle }]);

    expect(publisher.publish(event)).toBeUndefined();

    await vi.waitFor(() => {
      expect(handle).toHaveBeenCalledWith(event);
    });

    complete();
    await pending;

    const delivered = handle.mock.calls[0]?.[0];
    expect(Object.isFrozen(delivered)).toBe(true);
    expect(Object.isFrozen(delivered?.payload)).toBe(true);
  });

  it.each(['sync', 'async'] as const)(
    'isolates %s handler failures and logs safe fields only',
    async (failureMode) => {
      const secretMarker = 'SECRET_FROM_HANDLER_ERROR';

      const failingHandle = vi.fn((): Promise<void> => {
        const error = new Error(secretMarker);

        if (failureMode === 'sync') {
          throw error;
        }

        return Promise.reject(error);
      });

      const healthyHandle = vi
        .fn<UserRegisteredHandler['handle']>()
        .mockResolvedValue(undefined);

      const { publisher, logger } = setup([
        { name: 'failing-handler', handle: failingHandle },
        { name: 'healthy-handler', handle: healthyHandle },
      ]);

      expect(() => publisher.publish(event)).not.toThrow();

      await vi.waitFor(() => {
        expect(healthyHandle).toHaveBeenCalledWith(event);
        expect(logger.error).toHaveBeenCalledExactlyOnceWith(
          {
            code: 'USER_REGISTERED_HANDLER_FAILED',
            userId: event.payload.userId,
            handler: 'failing-handler',
          },
          'User registered handler failed',
        );
      });

      expect(JSON.stringify(logger.error.mock.calls)).not.toContain(
        secretMarker,
      );
      expect(failingHandle).toHaveBeenCalledTimes(1);
    },
  );
});
