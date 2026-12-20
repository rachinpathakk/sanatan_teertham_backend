import { SetMetadata } from '@nestjs/common';

import {
  RESPONSE_MESSAGE_KEY,
  SKIP_RESPONSE_WRAP_KEY,
} from '../constants/app.constants';

/** Sets the `message` of the standard success envelope for this route. */
export const ResponseMessage = (message: string): MethodDecorator =>
  SetMetadata(RESPONSE_MESSAGE_KEY, message);

/**
 * Sends the handler's return value as-is, without the success envelope. Use for
 * file downloads, streams, webhooks with a fixed contract, and similar routes.
 * (StreamableFile responses are never wrapped, even without this decorator.)
 */
export const SkipResponseWrap = (): MethodDecorator & ClassDecorator =>
  SetMetadata(SKIP_RESPONSE_WRAP_KEY, true);
