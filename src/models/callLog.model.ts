import mongoose, { Schema, Document } from 'mongoose';

export interface ICallLogDocument extends Document {
  id: string;
  leadId: string;
  sheetId: string;
  sheetName: string;
  empId: string;
  empName: string;
  leadName: string;
  phone: string;
  fromStatus: string;
  toStatus: string;
  followUpDate?: string | null;
  durationSec: number;
  note?: string;
  createdAt: string;
}

const callLogSchema = new Schema<ICallLogDocument>(
  {
    id: { type: String, required: true, unique: true },
    leadId: { type: String, required: true, index: true },
    sheetId: { type: String, required: true, index: true },
    sheetName: { type: String, default: '' },
    empId: { type: String, required: true, index: true },
    empName: { type: String, default: '' },
    leadName: { type: String, default: '' },
    phone: { type: String, default: '' },
    fromStatus: { type: String, default: 'Not Called' },
    toStatus: { type: String, required: true },
    followUpDate: { type: String, default: null },
    durationSec: { type: Number, default: 0 },
    note: { type: String, default: '' },
    createdAt: { type: String, default: () => new Date().toISOString() },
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

export const CallLogModel =
  mongoose.models.CallLog ||
  mongoose.model<ICallLogDocument>('CallLog', callLogSchema);
