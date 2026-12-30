import { Controller, Get, HttpCode, HttpStatus, UseGuards } from '@nestjs/common';
import { OWNER_LIMIT } from './visitor-limits.js';
import { OwnerGuard } from './owner.guard.js';

@Controller('owner')
export class OwnerController {
  /** Answers 204 when the password is right. */
  @Get()
  @OWNER_LIMIT
  @UseGuards(OwnerGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  check(): void {}
}
