import { Request, Response } from 'express';
import { RoleModel } from '../models/role.model.js';
import { AdminUserModel } from '../models/admin.model.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { cacheInvalidate } from '../utils/ttlCache.js';

const seedDefaultRoles = async (): Promise<void> => {
  const count = await RoleModel.countDocuments();
  if (count > 0) return;

  const now = new Date().toISOString();
  await RoleModel.insertMany([
    {
      id: 'role_super_admin',
      name: 'Super Admin',
      description: 'Full unrestricted access across all modules and settings',
      usersCount: 1,
      permissions: [
        'VIEW_DASHBOARD',
        'VIEW_CLIENTS',
        'VIEW_REGISTRATIONS',
        'VIEW_SUBMISSIONS',
        'VIEW_DOCUMENTS',
        'VIEW_CALENDAR',
        'VIEW_TAX_PREP',
        'VIEW_FILING',
        'VIEW_REFERRALS',
        'VIEW_TELECRM_ASSIGN',
        'VIEW_TELECRM_MY_CALLS',
        'VIEW_SERVICES',
        'VIEW_STAFF_MANAGEMENT',
        'VIEW_ROLES_PERMISSIONS',
        'VIEW_SETTINGS',
      ],
      dataVisibility: { enabled: false, from: null, to: null },
      status: 'Active',
      isSystem: true,
      createdAt: now,
    },
    {
      id: 'role_tax_consultant',
      name: 'Tax Consultant',
      description: 'Manage clients, documents, tax preparation, filing, and schedule',
      usersCount: 0,
      permissions: [
        'VIEW_DASHBOARD',
        'VIEW_CLIENTS',
        'VIEW_REGISTRATIONS',
        'VIEW_SUBMISSIONS',
        'VIEW_DOCUMENTS',
        'VIEW_CALENDAR',
        'VIEW_TAX_PREP',
        'VIEW_FILING',
        'VIEW_REFERRALS',
      ],
      dataVisibility: { enabled: false, from: null, to: null },
      status: 'Active',
      isSystem: true,
      createdAt: now,
    },
    {
      id: 'role_support_staff',
      name: 'Support Staff',
      description: 'Handle client inquiries, registrations, documents, and consultations',
      usersCount: 0,
      permissions: [
        'VIEW_DASHBOARD',
        'VIEW_CLIENTS',
        'VIEW_REGISTRATIONS',
        'VIEW_SUBMISSIONS',
        'VIEW_DOCUMENTS',
        'VIEW_CALENDAR',
      ],
      dataVisibility: { enabled: false, from: null, to: null },
      status: 'Active',
      isSystem: true,
      createdAt: now,
    },
  ]);
};

// @desc    Get all roles
// @route   GET /api/admin/roles
// @access  Private/Admin
export const getRoles = asyncHandler(async (_req: Request, res: Response): Promise<void> => {
  await seedDefaultRoles();
  const roles = await RoleModel.find({}).sort({ createdAt: 1 }).lean();
  const formatted = roles.map(({ _id, __v, ...rest }: any) => rest);
  ApiResponse.success(res, formatted, 'Roles retrieved successfully');
});

// @desc    Create a new role
// @route   POST /api/admin/roles
// @access  Private/Admin
export const createRole = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { name, description, permissions, dataVisibility, status } = req.body;
  if (!name) {
    ApiResponse.error(res, 'Role name is required', 400);
    return;
  }

  const existing = await RoleModel.findOne({ name: String(name).trim() });
  if (existing) {
    ApiResponse.error(res, 'Role already exists', 400);
    return;
  }

  const role = await RoleModel.create({
    id: `role_${Date.now()}`,
    name: String(name).trim(),
    description: description ? String(description).trim() : '',
    usersCount: 0,
    permissions: Array.isArray(permissions) ? permissions : [],
    dataVisibility: {
      enabled: !!dataVisibility?.enabled,
      from: dataVisibility?.from || null,
      to: dataVisibility?.to || null,
    },
    status: status === 'Inactive' ? 'Inactive' : 'Active',
    isSystem: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  cacheInvalidate('adm:');
  ApiResponse.success(res, role.toJSON(), 'Role created successfully', 201);
});

// @desc    Update a role
// @route   PUT /api/admin/roles/:id
// @access  Private/Admin
export const updateRole = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const { name, description, permissions, dataVisibility, status } = req.body;

  const updateFields: any = { updatedAt: new Date().toISOString() };
  if (name !== undefined) updateFields.name = String(name).trim();
  if (description !== undefined) updateFields.description = String(description).trim();
  if (Array.isArray(permissions)) updateFields.permissions = permissions;
  if (status !== undefined) updateFields.status = status;
  if (dataVisibility !== undefined) {
    updateFields.dataVisibility = {
      enabled: !!dataVisibility?.enabled,
      from: dataVisibility?.from || null,
      to: dataVisibility?.to || null,
    };
  }

  const updated = await RoleModel.findOneAndUpdate(
    { id },
    { $set: updateFields },
    { new: true }
  );

  if (!updated) {
    ApiResponse.error(res, 'Role not found', 404);
    return;
  }

  // Sync updated role permissions/name to assigned staff members
  if (Array.isArray(permissions) || name !== undefined) {
    await AdminUserModel.updateMany(
      { roleId: id },
      {
        $set: {
          ...(name !== undefined ? { role: String(name).trim() } : {}),
          ...(Array.isArray(permissions) ? { permissions } : {}),
        },
      }
    );
  }

  cacheInvalidate('adm:');
  ApiResponse.success(res, updated.toJSON(), 'Role updated successfully');
});

// @desc    Delete a role
// @route   DELETE /api/admin/roles/:id
// @access  Private/Admin
export const deleteRole = asyncHandler(async (req: Request, res: Response): Promise<void> => {
  const { id } = req.params;
  const role = await RoleModel.findOne({ id });
  if (!role) {
    ApiResponse.error(res, 'Role not found', 404);
    return;
  }
  if (role.isSystem || role.name === 'Super Admin') {
    ApiResponse.error(res, 'Cannot delete system or Super Admin role', 400);
    return;
  }

  await RoleModel.deleteOne({ id });
  cacheInvalidate('adm:');
  ApiResponse.success(res, { id }, 'Role removed successfully');
});
