import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { FcmTokenModel } from '../../models/fcmToken.model.js';
import { UserModel } from '../../models/user.model.js';
import { ApiResponse } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

// POST /api/v1/user/notifications/register-token
export const registerFcmToken = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = String((req as any).user?.id || (req as any).user?._id || '');
    const { token, platform } = req.body || {};

    if (!userId) {
      ApiResponse.error(res, 'Unauthorized', 401);
      return;
    }

    if (!token || !String(token).trim()) {
      ApiResponse.error(res, 'FCM token is required', 400);
      return;
    }

    const user: any = await UserModel.findById(userId).select('email').lean();
    const userEmail = String(user?.email || (req as any).user?.email || '').toLowerCase().trim();
    const safePlatform = ['web', 'android', 'ios'].includes(platform) ? platform : 'web';

    const doc = await FcmTokenModel.findOneAndUpdate(
      { token: String(token).trim() },
      {
        $set: {
          userId,
          userEmail,
          token: String(token).trim(),
          platform: safePlatform,
        },
      },
      { upsert: true, new: true }
    );

    ApiResponse.success(
      res,
      { id: doc._id.toString(), platform: doc.platform },
      'Notification token registered successfully'
    );
  }
);

// DELETE /api/v1/user/notifications/unregister-token
export const unregisterFcmToken = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { token } = req.body || {};
    if (!token) {
      ApiResponse.error(res, 'FCM token is required', 400);
      return;
    }

    await FcmTokenModel.deleteOne({ token: String(token).trim() });
    ApiResponse.success(res, { removed: true }, 'Notification token removed successfully');
  }
);
