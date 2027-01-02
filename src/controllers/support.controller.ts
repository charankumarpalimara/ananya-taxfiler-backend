import { Request, Response } from 'express';
import { SupportTicketModel } from '../models/supportTicket.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// GET /api/admin/support
export const getAllSupportTickets = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { status } = req.query;
  const query: any = {};
  if (status && status !== 'All') query.status = String(status);

  const tickets = await SupportTicketModel.find(query).sort({ createdAt: -1 }).lean();
  ApiResponse.success(
    res,
    tickets.map(({ _id, __v, ...rest }: any) => rest),
    'Support tickets retrieved successfully'
  );
});

// PATCH /api/admin/support/:id
export const updateSupportTicket = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { status, adminReply } = req.body;

  const ticket = await SupportTicketModel.findOne({ id });
  if (!ticket) {
    ApiResponse.error(res, 'Support ticket not found', 404);
    return;
  }

  if (status && ['Open', 'In Progress', 'Resolved', 'Closed'].includes(status)) {
    ticket.status = status;
  }
  if (adminReply !== undefined) {
    ticket.adminReply = String(adminReply).trim();
  }

  await ticket.save();
  const { _id, __v, ...rest } = ticket.toObject() as any;
  ApiResponse.success(res, rest, 'Support ticket updated successfully');
});
