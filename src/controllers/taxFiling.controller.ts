import { Request, Response } from 'express';
import { TaxFilingModel } from '../models/taxFiling.model.js';
import { UserModel } from '../models/user.model.js';
import { FirebaseNotificationService } from '../services/firebase.service.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const ALLOWED_FILING_STATUSES = [
  'PREPARATION_PHASE1',
  'REVIEW_PENDING',
  'PREPARATION_PHASE2',
  'FILING_READY',
  'FILED',
] as const;

// @desc    Get all tax preparation & filing records
// @route   GET /api/admin/tax-filings
// @access  Private/Admin
export const getTaxFilings = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { status, filingType, taxYear } = req.query;
  const query: any = {};
  if (status && status !== 'All') query.status = status;
  if (filingType && filingType !== 'All') query.filingType = filingType;
  if (taxYear) query.taxYear = Number(taxYear);

  const items = await TaxFilingModel.find(query).sort({ updatedAt: -1 }).lean();
  ApiResponse.success(
    res,
    items.map(({ _id, __v, ...rest }: any) => rest),
    'Tax filings retrieved successfully'
  );
});

// @desc    Create a tax preparation / filing record
// @route   POST /api/admin/tax-filings
// @access  Private/Admin
export const createTaxFiling = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const body = req.body || {};
  const grossIncome = Number(body.grossIncome || 0);
  const deductions = Number(body.deductions || 0);
  const taxableIncome = Math.max(0, grossIncome - deductions);
  const taxLiability = Number(body.taxLiability || 0);
  const refundAmount = Number(body.refundAmount || 0);
  const amountPayable = Number(body.amountPayable || 0);

  const now = new Date().toISOString();
  const created = await TaxFilingModel.create({
    ...body,
    id: `tf_${Date.now()}`,
    userId: body.userId || `USR-${Date.now()}`,
    userName: String(body.userName || 'Client').trim(),
    userEmail: String(body.userEmail || '').toLowerCase().trim(),
    taxYear: Number(body.taxYear || new Date().getFullYear() - 1),
    grossIncome,
    deductions,
    taxableIncome,
    taxLiability,
    refundAmount,
    amountPayable,
    isRefundEligible: refundAmount > 0,
    createdAt: now,
    updatedAt: now,
  });

  ApiResponse.success(res, created.toJSON(), 'Tax filing record created successfully', 201);
});

// @desc    Update a tax preparation / filing record
// @route   PATCH /api/admin/tax-filings/:id
// @access  Private/Admin
export const updateTaxFiling = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const updates: any = { ...req.body, updatedAt: new Date().toISOString() };

  if (updates.userEmail !== undefined) {
    updates.userEmail = String(updates.userEmail).toLowerCase().trim();
  }

  if (updates.grossIncome !== undefined || updates.deductions !== undefined) {
    const existing = await TaxFilingModel.findOne({ id });
    if (existing) {
      const gross =
        updates.grossIncome !== undefined ? Number(updates.grossIncome) : existing.grossIncome;
      const ded =
        updates.deductions !== undefined ? Number(updates.deductions) : existing.deductions;
      updates.taxableIncome = Math.max(0, gross - ded);
    }
  }

  if (updates.refundAmount !== undefined) {
    updates.isRefundEligible = Number(updates.refundAmount) > 0;
  }

  if (updates.status !== undefined && !ALLOWED_FILING_STATUSES.includes(updates.status)) {
    ApiResponse.error(res, `Invalid status. Allowed: ${ALLOWED_FILING_STATUSES.join(', ')}`, 400);
    return;
  }

  const updated = await TaxFilingModel.findOneAndUpdate(
    { id },
    { $set: updates },
    { new: true }
  );

  if (!updated) {
    ApiResponse.error(res, 'Tax filing record not found', 404);
    return;
  }

  // Keep UserModel.filingStatus synced & send push notification when admin changes filing status
  if (updates.status) {
    if (updated.userEmail) {
      try {
        await UserModel.updateOne(
          { email: String(updated.userEmail).toLowerCase().trim() },
          { $set: { filingStatus: updates.status } }
        );
      } catch {
        // Non-fatal sync
      }
    }

    const readableStatus = String(updates.status).replace(/_/g, ' ');
    FirebaseNotificationService.sendToUser({
      userId: updated.userId,
      userEmail: updated.userEmail,
      title: `Tax Year ${updated.taxYear} Filing Updated`,
      body: `Your return status is now: ${readableStatus}.`,
      data: {
        type: 'tax_filing_status',
        filingId: String(updated.id),
        status: String(updates.status),
      },
    }).catch(() => {});
  }

  ApiResponse.success(res, updated.toJSON(), 'Tax filing record updated successfully');
});

// @desc    Delete a tax preparation / filing record
// @route   DELETE /api/admin/tax-filings/:id
// @access  Private/Admin
export const deleteTaxFiling = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const deleted = await TaxFilingModel.findOneAndDelete({ id });
  if (!deleted) {
    ApiResponse.error(res, 'Tax filing record not found', 404);
    return;
  }

  ApiResponse.success(res, { id }, 'Tax filing record deleted successfully');
});
