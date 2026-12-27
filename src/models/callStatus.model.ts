import mongoose, { Schema, Document } from 'mongoose';

export interface ICallStatusDocument extends Document {
  id: string;
  name: string;
  type: 'Active' | 'Follow Up' | 'Final';
  color: string;
  needsDate: boolean;
  needsNote: boolean;
  hideToday: boolean;
  isActive: boolean;
  order: number;
  createdAt: string;
  updatedAt: string;
}

const callStatusSchema = new Schema<ICallStatusDocument>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, unique: true, trim: true },
    type: { type: String, enum: ['Active', 'Follow Up', 'Final'], default: 'Active' },
    color: { type: String, default: '#D48316' },
    needsDate: { type: Boolean, default: false },
    needsNote: { type: Boolean, default: false },
    hideToday: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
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

export const CallStatusModel =
  mongoose.models.CallStatus ||
  mongoose.model<ICallStatusDocument>('CallStatus', callStatusSchema);
