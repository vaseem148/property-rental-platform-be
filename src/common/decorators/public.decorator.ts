import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/** Marks a route as reachable without a token. A valid token, if sent, is still read. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
