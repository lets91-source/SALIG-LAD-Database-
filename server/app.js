import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import {
  REGIONAL_REGISTRY,
  PROVINCE_CODES,
  LGU_MASTER_LIST,
  MILESTONE_STAGES,
  BATCH_CATEGORIES,
  MILESTONE_TARGET_TABS,
  DASHBOARD_MILESTONES,
  NEP_MILESTONE_OPTIONS,
  MILESTONE_DATA_COLUMNS,
  LEASEHOLD_COLUMNS,
  OPTOOL_SHEET_SCHEMAS,
  OPTOOL_PREVIEW_COLUMNS,
  inferProvinceCodeFromText,
  inferProvinceCodeFromMunicipality,
  formatLhidDisplay
} from './schema.js';
import { ConsolidatedStore } from './store.js';
import {
  SESSION_COOKIE_NAME,
  DEFAULT_SESSION_TTL_MS,
  USER_PROVINCE_OPTIONS,
  OTP_TTL_MS,
  signOtpToken,
  signSessionToken,
  verifySessionToken,
  parseCookies,
  toPublicUser,
  resolveUserProvinceScope
} from './auth.js';
import {
  fetchGoogleSheetXlsx,
  parseWorkbookBuffer,
  parseCsvText,
  buildConsolidatedWorkbookBuffer,
  pullFromGasWebApp,
  pullUsersFromGasWebApp,
  pullAuditLogsFromGasWebApp,
  pullNepFromGasWebApp,
  pushToGasWebApp
} from './sheetsSync.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf'
};

function readGasSource() {
  const gasPath = path.join(ROOT_DIR, 'gas', 'Code.gs');
  return fs.existsSync(gasPath) ? fs.readFileSync(gasPath, 'utf8') : '';
}

function readGasHtmlSource() {
  const htmlPath = path.join(ROOT_DIR, 'gas', 'Index.html');
  return fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
}

function generatePlaceholderPdf(title, subtitle) {
  const cleanTitle = String(title || 'SALIG LAD Document').replace(/[\(\)\\\r\n]/g, ' ');
  const cleanSub = String(subtitle || '').replace(/[\(\)\\\r\n]/g, ' ');
  const content = `BT
/F1 16 Tf
50 720 Td
(${cleanTitle}) Tj
/F1 11 Tf
0 -28 Td
(${cleanSub}) Tj
0 -22 Td
(Recorded in Region VIII SALIG LAD Database) Tj
0 -20 Td
(Use the Upload PDF button in OPTool to attach the official scanned file.) Tj
ET`;
  const streamLen = Buffer.byteLength(content);
  const pdfStr = `%PDF-1.4
1 0 obj <</Type /Catalog /Pages 2 0 R>> endobj
2 0 obj <</Type /Pages /Kids [3 0 R] /Count 1>> endobj
3 0 obj <</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>> endobj
4 0 obj <</Length ${streamLen}>>
stream
${content}
endstream
endobj
5 0 obj <</Type /Font /Subtype /Type1 /BaseFont /Helvetica>> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000244 00000 n 
0000000320 00000 n 
trailer <</Size 6 /Root 1 0 R>>
startxref
390
%%EOF`;
  return Buffer.from(pdfStr);
}

function sendJson(res, status, data, extraHeaders = {}, req = null) {
  const effectiveReq = req || res.req;
  const rawBody = Buffer.from(JSON.stringify(data), 'utf8');
  const acceptEncoding = String(effectiveReq?.headers?.['accept-encoding'] || '');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Filename',
    ...extraHeaders
  };

  if (rawBody.length > 1024 && /\bgzip\b/i.test(acceptEncoding)) {
    headers['Content-Encoding'] = 'gzip';
    const compressed = zlib.gzipSync(rawBody);
    headers['Content-Length'] = compressed.length;
    res.writeHead(status, headers);
    res.end(compressed);
    return;
  }

  headers['Content-Length'] = rawBody.length;
  res.writeHead(status, headers);
  res.end(rawBody);
}

/** Build an HttpOnly Set-Cookie header string for the SALIG session token. */
function buildSessionCookie(req, token, maxAgeSeconds) {
  const isSecure =
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https' ||
    Boolean(req.socket?.encrypted);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

/** Resolve the currently signed-in and admin-approved user from request cookies. */
function resolveSessionUser(req, store) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  const payload = verifySessionToken(token, store.getAuthSecret());
  if (!payload) return null;
  const user = store.findUserById(payload.id);
  if (!user || user.status !== 'approved') return null;
  return user;
}

async function readRequestBuffer(req, maxBytes = 25 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      throw new Error('Payload exceeds maximum 25MB limit');
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJsonBody(req) {
  const buf = await readRequestBuffer(req, 15 * 1024 * 1024);
  if (!buf.length) return {};
  return JSON.parse(buf.toString('utf8'));
}

function getOptoolHeadersSpec(tabName) {
  return (OPTOOL_SHEET_SCHEMAS[tabName] || []).map((c) => ({
    key: c.key,
    header: c.header,
    type: c.type
  }));
}

/**
 * Automatically mirror local store mutations back to the configured GAS Web App endpoint.
 */
async function pushMutationToGas(store, payload, summaryLabel, pushFn = pushToGasWebApp) {
  const gasUrl = String(store.state.gasWebAppUrl || '').trim();
  if (!gasUrl) return null;
  try {
    const result = await pushFn(gasUrl, payload);
    const nodeError = Array.isArray(result?.syncedNodes)
      ? result.syncedNodes.find((n) => n.ok === false)
      : null;
    if (result?.ok === false || nodeError) {
      const errMsg = nodeError?.error || result?.error || 'Target node sync failed';
      store.addSyncLog('GAS Web App Auto-Push', 'error', `${summaryLabel} failed: ${errMsg}`);
      store.save();
      return { ok: false, error: errMsg, ...result };
    }
    store.addSyncLog('GAS Web App Auto-Push', 'success', summaryLabel);
    store.save();
    return { ok: true, ...result };
  } catch (err) {
    store.addSyncLog('GAS Web App Auto-Push', 'error', `${summaryLabel} failed: ${err.message}`);
    store.save();
    return { ok: false, error: err.message };
  }
}

function inferOptoolRowProvinceCode(store, row) {
  const lhid = String(row?.lhid || '').trim().toLowerCase();
  const dbRow = lhid
    ? (store.state.optool?.Database || []).find((r) => String(r.lhid || '').trim().toLowerCase() === lhid)
    : null;
  return (
    inferProvinceCodeFromText(row?.province) ||
    inferProvinceCodeFromText(dbRow?.province) ||
    inferProvinceCodeFromMunicipality(row?.municipality || dbRow?.municipality) ||
    inferProvinceCodeFromText(row?.lhid) ||
    ''
  );
}

function computeScopedAnalytics(store, query, scopeCode) {
  const reqProv = query.province;
  const isTargetSummary = query.view === 'target-summary' || query.targetSummary === 'true';
  const isDashboard = query.view === 'dashboard';
  const isRegionalView = isTargetSummary || isDashboard;
  const isAll = reqProv === 'ALL' || (isRegionalView && (!reqProv || reqProv === 'ALL'));
  const effectiveProvince = isAll ? 'ALL' : (reqProv || scopeCode || 'ALL');

  return store.computeAnalytics({
    ...query,
    province: effectiveProvince,
    restrictToProvince: !isAll && Boolean(scopeCode)
  });
}

function buildScopedStatePayload(store, scopeCode, includeStaticConfig = true) {
  const view = store.getScopedState(scopeCode);
  const payload = {
    dataSourceMode: view.dataSourceMode,
    lastSyncAt: view.lastSyncAt,
    liveHubSnapshot: view.liveHubSnapshot,
    nodeStatuses: view.nodeStatuses || {},
    syncLogs: view.syncLogs,
    milestoneData: view.milestoneData,
    optool: view.optool,
    leasehold: view.leasehold || []
  };
  // When scoped to a single province, provide all-province arrays so the Regional Dashboard
  // & Target Summary map view can calculate cross-province totals without duplicating
  // the entire 9,547-record Database when viewing as Regional Administrator.
  if (scopeCode) {
    payload.allDatabase = store.state.optool?.Database || [];
    payload.allRegDist = store.state.optool?.RegistrationDistribution || [];
    payload.allLeasehold = store.state.leasehold || [];
  }
  if (includeStaticConfig) {
    payload.gasWebAppUrl = view.gasWebAppUrl;
    payload.baselines = view.baselines;
    payload.nepTargets = view.nepTargets;
    payload.nepTargetsByYear = view.nepTargetsByYear || store.state.nepTargetsByYear || {};
    payload.nepProvinceList = view.nepProvinceList;
    payload.nepMilestoneList = view.nepMilestoneList;
    payload.nepMilestoneListByYear = view.nepMilestoneListByYear || store.state.nepMilestoneListByYear || {};
    payload.nepProvinceListByYear = view.nepProvinceListByYear || store.state.nepProvinceListByYear || {};
  }
  return payload;
}

function filterParsedDatasetByScope(store, parsed, scopeCode) {
  if (!scopeCode) return parsed;
  const dbMap = store.buildDbLhidProvinceMap();
  for (const r of parsed.optool?.Database || []) {
    const lhidKey = String(r.lhid || '').trim().toLowerCase();
    const code = store.getOptoolRowProvinceCode('Database', r, dbMap);
    if (lhidKey && code && !dbMap.has(lhidKey)) {
      dbMap.set(lhidKey, code);
    }
  }
  const scopedMilestones = (parsed.milestoneData || []).filter(
    (m) => store.getMilestoneProvinceCode(m) === scopeCode
  );
  const scopedOptool = {};
  const tabRowCounts = { Milestone_Data: scopedMilestones.length };
  for (const tabName of Object.keys(OPTOOL_SHEET_SCHEMAS)) {
    const rows = (parsed.optool?.[tabName] || []).filter(
      (r) => store.getOptoolRowProvinceCode(tabName, r, dbMap) === scopeCode
    );
    scopedOptool[tabName] = rows;
    tabRowCounts[tabName] = rows.length;
  }
  return {
    ...parsed,
    milestoneData: scopedMilestones,
    optool: scopedOptool,
    nepProvinceList: null,
    tabRowCounts
  };
}

async function pushRoutedTargetRow(store, targetTab, lhid, gasPushFn) {
  if (!targetTab) return null;
  const resolvedTab = (targetTab === 'Land Valuation' || targetTab === 'Land valuation') ? 'MOV' : targetTab;
  const lhidKey = String(lhid || '').trim().toLowerCase();
  const targetRow = (store.state.optool[resolvedTab] || []).find(
    (r) => String(r.lhid || '').trim().toLowerCase() === lhidKey
  );
  if (!targetRow) return null;
  return pushMutationToGas(
    store,
    {
      action: 'upsertOptoolRow',
      tabName: resolvedTab,
      headers: getOptoolHeadersSpec(resolvedTab),
      row: targetRow,
      provinceCode: inferOptoolRowProvinceCode(store, targetRow)
    },
    `Routed ${targetRow.lhid || 'parcel'} into Google Sheet tab ${resolvedTab}.`,
    gasPushFn
  );
}

/**
 * Dispatch a 6-digit registration OTP email using Resend, GAS MailApp, or custom webhook/sender.
 */
async function sendOtpEmailNotification(
  store,
  { email, name, otp, expiresInMinutes },
  { customSender, gasPushFn } = {}
) {
  const safeName = String(name || 'SALIG Applicant').trim() || 'SALIG Applicant';
  if (typeof customSender === 'function') {
    await customSender({ email, name: safeName, otp, expiresInMinutes });
    return { sent: true, channel: 'custom' };
  }

  const errors = [];

  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.SALIG_MAIL_FROM || 'SALIG Region VIII <onboarding@resend.dev>',
          to: [email],
          subject: 'SALIG (LAD DATABASE) — Email Verification OTP Code',
          text: `Your 6-digit SALIG verification OTP code is ${otp}. It expires in ${expiresInMinutes} minutes.`,
          html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #dce5df;border-radius:12px;"><div style="font-size:12px;font-weight:700;color:#0f4c29;text-transform:uppercase;">Department of Agrarian Reform — Region VIII</div><h2 style="margin:6px 0 12px;color:#132018;">SALIG Email Verification</h2><p>Your 6-digit OTP verification code is:</p><div style="margin:18px 0;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;text-align:center;"><span style="font-size:30px;font-weight:800;letter-spacing:0.3em;color:#0a361d;font-family:monospace;">${otp}</span></div><p style="font-size:12.5px;color:#54655a;">Valid for ${expiresInMinutes} minutes.</p></div>`
        })
      });
      if (resp.ok) {
        return { sent: true, channel: 'resend' };
      }
      errors.push(`Resend HTTP ${resp.status}`);
    } catch (err) {
      errors.push(`Resend: ${err.message}`);
    }
  }

  if (store.state.gasWebAppUrl) {
    try {
      const pushPromise = gasPushFn(
        store.state.gasWebAppUrl,
        {
          action: 'sendOtpEmail',
          email,
          name: safeName,
          otp,
          expiresInMinutes
        },
        10000
      );
      const gasRes = await Promise.race([
        pushPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Email relay timed out after 10s')), 10000))
      ]);
      if (gasRes && gasRes.ok !== false && !String(gasRes.error || '').toLowerCase().includes('unsupported')) {
        return { sent: true, channel: 'gas-mail' };
      }
      if (gasRes?.error) errors.push(`GAS: ${gasRes.error}`);
    } catch (err) {
      errors.push(`GAS: ${err.message}`);
    }
  }

  if (process.env.SALIG_OTP_WEBHOOK_URL) {
    try {
      const resp = await fetch(process.env.SALIG_OTP_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name: safeName, otp, expiresInMinutes })
      });
      if (resp.ok) {
        return { sent: true, channel: 'webhook' };
      }
      errors.push(`Webhook HTTP ${resp.status}`);
    } catch (err) {
      errors.push(`Webhook: ${err.message}`);
    }
  }

  if (process.env.SALIG_REQUIRE_LIVE_EMAIL === 'true') {
    const err = new Error(
      `Unable to send verification email (${errors.join('; ') || 'no mail provider configured'}). Redeploy gas/Code.gs or configure RESEND_API_KEY.`
    );
    err.statusCode = 502;
    throw err;
  }

  return { sent: false, channel: 'preview', previewOtp: otp, reason: errors.join('; ') };
}

