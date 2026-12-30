import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { readAccessSettings } from './access-settings.js';
import { sameSecret } from './same-secret.js';

/** Lets a request through only with `Authorization: Bearer <the password, URL-encoded>`. */
@Injectable()
export class OwnerGuard implements CanActivate {
  private readonly password = readAccessSettings().ownerPassword;

  canActivate(context: ExecutionContext): boolean {
    if (!this.password) {
      throw new ForbiddenException('Owner sign-in is off. Set OWNER_PASSWORD on the server.');
    }
    const header = context.switchToHttp().getRequest<Request>().get('authorization') ?? '';
    // Encoded, because headers can't carry every character a password can have.
    if (!sameSecret(header, `Bearer ${encodeURIComponent(this.password)}`)) {
      throw new UnauthorizedException('That password isn’t right.');
    }
    return true;
  }
}
