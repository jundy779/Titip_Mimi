// Semua konfigurasi dari environment. Nilai rahasia tidak pernah ditulis ke log.
const list = (v?: string) => (v || '').split(',').map(s => s.trim()).filter(Boolean);

export interface Config {
  port: number;
  databasePath: string;
  googleClientIds: string[];
  allowedEmails: string[];
  allowedOrigins: string[];
  staticDir: string | null;
  cookieSecure: boolean;
  sessionDays: number;
  telegram: {
    token: string;            // dari @BotFather, rahasia
    username: string;         // nama bot tanpa @, untuk tautan t.me
    webhookSecret: string;    // dicocokkan dengan header X-Telegram-Bot-Api-Secret-Token
    mode: 'webhook' | 'polling' | 'off';
    publicUrl: string;        // alamat HTTPS server, untuk setWebhook
    reminderEveryMs: number;
  };
  backup: {
    folder: string;           // kosong = <folder database>/backup
    keep: number;
    hourWib: number;
    passphrase: string;       // rahasia; tanpa ini salinan tidak dikirim keluar server
    telegramChatId: number | null; // kosong = obrolan Telegram milik pemasang bot
    enabled: boolean;
  };
  push: {
    vapidPublicKey: string;   // kosong = dibuat sekali dan disimpan di database
    vapidPrivateKey: string;  // rahasia
    subject: string;          // kontak untuk layanan push: mailto: atau https:
    everyMs: number;
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  return {
    port: Number(env.PORT) || 3000,
    databasePath: env.DATABASE_PATH || 'data/mimi.sqlite',
    googleClientIds: list(env.GOOGLE_CLIENT_ID),
    allowedEmails: list(env.ALLOWED_EMAILS).map(e => e.toLowerCase()),
    allowedOrigins: list(env.ALLOWED_ORIGINS),
    staticDir: env.STATIC_DIR === '' ? null : env.STATIC_DIR || '../dist',
    cookieSecure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : production,
    sessionDays: Number(env.SESSION_DAYS) || 30,
    telegram: {
      token: env.TELEGRAM_BOT_TOKEN || '',
      username: (env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, ''),
      webhookSecret: env.TELEGRAM_WEBHOOK_SECRET || '',
      // TELEGRAM_MODE yang diisi selalu dipakai. Bila kosong: webhook hanya kalau PUBLIC_URL https,
      // karena tanpa alamat https setWebhook gagal dan bot diam tanpa kabar.
      mode: env.TELEGRAM_MODE === 'polling' ? 'polling' : env.TELEGRAM_MODE === 'webhook' || /^https:/.test(env.PUBLIC_URL || '') ? 'webhook' : 'polling',
      publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
      reminderEveryMs: Number(env.REMINDER_EVERY_MS) || 30000,
    },
    backup: {
      folder: env.BACKUP_DIR || '',
      keep: Math.max(1, Number(env.BACKUP_KEEP) || 7),
      hourWib: Number.isInteger(Number(env.BACKUP_HOUR)) && env.BACKUP_HOUR !== '' && env.BACKUP_HOUR !== undefined ? Math.min(23, Math.max(0, Number(env.BACKUP_HOUR))) : 3,
      passphrase: env.BACKUP_PASSPHRASE || '',
      telegramChatId: /^-?\d+$/.test(env.BACKUP_TELEGRAM_CHAT_ID || '') ? Number(env.BACKUP_TELEGRAM_CHAT_ID) : null,
      enabled: env.BACKUP !== 'off',
    },
    push: {
      vapidPublicKey: env.VAPID_PUBLIC_KEY || '',
      vapidPrivateKey: env.VAPID_PRIVATE_KEY || '',
      subject: env.VAPID_SUBJECT || (/^https:/.test(env.PUBLIC_URL || '') ? (env.PUBLIC_URL || '').replace(/\/$/, '') : 'mailto:mimi@example.com'),
      everyMs: Number(env.REMINDER_EVERY_MS) || 30000,
    },
  };
}

export const CONFIG = Symbol('CONFIG');
