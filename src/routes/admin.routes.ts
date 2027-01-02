import { Router } from 'express';
import { AdminController } from '../controllers/admin/admin.controller.js';
import { getAdminDashboard } from '../controllers/dashboard.controller.js';
import {
  getStaffMembers,
  createStaffMember,
  updateStaffMember,
  deleteStaffMember,
} from '../controllers/staff.controller.js';
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
} from '../controllers/role.controller.js';
import {
  getAllReferrals,
  updateReferralStatus,
} from '../controllers/referral.controller.js';
import {
  getTaxFilings,
  createTaxFiling,
  updateTaxFiling,
  deleteTaxFiling,
} from '../controllers/taxFiling.controller.js';
import {
  getServices,
  createService,
  updateService,
  deleteService,
} from '../controllers/service.controller.js';
import {
  getAllSupportTickets,
  updateSupportTicket,
} from '../controllers/support.controller.js';
import { protectAdmin } from '../middleware/auth.middleware.js';

const router = Router();

// All admin routes require a valid active admin JWT (follows irsTaxbackend-main pattern)
router.use(protectAdmin);

// Consolidated Executive Dashboard Route
router.get('/dashboard', getAdminDashboard);

// User / Client Management Routes
router.get('/users', AdminController.getUsers);
router.get('/users/export', AdminController.exportUsersCSV);
router.get('/users/:userId/details', AdminController.getUserDetails);
router.patch('/users/:userId', AdminController.updateUser);
router.put('/users/:userId', AdminController.updateUser);

// Document Management & Review Routes
router.get('/documents', AdminController.getAllDocuments);
router.patch('/documents/:id/status', AdminController.updateDocumentStatus);
router.delete('/documents/:id', AdminController.deleteDocument);

// Staff & Roles Management Routes
router.route('/staff').get(getStaffMembers).post(createStaffMember);
router.route('/staff/:id').put(updateStaffMember).delete(deleteStaffMember);

router.route('/roles').get(getRoles).post(createRole);
router.route('/roles/:id').put(updateRole).delete(deleteRole);

// Referrals Management Routes
router.get('/referrals', getAllReferrals);
router.patch('/referrals/:id/status', updateReferralStatus);

// Tax Preparation & Filing Routes
router.route('/tax-filings').get(getTaxFilings).post(createTaxFiling);
router.route('/tax-filings/:id').patch(updateTaxFiling).delete(deleteTaxFiling);

// Services Catalog Routes
router.route('/services').get(getServices).post(createService);
router.route('/services/:id').patch(updateService).delete(deleteService);

// Support Tickets Management Routes (linked to client portal)
router.get('/support', getAllSupportTickets);
router.patch('/support/:id', updateSupportTicket);

export default router;
