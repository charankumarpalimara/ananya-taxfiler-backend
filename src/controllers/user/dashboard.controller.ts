import { Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { UserModel } from '../../models/user.model.js';
import { DocumentUploadModel } from '../../models/documentUpload.model.js';
import { TaxFilingModel } from '../../models/taxFiling.model.js';
import { ScheduleModel } from '../../models/schedule.model.js';
import { ReferralModel } from '../../models/referral.model.js';
import { BankDetailsModel } from '../../models/bankDetails.model.js';
import { IdentityVerificationModel } from '../../models/identityVerification.model.js';
import { SupportTicketModel } from '../../models/supportTicket.model.js';
import { ApiResponse } from '../../utils/apiResponse.js';
import { asyncHandler } from '../../utils/asyncHandler.js';

function getUserId(req: AuthenticatedRequest): string {
  return String((req as any).user?.id || (req as any).user?._id || (req as any).user?.userId || '');
}

// Helper to match TaxFiling records created by Admin (by userId OR userEmail)
async function findUserTaxFilings(userId: string, userEmail?: string) {
  const or: any[] = [];
  if (userId) or.push({ userId });
  if (userEmail) or.push({ userEmail: String(userEmail).toLowerCase().trim() });
  if (or.length === 0) return [];
  return TaxFilingModel.find({ $or: or }).sort({ taxYear: -1, createdAt: -1 }).lean();
}

// GET /api/v1/user/dashboard
export const getUserDashboard = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = getUserId(req);
    if (!userId) {
      ApiResponse.error(res, 'Unauthorized', 401);
      return;
    }

    const user: any = await UserModel.findById(userId).select('-password -passwordHash').lean();
    if (!user) {
      ApiResponse.error(res, 'User not found', 404);
      return;
    }

    const [documents, taxFilings, schedules, referrals, bank, identity, tickets] = await Promise.all([
      DocumentUploadModel.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
      findUserTaxFilings(user._id.toString(), user.email),
      ScheduleModel.find({ $or: [{ user: user._id }, { bookedBy: user._id }] })
        .sort({ createdAt: -1 })
        .lean(),
      ReferralModel.find({ user: user._id }).sort({ createdAt: -1 }).lean(),
      BankDetailsModel.findOne({ user: user._id }).lean(),
      IdentityVerificationModel.findOne({ user: user._id }).lean(),
      SupportTicketModel.find({ userId: user._id.toString() }).sort({ createdAt: -1 }).lean(),
    ]);

    // Build real notifications dynamically from actual database records
    const notifications: Array<{
      id: string;
      type: 'info' | 'warning' | 'success';
      title: string;
      text: string;
      time: string;
      unread: boolean;
    }> = [];

    if (!bank) {
      notifications.push({
        id: 'missing-bank',
        type: 'warning',
        title: 'Add Bank Details for Direct Deposit',
        text: 'Complete your bank details under Account Info to receive faster IRS direct deposit refunds.',
        time: 'Action required',
        unread: true,
      });
    }

    if (!identity) {
      notifications.push({
        id: 'missing-identity',
        type: 'warning',
        title: 'Identity Verification Pending',
        text: 'Please upload your photo ID / driver license under Account Info to speed up filing.',
        time: 'Action required',
        unread: true,
      });
    }

    for (const doc of documents.slice(0, 10) as any[]) {
      const st = String(doc.status || 'Pending').toLowerCase();
      const note = doc.reviewNotes || doc.rejectionReason || '';
      notifications.push({
        id: `doc-${doc._id}-${doc.status}`,
        type: st === 'approved' || st === 'verified' ? 'success' : st === 'rejected' ? 'warning' : 'info',
        title: `Document ${doc.status || 'Uploaded'}: ${doc.documentType || doc.fileName || 'Tax File'}`,
        text:
          st === 'approved' || st === 'verified'
            ? `Your document "${doc.fileName || doc.documentType}" has been approved by our team.${note ? ` Note: ${note}` : ''}`
            : st === 'rejected'
              ? `Your document "${doc.fileName || doc.documentType}" needs re-upload.${note ? ` Note: ${note}` : ''}`
              : `Your document "${doc.fileName || doc.documentType}" is uploaded and awaiting CPA review.`,
        time: doc.updatedAt
          ? new Date(doc.updatedAt).toLocaleString()
          : doc.createdAt
            ? new Date(doc.createdAt).toLocaleString()
            : 'Recently',
        unread: st === 'rejected' || st === 'approved',
      });
    }

    for (const f of taxFilings.slice(0, 3) as any[]) {
      notifications.push({
        id: `filing-${f.id}`,
        type: f.status === 'FILED' ? 'success' : 'info',
        title: `Tax Year ${f.taxYear} Return Status`,
        text:
          f.status === 'FILED'
            ? `Your ${f.taxYear} return has been filed${f.acceptanceStatus ? ` (${f.acceptanceStatus})` : ''}.`
            : `Your ${f.taxYear} return is currently at stage: ${String(f.status).replace(/_/g, ' ')}.`,
        time: f.updatedAt ? new Date(f.updatedAt).toLocaleDateString() : 'Recently',
        unread: f.status === 'REVIEW_PENDING' || f.status === 'FILING_READY',
      });
    }

    for (const ref of referrals.slice(0, 3) as any[]) {
      if (String(ref.status || '').toLowerCase() === 'completed') {
        notifications.push({
          id: `ref-${ref._id}`,
          type: 'success',
          title: 'Referral Reward Credited',
          text: `Your referral for ${ref.referredName || ref.friendName || 'a friend'} is completed.`,
          time: ref.createdAt ? new Date(ref.createdAt).toLocaleDateString() : 'Recently',
          unread: false,
        });
      }
    }

    const latestFiling: any = taxFilings[0] || null;

    ApiResponse.success(
      res,
      {
        user: {
          id: user._id.toString(),
          fullName: user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim(),
          email: user.email,
          portalStatus: user.portalStatus || 'Active',
          filingStatus: user.filingStatus || (latestFiling ? latestFiling.status : 'Not Started'),
          assignedCPA: user.assignedCPA || 'Unassigned',
          hasBankDetails: Boolean(bank),
          hasIdentity: Boolean(identity),
        },
        documentsCount: documents.length,
        documents: documents.map((d: any) => ({ ...d, id: d._id?.toString() })),
        taxFilings: taxFilings.map(({ _id, __v, ...rest }: any) => rest),
        latestFiling: latestFiling
          ? (({ _id, __v, ...rest }: any) => rest)(latestFiling)
          : null,
        appointmentsCount: schedules.length,
        appointments: schedules,
        referralsCount: referrals.length,
        ticketsCount: tickets.length,
        notifications,
      },
      'Client dashboard data retrieved successfully'
    );
  }
);

