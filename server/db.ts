import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '..', '.data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'sr_swachh.db');
const LEGACY_PASSCODES_PATH = path.join(DATA_DIR, 'passcodes.json');

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB binary limit
export const MAX_DATA_URL_LENGTH = 28_000_000; // Covers 20 MB base64-encoded data URLs
const FIRESTORE_INLINE_PHOTO_LIMIT = 450_000;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export function getUploadsDir(): string {
  return UPLOADS_DIR;
}

function detectImageExtensionFromMagicBytes(buf: Buffer): { ext: string; mime: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // GIF: GIF87a or GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { ext: 'gif', mime: 'image/gif' };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function saveMediaDataUrlToDisk(dataUrl: string): {
  url: string;
  sizeBytes: number;
  mimeType: string;
} {
  const trimmed = dataUrl.trim();
  const match = /^data:image\/(?:jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error('Only JPEG, PNG, WebP, or GIF image uploads are supported.');
  }
  const cleanB64 = match[1].replace(/\s+/g, '');
  const padding = cleanB64.endsWith('==') ? 2 : cleanB64.endsWith('=') ? 1 : 0;
  const estimatedBytes = Math.floor((cleanB64.length * 3) / 4) - padding;
  if (estimatedBytes > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 20MB storage limit.');
  }
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    throw new Error('Uploaded image is empty.');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new Error('Image exceeds the 20MB storage limit.');
  }
  const detected = detectImageExtensionFromMagicBytes(buf);
  if (!detected) {
    throw new Error('Invalid image file content. Upload a valid JPEG, PNG, WebP, or GIF image.');
  }
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const targetPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(targetPath, buf);
  return {
    url: `/api/media/${filename}`,
    sizeBytes: buf.length,
    mimeType: detected.mime,
  };
}

export function persistMediaRefDb(raw: string): string {
  const val = (raw || '').trim();
  if (!val) return '';
  if (/^\/api\/media\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(val)) {
    return val;
  }
  if (!val.startsWith('data:image/')) {
    return '';
  }
  if (val.length <= FIRESTORE_INLINE_PHOTO_LIMIT) {
    return val;
  }
  if (val.length > MAX_DATA_URL_LENGTH) {
    return '';
  }
  try {
    return saveMediaDataUrlToDisk(val).url;
  } catch {
    return '';
  }
}

