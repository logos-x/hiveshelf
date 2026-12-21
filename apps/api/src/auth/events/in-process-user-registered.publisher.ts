import { Inject, Injectable } from '@nestjs/common';
import {
  USER_REGISTERED_EVENT,
  USER_REGISTERED_HANDLERS,
  UserRegisteredEvent,
  type UserRegisteredHandler,
  type UserRegisteredPublisher,
} from './user-registered.event.ts';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

@Injectable()
export class InProcessUserRegisteredPublisher implements UserRegisteredPublisher {
  constructor(
    @Inject(USER_REGISTERED_HANDLERS)
    private readonly handlers: readonly UserRegisteredHandler[],
    @InjectPinoLogger(InProcessUserRegisteredPublisher.name)
    private readonly logger: PinoLogger,
  ) {}

  publish(event: UserRegisteredEvent): void {
    const snapshot: UserRegisteredEvent = Object.freeze({
      type: USER_REGISTERED_EVENT,
      payload: Object.freeze({
        userId: event.payload.userId,
        locale: event.payload.locale,
      }),
    });

    for (const handler of this.handlers) {
      void Promise.resolve()
        .then(() => handler.handle(snapshot))
        .catch(() => {
          this.logger.error(
            {
              code: 'USER_REGISTERED_HANDLER_FAILED',
              userId: snapshot.payload.userId,
              handler: handler.name,
            },
            'User registered handler failed',
          );
        });
    }
  }
}
