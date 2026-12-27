import mongoose, { Schema, Document } from 'mongoose';

export interface ICallLeadDocument extends Document {
  id: string;
  sheetId: string;
  sheetName: string;
  name: string;
  phone: string;
  email?: string;
  location?: string;
  assignedTo?: string | null;
  assignedToName?: string;
  assignedAt?: string | null;
  status: string;
  followUpDate?: string | null;
  note?: string;
  callDurationSec?: number;
  lastCalledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

const callLeadSchema = new Schema<ICallLeadDocument>(
  {
    id: { type: String, required: true, unique: true },
    sheetId: { type: String, required: true, index: true },
    sheetName: { type: String, default: '' },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true, index: true },
    email: { type: String, default: '', trim: true },
    location: { type: String, default: '', trim: true },
    assignedTo: { type: String, default: null, index: true },
    assignedToName: { type: String, default: '' },
    assignedAt: { type: String, default: null },
    status: { type: String, default: 'Not Called', index: true },
    followUpDate: { type: String, default: null },
    note: { type: String, default: '' },
    callDurationSec: { type: Number, default: 0 },
    lastCalledAt: { type: String, default: null },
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

export const CallLeadModel =
  mongoose.models.CallLead ||
  mongoose.model<ICallLeadDocument>('CallLead', callLeadSchema);
