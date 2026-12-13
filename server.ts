import express, { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import multer from 'multer';
import fs from 'fs';
import crypto from 'crypto';
import {
  User,
  UserRole,
  SectionCode,
  PermissionKey,
  InboundTransaction,
  InboundDirective,
  ModificationRequest,
  DischargedDraft,
  AuditLogEntry,
  SectionSummaryStats,
} from './src/types';
import {
  hasUserPermission,
  hasUserSectionPermission,
  canUserAccessTransaction,
  filterPermittedTransactions,
  canModifyDirective,
  canAccessSection,
  getPrimarySection,
  SECTION_DEFINITIONS,
} from './src/utils/permissionGuard';
import { validateUsername, validatePassword } from './src/utils/authValidation';
import { runMigrations } from './src/db/migrator';
import {
  userRepo,
  inboundRepo,
  attachmentRepo,
  auditRepo,
  settingsRepo,
  draftRepo,
  signedDocRepo,
  sectionInboundRepo,
  systemResetRepo,
  InboundValidationError,
  getAttachmentsRootDir,
  resolveAndVerifyLocalFilePath,
} from './src/db/repository';
import { backupService } from './src/db/backupService';
import { PdfFlattenService } from './src/services/pdfFlattenService';
import {
  buildStorageKey,
  getManagedObject,
  isManagedStoragePath,
  putManagedObject,
  usesManagedObjectStorage,
} from './src/services/objectStorage';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
const port = Number(process.env.PORT) || 3000;

app.disable('x-powered-by');

// Baseline response hardening. Do not send X-Frame-Options or a restrictive
// frame-ancestors policy here: WebDev Preview is intentionally embedded in an iframe.
app.use((req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  if (req.secure || forwardedProto === 'https' || process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Keep JSON requests bounded while allowing multi-page stylus stroke payloads.
app.use(express.json({ limit: '2mb' }));

// Count only actual login submissions.
const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_req, res) => {
    res.status(429).json({ error: 'محاولات تسجيل الدخول كثيرة. يرجى الانتظار 15 دقيقة ثم المحاولة مجدداً.' });
  },
});

const mutationRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: 'تم تجاوز الحد المؤقت للعمليات. يرجى الانتظار ثم المحاولة مجدداً.' });
  },
});

function publicErrorMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : '';
  if (!message) return fallback;
  // Never expose driver errors, filesystem paths, stack details, or SQL text.
  if (/sql|mysql|tidb|database|query|syntax|enoent|eacces|permission denied|stack|node_modules|\/home\/|\\/i.test(message)) {
    return fallback;
  }
  return message;
}

// Unauthenticated readiness endpoint used by the production container and WebDev probe.
app.get('/healthz', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});

// Configure Multer for secure file uploads into memory before writing to persistent storage
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max
  fileFilter: (req, file, cb) => {
    const allowedMimes = ['application/pdf', 'image/jpeg', 'image/png', 'image/jpg'];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('نوع الملف غير مدعوم. الأنواع المقبولة قضائياً: PDF, JPG, JPEG, PNG.'));
    }
  },
});

// Dedicated Multer instance for atomic Inbound + Original PDF registration
// Allows buffer inspection by validateOfficialPdfBuffer so clean 400 validation errors & audit logs are produced
const inboundPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB max
});

function parseOptionalInboundMultipart(req: Request, res: Response, next: NextFunction) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    return next();
  }
  inboundPdfUpload.single('file')(req, res, (err: any) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'حجم ملف PDF يتجاوز الحد الأقصى المسموح به (15 ميجابايت).' });
        return;
      }
      res.status(400).json({ error: publicErrorMessage(err, 'تعذر قراءة ملف PDF المرفق.') });
      return;
    }
    next();
  });
}

// Helper: Log security audit events to PostgreSQL
async function recordAudit(
  user: User | null,
  action: string,
  target: string,
  status: 'allowed' | 'denied',
  details: string,
  req: Request,
  sectionCode?: SectionCode | 'SYSTEM'
) {
  try {
    const resolvedSection: SectionCode | 'SYSTEM' =
      sectionCode || (user ? getPrimarySection(user) : 'PRIMARY_INBOUND');
    await auditRepo.log({
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      userId: user ? user.id : 'anonymous',
      userName: user ? user.name : 'مستخدم مجهول',
      userRole: user ? user.role : ('clerk' as UserRole),
      action,
      target,
      status,
      details,
      ipAddress: req.ip || req.socket.remoteAddress || '127.0.0.1',
      sectionCode: resolvedSection,
    });
  } catch (err) {
    console.error('[Audit Log Error]', err);
  }
}

// Security Middleware: Resolve User strictly from Session Token or HttpOnly Cookie
// Elimination of x-user-id fallback to protect production endpoints
async function resolveUser(req: Request): Promise<User | null> {
  let sessionToken: string | null = null;

  // 1. Extract from HttpOnly Cookie
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = Object.fromEntries(
      cookieHeader.split(';').map((c) => {
        const parts = c.trim().split('=');
        return [parts[0], decodeURIComponent(parts.slice(1).join('='))];
      })
    );
    if (cookies.session_token) {
      sessionToken = cookies.session_token;
    }
  }

  // 2. Extract from Authorization Bearer header or x-session-token
  if (!sessionToken) {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      sessionToken = authHeader.substring(7);
    } else if (req.headers['x-session-token']) {
      sessionToken = req.headers['x-session-token'] as string;
    }
  }

  // Strictly reject if no session token is provided. x-user-id is ignored for identity verification.
  if (!sessionToken) {
    return null;
  }

  const sessionUser = await userRepo.getUserBySession(sessionToken);
  if (!sessionUser || sessionUser.status !== 'active') {
    return null;
  }

  return sessionUser;
}

// Middleware: Require Authenticated User with Valid Session
async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const user = await resolveUser(req);
    if (!user) {
      await recordAudit(null, 'محاولة وصول غير مصادق عليها', req.path, 'denied', 'غياب رمز الجلسة الصالح أو انتهاء الجلسة', req);
      res.status(401).json({ error: 'غير مصرح: يجب تسجيل الدخول برمز جلسة قضائي معتمد وصالح.' });
      return;
    }
    (req as any).user = user;
    next();
  } catch (err) {
    next(err);
  }
}

// Middleware: Require Valid CSRF Token for State-Changing Requests (POST, PUT, DELETE, PATCH)
function isSameRequestOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  const host = req.headers.host;
  const forwardedHostRaw = req.headers['x-forwarded-host'];
  const forwardedHosts = (Array.isArray(forwardedHostRaw) ? forwardedHostRaw.join(',') : forwardedHostRaw || '')
    .split(',').map((h) => h.trim()).filter(Boolean);
  if (!host && forwardedHosts.length === 0) return true;
  try {
    const originHost = new URL(origin).host;
    return [host, ...forwardedHosts].filter(Boolean).includes(originHost);
  } catch {
    return false;
  }
}

function rejectCrossSiteOrigin(req: Request, res: Response, next: NextFunction) {
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method.toUpperCase()) && !isSameRequestOrigin(req)) {
    res.status(403).json({ error: 'رفض أمني (403 Forbidden): مصدر الطلب غير مصرح به.' });
    return;
  }
  next();
}

async function requireCsrf(req: Request, res: Response, next: NextFunction) {
  try {
    const method = req.method.toUpperCase();
    if (!['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
      return next();
    }

    // 1. Check Sec-Fetch-Site: strictly reject cross-site requests
    const secFetchSite = req.headers['sec-fetch-site'];
    if (secFetchSite === 'cross-site') {
      await recordAudit(
        null,
        'انتهاك أمني (Cross-Site Request)',
        req.path,
        'denied',
        'تم رفض الطلب لاكتشاف مصدر خارجي عبر Sec-Fetch-Site: cross-site',
        req
      );
      res.status(403).json({ error: 'رفض أمني (403 Forbidden): تم حظر الطلب العابر للمواقع (Cross-Site Request Blocked).' });
      return;
    }

    // 2. Check Origin header if present (accounting for reverse-proxy X-Forwarded-Host)
    const origin = req.headers.origin;
    const host = req.headers.host;
    const forwardedHostRaw = req.headers['x-forwarded-host'];
    const forwardedHosts = (Array.isArray(forwardedHostRaw) ? forwardedHostRaw.join(',') : forwardedHostRaw || '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean);
    if (origin && (host || forwardedHosts.length > 0)) {
      try {
        const originUrl = new URL(origin);
        const allowedOriginHosts = [host, ...forwardedHosts].filter(Boolean);
        if (!allowedOriginHosts.includes(originUrl.host)) {
          await recordAudit(
            null,
            'محاولة انتهاك أمان CSRF (Origin mismatch)',
            req.path,
            'denied',
            `عدم تطابق ترويسة Origin (${originUrl.host}) مع Host (${host})`,
            req
          );
          res.status(403).json({ error: 'رفض أمني (403 Forbidden): مصدر الطلب غير مصرح به (Origin mismatch).' });
          return;
        }
      } catch {
        res.status(403).json({ error: 'رفض أمني (403 Forbidden): ترويسة Origin غير صالحة.' });
        return;
      }
    }

    // 3. Resolve session token from HttpOnly Cookie, Bearer header, or x-session-token
    let sessionToken: string | null = null;
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      const cookies = Object.fromEntries(
        cookieHeader.split(';').map((c) => {
          const parts = c.trim().split('=');
          return [parts[0], decodeURIComponent(parts.slice(1).join('='))];
        })
      );
      if (cookies.session_token) sessionToken = cookies.session_token;
    }
    if (!sessionToken && req.headers.authorization?.startsWith('Bearer ')) {
      sessionToken = req.headers.authorization.substring(7);
    } else if (!sessionToken && req.headers['x-session-token']) {
      sessionToken = req.headers['x-session-token'] as string;
    }

    if (!sessionToken) {
      res.status(401).json({ error: 'رفض أمني: يلزم وجود جلسة صالحة للعمليات الحساسة.' });
      return;
    }

    const sessionData = await userRepo.getSessionByToken(sessionToken);
    if (!sessionData) {
      res.status(401).json({ error: 'رفض أمني: الجلسة منتهية أو غير صالحة.' });
      return;
    }

    // 4. Validate cryptographic CSRF Token linked to session
    const clientCsrfToken = (req.headers['x-csrf-token'] as string) || (req.body && req.body._csrf);
    if (!clientCsrfToken || clientCsrfToken !== sessionData.csrfToken) {
      await recordAudit(
        sessionData.user,
        'محاولة انتهاك أمان CSRF',
        req.path,
        'denied',
        'تم رفض الطلب لغياب أو عدم تطابق رمز التحقق من تزوير الطلبات (CSRF Token)',
        req
      );
      res.status(403).json({ error: 'خطأ أمني (403 Forbidden): فشل التحقق من رمز مكافحة تزوير الطلبات (CSRF Token mismatch or missing).' });
      return;
    }

    // Bind resolved user to request object
    (req as any).user = sessionData.user;
    next();
  } catch (err) {
    next(err);
  }
}

// Global API CSRF Guard for state-changing routes (excluding initial login)
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (req.path === '/auth/login' && req.method === 'POST') {
    return rejectCrossSiteOrigin(req, res, next);
  }
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method.toUpperCase())) {
    return mutationRateLimiter(req, res, () => rejectCrossSiteOrigin(req, res, () => requireCsrf(req, res, next)));
  }
  next();
});

