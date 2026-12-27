import mongoose, { Schema, Document } from 'mongoose';

export interface ITaxFilingDocument extends Document {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  taxYear: number;
  grossIncome: number;
  deductions: number;
  taxableIncome: number;
  taxLiability: number;
  refundAmount: number;
  amountPayable: number;
  isRefundEligible: boolean;
  phase1Completed: boolean;
  phase1SummarySent: boolean;
  phase1ClientApproved: boolean;
  phase2Completed: boolean;
  phase2FinalSent: boolean;
  phase2ClientApproved: boolean;
  isLocked: boolean;
  totalPayAmount: number;
  feePayable: number;
  discount: number;
  status:
    | 'PREPARATION_PHASE1'
    | 'REVIEW_PENDING'
    | 'PREPARATION_PHASE2'
    | 'FILING_READY'
    | 'FILED';
  filingType: 'E_FILING' | 'PAPER_FILING' | null;
  confirmationNumber?: string;
  acceptanceStatus?: 'PENDING' | 'ACCEPTED' | 'REJECTED' | null;
  submissionDate?: string | null;
  acceptanceDate?: string | null;
  rejectionReason?: string;
  paperFilingConfirmed?: boolean;
  paperFilingConfirmedAt?: string | null;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

const taxFilingSchema = new Schema<ITaxFilingDocument>(
  {
    id: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    userEmail: { type: String, default: '' },
    taxYear: { type: Number, default: () => new Date().getFullYear() - 1 },
    grossIncome: { type: Number, default: 0 },
    deductions: { type: Number, default: 0 },
    taxableIncome: { type: Number, default: 0 },
    taxLiability: { type: Number, default: 0 },
    refundAmount: { type: Number, default: 0 },
    amountPayable: { type: Number, default: 0 },
    isRefundEligible: { type: Boolean, default: true },
    phase1Completed: { type: Boolean, default: false },
    phase1SummarySent: { type: Boolean, default: false },
    phase1ClientApproved: { type: Boolean, default: false },
    phase2Completed: { type: Boolean, default: false },
    phase2FinalSent: { type: Boolean, default: false },
    phase2ClientApproved: { type: Boolean, default: false },
    isLocked: { type: Boolean, default: false },
    totalPayAmount: { type: Number, default: 0 },
    feePayable: { type: Number, default: 0 },
    discount: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['PREPARATION_PHASE1', 'REVIEW_PENDING', 'PREPARATION_PHASE2', 'FILING_READY', 'FILED'],
      default: 'PREPARATION_PHASE1',
    },
    filingType: {
      type: String,
      enum: ['E_FILING', 'PAPER_FILING', null],
      default: null,
    },
    confirmationNumber: { type: String, default: '' },
    acceptanceStatus: {
      type: String,
      enum: ['PENDING', 'ACCEPTED', 'REJECTED', null],
      default: null,
    },
    submissionDate: { type: String, default: null },
    acceptanceDate: { type: String, default: null },
    rejectionReason: { type: String, default: '' },
    paperFilingConfirmed: { type: Boolean, default: false },
    paperFilingConfirmedAt: { type: String, default: null },
    notes: { type: String, default: '' },
    createdAt: { type: String, default: () => new Date().toISOString() },
    updatedAt: { type: String, default: () => new Date().toISOString() },
  },
  {
    timestamps: false,
    toJSON: {
      transform: (_doc, ret: any) => {
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const TaxFilingModel =
  mongoose.models.TaxFiling || mongoose.model<ITaxFilingDocument>('TaxFiling', taxFilingSchema);
