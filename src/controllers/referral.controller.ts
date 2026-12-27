import { Request, Response } from 'express';
import { ReferralModel } from '../models/referral.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// @desc    Get all referrals for admin
// @route   GET /api/admin/referrals
// @access  Private/Admin
export const getAllReferrals = asyncHandler(async (_req: Request, res: Response): Promise<void> => {
  const referrals = await ReferralModel.find({})
    .populate('user', 'fullName firstName lastName email phone referralCode')
    .sort({ createdAt: -1 })
    .lean();

  const result = referrals.map((r: any) => ({
    id: r._id?.toString() || r.id,
    referredName: r.referredName,
    referredEmail: r.referredEmail,
    status: r.status || 'active',
    referralStatus: r.referralStatus || 'pending',
    joinedDate: r.joinedDate || r.createdAt,
    rewardAmount: r.rewardAmount || 50,
    rewardStatus: r.rewardStatus || 'pending',
    referralCodeUsed: r.referralCodeUsed || '',
    referrer: r.user
      ? {
          id: r.user._id?.toString(),
          fullName:
            r.user.fullName ||
            `${r.user.firstName || ''} ${r.user.lastName || ''}`.trim() ||
            'Portal Client',
          email: r.user.email || '',
          phone: r.user.phone || '',
          referralCode: r.user.referralCode || '',
        }
      : null,
  }));

  ApiResponse.success(res, result, 'Referrals retrieved successfully');
});

// @desc    Update referral / reward payout status
// @route   PATCH /api/admin/referrals/:id/status
// @access  Private/Admin
export const updateReferralStatus = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { referralStatus, rewardStatus, rewardAmount } = req.body;

  const updated = await ReferralModel.findByIdAndUpdate(
    id,
    {
      $set: {
        ...(referralStatus ? { referralStatus } : {}),
        ...(rewardStatus ? { rewardStatus } : {}),
        ...(rewardAmount !== undefined ? { rewardAmount: Number(rewardAmount) } : {}),
      },
    },
    { new: true }
  );

  if (!updated) {
    ApiResponse.error(res, 'Referral record not found', 404);
    return;
  }

  ApiResponse.success(res, updated, 'Referral updated successfully');
});