// Middleware: Require Specific Permission with Default-Deny
function requirePermission(perm: PermissionKey) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user: User = (req as any).user;
    if (!user) {
      res.status(401).json({ error: 'غير مصرح: لم يتم التعرف على المستخدم.' });
      return;
    }

    const isAllowed = hasUserPermission(user, perm);
    if (!isAllowed) {
      await recordAudit(
        user,
        `محاولة تنفيذ عملية [${perm}]`,
        req.path,
        'denied',
        `تم رفض العملية لمخالفتها الصلاحيات الفردية والممنوحة للدور [${user.role}]`,
        req
      );
      res.status(403).json({
        error: `رفض أمني (403 Forbidden): ليس لديك صلاحية تنفيذ هذا الإجراء [${perm}].`,
        requiredPermission: perm,
        userRole: user.role,
      });
      return;
    }

    next();
  };
}

function requireSectionPermission(perm: PermissionKey) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user: User = (req as any).user;
    const section = req.params.section as SectionCode;
    if (!user) {
      res.status(401).json({ error: 'غير مصرح: لم يتم التعرف على المستخدم.' });
      return;
    }
    if (!hasUserSectionPermission(user, section, perm)) {
      await recordAudit(user, `محاولة تنفيذ عملية [${perm}] داخل قسم ${section}`, req.path, 'denied', 'تم رفض العملية وفق صلاحيات القسم المخصصة للمستخدم.', req, section);
      res.status(403).json({ error: `ليس لديك صلاحية تنفيذ هذا الإجراء داخل القسم المحدد [${perm}].`, requiredPermission: perm, section });
      return;
    }
    next();
  };
}

// Middleware: Strictly enforce section membership (prevents cross-section access via direct API calls)
function requireSectionAccess(section: SectionCode) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const user: User = (req as any).user;
    if (!user) {
      res.status(401).json({ error: 'غير مصرح: لم يتم التعرف على المستخدم.' });
      return;
    }

    if (!canAccessSection(user, section)) {
      const userSectionLabel = SECTION_DEFINITIONS[getPrimarySection(user)].label;
      const targetSectionLabel = SECTION_DEFINITIONS[section].label;
      await recordAudit(
        user,
        `محاولة وصول غير مصرح به لقسم [${targetSectionLabel}]`,
        req.path,
        'denied',
        `تم حظر الوصول: المستخدم ينتمي إلى [${userSectionLabel}] ولا يملك صلاحية دخول [${targetSectionLabel}]`,
        req,
        section
      );
      res.status(403).json({
        error: `رفض أمني (403 Forbidden): لا تملك صلاحية الوصول إلى قسم ${targetSectionLabel}.`,
        section,
      });
      return;
    }

    next();
  };
}

// ==================== REST API ENDPOINTS ====================

// 1. Auth: Get Current Authenticated User & Permissions
app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let sessionToken: string | null = null;
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = Object.fromEntries(
      cookieHeader.split(';').map((c) => {
        const parts = c.trim().split('=');
        return [parts[0], decodeURIComponent(parts.slice(1).join('='))];
      })
    );
    sessionToken = cookies.session_token || null;
  }
  if (!sessionToken && req.headers.authorization?.startsWith('Bearer ')) {
    sessionToken = req.headers.authorization.substring(7);
  }
  if (!sessionToken && req.headers['x-session-token']) {
    sessionToken = req.headers['x-session-token'] as string;
  }

  userRepo.getSessionByToken(sessionToken || '').then((session) => {
    res.json({ user, csrfToken: session?.csrfToken || null });
  }).catch(() => {
    res.json({ user, csrfToken: null });
  });
});

// 2. Auth: Real Login with Username + Password Verification & Session Generation
app.post('/api/auth/login', loginRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, password } = req.body || {};

    const usernameCheck = validateUsername(username);
    const pwCheck = validatePassword(password);
    if (!usernameCheck.valid || !pwCheck.valid) {
      res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبة للمصادقة.' });
      return;
    }

    // Authenticate strictly by username and hashed password (scrypt or legacy bcrypt)
    const user = await userRepo.validateCredentials(usernameCheck.normalized, password);
    if (!user) {
      await recordAudit(null, 'فشل تسجيل الدخول', usernameCheck.normalized, 'denied', 'اسم المستخدم غير موجود أو كلمة المرور غير صحيحة أو الحساب موقوف', req);
      res.status(401).json({ error: 'بيانات الدخول غير صحيحة. يرجى التحقق من اسم المستخدم وكلمة المرور.' });
      return;
    }

    // Create cryptographically signed persistent session in PostgreSQL
    const { token, csrfToken } = await userRepo.createSession(user.id);

    // Set secure HttpOnly session cookie (use SameSite=None; Secure; Partitioned over HTTPS for iframe compatibility)
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https' || process.env.NODE_ENV === 'production';
    const cookieFlags = [
      `session_token=${token}`,
      'HttpOnly',
      'Path=/',
      isHttps ? 'SameSite=None' : 'SameSite=Lax',
      'Max-Age=604800', // 7 days
    ];
    if (isHttps) {
      cookieFlags.push('Secure', 'Partitioned');
    }
    res.setHeader('Set-Cookie', cookieFlags.join('; '));

    await recordAudit(
      user,
      'تسجيل دخول قضائي ناجح',
      'بوابة النيابة العامة',
      'allowed',
      `تم توثيق الدخول باسم المستخدم [${user.username}] وتأسيس جلسة رقمية [${token.substring(0, 10)}...] بالدور [${user.role}]`,
      req
    );

    res.json({ user, token, csrfToken });
  } catch (err) {
    next(err);
  }
});

// Public user enumeration is strictly disabled on the public login portal.
app.get('/api/auth/login-options', (_req: Request, res: Response) => {
  res.status(403).json({ error: 'غير مصرح باستعراض قائمة المستخدمين من صفحة الدخول العامة.' });
});

// Auth: Logout and Terminate Session
app.post('/api/auth/logout', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = await resolveUser(req);

    // Extract token to delete
    let sessionToken: string | null = null;
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      const cookies = Object.fromEntries(
        cookieHeader.split(';').map((c) => {
          const parts = c.trim().split('=');
          return [parts[0], decodeURIComponent(parts.slice(1).join('='))];
        })
      );
      if (cookies.session_token) sessionToken = cookies.session_token;
    }
    if (!sessionToken && req.headers.authorization?.startsWith('Bearer ')) {
      sessionToken = req.headers.authorization.substring(7);
    } else if (!sessionToken && req.headers['x-session-token']) {
      sessionToken = req.headers['x-session-token'] as string;
    }

    if (sessionToken) {
      await userRepo.deleteSession(sessionToken);
    }

    res.setHeader('Set-Cookie', 'session_token=; HttpOnly; Path=/; Max-Age=0');

    if (user) {
      await recordAudit(user, 'تسجيل خروج رسمي', 'بوابة النيابة العامة', 'allowed', 'تم إنهاء الجلسة وحذفها من قاعدة البيانات وتأمين النظام', req);
    }

    res.json({ success: true, message: 'تم تسجيل الخروج بنجاح وتأمين الجلسة.' });
  } catch (err) {
    next(err);
  }
});

// 3. Inbound (PRIMARY_INBOUND ONLY): List Transactions filtered by User's Section & Permission Scope
app.get('/api/inbound', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user: User = (req as any).user;
    let permitted = await inboundRepo.list(user);
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all');
    const urgencyFilter = String(req.query.urgency || 'all');
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();

    if (statusFilter !== 'all') {
      permitted = permitted.filter((t) => t.status === statusFilter);
    }
    if (urgencyFilter !== 'all') {
      permitted = permitted.filter((t) => t.urgency === urgencyFilter);
    }
    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      permitted = permitted.filter((t) => (t.inboundDate || '').slice(0, 10) >= dateFrom);
    }
    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      permitted = permitted.filter((t) => (t.inboundDate || '').slice(0, 10) <= dateTo);
    }
    if (search) {
      permitted = permitted.filter(
        (t) =>
          t.inboundNumber.toLowerCase().includes(search) ||
          t.senderEntity.toLowerCase().includes(search) ||
          t.subject.toLowerCase().includes(search) ||
          (t.externalLetterNumber || '').toLowerCase().includes(search) ||
          (t.notes || '').toLowerCase().includes(search)
      );
    }

    res.json({
      transactions: permitted,
      totalCount: permitted.length,
      accessibleCount: permitted.length,
    });
  } catch (err) {
    next(err);
  }
});

// 3b. Inbound: Peek Next Expected Inbound Number, Year, and Server Arrival Time (PRIMARY_INBOUND ONLY)
app.get('/api/inbound/next-number', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const info = await inboundRepo.peekNextInboundInfo();
    res.json(info);
  } catch (err) {
    next(err);
  }
});