const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA foreign_keys = ON;
  PRAGMA cache_size = -64000;
  PRAGMA mmap_size = 268435456;
  PRAGMA temp_store = MEMORY;
  PRAGMA busy_timeout = 5000;
  PRAGMA auto_vacuum = INCREMENTAL;

  CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS watch_access_logs (
    id TEXT PRIMARY KEY,
    authority_name TEXT NOT NULL,
    designation TEXT NOT NULL,
    verified_mode TEXT NOT NULL,
    started_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS waste_reports (
    id TEXT PRIMARY KEY,
    reporter_uid TEXT NOT NULL,
    reporter_name TEXT NOT NULL,
    zone TEXT NOT NULL,
    block_floor TEXT NOT NULL DEFAULT '',
    is_emergency INTEGER NOT NULL DEFAULT 0,
    capture_meta_json TEXT,
    student_verify_note TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    waste_category TEXT NOT NULL,
    severity TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    photo_data_url TEXT NOT NULL DEFAULT '',
    ai_analysis TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    resolution_note TEXT NOT NULL DEFAULT '',
    resolution_photo_data_url TEXT NOT NULL DEFAULT '',
    verified_by_uid TEXT NOT NULL DEFAULT '',
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bin_stations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    zone TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    categories_json TEXT NOT NULL,
    fill_level INTEGER NOT NULL,
    status TEXT NOT NULL,
    last_emptied_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS compliance_logs (
    id TEXT PRIMARY KEY,
    date_str TEXT NOT NULL,
    wet_kg REAL NOT NULL,
    dry_kg REAL NOT NULL,
    sanitary_kg REAL NOT NULL,
    hazardous_kg REAL NOT NULL,
    composted_on_site_kg REAL NOT NULL,
    compost_yield_kg REAL NOT NULL,
    owc_status TEXT NOT NULL,
    segregation_rate REAL NOT NULL,
    logged_by_uid TEXT NOT NULL,
    logged_by_name TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    verified_for_audit INTEGER NOT NULL DEFAULT 0,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS campus_notifications (
    id TEXT PRIMARY KEY,
    target_role TEXT NOT NULL,
    type TEXT NOT NULL,
    report_id TEXT NOT NULL,
    zone TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    severity TEXT NOT NULL,
    actor_uid TEXT NOT NULL,
    actor_name TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS leaderboard_entries (
    uid TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    student_id TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL,
    green_points INTEGER NOT NULL DEFAULT 0,
    reports_count INTEGER NOT NULL DEFAULT 0,
    verified_count INTEGER NOT NULL DEFAULT 0,
    badges_json TEXT NOT NULL DEFAULT '[]',
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reward_redemptions (
    id TEXT PRIMARY KEY,
    user_uid TEXT NOT NULL,
    user_name TEXT NOT NULL,
    reward_id TEXT NOT NULL,
    reward_title TEXT NOT NULL,
    vendor TEXT NOT NULL,
    points_cost INTEGER NOT NULL,
    voucher_code TEXT NOT NULL,
    status TEXT NOT NULL,
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS campus_users (
    uid TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    student_id TEXT NOT NULL DEFAULT '',
    department TEXT NOT NULL,
    role_type TEXT NOT NULL DEFAULT 'Student',
    year_of_study TEXT NOT NULL DEFAULT '1st Year',
    section TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    residence_type TEXT NOT NULL DEFAULT 'Day Scholar',
    campus_block TEXT NOT NULL DEFAULT 'Main Academic Block & Admin Wing',
    green_points INTEGER NOT NULL DEFAULT 0,
    reports_count INTEGER NOT NULL DEFAULT 0,
    verified_count INTEGER NOT NULL DEFAULT 0,
    completed_modules_json TEXT NOT NULL DEFAULT '[]',
    created_at_ms INTEGER NOT NULL,
    updated_at_ms INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_reports_created ON waste_reports(created_at_ms DESC);
  CREATE INDEX IF NOT EXISTS idx_logs_date ON compliance_logs(date_str DESC);
  CREATE INDEX IF NOT EXISTS idx_notif_role ON campus_notifications(target_role, created_at_ms DESC);
  CREATE INDEX IF NOT EXISTS idx_campus_student_id ON campus_users(student_id);
`);

function ensureCampusUserAuthColumns(): void {
  const cols = db.prepare('PRAGMA table_info(campus_users)').all() as { name: string }[];
  const names = new Set(cols.map((c) => c.name));
  if (!names.has('password_hash')) {
    db.exec(`ALTER TABLE campus_users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''`);
  }
  if (!names.has('auth_provider')) {
    db.exec(`ALTER TABLE campus_users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'student_id'`);
  }
  if (!names.has('google_uid')) {
    db.exec(`ALTER TABLE campus_users ADD COLUMN google_uid TEXT NOT NULL DEFAULT ''`);
  }
  if (!names.has('college_email')) {
    db.exec(`ALTER TABLE campus_users ADD COLUMN college_email TEXT NOT NULL DEFAULT ''`);
  }
  if (!names.has('last_login_ms')) {
    db.exec(`ALTER TABLE campus_users ADD COLUMN last_login_ms INTEGER NOT NULL DEFAULT 0`);
  }
  db.exec(`CREATE INDEX IF NOT EXISTS idx_campus_google_uid ON campus_users(google_uid)`);
  try {
    db.exec(
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_campus_student_id_unique ON campus_users(student_id) WHERE student_id != ''`
    );
  } catch {
    // Skip unique index creation only if pre-existing duplicate rows exist
  }
}

ensureCampusUserAuthColumns();

function normalizeStudentIdDb(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
}

// Migrate any legacy .data/passcodes.json entries into SQLite app_config once
function migrateLegacyPasscodes(): void {
  try {
    if (!fs.existsSync(LEGACY_PASSCODES_PATH)) return;
    const raw = fs.readFileSync(LEGACY_PASSCODES_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { authorityHash?: unknown; staffHash?: unknown };
    const now = new Date().toISOString();
    const insertCfg = db.prepare(
      'INSERT OR IGNORE INTO app_config (key, value, updated_at) VALUES (?, ?, ?)'
    );
    if (typeof parsed.authorityHash === 'string' && parsed.authorityHash) {
      insertCfg.run('authority_passcode_hash', parsed.authorityHash, now);
    }
    if (typeof parsed.staffHash === 'string' && parsed.staffHash) {
      insertCfg.run('staff_passcode_hash', parsed.staffHash, now);
    }
  } catch {
    // Non-fatal
  }
}

// Seed real SCITR Khammam campus bin stations if bin_stations is empty
function seedBaselineBinsIfEmpty(): void {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM bin_stations').get() as { cnt: number };
  if (row && row.cnt > 0) return;

  const now = Date.now();
  const seeds = [
    {
      id: 'bin-academic-quad',
      name: 'Main Academic Block Quadrangle Station',
      zone: 'Main Academic Block & Admin Wing',
      lat: 17.2347,
      lng: 80.0550,
      categories: ['wet', 'dry', 'sanitary', 'hazardous'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-hostel-a',
      name: 'Abdul Kalam Block Labs 4-Stream Bay',
      zone: 'Abdul Kalam Block · Labs & Computer Center',
      lat: 17.2351,
      lng: 80.0545,
      categories: ['wet', 'dry', 'sanitary', 'hazardous'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-central-library',
      name: 'SCITR Central Library & Seminar Station',
      zone: 'SCITR Central Library & Seminar Hall',
      lat: 17.2345,
      lng: 80.0556,
      categories: ['dry', 'sanitary'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-cafeteria-east',
      name: 'SCITR Central Canteen Wet & Dry Hub',
      zone: 'SCITR Central Canteen & Dining Hall',
      lat: 17.2343,
      lng: 80.0553,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-hostel-b',
      name: 'Student Hostel & Mess Station',
      zone: 'Student Hostel & Mess Facility',
      lat: 17.2354,
      lng: 80.0555,
      categories: ['wet', 'dry', 'sanitary'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-sports-ground',
      name: 'Sports Grounds & Courts Bin Station',
      zone: 'SCITR Sports Grounds & Courts',
      lat: 17.2352,
      lng: 80.0540,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-main-gate-bus',
      name: 'Main Gate & Bus Bay Station',
      zone: 'Main Gate, Bus Bay & Parking Zone',
      lat: 17.2341,
      lng: 80.0547,
      categories: ['wet', 'dry'],
      fillLevel: 0,
      status: 'normal',
    },
    {
      id: 'bin-owc-bay',
      name: 'RO Water & Composting Intake Bay',
      zone: 'RO Drinking Water & Composting Bay',
      lat: 17.2344,
      lng: 80.0544,
      categories: ['wet'],
      fillLevel: 0,
      status: 'normal',
    },
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO bin_stations
      (id, name, zone, lat, lng, categories_json, fill_level, status, last_emptied_ms, updated_at_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const b of seeds) {
    stmt.run(
      b.id,
      b.name,
      b.zone,
      b.lat,
      b.lng,
      JSON.stringify(b.categories),
      b.fillLevel,
      b.status,
      now,
      now
    );
  }
}

migrateLegacyPasscodes();
seedBaselineBinsIfEmpty();

export interface DbWatchLogEntry {
  id: string;
  authorityName: string;
  designation: string;
  verifiedMode: 'env' | 'claimed';
  startedAt: string;
}

export function getConfigValue(key: string): string | null {
  const row = db.prepare('SELECT value FROM app_config WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setConfigValue(key: string, value: string): void {
  db.prepare(
    `INSERT INTO app_config (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, new Date().toISOString());
}

export function insertWatchLog(entry: DbWatchLogEntry): void {
  db.prepare(
    `INSERT OR REPLACE INTO watch_access_logs
      (id, authority_name, designation, verified_mode, started_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    entry.id,
    entry.authorityName,
    entry.designation,
    entry.verifiedMode,
    entry.startedAt
  );
}

export function listWatchLogs(limitCount = 200): DbWatchLogEntry[] {
  const rows = db
    .prepare(
      `SELECT id, authority_name, designation, verified_mode, started_at
       FROM watch_access_logs
       ORDER BY started_at DESC
       LIMIT ?`
    )
    .all(limitCount) as {
    id: string;
    authority_name: string;
    designation: string;
    verified_mode: 'env' | 'claimed';
    started_at: string;
  }[];

  return rows.map((r) => ({
    id: r.id,
    authorityName: r.authority_name,
    designation: r.designation,
    verifiedMode: r.verified_mode,
    startedAt: r.started_at,
  }));
}

export function upsertReportDb(input: {
  id: string;
  reporterUid: string;
  reporterName: string;
  zone: string;
  blockFloor?: string;
  isEmergency?: boolean;
  captureMeta?: Record<string, unknown> | null;
  studentVerifyNote?: string;
  title: string;
  description: string;
  wasteCategory: string;
  severity: string;
  lat: number;
  lng: number;
  photoDataUrl: string;
  aiAnalysis: string;
  status: string;
  resolutionNote: string;
  resolutionPhotoDataUrl: string;
  verifiedByUid: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}): void {
  const now = Date.now();
  const createdMs = Number(input.createdAtMs) || now;
  const updatedMs = Number(input.updatedAtMs) || now;
  db.prepare(
    `INSERT INTO waste_reports (
      id, reporter_uid, reporter_name, zone, block_floor, is_emergency,
      capture_meta_json, student_verify_note, title, description,
      waste_category, severity, lat, lng, photo_data_url, ai_analysis,
      status, resolution_note, resolution_photo_data_url, verified_by_uid,
      created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      zone = excluded.zone,
      block_floor = excluded.block_floor,
      is_emergency = excluded.is_emergency,
      student_verify_note = excluded.student_verify_note,
      title = excluded.title,
      description = excluded.description,
      waste_category = excluded.waste_category,
      severity = excluded.severity,
      status = excluded.status,
      resolution_note = excluded.resolution_note,
      resolution_photo_data_url = CASE
        WHEN excluded.resolution_photo_data_url != '' THEN excluded.resolution_photo_data_url
        ELSE waste_reports.resolution_photo_data_url
      END,
      verified_by_uid = CASE
        WHEN excluded.verified_by_uid != '' THEN excluded.verified_by_uid
        ELSE waste_reports.verified_by_uid
      END,
      updated_at_ms = excluded.updated_at_ms`
  ).run(
    input.id.slice(0, 128),
    input.reporterUid.slice(0, 128),
    input.reporterName.slice(0, 80),
    input.zone.slice(0, 80),
    (input.blockFloor || '').slice(0, 40),
    input.isEmergency ? 1 : 0,
    input.captureMeta ? JSON.stringify(input.captureMeta) : null,
    (input.studentVerifyNote || '').slice(0, 1000),
    input.title.slice(0, 120),
    input.description.slice(0, 2000),
    input.wasteCategory.slice(0, 20),
    input.severity.slice(0, 20),
    Number(input.lat) || 17.2347,
    Number(input.lng) || 80.0550,
    persistMediaRefDb(input.photoDataUrl),
    input.aiAnalysis.slice(0, 1200),
    input.status.slice(0, 20),
    input.resolutionNote.slice(0, 1200),
    persistMediaRefDb(input.resolutionPhotoDataUrl),
    input.verifiedByUid.slice(0, 128),
    createdMs,
    updatedMs
  );
}

export function upsertBinDb(input: {
  id: string;
  name?: string;
  zone?: string;
  lat?: number;
  lng?: number;
  categories?: string[];
  fillLevel: number;
  status: string;
  markEmptied?: boolean;
}): void {
  const now = Date.now();
  const existing = db
    .prepare('SELECT id, last_emptied_ms FROM bin_stations WHERE id = ?')
    .get(input.id) as { id: string; last_emptied_ms: number } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE bin_stations
       SET fill_level = ?, status = ?, last_emptied_ms = ?, updated_at_ms = ?
       WHERE id = ?`
    ).run(
      Math.min(100, Math.max(0, Math.round(Number(input.fillLevel) || 0))),
      input.status.slice(0, 20),
      input.markEmptied ? now : existing.last_emptied_ms,
      now,
      input.id
    );
    return;
  }

  db.prepare(
    `INSERT INTO bin_stations
      (id, name, zone, lat, lng, categories_json, fill_level, status, last_emptied_ms, updated_at_ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    input.id.slice(0, 128),
    (input.name || 'Campus Bin Station').slice(0, 80),
    (input.zone || 'Main Academic Block').slice(0, 80),
    Number(input.lat) || 17.2347,
    Number(input.lng) || 80.0550,
    JSON.stringify(Array.isArray(input.categories) ? input.categories.slice(0, 4) : ['wet', 'dry']),
    Math.min(100, Math.max(0, Math.round(Number(input.fillLevel) || 0))),
    input.status.slice(0, 20),
    now,
    now
  );
}

export function upsertComplianceLogDb(input: {
  id: string;
  dateStr: string;
  wetKg: number;
  dryKg: number;
  sanitaryKg: number;
  hazardousKg: number;
  compostedOnSiteKg: number;
  compostYieldKg: number;
  owcStatus: string;
  segregationRate: number;
  loggedByUid: string;
  loggedByName: string;
  notes: string;
  verifiedForAudit: boolean;
}): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO compliance_logs (
      id, date_str, wet_kg, dry_kg, sanitary_kg, hazardous_kg,
      composted_on_site_kg, compost_yield_kg, owc_status, segregation_rate,
      logged_by_uid, logged_by_name, notes, verified_for_audit,
      created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      wet_kg = excluded.wet_kg,
      dry_kg = excluded.dry_kg,
      sanitary_kg = excluded.sanitary_kg,
      hazardous_kg = excluded.hazardous_kg,
      composted_on_site_kg = excluded.composted_on_site_kg,
      compost_yield_kg = excluded.compost_yield_kg,
      owc_status = excluded.owc_status,
      segregation_rate = excluded.segregation_rate,
      logged_by_uid = excluded.logged_by_uid,
      logged_by_name = excluded.logged_by_name,
      notes = excluded.notes,
      verified_for_audit = excluded.verified_for_audit,
      updated_at_ms = excluded.updated_at_ms`
  ).run(
    input.id.slice(0, 64),
    input.dateStr.slice(0, 10),
    Number(input.wetKg) || 0,
    Number(input.dryKg) || 0,
    Number(input.sanitaryKg) || 0,
    Number(input.hazardousKg) || 0,
    Number(input.compostedOnSiteKg) || 0,
    Number(input.compostYieldKg) || 0,
    input.owcStatus.slice(0, 20),
    Math.min(100, Math.max(0, Number(input.segregationRate) || 0)),
    input.loggedByUid.slice(0, 128),
    input.loggedByName.slice(0, 80),
    input.notes.slice(0, 1500),
    input.verifiedForAudit ? 1 : 0,
    now,
    now
  );
}

export function upsertNotificationDb(input: {
  id: string;
  targetRole: string;
  type: string;
  reportId: string;
  zone: string;
  title: string;
  message: string;
  severity: string;
  actorUid: string;
  actorName: string;
  read?: boolean;
}): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO campus_notifications (
      id, target_role, type, report_id, zone, title, message,
      severity, actor_uid, actor_name, read, created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      read = excluded.read,
      updated_at_ms = excluded.updated_at_ms`
  ).run(
    input.id.slice(0, 128),
    input.targetRole.slice(0, 20),
    input.type.slice(0, 40),
    input.reportId.slice(0, 128),
    input.zone.slice(0, 80),
    input.title.slice(0, 140),
    input.message.slice(0, 320),
    input.severity.slice(0, 20),
    input.actorUid.slice(0, 128),
    input.actorName.slice(0, 80),
    input.read ? 1 : 0,
    now,
    now
  );
}

export function markNotificationReadDb(id: string): void {
  db.prepare(
    'UPDATE campus_notifications SET read = 1, updated_at_ms = ? WHERE id = ?'
  ).run(Date.now(), id.slice(0, 128));
}

export function upsertLeaderboardDb(input: {
  uid: string;
  displayName: string;
  studentId?: string;
  department: string;
  greenPoints: number;
  reportsCount: number;
  verifiedCount: number;
  badges?: string[];
}): void {
  db.prepare(
    `INSERT INTO leaderboard_entries (
      uid, display_name, student_id, department,
      green_points, reports_count, verified_count, badges_json, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(uid) DO UPDATE SET
      display_name = excluded.display_name,
      student_id = excluded.student_id,
      department = excluded.department,
      green_points = excluded.green_points,
      reports_count = excluded.reports_count,
      verified_count = excluded.verified_count,
      badges_json = excluded.badges_json,
      updated_at_ms = excluded.updated_at_ms`
  ).run(
    input.uid.slice(0, 128),
    input.displayName.slice(0, 80),
    (input.studentId || '').slice(0, 32),
    input.department.slice(0, 60),
    Math.max(0, Math.round(Number(input.greenPoints) || 0)),
    Math.max(0, Math.round(Number(input.reportsCount) || 0)),
    Math.max(0, Math.round(Number(input.verifiedCount) || 0)),
    JSON.stringify(Array.isArray(input.badges) ? input.badges.slice(0, 10) : []),
    Date.now()
  );
}

export function upsertRewardDb(input: {
  id: string;
  userUid: string;
  userName: string;
  rewardId: string;
  rewardTitle: string;
  vendor: string;
  pointsCost: number;
  voucherCode: string;
  status: string;
}): void {
  const now = Date.now();
  db.prepare(
    `INSERT INTO reward_redemptions (
      id, user_uid, user_name, reward_id, reward_title, vendor,
      points_cost, voucher_code, status, created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status = excluded.status,
      updated_at_ms = excluded.updated_at_ms`
  ).run(
    input.id.slice(0, 128),
    input.userUid.slice(0, 128),
    input.userName.slice(0, 80),
    input.rewardId.slice(0, 64),
    input.rewardTitle.slice(0, 100),
    input.vendor.slice(0, 60),
    Math.max(0, Math.round(Number(input.pointsCost) || 0)),
    input.voucherCode.slice(0, 32),
    input.status.slice(0, 20),
    now,
    now
  );
}

export function getAuthoritySnapshotDb() {
  const reportRows = db
    .prepare('SELECT * FROM waste_reports ORDER BY created_at_ms DESC LIMIT 500')
    .all() as Record<string, unknown>[];
  const binRows = db
    .prepare('SELECT * FROM bin_stations ORDER BY name ASC')
    .all() as Record<string, unknown>[];
  const logRows = db
    .prepare('SELECT * FROM compliance_logs ORDER BY date_str DESC LIMIT 365')
    .all() as Record<string, unknown>[];
  const lbRows = db
    .prepare('SELECT * FROM leaderboard_entries ORDER BY green_points DESC LIMIT 100')
    .all() as Record<string, unknown>[];
  const notifRows = db
    .prepare(
      `SELECT * FROM campus_notifications
       WHERE target_role = 'authority'
       ORDER BY created_at_ms DESC
       LIMIT 200`
    )
    .all() as Record<string, unknown>[];

  return {
    reports: reportRows.map((r) => ({
      id: r.id,
      reporterUid: r.reporter_uid,
      reporterName: r.reporter_name,
      zone: r.zone,
      blockFloor: r.block_floor,
      isEmergency: Boolean(r.is_emergency),
      captureMeta: r.capture_meta_json
        ? JSON.parse(String(r.capture_meta_json))
        : undefined,
      studentVerifyNote: r.student_verify_note,
      title: r.title,
      description: r.description,
      wasteCategory: r.waste_category,
      severity: r.severity,
      lat: r.lat,
      lng: r.lng,
      photoDataUrl: r.photo_data_url,
      aiAnalysis: r.ai_analysis,
      status: r.status,
      resolutionNote: r.resolution_note,
      resolutionPhotoDataUrl: r.resolution_photo_data_url,
      verifiedByUid: r.verified_by_uid,
      createdAtMs: r.created_at_ms,
      updatedAtMs: r.updated_at_ms,
    })),
    bins: binRows.map((b) => ({
      id: b.id,
      name: b.name,
      zone: b.zone,
      lat: b.lat,
      lng: b.lng,
      categories: JSON.parse(String(b.categories_json || '[]')),
      fillLevel: b.fill_level,
      status: b.status,
      lastEmptiedMs: b.last_emptied_ms,
      updatedAtMs: b.updated_at_ms,
    })),
    logs: logRows.map((l) => ({
      id: l.id,
      dateStr: l.date_str,
      wetKg: l.wet_kg,
      dryKg: l.dry_kg,
      sanitaryKg: l.sanitary_kg,
      hazardousKg: l.hazardous_kg,
      compostedOnSiteKg: l.composted_on_site_kg,
      compostYieldKg: l.compost_yield_kg,
      owcStatus: l.owc_status,
      segregationRate: l.segregation_rate,
      loggedByUid: l.logged_by_uid,
      loggedByName: l.logged_by_name,
      notes: l.notes,
      verifiedForAudit: Boolean(l.verified_for_audit),
      createdAtMs: l.created_at_ms,
      updatedAtMs: l.updated_at_ms,
    })),
    leaderboard: lbRows.map((e) => ({
      uid: e.uid,
      displayName: e.display_name,
      studentId: e.student_id,
      department: e.department,
      greenPoints: e.green_points,
      reportsCount: e.reports_count,
      verifiedCount: e.verified_count,
      badges: JSON.parse(String(e.badges_json || '[]')),
      updatedAtMs: e.updated_at_ms,
    })),
    notifications: notifRows.map((n) => ({
      id: n.id,
      targetRole: n.target_role,
      type: n.type,
      reportId: n.report_id,
      zone: n.zone,
      title: n.title,
      message: n.message,
      severity: n.severity,
      actorUid: n.actor_uid,
      actorName: n.actor_name,
      read: Boolean(n.read),
      createdAtMs: n.created_at_ms,
      updatedAtMs: n.updated_at_ms,
    })),
  };
}

export function getDatabaseStats() {
  const reports = (db.prepare('SELECT COUNT(*) AS cnt FROM waste_reports').get() as { cnt: number }).cnt;
  const bins = (db.prepare('SELECT COUNT(*) AS cnt FROM bin_stations').get() as { cnt: number }).cnt;
  const complianceLogs = (db.prepare('SELECT COUNT(*) AS cnt FROM compliance_logs').get() as { cnt: number }).cnt;
  const notifications = (db.prepare('SELECT COUNT(*) AS cnt FROM campus_notifications').get() as { cnt: number }).cnt;
  const watchLogs = (db.prepare('SELECT COUNT(*) AS cnt FROM watch_access_logs').get() as { cnt: number }).cnt;
  const campusUsers = (db.prepare('SELECT COUNT(*) AS cnt FROM campus_users').get() as { cnt: number }).cnt;

  let dbSizeBytes = 0;
  let walSizeBytes = 0;
  try {
    dbSizeBytes = fs.statSync(DB_PATH).size;
  } catch {
    // Ignore missing db file stat
  }
  try {
    walSizeBytes = fs.statSync(`${DB_PATH}-wal`).size;
  } catch {
    // Ignore missing wal file stat
  }

  let uploadsSizeBytes = 0;
  let uploadsCount = 0;
  try {
    const files = fs.readdirSync(UPLOADS_DIR);
    for (const file of files) {
      if (!/^[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(file)) continue;
      uploadsCount += 1;
      try {
        uploadsSizeBytes += fs.statSync(path.join(UPLOADS_DIR, file)).size;
      } catch {
        // Ignore transient file stat errors
      }
    }
  } catch {
    // Ignore missing uploads directory
  }

  return {
    reports,
    bins,
    complianceLogs,
    notifications,
    watchLogs,
    campusUsers,
    storage: {
      dbSizeBytes,
      walSizeBytes,
      uploadsSizeBytes,
      uploadsCount,
      totalBytes: dbSizeBytes + walSizeBytes + uploadsSizeBytes,
      maxUploadBytes: MAX_UPLOAD_BYTES,
      maxUploadMb: 20,
      maxJsonRequestMb: 32,
      maxPhotoBytesFirestore: FIRESTORE_INLINE_PHOTO_LIMIT,
      maxPhotoBytesSqlite: MAX_UPLOAD_BYTES,
      limits: {
        reports: 500,
        complianceLogs: 365,
        leaderboard: 100,
        notifications: 200,
        rewardsPerUser: 100,
      },
    },
  };
}

export interface DbCampusUser {
  uid: string;
  displayName: string;
  email: string;
  studentId: string;
  department: string;
  roleType: string;
  yearOfStudy: string;
  section: string;
  phone: string;
  residenceType: 'Day Scholar' | 'Hosteller' | 'Faculty / Staff';
  campusBlock: string;
  role: 'student' | 'admin';
  greenPoints: number;
  reportsCount: number;
  verifiedCount: number;
  completedModules: string[];
  googleLinked: boolean;
  googleEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

function mapCampusUserRow(row: Record<string, unknown>): DbCampusUser {
  const resType = String(row.residence_type || 'Day Scholar');
  const residenceType: 'Day Scholar' | 'Hosteller' | 'Faculty / Staff' =
    resType === 'Hosteller'
      ? 'Hosteller'
      : resType === 'Faculty / Staff'
        ? 'Faculty / Staff'
        : 'Day Scholar';
  let completedModules: string[] = [];
  try {
    const parsed = JSON.parse(String(row.completed_modules_json || '[]'));
    if (Array.isArray(parsed)) completedModules = parsed.map(String);
  } catch {
    completedModules = [];
  }
  return {
    uid: String(row.uid),
    displayName: String(row.display_name),
    email: String(row.email || ''),
    studentId: String(row.student_id || ''),
    department: String(row.department || 'B.Tech CSE'),
    roleType: String(row.role_type || 'Student'),
    yearOfStudy: String(row.year_of_study || '1st Year'),
    section: String(row.section || ''),
    phone: String(row.phone || ''),
    residenceType,
    campusBlock: String(row.campus_block || 'Main Academic Block & Admin Wing'),
    role: 'student',
    greenPoints: Number(row.green_points) || 0,
    reportsCount: Number(row.reports_count) || 0,
    verifiedCount: Number(row.verified_count) || 0,
    completedModules,
    googleLinked: Boolean(String(row.google_uid || '').trim()),
    googleEmail: String(row.google_uid || '').trim()
      ? String(row.college_email || row.email || '')
      : '',
    createdAtMs: Number(row.created_at_ms) || Date.now(),
    updatedAtMs: Number(row.updated_at_ms) || Date.now(),
  };
}

export function getCampusUserByUidDb(uid: string): DbCampusUser | null {
  const row = db.prepare('SELECT * FROM campus_users WHERE uid = ?').get(uid) as
    | Record<string, unknown>
    | undefined;
  return row ? mapCampusUserRow(row) : null;
}

export interface CampusAuthRecord {
  user: DbCampusUser;
  passwordHash: string;
  authProvider: string;
  googleUid: string;
}

export function getCampusAuthRecordByStudentIdDb(identifier: string): CampusAuthRecord | null {
  const trimmed = identifier.trim();
  if (!trimmed) return null;

  let row: Record<string, unknown> | undefined;
  if (trimmed.includes('@')) {
    const cleanEmail = trimmed.toLowerCase();
    row = db
      .prepare(
        `SELECT * FROM campus_users
         WHERE LOWER(college_email) = ? OR LOWER(email) = ?
         ORDER BY CASE WHEN password_hash != '' THEN 0 ELSE 1 END, last_login_ms DESC
         LIMIT 1`
      )
      .get(cleanEmail, cleanEmail) as Record<string, unknown> | undefined;
  } else {
    const cleanId = normalizeStudentIdDb(trimmed);
    if (!cleanId) return null;
    row = db
      .prepare(
        `SELECT * FROM campus_users
         WHERE REPLACE(REPLACE(REPLACE(REPLACE(UPPER(student_id), '-', ''), '_', ''), ' ', ''), '/', '') = ?
         ORDER BY CASE WHEN password_hash != '' THEN 0 ELSE 1 END, last_login_ms DESC
         LIMIT 1`
      )
      .get(cleanId) as Record<string, unknown> | undefined;
  }

  if (!row) return null;
  return {
    user: mapCampusUserRow(row),
    passwordHash: String(row.password_hash || ''),
    authProvider: String(row.auth_provider || 'student_id'),
    googleUid: String(row.google_uid || ''),
  };
}

export function registerStudentAccountDb(input: {
  studentId: string;
  displayName: string;
  department: string;
  yearOfStudy: string;
  collegeEmail?: string;
  passwordHash: string;
}): DbCampusUser {
  const now = Date.now();
  const cleanStudentId = normalizeStudentIdDb(input.studentId);
  const cleanName = input.displayName.trim().slice(0, 80);
  const cleanDept = (input.department.trim() || 'B.Tech CSE').slice(0, 60);
  const cleanYear = (input.yearOfStudy.trim() || '1st Year').slice(0, 32);
  const cleanEmail = (
    input.collegeEmail?.trim().toLowerCase() || `${cleanStudentId.toLowerCase()}@student.scit.edu`
  ).slice(0, 120);

  const existingByStudentId = db
    .prepare(
      `SELECT uid, password_hash, auth_provider FROM campus_users
       WHERE REPLACE(REPLACE(REPLACE(REPLACE(UPPER(student_id), '-', ''), '_', ''), ' ', ''), '/', '') = ?
       LIMIT 1`
    )
    .get(cleanStudentId) as
    | { uid?: string; password_hash?: string; auth_provider?: string }
    | undefined;
  if (existingByStudentId?.uid) {
    if (!existingByStudentId.password_hash && existingByStudentId.auth_provider === 'google') {
      throw new Error('GOOGLE_LINKED');
    }
    throw new Error('ALREADY_REGISTERED');
  }

  const uid = `campus-${cleanStudentId.toLowerCase()}`;
  const existingByUid = getCampusUserByUidDb(uid);
  if (existingByUid) {
    throw new Error('ALREADY_REGISTERED');
  }

  db.prepare(
    `INSERT INTO campus_users (
      uid, display_name, email, student_id, department, role_type,
      year_of_study, section, phone, residence_type, campus_block,
      green_points, reports_count, verified_count, completed_modules_json,
      password_hash, auth_provider, google_uid, college_email, last_login_ms,
      created_at_ms, updated_at_ms
    ) VALUES (?, ?, ?, ?, ?, 'Student', ?, '', '', 'Day Scholar', 'Main Academic Block & Admin Wing', 0, 0, 0, '[]', ?, 'student_id', '', ?, ?, ?, ?)`
  ).run(
    uid,
    cleanName,
    cleanEmail,
    cleanStudentId,
    cleanDept,
    cleanYear,
    input.passwordHash,
    cleanEmail,
    now,
    now,
    now
  );

  upsertLeaderboardDb({
    uid,
    displayName: cleanName,
    studentId: cleanStudentId,
    department: cleanDept,
    greenPoints: 0,
    reportsCount: 0,
    verifiedCount: 0,
    badges: [],
  });

  return getCampusUserByUidDb(uid)!;
}

export function touchCampusLastLoginDb(uid: string): void {
  db.prepare('UPDATE campus_users SET last_login_ms = ? WHERE uid = ?').run(Date.now(), uid);
}

export function getLinkedGoogleCampusUserDb(googleUid: string): DbCampusUser | null {
  const cleanUid = googleUid.trim().slice(0, 128);
  if (!cleanUid) return null;
  const row = db
    .prepare(
      `SELECT * FROM campus_users
       WHERE (google_uid = ? OR uid = ?) AND student_id != ''
       LIMIT 1`
    )
    .get(cleanUid, cleanUid) as Record<string, unknown> | undefined;
  return row ? mapCampusUserRow(row) : null;
}

export function linkGoogleToCampusUserDb(input: {
  campusUid: string;
  googleUid: string;
  googleEmail: string;
}): DbCampusUser {
  const cleanCampusUid = input.campusUid.trim();
  const cleanGoogleUid = input.googleUid.trim().slice(0, 128);
  const cleanEmail = input.googleEmail.trim().toLowerCase().slice(0, 120);

  const target = db
    .prepare('SELECT * FROM campus_users WHERE uid = ? LIMIT 1')
    .get(cleanCampusUid) as Record<string, unknown> | undefined;
  if (!target) {
    throw new Error('ACCOUNT_NOT_FOUND');
  }

  const existingGoogleRow = db
    .prepare('SELECT * FROM campus_users WHERE google_uid = ? OR uid = ? LIMIT 1')
    .get(cleanGoogleUid, cleanGoogleUid) as Record<string, unknown> | undefined;

  if (existingGoogleRow && String(existingGoogleRow.uid) !== cleanCampusUid) {
    const existingStudentId = String(existingGoogleRow.student_id || '').trim();
    const existingPoints = Number(existingGoogleRow.green_points) || 0;
    const existingReports = Number(existingGoogleRow.reports_count) || 0;
    if (existingStudentId) {
      throw new Error('GOOGLE_ALREADY_LINKED');
    }
    // Remove an unlinked, empty Google-only stub so linking to the student's College ID succeeds cleanly
    if (existingPoints === 0 && existingReports === 0) {
      db.prepare('DELETE FROM leaderboard_entries WHERE uid = ?').run(String(existingGoogleRow.uid));
      db.prepare('DELETE FROM campus_users WHERE uid = ?').run(String(existingGoogleRow.uid));
    } else {
      throw new Error('GOOGLE_ALREADY_LINKED');
    }
  }

  const prevProvider = String(target.auth_provider || 'student_id');
  const nextProvider = prevProvider === 'google' ? 'google' : 'both';
  const nextCollegeEmail = String(target.college_email || '').trim() || cleanEmail;

  db.prepare(
    `UPDATE campus_users
     SET google_uid = ?, college_email = ?, auth_provider = ?, updated_at_ms = ?
     WHERE uid = ?`
  ).run(cleanGoogleUid, nextCollegeEmail, nextProvider, Date.now(), cleanCampusUid);

  return getCampusUserByUidDb(cleanCampusUid)!;
}

export function unlinkGoogleFromCampusUserDb(campusUid: string): DbCampusUser | null {
  const target = db
    .prepare('SELECT * FROM campus_users WHERE uid = ? LIMIT 1')
    .get(campusUid.trim()) as Record<string, unknown> | undefined;
  if (!target) return null;
  if (!String(target.password_hash || '').trim()) {
    throw new Error('PASSWORD_REQUIRED');
  }
  db.prepare(
    `UPDATE campus_users
     SET google_uid = '', auth_provider = 'student_id', updated_at_ms = ?
     WHERE uid = ?`
  ).run(Date.now(), campusUid.trim());
  return getCampusUserByUidDb(campusUid.trim());
}

function computeBadgesServer(points: number): string[] {
  const rules = [
    { threshold: 10, label: 'Campus Spotter' },
    { threshold: 60, label: 'SWM 2026 Ally' },
    { threshold: 150, label: 'Zero-Waste Guardian' },
    { threshold: 300, label: 'SCIT Sustainability Champion' },
  ];
  return rules.filter((r) => points >= r.threshold).map((r) => r.label);
}

export function updateCampusUserProfileDb(
  uid: string,
  updates: {
    displayName: string;
    studentId: string;
    department: string;
    yearOfStudy: string;
    section: string;
    phone: string;
    residenceType: string;
    campusBlock: string;
  }
): DbCampusUser | null {
  const existing = getCampusUserByUidDb(uid);
  if (!existing) return null;
  const now = Date.now();
  const cleanName = (updates.displayName.trim() || existing.displayName).slice(0, 80);
  const cleanStudentId = normalizeStudentIdDb(updates.studentId);
  const cleanDept = (updates.department.trim() || existing.department).slice(0, 60);

  if (cleanStudentId) {
    const ownerRow = db
      .prepare(
        `SELECT uid FROM campus_users
         WHERE REPLACE(REPLACE(REPLACE(REPLACE(UPPER(student_id), '-', ''), '_', ''), ' ', ''), '/', '') = ?
           AND uid != ?
         LIMIT 1`
      )
      .get(cleanStudentId, uid) as { uid?: string } | undefined;
    if (ownerRow?.uid) {
      throw new Error('STUDENT_ID_TAKEN');
    }
  }

  db.prepare(
    `UPDATE campus_users
     SET display_name = ?, student_id = ?, department = ?, year_of_study = ?,
         section = ?, phone = ?, residence_type = ?, campus_block = ?, updated_at_ms = ?
     WHERE uid = ?`
  ).run(
    cleanName,
    cleanStudentId,
    cleanDept,
    updates.yearOfStudy.trim().slice(0, 32),
    updates.section.trim().slice(0, 24),
    updates.phone.trim().slice(0, 20),
    updates.residenceType.trim().slice(0, 30) || 'Day Scholar',
    updates.campusBlock.trim().slice(0, 80),
    now,
    uid
  );

  const next = getCampusUserByUidDb(uid)!;
  upsertLeaderboardDb({
    uid: next.uid,
    displayName: next.displayName,
    studentId: next.studentId,
    department: next.department,
    greenPoints: next.greenPoints,
    reportsCount: next.reportsCount,
    verifiedCount: next.verifiedCount,
    badges: computeBadgesServer(next.greenPoints),
  });
  return next;
}

export function awardCampusUserPointsDb(
  uid: string,
  deltaPoints: number,
  deltaReports = 0,
  deltaVerified = 0,
  completedModuleId?: string
): DbCampusUser | null {
  const existing = getCampusUserByUidDb(uid);
  if (!existing) return null;
  const nextPoints = Math.max(0, existing.greenPoints + Math.round(deltaPoints));
  const nextReports = Math.max(0, existing.reportsCount + Math.round(deltaReports));
  const nextVerified = Math.max(0, existing.verifiedCount + Math.round(deltaVerified));
  const nextModules = completedModuleId && !existing.completedModules.includes(completedModuleId)
    ? [...existing.completedModules, completedModuleId].slice(0, 12)
    : existing.completedModules;

  db.prepare(
    `UPDATE campus_users
     SET green_points = ?, reports_count = ?, verified_count = ?,
         completed_modules_json = ?, updated_at_ms = ?
     WHERE uid = ?`
  ).run(
    nextPoints,
    nextReports,
    nextVerified,
    JSON.stringify(nextModules),
    Date.now(),
    uid
  );

  const updated = getCampusUserByUidDb(uid)!;
  upsertLeaderboardDb({
    uid: updated.uid,
    displayName: updated.displayName,
    studentId: updated.studentId,
    department: updated.department,
    greenPoints: updated.greenPoints,
    reportsCount: updated.reportsCount,
    verifiedCount: updated.verifiedCount,
    badges: computeBadgesServer(updated.greenPoints),
  });
  return updated;
}

export function getWasteReportByIdDb(id: string): Record<string, unknown> | null {
  const row = db.prepare('SELECT * FROM waste_reports WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row || null;
}

export function submitDirectReportWithStaffAlertDb(input: {
  id: string;
  reporterUid: string;
  reporterName: string;
  zone: string;
  blockFloor: string;
  isEmergency: boolean;
  captureMeta: Record<string, unknown>;
  title: string;
  description: string;
  wasteCategory: string;
  severity: string;
  lat: number;
  lng: number;
  photoDataUrl: string;
  aiAnalysis: string;
}): string {
  const now = Date.now();
  upsertReportDb({
    id: input.id,
    reporterUid: input.reporterUid,
    reporterName: input.reporterName,
    zone: input.zone,
    blockFloor: input.blockFloor,
    isEmergency: input.isEmergency,
    captureMeta: input.captureMeta,
    studentVerifyNote: '',
    title: input.title,
    description: input.description,
    wasteCategory: input.wasteCategory,
    severity: input.isEmergency ? 'critical' : input.severity,
    lat: input.lat,
    lng: input.lng,
    photoDataUrl: input.photoDataUrl,
    aiAnalysis: input.aiAnalysis,
    status: 'reported',
    resolutionNote: '',
    resolutionPhotoDataUrl: '',
    verifiedByUid: '',
    createdAtMs: now,
    updatedAtMs: now,
  });

  const catLabels: Record<string, string> = {
    wet: 'Wet & Organic',
    dry: 'Dry Recyclables',
    sanitary: 'Sanitary Waste',
    hazardous: 'Domestic Hazardous & E-Waste',
  };
  const catLabel = catLabels[input.wasteCategory] || 'Campus Waste';
  upsertNotificationDb({
    id: `notif-staff-${now}-${Math.random().toString(36).slice(2, 6)}`,
    targetRole: 'staff',
    type: 'new_report',
    reportId: input.id,
    zone: input.zone,
    title: `New QR / Campus Report: ${input.title.slice(0, 90)}`,
    message: `${input.reporterName} reported ${catLabel} at ${input.zone}${
      input.blockFloor ? ` (${input.blockFloor})` : ''
    }.`,
    severity: input.isEmergency ? 'critical' : input.severity,
    actorUid: input.reporterUid,
    actorName: input.reporterName,
  });

  if (getCampusUserByUidDb(input.reporterUid)) {
    awardCampusUserPointsDb(input.reporterUid, 10, 1, 0);
  }
  return input.id;
}

export function updateReportWorkflowDb(input: {
  reportId: string;
  nextStatus: string;
  resolutionNote?: string;
  resolutionPhotoDataUrl?: string;
  verifiedByUid?: string;
  studentVerifyNote?: string;
  actorUid?: string;
  actorName?: string;
  escalateReason?: string;
}): boolean {
  const row = getWasteReportByIdDb(input.reportId);
  if (!row) return false;
  const now = Date.now();
  const prevStatus = String(row.status || 'reported');

  const safeResolutionPhoto = persistMediaRefDb(input.resolutionPhotoDataUrl || '');

  db.prepare(
    `UPDATE waste_reports
     SET status = ?,
         resolution_note = COALESCE(?, resolution_note),
         resolution_photo_data_url = CASE
           WHEN ? != '' THEN ?
           ELSE resolution_photo_data_url
         END,
         verified_by_uid = CASE
           WHEN ? != '' THEN ?
           ELSE verified_by_uid
         END,
         student_verify_note = COALESCE(?, student_verify_note),
         updated_at_ms = ?
     WHERE id = ?`
  ).run(
    input.nextStatus.slice(0, 20),
    input.resolutionNote !== undefined ? input.resolutionNote.slice(0, 1200) : null,
    safeResolutionPhoto,
    safeResolutionPhoto,
    (input.verifiedByUid || '').slice(0, 128),
    (input.verifiedByUid || '').slice(0, 128),
    input.studentVerifyNote !== undefined ? input.studentVerifyNote.slice(0, 1000) : null,
    now,
    input.reportId
  );

  if (input.nextStatus === 'verified' && prevStatus !== 'verified') {
    const reporterUid = String(row.reporter_uid || '');
    if (reporterUid && getCampusUserByUidDb(reporterUid)) {
      awardCampusUserPointsDb(reporterUid, 25, 0, 1);
    }
  }

  if (input.nextStatus === 'escalated') {
    const zone = String(row.zone || 'SCITR Campus');
    const title = String(row.title || 'Campus Report');
    const reason = (
      input.escalateReason ||
      input.studentVerifyNote ||
      `Cleaning staff has not cleaned ${zone}. Escalated to Higher Authority.`
    ).slice(0, 1000);
    upsertNotificationDb({
      id: `notif-authority-${now}-${Math.random().toString(36).slice(2, 6)}`,
      targetRole: 'authority',
      type: 'uncleaned_escalation',
      reportId: input.reportId,
      zone,
      title: `Uncleaned Spot Escalated: ${title.slice(0, 90)}`,
      message: `Cleaning staff did not clean ${zone} properly. Reported by ${
        input.actorName || 'SCITR Member'
      }: "${reason}"`,
      severity: 'critical',
      actorUid: input.actorUid || 'campus-member',
      actorName: input.actorName || 'SCITR Member',
    });
  }

  return true;
}

export function redeemCampusRewardDb(input: {
  uid: string;
  rewardId: string;
  rewardTitle: string;
  vendor: string;
  pointsCost: number;
  codePrefix: string;
}): { voucherCode: string; user: DbCampusUser } {
  const user = getCampusUserByUidDb(input.uid);
  if (!user) {
    throw new Error('Campus user profile not found.');
  }
  if (user.greenPoints < input.pointsCost) {
    throw new Error('Insufficient Green Points for this reward.');
  }
  const voucherCode = `${input.codePrefix}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  const id = `rew-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  upsertRewardDb({
    id,
    userUid: user.uid,
    userName: user.displayName,
    rewardId: input.rewardId,
    rewardTitle: input.rewardTitle,
    vendor: input.vendor,
    pointsCost: input.pointsCost,
    voucherCode,
    status: 'active',
  });
  const updatedUser = awardCampusUserPointsDb(user.uid, -input.pointsCost, 0, 0)!;
  return { voucherCode, user: updatedUser };
}

export function markCampusVoucherRedeemedDb(redemptionId: string): void {
  db.prepare(
    `UPDATE reward_redemptions SET status = 'redeemed', updated_at_ms = ? WHERE id = ?`
  ).run(Date.now(), redemptionId.slice(0, 128));
}

export function getWorkspaceSnapshotDb(options?: {
  userUid?: string;
  includeStaffNotifs?: boolean;
  includeAuthorityNotifs?: boolean;
}) {
  const base = getAuthoritySnapshotDb();
  const staffNotifRows = options?.includeStaffNotifs
    ? (db
        .prepare(
          `SELECT * FROM campus_notifications
           WHERE target_role = 'staff'
           ORDER BY created_at_ms DESC
           LIMIT 200`
        )
        .all() as Record<string, unknown>[])
    : [];

  const rewardRows = options?.userUid
    ? (db
        .prepare(
          `SELECT * FROM reward_redemptions
           WHERE user_uid = ?
           ORDER BY created_at_ms DESC
           LIMIT 100`
        )
        .all(options.userUid) as Record<string, unknown>[])
    : [];

  const userProfile = options?.userUid
    ? getCampusUserByUidDb(options.userUid)
    : null;

  return {
    reports: base.reports,
    bins: base.bins,
    logs: base.logs,
    leaderboard: base.leaderboard,
    authorityNotifications: options?.includeAuthorityNotifs ? base.notifications : [],
    staffNotifications: staffNotifRows.map((n) => ({
      id: n.id,
      targetRole: n.target_role,
      type: n.type,
      reportId: n.report_id,
      zone: n.zone,
      title: n.title,
      message: n.message,
      severity: n.severity,
      actorUid: n.actor_uid,
      actorName: n.actor_name,
      read: Boolean(n.read),
      createdAtMs: n.created_at_ms,
      updatedAtMs: n.updated_at_ms,
    })),
    myRewards: rewardRows.map((r) => ({
      id: r.id,
      userUid: r.user_uid,
      userName: r.user_name,
      rewardId: r.reward_id,
      rewardTitle: r.reward_title,
      vendor: r.vendor,
      pointsCost: r.points_cost,
      voucherCode: r.voucher_code,
      status: r.status,
      createdAtMs: r.created_at_ms,
      updatedAtMs: r.updated_at_ms,
    })),
    userProfile,
  };
}

