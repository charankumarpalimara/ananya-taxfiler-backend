import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import fs from 'fs';
import '../config/environment.js';
import { FcmTokenModel } from '../models/fcmToken.model.js';
import { Logger } from '../utils/logger.js';

let initialized = false;
let initAttempted = false;

function initFirebaseAdmin(): boolean {
  if (initAttempted) return initialized;
  initAttempted = true;

  try {
    if (getApps().length > 0) {
      initialized = true;
      return true;
    }

    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

    if (serviceAccountJson) {
      const parsed = JSON.parse(serviceAccountJson);
      initializeApp({
        credential: cert(parsed),
      });
      initialized = true;
      Logger.info('✅ Firebase Admin initialized from FIREBASE_SERVICE_ACCOUNT_JSON');
      return true;
    }

    if (serviceAccountPath && fs.existsSync(serviceAccountPath)) {
      const raw = fs.readFileSync(serviceAccountPath, 'utf-8');
      const parsed = JSON.parse(raw);
      initializeApp({
        credential: cert(parsed),
      });
      initialized = true;
      Logger.info(`✅ Firebase Admin initialized from ${serviceAccountPath}`);
      return true;
    }

    Logger.info(
      'ℹ️ Firebase Admin credentials not configured (set FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_SERVICE_ACCOUNT_JSON in server/.env to enable live push notifications).'
    );
    return false;
  } catch (err) {
    Logger.error('❌ Failed to initialize Firebase Admin:', err);
    return false;
  }
}

export class FirebaseNotificationService {
  public static async sendToUser(params: {
    userId?: string;
    userEmail?: string;
    title: string;
    body: string;
    data?: Record<string, string>;
  }): Promise<{ sent: number; failed: number }> {
    const query: any[] = [];
    if (params.userId) query.push({ userId: String(params.userId) });
    if (params.userEmail) {
      query.push({ userEmail: String(params.userEmail).toLowerCase().trim() });
    }
    if (query.length === 0) return { sent: 0, failed: 0 };

    const docs = await FcmTokenModel.find({ $or: query }).lean();
    const tokens = Array.from(new Set(docs.map((d) => d.token).filter(Boolean)));
    if (tokens.length === 0) {
      Logger.info(
        `ℹ️ [FCM] No device token found for userId=${params.userId || 'n/a'} email=${params.userEmail || 'n/a'} — skipped "${params.title}"`
      );
      return { sent: 0, failed: 0 };
    }

    if (!initFirebaseAdmin()) {
      Logger.info(
        `🔔 [FCM LOG] "${params.title}" — ${params.body} (${tokens.length} device token(s) stored; configure Firebase Admin credentials to dispatch)`
      );
      return { sent: 0, failed: 0 };
    }

    try {
      const response = await getMessaging().sendEachForMulticast({
        tokens,
        notification: {
          title: params.title,
          body: params.body,
        },
        data: params.data || {},
        webpush: {
          notification: {
            icon: '/favicon.jpeg',
            badge: '/favicon.jpeg',
          },
        },
      });

      // Clean up invalid/expired tokens automatically
      const invalidTokens: string[] = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const code = resp.error?.code || '';
          if (
            code === 'messaging/invalid-registration-token' ||
            code === 'messaging/registration-token-not-registered'
          ) {
            invalidTokens.push(tokens[idx]);
          }
        }
      });

      if (invalidTokens.length > 0) {
        await FcmTokenModel.deleteMany({ token: { $in: invalidTokens } });
      }

      Logger.info(
        `🔔 FCM sent: ${response.successCount} success, ${response.failureCount} failed`
      );
      return { sent: response.successCount, failed: response.failureCount };
    } catch (err) {
      Logger.error('Failed to send FCM notification:', err);
      return { sent: 0, failed: tokens.length };
    }
  }
}