// 4. Inbound: Atomic Registration of Inbound Data + Original PDF Attachment + Referral to Attorney General
const handleAtomicInboundRegister = async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  try {
    const uploadedFile = req.file
      ? (() => {
          const decodedName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
          return {
            buffer: req.file.buffer,
            originalname: decodedName.includes('\uFFFD') ? req.file.originalname : decodedName,
            mimetype: req.file.mimetype,
          };
        })()
      : null;

    const { transaction: newTx, idempotentReplay } = await inboundRepo.registerAtomic(
      {
        senderEntity: req.body?.senderEntity,
        subject: req.body?.subject,
        category: req.body?.category,
        urgency: req.body?.urgency,
        notes: req.body?.notes,
        externalLetterNumber: req.body?.externalLetterNumber,
        idempotencyKey: req.body?.idempotencyKey || (req.headers['x-idempotency-key'] as string),
      },
      uploadedFile,
      user
    );

    if (!idempotentReplay) {
      await recordAudit(
        user,
        'تسجيل وارد رسمي وترحيله للنائب العام',
        newTx.inboundNumber,
        'allowed',
        `رقم الوارد: ${newTx.sequenceNumber} | السنة: ${newTx.inboundYear} | النوع: ${newTx.category} | الجهة: ${newTx.senderEntity} | الموضوع: ${newTx.subject}`,
        req,
        'PRIMARY_INBOUND'
      );
    }

    res.status(idempotentReplay ? 200 : 201).json({
      transaction: newTx,
      idempotentReplay,
    });
  } catch (err: any) {
    const statusCode = err instanceof InboundValidationError ? err.statusCode : 500;
    await recordAudit(
      user,
      'محاولة تسجيل وارد مرفوضة',
      req.body?.subject || 'وارد غير مكتمل',
      'denied',
      publicErrorMessage(err, 'فشل التحقق من بيانات الوارد أو ملف PDF المرفق'),
      req,
      'PRIMARY_INBOUND'
    );
    res.status(statusCode).json({ error: publicErrorMessage(err, 'فشل في حفظ المعاملة وترحيلها.') });
  }
};

app.post(
  '/api/inbound/register',
  requireAuth,
  requireSectionAccess('PRIMARY_INBOUND'),
  requirePermission('canCreateInbound'),
  parseOptionalInboundMultipart,
  handleAtomicInboundRegister
);

app.post(
  '/api/inbound',
  requireAuth,
  requireSectionAccess('PRIMARY_INBOUND'),
  requirePermission('canCreateInbound'),
  parseOptionalInboundMultipart,
  handleAtomicInboundRegister
);

// Independent section workspaces. These routes never read or write inbound_transactions.
function parseIndependentSection(value: string): Exclude<SectionCode, 'PRIMARY_INBOUND'> {
  if (value === 'FINANCE' || value === 'PROSECUTION_ADMINISTRATION') return value;
  throw new InboundValidationError('القسم المطلوب غير صالح.', 404);
}

function parseAnySection(value: string): SectionCode {
  if (value === 'PRIMARY_INBOUND' || value === 'FINANCE' || value === 'PROSECUTION_ADMINISTRATION') return value;
  throw new InboundValidationError('القسم المطلوب غير صالح.', 404);
}

function canViewSectionConfidential(user: User, section: SectionCode): boolean {
  if (user.role === 'admin' || user.role === 'attorney_general') return true;
  if (section === 'FINANCE' && user.role === 'finance_general_manager') return true;
  if (section === 'PROSECUTION_ADMINISTRATION' && user.role === 'prosecution_general_manager') return true;
  if (user.role === 'dept_head' && canAccessSection(user, section) && hasUserSectionPermission(user, section, 'canViewConfidential')) {
    return true;
  }
  return false;
}

app.get('/api/sections/:section/next-number', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة قراءة تسلسل قسم غير مصرح به', req.path, 'denied', `رفض الوصول لتسلسل ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى ترقيم هذا القسم.' });
    }
    const info = await sectionInboundRepo.peekNextInfo(section);
    res.json(info);
  } catch (err: any) {
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'تعذر قراءة الترقيم التالي للقسم.') });
  }
});

app.get('/api/sections/:section/records', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة استعراض قيود قسم غير مصرح به', req.path, 'denied', `منع وصول المستخدم لقسم ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى قيود هذا القسم.' });
    }
    const canSeeConfidential = canViewSectionConfidential(user, section);
    const records = await sectionInboundRepo.list(section, {
      search: String(req.query.search || ''),
      status: String(req.query.status || 'all'),
      urgency: String(req.query.urgency || 'all'),
      dateFrom: String(req.query.dateFrom || ''),
      dateTo: String(req.query.dateTo || ''),
      includeConfidential: canSeeConfidential,
    });
    if (canSeeConfidential && records.some((record) => record.isConfidential)) {
      await recordAudit(user, 'الاطلاع على معاملات سرية للقسم', section, 'allowed', `تم عرض ${records.filter((record) => record.isConfidential).length} معاملة سرية`, req, section);
    }
    res.json({ section, records });
  } catch (err: any) {
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'تعذر تحميل قيود القسم.') });
  }
});

app.post('/api/sections/:section/records', requireAuth, requireSectionPermission('canCreateInbound'), parseOptionalInboundMultipart, async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة تسجيل قيد في قسم غير مصرح به', req.path, 'denied', `رفض التسجيل في ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية تسجيل قيد في هذا القسم.' });
    }
    const isConfidential = String(req.body?.isConfidential) === 'true';
    if (isConfidential && section !== 'PROSECUTION_ADMINISTRATION') {
      return res.status(403).json({ error: 'المعاملات السرية متاحة حصراً لقسم إدارة النيابات.' });
    }
    if (isConfidential && !canViewSectionConfidential(user, section)) {
      return res.status(403).json({ error: 'تسجيل المعاملات السرية مخصص لمدير النظام أو المدير العام للقسم نفسه.' });
    }
    if (!req.file) throw new InboundValidationError('إرفاق ملف PDF الأصلي إلزامي لتسجيل قيد القسم.');
    const decodedName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');
    const cleanFilename = decodedName.includes('\uFFFD') ? req.file.originalname : decodedName;
    const result = await sectionInboundRepo.register(
      section,
      {
        senderEntity: req.body?.senderEntity,
        subject: req.body?.subject,
        category: req.body?.category,
        urgency: req.body?.urgency,
        notes: req.body?.notes,
        isConfidential,
        idempotencyKey: req.body?.idempotencyKey || (req.headers['x-idempotency-key'] as string) || `section-idem-${crypto.randomUUID()}`,
      },
      { buffer: req.file.buffer, originalname: cleanFilename, mimetype: req.file.mimetype },
      user
    );
    if (!result.replay) {
      await recordAudit(
        user,
        `تسجيل قيد مستقل في قسم ${SECTION_DEFINITIONS[section].label}`,
        result.record.inboundNumber,
        'allowed',
        `تم حفظ القيد في جدول القسم مع مرفقه المعزول${isConfidential ? ' كمعاملة سرية' : ''}: ${result.record.attachmentName}`,
        req,
        section
      );
    }
    res.status(result.replay ? 200 : 201).json({ section, record: result.record, idempotentReplay: result.replay });
  } catch (err: any) {
    await recordAudit(user, 'محاولة تسجيل قيد قسم مرفوضة', req.body?.subject || 'قيد غير مكتمل', 'denied', publicErrorMessage(err, 'فشل تسجيل قيد القسم.'), req, section);
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'فشل تسجيل قيد القسم.') });
  }
});

app.get('/api/sections/:section/records/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة فتح تفاصيل قيد بقسم غير مصرح به', req.path, 'denied', `منع وصول إلى ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا القيد.' });
    }
    const canSeeConfidential = canViewSectionConfidential(user, section);
    const record = await sectionInboundRepo.findById(section, req.params.id, canSeeConfidential);
    if (!record) return res.status(404).json({ error: 'القيد غير موجود أو غير متاح ضمن نطاقك.' });
    if (record.isConfidential) {
      await recordAudit(user, 'الاطلاع على معاملة سرية للقسم', record.inboundNumber, 'allowed', 'تم فتح تفاصيل المعاملة السرية', req, section);
    }
    res.json({ section, record });
  } catch (err: any) {
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'تعذر تحميل تفاصيل القيد.') });
  }
});

app.get('/api/sections/:section/records/:id/attachment', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة تحميل مرفق قسم غير مصرح به', req.path, 'denied', `رفض تحميل مرفق خارج القسم (${section})`, req, section);
      return res.status(403).json({ error: 'رفض أمني (403): لا تملك صلاحية الوصول إلى مرفقات هذا القسم.' });
    }
    const canSeeConfidential = canViewSectionConfidential(user, section);
    const { name, buffer, sha256, sha256Match } = await sectionInboundRepo.getAttachmentWithVerification(section, req.params.id, canSeeConfidential);
    if (!sha256Match) {
      await recordAudit(user, 'فشل التحقق من بصمة مرفق القسم', name, 'denied', `عدم تطابق SHA-256 لمرفق ${req.params.id}`, req, section);
      return res.status(500).json({ error: 'تحذير أمني: فشل التحقق من سلامة بصمة المستند.' });
    }
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('X-SHA256-Checksum', sha256);
    res.setHeader('X-SHA256-Verified', 'true');
    res.send(buffer);
  } catch (err: any) {
    const status = err instanceof InboundValidationError ? err.statusCode : 400;
    res.status(status).json({ error: publicErrorMessage(err, 'تعذر تنزيل مرفق القسم.') });
  }
});

app.get('/api/sections/:section/records/:id/actions', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى إجراءات هذا القسم.' });
    }
    const record = await sectionInboundRepo.findById(section, req.params.id, canViewSectionConfidential(user, section));
    if (!record) return res.status(404).json({ error: 'المعاملة غير موجودة أو غير متاحة ضمن نطاقك.' });
    res.json({ section, actions: await sectionInboundRepo.listActions(section, req.params.id) });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تحميل سجل إجراءات المعاملة.') });
  }
});

app.get('/api/sections/:section/records/:id/actions/:actionId/signed-pdf', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة تنزيل مستند موقع خارج القسم', req.path, 'denied', `منع تحميل ملف موقع في ${section}`, req, section);
      return res.status(403).json({ error: 'رفض أمني (403): لا تملك صلاحية الوصول إلى هذا القسم.' });
    }
    const { fileName, buffer } = await sectionInboundRepo.getSignedActionFile(
      section,
      req.params.id,
      req.params.actionId,
      canViewSectionConfidential(user, section)
    );
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`);
    res.send(buffer);
  } catch (err: any) {
    const status = err instanceof InboundValidationError ? err.statusCode : 400;
    res.status(status).json({ error: publicErrorMessage(err, 'تعذر تحميل المستند الموقع.') });
  }
});

