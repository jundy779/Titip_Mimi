import { AlmanakController } from './holiday-source';
import { VaultController } from './vault';
import { RecoveryController, VersionController } from './recovery';
import { RoomController } from './room';
import 'reflect-metadata';
import { Module, DynamicModule, INestApplication, NestMiddleware, Injectable, MiddlewareConsumer, ForbiddenException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { CONFIG, Config } from './config';
import { DB, Db } from './db';
import { GOOGLE_VERIFIER, GoogleVerifier } from './google';
import { AppLogins } from './app-login';
import { AppLoginController } from './app-login.controller';
import { Sessions } from './sessions';
import { AuthController, AuthGuard } from './auth';
import { Items, ItemsController } from './items';
import { Partner, PartnerController } from './partner';
import { Devices } from './devices';
import { DevicesController } from './devices.controller';
import { Journal, JournalController } from './journal';
import { Calendars, CalendarsController, LumaController } from './calendars';
import { Push, PushController, PushSender, PUSH_SENDER, webPushSender } from './push';
import { TELEGRAM_API, TelegramApi } from './telegram/api';
import { ApiFactory, TELEGRAM_FACTORY, TelegramRuntime } from './telegram/runtime';
import { TelegramService } from './telegram/service';
import { TelegramBot } from './telegram/bot';
import { Reminders } from './telegram/reminders';
import { MediaController, TelegramController } from './telegram/controller';

// Perubahan lewat cookie wajib membawa header X-Mimi agar form dari situs lain tidak bisa memalsukannya.
@Injectable()
class CsrfMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction) {
    const unsafe = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    // Webhook Telegram tidak memakai cookie; keasliannya dicek lewat secret token di controller.
    if (req.originalUrl.split('?')[0] === '/v1/telegram/webhook') return next();
    if (unsafe && !req.headers.authorization && req.headers['x-mimi'] !== '1') {
      throw new ForbiddenException({ code: 'missing_header', message: 'Permintaan ditolak.' });
    }
    next();
  }
}

export function appModule(config: Config, db: Db, google: GoogleVerifier, telegram: TelegramApi | null = null, factory: ApiFactory | null = null, push: PushSender = webPushSender): DynamicModule {
  @Module({})
  class Root {
    configure(consumer: MiddlewareConsumer) { consumer.apply(CsrfMiddleware).forRoutes('*'); }
  }
  return {
    module: Root,
    controllers: [AlmanakController, VaultController, VersionController, RecoveryController, RoomController, AuthController, AppLoginController, ItemsController, TelegramController, MediaController, PartnerController, PushController, DevicesController, JournalController, CalendarsController, LumaController],
    providers: [
      { provide: CONFIG, useValue: config },
      { provide: DB, useValue: db },
      { provide: GOOGLE_VERIFIER, useValue: google },
      { provide: TELEGRAM_API, useValue: telegram },
      { provide: TELEGRAM_FACTORY, useValue: factory },
      { provide: PUSH_SENDER, useValue: push },
      Sessions, AppLogins, Items, AuthGuard, TelegramRuntime, TelegramBot, Reminders, TelegramService, Partner, Push, Devices, Journal, Calendars,
    ],
  };
}

export async function createApp(config: Config, db: Db, google: GoogleVerifier, log = true, telegram: TelegramApi | null = null, factory: ApiFactory | null = null, push: PushSender = webPushSender): Promise<INestApplication> {
  const app = await NestFactory.create(appModule(config, db, google, telegram, factory, push), { logger: log ? ['error', 'warn'] : false, bodyParser: false });
  const server = app.getHttpAdapter().getInstance() as express.Express;
  server.set('trust proxy', 1);
  server.disable('x-powered-by');
  // Unggahan lampiran: isi file mentah, hanya di jalur ini. Batas sama dengan yang bisa dibuka lagi.
  app.use('/v1/media/upload', express.raw({ type: () => true, limit: '20mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    if (req.path.startsWith('/v1/')) res.setHeader('Cache-Control', 'no-store');
    if (/^\/brankas(?:\.html|\.js|\.css|-crypto\.mjs)?$/.test(req.path)) {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('X-Frame-Options','DENY');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'");
    }
    if (log) {
      const start = Date.now();
      // Hanya metode, jalur, status, dan durasi. Tanpa isi permintaan, email, atau token.
      res.on('finish', () => { if (req.path.startsWith('/v1/')) console.log(JSON.stringify({ m: req.method, p: req.path, s: res.statusCode, ms: Date.now() - start })); });
    }
    next();
  });
  app.enableCors({
    origin: (origin: string | undefined, cb: (err: Error | null, allow?: boolean) => void) => cb(null, !origin || config.allowedOrigins.includes(origin)),
    credentials: false,
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Mimi', 'X-Mimi-Client', 'X-File-Name', 'X-Caption'],
    methods: ['GET', 'POST', 'OPTIONS'],
  });
  if (config.staticDir) {
    const dir = resolve(config.staticDir);
    // Client ID Google diisi saat halaman dikirim, jadi web yang sudah jadi (dist/) tidak perlu
    // dibangun ulang di server hanya untuk memasukkan ID. ID dibatasi ke karakter aman.
    const index = join(dir, 'index.html');
    const clientId = config.googleClientIds.find(id => /^[\w.-]{1,200}$/.test(id)) || '';
    if (clientId && existsSync(index)) {
      const html = readFileSync(index, 'utf8').replace(/<meta name="mimi-google"[^>]*>/, `<meta name="mimi-google" content="${clientId}">`);
      server.get(['/', '/index.html'], (_req, res) => { res.type('html').set('Cache-Control', 'no-cache').send(html); });
    }
    // Halaman masuk untuk aplikasi HP juga butuh client ID yang sama.
    const hp = join(dir, 'masuk-hp', 'index.html');
    if (clientId && existsSync(hp)) {
      const html = readFileSync(hp, 'utf8').replace(/<meta name="mimi-google"[^>]*>/, `<meta name="mimi-google" content="${clientId}">`);
      server.get(['/masuk-hp', '/masuk-hp/', '/masuk-hp/index.html'], (_req, res) => { res.type('html').set('Cache-Control', 'no-cache').send(html); });
    }
    if (existsSync(dir)) app.use(express.static(dir, { extensions: ['html'], maxAge: '1h' }));
  }
  return app;
}
