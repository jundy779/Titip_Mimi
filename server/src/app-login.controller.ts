import { BadRequestException, Body, Controller, Get, GoneException, HttpCode, Inject, Param, Post, Req, ServiceUnavailableException } from '@nestjs/common';
import type { Request } from 'express';
import { AppLogins } from './app-login';
import { identifyGoogle, limiter, metaOf, tooMany } from './auth';
import { Devices } from './devices';
import { CONFIG, Config } from './config';
import { GOOGLE_VERIFIER, GoogleVerifier } from './google';
import { Sessions } from './sessions';
import { TelegramBot } from './telegram/bot';

const gone = (message = 'Permintaan masuk ini sudah kedaluwarsa. Mulai lagi dari aplikasi, ya.') => new GoneException({ code: 'login_gone', message });

// Masuk dari aplikasi HP dengan Google (halaman web) atau Telegram (tombol di bot).
// Alurnya di app-login.ts; kontrak di docs/api/README.md.
@Controller('v1/auth/app-login')
export class AppLoginController {
  constructor(private logins: AppLogins, private sessions: Sessions, private bot: TelegramBot, @Inject(GOOGLE_VERIFIER) private google: GoogleVerifier, @Inject(CONFIG) private config: Config, private devices: Devices) {}
  private limited = limiter();

  @Post()
  @HttpCode(200)
  start(@Body() body: { method?: unknown }, @Req() req: Request) {
    if (this.limited('app:' + (req.ip || 'unknown'))) throw tooMany();
    const method = body?.method;
    if (method !== 'google' && method !== 'telegram') throw new BadRequestException({ code: 'bad_method', message: 'Pilih masuk dengan Google atau Telegram.' });
    if (method === 'google' && !this.config.googleClientIds.length) throw new ServiceUnavailableException({ code: 'login_disabled', message: 'Login Google belum diaktifkan di server.' });
    if (method === 'telegram' && !this.bot.enabled) throw new ServiceUnavailableException({ code: 'telegram_off', message: 'Bot Telegram Mimi belum aktif di server.' });
    const started = this.logins.start(method);
    const url = method === 'telegram' ? this.bot.loginUrl(started.id) : `/masuk-hp/#${started.id}`;
    return { ...started, method, url };
  }

  @Get(':id')
  peek(@Param('id') id: string) {
    const info = this.logins.peek(id);
    if (!info) throw gone();
    return info;
  }

  @Post('google')
  @HttpCode(200)
  async approveGoogle(@Body() body: { id?: unknown; credential?: unknown }, @Req() req: Request) {
    if (this.limited(req.ip || 'unknown')) throw tooMany();
    if (!this.logins.peek(body?.id)) throw gone();
    const user = await identifyGoogle(body?.credential, this.google, this.config, this.sessions);
    if (!this.logins.approve(body?.id, user.id, 'google')) throw gone('Permintaan masuk ini sudah dipakai atau kedaluwarsa. Mulai lagi dari aplikasi, ya.');
    return { ok: true, name: user.name };
  }

  @Post('poll')
  @HttpCode(200)
  poll(@Body() body: { id?: unknown; secret?: unknown }, @Req() req: Request) {
    // HP bertanya tiap beberapa detik selama 10 menit.
    if (this.limited('poll:' + (req.ip || 'unknown'), 60)) throw tooMany();
    const got = this.logins.take(body?.id, body?.secret);
    if (got.state === 'pending') return { status: 'pending' };
    if (got.state === 'gone') throw gone('Permintaan masuk sudah kedaluwarsa. Coba masuk lagi, ya.');
    const user = this.sessions.user(got.userId);
    if (!user) throw gone('Akun tidak ditemukan. Coba masuk lagi, ya.');
    const { token, expiresAt, loginId } = this.sessions.create(user.id, Date.now(), { method: got.method === 'telegram' ? 'telegram' : 'google-hp', ...metaOf(req) });
    void this.devices.tellNewLogin(user.id, loginId);
    return { status: 'ok', user: { id: user.id, name: user.name, email: user.email }, token, expiresAt };
  }
}