app.post('/api/sections/:section/records/:id/sign', requireAuth, requireCsrf, upload.single('file'), async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (user.role !== 'attorney_general' && user.role !== 'admin') return res.status(403).json({ error: 'توقيع المرفق بالقلم مخصص للنائب العام فقط.' });
    if (!canAccessSection(user, section)) return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا القسم.' });
    if (!hasUserSectionPermission(user, section, 'canFinalDispatch')) return res.status(403).json({ error: 'لا تملك صلاحية التوقيع النهائي لمعاملات هذا القسم.' });
    if (!req.file) throw new InboundValidationError('رفع المرفق الموقع بالقلم إلزامي.');
    const action = await sectionInboundRepo.addSignature(section, req.params.id, { buffer: req.file.buffer, originalname: req.file.originalname, mimetype: req.file.mimetype }, user);
    await recordAudit(user, 'توقيع مرفق معاملة قسم بالقلم', req.params.id, 'allowed', `تم حفظ النسخة الموقعة داخل مساحة ${section}`, req, section);
    res.status(201).json({ section, action });
  } catch (err: any) {
    await recordAudit(user, 'محاولة توقيع معاملة قسم مرفوضة', req.params.id, 'denied', publicErrorMessage(err, 'فشل حفظ المرفق الموقع.'), req, section);
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'فشل حفظ المرفق الموقع.') });
  }
});

app.post('/api/sections/:section/records/:id/directive', requireAuth, requireCsrf, async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (user.role !== 'attorney_general' && user.role !== 'admin') return res.status(403).json({ error: 'اعتماد التوجيه مخصص للنائب العام فقط.' });
    if (!canAccessSection(user, section)) return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا القسم.' });
    if (!hasUserSectionPermission(user, section, 'canAddDirective')) return res.status(403).json({ error: 'لا تملك صلاحية إضافة توجيه لمعاملات هذا القسم.' });
    const action = await sectionInboundRepo.addDirective(section, req.params.id, { directiveText: req.body?.directiveText, directedAt: req.body?.directedAt, actionRequired: req.body?.actionRequired }, user);
    await recordAudit(user, 'اعتماد توجيه معاملة قسم', req.params.id, 'allowed', `تم قفل التوجيه بعد التوقيع بالقلم داخل ${section}`, req, section);
    res.status(201).json({ section, action });
  } catch (err: any) {
    await recordAudit(user, 'محاولة اعتماد توجيه معاملة قسم مرفوضة', req.params.id, 'denied', publicErrorMessage(err, 'فشل اعتماد التوجيه.'), req, section);
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'فشل اعتماد التوجيه.') });
  }
});

app.post('/api/sections/:section/records/:id/approve-signed-pdf', requireAuth, requireCsrf, async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (user.role !== 'attorney_general' && user.role !== 'admin') {
      await recordAudit(user, 'محاولة توقيع بالقلم على مرفق قسم بدون صلاحية', req.params.id, 'denied', 'التوقيع بالقلم مخصص للنائب العام فقط', req, section);
      return res.status(403).json({ error: 'توقيع مرفق القسم بالقلم مخصص للنائب العام فقط.' });
    }
    if (!canAccessSection(user, section)) {
      return res.status(403).json({ error: 'لا تملك صلاحية الوصول إلى هذا القسم.' });
    }
    if (!hasUserSectionPermission(user, section, 'canApproveTransaction')) {
      return res.status(403).json({ error: 'لا تملك صلاحية اعتماد مرفقات معاملات هذا القسم.' });
    }

    const { strokes, directiveText, directedAt, actionRequired, decisionType } = req.body || {};
    const result = await sectionInboundRepo.approveSignedPdf(
      section,
      req.params.id,
      { strokes, directiveText, directedAt, actionRequired, decisionType },
      user
    );

    await recordAudit(
      user,
      'توقيع مرفق قسم بالقلم داخل التطبيق',
      result.record.inboundNumber,
      'allowed',
      `تم تثبيت التوقيع بالقلم وحفظ النسخة الموقعة (${result.signedDocument.name}) ببصمة SHA-256 داخل قسم ${SECTION_DEFINITIONS[section].label}`,
      req,
      section
    );

    res.status(201).json({
      section,
      record: result.record,
      action: result.action,
      signedDocument: result.signedDocument,
    });
  } catch (err: any) {
    await recordAudit(
      user,
      'فشل توقيع مرفق قسم بالقلم',
      req.params.id,
      'denied',
      publicErrorMessage(err, 'فشل حفظ التوقيع بالقلم على مرفق القسم.'),
      req,
      section
    );
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({
      error: publicErrorMessage(err, 'فشل حفظ التوقيع بالقلم على مرفق القسم.'),
    });
  }
});

app.patch('/api/sections/:section/records/:id', requireAuth, async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة تعديل قيد في قسم غير مصرح به', req.path, 'denied', `رفض التعديل في ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية تعديل هذا القسم.' });
    }

    const canSeeConfidential = canViewSectionConfidential(user, section);
    const hasFullEdit = hasUserSectionPermission(user, section, 'canEditInbound');
    const existing = await sectionInboundRepo.findById(section, req.params.id, canSeeConfidential);
    if (!existing) {
      return res.status(404).json({ error: 'القيد غير موجود أو غير متاح ضمن نطاقك.' });
    }

    // Clerks belonging to the section can process workflow status (new -> in_progress -> completed) & notes,
    // while full metadata modification requires canEditInbound (or explicit denial if unauthorized).
    let updatePayload: any;
    if (hasFullEdit) {
      if (req.body?.status === 'archived' && !hasUserSectionPermission(user, section, 'canArchive')) {
        return res.status(403).json({ error: 'لا تملك صلاحية أرشفة هذا القيد.' });
      }
      updatePayload = {
        senderEntity: req.body?.senderEntity,
        subject: req.body?.subject,
        category: req.body?.category,
        urgency: req.body?.urgency,
        notes: req.body?.notes,
        status: req.body?.status,
      };
    } else if (user.role === 'clerk') {
      const wantsMetadataChange =
        (req.body?.senderEntity !== undefined && req.body.senderEntity !== existing.senderEntity) ||
        (req.body?.subject !== undefined && req.body.subject !== existing.subject) ||
        (req.body?.category !== undefined && req.body.category !== existing.category) ||
        (req.body?.urgency !== undefined && req.body.urgency !== existing.urgency);
      if (wantsMetadataChange || req.body?.status === 'archived') {
        await recordAudit(user, 'محاولة تعديل حقول محظورة في القسم', existing.inboundNumber, 'denied', 'تعديل الحقول الأساسية أو الأرشفة يتطلب صلاحية إدارية مخولة.', req, section);
        return res.status(403).json({ error: 'رفض أمني (403): تعديل البيانات الأساسية أو الأرشفة يتطلب صلاحية تعديل مخولة.' });
      }
      updatePayload = {
        notes: req.body?.notes,
        status: req.body?.status,
      };
    } else {
      await recordAudit(user, 'محاولة تعديل قيد قسم بدون صلاحية', req.params.id, 'denied', `المستخدم [${user.role}] لا يملك صلاحية التعديل`, req, section);
      return res.status(403).json({ error: 'رفض أمني (403): ليس لديك صلاحية تعديل قيود هذا القسم.' });
    }

    const record = await sectionInboundRepo.update(section, req.params.id, updatePayload, user, canSeeConfidential);
    await recordAudit(user, 'تحديث ومعالجة قيد مستقل في القسم', record.inboundNumber, 'allowed', `تم التحديث داخل نطاق ${SECTION_DEFINITIONS[section].label}`, req, section);
    res.json({ section, record });
  } catch (err: any) {
    await recordAudit(user, 'محاولة تعديل قيد قسم مرفوضة', req.params.id, 'denied', publicErrorMessage(err, 'فشل تعديل قيد القسم.'), req, section);
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'فشل تعديل قيد القسم.') });
  }
});

app.delete('/api/sections/:section/records/:id', requireAuth, requireSectionPermission('canArchive'), async (req: Request, res: Response) => {
  const user: User = (req as any).user;
  let section: Exclude<SectionCode, 'PRIMARY_INBOUND'> = 'FINANCE';
  try {
    section = parseIndependentSection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(user, 'محاولة أرشفة قيد قسم غير مصرح به', req.path, 'denied', `منع الأرشفة في ${section}`, req, section);
      return res.status(403).json({ error: 'لا تملك صلاحية أرشفة هذا القسم.' });
    }
    const record = await sectionInboundRepo.update(section, req.params.id, { status: 'archived' }, user, canViewSectionConfidential(user, section));
    await recordAudit(user, 'أرشفة قيد مستقل في القسم', record.inboundNumber, 'allowed', 'تمت الأرشفة دون حذف المرفق أو البيانات', req, section);
    res.json({ section, record });
  } catch (err: any) {
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'فشل أرشفة قيد القسم.') });
  }
});

