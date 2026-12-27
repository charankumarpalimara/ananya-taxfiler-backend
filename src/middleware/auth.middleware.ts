import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ApiResponse } from '../utils/apiResponse.js';
import { ENVIRONMENT } from '../config/environment.js';
import { AdminUserModel } from '../models/admin.model.js';
import { RoleModel } from '../models/role.model.js';
import { cached } from '../utils/ttlCache.js';

export interface UserAuthPayload {
  id?: string;
  adminId?: string;
  email: string;
  role?: string;
  type?: 'admin' | 'client';
  fullName?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: UserAuthPayload;
  admin?: any;
}

export const authenticateToken = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    ApiResponse.error(res, 'Access denied. No authentication token provided.', 401);
    return;
  }

  try {
    const decoded = jwt.verify(token, ENVIRONMENT.JWT_SECRET) as UserAuthPayload;
    req.user = decoded;
    next();
  } catch {
    ApiResponse.error(res, 'Invalid or expired authentication token.', 403);
    return;
  }
};

/**
 * Protect admin routes (mirrors irsTaxbackend-main protectAdmin pattern with short TTL cache).
 */
export const protectAdmin = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

    if (!token) {
      ApiResponse.error(res, 'Not authorized to access this route', 401);
      return;
    }

    let decoded: UserAuthPayload;
    try {
      decoded = jwt.verify(token, ENVIRONMENT.JWT_SECRET) as UserAuthPayload;
    } catch {
      ApiResponse.error(res, 'Not authorized, token failed', 401);
      return;
    }

    if (decoded.type === 'client') {
      ApiResponse.error(res, 'Invalid token type. Admin access required.', 403);
      return;
    }

    const adminId = decoded.adminId || decoded.id;
    if (!adminId) {
      ApiResponse.error(res, 'Invalid admin token payload', 401);
      return;
    }

    const admin = await cached(`adm:${adminId}`, 20000, async () => {
      const doc = await AdminUserModel.findOne({ id: adminId }).select('-passwordHash').lean();
      if (!doc) return null;

      let resolvedPermissions = doc.permissions;
      let dataVisibility = { enabled: false, from: null as string | null, to: null as string | null };

      if (!doc.isMainAdmin && doc.roleId) {
        const roleDoc: any = await RoleModel.findOne({ id: doc.roleId })
          .select('name permissions dataVisibility')
          .lean();
        if (roleDoc) {
          resolvedPermissions = roleDoc.permissions || resolvedPermissions;
          dataVisibility = roleDoc.dataVisibility || dataVisibility;
        }
      }

      return {
        ...doc,
        permissions: resolvedPermissions,
        dataVisibility,
      };
    });

    if (!admin) {
      ApiResponse.error(res, 'Admin account not found', 401);
      return;
    }

    if (admin.isActive === false) {
      ApiResponse.error(res, 'Admin account is deactivated', 401);
      return;
    }

    req.user = decoded;
    req.admin = admin;
    next();
  } catch (error) {
    next(error);
  }
};

export const verifytoken = authenticateToken;
