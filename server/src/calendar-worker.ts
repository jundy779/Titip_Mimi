// Worker pembaca kalender. Berjalan di thread terpisah dengan batas memori dan waktu (lihat parseIsolated di
// calendars.ts): kalender yang terlalu besar atau rumit hanya menghentikan worker ini, server tetap melayani.
// Isi kalender dan hasilnya tidak pernah ditulis ke log.
import { parentPort, workerData } from 'node:worker_threads';
import { readFeed } from './ical-reader';

const { source, tz, now } = workerData as { source: string; tz: string; now: number };
let result: ReturnType<typeof readFeed> = null;
try { result = readFeed(source, tz, now); } catch { result = null; }
parentPort?.postMessage(result);
