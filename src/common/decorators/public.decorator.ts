import { SetMetadata } from '@nestjs/common';

import { IS_PUBLIC_KEY } from '../constants/app.constants';

/** Opts a route (or a whole controller) out of the global JWT guard. */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);
