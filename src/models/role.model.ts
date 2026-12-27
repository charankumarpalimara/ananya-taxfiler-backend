import mongoose, { Schema, Document } from 'mongoose';

export interface IRoleDocument extends Document {
  id: string;
  name: string;
  description?: string;
  usersCount: number;
  permissions: string[];
  dataVisibility?: {
    enabled: boolean;
    from: string | null;
    to: string | null;
  };
  status: 'Active' | 'Inactive';
  isSystem?: boolean;
  createdAt: string;
  updatedAt?: string;
}

const roleSchema = new Schema<IRoleDocument>(
  {
    id: { type: String, required: true, unique: true },
    name: { type: String, required: true, unique: true, trim: true },
    description: { type: String, default: '' },
    usersCount: { type: Number, default: 0 },
    permissions: { type: [String], default: [] },
    dataVisibility: {
      enabled: { type: Boolean, default: false },
      from: { type: String, default: null },
      to: { type: String, default: null },
    },
    status: { type: String, enum: ['Active', 'Inactive'], default: 'Active' },
    isSystem: { type: Boolean, default: false },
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

export const RoleModel =
  mongoose.models.Role || mongoose.model<IRoleDocument>('Role', roleSchema);