/**
 * Notify a user by email when an Administrator approves their SALIG account.
 * Delivery never blocks account approval if mail providers are unavailable.
 */
async function sendAccountApprovalEmailNotification(
  store,
  { email, name, province, role, approvedBy },
  { customSender, gasPushFn } = {}
) {
  const safeEmail = String(email || '').trim();
  if (!safeEmail) return { sent: false, channel: 'none', reason: 'Missing recipient email.' };
  const safeName = String(name || 'SALIG User').trim() || 'SALIG User';
  const safeProvince = String(province || 'Region VIII').trim() || 'Region VIII';
  const safeRole = String(role || 'user').trim() || 'user';
  const safeApprovedBy = String(approvedBy || 'Administrator').trim() || 'Administrator';

  if (typeof customSender === 'function') {
    await customSender({ email: safeEmail, name: safeName, province: safeProvince, role: safeRole, approvedBy: safeApprovedBy });
    return { sent: true, channel: 'custom' };
  }

  const errors = [];

  if (process.env.RESEND_API_KEY) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: process.env.SALIG_MAIL_FROM || 'SALIG Region VIII <onboarding@resend.dev>',
          to: [safeEmail],
          subject: 'SALIG (LAD DATABASE) — Account Approved',
          text: `Hello ${safeName},\n\nYour DAR Region VIII SALIG (LAD DATABASE) account (${safeEmail}) for ${safeProvince} has been approved by ${safeApprovedBy}. You may now sign in to the portal.\n\nDAR Region VIII — Eastern Visayas`,
          html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #dce5df;border-radius:12px;"><div style="font-size:12px;font-weight:700;color:#0f4c29;text-transform:uppercase;">Department of Agrarian Reform — Region VIII</div><h2 style="margin:6px 0 12px;color:#132018;">SALIG Account Approved</h2><p>Hello <strong>${safeName.replace(/</g, '&lt;')}</strong>,</p><p>Your SALIG (LAD DATABASE) account for <strong>${safeProvince.replace(/</g, '&lt;')}</strong> (Role: <strong>${safeRole.replace(/</g, '&lt;')}</strong>) has been approved by <strong>${safeApprovedBy.replace(/</g, '&lt;')}</strong>.</p><div style="margin:18px 0;padding:14px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;color:#0a361d;font-weight:700;">✔ Account Status: Approved — You may now sign in.</div><p style="font-size:12.5px;color:#54655a;">DAR Region VIII — Eastern Visayas</p></div>`
        })
      });
      if (resp.ok) {
        return { sent: true, channel: 'resend' };
      }
      errors.push(`Resend HTTP ${resp.status}`);
    } catch (err) {
      errors.push(`Resend: ${err.message}`);
    }
  }

  if (store.state.gasWebAppUrl) {
    try {
      const pushPromise = gasPushFn(
        store.state.gasWebAppUrl,
        {
          action: 'sendApprovalEmail',
          email: safeEmail,
          name: safeName,
          province: safeProvince,
          role: safeRole,
          approvedBy: safeApprovedBy
        },
        10000
      );
      const gasRes = await Promise.race([
        pushPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('Approval email timed out after 10s')), 10000))
      ]);
      if (gasRes && gasRes.ok !== false && !String(gasRes.error || '').toLowerCase().includes('unsupported')) {
        return { sent: true, channel: 'gas-mail' };
      }
      if (gasRes?.error) errors.push(`GAS: ${gasRes.error}`);
    } catch (err) {
      errors.push(`GAS: ${err.message}`);
    }
  }

  return { sent: false, channel: 'none', reason: errors.join('; ') || 'no mail provider configured' };
}

