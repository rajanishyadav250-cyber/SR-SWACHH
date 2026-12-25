import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  awardCampusUserPointsDb,
  getAuthoritySnapshotDb,
  getCampusAuthRecordByStudentIdDb,
  getCampusUserByUidDb,
  getConfigValue,
  getDatabaseStats,
  getLinkedGoogleCampusUserDb,
  getUploadsDir,
  getWorkspaceSnapshotDb,
  insertWatchLog,
  linkGoogleToCampusUserDb,
  listWatchLogs,
  markCampusVoucherRedeemedDb,
  markNotificationReadDb,
  MAX_DATA_URL_LENGTH,
  MAX_UPLOAD_BYTES,
  redeemCampusRewardDb,
  registerStudentAccountDb,
  saveMediaDataUrlToDisk,
  setConfigValue,
  submitDirectReportWithStaffAlertDb,
  touchCampusLastLoginDb,
  unlinkGoogleFromCampusUserDb,
  updateCampusUserProfileDb,
  updateReportWorkflowDb,
  upsertBinDb,
  upsertComplianceLogDb,
  upsertLeaderboardDb,
  upsertNotificationDb,
  upsertReportDb,
  upsertRewardDb,
} from './server/db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_PROJECT_ID = (() => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || 'spring-vector-w2sm5';
  } catch {
    return 'spring-vector-w2sm5';
  }
})();
const BOOTSTRAPPED_ADMIN_EMAIL = 'rajanishyadav250@gmail.com';

const PORT = Number(process.env.PORT) || 3000;
const AUTHORITY_SESSION_SECRET =
  process.env.AUTHORITY_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const STAFF_SESSION_SECRET =
  process.env.STAFF_SESSION_SECRET ||
  process.env.AUTHORITY_SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');
const CAMPUS_SESSION_SECRET =
  process.env.CAMPUS_SESSION_SECRET ||
  process.env.AUTHORITY_SESSION_SECRET ||
  crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const CAMPUS_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let claimedAuthorityHash: string | null = getConfigValue('authority_passcode_hash');
let claimedStaffHash: string | null = getConfigValue('staff_passcode_hash');
const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>();

function getAuthorityMode(): 'env' | 'claimed' | 'unclaimed' {
  if (process.env.AUTHORITY_PASSCODE && process.env.AUTHORITY_PASSCODE.trim().length >= 4) {
    return 'env';
  }
  if (claimedAuthorityHash) {
    return 'claimed';
  }
  return 'unclaimed';
}

function getStaffMode(): 'env' | 'claimed' | 'unclaimed' {
  const envPass = process.env.ADMIN_PASSCODE || process.env.STAFF_PASSCODE;
  if (envPass && envPass.trim().length >= 4) {
    return 'env';
  }
  if (claimedStaffHash) {
    return 'claimed';
  }
  return 'unclaimed';
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifySecretAgainstEnvOrClaim(
  candidate: string,
  envValue: string | undefined,
  claimedHash: string | null
): 'env' | 'claimed' | null {
  const envSecret = envValue?.trim();
  if (envSecret && envSecret.length >= 4) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envSecret).digest();
    return crypto.timingSafeEqual(a, b) ? 'env' : null;
  }

  if (claimedHash) {
    const parts = claimedHash.split(':');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return null;
    const [, salt, expectedHex] = parts;
    const derived = crypto.scryptSync(candidate, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return null;
    return crypto.timingSafeEqual(derived, expected) ? 'claimed' : null;
  }

  return null;
}

function verifyPasscodeTimingSafe(candidate: string): 'env' | 'claimed' | null {
  return verifySecretAgainstEnvOrClaim(
    candidate,
    process.env.AUTHORITY_PASSCODE,
    claimedAuthorityHash
  );
}

function verifyStaffPasscodeTimingSafe(candidate: string): 'env' | 'claimed' | null {
  return verifySecretAgainstEnvOrClaim(
    candidate,
    process.env.ADMIN_PASSCODE || process.env.STAFF_PASSCODE,
    claimedStaffHash
  );
}

function signAuthorityToken(payload: {
  authorityName: string;
  designation: string;
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTHORITY_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function signStaffToken(payload: {
  staffName: string;
  roleTitle: string;
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', STAFF_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function signCampusToken(payload: {
  uid: string;
  displayName: string;
  roleType: string;
  exp: number;
}): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', CAMPUS_SESSION_SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyTokenWithSecret<T extends { exp?: number }>(
  token: string,
  secret: string
): T | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    if (typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function verifyAuthorityToken(token: string): {
  authorityName: string;
  designation: string;
  exp: number;
} | null {
  const parsed = verifyTokenWithSecret<{
    authorityName?: string;
    designation?: string;
    exp?: number;
  }>(token, AUTHORITY_SESSION_SECRET);
  if (!parsed || typeof parsed.authorityName !== 'string') return null;
  return {
    authorityName: parsed.authorityName,
    designation: parsed.designation || 'Higher Authority',
    exp: parsed.exp!,
  };
}

function verifyStaffToken(token: string): {
  staffName: string;
  roleTitle: string;
  exp: number;
} | null {
  const parsed = verifyTokenWithSecret<{
    staffName?: string;
    roleTitle?: string;
    exp?: number;
  }>(token, STAFF_SESSION_SECRET);
  if (!parsed || typeof parsed.staffName !== 'string') return null;
  return {
    staffName: parsed.staffName,
    roleTitle: parsed.roleTitle || 'Campus Staff / Admin',
    exp: parsed.exp!,
  };
}

function verifyCampusToken(token: string): {
  uid: string;
  displayName: string;
  roleType: string;
  exp: number;
} | null {
  const parsed = verifyTokenWithSecret<{
    uid?: string;
    displayName?: string;
    roleType?: string;
    exp?: number;
  }>(token, CAMPUS_SESSION_SECRET);
  if (!parsed || typeof parsed.uid !== 'string' || parsed.uid.trim().length < 3) {
    return null;
  }
  return {
    uid: parsed.uid.trim(),
    displayName: parsed.displayName || 'SCITR Student',
    roleType: parsed.roleType || 'Student',
    exp: parsed.exp!,
  };
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number; fetchedAt: number } = {
  certs: {},
  expiresAt: 0,
  fetchedAt: 0,
};

async function fetchGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && Object.keys(cachedGoogleCerts.certs).length > 0 && cachedGoogleCerts.expiresAt > now) {
    return cachedGoogleCerts.certs;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { method: 'GET' }
  );
  if (!res.ok) {
    throw new Error('Unable to fetch Google authentication certificates.');
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + ttlMs,
    fetchedAt: now,
  };
  return certs;
}

interface VerifiedFirebaseGoogleClaims {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
}