// ==================== SECTION-ISOLATED REPORTS & CENTRAL ADMIN OVERVIEW ====================
app.get('/api/reports/:section', requireAuth, requireSectionPermission('canViewReports'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const section = parseAnySection(req.params.section);
    if (!canAccessSection(user, section)) {
      await recordAudit(
        user,
        `محاولة استخراج تقرير لقسم غير مصرح به [${SECTION_DEFINITIONS[section].label}]`,
        req.path,
        'denied',
        `منع استخراج التقرير: نطاق المستخدم هو [${SECTION_DEFINITIONS[getPrimarySection(user)].label}]`,
        req,
        section
      );
      return res.status(403).json({ error: `رفض أمني (403): لا تملك صلاحية استخراج تقارير قسم ${SECTION_DEFINITIONS[section].label}.` });
    }

    const reportType = String(req.query.reportType || 'all');
    const dateFrom = String(req.query.dateFrom || '').trim();
    const dateTo = String(req.query.dateTo || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const statusFilter = String(req.query.status || 'all');
    const urgencyFilter = String(req.query.urgency || 'all');

    if (section === 'PRIMARY_INBOUND') {
      let items = await inboundRepo.list(user);
      if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
        items = items.filter((t) => (t.inboundDate || '').slice(0, 10) >= dateFrom);
      }
      if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
        items = items.filter((t) => (t.inboundDate || '').slice(0, 10) <= dateTo);
      }
      if (statusFilter !== 'all') {
        items = items.filter((t) => t.status === statusFilter);
      }
      if (urgencyFilter !== 'all') {
        items = items.filter((t) => t.urgency === urgencyFilter);
      }
      if (search) {
        items = items.filter(
          (t) =>
            t.inboundNumber.toLowerCase().includes(search) ||
            t.senderEntity.toLowerCase().includes(search) ||
            t.subject.toLowerCase().includes(search) ||
            (t.externalLetterNumber || '').toLowerCase().includes(search)
        );
      }
      if (reportType === 'urgent') {
        items = items.filter((t) => t.urgency === 'top_urgent' || t.urgency === 'immediate');
      } else if (reportType === 'ag_referred') {
        items = items.filter((t) => t.status === 'referred_to_ag');
      }

      await recordAudit(user, 'استخراج تقرير قسم وارد الأوليات', section, 'allowed', `عدد السجلات: ${items.length} | نوع التقرير: ${reportType}`, req, section);
      return res.json({
        section,
        sectionLabel: SECTION_DEFINITIONS[section].label,
        totalCount: items.length,
        records: items.map((t) => ({
          id: t.id,
          section: 'PRIMARY_INBOUND' as SectionCode,
          inboundNumber: t.inboundNumber,
          sequenceNumber: t.sequenceNumber || 0,
          inboundYear: t.inboundYear || 2026,
          senderEntity: t.senderEntity,
          externalLetter: t.externalLetterNumber,
          externalLetterDate: t.externalLetterDate,
          subject: t.subject,
          category: t.category,
          urgency: t.urgency,
          confidentiality: t.confidentiality,
          isConfidential: t.confidentiality !== 'normal',
          status: t.status,
          date: t.inboundDate,
          registeredByName: t.receivedBy,
          directiveNote: t.directive?.actionRequired || '',
        })),
      });
    }

    const canSeeConfidential = canViewSectionConfidential(user, section);
    let sectionRecords = await sectionInboundRepo.list(section, {
      search,
      status: statusFilter,
      urgency: urgencyFilter,
      dateFrom,
      dateTo,
      includeConfidential: canSeeConfidential,
    });
    if (reportType === 'urgent') {
      sectionRecords = sectionRecords.filter((r) => r.urgency === 'top_urgent' || r.urgency === 'immediate');
    } else if (reportType === 'completed') {
      sectionRecords = sectionRecords.filter((r) => r.status === 'completed');
    }

    await recordAudit(user, `استخراج تقرير قسم ${SECTION_DEFINITIONS[section].label}`, section, 'allowed', `عدد السجلات: ${sectionRecords.length} | نوع التقرير: ${reportType}`, req, section);
    return res.json({
      section,
      sectionLabel: SECTION_DEFINITIONS[section].label,
      totalCount: sectionRecords.length,
      records: sectionRecords.map((r) => ({
        id: r.id,
        section,
        inboundNumber: r.inboundNumber,
        sequenceNumber: r.sequenceNumber,
        inboundYear: r.inboundYear,
        senderEntity: r.senderEntity,
        externalLetter: '-',
        externalLetterDate: r.createdAt.slice(0, 10),
        subject: r.subject,
        category: r.category,
        urgency: r.urgency,
        confidentiality: r.isConfidential ? 'confidential' : 'normal',
        isConfidential: r.isConfidential,
        status: r.status,
        date: r.createdAt.slice(0, 16).replace('T', ' '),
        registeredByName: r.registeredByName,
        directiveNote: r.notes || '',
      })),
    });
  } catch (err: any) {
    res.status(err instanceof InboundValidationError ? err.statusCode : 400).json({ error: publicErrorMessage(err, 'تعذر استخراج التقرير.') });
  }
});

app.get('/api/admin/sections-summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    if (user.role !== 'admin' && user.role !== 'attorney_general') {
      await recordAudit(user, 'محاولة الوصول لملخص الأقسام الثلاثة المركزية', req.path, 'denied', 'اللوحة المركزية مخصصة للمدير العام والنائب العام فقط', req, 'SYSTEM');
      return res.status(403).json({ error: 'رفض أمني (403): ملخص الأقسام الثلاثة مخصص للمدير العام فقط.' });
    }

    const allUsers = await userRepo.listUsers();
    const primaryTransactions = await inboundRepo.list(user);
    const financeStats = await sectionInboundRepo.getSummaryStats('FINANCE');
    const prosecutionStats = await sectionInboundRepo.getSummaryStats('PROSECUTION_ADMINISTRATION');

    const countSectionUsers = (sec: SectionCode) =>
      allUsers.filter((u) => u.status === 'active' && u.role !== 'admin' && u.role !== 'attorney_general' && getPrimarySection(u) === sec).length;

    const summaries: SectionSummaryStats[] = [
      {
        section: 'PRIMARY_INBOUND',
        label: SECTION_DEFINITIONS.PRIMARY_INBOUND.label,
        total: primaryTransactions.length,
        newCount: primaryTransactions.filter((t) => t.status === 'new' || t.status === 'referred_to_ag').length,
        inProgressCount: primaryTransactions.filter((t) => t.status === 'under_review').length,
        completedCount: primaryTransactions.filter((t) => t.status === 'approved' || t.status === 'dispatched').length,
        urgentCount: primaryTransactions.filter((t) => t.urgency === 'top_urgent' || t.urgency === 'immediate').length,
        confidentialCount: primaryTransactions.filter((t) => t.confidentiality !== 'normal').length,
        archivedCount: primaryTransactions.filter((t) => t.status === 'archived').length,
        usersCount: countSectionUsers('PRIMARY_INBOUND'),
      },
      {
        section: 'FINANCE',
        label: SECTION_DEFINITIONS.FINANCE.label,
        ...financeStats,
        usersCount: countSectionUsers('FINANCE'),
      },
      {
        section: 'PROSECUTION_ADMINISTRATION',
        label: SECTION_DEFINITIONS.PROSECUTION_ADMINISTRATION.label,
        ...prosecutionStats,
        usersCount: countSectionUsers('PROSECUTION_ADMINISTRATION'),
      },
    ];

    res.json({ summaries });
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err, 'تعذر تحميل ملخص الأقسام الثلاثة.') });
  }
});

// 5. Inbound: Issue Judicial Directive with Immutability Protection in PostgreSQL (PRIMARY_INBOUND ONLY)
app.post('/api/inbound/:id/directive', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canAddDirective'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const txId = req.params.id;
    const { directiveText, directedAt, actionRequired, decisionType } = req.body;
    const nowFormatted = new Date().toISOString().replace('T', ' ').substring(0, 16);

    const updatedTx = await inboundRepo.addDirective(
      txId,
      {
        directiveText,
        actionRequired: actionRequired || 'إجراء قضائي لازم',
        directedBy: user.name,
        directedAt: directedAt || 'المكتب الفني لمعالي النائب العام',
        date: nowFormatted,
        decisionType: decisionType || 'approved',
      },
      user
    );

    await recordAudit(
      user,
      `إصدار تأشيرة وقرار قضائي [${decisionType || 'approved'}]`,
      updatedTx.inboundNumber,
      'allowed',
      `تم تثبيت التوجيه القضائي في السجل الدائم: ${directiveText}`,
      req,
      'PRIMARY_INBOUND'
    );

    res.json({ transaction: updatedTx });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر إصدار التوجيه القضائي.') });
  }
});

// 6. Inbound: Request Modification (Clerk requests from Dept Head)
app.post('/api/inbound/:id/request-modification', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canRequestModification'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const txId = req.params.id;
    const { reason, proposedSubject, proposedCategory, proposedUrgency } = req.body;

    const updatedTx = await inboundRepo.requestModification(
      txId,
      { reason, proposedSubject, proposedCategory, proposedUrgency },
      user
    );

    await recordAudit(user, 'رفع طلب تعديل بيانات قيد', updatedTx.inboundNumber, 'allowed', `سبب الطلب: ${reason}`, req, 'PRIMARY_INBOUND');
    res.json({ transaction: updatedTx });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر رفع طلب التعديل.') });
  }
});

// 7. Inbound: Review Modification (Dept Head approves/rejects)
app.post('/api/inbound/:id/review-modification', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canReviewModification'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const txId = req.params.id;
    const status = (req.body.status || req.body.decision || 'approved') as 'approved' | 'rejected';
    const requestId = req.body.requestId || '';
    const reviewNotes = req.body.reviewNotes || '';

    const updatedTx = await inboundRepo.reviewModification(
      txId,
      requestId,
      status,
      reviewNotes,
      user
    );

    await recordAudit(
      user,
      status === 'approved' ? 'اعتماد طلب تعديل بيانات' : 'رفض طلب تعديل بيانات',
      updatedTx.inboundNumber,
      'allowed',
      `القرار: ${status} - الملاحظات: ${reviewNotes || 'لا توجد'}`,
      req,
      'PRIMARY_INBOUND'
    );

    res.json({ transaction: updatedTx });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر مراجعة طلب التعديل.') });
  }
});

// 8. Inbound: Discharge Directive into Draft (Clerk)
app.post('/api/inbound/:id/discharge', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canDischargeDirective'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const txId = req.params.id;
    const { draftText, isFinalized, notes } = req.body;

    const updatedTx = await inboundRepo.dischargeDirective(
      txId,
      { draftText, isFinalized: Boolean(isFinalized), notes },
      user
    );

    await recordAudit(
      user,
      isFinalized ? 'تفريغ واعتماد صيغة التوجيه' : 'حفظ مسودة تفريغ التوجيه',
      updatedTx.inboundNumber,
      'allowed',
      'تم حفظ المذكرة الإجرائية في قاعدة البيانات الدائمة',
      req,
      'PRIMARY_INBOUND'
    );

    res.json({ transaction: updatedTx });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تفريغ التوجيه.') });
  }
});