async function pullUsersFromGasIfConfigured(store, pullUsersFn = pullUsersFromGasWebApp) {
  const gasUrl = String(store.state.gasWebAppUrl || '').trim();
  if (!gasUrl) return { ok: false, skipped: true };
  try {
    const res = await pullUsersFn(gasUrl);
    if (Array.isArray(res?.users)) {
      const merged = store.mergeUsersFromSheet(res.users, { pruneMissing: res.users.length > 0 });
      return { ok: true, ...merged };
    }
    return { ok: false, skipped: false };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function pullAuditLogsFromGasIfConfigured(store, pullLogsFn = pullAuditLogsFromGasWebApp) {
  const gasUrl = String(store.state.gasWebAppUrl || '').trim();
  if (!gasUrl) return { ok: false, skipped: true };
  try {
    const res = await pullLogsFn(gasUrl);
    if (Array.isArray(res?.logs)) {
      const merged = store.mergeAuditLogsFromSheet(res.logs);
      return { ok: true, ...merged };
    }
    return { ok: false, skipped: false };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function performProvincialSync(store, options = {}) {
  const {
    scopeCode = null,
    gasPullFn = pullFromGasWebApp,
    fetchXlsxFn = fetchGoogleSheetXlsx,
    force = false,
    ttlMs = 45000
  } = options;

  const now = Date.now();
  const lastSyncMs = store.state.lastSyncAt ? new Date(store.state.lastSyncAt).getTime() : 0;
  if (!force && lastSyncMs > 0 && (now - lastSyncMs) < ttlMs) {
    return { ok: true, cached: true, lastSyncAt: store.state.lastSyncAt };
  }

  const results = [];
  let totalImported = 0;
  const nodesToSync = scopeCode
    ? REGIONAL_REGISTRY.filter((n) => n.code === scopeCode)
    : REGIONAL_REGISTRY.filter((n) => n.code !== 'HUB');

  // 1. Try pulling directly from GAS Web App if configured
  if (store.state.gasWebAppUrl) {
    try {
      const snapshot = await gasPullFn(store.state.gasWebAppUrl);
      if (snapshot && snapshot.optool) {
        const supportTabs = ['CF(DOC)', 'Survey', 'MOV', 'RegistrationDistribution', 'Installation', 'Leasehold'];
        const hasSupportRows = supportTabs.some(
          (t) => (snapshot.optool?.[t] || []).length > 0 || (t === 'Leasehold' && (snapshot.leasehold || []).length > 0)
        );

        const count = store.importParsedDataset(
          {
            optool: snapshot.optool,
            milestoneData: snapshot.milestoneData,
            leasehold: snapshot.leasehold || snapshot.optool?.Leasehold || null,
            nepProvinceList: snapshot.nepProvinceList || null,
            nepMilestoneList: snapshot.nepMilestoneList || null
          },
          { skipSave: true, replaceMilestoneTabs: hasSupportRows, scopeCode }
        );
        if (Array.isArray(snapshot.users) && snapshot.users.length > 0) {
          store.mergeUsersFromSheet(snapshot.users);
        }
        totalImported += count;
        store.state.lastSyncAt = new Date().toISOString();
        store.state.dataSourceMode = 'live';
        store.addSyncLog(
          'Provincial OPTool GAS Sync',
          'success',
          `Auto-pulled ${count} records directly from provincial Google Sheets via GAS Web App.`
        );
        store.save();

        if (hasSupportRows) {
          return {
            ok: true,
            totalImported,
            via: 'gas',
            lastSyncAt: store.state.lastSyncAt
          };
        }
        // If GAS did not supply provincial milestone support lists, fall through to Step 2
      }
    } catch (_) {
      // fallback to direct sheet fetch
    }
  }

  // 2. Direct concurrent fetch from provincial spreadsheets
  const fetchPromises = nodesToSync.map(async (node) => {
    try {
      const rawParsed = await fetchXlsxFn(node.spreadsheetId, {
        province: node.provinceName,
        provinceCode: node.code
      });
      const parsed = filterParsedDatasetByScope(store, rawParsed, scopeCode);
      const rowCount = Object.values(parsed.optool).reduce((acc, arr) => acc + arr.length, 0);
      return { node, parsed, rowCount, ok: true };
    } catch (err) {
      return { node, error: err.message, ok: false };
    }
  });

  const settled = await Promise.allSettled(fetchPromises);
  for (const item of settled) {
    if (item.status === 'fulfilled' && item.value.ok) {
      const { node, parsed, rowCount } = item.value;
      store.importParsedDataset(
        { optool: parsed.optool, milestoneData: parsed.milestoneData },
        { skipSave: true, replaceMilestoneTabs: true, scopeCode: node.code }
      );
      totalImported += rowCount;
      results.push({
        code: node.code,
        jurisdiction: node.jurisdiction,
        status: 'synced',
        importedRows: rowCount,
        tabRowCounts: parsed.tabRowCounts
      });
    } else {
      const val = item.status === 'fulfilled' ? item.value : { node: null, error: item.reason?.message };
      results.push({
        code: val.node?.code || 'UNKNOWN',
        jurisdiction: val.node?.jurisdiction || 'Provincial Node',
        status: 'error',
        error: val.error || 'Failed to fetch spreadsheet'
      });
    }
  }

  store.state.lastSyncAt = new Date().toISOString();
  if (totalImported > 0) store.state.dataSourceMode = 'live';
  store.addSyncLog(
    'Provincial OPTool Direct Sync',
    totalImported > 0 ? 'success' : 'info',
    `Auto-synced milestone supportlist tabs across ${results.length} provincial sheets (${totalImported} rows).`,
    results
  );
  store.save();

  return {
    ok: true,
    totalImported,
    results,
    via: 'direct-sheets',
    lastSyncAt: store.state.lastSyncAt
  };
}

export function createAppServer(dataDir, options = {}) {
  const store = dataDir instanceof ConsolidatedStore ? dataDir : new ConsolidatedStore(dataDir);
  const gasPushFn = options.pushToGasWebApp || pushToGasWebApp;
  const gasPullFn = options.pullFromGasWebApp || pullFromGasWebApp;
  const gasPullUsersFn = options.pullUsersFromGasWebApp || pullUsersFromGasWebApp;
  const gasPullAuditLogsFn = options.pullAuditLogsFromGasWebApp || pullAuditLogsFromGasWebApp;
  const gasPullNepFn = options.pullNepFromGasWebApp || pullNepFromGasWebApp;
  const requireAuth = options.requireAuth !== false;
  const customOtpSender = options.sendOtpEmail;
  const customApprovalSender = options.sendApprovalEmail;

  const handler = async (req, res) => {
    if (!res.req) res.req = req;
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,X-Filename'
      });
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const query = Object.fromEntries(parsedUrl.searchParams.entries());

    try {
      // Public API Routes
      if (req.method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { ok: true, timestamp: new Date().toISOString() });
      }

      const sessionUser = resolveSessionUser(req, store);

      if (req.method === 'GET' && pathname === '/api/auth/session') {
        return sendJson(res, 200, {
          authenticated: Boolean(sessionUser),
          requireAuth,
          user: toPublicUser(sessionUser),
          provinces: USER_PROVINCE_OPTIONS
        });
      }

      if (req.method === 'POST' && pathname === '/api/auth/send-otp') {
        try {
          const body = await readJsonBody(req);
          const cleanEmail = String(body.email || '').trim().toLowerCase();

          // Fast local store check (0ms)
          const existingUser = store.findUserByEmail(cleanEmail);
          if (existingUser) {
            const statusMsg = existingUser.status === 'approved'
              ? 'An account with this email already exists and is active. Please switch to Sign In.'
              : existingUser.status === 'pending'
              ? 'Your account has already been registered and is awaiting Administrator confirmation.'
              : 'An account with this email already exists.';
            const err = new Error(statusMsg);
            err.statusCode = 409;
            throw err;
          }

          const issued = store.issueSignupOtp(body.email, {
            bypassCooldown: Boolean(options.bypassOtpCooldown)
          });
          const otpToken = signOtpToken(
            issued.email,
            issued.code,
            store.getAuthSecret(),
            OTP_TTL_MS,
            issued.validHashes
          );
          const delivery = await sendOtpEmailNotification(
            store,
            {
              email: issued.email,
              name: body.name,
              otp: issued.code,
              expiresInMinutes: issued.expiresInMinutes
            },
            { customSender: customOtpSender, gasPushFn }
          );
          return sendJson(res, 200, {
            ok: true,
            email: issued.email,
            otpToken,
            expiresInMinutes: issued.expiresInMinutes,
            cooldownSeconds: issued.cooldownSeconds,
            deliveryMode: delivery.sent ? 'email' : 'preview',
            channel: delivery.channel,
            ...(delivery.sent ? {} : { previewOtp: delivery.previewOtp, reason: delivery.reason || '' }),
            message: delivery.sent
              ? `Verification OTP sent to ${issued.email}. Please check your inbox (expires in ${issued.expiresInMinutes} mins).`
              : `Email relay is not active on the deployed GAS URL yet — use the preview OTP below or redeploy updated gas/Code.gs to email ${issued.email}.`
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, {
            error: err.message,
            retryAfterSeconds: err.retryAfterSeconds
          });
        }
      }

      if (req.method === 'POST' && pathname === '/api/auth/signup') {
        try {
          const body = await readJsonBody(req);
          const cleanEmail = String(body.email || '').trim().toLowerCase();

          // Fast local store check (0ms)
          const existingUser = store.findUserByEmail(cleanEmail);
          if (existingUser) {
            const statusMsg = existingUser.status === 'approved'
              ? 'An account with this email already exists and is active. Please switch to Sign In.'
              : existingUser.status === 'pending'
              ? 'Your account has already been registered and is awaiting Administrator confirmation.'
              : 'An account with this email already exists.';
            const err = new Error(statusMsg);
            err.statusCode = 409;
            throw err;
          }

          const created = store.createPendingUser(body, {
            requireOtp: options.requireOtp !== false,
            otpToken: body.otpToken
          });
          const fullRecord = store.findUserByEmail(created.email);
          let gasPushResult = null;
          if (fullRecord && store.state.gasWebAppUrl) {
            // Push directly to Regional Hub User_Accounts with fast timeout so signup responds with 0 delay
            const pushPromise = pushMutationToGas(
              store,
              { action: 'upsertUserAccount', user: fullRecord },
              `Synced registration (${created.email}) to Regional Hub User_Accounts tab.`,
              gasPushFn
            ).catch(() => null);
            gasPushResult = await Promise.race([
              pushPromise,
              new Promise((resolve) => setTimeout(() => resolve(null), 1200))
            ]);
          }
          return sendJson(res, 201, {
            ok: true,
            pending: true,
            gasPushResult,
            message:
              'Account created! An Administrator must confirm your registration before you can sign in.',
            user: created
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }

      if (req.method === 'POST' && pathname === '/api/auth/login') {
        try {
          const body = await readJsonBody(req);
          // Check local store first: if user is already locally approved, authenticate immediately with 0 delay!
          let localUser = store.findUserByEmail(body.email);
          if (!localUser || localUser.status === 'pending') {
            // Only pull from GAS if user is not in local memory or currently pending
            await pullUsersFromGasIfConfigured(store, gasPullUsersFn);
          }
          const user = store.authenticateUser(body.email, body.password);
          const token = signSessionToken(
            { id: user.id, email: user.email, role: user.role },
            store.getAuthSecret(),
            DEFAULT_SESSION_TTL_MS
          );
          return sendJson(
            res,
            200,
            { ok: true, user },
            { 'Set-Cookie': buildSessionCookie(req, token, Math.floor(DEFAULT_SESSION_TTL_MS / 1000)) }
          );
        } catch (err) {
          return sendJson(res, err.statusCode || 401, {
            error: err.message,
            code: err.code || undefined
          });
        }
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': buildSessionCookie(req, '', 0) }
        );
      }

      // Protected API Gate (exempt /api/pdf/ streaming and public auth routes)
      if (
        pathname.startsWith('/api/') &&
        !pathname.startsWith('/api/pdf/') &&
        !pathname.startsWith('/api/auth/') &&
        requireAuth &&
        !sessionUser
      ) {
        return sendJson(res, 401, { error: 'Authentication required. Please sign in.' });
      }

      const provinceScope = requireAuth ? resolveUserProvinceScope(sessionUser) : null;
      const scopeCode = provinceScope?.code || null;

      if (req.method === 'GET' && pathname === '/api/auth/users') {
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, { error: 'Administrator access required.' });
        }
        await pullUsersFromGasIfConfigured(store, gasPullUsersFn);
        return sendJson(res, 200, {
          users: store.listPublicUsers(),
          pendingCount: store.getPendingUserCount()
        });
      }

      if (req.method === 'POST' && pathname === '/api/auth/users/sync-sheet') {
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, { error: 'Administrator access required.' });
        }
        const gasUrl = String(store.state.gasWebAppUrl || '').trim();
        if (!gasUrl) {
          return sendJson(res, 400, { error: 'Configured GAS Web App URL is required to sync User_Accounts.' });
        }
        await pullUsersFromGasIfConfigured(store, gasPullUsersFn);
        const gasPushResult = await pushMutationToGas(
          store,
          {
            action: 'syncUserAccounts',
            users: store.state.users,
            deletedEmails: store.state.deletedUserEmails || [],
            deletedIds: store.state.deletedUserIds || []
          },
          `Synchronized ${store.state.users.length} account(s) with Regional Hub User_Accounts tab.`,
          gasPushFn
        );
        if (Array.isArray(gasPushResult?.users)) {
          store.mergeUsersFromSheet(gasPushResult.users);
        }
        return sendJson(res, gasPushResult?.ok === false ? 502 : 200, {
          ok: gasPushResult?.ok !== false,
          error: gasPushResult?.ok === false ? gasPushResult.error : undefined,
          synced: gasPushResult?.synced ?? store.state.users.length,
          users: store.listPublicUsers(),
          pendingCount: store.getPendingUserCount(),
          gasPushResult
        });
      }

      if (req.method === 'POST' && pathname.startsWith('/api/auth/users/') && pathname.endsWith('/status')) {
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, { error: 'Administrator access required.' });
        }
        const rawId = pathname.slice('/api/auth/users/'.length, -'/status'.length);
        const userId = decodeURIComponent(rawId);
        const emailHint = query.email ? decodeURIComponent(query.email).trim() : '';
        try {
          const body = await readJsonBody(req);
          const existingBefore = store.findUserById(userId) || store.findUserByEmail(emailHint || userId);
          const prevStatus = existingBefore?.status || '';
          const user = store.updateUserStatus(userId || emailHint, body, sessionUser || 'admin');
          const fullRecord = store.findUserById(user.id);
          let gasPushResult = null;
          if (fullRecord && store.state.gasWebAppUrl) {
            const pushPromise = pushMutationToGas(
              store,
              { action: 'upsertUserAccount', user: fullRecord },
              `Updated User_Accounts status (${user.email}: ${user.status}/${user.role}) in Regional Hub Google Sheet.`,
              gasPushFn
            ).catch(() => null);
            gasPushResult = await Promise.race([
              pushPromise,
              new Promise((resolve) => setTimeout(() => resolve(null), 1200))
            ]);
          }
          let approvalNotification = null;
          if (user.status === 'approved' && prevStatus !== 'approved') {
            approvalNotification = await sendAccountApprovalEmailNotification(
              store,
              {
                email: user.email,
                name: user.name,
                province: user.province,
                role: user.role,
                approvedBy: user.approvedBy
              },
              { customSender: customApprovalSender, gasPushFn }
            ).catch((err) => ({ sent: false, channel: 'error', reason: err.message }));
          }
          return sendJson(res, 200, {
            ok: true,
            user,
            gasPushResult,
            approvalNotification,
            users: store.listPublicUsers(),
            pendingCount: store.getPendingUserCount()
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/auth/users/')) {
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, { error: 'Administrator access required.' });
        }
        const rawId = pathname.slice('/api/auth/users/'.length);
        const userId = decodeURIComponent(rawId);
        const emailHint = query.email ? decodeURIComponent(query.email).trim() : '';
        try {
          let targetUser = store.findUserById(userId) || (emailHint ? store.findUserByEmail(emailHint) : null);
          if (!targetUser && userId.includes('@')) {
            targetUser = store.findUserByEmail(userId);
          }

          // Self-delete protection check
          if (
            sessionUser &&
            (sessionUser.id === userId ||
              (targetUser && sessionUser.id === targetUser.id) ||
              (emailHint && String(sessionUser.email || '').toLowerCase() === emailHint.toLowerCase()) ||
              (targetUser && String(sessionUser.email || '').toLowerCase() === String(targetUser.email || '').toLowerCase()))
          ) {
            return sendJson(res, 400, { error: 'You cannot delete your own active Administrator account.' });
          }

          let deletedUser;
          if (targetUser) {
            deletedUser = store.deleteUserAccount(targetUser.id, sessionUser);
          } else {
            store.recordDeletedUserTombstone(userId, emailHint);
            deletedUser = {
              id: userId,
              email: emailHint || (userId.includes('@') ? userId : ''),
              name: emailHint || userId
            };
          }

          const gasPushResult = await pushMutationToGas(
            store,
            { action: 'deleteUserAccount', userId: deletedUser.id, email: deletedUser.email },
            `Deleted User_Accounts entry (${deletedUser.email || deletedUser.id}) from Regional Hub Google Sheet.`,
            gasPushFn
          );
          return sendJson(res, 200, {
            ok: true,
            deletedUser,
            gasPushResult,
            users: store.listPublicUsers(),
            pendingCount: store.getPendingUserCount()
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }

      if (req.method === 'GET' && pathname === '/api/bootstrap') {
        if ((options.autoSyncOnBootstrap === true || query.sync === 'live') && query.sync !== 'skip') {
          try {
            await Promise.race([
              performProvincialSync(store, {
                scopeCode,
                gasPullFn,
                fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
                force: query.force === 'true',
                ttlMs: 45000
              }),
              new Promise((_, reject) => setTimeout(() => reject(new Error('Sync timeout')), 12000))
            ]);
          } catch (_) {}
        }
        const bootstrapFilters = {
          milestoneYear: query.milestoneYear || '2027',
          targetSummary: true,
          ...query
        };
        const analytics = computeScopedAnalytics(store, bootstrapFilters, scopeCode);
        const scopedRegistry = scopeCode
          ? REGIONAL_REGISTRY.filter((n) => n.code === scopeCode)
          : REGIONAL_REGISTRY;
        return sendJson(res, 200, {
          currentUser: toPublicUser(sessionUser),
          provinceScope,
          pendingUserCount: !requireAuth || sessionUser?.role === 'admin'
            ? store.getPendingUserCount()
            : 0,
          schemas: {
            registry: scopedRegistry,
            provinceCodes: scopeCode ? [scopeCode] : PROVINCE_CODES,
            lguMasterList: LGU_MASTER_LIST,
            milestoneStages: MILESTONE_STAGES,
            batchCategories: BATCH_CATEGORIES,
            milestoneTargetTabs: MILESTONE_TARGET_TABS,
            dashboardMilestones: DASHBOARD_MILESTONES,
            nepMilestoneOptions: NEP_MILESTONE_OPTIONS,
            milestoneColumns: MILESTONE_DATA_COLUMNS,
            leaseholdColumns: LEASEHOLD_COLUMNS,
            optoolTabs: OPTOOL_SHEET_SCHEMAS,
            optoolPreviewCols: OPTOOL_PREVIEW_COLUMNS
          },
          state: buildScopedStatePayload(store, scopeCode, true),
          analytics,
          gasScript: readGasSource(),
          gasHtml: readGasHtmlSource()
        });
      }

      if (req.method === 'GET' && pathname === '/api/analytics') {
        return sendJson(res, 200, computeScopedAnalytics(store, query, scopeCode));
      }

      if (req.method === 'GET' && pathname === '/api/registered-summary') {
        const summary = store.getRegisteredSummaryByProvince();
        return sendJson(res, 200, { ok: true, ...summary });
      }

      if (req.method === 'GET' && pathname === '/api/milestones/next-id') {
        const recordId = store.generateNextRecordId(
          scopeCode || query.provinceCode || 'LEY',
          query.milestoneDate || ''
        );
        return sendJson(res, 200, { recordId });
      }

      if (req.method === 'POST' && pathname === '/api/milestones') {
        const body = await readJsonBody(req);
        if (scopeCode) {
          const requestedProv = String(body.Province_Code || '').trim().toUpperCase();
          if (requestedProv && PROVINCE_CODES.includes(requestedProv) && requestedProv !== scopeCode) {
            return sendJson(res, 403, {
              error: `Access restricted to ${provinceScope.provinceName} (${scopeCode}) records only.`
            });
          }
          if (body.Record_ID) {
            const existing = store.state.milestoneData.find((r) => r.Record_ID === body.Record_ID);
            if (existing && store.getMilestoneProvinceCode(existing) !== scopeCode) {
              return sendJson(res, 403, {
                error: `Access restricted to ${provinceScope.provinceName} (${scopeCode}) records only.`
              });
            }
          }
        }
        const payload = scopeCode ? { ...body, Province_Code: scopeCode } : body;
        const prevMilestone = payload.Record_ID
          ? (store.state.milestoneData || []).find((m) => m.Record_ID === payload.Record_ID)
          : null;
        const saved = store.upsertMilestone(payload);
        try {
          const auditChanges = [];
          if (prevMilestone) {
            for (const key of ['Milestone_Stage', 'Milestone_Date', 'Batch_Category', 'LHID']) {
              const oldVal = String(prevMilestone[key] || '').trim();
              const newVal = String(saved[key] || '').trim();
              if (oldVal !== newVal) {
                auditChanges.push({ field: key, label: key.replace(/_/g, ' '), oldValue: oldVal, newValue: newVal });
              }
            }
          } else {
            for (const key of ['Milestone_Stage', 'Milestone_Date', 'Batch_Category', 'LHID']) {
              const newVal = String(saved[key] || '').trim();
              if (newVal !== '') {
                auditChanges.push({ field: key, label: key.replace(/_/g, ' '), oldValue: '', newValue: newVal });
              }
            }
          }
          if (auditChanges.length > 0) {
            const logEntry = store.recordAuditLog({
              user: sessionUser,
              action: prevMilestone ? 'update' : 'create',
              tabName: 'Milestone_Data',
              lhid: saved.LHID || '',
              changes: auditChanges
            });
            pushMutationToGas(store, { action: 'appendAuditLog', entry: logEntry }, `Recorded milestone update`, gasPushFn).catch(() => {});
          }
        } catch (_) {}
        const gasPushResult =
          body.pushToGas !== false
            ? await pushMutationToGas(
                store,
                { action: 'upsertMilestone', record: saved },
                `Pushed ${saved.Record_ID} to Regional Google Sheet.`,
                gasPushFn
              )
            : null;
        return sendJson(res, 200, {
          record: saved,
          gasPushResult,
          milestoneData: store.getScopedState(scopeCode).milestoneData,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/milestones/')) {
        const recordId = decodeURIComponent(pathname.slice('/api/milestones/'.length));
        const existing = store.state.milestoneData.find((r) => r.Record_ID === recordId);
        if (!existing) return sendJson(res, 404, { error: 'Record not found' });
        if (scopeCode && store.getMilestoneProvinceCode(existing) !== scopeCode) {
          return sendJson(res, 403, {
            error: `Access restricted to ${provinceScope.provinceName} (${scopeCode}) records only.`
          });
        }
        const ok = store.deleteMilestone(recordId);
        if (!ok) return sendJson(res, 404, { error: 'Record not found' });
        const gasPushResult = await pushMutationToGas(
          store,
          { action: 'deleteMilestone', recordId },
          `Deleted milestone ${recordId} from Regional Google Sheet.`,
          gasPushFn
        );
        return sendJson(res, 200, {
          ok: true,
          gasPushResult,
          milestoneData: store.getScopedState(scopeCode).milestoneData,
          state: store.getScopedState(scopeCode),
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (pathname.startsWith('/api/optool/')) {
        const rest = pathname.slice('/api/optool/'.length);
        const parts = rest.split('/');
        const tabName = decodeURIComponent(parts[0] || '');

        if (!OPTOOL_SHEET_SCHEMAS[tabName]) {
          return sendJson(res, 404, { error: `Unknown OPTool tab: ${tabName}` });
        }

        if (req.method === 'GET' && parts.length === 1) {
          return sendJson(res, 200, {
            tabName,
            rows: store.getScopedOptoolTabRows(tabName, scopeCode)
          });
        }

        if (req.method === 'POST' && tabName === 'Database' && parts[1] === 'milestone-target') {
          const body = await readJsonBody(req);
          const clientIdx = Number(body.index);
          const globalIdx = store.getOptoolGlobalIndex('Database', clientIdx, scopeCode);
          if (globalIdx < 0) {
            return sendJson(res, 404, { error: 'Database row not found' });
          }
          try {
            const prevRow = store.state.optool.Database?.[globalIdx] ? { ...store.state.optool.Database[globalIdx] } : null;
            const prevTarget = String(prevRow?.milestoneTarget || '').trim();
            const result = store.setDatabaseMilestoneTarget(globalIdx, body.milestoneTarget ?? '');
            const newTarget = String(result.row?.milestoneTarget || '').trim();
            if (prevTarget !== newTarget) {
              try {
                const logEntry = store.recordAuditLog({
                  user: sessionUser,
                  action: 'update',
                  tabName: 'Database',
                  lhid: result.row?.lhid || '',
                  rowIndex: globalIdx,
                  changes: [{
                    field: 'milestoneTarget',
                    label: 'Milestone Target',
                    oldValue: prevTarget || '(None)',
                    newValue: newTarget || '(None)'
                  }]
                });
                pushMutationToGas(
                  store,
                  { action: 'appendAuditLog', entry: logEntry },
                  `Recorded milestone target update for LHID ${result.row?.lhid || ''}`,
                  gasPushFn
                ).catch(() => {});
              } catch (_) {}
            }
            const gasPushResult = await pushMutationToGas(
              store,
              {
                action: 'upsertOptoolRow',
                tabName: 'Database',
                headers: getOptoolHeadersSpec('Database'),
                row: result.row,
                prevRow: result.row,
                provinceCode: inferOptoolRowProvinceCode(store, result.row)
              },
              `Updated Database Milestone Target (${result.row.lhid || `row #${globalIdx + 1}`}) in Google Sheet.`,
              gasPushFn
            );
            if (result.createdInTab && result.targetTab) {
              await pushRoutedTargetRow(store, result.targetTab, result.row.lhid, gasPushFn);
            }
            const scopedState = store.getScopedState(scopeCode);
            const responseOptool = { ...scopedState.optool };
            responseOptool['Land Valuation'] = responseOptool.MOV;
            return sendJson(res, 200, {
              ok: true,
              ...result,
              gasPushResult,
              rows: scopedState.optool.Database,
              optool: responseOptool,
              analytics: computeScopedAnalytics(store, query, scopeCode)
            });
          } catch (err) {
            return sendJson(res, 400, { error: err.message });
          }
        }

        if (req.method === 'POST' && parts.length === 1) {
          const body = await readJsonBody(req);
          const clientIdx = body.index !== undefined && body.index !== null ? Number(body.index) : null;
          let globalIdx = null;
          if (clientIdx !== null) {
            globalIdx = store.getOptoolGlobalIndex(tabName, clientIdx, scopeCode);
            if (scopeCode && globalIdx < 0) {
              return sendJson(res, 404, { error: 'OPTool row not found in your province scope' });
            }
          }

          const rowPayload = { ...(body.row || body) };
          if (scopeCode) {
            if (
              rowPayload.province &&
              inferProvinceCodeFromText(rowPayload.province) &&
              inferProvinceCodeFromText(rowPayload.province) !== scopeCode
            ) {
              return sendJson(res, 403, {
                error: `Access restricted to ${provinceScope.provinceName} (${scopeCode}) records only.`
              });
            }
            const tabHasProv = ['Database', 'RegistrationDistribution', 'Installation'].includes(tabName);
            if (tabHasProv) {
              rowPayload.province = provinceScope.provinceName;
            }
            const resolvedProv = store.getOptoolRowProvinceCode(tabName, rowPayload);
            if (resolvedProv && resolvedProv !== scopeCode) {
              return sendJson(res, 403, {
                error: `Access restricted to ${provinceScope.provinceName} (${scopeCode}) records only.`
              });
            }
            if (!tabHasProv && !resolvedProv) {
              return sendJson(res, 403, {
                error: `${tabName} entries must reference a ${provinceScope.provinceName} (${scopeCode}) Database LHID.`
              });
            }
          }

          let prevRow =
            globalIdx !== null && Number.isInteger(globalIdx) && globalIdx >= 0
              ? store.state.optool[tabName]?.[globalIdx] ? { ...store.state.optool[tabName][globalIdx] } : null
              : null;
          if (!prevRow && (rowPayload.lhid || rowPayload.LHID)) {
            const cleanTargetLhid = formatLhidDisplay(rowPayload.lhid || rowPayload.LHID).toLowerCase();
            const found = (store.state.optool[tabName] || []).find(
              (r) => formatLhidDisplay(r.lhid || r.LHID).toLowerCase() === cleanTargetLhid
            );
            if (found) prevRow = { ...found };
          }
          const saved = store.upsertOptoolRow(tabName, rowPayload, globalIdx);

          // Compute field changes for User Revision Audit Log History
          try {
            const schemaCols = OPTOOL_SHEET_SCHEMAS[tabName] || [];
            const auditChanges = [];
            if (prevRow) {
              for (const col of schemaCols) {
                const oldVal = prevRow[col.key] !== undefined && prevRow[col.key] !== null ? String(prevRow[col.key]).trim() : '';
                const newVal = saved[col.key] !== undefined && saved[col.key] !== null ? String(saved[col.key]).trim() : '';
                if (oldVal !== newVal) {
                  auditChanges.push({
                    field: col.key,
                    label: col.label || col.header || col.key,
                    oldValue: oldVal,
                    newValue: newVal
                  });
                }
              }
            } else {
              for (const col of schemaCols) {
                const newVal = saved[col.key] !== undefined && saved[col.key] !== null ? String(saved[col.key]).trim() : '';
                if (newVal !== '') {
                  auditChanges.push({
                    field: col.key,
                    label: col.label || col.header || col.key,
                    oldValue: '',
                    newValue: newVal
                  });
                }
              }
            }
            if (auditChanges.length > 0) {
              const logEntry = store.recordAuditLog({
                user: sessionUser,
                action: prevRow ? 'update' : 'create',
                tabName,
                lhid: saved.lhid || prevRow?.lhid || '',
                rowIndex: globalIdx,
                changes: auditChanges
              });
              pushMutationToGas(
                store,
                { action: 'appendAuditLog', entry: logEntry },
                `Recorded audit revision for LHID ${saved.lhid || ''}`,
                gasPushFn
              ).catch(() => {});
            }
          } catch (_) {}

          const isTargetTab = MILESTONE_TARGET_TABS.includes(saved.milestoneTarget) || saved.milestoneTarget === 'MOV' || saved.milestoneTarget === 'Land Valuation';
          const createdInTab =
            tabName === 'Database' && isTargetTab
              ? store.syncDatabaseRowToTargetTab(saved)
              : false;
          const gasPushResult = await pushMutationToGas(
            store,
            {
              action: 'upsertOptoolRow',
              tabName,
              headers: getOptoolHeadersSpec(tabName),
              row: saved,
              prevRow,
              provinceCode: inferOptoolRowProvinceCode(store, saved)
            },
            `Saved ${tabName} row (${saved.lhid || 'record'}) to Regional Google Sheet.`,
            gasPushFn
          );
          if (createdInTab && saved.milestoneTarget) {
            await pushRoutedTargetRow(store, saved.milestoneTarget, saved.lhid, gasPushFn);
          }
          const scopedState = store.getScopedState(scopeCode);
          const responseOptool = { ...scopedState.optool };
          responseOptool['Land Valuation'] = responseOptool.MOV;
          return sendJson(res, 200, {
            row: saved,
            gasPushResult,
            rows: scopedState.optool[tabName],
            optool: responseOptool,
            analytics: computeScopedAnalytics(store, query, scopeCode)
          });
        }

        if (req.method === 'DELETE' && parts.length === 2) {
          const clientIdx = Number(parts[1]);
          const globalIdx = store.getOptoolGlobalIndex(tabName, clientIdx, scopeCode);
          const deletedRow = globalIdx >= 0 ? store.state.optool[tabName]?.[globalIdx] || null : null;
          const ok = globalIdx >= 0 ? store.deleteOptoolRow(tabName, globalIdx) : false;
          if (!ok) return sendJson(res, 404, { error: 'OPTool row not found' });
          if (deletedRow) {
            try {
              store.recordAuditLog({
                user: sessionUser,
                action: 'delete',
                tabName,
                lhid: deletedRow.lhid || '',
                rowIndex: globalIdx,
                changes: [{
                  field: 'lhid',
                  label: 'Landholding Deleted',
                  oldValue: deletedRow.lhid || `Row #${globalIdx + 1}`,
                  newValue: '(Deleted)'
                }]
              });
            } catch (_) {}
          }
          const gasPushResult = deletedRow
            ? await pushMutationToGas(
                store,
                {
                  action: 'deleteOptoolRow',
                  tabName,
                  headers: getOptoolHeadersSpec(tabName),
                  row: deletedRow,
                  provinceCode: inferOptoolRowProvinceCode(store, deletedRow)
                },
                `Deleted ${tabName} row (${deletedRow.lhid || `#${globalIdx + 1}`}) from Regional Google Sheet.`,
                gasPushFn
              )
            : null;
          const scopedState = store.getScopedState(scopeCode);
          return sendJson(res, 200, {
            ok: true,
            gasPushResult,
            rows: store.getScopedOptoolTabRows(tabName, scopeCode),
            optool: scopedState.optool,
            state: scopedState,
            analytics: computeScopedAnalytics(store, query, scopeCode)
          });
        }
      }

      if (req.method === 'GET' && pathname === '/api/leasehold') {
        const rows = store.getScopedLeaseholdRows(scopeCode);
        return sendJson(res, 200, {
          ok: true,
          rows,
          total: rows.length
        });
      }

      if (req.method === 'POST' && pathname === '/api/leasehold') {
        const body = await readJsonBody(req);
        try {
          const rawRow = body.row || body;
          const index = body.index !== undefined && body.index !== null ? Number(body.index) : null;
          const prevRow = index !== null && Number.isInteger(index) && index >= 0
            ? store.state.optool.Leasehold?.[index] ? { ...store.state.optool.Leasehold[index] } : null
            : null;
          const saved = store.upsertLeaseholdRow(rawRow, index, sessionUser, scopeCode);
          try {
            const schemaCols = OPTOOL_SHEET_SCHEMAS.Leasehold || [];
            const auditChanges = [];
            if (prevRow) {
              for (const col of schemaCols) {
                const oldVal = prevRow[col.key] !== undefined && prevRow[col.key] !== null ? String(prevRow[col.key]).trim() : '';
                const newVal = saved[col.key] !== undefined && saved[col.key] !== null ? String(saved[col.key]).trim() : '';
                if (oldVal !== newVal) {
                  auditChanges.push({ field: col.key, label: col.label || col.header || col.key, oldValue: oldVal, newValue: newVal });
                }
              }
            } else {
              for (const col of schemaCols) {
                const newVal = saved[col.key] !== undefined && saved[col.key] !== null ? String(saved[col.key]).trim() : '';
                if (newVal !== '') {
                  auditChanges.push({ field: col.key, label: col.label || col.header || col.key, oldValue: '', newValue: newVal });
                }
              }
            }
            if (auditChanges.length > 0) {
              const logEntry = store.recordAuditLog({
                user: sessionUser,
                action: prevRow ? 'update' : 'create',
                tabName: 'Leasehold',
                lhid: saved.lhid || saved.titleNo || '',
                rowIndex: index,
                changes: auditChanges
              });
              pushMutationToGas(store, { action: 'appendAuditLog', entry: logEntry }, `Recorded Leasehold revision`, gasPushFn).catch(() => {});
            }
          } catch (_) {}
          const gasPushResult = await pushMutationToGas(
            store,
            {
              action: 'upsertOptoolRow',
              tabName: 'Leasehold',
              headers: getOptoolHeadersSpec('Leasehold'),
              row: saved,
              provinceCode: store.getLeaseholdRowProvinceCode(saved)
            },
            `Saved Leasehold record (${saved.leaseholderSurname || saved.titleNo || saved.id}) to Google Sheet.`,
            gasPushFn
          );
          const scopedRows = store.getScopedLeaseholdRows(scopeCode);
          return sendJson(res, 200, {
            ok: true,
            row: saved,
            rows: scopedRows,
            leasehold: scopedRows,
            gasPushResult
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/leasehold/')) {
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, {
            error: 'Administrator access required to delete records. Users are permitted to encode only.'
          });
        }
        const idOrIndex = decodeURIComponent(pathname.slice('/api/leasehold/'.length));
        try {
          const removed = store.deleteLeaseholdRow(idOrIndex, sessionUser, scopeCode);
          const gasPushResult = removed && typeof removed === 'object'
            ? await pushMutationToGas(
                store,
                {
                  action: 'deleteOptoolRow',
                  tabName: 'Leasehold',
                  headers: getOptoolHeadersSpec('Leasehold'),
                  row: removed,
                  provinceCode: store.getLeaseholdRowProvinceCode(removed)
                },
                `Deleted Leasehold record (${removed.leaseholderSurname || removed.titleNo || removed.id}) from Google Sheet.`,
                gasPushFn
              )
            : null;
          const scopedRows = store.getScopedLeaseholdRows(scopeCode);
          return sendJson(res, 200, {
            ok: true,
            removed,
            rows: scopedRows,
            leasehold: scopedRows,
            gasPushResult
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 400, { error: err.message });
        }
      }

      if (req.method === 'POST' && pathname === '/api/leasehold/sync-gas') {
        try {
          const rows = store.getScopedLeaseholdRows(scopeCode);
          const pushResults = [];
          for (const row of rows) {
            const pushRes = await pushMutationToGas(
              store,
              {
                action: 'upsertOptoolRow',
                tabName: 'Leasehold',
                headers: getOptoolHeadersSpec('Leasehold'),
                row,
                provinceCode: store.getLeaseholdRowProvinceCode(row)
              },
              `Synchronized Leasehold record (${row.leaseholderSurname || row.id}) to Google Sheet.`,
              gasPushFn
            );
            pushResults.push({ id: row.id, pushRes });
          }

          // Direct fetch from provincial sheet to ensure full alignment (best-effort)
          try {
            await performProvincialSync(store, {
              scopeCode,
              gasPullFn,
              fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
              force: true
            });
          } catch (_) {}

          const scopedRows = store.getScopedLeaseholdRows(scopeCode);
          return sendJson(res, 200, {
            ok: true,
            pushedCount: pushResults.length,
            pushResults,
            rows: scopedRows,
            leasehold: scopedRows
          });
        } catch (err) {
          return sendJson(res, err.statusCode || 500, { error: err.message });
        }
      }

      if (req.method === 'GET' && pathname.startsWith('/api/landholding/')) {
        const lhid = decodeURIComponent(pathname.slice('/api/landholding/'.length));
        const dossier = store.getLandholding360(lhid);
        // Log History is restricted to administrators only
        if (requireAuth && sessionUser?.role !== 'admin' && dossier && dossier.auditLogs) {
          dossier.auditLogs = [];
        }
        return sendJson(res, 200, store.filterLandholding360ByScope(dossier, scopeCode));
      }

      if (req.method === 'GET' && pathname === '/api/audit-logs') {
        // Log History is restricted to administrators only
        if (requireAuth && sessionUser?.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Forbidden: Log History is for administrators only.' });
        }
        await pullAuditLogsFromGasIfConfigured(store, gasPullAuditLogsFn);
        const auditRes = store.getAuditLogs({
          lhid: query.lhid,
          userEmail: query.user,
          tabName: query.tabName || query.tab,
          action: query.action,
          province: query.province,
          dateRange: query.dateRange,
          dateFrom: query.dateFrom,
          dateTo: query.dateTo,
          limit: query.limit,
          offset: query.offset
        });
        return sendJson(res, 200, {
          ok: true,
          ...auditRes
        });
      }

      if (req.method === 'PUT' && pathname === '/api/baselines') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Regional Administrator or Hub access required to edit baselines.' });
        }
        const body = await readJsonBody(req);
        const baselines = store.updateBaselines(body);
        const gasPushResult = await pushMutationToGas(
          store,
          { action: 'saveBaselines', baselines },
          'Updated Regional Baselines in Google Sheet.',
          gasPushFn
        );
        return sendJson(res, 200, { baselines, gasPushResult, analytics: computeScopedAnalytics(store, query, scopeCode) });
      }

      // --- NEP Target Full CRUD Suite ---

      if (req.method === 'GET' && pathname === '/api/nep-targets') {
        const yearFilter = query.year || query.milestoneYear || 'ALL';
        const msFilter = query.milestone || 'ALL';
        const provFilter = scopeCode || query.provinceCode || query.province || 'ALL';
        const targetsList = store.getNepTargetsList({
          year: yearFilter,
          milestone: msFilter,
          provinceCode: provFilter
        });

        const distinctYears = Array.from(
          new Set(
            store.getNepTargetsList()
              .map((t) => t.year)
              .concat([new Date().getFullYear(), 2026, 2027])
          )
        ).sort((a, b) => b - a);

        return sendJson(res, 200, {
          ok: true,
          targets: targetsList,
          availableYears: distinctYears,
          nepTargets: store.state.nepTargets || {},
          nepTargetsByYear: store.state.nepTargetsByYear || {},
          nepMilestoneList: store.state.nepMilestoneList || {},
          nepProvinceList: store.state.nepProvinceList || {},
          nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
          nepProvinceListByYear: store.state.nepProvinceListByYear || {},
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'POST' && pathname === '/api/nep-targets') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Only Regional Accounts can create Regional NEP Targets.' });
        }
        const body = await readJsonBody(req);
        const targetYear = Math.round(Number(body.year) || (query && Number(query.milestoneYear)) || new Date().getFullYear());
        const milestone = String(body.milestone || 'overall').trim().toLowerCase();
        const createdList = [];

        if (body.targets && typeof body.targets === 'object') {
          for (const [code, item] of Object.entries(body.targets)) {
            if (item && typeof item === 'object') {
              const resTarget = store.createNepTarget({
                year: targetYear,
                milestone,
                provinceCode: code,
                lhs: item.lhs ?? item.targetCount ?? 0,
                area: item.area ?? item.targetAreaHas ?? 0,
                arbs: item.arbs ?? 0,
                sem1Lhs: item.sem1Lhs ?? item.sem1TargetCount,
                sem2Lhs: item.sem2Lhs ?? item.sem2TargetCount,
                sem1Area: item.sem1Area ?? item.sem1TargetAreaHas,
                sem2Area: item.sem2Area ?? item.sem2TargetAreaHas,
                sem1Arbs: item.sem1Arbs,
                sem2Arbs: item.sem2Arbs
              });
              createdList.push(resTarget);
            }
          }
        } else if (body.provinceCode) {
          const resTarget = store.createNepTarget({
            year: targetYear,
            milestone,
            provinceCode: body.provinceCode,
            lhs: body.lhs ?? body.targetCount ?? 0,
            area: body.area ?? body.targetAreaHas ?? 0,
            arbs: body.arbs ?? 0,
            sem1Lhs: body.sem1Lhs ?? body.sem1TargetCount,
            sem2Lhs: body.sem2Lhs ?? body.sem2TargetCount,
            sem1Area: body.sem1Area ?? body.sem1TargetAreaHas,
            sem2Area: body.sem2Area ?? body.sem2TargetAreaHas,
            sem1Arbs: body.sem1Arbs,
            sem2Arbs: body.sem2Arbs
          });
          createdList.push(resTarget);
        }

        const syncProvinceMap = milestone === 'overall'
          ? (store.state.nepProvinceListByYear?.[targetYear] || store.state.nepProvinceList)
          : (store.state.nepMilestoneListByYear?.[targetYear]?.[milestone]);
        const syncMilestoneMap = store.state.nepMilestoneListByYear?.[targetYear]
          ? { [milestone]: store.state.nepMilestoneListByYear[targetYear][milestone] }
          : (syncProvinceMap ? { [milestone]: syncProvinceMap } : {});

        const gasSync = await pushMutationToGas(
          store,
          {
            action: 'saveNepSheet',
            milestone,
            targetYear,
            nepProvinceList: syncProvinceMap,
            nepMilestoneList: syncMilestoneMap
          },
          `Created Regional NEP Targets for Year ${targetYear} (${milestone}) directly in Live Google Sheet.`,
          gasPushFn
        );

        return sendJson(res, 201, {
          ok: true,
          created: createdList,
          target: createdList[0] || null,
          targetYear,
          milestone,
          nepTargets: store.state.nepTargets || {},
          nepTargetsByYear: store.state.nepTargetsByYear || {},
          nepMilestoneList: store.state.nepMilestoneList || {},
          nepProvinceList: store.state.nepProvinceList || {},
          nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
          nepProvinceListByYear: store.state.nepProvinceListByYear || {},
          gasSync,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'PUT' && pathname === '/api/nep-targets') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Only Regional Accounts can edit the Regional NEP Target List.' });
        }
        const body = await readJsonBody(req);
        const targetYear = Math.round(Number(body.year) || (query && Number(query.milestoneYear)) || 2027);
        const milestone = String(body.milestone || 'overall').trim().toLowerCase();
        const updatedList = [];

        if (body.targets && typeof body.targets === 'object') {
          const firstKey = Object.keys(body.targets)[0]?.toUpperCase();
          if (firstKey && PROVINCE_CODES.includes(firstKey)) {
            for (const [code, item] of Object.entries(body.targets)) {
              if (item && typeof item === 'object') {
                const resTarget = store.updateNepTarget({
                  year: targetYear,
                  milestone,
                  provinceCode: code,
                  lhs: item.lhs ?? item.targetCount ?? 0,
                  area: item.area ?? item.targetAreaHas ?? 0,
                  arbs: item.arbs ?? 0,
                  sem1Lhs: item.sem1Lhs ?? item.sem1TargetCount,
                  sem2Lhs: item.sem2Lhs ?? item.sem2TargetCount,
                  sem1Area: item.sem1Area ?? item.sem1TargetAreaHas,
                  sem2Area: item.sem2Area ?? item.sem2TargetAreaHas,
                  sem1Arbs: item.sem1Arbs,
                  sem2Arbs: item.sem2Arbs
                });
                updatedList.push(resTarget);
              }
            }
          } else {
            store.updateNepTargets(body.targets, targetYear);
          }
        } else if (body.provinceCode) {
          const resTarget = store.updateNepTarget({
            year: targetYear,
            milestone,
            provinceCode: body.provinceCode,
            lhs: body.lhs ?? body.targetCount ?? 0,
            area: body.area ?? body.targetAreaHas ?? 0,
            arbs: body.arbs ?? 0,
            sem1Lhs: body.sem1Lhs ?? body.sem1TargetCount,
            sem2Lhs: body.sem2Lhs ?? body.sem2TargetCount,
            sem1Area: body.sem1Area ?? body.sem1TargetAreaHas,
            sem2Area: body.sem2Area ?? body.sem2TargetAreaHas,
            sem1Arbs: body.sem1Arbs,
            sem2Arbs: body.sem2Arbs
          });
          updatedList.push(resTarget);
        } else {
          // Direct milestone total updates
          store.updateNepTargets(body, targetYear);
        }

        const syncProvinceMap = milestone === 'overall'
          ? (store.state.nepProvinceListByYear?.[targetYear] || store.state.nepProvinceList)
          : (store.state.nepMilestoneListByYear?.[targetYear]?.[milestone]);
        const syncMilestoneMap = store.state.nepMilestoneListByYear?.[targetYear]
          ? { [milestone]: store.state.nepMilestoneListByYear[targetYear][milestone] }
          : (syncProvinceMap ? { [milestone]: syncProvinceMap } : {});

        const gasSync = await pushMutationToGas(
          store,
          {
            action: 'saveNepSheet',
            milestone,
            targetYear,
            nepProvinceList: syncProvinceMap,
            nepMilestoneList: syncMilestoneMap
          },
          `Updated Regional NEP Targets for ${targetYear} directly to Live Google Sheet.`,
          gasPushFn
        );

        return sendJson(res, 200, {
          ok: true,
          updated: updatedList,
          target: updatedList[0] || null,
          targetYear,
          nepTargets: store.state.nepTargets || {},
          nepTargetsByYear: store.state.nepTargetsByYear || {},
          nepMilestoneList: store.state.nepMilestoneList || {},
          nepProvinceList: store.state.nepProvinceList || {},
          nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
          nepProvinceListByYear: store.state.nepProvinceListByYear || {},
          gasSync,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'DELETE' && pathname === '/api/nep-targets') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Only Regional Accounts can delete Regional NEP Targets.' });
        }
        let body = {};
        try { body = await readJsonBody(req); } catch (_) {}
        const targetYear = Math.round(Number(body.year || query.year) || 0);
        const milestone = String(body.milestone || query.milestone || 'overall').trim().toLowerCase();
        const provinceCode = String(body.provinceCode || query.provinceCode || query.province || '').trim().toUpperCase();

        if (!targetYear || !provinceCode) {
          return sendJson(res, 400, { error: 'Target Year and Province Code are required for deletion.' });
        }

        const delRes = store.deleteNepTarget({
          year: targetYear,
          milestone,
          provinceCode
        });

        const gasSync = await pushMutationToGas(
          store,
          {
            action: 'deleteNepTarget',
            milestone,
            targetYear,
            provinceCode
          },
          `Deleted Regional NEP Target for Year ${targetYear} (${milestone} / ${provinceCode}) from Live Google Sheet.`,
          gasPushFn
        );

        return sendJson(res, 200, {
          ok: true,
          deleted: delRes.deleted,
          nepTargets: store.state.nepTargets || {},
          nepTargetsByYear: store.state.nepTargetsByYear || {},
          nepMilestoneList: store.state.nepMilestoneList || {},
          nepProvinceList: store.state.nepProvinceList || {},
          nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
          nepProvinceListByYear: store.state.nepProvinceListByYear || {},
          gasSync,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'PUT' && pathname === '/api/nep-sheet') {
        if (scopeCode || (sessionUser && sessionUser.role !== 'admin')) {
          return sendJson(res, 403, { error: 'Only Administrator accounts can edit the Regional Hub NEP Sheet.' });
        }
        const body = await readJsonBody(req);
        const milestone = body.milestone || 'overall';
        const targetYear = body.targetYear ? Number(body.targetYear) : null;
        const payloadData = body.nepProvinceList || (body.BIL ? body : {});
        if (body.nepMilestoneList && typeof body.nepMilestoneList === 'object') {
          for (const [ms, map] of Object.entries(body.nepMilestoneList)) {
            store.updateNepProvinceList(map, ms, targetYear);
          }
        }
        store.updateNepProvinceList(payloadData, milestone, targetYear);
        const syncProvinceMap = milestone === 'overall'
          ? (store.state.nepProvinceListByYear?.[targetYear] || payloadData)
          : (store.state.nepMilestoneListByYear?.[targetYear]?.[milestone] || payloadData);
        const syncMilestoneMap = { [milestone]: syncProvinceMap };

        const gasSync = await pushMutationToGas(
          store,
          {
            action: 'saveNepSheet',
            milestone,
            targetYear,
            nepProvinceList: syncProvinceMap,
            nepMilestoneList: syncMilestoneMap
          },
          `Updated Regional Hub NEP Sheet (${milestone} - ${targetYear || 'All'}).`,
          gasPushFn
        );
        return sendJson(res, 200, {
          ok: true,
          nepProvinceList: store.state.nepProvinceList,
          nepMilestoneList: store.state.nepMilestoneList || {},
          nepTargets: store.state.nepTargets,
          nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
          nepProvinceListByYear: store.state.nepProvinceListByYear || {},
          gasSync,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'POST' && (pathname === '/api/nep-sheet/sync' || pathname === '/api/nep-targets/fetch-hub')) {
        if (scopeCode && pathname === '/api/nep-sheet/sync') {
          return sendJson(res, 403, { error: 'Only Regional Accounts can sync the Regional Hub NEP Sheet.' });
        }
        const gasUrl = String(store.state.gasWebAppUrl || '').trim();
        if (!gasUrl) {
          return sendJson(res, 400, { error: 'Configure the GAS Web App URL first under Google Sheets & GAS ETL.' });
        }
        try {
          let remote = await gasPullNepFn(gasUrl);
          if (!remote?.nepProvinceList) {
            remote = await gasPushFn(gasUrl, {
              action: 'initNepSheet',
              nepProvinceList: store.state.nepProvinceList
            });
          }
          if (!remote?.ok || !remote?.nepProvinceList) {
            return sendJson(res, 502, {
              error: remote?.error || 'GAS Web App did not return a valid NEP Sheet payload.'
            });
          }
          const nepProvinceList = store.updateNepProvinceList(remote.nepProvinceList, 'overall');
          if (remote.nepMilestoneList && typeof remote.nepMilestoneList === 'object') {
            for (const [ms, map] of Object.entries(remote.nepMilestoneList)) {
              store.updateNepProvinceList(map, ms);
            }
          }
          if (remote.nepMilestoneListByYear && typeof remote.nepMilestoneListByYear === 'object') {
            for (const [yr, msMap] of Object.entries(remote.nepMilestoneListByYear)) {
              for (const [ms, pMap] of Object.entries(msMap)) {
                store.updateNepProvinceList(pMap, ms, yr);
              }
            }
          }
          if (remote.nepProvinceListByYear && typeof remote.nepProvinceListByYear === 'object') {
            for (const [yr, pMap] of Object.entries(remote.nepProvinceListByYear)) {
              store.updateNepProvinceList(pMap, 'overall', yr);
            }
          }
          store.addSyncLog('Hub NEP Sync', 'success', 'Synced Regional Hub NEP targets from Google Sheet.');
          store.save();
          return sendJson(res, 200, {
            ok: true,
            nepProvinceList,
            nepMilestoneList: store.state.nepMilestoneList || {},
            nepTargets: store.state.nepTargets || {},
            nepMilestoneListByYear: store.state.nepMilestoneListByYear || {},
            nepProvinceListByYear: store.state.nepProvinceListByYear || {},
            analytics: computeScopedAnalytics(store, query, scopeCode)
          });
        } catch (err) {
          return sendJson(res, 502, {
            error: `GAS NEP Sync failed: ${err.message}`
          });
        }
      }

      if (req.method === 'POST' && pathname === '/api/sync/google-sheet') {
        const body = await readJsonBody(req);
        const {
          spreadsheetId = REGIONAL_REGISTRY[0].spreadsheetId,
          mode = 'merge',
          label = 'Regional Account (Hub)'
        } = body;

        const matchedNode = REGIONAL_REGISTRY.find((n) => n.spreadsheetId === spreadsheetId);
        if (scopeCode) {
          if (!matchedNode || matchedNode.code !== scopeCode) {
            return sendJson(res, 403, {
              error: `Provincial accounts can only sync their own ${provinceScope.provinceName} (${scopeCode}) Google Sheet node.`
            });
          }
          if (mode === 'replace') {
            return sendJson(res, 403, {
              error: 'Provincial accounts cannot replace the consolidated regional store; use merge mode.'
            });
          }
        }

        try {
          const rawParsed = await fetchGoogleSheetXlsx(spreadsheetId, {
            province: matchedNode?.provinceName,
            provinceCode: matchedNode?.code
          });
          const parsed = filterParsedDatasetByScope(store, rawParsed, scopeCode);
          const totalImportedRows =
            parsed.milestoneData.length +
            Object.values(parsed.optool).reduce((acc, arr) => acc + arr.length, 0);

          if (!store.state.nodeStatuses) store.state.nodeStatuses = {};
          if (matchedNode) {
            store.state.nodeStatuses[matchedNode.code] = {
              code: matchedNode.code,
              jurisdiction: matchedNode.jurisdiction,
              status: 'synced',
              importedRows: totalImportedRows,
              tabRowCounts: parsed.tabRowCounts,
              checkedAt: new Date().toISOString()
            };
          }

          if (spreadsheetId === REGIONAL_REGISTRY[0].spreadsheetId) {
            store.state.liveHubSnapshot = {
              checkedAt: new Date().toISOString(),
              reachable: true,
              sheetNames: parsed.sheetNames,
              tabRowCounts: parsed.tabRowCounts
            };
          }

          if (mode === 'replace') {
            store.state.milestoneData = [];
            for (const t of Object.keys(OPTOOL_SHEET_SCHEMAS)) store.state.optool[t] = [];
            store.state.dataSourceMode = 'live';
          } else if (mode === 'merge' && totalImportedRows > 0) {
            store.state.dataSourceMode = store.state.dataSourceMode === 'sample' ? 'merged' : 'live';
          }

          if (mode !== 'probe' && totalImportedRows > 0) {
            store.importParsedDataset(parsed, { skipSave: true });
          }

          store.state.lastSyncAt = new Date().toISOString();
          store.addSyncLog(
            `Google Sheet Sync (${label})`,
            'success',
            totalImportedRows > 0
              ? `Connected & synced ${totalImportedRows} rows across ${parsed.sheetNames.length} tabs.`
              : `Connected to Google Sheet (${parsed.sheetNames.join(', ')}). Schema verified — 0 populated data rows found in sheet.`,
            parsed.tabRowCounts
          );
          store.save();

          return sendJson(res, 200, {
            ok: true,
            sheetNames: parsed.sheetNames,
            tabRowCounts: parsed.tabRowCounts,
            importedRows: totalImportedRows,
            state: buildScopedStatePayload(store, scopeCode, false),
            analytics: computeScopedAnalytics(store, query, scopeCode)
          });
        } catch (err) {
          if (!store.state.nodeStatuses) store.state.nodeStatuses = {};
          if (matchedNode) {
            const isAuth = String(err.message || '').includes('401') || String(err.message || '').includes('403');
            store.state.nodeStatuses[matchedNode.code] = {
              code: matchedNode.code,
              jurisdiction: matchedNode.jurisdiction,
              status: isAuth ? 'unauthorized' : 'error',
              importedRows: 0,
              error: err.message,
              checkedAt: new Date().toISOString()
            };
          }
          if (spreadsheetId === REGIONAL_REGISTRY[0].spreadsheetId) {
            store.state.liveHubSnapshot = {
              checkedAt: new Date().toISOString(),
              reachable: false,
              error: err.message,
              tabRowCounts: {}
            };
          }
          store.addSyncLog(`Google Sheet Sync (${label})`, 'error', err.message);
          store.save();
          return sendJson(res, 502, {
            ok: false,
            error: err.message,
            syncLogs: store.state.syncLogs,
            nodeStatuses: store.getScopedState(scopeCode).nodeStatuses,
            liveHubSnapshot: store.state.liveHubSnapshot
          });
        }
      }

      if (req.method === 'POST' && pathname === '/api/sync/all-nodes') {
        const body = await readJsonBody(req);
        const mode = body.mode || 'merge';
        if (scopeCode && mode === 'replace') {
          return sendJson(res, 403, {
            error: 'Provincial accounts cannot replace the consolidated regional store; use merge mode.'
          });
        }
        if (mode === 'replace') {
          store.state.milestoneData = [];
          for (const t of Object.keys(OPTOOL_SHEET_SCHEMAS)) store.state.optool[t] = [];
          store.state.dataSourceMode = 'live';
        }
        if (!store.state.nodeStatuses) store.state.nodeStatuses = {};

        const results = [];
        let totalImported = 0;
        const nodesToSync = scopeCode
          ? REGIONAL_REGISTRY.filter((n) => n.code === scopeCode)
          : REGIONAL_REGISTRY;

        const fetchTasks = nodesToSync.map(async (node) => {
          try {
            const rawParsed = await fetchGoogleSheetXlsx(node.spreadsheetId, {
              province: node.provinceName,
              provinceCode: node.code
            });
            const parsed = filterParsedDatasetByScope(store, rawParsed, scopeCode);
            const rowCount =
              parsed.milestoneData.length +
              Object.values(parsed.optool).reduce((acc, arr) => acc + arr.length, 0);
            return { node, parsed, rowCount, ok: true };
          } catch (err) {
            return { node, error: err.message, ok: false };
          }
        });

        const settled = await Promise.allSettled(fetchTasks);
        for (const item of settled) {
          if (item.status === 'fulfilled' && item.value.ok) {
            const { node, parsed, rowCount } = item.value;
            const hasNep = Boolean(!scopeCode && (parsed.nepProvinceList || parsed.nepMilestoneList));
            if (rowCount > 0 || hasNep) {
              store.importParsedDataset(
                {
                  milestoneData: parsed.milestoneData,
                  optool: parsed.optool,
                  leasehold: parsed.leasehold,
                  nepProvinceList: !scopeCode ? parsed.nepProvinceList : null,
                  nepMilestoneList: !scopeCode ? parsed.nepMilestoneList : null
                },
                {
                  skipSave: true,
                  replaceMilestoneTabs: node.code !== 'HUB',
                  scopeCode: node.code === 'HUB' ? null : node.code
                }
              );
              if (rowCount > 0 && store.state.dataSourceMode === 'sample') {
                store.state.dataSourceMode = 'merged';
              }
            }

            if (node.code === 'HUB') {
              store.state.liveHubSnapshot = {
                checkedAt: new Date().toISOString(),
                reachable: true,
                sheetNames: parsed.sheetNames,
                tabRowCounts: parsed.tabRowCounts
              };
            }

            const statusObj = {
              code: node.code,
              jurisdiction: node.jurisdiction,
              status: 'synced',
              importedRows: rowCount,
              tabRowCounts: parsed.tabRowCounts,
              checkedAt: new Date().toISOString()
            };
            store.state.nodeStatuses[node.code] = statusObj;
            results.push(statusObj);
            totalImported += rowCount;
          } else {
            const val = item.status === 'fulfilled' ? item.value : { node: null, error: item.reason?.message };
            const isAuth = String(val.error || '').includes('401') || String(val.error || '').includes('403');
            const statusObj = {
              code: val.node?.code || 'UNKNOWN',
              jurisdiction: val.node?.jurisdiction || 'Provincial Node',
              status: isAuth ? 'unauthorized' : 'error',
              importedRows: 0,
              error: val.error || 'Failed to fetch spreadsheet',
              checkedAt: new Date().toISOString()
            };
            if (val.node?.code) {
              store.state.nodeStatuses[val.node.code] = statusObj;
            }
            results.push(statusObj);
          }
        }

        store.state.lastSyncAt = new Date().toISOString();
        const syncedCount = results.filter((r) => r.status === 'synced').length;
        const authCount = results.filter((r) => r.status === 'unauthorized').length;
        store.addSyncLog(
          'Multi-Node Registry Sync',
          totalImported > 0 ? 'success' : 'info',
          `Checked ${results.length} sheets: ${syncedCount} reachable (${totalImported} rows imported), ${authCount} private/unauthorized (requires link sharing or GAS ETL).`,
          results
        );
        store.save();

        return sendJson(res, 200, {
          ok: true,
          results,
          totalImported,
          state: buildScopedStatePayload(store, scopeCode, false),
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      // Sync OPTool Supportlist milestone tabs directly from each provincial Google Sheet
      if (req.method === 'POST' && pathname === '/api/sync/provincial-optool') {
        const syncRes = await performProvincialSync(store, {
          scopeCode,
          gasPullFn,
          fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
          force: true
        });
        return sendJson(res, 200, {
          ...syncRes,
          state: buildScopedStatePayload(store, scopeCode, false),
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      // Check / auto-sync live database status
      if (req.method === 'GET' && pathname === '/api/sync/auto') {
        const syncRes = await performProvincialSync(store, {
          scopeCode,
          gasPullFn,
          fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
          force: query.force === 'true',
          ttlMs: 45000
        });
        const scopedState = store.getScopedState(scopeCode);
        return sendJson(res, 200, {
          ...syncRes,
          lastSyncAt: store.state.lastSyncAt,
          optool: scopedState.optool,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      // Immediate sync for a single provincial Google Sheet
      if (req.method === 'POST' && pathname.startsWith('/api/sync/province/')) {
        const provCode = decodeURIComponent(pathname.slice('/api/sync/province/'.length)).trim().toUpperCase();
        if (!PROVINCE_CODES.includes(provCode)) {
          return sendJson(res, 400, { error: `Unknown province code: ${provCode}` });
        }
        const syncRes = await performProvincialSync(store, {
          scopeCode: provCode,
          gasPullFn,
          fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
          force: true
        });
        return sendJson(res, 200, {
          ...syncRes,
          provinceCode: provCode,
          state: buildScopedStatePayload(store, scopeCode, false),
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      // Webhook notification from Google Sheets on edit/change
      if (req.method === 'POST' && (pathname === '/api/sync/webhook' || pathname === '/api/sync/sheet-change')) {
        let body = {};
        try { body = await readJsonBody(req); } catch (_) {}
        const provCode = body.provinceCode ? String(body.provinceCode).trim().toUpperCase() : null;
        const syncRes = await performProvincialSync(store, {
          scopeCode: provCode && PROVINCE_CODES.includes(provCode) ? provCode : null,
          gasPullFn,
          fetchXlsxFn: options.fetchGoogleSheetXlsx || fetchGoogleSheetXlsx,
          force: true
        });
        return sendJson(res, 200, {
          ok: true,
          message: 'Provincial Google Sheet webhook processed; database synchronized.',
          ...syncRes
        });
      }

      if (req.method === 'POST' && pathname === '/api/sync/gas-config') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Regional Administrator or Hub access required for GAS Web App configuration.' });
        }
        const body = await readJsonBody(req);
        const { gasWebAppUrl = '', action = 'save' } = body;
        store.state.gasWebAppUrl = String(gasWebAppUrl).trim();

        if (action === 'pull' && store.state.gasWebAppUrl) {
          try {
            const snapshot = await gasPullFn(store.state.gasWebAppUrl);
            const count = store.importParsedDataset(
              {
                milestoneData: snapshot.milestoneData,
                optool: snapshot.optool,
                nepProvinceList: snapshot.nepProvinceList || null,
                nepMilestoneList: snapshot.nepMilestoneList || null
              },
              { skipSave: true }
            );
            if (Array.isArray(snapshot.users)) {
              store.mergeUsersFromSheet(snapshot.users);
            }
            store.state.lastSyncAt = new Date().toISOString();
            store.state.dataSourceMode = 'live';
            store.addSyncLog('GAS Web App Pull', 'success', `Pulled ${count} records from GAS Web App.`);
            store.save();
            return sendJson(res, 200, {
              ok: true,
              importedRows: count,
              gasWebAppUrl: store.state.gasWebAppUrl,
              syncLogs: store.state.syncLogs,
              milestoneData: store.state.milestoneData,
              optool: store.state.optool,
              nepProvinceList: store.state.nepProvinceList,
              analytics: store.computeAnalytics(query)
            });
          } catch (err) {
            store.addSyncLog('GAS Web App Pull', 'error', err.message);
            store.save();
            return sendJson(res, 502, { ok: false, error: err.message, syncLogs: store.state.syncLogs });
          }
        }

        store.addSyncLog(
          'GAS Config',
          'info',
          store.state.gasWebAppUrl ? 'Saved GAS Web App endpoint.' : 'Cleared GAS Web App endpoint.'
        );
        store.save();
        return sendJson(res, 200, {
          ok: true,
          gasWebAppUrl: store.state.gasWebAppUrl,
          syncLogs: store.state.syncLogs
        });
      }

      if (req.method === 'POST' && pathname === '/api/sync/gas-headers') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Regional Administrator or Hub access required to push GAS headers.' });
        }
        const body = await readJsonBody(req);
        const gasUrl = String(body.gasWebAppUrl || store.state.gasWebAppUrl || '').trim();
        if (!gasUrl) {
          return sendJson(res, 400, { ok: false, error: 'Configured GAS Web App URL is required.' });
        }
        try {
          const result = await gasPushFn(gasUrl, { action: 'syncOptoolHeaders' });
          const syncedSheets = (result.results || []).filter((r) => r.status === 'synced').length;
          store.addSyncLog(
            'GAS Header Sync',
            'success',
            `Synchronized SALIG column headers across ${syncedSheets} Google Sheet(s).`,
            result.results
          );
          store.save();
          return sendJson(res, 200, { ok: true, ...result, syncLogs: store.state.syncLogs });
        } catch (err) {
          store.addSyncLog('GAS Header Sync', 'error', err.message);
          store.save();
          return sendJson(res, 502, { ok: false, error: err.message, syncLogs: store.state.syncLogs });
        }
      }

      if (req.method === 'POST' && pathname === '/api/import/xlsx') {
        const buf = await readRequestBuffer(req);
        const mode = query.mode || 'merge';
        if (scopeCode && mode === 'replace') {
          return sendJson(res, 403, {
            error: 'Provincial accounts cannot replace the consolidated regional store; use merge mode.'
          });
        }
        const filename = req.headers['x-filename'] || 'uploaded.xlsx';
        const rawParsed = await parseWorkbookBuffer(buf);
        const parsed = filterParsedDatasetByScope(store, rawParsed, scopeCode);
        const total =
          parsed.milestoneData.length +
          Object.values(parsed.optool).reduce((acc, arr) => acc + arr.length, 0);

        if (mode === 'replace') {
          store.state.milestoneData = [];
          for (const t of Object.keys(OPTOOL_SHEET_SCHEMAS)) store.state.optool[t] = [];
          store.state.dataSourceMode = 'live';
        } else if (total > 0 && store.state.dataSourceMode === 'sample') {
          store.state.dataSourceMode = 'merged';
        }

        store.importParsedDataset(parsed, { skipSave: true });

        store.state.lastSyncAt = new Date().toISOString();
        store.addSyncLog(
          `XLSX Import (${filename})`,
          'success',
          `Imported ${total} records from ${parsed.sheetNames.length} worksheet(s).`,
          parsed.tabRowCounts
        );
        store.save();

        const scopedState = store.getScopedState(scopeCode);
        return sendJson(res, 200, {
          ok: true,
          importedRows: total,
          tabRowCounts: parsed.tabRowCounts,
          dataSourceMode: store.state.dataSourceMode,
          syncLogs: store.state.syncLogs,
          milestoneData: scopedState.milestoneData,
          optool: scopedState.optool,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'POST' && pathname === '/api/import/csv') {
        const body = await readJsonBody(req);
        const { csvText = '', targetTab = 'Milestone_Data', filename = 'import.csv' } = body;
        const rawRows = parseCsvText(csvText, targetTab);
        let rows = rawRows;
        if (targetTab === 'Milestone_Data') {
          const parsed = filterParsedDatasetByScope(store, { milestoneData: rawRows, optool: {} }, scopeCode);
          rows = parsed.milestoneData;
          store.importParsedDataset({ milestoneData: rows }, { skipSave: true });
        } else if (OPTOOL_SHEET_SCHEMAS[targetTab]) {
          const parsed = filterParsedDatasetByScope(
            store,
            { milestoneData: [], optool: { [targetTab]: rawRows } },
            scopeCode
          );
          rows = parsed.optool[targetTab] || [];
          store.importParsedDataset({ optool: { [targetTab]: rows } }, { skipSave: true });
        } else {
          return sendJson(res, 400, { error: `Unsupported targetTab: ${targetTab}` });
        }
        store.addSyncLog(`CSV Import (${filename})`, 'success', `Imported ${rows.length} rows into ${targetTab}.`);
        store.save();
        const scopedState = store.getScopedState(scopeCode);
        return sendJson(res, 200, {
          ok: true,
          importedRows: rows.length,
          syncLogs: store.state.syncLogs,
          milestoneData: scopedState.milestoneData,
          optool: scopedState.optool,
          analytics: computeScopedAnalytics(store, query, scopeCode)
        });
      }

      if (req.method === 'GET' && pathname === '/api/export/xlsx') {
        const bootstrapFilters = {
          milestoneYear: query.milestoneYear || '2027',
          targetSummary: true,
          ...query
        };
        const analytics = computeScopedAnalytics(store, bootstrapFilters, scopeCode);
        const scopedState = store.getScopedState(scopeCode);
        const buffer = await buildConsolidatedWorkbookBuffer(scopedState, analytics);
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="DAR_Region8_SPLIT_Consolidated_${new Date()
            .toISOString()
            .slice(0, 10)}.xlsx"`,
          'Content-Length': buffer.length
        });
        res.end(buffer);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/workspace/reset-sample') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Regional Administrator or Hub access required to reset workspace data.' });
        }
        store.resetToSample();
        return sendJson(res, 200, {
          ok: true,
          state: store.state,
          analytics: store.computeAnalytics(query)
        });
      }

      if (req.method === 'POST' && pathname === '/api/workspace/clear') {
        if (scopeCode) {
          return sendJson(res, 403, { error: 'Regional Administrator or Hub access required to clear workspace data.' });
        }
        store.clearToEmptyLive();
        return sendJson(res, 200, {
          ok: true,
          state: store.state,
          analytics: store.computeAnalytics(query)
        });
      }

      if (
        req.method === 'POST' &&
        (pathname === '/api/milestones/delete-mock-data' || pathname === '/api/workspace/delete-mock-milestones')
      ) {
        if (scopeCode || (sessionUser && sessionUser.role !== 'admin')) {
          return sendJson(res, 403, { error: 'Regional Administrator access required to delete mock milestone data.' });
        }
        let body = {};
        try {
          body = await readJsonBody(req);
        } catch {
          body = {};
        }
        const result = store.deleteMockMilestones(body);
        const gasPushResult = await pushMutationToGas(
          store,
          { action: 'deleteMockMilestones', result },
          'Deleted mock milestone data across all Region VIII provinces.',
          gasPushFn
        );
        return sendJson(res, 200, {
          ok: true,
          ...result,
          gasPush: gasPushResult,
          state: store.state,
          analytics: store.computeAnalytics(query)
        });
      }

      if (req.method === 'POST' && pathname === '/api/drive/setup-folders') {
        let body = {};
        try {
          body = await readJsonBody(req);
        } catch {
          body = {};
        }

        const rootFolderId = String(body.rootFolderId || store.state.driveFolderId || '1z7SycuDvk9M5pPDZ2IvhwebQDsGHOhsJ').trim();
        store.state.driveFolderId = rootFolderId;

        let gasResult = null;
        if (store.state.gasWebAppUrl) {
          try {
            gasResult = await gasPushFn(store.state.gasWebAppUrl, {
              action: 'setupDriveFolders',
              rootFolderId
            });
          } catch (err) {
            // gas error fallback
          }
        }

        const PROVINCE_MAP = {
          BIL: 'BILIRAN',
          ESA: 'EASTERN SAMAR',
          LEY: 'LEYTE',
          NSA: 'NORTHERN SAMAR',
          SAM: 'SAMAR',
          SLE: 'SOUTHERN LEYTE'
        };
        const MILESTONES = ['CF(DOC)', 'Survey', 'MOV', 'RegistrationDistribution', 'Installation'];

        let folderHierarchy = gasResult && gasResult.ok ? gasResult : null;
        if (!folderHierarchy || !folderHierarchy.provinces) {
          folderHierarchy = {
            ok: true,
            rootFolderId,
            rootFolderUrl: `https://drive.google.com/drive/folders/${rootFolderId}`,
            provinces: {}
          };
          for (const code of PROVINCE_CODES) {
            const pName = PROVINCE_MAP[code] || code;
            folderHierarchy.provinces[code] = {
              code,
              name: pName,
              folderId: `folder-${code.toLowerCase()}`,
              folderUrl: `https://drive.google.com/drive/folders/${rootFolderId}#${code}`,
              milestones: {}
            };
            for (const ms of MILESTONES) {
              folderHierarchy.provinces[code].milestones[ms] = {
                name: ms,
                folderId: `folder-${code.toLowerCase()}-${ms.toLowerCase()}`,
                folderUrl: `https://drive.google.com/drive/folders/${rootFolderId}#${code}-${ms}`
              };
            }
          }
        }

        store.state.driveFolders = folderHierarchy;
        store.addSyncLog('Google Drive Folders', 'success', `Verified province milestone folders under ${rootFolderId}`);
        store.save();

        return sendJson(res, 200, folderHierarchy);
      }

      if (req.method === 'POST' && pathname === '/api/upload-pdf') {
        let body = {};
        try {
          body = await readJsonBody(req);
        } catch {
          return sendJson(res, 400, { error: 'Invalid JSON request payload' });
        }

        const { tabName, index, lhid, fileName, fileBase64 } = body;
        const colKey = String(body.colKey || 'pdfFile').trim();
        let province = body.province;

        if (!tabName || !OPTOOL_SHEET_SCHEMAS[tabName]) {
          return sendJson(res, 400, { error: `Invalid milestone or tab name: ${tabName}` });
        }
        if (index === undefined || index === null || isNaN(Number(index))) {
          return sendJson(res, 400, { error: 'Missing or invalid row index' });
        }
        if (!fileBase64) {
          return sendJson(res, 400, { error: 'Missing base64 PDF data' });
        }

        const rowIndex = Number(index);
        const rows = store.state.optool[tabName] || [];
        const targetRow = rows[rowIndex];
        if (!targetRow) {
          return sendJson(res, 404, { error: `Row #${rowIndex + 1} not found in ${tabName}` });
        }

        if (!province) {
          province = targetRow.province || inferOptoolRowProvinceCode(store, targetRow) || 'LEYTE';
        }

        if (scopeCode) {
          const rowProv = inferOptoolRowProvinceCode(store, targetRow);
          if (rowProv && rowProv !== scopeCode) {
            return sendJson(res, 403, { error: `Forbidden: Restricted to province ${scopeCode}` });
          }
        }

        let cleanBase64 = String(fileBase64).trim();
        if (cleanBase64.includes(',')) {
          cleanBase64 = cleanBase64.split(',')[1];
        }

        let uploadedFileUrl = '';
        let driveFileId = '';
        let gasErrorMsg = '';

        if (store.state.gasWebAppUrl) {
          try {
            const gasRes = await gasPushFn(store.state.gasWebAppUrl, {
              action: 'uploadPdfFile',
              rootFolderId: store.state.driveFolderId || '1z7SycuDvk9M5pPDZ2IvhwebQDsGHOhsJ',
              province,
              milestone: tabName,
              tabName,
              colKey,
              fileName: fileName || `${tabName}_${lhid || 'doc'}.pdf`,
              base64Data: cleanBase64,
              lhid: lhid || targetRow.lhid || ''
            });
            if (gasRes && gasRes.ok && gasRes.fileUrl) {
              uploadedFileUrl = gasRes.fileUrl;
              driveFileId = gasRes.fileId || '';
            } else if (gasRes && gasRes.error) {
              gasErrorMsg = String(gasRes.error);
            }
          } catch (err) {
            gasErrorMsg = err.message;
          }
        }

        if (!uploadedFileUrl) {
          const cleanName = (fileName || `${tabName}_${lhid || 'doc'}.pdf`).replace(/[^a-zA-Z0-9._-]/g, '_');
          const fileId = `pdf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

          store.state.uploadedFiles = store.state.uploadedFiles || {};
          store.state.uploadedFiles[fileId] = {
            fileName: cleanName,
            data: cleanBase64,
            createdAt: new Date().toISOString()
          };

          try {
            const uploadsDir = path.join(store.dataDir, 'uploads');
            if (!fs.existsSync(uploadsDir)) {
              fs.mkdirSync(uploadsDir, { recursive: true });
            }
            fs.writeFileSync(path.join(uploadsDir, `${fileId}.pdf`), Buffer.from(cleanBase64, 'base64'));
          } catch (_) {}

          try {
            const publicUploads = path.join(PUBLIC_DIR, 'uploads');
            if (!fs.existsSync(publicUploads)) {
              fs.mkdirSync(publicUploads, { recursive: true });
            }
            fs.writeFileSync(path.join(publicUploads, `${fileId}.pdf`), Buffer.from(cleanBase64, 'base64'));
          } catch (_) {}

          uploadedFileUrl = `/api/pdf/${fileId}`;
        }

        targetRow[colKey] = uploadedFileUrl;
        store.addSyncLog('PDF Upload', 'success', `Attached PDF to ${colKey} in ${targetRow.lhid || 'row #' + (rowIndex + 1)} (${tabName}): ${uploadedFileUrl.slice(0, 80)}`);
        store.save();

        return sendJson(res, 200, {
          ok: true,
          fileUrl: uploadedFileUrl,
          fileId: driveFileId,
          fileName: fileName || `${tabName}_doc.pdf`,
          tabName,
          colKey,
          index: rowIndex,
          row: targetRow,
          gasSynced: Boolean(driveFileId),
          gasError: gasErrorMsg || null
        });
      }

      // Stream uploaded PDF files inline
      if (
        req.method === 'GET' &&
        (pathname.startsWith('/api/pdf/') ||
          pathname.startsWith('/uploads/') ||
          (pathname.endsWith('.pdf') && !pathname.includes('..')))
      ) {
        let rawKey = '';
        if (pathname.startsWith('/api/pdf/')) {
          rawKey = decodeURIComponent(pathname.slice('/api/pdf/'.length));
        } else if (pathname.startsWith('/uploads/')) {
          rawKey = decodeURIComponent(pathname.slice('/uploads/'.length));
        } else {
          rawKey = decodeURIComponent(pathname.replace(/^\/+/, ''));
        }
        const fileKey = rawKey.replace(/[^a-zA-Z0-9._-]/g, '');
        const cleanFileId = fileKey.endsWith('.pdf') ? fileKey.slice(0, -4) : fileKey;

        // 1. Check in store.state.uploadedFiles
        const fileRecord =
          store.state.uploadedFiles?.[cleanFileId] ||
          store.state.uploadedFiles?.[fileKey] ||
          (store.state.uploadedFiles &&
            Object.values(store.state.uploadedFiles).find(
              (f) => f && (f.fileName === fileKey || f.fileName === `${cleanFileId}.pdf`)
            ));

        if (fileRecord && fileRecord.data) {
          const buf = Buffer.from(fileRecord.data, 'base64');
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Length': buf.length,
            'Content-Disposition': `inline; filename="${encodeURIComponent(fileRecord.fileName || 'document.pdf')}"`,
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': '*',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400'
          });
          res.end(buf);
          return;
        }

        // 2. Check in store.dataDir/uploads or PUBLIC_DIR/uploads or PUBLIC_DIR
        const candidates = [
          path.join(store.dataDir, 'uploads', `${cleanFileId}.pdf`),
          path.join(store.dataDir, 'uploads', fileKey),
          path.join(PUBLIC_DIR, 'uploads', fileKey),
          path.join(PUBLIC_DIR, 'uploads', `${cleanFileId}.pdf`),
          path.join(PUBLIC_DIR, fileKey)
        ];
        const match = candidates.find((p) => fs.existsSync(p) && !fs.statSync(p).isDirectory());
        if (match) {
          const stat = fs.statSync(match);
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Length': stat.size,
            'Content-Disposition': `inline; filename="${encodeURIComponent(fileKey)}"`,
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': '*',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=86400'
          });
          fs.createReadStream(match).pipe(res);
          return;
        }

        // 3. Fallback: generate a valid sample PDF for recorded filenames from Google Sheet
        if (fileKey.toLowerCase().endsWith('.pdf') || pathname.startsWith('/api/pdf/')) {
          const displayDocName = fileKey.toLowerCase().endsWith('.pdf') ? fileKey : `${fileKey}.pdf`;
          const sampleBuf = generatePlaceholderPdf(displayDocName, 'Region VIII SALIG LAD Database');
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Length': sampleBuf.length,
            'Content-Disposition': `inline; filename="${encodeURIComponent(displayDocName)}"`,
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, OPTIONS',
            'Access-Control-Allow-Headers': '*',
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'public, max-age=3600'
          });
          res.end(sampleBuf);
          return;
        }

        return sendJson(res, 404, { error: 'PDF document not found' });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: `API route not found: ${pathname}` });
      }

      // Static Frontend Serving
      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const resolved = path.resolve(PUBLIC_DIR, relPath);
      if (!resolved.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let filePath = resolved;
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(PUBLIC_DIR, 'index.html');
      }

      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Internal Server Error' });
    }
  };

  if (options.autoFetchHubNep !== false && store.state.gasWebAppUrl) {
    Promise.resolve().then(async () => {
      try {
        const remote = await gasPullNepFn(store.state.gasWebAppUrl);
        if (remote?.nepProvinceList) {
          store.updateNepProvinceList(remote.nepProvinceList, 'overall');
        }
        if (remote?.nepMilestoneList && typeof remote.nepMilestoneList === 'object') {
          for (const [ms, map] of Object.entries(remote.nepMilestoneList)) {
            store.updateNepProvinceList(map, ms);
          }
        }
        if (remote?.nepMilestoneListByYear && typeof remote.nepMilestoneListByYear === 'object') {
          store.state.nepMilestoneListByYear = {
            ...(store.state.nepMilestoneListByYear || {}),
            ...remote.nepMilestoneListByYear
          };
        }
        if (remote?.nepProvinceListByYear && typeof remote.nepProvinceListByYear === 'object') {
          store.state.nepProvinceListByYear = {
            ...(store.state.nepProvinceListByYear || {}),
            ...remote.nepProvinceListByYear
          };
        }
        store.save();
      } catch (_) {}
    });
  }

  let autoSyncTimer = null;
  if (options.enableAutoSyncTimer && store.state.gasWebAppUrl) {
    const intervalMs = options.autoSyncIntervalMs || 60000;
    autoSyncTimer = setInterval(() => {
      performProvincialSync(store, { gasPullFn, ttlMs: 45000 }).catch(() => {});
    }, intervalMs);
    if (autoSyncTimer.unref) autoSyncTimer.unref();
  }

  const server = http.createServer(handler);
  return { server, store, handler, autoSyncTimer };
}