async function verifyFirebaseGoogleIdToken(
  idToken: string
): Promise<VerifiedFirebaseGoogleClaims | null> {
  try {
    const parts = idToken.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
      return null;
    }

    let certs = await fetchGoogleSecureTokenCerts(false);
    let certPem = certs[header.kid];
    if (!certPem && Date.now() - cachedGoogleCerts.fetchedAt > 60_000) {
      certs = await fetchGoogleSecureTokenCerts(true);
      certPem = certs[header.kid];
    }
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(certPem, Buffer.from(sigB64, 'base64url'));
    if (!signatureValid) return null;

    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
      firebase?: { sign_in_provider?: string };
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (claims.aud !== FIREBASE_PROJECT_ID) return null;
    if (claims.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof claims.sub !== 'string' || !claims.sub.trim() || claims.sub.length > 128) return null;
    if (typeof claims.exp !== 'number' || claims.exp <= nowSec) return null;
    if (typeof claims.iat !== 'number' || claims.iat > nowSec + 300) return null;
    if (claims.firebase?.sign_in_provider === 'anonymous') return null;
    if (typeof claims.email !== 'string' || !claims.email.includes('@')) return null;

    return {
      uid: claims.sub.trim(),
      email: claims.email.trim(),
      emailVerified: Boolean(claims.email_verified),
      displayName: (claims.name || claims.email.split('@')[0] || 'SCITR Student').trim(),
    };
  } catch {
    return null;
  }
}

