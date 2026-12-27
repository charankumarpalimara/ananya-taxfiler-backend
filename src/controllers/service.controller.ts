import { Request, Response } from 'express';
import { ServiceModel } from '../models/service.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function clean(doc: any) {
  const { _id, __v, ...rest } = doc;
  return {
    ...rest,
    id: doc.id || (_id ? _id.toString() : undefined),
  };
}

// GET /api/admin/services
export const getServices = asyncHandler(async (_req: Request, res: Response): Promise<void> => {
  const services = await ServiceModel.find({}).sort({ createdAt: -1 }).lean();
  ApiResponse.success(res, services.map(clean), 'Services retrieved successfully');
});

// POST /api/admin/services
export const createService = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { title, category, badge, shortDesc, active, subServices } = req.body;
  if (!title || !String(title).trim()) {
    ApiResponse.error(res, 'Service title is required', 400);
    return;
  }

  const created = await ServiceModel.create({
    id: `srv_${Date.now()}`,
    title: String(title).trim(),
    category: ['tax', 'bookkeeping', 'advisory', 'forms'].includes(category) ? category : 'tax',
    badge: String(badge || 'Custom').trim(),
    shortDesc: String(shortDesc || '').trim(),
    active: active !== false,
    subServices: Array.isArray(subServices) ? subServices : [],
  });

  ApiResponse.success(res, clean(created.toObject()), 'Service created successfully', 201);
});

// PATCH /api/admin/services/:id
export const updateService = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const service = await ServiceModel.findOne({ id });
  if (!service) {
    ApiResponse.error(res, 'Service not found', 404);
    return;
  }

  const { title, category, badge, shortDesc, active, subServices } = req.body;
  if (title !== undefined) service.title = String(title).trim();
  if (category && ['tax', 'bookkeeping', 'advisory', 'forms'].includes(category)) {
    service.category = category;
  }
  if (badge !== undefined) service.badge = String(badge).trim();
  if (shortDesc !== undefined) service.shortDesc = String(shortDesc).trim();
  if (active !== undefined) service.active = Boolean(active);
  if (Array.isArray(subServices)) service.subServices = subServices;

  await service.save();
  ApiResponse.success(res, clean(service.toObject()), 'Service updated successfully');
});

// DELETE /api/admin/services/:id
export const deleteService = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const deleted = await ServiceModel.findOneAndDelete({ id }).lean();
  if (!deleted) {
    ApiResponse.error(res, 'Service not found', 404);
    return;
  }
  ApiResponse.success(res, { id }, 'Service deleted successfully');
});
