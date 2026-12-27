import mongoose, { Schema, Document } from 'mongoose';

export interface ICallSheetDocument extends Document {
  id: string;
  name: string;
  fileName?: string;
  totalRows: number;
  duplicateRows: number;
  usableLeads: number;
  status: 'Active' | 'Completed';
  uploadedBy?: string;
  uploadedByName?: string;
  createdAt: string;
  updatedAt: string;
}

const callSheetSchema = new Schema<ICallSheetDocument>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, trim: true },
    fileName: { type: String, default: '' },
    totalRows: { type: Number, default: 0 },
    duplicateRows: { type: Number, default: 0 },
    usableLeads: { type: Number, default: 0 },
    status: { type: String, enum: ['Active', 'Completed'], default: 'Active' },
    uploadedBy: { type: String, default: '' },
    uploadedByName: { type: String, default: 'Admin' },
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

export const CallSheetModel =
  mongoose.models.CallSheet ||
  mongoose.model<ICallSheetDocument>('CallSheet', callSheetSchema);
