import mongoose, { Schema, Document } from 'mongoose';

export interface ISupportTicket extends Document {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  subject: string;
  category: string;
  priority: 'Low' | 'Medium' | 'High';
  message: string;
  status: 'Open' | 'In Progress' | 'Resolved' | 'Closed';
  adminReply?: string;
  createdAt: Date;
  updatedAt: Date;
}

const SupportTicketSchema = new Schema<ISupportTicket>(
  {
    id: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, default: '' },
    userEmail: { type: String, default: '' },
    subject: { type: String, required: true, trim: true },
    category: { type: String, default: 'Tax Preparation', trim: true },
    priority: {
      type: String,
      enum: ['Low', 'Medium', 'High'],
      default: 'Medium',
    },
    message: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['Open', 'In Progress', 'Resolved', 'Closed'],
      default: 'Open',
    },
    adminReply: { type: String, default: '' },
  },
  { timestamps: true }
);

export const SupportTicketModel =
  mongoose.models.SupportTicket ||
  mongoose.model<ISupportTicket>('SupportTicket', SupportTicketSchema);
