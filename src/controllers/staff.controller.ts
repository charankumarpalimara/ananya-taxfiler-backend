import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { AdminUserModel } from '../models/admin.model.js';
import { RoleModel } from '../models/role.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { cacheInvalidate } from '../utils/ttlCache.js';

// @desc    Get all staff members (supports dynamic search & pagination)
// @route   GET /api/admin/staff
// @access  Private/Admin
export const getStaffMembers = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { search, isActive, page, limit } = req.query;
  const query: any = {};

  if (isActive === 'true') query.isActive = { $ne: false };
  if (isActive === 'false') query.isActive = false;

  if (search) {
    const q = String(search).trim();
    if (q) {
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { role: { $regex: q, $options: 'i' } },
        { phone: { $regex: q, $options: 'i' } },
      ];
    }
  }

  const pageNum = Math.max(1, parseInt(String(page || '1'), 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(String(limit || '50'), 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [staff, total, roles] = await Promise.all([
    AdminUserModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limitNum).lean(),
    AdminUserModel.countDocuments(query),
    RoleModel.find({}).lean(),
  ]);

  const roleMap = new Map(roles.map((r: any) => [r.id, r]));
  const formatted = staff.map((s: any) => {
    const { passwordHash, _id, __v, ...rest } = s;
    const matchedRole = s.roleId ? roleMap.get(s.roleId) : null;
    return {
      ...rest,
      roleInfo: matchedRole || null,
    };
  });

  res.status(200).json({
    success: true,
    message: 'Staff members retrieved successfully',
    count: formatted.length,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    },
    data: formatted,
  });
});

// @desc    Create new staff member
// @route   POST /api/admin/staff
// @access  Private/Admin
export const createStaffMember = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  res.on('finish', () => cacheInvalidate('adm:'));
  const { name, email, password, phone, roleId, role, isActive } = req.body;

  if (!name || !email || !password) {
    ApiResponse.error(res, 'Name, email, and password are required', 400);
    return;
  }

  const cleanEmail = String(email).toLowerCase().trim();
  const existing = await AdminUserModel.findOne({ email: cleanEmail });
  if (existing) {
    ApiResponse.error(res, 'Staff member with this email already exists', 409);
    return;
  }

  let resolvedRoleName = role || 'Staff';
  let resolvedPermissions: string[] | undefined;
  if (roleId) {
    const roleDoc = await RoleModel.findOne({ id: roleId });
    if (!roleDoc) {
      ApiResponse.error(res, 'Invalid role selected', 400);
      return;
    }
    resolvedRoleName = roleDoc.name;
    resolvedPermissions = roleDoc.permissions;
    await RoleModel.updateOne({ id: roleId }, { $inc: { usersCount: 1 } });
  }

  const passwordHash = await bcrypt.hash(String(password), 10);
  const staff = await AdminUserModel.create({
    id: `staff_${Date.now()}`,
    name: String(name).trim(),
    email: cleanEmail,
    phone: phone ? String(phone).trim() : '',
    passwordHash,
    role: resolvedRoleName,
    roleId: roleId || '',
    permissions: resolvedPermissions,
    isActive: isActive !== undefined ? Boolean(isActive) : true,
    isMainAdmin: false,
    createdAt: new Date().toISOString(),
  });

  ApiResponse.success(res, staff.toJSON(), 'Staff member created successfully', 201);
});

// @desc    Update staff member
// @route   PUT /api/admin/staff/:id
// @access  Private/Admin
export const updateStaffMember = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  res.on('finish', () => cacheInvalidate('adm:'));
  const { id } = req.params;
  const staff = await AdminUserModel.findOne({ id });

  if (!staff) {
    ApiResponse.error(res, 'Staff member not found', 404);
    return;
  }

  if (staff.isMainAdmin) {
    ApiResponse.error(res, 'Main Admin account cannot be modified here', 403);
    return;
  }

  const oldRoleId = staff.roleId;
  const { name, email, phone, password, roleId, role, isActive } = req.body;

  if (name !== undefined) staff.name = String(name).trim();
  if (email !== undefined) staff.email = String(email).toLowerCase().trim();
  if (phone !== undefined) staff.phone = String(phone).trim();
  if (isActive !== undefined) staff.isActive = Boolean(isActive);

  if (password) {
    staff.passwordHash = await bcrypt.hash(String(password), 10);
  }

  if (roleId !== undefined && roleId !== oldRoleId) {
    if (roleId) {
      const newRole = await RoleModel.findOne({ id: roleId });
      if (!newRole) {
        ApiResponse.error(res, 'Invalid role selected', 400);
        return;
      }
      staff.roleId = roleId;
      staff.role = newRole.name;
      staff.permissions = newRole.permissions;
      await RoleModel.updateOne({ id: roleId }, { $inc: { usersCount: 1 } });
    } else {
      staff.roleId = '';
    }
    if (oldRoleId) {
      await RoleModel.updateOne({ id: oldRoleId, usersCount: { $gt: 0 } }, { $inc: { usersCount: -1 } });
    }
  } else if (role !== undefined) {
    staff.role = role;
  }

  await staff.save();
  ApiResponse.success(res, staff.toJSON(), 'Staff member updated successfully');
});

// @desc    Delete staff member
// @route   DELETE /api/admin/staff/:id
// @access  Private/Admin
export const deleteStaffMember = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  res.on('finish', () => cacheInvalidate('adm:'));
  const { id } = req.params;
  const staff = await AdminUserModel.findOne({ id });

  if (!staff) {
    ApiResponse.error(res, 'Staff member not found', 404);
    return;
  }

  if (staff.isMainAdmin || staff.role === 'superadmin') {
    ApiResponse.error(res, 'Cannot delete primary Super Admin account', 403);
    return;
  }

  if (staff.roleId) {
    await RoleModel.updateOne(
      { id: staff.roleId, usersCount: { $gt: 0 } },
      { $inc: { usersCount: -1 } }
    );
  }

  await AdminUserModel.deleteOne({ id });
  ApiResponse.success(res, { id }, 'Staff member deleted successfully');
});
