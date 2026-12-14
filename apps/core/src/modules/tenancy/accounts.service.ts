import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { AuthIdentity } from '@friday/adapter-kit';
import type { SessionDto, SignInBody, SignUpBody } from '@friday/contracts';
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import type { z } from 'zod';
import { APP_CONFIG, AppConfig } from '../../platform/config.js';
import { PrismaService } from '../../platform/prisma.service.js';
import { TenancyService } from './tenancy.service.js';

const scryptAsync = promisify(scrypt) as (
  password: string,
  salt: Buffer,
  keylen: number,
  options: { N: number; r: number; p: number; maxmem: number },
) => Promise<Buffer>;

const KDF = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;
const TOKEN_PREFIX = 'fa1';

/** scrypt$N$r$p$salt$hash, so the cost can be raised later without breaking old hashes. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, KEY_LENGTH, KDF);
  return [
    'scrypt',
    KDF.N,
    KDF.r,
    KDF.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64url');
  const key = await scryptAsync(password, Buffer.from(salt, 'base64url'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: KDF.maxmem,
  });
  return timingSafeEqual(key, expected);
}

interface SessionClaims {
  sub: string;
  org: string;
  orgName: string;
  name: string;
  exp: number;
}

/** Signed session tokens: fa1.<claims>.<hmac>. Stateless; they end when they expire. */
export class SessionTokens {
  constructor(private readonly secret: string) {}

  sign(claims: SessionClaims): string {
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    return `${TOKEN_PREFIX}.${body}.${this.#mac(body)}`;
  }

  verify(token: string, now = Date.now()): SessionClaims | null {
    const [prefix, body, mac] = token.split('.');
    if (prefix !== TOKEN_PREFIX || !body || !mac) return null;
    const expected = Buffer.from(this.#mac(body));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const claims = JSON.parse(Buffer.from(body, 'base64url').toString()) as SessionClaims;
      return typeof claims.exp === 'number' && claims.exp * 1000 > now ? claims : null;
    } catch {
      return null;
    }
  }

  #mac(body: string): string {
    return createHmac('sha256', this.secret).update(`${TOKEN_PREFIX}.${body}`).digest('base64url');
  }
}

/** Email and password accounts. Each account owns one business; its first sign-up creates it. */
@Injectable()
export class AccountsService {
  readonly #log = new Logger('Accounts');
  readonly #tokens: SessionTokens;
  /** Failed sign-ins per email, to slow down password guessing. */
  readonly #failures = new Map<string, { count: number; until: number }>();
  /** Compared against when the email is unknown, so timing doesn't reveal which emails exist. */
  readonly #decoy = hashPassword(randomBytes(12).toString('hex'));

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
  ) {
    let secret = config.AUTH_SECRET;
    if (!secret) {
      secret = randomBytes(32).toString('hex');
      this.#log.warn('AUTH_SECRET is not set: sessions end when the server restarts.');
    }
    this.#tokens = new SessionTokens(secret);
  }

  async signUp(body: z.output<typeof SignUpBody>): Promise<SessionDto> {
    const existing = await this.prisma.db.account.findUnique({ where: { email: body.email } });
    if (existing)
      throw new ConflictException('An account with this email already exists. Sign in instead.');
    const id = crypto.randomUUID();
    const account = await this.prisma.db.account.create({
      data: {
        email: body.email,
        passwordHash: await hashPassword(body.password),
        name: body.name,
        authUserId: `acct-${id}`,
        authOrgId: `org-${crypto.randomUUID()}`,
        businessName: body.businessName,
      },
    });
    // Creates the business and makes this person its owner.
    await this.tenancy.resolve(this.#identity(account));
    return this.#session(account);
  }

  async signIn(body: z.output<typeof SignInBody>): Promise<SessionDto> {
    const failed = this.#failures.get(body.email);
    if (failed && failed.until > Date.now()) {
      throw new HttpException(
        'Too many tries. Wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const account = await this.prisma.db.account.findUnique({ where: { email: body.email } });
    const ok = await checkPassword(body.password, account?.passwordHash ?? (await this.#decoy));
    if (!account || !ok) {
      const count = (failed?.count ?? 0) + 1;
      this.#failures.set(body.email, { count, until: count >= 5 ? Date.now() + 60_000 : 0 });
      throw new UnauthorizedException('Wrong email or password.');
    }
    this.#failures.delete(body.email);
    return this.#session(account);
  }

  /** A fresh session for a valid one, while the account still exists. */
  async refresh(token: string | null): Promise<SessionDto> {
    const claims = token ? this.#tokens.verify(token) : null;
    const account = claims
      ? await this.prisma.db.account.findUnique({ where: { authUserId: claims.sub } })
      : null;
    if (!account) throw new UnauthorizedException('Sign in again.');
    return this.#session(account);
  }

  /** The identity in a session token, or null if it isn't one of ours or has expired. */
  verify(token: string): AuthIdentity | null {
    const claims = this.#tokens.verify(token);
    if (!claims) return null;
    return { userId: claims.sub, orgId: claims.org, orgName: claims.orgName, name: claims.name };
  }

  #identity(a: {
    authUserId: string;
    authOrgId: string;
    businessName: string;
    name: string;
  }): AuthIdentity {
    return {
      userId: a.authUserId,
      orgId: a.authOrgId,
      orgName: a.businessName,
      orgRole: 'owner',
      name: a.name,
    };
  }

  #session(a: {
    authUserId: string;
    authOrgId: string;
    businessName: string;
    name: string;
  }): SessionDto {
    const exp = Math.floor(Date.now() / 1000) + this.config.AUTH_SESSION_DAYS * 86_400;
    const token = this.#tokens.sign({
      sub: a.authUserId,
      org: a.authOrgId,
      orgName: a.businessName,
      name: a.name,
      exp,
    });
    return { token, expiresAt: new Date(exp * 1000).toISOString() };
  }
}
