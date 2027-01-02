import mongoose, { Schema, Document } from 'mongoose';

export interface IFcmToken extends Document {
  userId: string;
  userEmail: string;
  token: string;
  platform: 'web' | 'android' | 'ios';
  createdAt: Date;
  updatedAt: Date;
}

const FcmTokenSchema = new Schema<IFcmToken>(
  {
    userId: { type: String, required: true, index: true },
    userEmail: { type: String, default: '', lowercase: true, trim: true, index: true },
    token: { type: String, required: true, unique: true, trim: true },
    platform: { type: String, enum: ['web', 'android', 'ios'], default: 'web' },
  },
  { timestamps: true }
);

export const FcmTokenModel = mongoose.model<IFcmToken>('FcmToken', FcmTokenSchema);
