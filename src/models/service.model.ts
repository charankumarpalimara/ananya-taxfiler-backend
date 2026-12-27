import mongoose, { Schema, Document } from 'mongoose';

export interface ISubService {
  title: string;
  formCode?: string;
}

export interface IService extends Document {
  id: string;
  category: 'tax' | 'bookkeeping' | 'advisory' | 'forms';
  title: string;
  badge: string;
  shortDesc: string;
  active: boolean;
  subServices: ISubService[];
  createdAt: Date;
  updatedAt: Date;
}

const ServiceSchema = new Schema<IService>(
  {
    id: { type: String, required: true, unique: true, index: true },
    category: {
      type: String,
      enum: ['tax', 'bookkeeping', 'advisory', 'forms'],
      default: 'tax',
    },
    title: { type: String, required: true, trim: true },
    badge: { type: String, default: 'Custom', trim: true },
    shortDesc: { type: String, default: '', trim: true },
    active: { type: Boolean, default: true },
    subServices: [
      {
        title: { type: String, required: true },
        formCode: { type: String, default: '' },
      },
    ],
  },
  { timestamps: true }
);

export const ServiceModel =
  mongoose.models.Service || mongoose.model<IService>('Service', ServiceSchema);