// 9. Inbound: Final Dispatch (الترحيل النهائي)
app.post('/api/inbound/:id/dispatch', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canFinalDispatch'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const txId = req.params.id;
    const { targetDestination, dispatchNotes } = req.body || {};
    if (user.role !== 'dept_head' && user.role !== 'admin') {
      res.status(403).json({ error: 'حظر إجرائي: الترحيل النهائي لهذه الدورة مخصص لمدير القسم.' });
      return;
    }
    const tx = await inboundRepo.findById(txId, user, true);
    if (!tx?.signedDocument) {
      res.status(400).json({ error: 'لا يمكن الترحيل النهائي قبل توقيع النائب العام على المرفق.' });
      return;
    }
    if (!tx.directive?.isLocked) {
      res.status(400).json({ error: 'يجب على مدير القسم استكمال الإحالة ونوع الإجراء ومنطوق التوجيه واعتماده قبل الترحيل.' });
      return;
    }
    if (!tx.dischargedDraft?.isFinalized) {
      res.status(400).json({ error: 'يجب اعتماد تفريغ التوقيع أو التوجيه من مدير القسم أو المدير العام قبل الترحيل النهائي.' });
      return;
    }
    const updatedTx = await inboundRepo.finalDispatch(txId, user, { targetDestination, dispatchNotes });
    await recordAudit(user, 'الترحيل النهائي للمعاملة', updatedTx.inboundNumber, 'allowed', 'تم إقفال القيد والترحيل النهائي', req, 'PRIMARY_INBOUND');
    res.json({ transaction: updatedTx });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر الترحيل النهائي.') });
  }
});

// 10. Attachments: Real File Upload with SHA-256 Checksum
app.post(
  '/api/inbound/:id/attachments',
  requireAuth,
  requireSectionAccess('PRIMARY_INBOUND'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      const user: User = (req as any).user;
      const txId = req.params.id;
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: 'لم يتم استلام أي ملف.' });
        return;
      }

      // Check if user has access to transaction
      const tx = await inboundRepo.findById(txId, user);
      if (!tx) {
        res.status(403).json({ error: 'غير مصرح بالوصول إلى هذه المعاملة أو أنها غير موجودة.' });
        return;
      }

      const attachment = await attachmentRepo.saveUploadedFile(
        txId,
        file.originalname,
        file.buffer,
        file.mimetype,
        user
      );

      await recordAudit(
        user,
        'رفع مرفق رسمي للمعاملة',
        tx.inboundNumber,
        'allowed',
        `الملف: ${attachment.name} (${attachment.size}) - SHA-256: ${attachment.sha256}`,
        req
      );

      res.status(201).json({ attachment });
    } catch (err: any) {
      const user: User | null = (req as any).user || null;
      await recordAudit(
        user,
        'محاولة رفع مرفق إضافي مرفوضة',
        req.params.id,
        'denied',
        publicErrorMessage(err, 'فشل في حفظ المرفق لوجود مرفق مقيد مسبقاً'),
        req
      );
      res.status(409).json({ error: publicErrorMessage(err, 'فشل في حفظ المرفق.') });
    }
  }
);

// 11. Attachments: Secure Download guarded by judicial access permissions & SHA-256 verification
app.get('/api/inbound/:id/attachments/:attachmentId', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id: txId, attachmentId } = req.params;

    const tx = await inboundRepo.findById(txId, user, true);
    if (!tx) {
      res.status(403).json({ error: 'غير مصرح بالاطلاع على مرفقات هذه المعاملة.' });
      return;
    }

    const verification = await attachmentRepo.getAttachmentWithVerification(attachmentId);
    const { attachment, buffer, sha256Match, computedSha256 } = verification;

    if (attachment.transaction_id !== txId) {
      res.status(404).json({ error: 'المرفق غير مرتبط بهذه المعاملة.' });
      return;
    }

    if (!sha256Match) {
      await recordAudit(
        user,
        'فشل النزاهة الجنائية لمرفق',
        attachment.name,
        'denied',
        `عدم تطابق بصمة SHA-256: المحسوب ${computedSha256} لا يطابق المسجل ${attachment.sha256}`,
        req,
        'PRIMARY_INBOUND'
      );
      res.status(500).json({ error: 'تحذير أمني: فشل التحقق من سلامة وبصمة المستند الجنائية.' });
      return;
    }

    const mime = attachment.type === 'pdf' ? 'application/pdf' : attachment.type === 'png' ? 'image/png' : 'image/jpeg';
    const dispositionType = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `${dispositionType}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`);
    res.setHeader('X-SHA256-Checksum', attachment.sha256);
    res.setHeader('X-SHA256-Verified', 'true');
    res.send(buffer);
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تحميل المرفق.') });
  }
});

// 11b. Annotation Draft: Fetch draft for transaction
app.get('/api/inbound/:id/annotation-draft', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id } = req.params;

    const tx = await inboundRepo.findById(id, user, true);
    if (!tx) {
      res.status(403).json({ error: 'غير مصرح بالوصول إلى هذه المعاملة.' });
      return;
    }

    const draft = await draftRepo.getDraft(id);
    res.json({ draft });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر استرجاع المسودة.') });
  }
});

// 11c. Annotation Draft: Save / Update draft with Optimistic Concurrency Control
app.post('/api/inbound/:id/annotation-draft', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requireCsrf, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id } = req.params;

    if (user.role !== 'attorney_general' && user.role !== 'admin') {
      res.status(403).json({ error: 'حظر قضائي (403): صلاحية مسودات التأشير بالقلم مخصصة للنائب العام فقط.' });
      return;
    }

    const tx = await inboundRepo.findById(id, user, true);
    if (!tx) {
      res.status(404).json({ error: 'المعاملة غير موجودة.' });
      return;
    }

    if (tx.isLocked) {
      res.status(403).json({ error: 'المعاملة معتمدة ومقفلة قضائياً ولا يمكن تعديل مسودتها.' });
      return;
    }

    const result = await draftRepo.saveDraft(id, req.body, user);
    if (result.conflict) {
      res.status(409).json({
        error: 'تعارض في المسودة: توجد نسخة أحدث مسجلة على الخادم من جلسة أخرى.',
        serverDraft: result.serverDraft,
      });
      return;
    }

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر حفظ المسودة على الخادم.') });
  }
});

// 11d. Final Judicial Approval: Flatten annotations onto PDF, generate signed PDF, compute SHA-256, lock transaction
app.post('/api/inbound/:id/approve-signed-pdf', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requireCsrf, async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id: txId } = req.params;
    const { strokes, directiveText, directedAt, actionRequired, decisionType } = req.body;

    if (user.role !== 'attorney_general' && user.role !== 'admin') {
      res.status(403).json({ error: 'حظر قضائي (403): اعتماد التأشيرات والتوجيه مقتصر قانوناً على معالي النائب العام.' });
      return;
    }

    const tx = await inboundRepo.findById(txId, user, true);
    if (!tx) {
      res.status(404).json({ error: 'المعاملة غير موجودة.' });
      return;
    }

    if (tx.isLocked) {
      res.status(400).json({ error: 'المعاملة معتمدة ومقفلة مسبقاً، ولا يجوز إعادة اعتمادها أو تغيير وثائقها.' });
      return;
    }

    if (tx.signedDocument) {
      res.status(409).json({ error: 'تم توقيع المرفق مسبقاً، ولا يمكن إعادة التوقيع أو استبدال المستند المعتمد.' });
      return;
    }

    const attachment = tx.attachmentsList?.[0];
    if (!attachment || !attachment.id) {
      res.status(400).json({ error: 'لا يوجد مستند مرفق بالمعاملة لدمج التأشيرات والتوقيع عليه.' });
      return;
    }

    // Retrieve original PDF buffer and verify SHA-256 before flattening
    const verification = await attachmentRepo.getAttachmentWithVerification(attachment.id);
    const { buffer: originalBuffer } = verification;

    // Flatten strokes and judicial banner onto a new independent PDF
    const nowIsoDate = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const flattenResult = await PdfFlattenService.flattenAndSign(
      originalBuffer,
      strokes || [],
      {
        inboundNumber: tx.inboundNumber,
        directedBy: user.name,
        directiveDate: nowIsoDate,
        directiveText,
        actionRequired,
        decisionType: decisionType || 'approved',
      }
    );

    // Save signed PDF inside dedicated section Attachments folder (Incoming_First_Papers)
    const safeNum = tx.inboundNumber.replace(/[^a-zA-Z0-9_\u0600-\u06FF-]/g, '_');
    const signedFileName = `${safeNum}_signed_${Date.now()}.pdf`;
    const signedPdfBuffer = Buffer.from(flattenResult.signedPdfBytes);
    const txYear = String(tx.inboundYear || new Date().getFullYear());
    let signedStoragePath: string;
    if (usesManagedObjectStorage()) {
      signedStoragePath = await putManagedObject(
        buildStorageKey('incoming_first_papers', `${txYear}_${safeNum}`, signedFileName),
        signedPdfBuffer,
        'application/pdf',
      );
    } else {
      const targetDir = path.resolve(getAttachmentsRootDir(), 'Incoming_First_Papers', txYear, safeNum);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      signedStoragePath = path.join(targetDir, signedFileName);
      fs.writeFileSync(signedStoragePath, signedPdfBuffer);
    }

    const sizeFormatted = `${(flattenResult.sizeBytes / 1024).toFixed(1)} KB`;

    // Record signed document in database
    const signedDoc = await signedDocRepo.saveSignedDocument(
      txId,
      signedFileName,
      signedStoragePath,
      flattenResult.sha256,
      sizeFormatted,
      user.name
    );

    let updatedTx: InboundTransaction;
    if (decisionType === 'referred') {
      updatedTx = await inboundRepo.routeSignedInboundToDeptHead(txId, user);
    } else {
      // Legacy/admin path: retain the existing combined approval behavior.
      await inboundRepo.addDirective(
        txId,
        {
          directiveText: directiveText || 'تم التأشير والاعتماد بالقلم الإلكتروني',
          directedAt: directedAt || 'المكتب الفني لمعالي النائب العام',
          actionRequired: actionRequired || 'إجراء قضائي لازم',
          directedBy: user.name,
          date: nowIsoDate,
          decisionType: decisionType || 'approved',
        },
        user
      );
      updatedTx = (await inboundRepo.findById(txId, user, true))!;
    }

    // Audit log
    await recordAudit(
      user,
      decisionType === 'referred' ? 'توقيع المرفق وترحيله إلى مدير القسم' : `اعتماد وتأشير قضائي بالقلم [${decisionType || 'approved'}]`,
      tx.inboundNumber,
      'allowed',
      decisionType === 'referred'
        ? `تم حفظ المستند الموقع ${signedFileName} ببصمة SHA-256 وترحيله لاستكمال البيانات لدى مدير القسم.`
        : `تم إنتاج المستند النهائي ${signedFileName} المستقل بنجاح وبصمة SHA-256: ${flattenResult.sha256}`,
      req,
      'PRIMARY_INBOUND'
    );

    res.json({
      transaction: updatedTx,
      signedDocument: signedDoc,
    });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'فشل اعتماد المستند والتوجيه.') });
  }
});