function normalizeCollegeStudentIdServer(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function isValidCollegeStudentIdServer(raw: string): boolean {
  const clean = normalizeCollegeStudentIdServer(raw);
  return clean.length >= 4 && clean.length <= 20 && /^[A-Z0-9]+$/.test(clean) && /\d/.test(clean);
}

async function extractVerifiedCaller(req: express.Request): Promise<{
  campusToken: ReturnType<typeof verifyCampusToken>;
  staffToken: ReturnType<typeof verifyStaffToken>;
  authorityToken: ReturnType<typeof verifyAuthorityToken>;
  googleClaims: VerifiedFirebaseGoogleClaims | null;
}> {
  const authHeader = req.headers.authorization;
  const bearer =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const xStaffHeader =
    typeof req.headers['x-staff-token'] === 'string'
      ? req.headers['x-staff-token'].trim()
      : '';

  const campusToken = bearer ? verifyCampusToken(bearer) : null;
  const staffToken =
    (bearer ? verifyStaffToken(bearer) : null) ||
    (xStaffHeader ? verifyStaffToken(xStaffHeader) : null);
  const authorityToken = bearer ? verifyAuthorityToken(bearer) : null;

  let googleClaims: VerifiedFirebaseGoogleClaims | null = null;
  if (!campusToken && !staffToken && !authorityToken && bearer && bearer.split('.').length === 3) {
    googleClaims = await verifyFirebaseGoogleIdToken(bearer);
  }
  return { campusToken, staffToken, authorityToken, googleClaims };
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const record = failedAttemptsByIp.get(key);
  if (!record || record.resetAt < now) {
    return true;
  }
  return record.count < 12;
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const record = failedAttemptsByIp.get(key);
  if (!record || record.resetAt < now) {
    failedAttemptsByIp.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    record.count += 1;
  }
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '32mb' }));
  app.use((err: { type?: string; status?: number }, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'Uploaded data exceeds the 20MB file limit (32MB request envelope). Please use a smaller file.',
      });
      return;
    }
    next(err);
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, database: 'sqlite+firestore', counts: getDatabaseStats() });
  });

  // Upload verified images up to 20MB to disk-backed storage (.data/uploads)
  app.post('/api/media/upload', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
      res.status(401).json({ error: 'Sign in as a Student or Staff member to upload images.' });
      return;
    }
    const { dataUrl } = req.body as { dataUrl?: unknown };
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Provide a valid image data URL.' });
      return;
    }
    if (dataUrl.length > MAX_DATA_URL_LENGTH) {
      res.status(413).json({ error: 'Image exceeds the 20MB upload limit.' });
      return;
    }
    try {
      const saved = saveMediaDataUrlToDisk(dataUrl);
      res.status(201).json({
        ok: true,
        url: saved.url,
        sizeBytes: saved.sizeBytes,
        mimeType: saved.mimeType,
        maxBytes: MAX_UPLOAD_BYTES,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save uploaded image.';
      const status = /20MB/i.test(msg) ? 413 : 400;
      res.status(status).json({ error: msg });
    }
  });

  // Serve stored images safely with strict filename validation & nosniff header
  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    const match = /^([a-f0-9-]+)\.(jpg|png|webp|gif)$/.exec(filename);
    if (!match) {
      res.status(400).json({ error: 'Invalid media filename.' });
      return;
    }
    const uploadsDir = getUploadsDir();
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(`${path.resolve(uploadsDir)}${path.sep}`)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    const mimeByExt: Record<string, string> = {
      jpg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      gif: 'image/gif',
    };
    res.setHeader('Content-Type', mimeByExt[match[2]] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  app.get('/api/authority/status', (_req, res) => {
    const mode = getAuthorityMode();
    res.json({
      configured: mode !== 'unclaimed',
      mode,
    });
  });

  app.post('/api/authority/setup', (req, res) => {
    const clientIp = `authority:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes.' });
      return;
    }

    const mode = getAuthorityMode();
    if (mode !== 'unclaimed') {
      res.status(409).json({
        error: 'Authority watch passcode is already configured.',
      });
      return;
    }

    const { passcode, authorityName, designation } = req.body as {
      passcode?: unknown;
      authorityName?: unknown;
      designation?: unknown;
    };

    if (typeof passcode !== 'string' || passcode.trim().length < 6 || passcode.trim().length > 64) {
      res.status(400).json({
        error: 'Passcode must be between 6 and 64 characters.',
      });
      return;
    }

    const cleanPasscode = passcode.trim();
    const cleanName =
      typeof authorityName === 'string' && authorityName.trim().length >= 2
        ? authorityName.trim().slice(0, 80)
        : 'Campus Oversight Authority';
    const cleanDesignation =
      typeof designation === 'string' && designation.trim().length >= 2
        ? designation.trim().slice(0, 60)
        : 'Principal / Management';

    claimedAuthorityHash = hashPasscode(cleanPasscode);
    setConfigValue('authority_passcode_hash', claimedAuthorityHash);

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    const token = signAuthorityToken({
      authorityName: cleanName,
      designation: cleanDesignation,
      exp: expiresAt,
    });

    const startedAt = new Date(now).toISOString();
    insertWatchLog({
      id: `watch-${now}-${crypto.randomBytes(2).toString('hex')}`,
      authorityName: cleanName,
      designation: cleanDesignation,
      verifiedMode: 'claimed',
      startedAt,
    });

    res.json({
      token,
      session: {
        authorityName: cleanName,
        designation: cleanDesignation,
        verifiedAt: startedAt,
        expiresAt: new Date(expiresAt).toISOString(),
      },
    });
  });

  app.post('/api/authority/login', (req, res) => {
    const clientIp = `authority:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes.' });
      return;
    }

    const mode = getAuthorityMode();
    if (mode === 'unclaimed') {
      res.status(409).json({
        error: 'No authority watch passcode is configured yet. Set one up first.',
      });
      return;
    }

    const { passcode, authorityName, designation } = req.body as {
      passcode?: unknown;
      authorityName?: unknown;
      designation?: unknown;
    };

    if (typeof passcode !== 'string' || passcode.trim().length < 4 || passcode.trim().length > 64) {
      res.status(400).json({ error: 'Enter a valid secret passcode.' });
      return;
    }

    const matchedMode = verifyPasscodeTimingSafe(passcode.trim());
    if (!matchedMode) {
      recordFailedAttempt(clientIp);
      res.status(401).json({ error: 'Invalid Higher Authority watch passcode.' });
      return;
    }

    failedAttemptsByIp.delete(clientIp);

    const cleanName =
      typeof authorityName === 'string' && authorityName.trim().length >= 2
        ? authorityName.trim().slice(0, 80)
        : 'Campus Oversight Authority';
    const cleanDesignation =
      typeof designation === 'string' && designation.trim().length >= 2
        ? designation.trim().slice(0, 60)
        : 'Higher Authority';

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    const token = signAuthorityToken({
      authorityName: cleanName,
      designation: cleanDesignation,
      exp: expiresAt,
    });

    const startedAt = new Date(now).toISOString();
    insertWatchLog({
      id: `watch-${now}-${crypto.randomBytes(2).toString('hex')}`,
      authorityName: cleanName,
      designation: cleanDesignation,
      verifiedMode: matchedMode,
      startedAt,
    });

    res.json({
      token,
      session: {
        authorityName: cleanName,
        designation: cleanDesignation,
        verifiedAt: startedAt,
        expiresAt: new Date(expiresAt).toISOString(),
      },
    });
  });

  app.get('/api/authority/watch-log', (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const verified = token ? verifyAuthorityToken(token) : null;
    if (!verified) {
      res.status(401).json({ error: 'Unauthorized oversight session.' });
      return;
    }
    res.json({ logs: listWatchLogs(50) });
  });

  app.get('/api/db/authority-snapshot', (req, res) => {
    const authHeader = req.headers.authorization;
    const token =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const verified = token ? verifyAuthorityToken(token) : null;
    if (!verified) {
      res.status(401).json({ error: 'Unauthorized oversight session.' });
      return;
    }
    res.json(getAuthoritySnapshotDb());
  });

  app.post('/api/db/sync', async (req, res) => {
    try {
      const caller = await extractVerifiedCaller(req);
      if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
        res.status(401).json({ error: 'Authentication required to sync campus records.' });
        return;
      }
      const isPrivilegedStaff =
        Boolean(caller.staffToken) ||
        (Boolean(caller.googleClaims?.emailVerified) &&
          caller.googleClaims?.email === BOOTSTRAPPED_ADMIN_EMAIL);
      const callerUid = caller.campusToken?.uid || caller.googleClaims?.uid || '';

      const { entity, payload } = req.body as {
        entity?: unknown;
        payload?: Record<string, unknown>;
      };

      if (typeof entity !== 'string' || !payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid database sync payload.' });
        return;
      }

      const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;

      if (entity === 'report') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid report id.' });
          return;
        }
        upsertReportDb({
          id,
          reporterUid: String(payload.reporterUid || ''),
          reporterName: String(payload.reporterName || 'SCITR Member'),
          zone: String(payload.zone || 'Main Academic Block'),
          blockFloor: typeof payload.blockFloor === 'string' ? payload.blockFloor : '',
          isEmergency: Boolean(payload.isEmergency),
          captureMeta:
            payload.captureMeta && typeof payload.captureMeta === 'object'
              ? (payload.captureMeta as Record<string, unknown>)
              : null,
          studentVerifyNote:
            typeof payload.studentVerifyNote === 'string' ? payload.studentVerifyNote : '',
          title: String(payload.title || 'Campus Waste Report'),
          description: String(payload.description || ''),
          wasteCategory: String(payload.wasteCategory || 'dry'),
          severity: String(payload.severity || 'medium'),
          lat: Number(payload.lat) || 17.2347,
          lng: Number(payload.lng) || 80.0550,
          photoDataUrl: String(payload.photoDataUrl || ''),
          aiAnalysis: String(payload.aiAnalysis || ''),
          status: String(payload.status || 'reported'),
          resolutionNote: String(payload.resolutionNote || ''),
          resolutionPhotoDataUrl: String(payload.resolutionPhotoDataUrl || ''),
          verifiedByUid: String(payload.verifiedByUid || ''),
          createdAtMs: Number(payload.createdAtMs) || undefined,
          updatedAtMs: Number(payload.updatedAtMs) || undefined,
        });
      } else if (entity === 'bin') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid bin id.' });
          return;
        }
        upsertBinDb({
          id,
          name: isPrivilegedStaff && typeof payload.name === 'string' ? payload.name : undefined,
          zone: isPrivilegedStaff && typeof payload.zone === 'string' ? payload.zone : undefined,
          lat: isPrivilegedStaff && typeof payload.lat === 'number' ? payload.lat : undefined,
          lng: isPrivilegedStaff && typeof payload.lng === 'number' ? payload.lng : undefined,
          categories:
            isPrivilegedStaff && Array.isArray(payload.categories)
              ? payload.categories.map(String)
              : undefined,
          fillLevel: Number(payload.fillLevel) || 0,
          status: String(payload.status || 'normal'),
          markEmptied: isPrivilegedStaff ? Boolean(payload.markEmptied) : false,
        });
      } else if (entity === 'compliance_log') {
        if (!isPrivilegedStaff) {
          res.status(403).json({ error: 'Staff authorization required for compliance logs.' });
          return;
        }
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid compliance log id.' });
          return;
        }
        upsertComplianceLogDb({
          id,
          dateStr: String(payload.dateStr || ''),
          wetKg: Number(payload.wetKg) || 0,
          dryKg: Number(payload.dryKg) || 0,
          sanitaryKg: Number(payload.sanitaryKg) || 0,
          hazardousKg: Number(payload.hazardousKg) || 0,
          compostedOnSiteKg: Number(payload.compostedOnSiteKg) || 0,
          compostYieldKg: Number(payload.compostYieldKg) || 0,
          owcStatus: String(payload.owcStatus || 'operational'),
          segregationRate: Number(payload.segregationRate) || 0,
          loggedByUid: String(payload.loggedByUid || ''),
          loggedByName: String(payload.loggedByName || 'SCIT Staff'),
          notes: String(payload.notes || ''),
          verifiedForAudit: Boolean(payload.verifiedForAudit),
        });
      } else if (entity === 'notification') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid notification id.' });
          return;
        }
        upsertNotificationDb({
          id,
          targetRole: String(payload.targetRole || 'staff'),
          type: String(payload.type || 'new_report'),
          reportId: String(payload.reportId || ''),
          zone: String(payload.zone || ''),
          title: String(payload.title || ''),
          message: String(payload.message || ''),
          severity: String(payload.severity || 'medium'),
          actorUid: callerUid || String(payload.actorUid || ''),
          actorName: String(payload.actorName || 'SCITR Member'),
          read: isPrivilegedStaff ? Boolean(payload.read) : false,
        });
      } else if (entity === 'notification_read') {
        if (!isPrivilegedStaff) {
          res.status(403).json({ error: 'Staff authorization required.' });
          return;
        }
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid notification id.' });
          return;
        }
        markNotificationReadDb(id);
      } else if (entity === 'leaderboard') {
        const uid = typeof payload.uid === 'string' ? payload.uid : '';
        if (!idPattern.test(uid)) {
          res.status(400).json({ error: 'Invalid leaderboard uid.' });
          return;
        }
        if (!isPrivilegedStaff && callerUid && uid !== callerUid) {
          res.status(403).json({ error: 'Cannot modify another student leaderboard record.' });
          return;
        }
        upsertLeaderboardDb({
          uid,
          displayName: String(payload.displayName || 'SCIT Member'),
          studentId: typeof payload.studentId === 'string' ? payload.studentId : '',
          department: String(payload.department || 'B.Tech CSE'),
          greenPoints: Number(payload.greenPoints) || 0,
          reportsCount: Number(payload.reportsCount) || 0,
          verifiedCount: Number(payload.verifiedCount) || 0,
          badges: Array.isArray(payload.badges) ? payload.badges.map(String) : [],
        });
      } else if (entity === 'reward') {
        const id = typeof payload.id === 'string' ? payload.id : '';
        if (!idPattern.test(id)) {
          res.status(400).json({ error: 'Invalid reward id.' });
          return;
        }
        const userUid = String(payload.userUid || '');
        if (!isPrivilegedStaff && callerUid && userUid !== callerUid) {
          res.status(403).json({ error: 'Cannot modify another student reward record.' });
          return;
        }
        upsertRewardDb({
          id,
          userUid,
          userName: String(payload.userName || 'SCIT Member'),
          rewardId: String(payload.rewardId || ''),
          rewardTitle: String(payload.rewardTitle || ''),
          vendor: String(payload.vendor || 'SCIT Campus Cafe'),
          pointsCost: Number(payload.pointsCost) || 0,
          voucherCode: String(payload.voucherCode || ''),
          status: String(payload.status || 'active'),
        });
      } else {
        res.status(400).json({ error: 'Unsupported database entity type.' });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Database sync failed.',
      });
    }
  });

  app.get('/api/staff/status', (_req, res) => {
    const mode = getStaffMode();
    res.json({
      configured: mode !== 'unclaimed',
      mode,
    });
  });

  app.post('/api/staff/setup', (req, res) => {
    const clientKey = `staff:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes.' });
      return;
    }

    const mode = getStaffMode();
    if (mode !== 'unclaimed') {
      res.status(409).json({
        error: 'Staff & Admin password is already configured.',
      });
      return;
    }

    const { passcode, staffName, roleTitle } = req.body as {
      passcode?: unknown;
      staffName?: unknown;
      roleTitle?: unknown;
    };

    if (typeof passcode !== 'string' || passcode.trim().length < 6 || passcode.trim().length > 64) {
      res.status(400).json({
        error: 'Staff & Admin password must be between 6 and 64 characters.',
      });
      return;
    }

    const cleanPasscode = passcode.trim();
    const cleanName =
      typeof staffName === 'string' && staffName.trim().length >= 2
        ? staffName.trim().slice(0, 80)
        : 'SCIT Staff Member';
    const cleanRole =
      typeof roleTitle === 'string' && roleTitle.trim().length >= 2
        ? roleTitle.trim().slice(0, 60)
        : 'Campus Staff / Admin';

    claimedStaffHash = hashPasscode(cleanPasscode);
    setConfigValue('staff_passcode_hash', claimedStaffHash);

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    const token = signStaffToken({
      staffName: cleanName,
      roleTitle: cleanRole,
      exp: expiresAt,
    });

    res.json({
      token,
      session: {
        staffName: cleanName,
        roleTitle: cleanRole,
        verifiedAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
      },
    });
  });

  app.post('/api/staff/login', (req, res) => {
    const clientKey = `staff:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({ error: 'Too many failed attempts. Please wait 15 minutes.' });
      return;
    }

    const mode = getStaffMode();
    if (mode === 'unclaimed') {
      res.status(409).json({
        error: 'No Staff & Admin password is configured yet. Set one up first.',
      });
      return;
    }

    const { passcode, staffName, roleTitle } = req.body as {
      passcode?: unknown;
      staffName?: unknown;
      roleTitle?: unknown;
    };

    if (typeof passcode !== 'string' || passcode.trim().length < 4 || passcode.trim().length > 64) {
      res.status(400).json({ error: 'Enter a valid Staff / Admin password.' });
      return;
    }

    const matchedMode = verifyStaffPasscodeTimingSafe(passcode.trim());
    if (!matchedMode) {
      recordFailedAttempt(clientKey);
      res.status(401).json({ error: 'Invalid Staff / Admin password.' });
      return;
    }

    failedAttemptsByIp.delete(clientKey);

    const cleanName =
      typeof staffName === 'string' && staffName.trim().length >= 2
        ? staffName.trim().slice(0, 80)
        : 'SCIT Staff Member';
    const cleanRole =
      typeof roleTitle === 'string' && roleTitle.trim().length >= 2
        ? roleTitle.trim().slice(0, 60)
        : 'Campus Staff / Admin';

    const now = Date.now();
    const expiresAt = now + SESSION_TTL_MS;
    const token = signStaffToken({
      staffName: cleanName,
      roleTitle: cleanRole,
      exp: expiresAt,
    });

    res.json({
      token,
      session: {
        staffName: cleanName,
        roleTitle: cleanRole,
        verifiedAt: new Date(now).toISOString(),
        expiresAt: new Date(expiresAt).toISOString(),
      },
    });
  });

  // Google Sign-In is permitted only for Google accounts already linked to a College Student ID
  app.post('/api/auth/google', async (req, res) => {
    const clientKey = `google-auth:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({ error: 'Too many authentication attempts. Please wait a few minutes.' });
      return;
    }

    const { idToken } = req.body as { idToken?: unknown };
    if (typeof idToken !== 'string' || idToken.trim().length < 20) {
      res.status(400).json({ error: 'Missing Google authentication token.' });
      return;
    }

    const claims = await verifyFirebaseGoogleIdToken(idToken.trim());
    if (!claims || !claims.emailVerified) {
      recordFailedAttempt(clientKey);
      res.status(401).json({
        error: 'Google authentication could not be verified. Please sign in with a verified Google account.',
      });
      return;
    }

    const linkedUser = getLinkedGoogleCampusUserDb(claims.uid);
    if (!linkedUser) {
      res.status(403).json({
        error: 'Please sign in with your College Student ID first, then connect your Google account from your Profile.',
        code: 'COLLEGE_ID_REQUIRED',
      });
      return;
    }

    touchCampusLastLoginDb(linkedUser.uid);
    const freshUser = getCampusUserByUidDb(linkedUser.uid) || linkedUser;
    const exp = Date.now() + CAMPUS_SESSION_TTL_MS;
    const token = signCampusToken({
      uid: freshUser.uid,
      displayName: freshUser.displayName,
      roleType: 'Student',
      exp,
    });

    failedAttemptsByIp.delete(clientKey);
    res.json({
      token,
      profile: freshUser,
      isBootstrappedAdmin: claims.email === BOOTSTRAPPED_ADMIN_EMAIL,
      expiresAt: new Date(exp).toISOString(),
    });
  });

  // Connect a verified Google Account AFTER the student has logged in with their College Student ID
  app.post('/api/campus/link-google', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken?.uid) {
      res.status(401).json({
        error: 'Please sign in with your College Student ID first before connecting Google.',
      });
      return;
    }

    const { idToken } = req.body as { idToken?: unknown };
    if (typeof idToken !== 'string' || idToken.trim().length < 20) {
      res.status(400).json({ error: 'Missing Google authentication token.' });
      return;
    }

    const claims = await verifyFirebaseGoogleIdToken(idToken.trim());
    if (!claims || !claims.emailVerified) {
      res.status(401).json({
        error: 'Google account verification failed. Please choose a verified Google account.',
      });
      return;
    }

    try {
      const updated = linkGoogleToCampusUserDb({
        campusUid: caller.campusToken.uid,
        googleUid: claims.uid,
        googleEmail: claims.email,
      });
      const exp = Date.now() + CAMPUS_SESSION_TTL_MS;
      const token = signCampusToken({
        uid: updated.uid,
        displayName: updated.displayName,
        roleType: 'Student',
        exp,
      });
      res.json({
        token,
        profile: updated,
        googleEmail: claims.email,
        isBootstrappedAdmin: claims.email === BOOTSTRAPPED_ADMIN_EMAIL,
        expiresAt: new Date(exp).toISOString(),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'GOOGLE_ALREADY_LINKED') {
        res.status(409).json({
          error: 'That Google account is already connected to another Student ID.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'ACCOUNT_NOT_FOUND') {
        res.status(404).json({ error: 'Student ID account not found.' });
        return;
      }
      res.status(500).json({ error: 'Unable to link Google account right now.' });
    }
  });

  app.post('/api/campus/unlink-google', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken?.uid) {
      res.status(401).json({ error: 'Please sign in with your College Student ID first.' });
      return;
    }
    try {
      const updated = unlinkGoogleFromCampusUserDb(caller.campusToken.uid);
      if (!updated) {
        res.status(404).json({ error: 'Student ID account not found.' });
        return;
      }
      res.json({ ok: true, profile: updated });
    } catch (err) {
      if (err instanceof Error && err.message === 'PASSWORD_REQUIRED') {
        res.status(400).json({
          error: 'Cannot disconnect Google until a Student ID password is set.',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to disconnect Google account.' });
    }
  });

  // Real-World College Student ID Registration (scrypt hashed password, unique Roll No. / Student ID)
  app.post('/api/campus/register', (req, res) => {
    const clientKey = `campus-register:${req.ip || 'unknown'}`;
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({ error: 'Too many registration attempts. Please wait 15 minutes.' });
      return;
    }

    const { studentId, displayName, department, yearOfStudy, collegeEmail, password } = req.body as {
      studentId?: unknown;
      displayName?: unknown;
      department?: unknown;
      yearOfStudy?: unknown;
      collegeEmail?: unknown;
      password?: unknown;
    };

    const rawId = typeof studentId === 'string' ? studentId.trim() : '';
    const cleanName = typeof displayName === 'string' ? displayName.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';
    const cleanEmail = typeof collegeEmail === 'string' ? collegeEmail.trim() : '';

    if (!isValidCollegeStudentIdServer(rawId)) {
      res.status(400).json({
        error: 'Enter a valid SCITR College Student ID (4–20 characters with digits, e.g. 24K11A0501).',
      });
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Enter your full name (2–80 characters).' });
      return;
    }
    if (cleanPassword.length < 6 || cleanPassword.length > 72) {
      res.status(400).json({ error: 'Password must be between 6 and 72 characters.' });
      return;
    }
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid email address or leave email blank.' });
      return;
    }

    const normalizedId = normalizeCollegeStudentIdServer(rawId);
    const passwordHash = hashPasscode(cleanPassword);

    try {
      const user = registerStudentAccountDb({
        studentId: normalizedId,
        displayName: cleanName,
        department: typeof department === 'string' ? department : 'B.Tech CSE',
        yearOfStudy: typeof yearOfStudy === 'string' ? yearOfStudy : '1st Year',
        collegeEmail: cleanEmail || undefined,
        passwordHash,
      });

      const exp = Date.now() + CAMPUS_SESSION_TTL_MS;
      const token = signCampusToken({
        uid: user.uid,
        displayName: user.displayName,
        roleType: 'Student',
        exp,
      });

      res.status(201).json({
        token,
        profile: user,
        expiresAt: new Date(exp).toISOString(),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'GOOGLE_LINKED') {
        recordFailedAttempt(clientKey);
        res.status(409).json({
          error: `Student ID ${normalizedId} is already registered without a password. Contact campus support to reset access.`,
        });
        return;
      }
      if (err instanceof Error && err.message === 'ALREADY_REGISTERED') {
        recordFailedAttempt(clientKey);
        res.status(409).json({
          error: `Student ID ${normalizedId} is already registered. Please sign in with your password.`,
        });
        return;
      }
      res.status(500).json({ error: 'Unable to register student account.' });
    }
  });

  // Real-World College Student ID or College Email Sign-In (verifies scrypt password hash with timingSafeEqual)
  app.post('/api/campus/login', (req, res) => {
    const { studentId, password } = req.body as {
      studentId?: unknown;
      password?: unknown;
    };

    const rawId = typeof studentId === 'string' ? studentId.trim() : '';
    const cleanPassword = typeof password === 'string' ? password : '';
    const isEmail = rawId.includes('@');
    const normalizedIdentifier = isEmail
      ? rawId.toLowerCase()
      : normalizeCollegeStudentIdServer(rawId);

    const ipKey = `campus-login:${req.ip || 'unknown'}`;
    const idKey = `campus-login-id:${normalizedIdentifier || 'empty'}`;
    if (!checkRateLimit(ipKey) || !checkRateLimit(idKey)) {
      res.status(429).json({ error: 'Too many failed login attempts. Please wait 15 minutes.' });
      return;
    }

    if (isEmail) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedIdentifier)) {
        res.status(400).json({
          error: 'Enter a valid College Email address or Student ID (e.g. 24K11A0501).',
        });
        return;
      }
    } else if (!isValidCollegeStudentIdServer(rawId)) {
      res.status(400).json({
        error: 'Enter a valid College Student ID (4–20 letters/numbers with digits, e.g. 24K11A0501) or your registered college email.',
      });
      return;
    }

    if (cleanPassword.length < 1 || cleanPassword.length > 72) {
      res.status(400).json({ error: 'Enter your Student ID password.' });
      return;
    }

    const record = getCampusAuthRecordByStudentIdDb(normalizedIdentifier);
    if (!record) {
      recordFailedAttempt(ipKey);
      recordFailedAttempt(idKey);
      res.status(401).json({
        error: isEmail
          ? `No registered Student ID account found for ${normalizedIdentifier}. Switch to Register Student ID first.`
          : `No registered account found for Student ID ${normalizedIdentifier}. Switch to Register Student ID first.`,
      });
      return;
    }
    if (!record.passwordHash) {
      res.status(401).json({
        error: `${isEmail ? normalizedIdentifier : `Student ID ${normalizedIdentifier}`} does not have a Student ID password set yet. Contact campus support to restore access.`,
      });
      return;
    }

    const verified = verifySecretAgainstEnvOrClaim(cleanPassword, undefined, record.passwordHash);
    if (!verified) {
      recordFailedAttempt(ipKey);
      recordFailedAttempt(idKey);
      res.status(401).json({ error: 'Invalid College Student ID or password.' });
      return;
    }

    failedAttemptsByIp.delete(ipKey);
    failedAttemptsByIp.delete(idKey);
    touchCampusLastLoginDb(record.user.uid);
    const freshUser = getCampusUserByUidDb(record.user.uid) || record.user;

    const exp = Date.now() + CAMPUS_SESSION_TTL_MS;
    const token = signCampusToken({
      uid: freshUser.uid,
      displayName: freshUser.displayName,
      roleType: freshUser.roleType || 'Student',
      exp,
    });

    res.json({
      token,
      profile: freshUser,
      expiresAt: new Date(exp).toISOString(),
    });
  });

  // Authenticated Campus Report Submission (Students, Staff, Google-verified users; compulsory 300m geofence)
  const qrRateMap = new Map<string, { count: number; resetAt: number }>();
  app.post('/api/public/qr-report', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
      res.status(401).json({ error: 'Sign in as a Student or Staff member to submit a campus report.' });
      return;
    }

    const ipKey = `qr:${req.ip || 'unknown'}`;
    const now = Date.now();
    const rate = qrRateMap.get(ipKey);
    if (rate && rate.resetAt > now && rate.count >= 25) {
      res.status(429).json({ error: 'Too many reports submitted. Please wait a few minutes.' });
      return;
    }
    if (!rate || rate.resetAt <= now) {
      qrRateMap.set(ipKey, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      rate.count += 1;
    }

    const body = req.body as {
      zone?: unknown;
      blockFloor?: unknown;
      isEmergency?: unknown;
      captureMeta?: Record<string, unknown>;
      title?: unknown;
      description?: unknown;
      wasteCategory?: unknown;
      severity?: unknown;
      lat?: unknown;
      lng?: unknown;
      photoDataUrl?: unknown;
      aiAnalysis?: unknown;
      reporterName?: unknown;
      reporterRole?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const zone = typeof body.zone === 'string' ? body.zone.trim() : '';
    const photoDataUrl = typeof body.photoDataUrl === 'string' ? body.photoDataUrl : '';
    if (title.length < 3 || zone.length < 2) {
      res.status(400).json({ error: 'Place name and issue summary (min 3 characters) are required.' });
      return;
    }
    if (!photoDataUrl.startsWith('data:image/') && !/^\/api\/media\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(photoDataUrl)) {
      res.status(400).json({ error: 'Live camera photo proof is required.' });
      return;
    }
    if (photoDataUrl.length > MAX_DATA_URL_LENGTH) {
      res.status(413).json({ error: 'Photo exceeds the 20MB storage limit. Please choose a smaller image.' });
      return;
    }

    const lat = typeof body.lat === 'number' ? body.lat : Number(body.lat);
    const lng = typeof body.lng === 'number' ? body.lng : Number(body.lng);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      res.status(400).json({
        error: 'Valid live GPS coordinates are compulsory to submit a campus report.',
      });
      return;
    }

    const CAMPUS_LAT = 17.2347;
    const CAMPUS_LNG = 80.0550;
    const MAX_CAMPUS_RADIUS_M = 300;
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(CAMPUS_LAT - lat);
    const dLng = toRad(CAMPUS_LNG - lng);
    const haversineA =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat)) *
        Math.cos(toRad(CAMPUS_LAT)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const distanceMeters = Math.round(
      6371000 * 2 * Math.atan2(Math.sqrt(haversineA), Math.sqrt(1 - haversineA))
    );

    if (distanceMeters > MAX_CAMPUS_RADIUS_M) {
      res.status(403).json({
        error: `Compulsory location check failed: you are ${distanceMeters}m away. You must be inside the SCIT college campus (under ${MAX_CAMPUS_RADIUS_M}m) to submit a report.`,
      });
      return;
    }

    const verifiedUid =
      caller.campusToken?.uid ||
      caller.googleClaims?.uid ||
      (caller.staffToken ? 'staff-admin' : '');
    const reporterName =
      caller.campusToken?.displayName ||
      caller.googleClaims?.displayName ||
      caller.staffToken?.staffName ||
      'SCITR Member';
    const reporterUid = verifiedUid;

    const allowedCats = ['wet', 'dry', 'sanitary', 'hazardous'];
    const wasteCategory = allowedCats.includes(String(body.wasteCategory))
      ? String(body.wasteCategory)
      : 'dry';
    const allowedSev = ['low', 'medium', 'high', 'critical'];
    const severity = allowedSev.includes(String(body.severity))
      ? String(body.severity)
      : 'medium';

    const rawMeta =
      body.captureMeta && typeof body.captureMeta === 'object'
        ? (body.captureMeta as Record<string, unknown>)
        : {};
    const captureMeta = {
      captureSource:
        rawMeta.captureSource === 'device_camera_fallback'
          ? 'device_camera_fallback'
          : 'live_camera',
      capturedAtIso:
        typeof rawMeta.capturedAtIso === 'string' && rawMeta.capturedAtIso.trim()
          ? rawMeta.capturedAtIso.trim().slice(0, 40)
          : new Date(now).toISOString(),
      distanceMeters,
      geofenceStatus: 'inside_campus' as const,
    };

    const reportId = `rep-${now}-${crypto.randomBytes(2).toString('hex')}`;
    submitDirectReportWithStaffAlertDb({
      id: reportId,
      reporterUid,
      reporterName,
      zone,
      blockFloor: typeof body.blockFloor === 'string' ? body.blockFloor.trim() : '',
      isEmergency: Boolean(body.isEmergency),
      captureMeta,
      title,
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim()
          : `Direct QR place report at ${zone}.`,
      wasteCategory,
      severity,
      lat,
      lng,
      photoDataUrl,
      aiAnalysis: typeof body.aiAnalysis === 'string' ? body.aiAnalysis : '',
    });

    const updatedUser =
      caller.campusToken?.uid || caller.googleClaims?.uid
        ? getCampusUserByUidDb(caller.campusToken?.uid || caller.googleClaims!.uid)
        : null;
    res.json({
      ok: true,
      reportId,
      reporterName,
      updatedProfile: updatedUser,
    });
  });

  // Authenticated campus feed (reports, bins, compliance logs, leaderboard)
  app.get('/api/public/campus-feed', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken && !caller.staffToken && !caller.authorityToken && !caller.googleClaims) {
      res.status(401).json({ error: 'Sign in as Student, Staff, or Higher Authority to view campus data.' });
      return;
    }
    const snap = getWorkspaceSnapshotDb({
      includeStaffNotifs: false,
      includeAuthorityNotifs: false,
    });
    res.json({
      reports: snap.reports,
      bins: snap.bins,
      logs: snap.logs,
      leaderboard: snap.leaderboard,
    });
  });

  // Authenticated bin overflow / nearly-full flagging
  const publicBinRateMap = new Map<string, { count: number; resetAt: number }>();
  app.post('/api/public/flag-bin', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
      res.status(401).json({ error: 'Sign in as a Student or Staff member to update bin status.' });
      return;
    }

    const ipKey = `bin:${req.ip || 'unknown'}`;
    const now = Date.now();
    const rate = publicBinRateMap.get(ipKey);
    if (rate && rate.resetAt > now && rate.count >= 30) {
      res.status(429).json({ error: 'Too many bin updates. Please try again in a few minutes.' });
      return;
    }
    if (!rate || rate.resetAt <= now) {
      publicBinRateMap.set(ipKey, { count: 1, resetAt: now + 15 * 60 * 1000 });
    } else {
      rate.count += 1;
    }

    const body = req.body as {
      id?: unknown;
      fillLevel?: unknown;
      status?: unknown;
    };
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    const status = String(body.status || '');
    if (!/^[a-zA-Z0-9_-]{3,80}$/.test(id)) {
      res.status(400).json({ error: 'Valid bin station ID is required.' });
      return;
    }
    if (status !== 'nearly_full' && status !== 'overflow') {
      res.status(400).json({ error: 'Students can only flag bins as nearly_full or overflow.' });
      return;
    }
    const clampedFill = Math.min(
      100,
      Math.max(70, Math.round(Number(body.fillLevel) || (status === 'overflow' ? 95 : 80)))
    );
    upsertBinDb({
      id,
      fillLevel: clampedFill,
      status,
      markEmptied: false,
    });
    res.json({ ok: true });
  });

  // Authenticated full workspace snapshot for Student (Google or Student ID) or Verified Staff/Admin
  app.get('/api/db/workspace-snapshot', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
      res.status(401).json({ error: 'Unauthorized campus or staff session.' });
      return;
    }

    const includeStaff = Boolean(caller.staffToken);
    const uid = caller.campusToken?.uid || caller.googleClaims?.uid;
    const snap = getWorkspaceSnapshotDb({
      userUid: uid,
      includeStaffNotifs: includeStaff,
      includeAuthorityNotifs: false,
    });
    res.json(snap);
  });

  // Authenticated Student / Google member actions (verify, escalate, bins, scanner points, rewards, profile)
  app.post('/api/campus/action', async (req, res) => {
    const caller = await extractVerifiedCaller(req);
    const sessionUid = caller.campusToken?.uid || caller.googleClaims?.uid || '';
    if (!sessionUid) {
      res.status(401).json({ error: 'Please sign in with Google or College Student ID to perform this action.' });
      return;
    }

    const user = getCampusUserByUidDb(sessionUid);
    if (!user) {
      res.status(404).json({ error: 'Student profile not found. Please sign in again.' });
      return;
    }

    try {
      const { action, payload } = req.body as {
        action?: unknown;
        payload?: Record<string, unknown>;
      };
      if (typeof action !== 'string' || !payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid campus action payload.' });
        return;
      }

      if (action === 'student_verify') {
        const reportId = String(payload.reportId || '');
        const approved = Boolean(payload.approved);
        const note = String(payload.note || '').trim();
        const ok = updateReportWorkflowDb({
          reportId,
          nextStatus: approved ? 'verified' : 'escalated',
          studentVerifyNote:
            note ||
            (approved
              ? 'Confirmed area is clean.'
              : 'Flagged area as still dirty. Escalated to Higher Authority.'),
          actorUid: user.uid,
          actorName: user.displayName,
        });
        if (!ok) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
        if (approved) {
          awardCampusUserPointsDb(user.uid, 25, 0, 1);
        }
      } else if (action === 'escalate') {
        const reportId = String(payload.reportId || '');
        const reason = String(payload.reason || '').trim();
        const ok = updateReportWorkflowDb({
          reportId,
          nextStatus: 'escalated',
          studentVerifyNote: reason,
          escalateReason: reason,
          actorUid: user.uid,
          actorName: user.displayName,
        });
        if (!ok) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
      } else if (action === 'update_bin') {
        upsertBinDb({
          id: String(payload.id || ''),
          fillLevel: Number(payload.fillLevel) || 0,
          status: String(payload.status || 'overflow'),
          markEmptied: Boolean(payload.markEmptied),
        });
      } else if (action === 'scanner_points') {
        const pts = Math.min(10, Math.max(1, Number(payload.points) || 2));
        awardCampusUserPointsDb(user.uid, pts, 0, 0);
      } else if (action === 'complete_module') {
        const moduleId = String(payload.moduleId || '').slice(0, 64);
        const pts = Math.min(50, Math.max(5, Number(payload.points) || 20));
        if (moduleId && !user.completedModules.includes(moduleId)) {
          awardCampusUserPointsDb(user.uid, pts, 0, 0, moduleId);
        }
      } else if (action === 'redeem_reward') {
        const result = redeemCampusRewardDb({
          uid: user.uid,
          rewardId: String(payload.rewardId || ''),
          rewardTitle: String(payload.rewardTitle || ''),
          vendor: String(payload.vendor || 'SCIT Campus Cafe'),
          pointsCost: Math.max(10, Number(payload.pointsCost) || 50),
          codePrefix: String(payload.codePrefix || 'SCIT'),
        });
        res.json({ ok: true, voucherCode: result.voucherCode, profile: result.user });
        return;
      } else if (action === 'mark_voucher_redeemed') {
        markCampusVoucherRedeemedDb(String(payload.redemptionId || ''));
      } else if (action === 'update_profile') {
        const updated = updateCampusUserProfileDb(user.uid, {
          displayName: String(payload.displayName || user.displayName),
          studentId: String(payload.studentId || ''),
          department: String(payload.department || user.department),
          yearOfStudy: String(payload.yearOfStudy || user.yearOfStudy),
          section: String(payload.section || ''),
          phone: String(payload.phone || ''),
          residenceType: String(payload.residenceType || user.residenceType),
          campusBlock: String(payload.campusBlock || user.campusBlock),
        });
        res.json({ ok: true, profile: updated });
        return;
      } else {
        res.status(400).json({ error: 'Unsupported campus action.' });
        return;
      }

      res.json({ ok: true, profile: getCampusUserByUidDb(user.uid) });
    } catch (err) {
      if (err instanceof Error && err.message === 'STUDENT_ID_TAKEN') {
        res.status(409).json({
          error: 'That College Student ID is already registered to another student account.',
        });
        return;
      }
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Campus action failed.',
      });
    }
  });

  // Authenticated Staff / Admin Password actions (assign, mark cleaned + photo, empty bin, daily log, mark notif read)
  app.post('/api/staff/action', (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const staffToken =
      verifyStaffToken(bearer) ||
      (typeof req.headers['x-staff-token'] === 'string'
        ? verifyStaffToken(req.headers['x-staff-token'].trim())
        : null);

    if (!staffToken) {
      res.status(401).json({ error: 'Valid Admin Password session required.' });
      return;
    }

    try {
      const { action, payload } = req.body as {
        action?: unknown;
        payload?: Record<string, unknown>;
      };
      if (typeof action !== 'string' || !payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid staff action payload.' });
        return;
      }

      if (action === 'advance_report') {
        const ok = updateReportWorkflowDb({
          reportId: String(payload.reportId || ''),
          nextStatus: String(payload.nextStatus || 'assigned'),
          resolutionNote: String(payload.resolutionNote || ''),
          resolutionPhotoDataUrl: String(payload.resolutionPhotoDataUrl || ''),
          verifiedByUid: staffToken.staffName,
          actorUid: 'staff-admin',
          actorName: staffToken.staffName,
        });
        if (!ok) {
          res.status(404).json({ error: 'Report not found.' });
          return;
        }
      } else if (action === 'update_bin') {
        upsertBinDb({
          id: String(payload.id || ''),
          fillLevel: Number(payload.fillLevel) || 0,
          status: String(payload.status || 'normal'),
          markEmptied: Boolean(payload.markEmptied),
        });
      } else if (action === 'upsert_log') {
        upsertComplianceLogDb({
          id: String(payload.dateStr || ''),
          dateStr: String(payload.dateStr || ''),
          wetKg: Number(payload.wetKg) || 0,
          dryKg: Number(payload.dryKg) || 0,
          sanitaryKg: Number(payload.sanitaryKg) || 0,
          hazardousKg: Number(payload.hazardousKg) || 0,
          compostedOnSiteKg: Number(payload.compostedOnSiteKg) || 0,
          compostYieldKg: Number(payload.compostYieldKg) || 0,
          owcStatus: String(payload.owcStatus || 'operational'),
          segregationRate: Number(payload.segregationRate) || 0,
          loggedByUid: 'staff-admin',
          loggedByName: staffToken.staffName,
          notes: String(payload.notes || ''),
          verifiedForAudit: Boolean(payload.verifiedForAudit),
        });
      } else if (action === 'mark_notification_read') {
        markNotificationReadDb(String(payload.id || ''));
      } else if (action === 'mark_all_notifications_read') {
        const ids = Array.isArray(payload.ids) ? payload.ids : [];
        for (const id of ids.slice(0, 50)) {
          markNotificationReadDb(String(id));
        }
      } else {
        res.status(400).json({ error: 'Unsupported staff action.' });
        return;
      }

      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Staff action failed.',
      });
    }
  });

  app.post('/api/analyze-waste', async (req, res) => {
    try {
      const caller = await extractVerifiedCaller(req);
      if (!caller.campusToken && !caller.staffToken && !caller.googleClaims) {
        res.status(401).json({ error: 'Sign in as a Student or Staff member to use AI waste detection.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error: 'GEMINI_API_KEY is not configured in the server environment.',
        });
        return;
      }

      const { imageBase64, mimeType, zoneHint, mode } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        zoneHint?: string;
        mode?: 'report' | 'scanner';
      };

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const cleanBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;
      const safeMimeType =
        typeof mimeType === 'string' && mimeType.startsWith('image/')
          ? mimeType
          : 'image/jpeg';

      const prompt = [
        'You are the SR Swachh Solid Waste Management (SWM 2026) campus waste inspector.',
        mode === 'scanner'
          ? 'Identify the primary waste item shown in the student scanner camera and instruct them which of the 4 SWM 2026 campus bins to use.'
          : 'Analyze this campus photo and classify the waste according to India SWM 2026 four-category segregation rules for Bulk Waste Generators:',
        '- "wet": Organic/biodegradable food waste, banana/fruit peels, garden clippings, leftover meals (goes to Green Bin / On-site Organic Waste Composter).',
        '- "dry": Recyclables such as paper, cardboard, PET plastic bottles, packaging wrappers, aluminum cans, glass (goes to Blue Bin).',
        '- "sanitary": Sanitary napkins, diapers, used tissues, masks, medical/first-aid waste (goes to Red Bin).',
        '- "hazardous": Domestic hazardous or e-waste such as batteries, bulbs, chargers, paint/chemical containers, broken electronics (goes to Black / Yellow Bin).',
        zoneHint ? `Campus zone context: ${zoneHint}.` : '',
        'Provide a concise title (4-8 words), detectedObject (e.g. "Banana Peel", "PET Plastic Bottle"), wasteCategory, severity, confidence (0-100), up to 4 detectedItems labels (e.g. ["Organic", "Food Waste"]), binInstruction (e.g. "Please dispose of this in the Green Bin."), and a practical 1-sentence recommendedAction.',
      ]
        .filter(Boolean)
        .join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMimeType,
                data: cleanBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: {
                type: Type.STRING,
                description: 'Concise 4-8 word issue or item headline.',
              },
              detectedObject: {
                type: Type.STRING,
                description: 'Primary object identified (e.g. Banana Peel, Plastic Bottle).',
              },
              wasteCategory: {
                type: Type.STRING,
                description: 'One of: wet, dry, sanitary, hazardous.',
              },
              severity: {
                type: Type.STRING,
                description: 'One of: low, medium, high, critical.',
              },
              confidence: {
                type: Type.INTEGER,
                description: 'Confidence percentage between 0 and 100.',
              },
              detectedItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Up to 4 detected waste labels or objects.',
              },
              binInstruction: {
                type: Type.STRING,
                description: 'Clear 1-sentence bin instruction, e.g. Please dispose of this in the Green Bin.',
              },
              recommendedAction: {
                type: Type.STRING,
                description: 'One-sentence housekeeping or segregation action.',
              },
            },
            required: [
              'title',
              'detectedObject',
              'wasteCategory',
              'severity',
              'confidence',
              'detectedItems',
              'binInstruction',
              'recommendedAction',
            ],
          },
        },
      });

      const rawText = response.text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Empty response from waste analysis model.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        title?: string;
        detectedObject?: string;
        wasteCategory?: string;
        severity?: string;
        confidence?: number;
        detectedItems?: string[];
        binInstruction?: string;
        recommendedAction?: string;
      };

      const allowedCategories = ['wet', 'dry', 'sanitary', 'hazardous'];
      const allowedSeverities = ['low', 'medium', 'high', 'critical'];

      const wasteCategory = allowedCategories.includes(parsed.wasteCategory || '')
        ? (parsed.wasteCategory as 'wet' | 'dry' | 'sanitary' | 'hazardous')
        : 'dry';
      const severity = allowedSeverities.includes(parsed.severity || '')
        ? parsed.severity
        : 'medium';

      const defaultBinInstruction: Record<'wet' | 'dry' | 'sanitary' | 'hazardous', string> = {
        wet: 'Please dispose of this in the Green Bin (Wet & Organic).',
        dry: 'Please dispose of this in the Blue Bin (Dry Recyclables).',
        sanitary: 'Please dispose of this in the Red Bin (Sanitary Waste).',
        hazardous: 'Please dispose of this in the Black/Yellow Bin (Hazardous & E-Waste).',
      };

      res.json({
        title: (parsed.title || 'Campus Waste Segregation Issue').slice(0, 120),
        detectedObject: (parsed.detectedObject || parsed.detectedItems?.[0] || 'Waste Item').slice(0, 60),
        wasteCategory,
        severity,
        confidence: Math.min(100, Math.max(0, Number(parsed.confidence ?? 85))),
        detectedItems: Array.isArray(parsed.detectedItems)
          ? parsed.detectedItems.slice(0, 4).map((x) => String(x).slice(0, 40))
          : [],
        binInstruction: (parsed.binInstruction || defaultBinInstruction[wasteCategory]).slice(0, 200),
        recommendedAction: (
          parsed.recommendedAction ||
          'Route to nearest 4-category station and log clearance.'
        ).slice(0, 300),
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Waste analysis failed.';
      console.error('Error in /api/analyze-waste:', message);
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ...(hmrDisabled ? { ws: false, hmr: false } : { ws: { server: httpServer } }),
      },
      appType: 'spa',
    });
    if (hmrDisabled) {
      // Vite 8 injects /@vite/client unconditionally in dev mode and its client script
      // still tries to open a WebSocket to port 24678 even when hmr/ws are disabled.
      // Serve a WebSocket-free client shim preserving style injection and HMR context API.
      app.get('/@vite/client', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.type('application/javascript').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    const id = el.getAttribute('data-vite-dev-id');
    if (id) linkSheetsMap.set(id, el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return { data: {}, accept: noop, acceptExports: noop, dispose: noop, prune: noop, invalidate: noop, on: noop, off: noop, send: noop };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {
  close() { this.parentNode?.removeChild(this); }
}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      if (
        req.path.startsWith('/assets/') ||
        /\.(?:js|mjs|css|map|png|jpg|jpeg|webp|gif|svg|ico|webmanifest)$/i.test(req.path)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SR Swachh server + SQLite database running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
