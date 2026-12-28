import { Router } from 'express';
import multer from 'multer';
import {
  getCallStats,
  getSheets,
  createSheetWithLeads,
  uploadSheetFile,
  appendSheetChunk,
  getSheetDetails,
  deleteSheet,
  splitLeadsToStaff,
  retrieveLeadsFromStaff,
  reassignLeadsBetweenStaff,
  getEmployeeAssignmentSummary,
  getMyCalls,
  completeCall,
  getCallLogs,
  getCallStatuses,
  createCallStatus,
  updateCallStatus,
  toggleCallStatus,
  deleteCallStatus,
  getMyWorkSession,
} from '../controllers/telecrm.controller.js';
import { protectAdmin } from '../middleware/auth.middleware.js';

const router = Router();
const sheetUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
});

// All CRM routes require a valid active admin/staff JWT
router.use(protectAdmin);

// Stats
router.get('/stats', getCallStats);

// Sheets & Lead Pool
router.route('/sheets').get(getSheets).post(createSheetWithLeads);
router.post('/sheets/upload', sheetUpload.single('file'), uploadSheetFile);
router.post('/sheets/:id/chunk', appendSheetChunk);
router.route('/sheets/:id').get(getSheetDetails).delete(deleteSheet);
router.post('/split', splitLeadsToStaff);
router.post('/retrieve', retrieveLeadsFromStaff);
router.post('/reassign', reassignLeadsBetweenStaff);
router.get('/employee-summary', getEmployeeAssignmentSummary);

// Calling Queue & Logs
router.get('/my-calls', getMyCalls);
router.post('/calls/complete', completeCall);
router.get('/call-logs', getCallLogs);

// Call Statuses
router.route('/statuses').get(getCallStatuses).post(createCallStatus);
router.route('/statuses/:id').put(updateCallStatus).delete(deleteCallStatus);
router.patch('/statuses/:id/toggle', toggleCallStatus);

// Work Session
router.get('/work-session/me', getMyWorkSession);

export default router;