// 11e. Signed Document: Secure Download / View with SHA-256 validation
app.get('/api/inbound/:id/signed-pdf', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id: txId } = req.params;

    const tx = await inboundRepo.findById(txId, user, true);
    if (!tx) {
      res.status(403).json({ error: 'غير مصرح بالاطلاع على هذه المعاملة.' });
      return;
    }

    const signedDoc = await signedDocRepo.getSignedDocument(txId);
    if (!signedDoc) {
      res.status(404).json({ error: 'المستند النهائي المعتمد غير متوفر بعد.' });
      return;
    }

    let buffer: Buffer;
    if (isManagedStoragePath(signedDoc.storage_path)) {
      buffer = await getManagedObject(signedDoc.storage_path);
    } else {
      const resolvedPath = resolveAndVerifyLocalFilePath(signedDoc.storage_path);
      if (!fs.existsSync(resolvedPath)) {
        res.status(404).json({ error: 'المستند النهائي المعتمد غير متوفر بعد.' });
        return;
      }
      buffer = fs.readFileSync(resolvedPath);
    }
    const computedSha = crypto.createHash('sha256').update(buffer).digest('hex');

    if (computedSha !== signedDoc.sha256) {
      await recordAudit(
        user,
        'فشل النزاهة الجنائية للمستند المعتمد',
        signedDoc.document_name,
        'denied',
        `عدم تطابق بصمة SHA-256: المحسوب ${computedSha} لا يطابق المسجل ${signedDoc.sha256}`,
        req,
        'PRIMARY_INBOUND'
      );
      res.status(500).json({ error: 'تحذير أمني: فشل التحقق من سلامة وبصمة المستند المعتمد الجنائية.' });
      return;
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(signedDoc.document_name)}"`);
    res.setHeader('X-SHA256-Checksum', signedDoc.sha256);
    res.setHeader('X-SHA256-Verified', 'true');
    res.send(buffer);
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تحميل المستند المعتمد.') });
  }
});

// 11b. Inbound: Soft Deletion (Judicial record preservation)
app.delete('/api/inbound/:id', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id } = req.params;
    const { reason } = req.body || {};

    if (!reason || !reason.trim()) {
      res.status(400).json({ error: 'سبب الإلغاء القضائي أو الحذف المنطقي مطلوب.' });
      return;
    }

    const tx = await inboundRepo.findById(id, user, true);
    if (!tx) {
      res.status(404).json({ error: 'المعاملة غير موجودة.' });
      return;
    }

    const updated = await inboundRepo.softDelete(id, reason.trim(), user);

    await recordAudit(
      user,
      'إلغاء قيد معاملة (حذف منطقي)',
      tx.inboundNumber,
      'allowed',
      `تم إلغاء قيد المعاملة وحفظ كافة السجلات والتوجيهات والمسار الزمني بحصانة تامة. السبب: ${reason}`,
      req,
      'PRIMARY_INBOUND'
    );

    res.json({ success: true, transaction: updated, message: 'تم إلغاء قيد المعاملة بنجاح مع صيانة كافة سجلاتها.' });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر إلغاء قيد المعاملة.') });
  }
});

// 11c. Inbound: Physical Deletion Attempt (Guarded by Judicial Constraints)
app.delete('/api/inbound/:id/physical', requireAuth, requireSectionAccess('PRIMARY_INBOUND'), requirePermission('canManageSettings'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { id } = req.params;

    await inboundRepo.deletePhysical(id, user);

    await recordAudit(
      user,
      'حذف فيزيائي نهائي لمعاملة فارغة',
      id,
      'allowed',
      'تم حذف سجل المعاملة بعد التأكد من عدم ارتباطها بأي توجيه أو قرار أو مرفق',
      req
    );

    res.json({ success: true, message: 'تم الحذف الفيزيائي بنجاح.' });
  } catch (err: any) {
    await recordAudit(
      (req as any).user,
      'محاولة حذف فيزيائي لمعاملة محصنة',
      req.params.id,
      'denied',
      err.message,
      req
    );
    res.status(400).json({ error: publicErrorMessage(err, 'حظر قضائي: فشل الحذف الفيزيائي.') });
  }
});

// 12. Users: List Users (Admin only)
app.get('/api/users', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await userRepo.listUsers();
    res.json({ users });
  } catch (err) {
    next(err);
  }
});

// 13. Users: Add User (Admin only) - Mandatory (القسم + اسم المستخدم) validated & persisted, optional email
app.post('/api/users', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const { password, ...userPayload } = req.body || {};
    const usernameCheck = validateUsername(userPayload?.username);
    if (!usernameCheck.valid) {
      return res.status(400).json({ error: usernameCheck.error || 'اسم المستخدم إلزامي.' });
    }
    const pwCheck = validatePassword(password);
    if (!pwCheck.valid) {
      return res.status(400).json({ error: pwCheck.error || 'كلمة المرور إلزامية.' });
    }
    userPayload.username = usernameCheck.normalized;

    const requestedRole = (userPayload?.role || 'clerk') as UserRole;
    const validSections: SectionCode[] = ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION'];
    const requestedSection = (userPayload?.primarySection || userPayload?.sectionScopes?.[0]) as SectionCode | undefined;

    if (
      requestedRole !== 'admin' &&
      requestedRole !== 'attorney_general' &&
      requestedRole !== 'finance_general_manager' &&
      requestedRole !== 'prosecution_general_manager'
    ) {
      if (!requestedSection || !validSections.includes(requestedSection)) {
        return res.status(400).json({ error: 'حقل "القسم" إلزامي (وارد الأوليات، الشئون المالية، أو إدارة النيابات).' });
      }
      userPayload.primarySection = requestedSection;
      userPayload.sectionScopes = [requestedSection];
    }

    const newUser = await userRepo.createUser(userPayload as User, password);
    await recordAudit(
      user,
      'إضافة مستخدم جديد وتثبيت قسمه',
      newUser.name,
      'allowed',
      `تم إنشاء الحساب باسم المستخدم [${newUser.username}] والدور [${newUser.role}] وربطه بقسم [${SECTION_DEFINITIONS[getPrimarySection(newUser)].label}]`,
      req,
      'SYSTEM'
    );
    res.status(201).json({ user: newUser });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر إضافة المستخدم.') });
  }
});

// 13b. Users: Update User (Admin only) - Auto-updates section permissions on section transfer
app.put('/api/users/:id', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response) => {
  try {
    const adminUser: User = (req as any).user;
    const targetId = req.params.id;
    const target = await userRepo.findById(targetId);
    if (!target) throw new Error('المستخدم المطلوب غير موجود.');
    const { password, ...userPayload } = req.body || {};

    if (password !== undefined && password !== '') {
      const pwCheck = validatePassword(password);
      if (!pwCheck.valid) {
        throw new Error(pwCheck.error || 'كلمة المرور غير صالحة.');
      }
    }
    if (userPayload.username !== undefined) {
      const usernameCheck = validateUsername(userPayload.username);
      if (!usernameCheck.valid) {
        throw new Error(usernameCheck.error || 'اسم المستخدم غير صالح.');
      }
      userPayload.username = usernameCheck.normalized;
    }

    if (targetId === adminUser.id && (userPayload.status === 'suspended' || (userPayload.role && userPayload.role !== adminUser.role))) {
      throw new Error('لا يمكن لمدير النظام تعطيل حسابه أو تغيير دوره من داخل الجلسة الحالية.');
    }
    const requestedRole = (userPayload?.role || target.role) as UserRole;
    const validSections: SectionCode[] = ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION'];
    const requestedSection = (userPayload?.primarySection || userPayload?.sectionScopes?.[0]) as SectionCode | undefined;
    if (
      requestedRole !== 'admin' &&
      requestedRole !== 'attorney_general' &&
      requestedRole !== 'finance_general_manager' &&
      requestedRole !== 'prosecution_general_manager'
    ) {
      if (!requestedSection || !validSections.includes(requestedSection)) {
        throw new Error('حقل "القسم" إلزامي ويجب تحديده من الأقسام الثلاثة المعتمدة.');
      }
      userPayload.primarySection = requestedSection;
      userPayload.sectionScopes = [requestedSection];
    }
    if (target.role === 'admin' && (userPayload.role && userPayload.role !== 'admin' || userPayload.status === 'suspended')) {
      const activeAdmins = (await userRepo.listUsers()).filter((u) => u.role === 'admin' && u.status === 'active');
      if (activeAdmins.length <= 1) throw new Error('لا يمكن تعطيل أو تغيير دور آخر مدير نشط في النظام.');
    }
    const effectivePassword = typeof password === 'string' && password.length > 0 ? password : undefined;
    const updatedUser = await userRepo.updateUser(targetId, userPayload as Partial<User>, effectivePassword);
    const oldSecLabel = SECTION_DEFINITIONS[getPrimarySection(target)].label;
    const newSecLabel = SECTION_DEFINITIONS[getPrimarySection(updatedUser)].label;
    const transferMsg = oldSecLabel !== newSecLabel ? ` وتم نقل الصلاحيات تلقائياً من [${oldSecLabel}] إلى [${newSecLabel}]` : '';
    await recordAudit(adminUser, 'تعديل بيانات مستخدم', updatedUser.name, 'allowed', `تم حفظ بيانات الحساب [${updatedUser.username}] في قاعدة البيانات${transferMsg}.`, req, 'SYSTEM');
    res.json({ user: updatedUser });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تعديل المستخدم.') });
  }
});

