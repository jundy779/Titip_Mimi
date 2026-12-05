import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, HttpCode, Inject, Injectable, Post, Req, Res, ServiceUnavailableException, HttpException, HttpStatus, UnauthorizedException, UseGuards, BadRequestException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CONFIG, Config } from './config';
import { GOOGLE_VERIFIER, GoogleVerifier } from './google';
import { Sessions, User } from './sessions';
import { Devices } from './devices';

export const COOKIE = 'mimi_session';

/** Batas percobaan per kunci (biasanya alamat IP) dalam satu menit. */
export function limiter() {
  const attempts = new Map<string, number[]>();
  return (key: string, max = 10, now = Date.now()) => {
    const recent = (attempts.get(key) || []).filter(t => now - t < 60000);
    recent.push(now);
    attempts.set(key, recent);
    if (attempts.size > 5000) attempts.clear();
    return recent.length > max;
  };
}
export const tooMany = () => new HttpException({ code: 'too_many', message: 'Terlalu sering. Tunggu sebentar, ya.' }, HttpStatus.TOO_MANY_REQUESTS);

/** Pemeriksaan Google yang sama untuk web dan untuk masuk dari HP. */
export async function identifyGoogle(credential: unknown, google: GoogleVerifier, config: Config, sessions: Sessions) {
  if (typeof credential !== 'string' || credential.length > 4096) throw new BadRequestException({ code: 'bad_credential', message: 'Data masuk Google tidak valid.' });
  let identity;
  try { identity = await google.verify(credential); }
  catch (error) {
    if (error instanceof Error && /GOOGLE_CLIENT_ID/.test(error.message)) throw new ServiceUnavailableException({ code: 'login_disabled', message: 'Login Google belum diaktifkan di server.' });
    throw new UnauthorizedException({ code: 'google_rejected', message: 'Google belum bisa memastikan akunmu. Coba lagi, ya.' });
  }
  if (!identity.emailVerified) throw new UnauthorizedException({ code: 'email_unverified', message: 'Email Google ini belum terverifikasi.' });
  const email = identity.email.toLowerCase();
  if (config.allowedEmails.length && !config.allowedEmails.includes(email)) {
    throw new ForbiddenException({ code: 'not_invited', message: 'Akun ini belum diundang ke Titip Mimi.' });
  }
  return sessions.upsertUser({ ...identity, email });
}
export type AuthedRequest = Request & { user: User; sessionToken: string; sessionId: string };
/** IP dan User-Agent untuk riwayat masuk. */
export const metaOf = (req: Request) => ({ ip: req.ip, agent: String(req.headers['user-agent'] || '') });

export function tokenOf(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (auth?.startsWith('Bearer ')) return auth.slice(7).trim();
  return (req as Request & { cookies?: Record<string, string> }).cookies?.[COOKIE];
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private sessions: Sessions) {}
  canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = tokenOf(req);
    const found = this.sessions.findSession(token);
    if (!found || !token) throw new UnauthorizedException({ code: 'session_expired', message: 'Sesi berakhir. Masuk lagi, ya.' });
    req.user = found.user;
    req.sessionToken = token;
    req.sessionId = found.sessionId;
    return true;
  }
}

@Controller('v1')
export class AuthController {
  constructor(private sessions: Sessions, @Inject(GOOGLE_VERIFIER) private google: GoogleVerifier, @Inject(CONFIG) private config: Config, private devices: Devices) {}

  // Batas sederhana untuk login: 10 percobaan per menit per alamat.
  private limited = limiter();
  private identify = (credential: unknown) => identifyGoogle(credential, this.google, this.config, this.sessions);

  /** Client ID web untuk aplikasi HP (Masuk dengan Google bawaan Android). Bukan rahasia. */
  @Get('auth/google/client')
  googleClient() {
    return { clientId: this.config.googleClientIds[0] ?? null };
  }

  @Post('auth/google')
  @HttpCode(200)
  async login(@Body() body: { credential?: unknown }, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (this.limited(req.ip || 'unknown')) throw tooMany();
    const user = await this.identify(body?.credential);
    const { token, expiresAt, loginId } = this.sessions.create(user.id, Date.now(), { method: 'google', ...metaOf(req) });
    void this.devices.tellNewLogin(user.id, loginId);
    res.cookie(COOKIE, token, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'lax', path: '/', expires: new Date(expiresAt) });
    // Aplikasi HP dan web di domain lain meminta token agar bisa memakai header Authorization.
    const wantsToken = req.headers['x-mimi-client'] === 'token';
    return { user: { id: user.id, name: user.name, email: user.email }, expiresAt, ...(wantsToken ? { token } : {}) };
  }

  @Post('auth/logout')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    this.sessions.revoke(req.sessionToken);
    res.clearCookie(COOKIE, { path: '/' });
  }

  // Sambungkan aplikasi HP: web yang sudah masuk membuat kode, HP menukarnya jadi token sesi.
  @Post('auth/device-code')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  deviceCode(@Req() req: AuthedRequest) { return this.sessions.createDeviceCode(req.user.id); }

  @Post('auth/device-code/redeem')
  @HttpCode(200)
  redeem(@Body() body: { code?: unknown }, @Req() req: Request) {
    if (this.limited('device:' + (req.ip || 'unknown'))) throw new HttpException({ code: 'too_many', message: 'Terlalu sering. Tunggu sebentar, ya.' }, HttpStatus.TOO_MANY_REQUESTS);
    const got = this.sessions.redeemDeviceCode(body?.code, Date.now(), metaOf(req));
    if (!got) throw new BadRequestException({ code: 'bad_code', message: 'Kodenya salah atau sudah kedaluwarsa. Buat kode baru di Profil web, ya.' });
    const { user, token, expiresAt, loginId } = got;
    void this.devices.tellNewLogin(user.id, loginId);
    return { user: { id: user.id, name: user.name, email: user.email }, token, expiresAt };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() req: AuthedRequest) {
    const { id, name, email, timezone } = req.user;
    return { id, name, email, timezone };
  }
}