// GET /api/v1/user/tax-filings
export const getMyTaxFilings = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = getUserId(req);
    const user: any = await UserModel.findById(userId).select('email').lean();
    if (!user) {
      ApiResponse.error(res, 'User not found', 404);
      return;
    }

    const filings = await findUserTaxFilings(userId, user.email);
    ApiResponse.success(
      res,
      filings.map(({ _id, __v, ...rest }: any) => rest),
      'Tax filings retrieved successfully'
    );
  }
);

// GET /api/v1/user/support/list
export const listMySupportTickets = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = getUserId(req);
    const tickets = await SupportTicketModel.find({ userId }).sort({ createdAt: -1 }).lean();
    ApiResponse.success(
      res,
      tickets.map(({ _id, __v, ...rest }: any) => rest),
      'Support tickets retrieved successfully'
    );
  }
);

// POST /api/v1/user/support/create
export const createSupportTicket = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const userId = getUserId(req);
    const { subject, category, priority, message } = req.body;

    if (!subject || !String(subject).trim() || !message || !String(message).trim()) {
      ApiResponse.error(res, 'Subject and message are required', 400);
      return;
    }

    const user: any = await UserModel.findById(userId).select('fullName firstName lastName email').lean();
    const userName = user
      ? user.fullName || `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email
      : 'Client';

    const ticket = await SupportTicketModel.create({
      id: `TCK-${Math.floor(100000 + Math.random() * 900000)}`,
      userId,
      userName,
      userEmail: user?.email || '',
      subject: String(subject).trim(),
      category: String(category || 'Tax Preparation').trim(),
      priority: ['Low', 'Medium', 'High'].includes(priority) ? priority : 'Medium',
      message: String(message).trim(),
      status: 'Open',
    });

    const { _id, __v, ...rest } = ticket.toObject() as any;
    ApiResponse.success(res, rest, 'Support ticket created successfully', 201);
  }
);
