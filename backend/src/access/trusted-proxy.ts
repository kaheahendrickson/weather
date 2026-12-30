import { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';
import { readAccessSettings } from './access-settings.js';
import { sameSecret } from './same-secret.js';

const SECRET_HEADER = 'x-origin-secret';

/**
 * Refuses requests that didn't come through the proxy, and takes the visitor's address from
 * it, which the rate limits need. Does nothing unless the proxy is configured.
 */
export function trustedProxy() {
  const { originSecret, visitorIpHeader } = readAccessSettings();
  return (request: Request, response: Response, next: NextFunction) => {
    if (originSecret && !sameSecret(request.get(SECRET_HEADER) ?? '', originSecret)) {
      response.status(403).json({ statusCode: 403, error: 'Forbidden', message: 'Forbidden' });
      return;
    }
    const address = visitorIpHeader && request.get(visitorIpHeader)?.trim();
    if (address && isIP(address)) Object.defineProperty(request, 'ip', { value: address });
    next();
  };
}
