import { Request, Response } from 'express';
import { SubmissionModel } from '../models/submission.model.js';
import { RegistrationModel } from '../models/registration.model.js';
import { DocumentUploadModel } from '../models/documentUpload.model.js';
import { UserModel } from '../models/user.model.js';
import { AdminUserModel } from '../models/admin.model.js';
import { CallSheetModel } from '../models/callSheet.model.js';
import { CallLeadModel } from '../models/callLead.model.js';
import { CallLogModel } from '../models/callLog.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function normalizeDoc(doc: any) {
  if (!doc) return doc;
  const { __v, ...rest } = doc;
  return {
    ...rest,
    id: doc.id || (doc._id ? doc._id.toString() : undefined),
  };
}

function buildDateFilter(duration?: string, startDate?: string, endDate?: string) {
  const mode = String(duration || 'all').toLowerCase();
  if (mode === 'all') return null;

  const range: Record<string, Date> = {};
  const now = new Date();

  if (mode === '7d') {
    range.$gte = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  } else if (mode === '30d') {
    range.$gte = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (mode === '6m') {
    range.$gte = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
  } else if (mode === 'custom') {
    if (startDate) {
      const start = new Date(`${startDate}T00:00:00`);
      if (!isNaN(start.getTime())) range.$gte = start;
    }
    if (endDate) {
      const end = new Date(`${endDate}T23:59:59.999`);
      if (!isNaN(end.getTime())) range.$lte = end;
    }
  }

  return Object.keys(range).length > 0 ? { createdAt: range } : null;
}

// @desc    Get consolidated Executive Dashboard payload in one request
// @route   GET /api/admin/dashboard
// @access  Private/Admin
export const getAdminDashboard = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { duration, startDate, endDate } = req.query;
  const dateFilter = buildDateFilter(
    duration ? String(duration) : 'all',
    startDate ? String(startDate) : undefined,
    endDate ? String(endDate) : undefined
  );

  const createdFilter = dateFilter || {};

  const [
    submissionsRaw,
    registrationsRaw,
    documentsRaw,
    totalClients,
    totalStaff,
    totalSheets,
    totalLeads,
    assignedLeads,
    remainingPool,
    calledLeads,
    interestedLeads,
    totalLogs,
  ] = await Promise.all([
    SubmissionModel.find(createdFilter).sort({ createdAt: -1 }).lean(),
    RegistrationModel.find(createdFilter).sort({ createdAt: -1 }).lean(),
    DocumentUploadModel.find(createdFilter).sort({ createdAt: -1 }).lean(),
    UserModel.countDocuments({}),
    AdminUserModel.countDocuments({ isActive: { $ne: false } }),
    CallSheetModel.countDocuments({}),
    CallLeadModel.countDocuments({}),
    CallLeadModel.countDocuments({ assignedTo: { $ne: null } }),
    CallLeadModel.countDocuments({ assignedTo: null }),
    CallLeadModel.countDocuments({ status: { $ne: 'Not Called' } }),
    CallLeadModel.countDocuments({ status: { $in: ['Interested', 'Converted'] } }),
    CallLogModel.countDocuments({}),
  ]);

  const submissions = submissionsRaw.map(normalizeDoc);
  const registrations = registrationsRaw.map(normalizeDoc);
  const documents = documentsRaw.map(normalizeDoc);

  const kpis = {
    totalSubmissions: submissions.length,
    newSubmissions: submissions.filter(
      (s: any) => String(s.status || '').toLowerCase() === 'new'
    ).length,
    scheduledConsultations: submissions.filter(
      (s: any) => s.scheduledDate && s.scheduledDate !== 'Not Scheduled'
    ).length,
    totalRegistrations: registrations.length,
    totalDocuments: documents.length,
    totalClients,
    totalStaff,
  };

  const callSummary = {
    totalSheets,
    totalLeads,
    assignedLeads,
    remainingPool,
    calledLeads,
    interestedLeads,
    totalLogs,
  };

  ApiResponse.success(
    res,
    {
      kpis,
      callSummary,
      submissions,
      registrations,
      documents,
      recent: {
        submissions: submissions.slice(0, 4),
        registrations: registrations.slice(0, 6),
        documents: documents.slice(0, 6),
      },
      generatedAt: new Date().toISOString(),
    },
    'Dashboard data retrieved successfully'
  );
});
