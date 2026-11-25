import { AuthPort } from '@friday/adapter-kit';
import type { MemberRole } from '@friday/contracts';
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Ports } from '../../platform/adapters.js';
import type { TenantContext } from '../../platform/tenant-context.js';
import type { MemberRecord, TenantRecord } from './tenancy.repository.js';
import type { TenancyService } from './tenancy.service.js';

export interface Principal {
  tenant: TenantRecord;
  member: MemberRecord;
}

const ROLES = 'friday:roles';
/** Limits a route to some member roles. */
export const Roles = (...roles: MemberRole[]) => SetMetadata(ROLES, roles);

export function bearerFrom(header: string | undefined, query?: unknown): string | null {
  if (header?.startsWith('Bearer ')) return header.slice(7).trim() || null;
  return typeof query === 'string' && query.length > 0 ? query : null;
}

/** Verifies the bearer token through AuthPort and sets the tenant context for the request. */
@Injectable()
export class AuthService {
  constructor(
    private readonly ports: Ports,
    private readonly tenancy: TenancyService,
  ) {}

  async authenticate(token: string | null): Promise<Principal | null> {
    if (!token) return null;
    const auth = await this.ports.get(AuthPort);
    const identity = await auth.verify(token);
    return identity ? this.tenancy.resolve(identity) : null;
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly tenant: TenantContext,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; principal?: Principal }>();
    const principal = await this.auth.authenticate(bearerFrom(req.headers.authorization));
    if (!principal) throw new UnauthorizedException();
    const roles = this.reflector.getAllAndOverride<MemberRole[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles && !roles.includes(principal.member.role)) throw new ForbiddenException();
    req.principal = principal;
    this.tenant.enter({ tenantId: principal.tenant.id, memberId: principal.member.id });
    return true;
  }
}

export const CurrentPrincipal = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): Principal =>
    ctx.switchToHttp().getRequest<{ principal: Principal }>().principal,
);