// 13c. Users: Temporarily suspend or restore account (Admin only)
app.patch('/api/users/:id/status', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response) => {
  try {
    const adminUser: User = (req as any).user;
    const targetId = req.params.id;
    const requestedStatus = req.body?.status;
    if (!['active', 'suspended'].includes(requestedStatus)) {
      throw new Error('حالة المستخدم المطلوبة غير صالحة.');
    }
    if (targetId === adminUser.id && requestedStatus === 'suspended') {
      throw new Error('لا يمكن إيقاف الحساب المستخدم حالياً.');
    }
    const target = await userRepo.findById(targetId);
    if (!target) throw new Error('المستخدم المطلوب غير موجود.');
    if (requestedStatus === 'suspended' && target.role === 'admin' && target.status === 'active') {
      const activeAdmins = (await userRepo.listUsers()).filter((u) => u.role === 'admin' && u.status === 'active');
      if (activeAdmins.length <= 1) throw new Error('لا يمكن إيقاف آخر مدير نشط في النظام.');
    }
    const updatedUser = requestedStatus === 'suspended'
      ? await userRepo.suspendUser(targetId)
      : await userRepo.restoreUser(targetId);
    await recordAudit(
      adminUser,
      requestedStatus === 'suspended' ? 'إيقاف مستخدم مؤقتاً' : 'إعادة مستخدم للعمل',
      updatedUser.name,
      'allowed',
      requestedStatus === 'suspended' ? 'تم إيقاف الحساب وإلغاء جلساته مؤقتاً.' : 'تمت إعادة تفعيل الحساب للسماح بالدخول.',
      req,
      'SYSTEM'
    );
    res.json({ user: updatedUser, message: requestedStatus === 'suspended' ? 'تم إيقاف المستخدم مؤقتاً.' : 'تمت إعادة المستخدم للعمل.' });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تغيير حالة المستخدم.') });
  }
});

// 13d. Users: Permanent Delete (Admin only)
app.delete('/api/users/:id', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response) => {
  try {
    const adminUser: User = (req as any).user;
    const targetId = req.params.id;
    if (targetId === adminUser.id) throw new Error('لا يمكن حذف الحساب المستخدم حالياً.');
    const target = await userRepo.findById(targetId);
    if (!target) throw new Error('المستخدم المطلوب غير موجود.');
    if (target.role === 'admin' && target.status === 'active') {
      const activeAdmins = (await userRepo.listUsers()).filter((u) => u.role === 'admin' && u.status === 'active');
      if (activeAdmins.length <= 1) throw new Error('لا يمكن حذف آخر مدير نشط في النظام.');
    }
    await userRepo.deleteUserPermanently(targetId);
    await recordAudit(adminUser, 'حذف مستخدم نهائياً', target.name, 'allowed', 'تم حذف الحساب نهائياً من قاعدة المستخدمين مع الاحتفاظ بسجل التدقيق النصي.', req, 'SYSTEM');
    res.json({ userId: targetId, message: 'تم حذف المستخدم نهائياً من قاعدة البيانات.' });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر حذف المستخدم نهائياً.') });
  }
});

// 14. Users: Customize Individual Permissions (Admin only)
app.put('/api/users/:id/permissions', requireAuth, requirePermission('canManageUsers'), async (req: Request, res: Response) => {
  try {
    const adminUser: User = (req as any).user;
    const targetId = req.params.id;
    const { customPermissions, sectionPermissions } = req.body;

    const updatedUser = await userRepo.updateCustomPermissions(targetId, customPermissions, sectionPermissions);
    await recordAudit(
      adminUser,
      'تعديل الصلاحيات الفردية لمستخدم',
      updatedUser.name,
      'allowed',
      `تم تحديث وحفظ الصلاحيات الفردية في PostgreSQL: ${JSON.stringify(customPermissions)}`,
      req,
      'SYSTEM'
    );

    res.json({ user: updatedUser });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تعديل الصلاحيات الفردية.') });
  }
});

// 15. Audit Logs (Admin only, optional section filter)
app.get('/api/audit-logs', requireAuth, requirePermission('canViewAuditLogs'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const sectionFilter = req.query.section as (SectionCode | 'SYSTEM' | undefined);
    const validFilter = sectionFilter && ['PRIMARY_INBOUND', 'FINANCE', 'PROSECUTION_ADMINISTRATION', 'SYSTEM'].includes(sectionFilter)
      ? sectionFilter
      : undefined;
    const logs = await auditRepo.list(150, validFilter);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

// 16. Settings (Admin can edit, general read)
app.get('/api/settings', requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await settingsRepo.getSettings();
    res.json({ settings });
  } catch (err) {
    next(err);
  }
});

app.put('/api/settings', requireAuth, requirePermission('canManageSettings'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const updated = await settingsRepo.updateSettings(req.body);
    await recordAudit(user, 'تحديث إعدادات النظام', 'الإعدادات العامة', 'allowed', 'تم تعديل وحفظ إعدادات الترقيم والجهات', req);
    res.json({ settings: updated });
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'تعذر تحديث الإعدادات.') });
  }
});

// 17. Admin: Create Point-in-Time Consistent PGlite Backup
app.post('/api/admin/backups', requireAuth, requirePermission('canManageSettings'), async (req: Request, res: Response) => {
  try {
    const user: User = (req as any).user;
    const backup = await backupService.createBackup(user);
    res.status(201).json({ success: true, backup });
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err, 'فشل في إنشاء النسخة الاحتياطية.') });
  }
});

// 17b. Admin: Reset operational data and sequences across all 3 sections while preserving users & settings
app.post('/api/admin/system-reset', requireAuth, requirePermission('canManageSettings'), requireCsrf, async (req: Request, res: Response) => {
  try {
    if (req.body?.confirm !== 'RESET_OPERATIONAL_DATA') {
      res.status(400).json({ error: 'رمز تأكيد التصفير مطلوب.' });
      return;
    }
    const user: User = (req as any).user;
    const result = await systemResetRepo.resetOperationalData(user);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err, 'فشل تنفيذ عملية تصفير النظام.') });
  }
});

// 18. Admin: List All Backups
app.get('/api/admin/backups', requireAuth, requirePermission('canManageSettings'), async (req: Request, res: Response) => {
  try {
    const backups = await backupService.listBackups();
    res.json({ backups });
  } catch (err: any) {
    res.status(500).json({ error: publicErrorMessage(err, 'فشل جلب قائمة النسخ الاحتياطية.') });
  }
});

// 19. Admin: Verify and Test Restore in an Isolated Sandbox Instance
app.post('/api/admin/backups/verify-restore', requireAuth, requirePermission('canManageSettings'), async (req: Request, res: Response) => {
  try {
    const { filename } = req.body;
    if (!filename) {
      res.status(400).json({ error: 'اسم ملف النسخة الاحتياطية مطلوب للتحقق.' });
      return;
    }
    const result = await backupService.verifyRestoreInIsolation(filename);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: publicErrorMessage(err, 'فشل اختبار استعادة النسخة الاحتياطية.') });
  }
});

// 20. Admin: Download Backup Archive (Guarded by Judicial Authorization, Path-Traversal Defense, and Audit Log)
app.get(
  ['/api/admin/backups/download/:filename', '/api/admin/backups/:filename/download'],
  requireAuth,
  requirePermission('canManageSettings'),
  async (req: Request, res: Response) => {
    try {
      const user: User = (req as any).user;
      const rawFilename = req.params.filename;

      // Prevent directory traversal attacks
      if (rawFilename.includes('..') || rawFilename.includes('/') || rawFilename.includes('\\')) {
        res.status(400).json({ error: 'محاولة غير مصرح بها لاجتياز مسارات الملفات (Path traversal prohibited).' });
        return;
      }

      const filename = path.basename(rawFilename);
      const isValidBackupName =
        /^pg_backup_[a-zA-Z0-9_\-]+\.tar\.gz$/.test(filename) ||
        /^mysql_backup_[a-zA-Z0-9_\-]+\.json\.gz$/.test(filename);
      if (!isValidBackupName) {
        res.status(400).json({ error: 'اسم ملف النسخة الاحتياطية غير صالح أو يحمل صيغة غير مسموح بها.' });
        return;
      }

      const backupsDir = path.resolve(process.cwd(), 'data', 'backups');
      const filePath = path.join(backupsDir, filename);

      if (!filePath.startsWith(backupsDir) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'ملف النسخة الاحتياطية المطلوب غير موجود في مستودع النسخ.' });
        return;
      }

      const fileBuffer = fs.readFileSync(filePath);
      const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');

      await recordAudit(
        user,
        'تنزيل نسخة احتياطية لقاعدة البيانات',
        filename,
        'allowed',
        `تم تنزيل النسخة الاحتياطية بنجاح بحجم (${fileBuffer.length} بايت) وبصمة SHA-256: ${sha256}`,
        req
      );

      res.setHeader('Content-Type', 'application/gzip');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-SHA256-Checksum', sha256);
      res.setHeader('Content-Length', fileBuffer.length);
      res.send(fileBuffer);
    } catch (err: any) {
      res.status(500).json({ error: publicErrorMessage(err, 'فشل تنزيل النسخة الاحتياطية.') });
    }
  }
);

// Fallback 404 handler for any unhandled /api/* routes (prevents falling through to SPA HTML)
app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: 'المسار المطلوب غير موجود في خادم النيابة العامة (API endpoint not found).' });
});

// Global Express error handler to prevent unhandled async errors from crashing the server
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  if (!res.headersSent) {
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, 'حدث خطأ داخلي في الخادم.') });
  }
});

// ==================== VITE SPA INTEGRATION & STARTUP ====================
async function startServer() {
  try {
    // 1. Run migrations and initialize PostgreSQL tables
    console.log('[Startup] Initializing PostgreSQL database and applying migrations...');
    await runMigrations();
    console.log('[Startup] PostgreSQL database ready and verified.');

    // 2. Mount Vite middlewares in development or static in production
    if (process.env.NODE_ENV !== 'production') {
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          // WebDev Preview does not proxy the Vite HMR socket; opt in explicitly for local HMR.
          hmr: process.env.DISABLE_HMR === 'false' ? { protocol: 'wss', clientPort: 443 } : false,
          watch: process.env.DISABLE_HMR === 'false' ? {} : null,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      app.use(express.static(path.resolve(__dirname, 'dist')));
      app.get('*', (req: Request, res: Response) => {
        res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
      });
    }

    app.listen(port, '0.0.0.0', () => {
      console.log(`[Public Prosecution Inbound Server] Running on http://0.0.0.0:${port}`);
    });
  } catch (err) {
    console.error('[Startup Error] Failed to boot server:', err);
    process.exit(1);
  }
}

startServer();
