import { Response } from 'express';
import { CallSheetModel } from '../models/callSheet.model.js';
import { CallLeadModel } from '../models/callLead.model.js';
import { CallLogModel } from '../models/callLog.model.js';
import { CallStatusModel } from '../models/callStatus.model.js';
import { AdminUserModel } from '../models/admin.model.js';
import { AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const normalizePhone = (phone: string): string =>
  String(phone || '').replace(/[^\d+]/g, '');

// GET /api/admin/telecrm/stats
export const getCallStats = asyncHandler(async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  const [totalSheets, totalLeads, assignedLeads, calledLeads, interestedLeads, totalLogs] =
    await Promise.all([
      CallSheetModel.countDocuments(),
      CallLeadModel.countDocuments(),
      CallLeadModel.countDocuments({ assignedTo: { $ne: null } }),
      CallLeadModel.countDocuments({ status: { $ne: 'Not Called' } }),
      CallLeadModel.countDocuments({ status: { $in: ['Interested', 'Converted'] } }),
      CallLogModel.countDocuments(),
    ]);

  ApiResponse.success(
    res,
    {
      totalSheets,
      totalLeads,
      assignedLeads,
      remainingPool: Math.max(0, totalLeads - assignedLeads),
      calledLeads,
      interestedLeads,
      totalLogs,
    },
    'Call assignment stats retrieved'
  );
});

// GET /api/admin/telecrm/sheets
export const getSheets = asyncHandler(async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(1000, Math.max(1, parseInt(String(req.query.limit || '10'), 10) || 10));
  const search = String(req.query.search || '').trim();

  const allSheets = await CallSheetModel.find({}).sort({ createdAt: -1 }).lean();

  const counts = await CallLeadModel.aggregate([
    {
      $group: {
        _id: '$sheetId',
        total: { $sum: 1 },
        assigned: {
          $sum: {
            $cond: [{ $ne: ['$assignedTo', null] }, 1, 0],
          },
        },
        completed: {
          $sum: {
            $cond: [{ $ne: ['$status', 'Not Called'] }, 1, 0],
          },
        },
        interested: {
          $sum: {
            $cond: [{ $in: ['$status', ['Interested', 'Converted']] }, 1, 0],
          },
        },
      },
    },
  ]);

  const countMap = new Map(counts.map((c: any) => [c._id, c]));

  const allResults = allSheets.map((s: any) => {
    const c: any = countMap.get(s.id) || { total: 0, assigned: 0, completed: 0, interested: 0 };
    const { _id, __v, ...rest } = s;
    return {
      ...rest,
      usableLeads: c.total || rest.usableLeads || 0,
      assignedCount: c.assigned || 0,
      remainingPool: Math.max(0, (c.total || 0) - (c.assigned || 0)),
      completedCount: c.completed || 0,
      interestedCount: c.interested || 0,
    };
  });

  // Global stats across all sheets (not affected by pagination/search)
  const stats = allResults.reduce(
    (acc, row) => ({
      totalSheets: acc.totalSheets + 1,
      totalLeads: acc.totalLeads + (row.usableLeads || 0),
      assignedLeads: acc.assignedLeads + (row.assignedCount || 0),
      remainingPool: acc.remainingPool + (row.remainingPool || 0),
      calledLeads: acc.calledLeads + (row.completedCount || 0),
      interestedLeads: acc.interestedLeads + (row.interestedCount || 0),
    }),
    {
      totalSheets: 0,
      totalLeads: 0,
      assignedLeads: 0,
      remainingPool: 0,
      calledLeads: 0,
      interestedLeads: 0,
    }
  );

  // Filter by search if provided
  const filtered = search
    ? allResults.filter((s: any) => {
        const q = search.toLowerCase();
        return (
          String(s.name || '').toLowerCase().includes(q) ||
          String(s.fileName || '').toLowerCase().includes(q)
        );
      })
    : allResults;

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * limit;
  const paginatedSheets = filtered.slice(start, start + limit);

  ApiResponse.success(
    res,
    {
      stats,
      sheets: paginatedSheets,
      pagination: {
        page: safePage,
        limit,
        total,
        totalPages,
      },
    },
    'Call sheets retrieved successfully'
  );
});

// POST /api/admin/telecrm/sheets
export const createSheetWithLeads = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { name, fileName, leads } = req.body;
    if (!name || !String(name).trim()) {
      ApiResponse.error(res, 'Sheet name is required', 400);
      return;
    }

    const rawLeads: any[] = Array.isArray(leads) ? leads : [];
    const seenPhones = new Set<string>();
    const uniqueRows: any[] = [];
    let duplicateRows = 0;

    for (const row of rawLeads) {
      const phone = String(row.phone || row.mobile || row.Phone || row.Mobile || '').trim();
      const normalized = normalizePhone(phone);
      if (!normalized || normalized.length < 7) continue;

      if (seenPhones.has(normalized)) {
        duplicateRows++;
        continue;
      }
      seenPhones.add(normalized);
      uniqueRows.push({
        name: String(row.name || row.fullName || row.Name || 'Unknown Lead').trim(),
        phone,
        email: String(row.email || row.Email || '').trim(),
        location: String(row.location || row.city || row.state || row.Location || '').trim(),
      });
    }

    const now = new Date().toISOString();
    const sheetId = `sheet_${Date.now()}`;
    const sheetName = String(name).trim();

    const sheet = await CallSheetModel.create({
      id: sheetId,
      name: sheetName,
      fileName: fileName ? String(fileName).trim() : '',
      totalRows: rawLeads.length,
      duplicateRows,
      usableLeads: uniqueRows.length,
      status: 'Active',
      uploadedBy: req.admin?.id || '',
      uploadedByName: req.admin?.name || 'Admin',
      createdAt: now,
      updatedAt: now,
    });

    if (uniqueRows.length > 0) {
      const docs = uniqueRows.map((row, idx) => ({
        id: `lead_${Date.now()}_${idx}`,
        sheetId,
        sheetName,
        name: row.name,
        phone: row.phone,
        email: row.email,
        location: row.location,
        assignedTo: null,
        assignedToName: '',
        assignedAt: null,
        status: 'Not Called',
        followUpDate: null,
        note: '',
        callDurationSec: 0,
        lastCalledAt: null,
        createdAt: now,
        updatedAt: now,
      }));
      await CallLeadModel.insertMany(docs);
    }

    ApiResponse.success(
      res,
      {
        ...sheet.toJSON(),
        assignedCount: 0,
        remainingPool: uniqueRows.length,
        completedCount: 0,
      },
      `Sheet created with ${uniqueRows.length} unique leads`,
      201
    );
  }
);

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvTextToLeads(
  raw: string
): Array<{ name: string; phone: string; email: string; location: string }> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const first = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const hasHeader = first.some((h) =>
    ['name', 'fullname', 'phone', 'mobile', 'email', 'location', 'city', 'state'].some((k) =>
      h.includes(k)
    )
  );

  const startIdx = hasHeader ? 1 : 0;
  const nameIdx = hasHeader ? first.findIndex((h) => h.includes('name')) : 0;
  const phoneIdx = hasHeader
    ? first.findIndex((h) => h.includes('phone') || h.includes('mobile') || h.includes('tel'))
    : 1;
  const emailIdx = hasHeader ? first.findIndex((h) => h.includes('email')) : 2;
  const locIdx = hasHeader
    ? first.findIndex((h) => h.includes('loc') || h.includes('city') || h.includes('state'))
    : 3;

  const out: Array<{ name: string; phone: string; email: string; location: string }> = [];
  for (let i = startIdx; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const phone = cols[phoneIdx >= 0 ? phoneIdx : 1] || '';
    if (!phone) continue;
    out.push({
      name: cols[nameIdx >= 0 ? nameIdx : 0] || 'Unknown Lead',
      phone,
      email: emailIdx >= 0 ? cols[emailIdx] || '' : '',
      location: locIdx >= 0 ? cols[locIdx] || '' : '',
    });
  }
  return out;
}

// POST /api/admin/telecrm/sheets/upload  (direct multipart CSV file upload — extracted server-side)
export const uploadSheetFile = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const name = String(req.body?.name || '').trim();
    const file = (req as any).file as Express.Multer.File | undefined;
    const rawCsv = file ? file.buffer.toString('utf8') : String(req.body?.csvText || '');

    if (!name) {
      ApiResponse.error(res, 'Sheet name is required', 400);
      return;
    }

    if (!rawCsv.trim()) {
      ApiResponse.error(res, 'Please upload a CSV file or provide CSV rows', 400);
      return;
    }

    const rawLeads = parseCsvTextToLeads(rawCsv);
    if (rawLeads.length === 0) {
      ApiResponse.error(res, 'No valid leads found in the uploaded sheet', 400);
      return;
    }

    const seenPhones = new Set<string>();
    const uniqueRows: Array<{ name: string; phone: string; email: string; location: string }> = [];
    let duplicateRows = 0;

    for (const row of rawLeads) {
      const normalized = normalizePhone(row.phone);
      if (!normalized || normalized.length < 7) continue;
      if (seenPhones.has(normalized)) {
        duplicateRows++;
        continue;
      }
      seenPhones.add(normalized);
      uniqueRows.push(row);
    }

    if (uniqueRows.length === 0) {
      ApiResponse.error(res, 'No leads with valid phone numbers found in the sheet', 400);
      return;
    }

    const now = new Date().toISOString();
    const sheetId = `sheet_${Date.now()}`;

    const sheet = await CallSheetModel.create({
      id: sheetId,
      name,
      fileName: file?.originalname || String(req.body?.fileName || '').trim(),
      totalRows: rawLeads.length,
      duplicateRows,
      usableLeads: uniqueRows.length,
      status: 'Active',
      uploadedBy: req.admin?.id || '',
      uploadedByName: req.admin?.name || 'Admin',
      createdAt: now,
      updatedAt: now,
    });

    // Batch insert 1000 leads per write to keep MongoDB memory smooth
    const BATCH_SIZE = 1000;
    const baseTs = Date.now();
    for (let i = 0; i < uniqueRows.length; i += BATCH_SIZE) {
      const batch = uniqueRows.slice(i, i + BATCH_SIZE).map((row, idx) => ({
        id: `lead_${baseTs}_${i + idx}`,
        sheetId,
        sheetName: name,
        name: row.name,
        phone: row.phone,
        email: row.email,
        location: row.location,
        assignedTo: null,
        assignedToName: '',
        assignedAt: null,
        status: 'Not Called',
        followUpDate: null,
        note: '',
        callDurationSec: 0,
        lastCalledAt: null,
        createdAt: now,
        updatedAt: now,
      }));
      await CallLeadModel.insertMany(batch, { ordered: false });
    }

    ApiResponse.success(
      res,
      {
        ...sheet.toJSON(),
        assignedCount: 0,
        remainingPool: uniqueRows.length,
        completedCount: 0,
      },
      `Sheet extracted and saved with ${uniqueRows.length} unique leads`,
      201
    );
  }
);

// POST /api/admin/telecrm/sheets/:id/chunk
export const appendSheetChunk = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const rawLeads: any[] = Array.isArray(req.body?.leads) ? req.body.leads : [];

    const sheet = await CallSheetModel.findOne({ id });
    if (!sheet) {
      ApiResponse.error(res, 'Sheet not found', 404);
      return;
    }

    if (rawLeads.length === 0) {
      ApiResponse.success(res, { added: 0, duplicates: 0 }, 'No rows in chunk');
      return;
    }

    const existingPhones = await CallLeadModel.find({ sheetId: id }).select('phone').lean();
    const seenPhones = new Set<string>(
      existingPhones.map((l: any) => normalizePhone(String(l.phone || '')))
    );

    const uniqueRows: any[] = [];
    let duplicateRows = 0;

    for (const row of rawLeads) {
      const phone = String(row.phone || row.mobile || row.Phone || row.Mobile || '').trim();
      const normalized = normalizePhone(phone);
      if (!normalized || normalized.length < 7) continue;

      if (seenPhones.has(normalized)) {
        duplicateRows++;
        continue;
      }
      seenPhones.add(normalized);
      uniqueRows.push({
        name: String(row.name || row.fullName || row.Name || 'Unknown Lead').trim(),
        phone,
        email: String(row.email || row.Email || '').trim(),
        location: String(row.location || row.city || row.state || row.Location || '').trim(),
      });
    }

    const now = new Date().toISOString();
    if (uniqueRows.length > 0) {
      const baseTs = Date.now();
      const docs = uniqueRows.map((row, idx) => ({
        id: `lead_${baseTs}_${Math.random().toString(36).slice(2, 6)}_${idx}`,
        sheetId: sheet.id,
        sheetName: sheet.name,
        name: row.name,
        phone: row.phone,
        email: row.email,
        location: row.location,
        assignedTo: null,
        assignedToName: '',
        assignedAt: null,
        status: 'Not Called',
        followUpDate: null,
        note: '',
        callDurationSec: 0,
        lastCalledAt: null,
        createdAt: now,
        updatedAt: now,
      }));
      await CallLeadModel.insertMany(docs);
    }

    sheet.totalRows = (sheet.totalRows || 0) + rawLeads.length;
    sheet.duplicateRows = (sheet.duplicateRows || 0) + duplicateRows;
    sheet.usableLeads = (sheet.usableLeads || 0) + uniqueRows.length;
    sheet.updatedAt = now;
    await sheet.save();

    ApiResponse.success(
      res,
      {
        added: uniqueRows.length,
        duplicates: duplicateRows,
        totalUsable: sheet.usableLeads,
      },
      `Added ${uniqueRows.length} unique leads`
    );
  }
);

// GET /api/admin/telecrm/sheets/:id
export const getSheetDetails = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const { status, assignedTo, search } = req.query;

    const sheet = await CallSheetModel.findOne({ id }).lean();
    if (!sheet) {
      ApiResponse.error(res, 'Sheet not found', 404);
      return;
    }

    const query: any = { sheetId: id };
    if (status && status !== 'All') query.status = status;
    if (assignedTo === 'unassigned') query.assignedTo = null;
    else if (assignedTo && assignedTo !== 'All') query.assignedTo = assignedTo;

    if (search) {
      const q = String(search).trim();
      query.$or = [
        { name: { $regex: q, $options: 'i' } },
        { phone: { $regex: q, $options: 'i' } },
        { email: { $regex: q, $options: 'i' } },
        { location: { $regex: q, $options: 'i' } },
      ];
    }

    const leads = await CallLeadModel.find(query).sort({ createdAt: 1 }).limit(500).lean();
    const { _id, __v, ...sheetRest } = sheet as any;

    ApiResponse.success(
      res,
      {
        sheet: sheetRest,
        leads: leads.map(({ _id: _l, __v: _lv, ...rest }: any) => rest),
      },
      'Sheet details retrieved'
    );
  }
);

// DELETE /api/admin/telecrm/sheets/:id
export const deleteSheet = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const mode = String(req.query.mode || 'all');

    const sheet = await CallSheetModel.findOne({ id });
    if (!sheet) {
      ApiResponse.error(res, 'Sheet not found', 404);
      return;
    }

    if (mode === 'unassigned_only') {
      const deleted = await CallLeadModel.deleteMany({ sheetId: id, assignedTo: null });
      const remaining = await CallLeadModel.countDocuments({ sheetId: id });
      sheet.usableLeads = remaining;
      sheet.updatedAt = new Date().toISOString();
      await sheet.save();
      ApiResponse.success(
        res,
        { id, deletedUnassigned: deleted.deletedCount, remaining },
        'Unassigned leads removed from sheet'
      );
      return;
    }

    await CallLeadModel.deleteMany({ sheetId: id });
    await CallSheetModel.deleteOne({ id });
    ApiResponse.success(res, { id }, 'Sheet and all leads deleted');
  }
);

// POST /api/admin/telecrm/split
export const splitLeadsToStaff = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { sheetId, allocations } = req.body;

    if (!Array.isArray(allocations) || allocations.length === 0) {
      ApiResponse.error(res, 'At least one staff allocation is required', 400);
      return;
    }

    const cleanAllocations = allocations
      .map((a: any) => ({
        empId: String(a.empId || '').trim(),
        count: Math.max(0, parseInt(String(a.count || 0), 10)),
      }))
      .filter((a) => a.empId && a.count > 0);

    if (cleanAllocations.length === 0) {
      ApiResponse.error(res, 'Allocation counts must be greater than zero', 400);
      return;
    }

    const staffDocs = await AdminUserModel.find({
      id: { $in: cleanAllocations.map((a) => a.empId) },
    })
      .select('id name')
      .lean();
    const staffMap = new Map(staffDocs.map((s: any) => [s.id, s.name]));

    const query: any = { assignedTo: null };
    if (sheetId && sheetId !== 'ALL') {
      query.sheetId = sheetId;
    }

    const totalRequested = cleanAllocations.reduce((sum, a) => sum + a.count, 0);
    const poolLeads = await CallLeadModel.find(query)
      .sort({ createdAt: 1 })
      .limit(totalRequested)
      .select('id sheetId')
      .lean();

    if (poolLeads.length === 0) {
      ApiResponse.error(res, 'No unassigned leads available in the selected pool', 400);
      return;
    }

    const now = new Date().toISOString();
    let cursor = 0;
    const summary: Array<{ empId: string; empName: string; assigned: number }> = [];

    for (const alloc of cleanAllocations) {
      const slice = poolLeads.slice(cursor, cursor + alloc.count);
      cursor += slice.length;
      if (slice.length === 0) continue;

      const empName = staffMap.get(alloc.empId) || 'Staff Member';
      await CallLeadModel.updateMany(
        { id: { $in: slice.map((l: any) => l.id) } },
        {
          $set: {
            assignedTo: alloc.empId,
            assignedToName: empName,
            assignedAt: now,
            updatedAt: now,
          },
        }
      );

      summary.push({ empId: alloc.empId, empName, assigned: slice.length });
    }

    const remainingPool = await CallLeadModel.countDocuments(query);

    ApiResponse.success(
      res,
      {
        totalAssigned: cursor,
        remainingPool,
        summary,
      },
      `Successfully assigned ${cursor} leads`
    );
  }
);

// POST /api/admin/telecrm/retrieve
export const retrieveLeadsFromStaff = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { empId, sheetId, count } = req.body;

    if (!empId && !sheetId) {
      ApiResponse.error(res, 'Specify a staff member or sheet to retrieve leads from', 400);
      return;
    }

    const query: any = { status: 'Not Called', assignedTo: { $ne: null } };
    if (empId && empId !== 'ALL') query.assignedTo = empId;
    if (sheetId && sheetId !== 'ALL') query.sheetId = sheetId;

    const limitNum = count ? Math.max(1, parseInt(String(count), 10)) : 0;
    const targets = await CallLeadModel.find(query)
      .sort({ assignedAt: -1 })
      .limit(limitNum > 0 ? limitNum : 5000)
      .select('id')
      .lean();

    if (targets.length === 0) {
      ApiResponse.error(res, 'No uncalled assigned leads found to retrieve', 400);
      return;
    }

    const now = new Date().toISOString();
    await CallLeadModel.updateMany(
      { id: { $in: targets.map((t: any) => t.id) } },
      {
        $set: {
          assignedTo: null,
          assignedToName: '',
          assignedAt: null,
          updatedAt: now,
        },
      }
    );

    ApiResponse.success(
      res,
      { retrievedCount: targets.length },
      `Retrieved ${targets.length} uncalled leads back to the pool`
    );
  }
);

// POST /api/admin/telecrm/reassign
export const reassignLeadsBetweenStaff = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const isAdmin =
      req.admin?.isMainAdmin ||
      ['super admin', 'superadmin', 'admin'].includes(String(req.admin?.role || '').toLowerCase());

    if (!isAdmin) {
      ApiResponse.error(res, 'Only admins can reassign leads between employees', 403);
      return;
    }

    const { leadIds, fromEmpId, toEmpId, sheetId, count } = req.body;

    if (!toEmpId || String(toEmpId).trim() === '') {
      ApiResponse.error(res, 'Target employee (toEmpId) is required', 400);
      return;
    }

    const targetStaff = await AdminUserModel.findOne({ id: String(toEmpId).trim() })
      .select('id name isActive')
      .lean();

    if (!targetStaff) {
      ApiResponse.error(res, 'Target employee not found', 404);
      return;
    }

    const now = new Date().toISOString();

    // Mode 1: Reassign specific lead(s) (keeps full call history & notes intact)
    if (Array.isArray(leadIds) && leadIds.length > 0) {
      const cleanIds = leadIds.map((x: any) => String(x || '').trim()).filter(Boolean);
      const result = await CallLeadModel.updateMany(
        { id: { $in: cleanIds } },
        {
          $set: {
            assignedTo: targetStaff.id,
            assignedToName: targetStaff.name,
            assignedAt: now,
            updatedAt: now,
          },
        }
      );

      if (result.matchedCount === 0) {
        ApiResponse.error(res, 'No matching leads found to reassign', 404);
        return;
      }

      ApiResponse.success(
        res,
        {
          reassignedCount: result.modifiedCount,
          toEmpId: targetStaff.id,
          toEmpName: targetStaff.name,
        },
        `Reassigned ${result.modifiedCount} lead(s) to ${targetStaff.name}`
      );
      return;
    }

    // Mode 2: Bulk reassign ONLY uncalled leads from one employee to another
    if (!fromEmpId || String(fromEmpId).trim() === '') {
      ApiResponse.error(res, 'Select the source employee (fromEmpId) or specific leadIds', 400);
      return;
    }

    if (String(fromEmpId).trim() === targetStaff.id) {
      ApiResponse.error(res, 'Source and target employee must be different', 400);
      return;
    }

    const query: any = {
      assignedTo: String(fromEmpId).trim(),
      status: 'Not Called',
    };
    if (sheetId && sheetId !== 'ALL') {
      query.sheetId = String(sheetId);
    }

    const limitNum = count ? Math.max(1, parseInt(String(count), 10)) : 0;
    const targets = await CallLeadModel.find(query)
      .sort({ assignedAt: -1 })
      .limit(limitNum > 0 ? limitNum : 5000)
      .select('id')
      .lean();

    if (targets.length === 0) {
      ApiResponse.error(
        res,
        'No uncalled leads found for the selected employee. Followed-up leads stay with them.',
        400
      );
      return;
    }

    await CallLeadModel.updateMany(
      { id: { $in: targets.map((t: any) => t.id) } },
      {
        $set: {
          assignedTo: targetStaff.id,
          assignedToName: targetStaff.name,
          assignedAt: now,
          updatedAt: now,
        },
      }
    );

    ApiResponse.success(
      res,
      {
        reassignedCount: targets.length,
        toEmpId: targetStaff.id,
        toEmpName: targetStaff.name,
      },
      `Reassigned ${targets.length} uncalled lead(s) to ${targetStaff.name}. Followed-up leads remained untouched.`
    );
  }
);

// GET /api/admin/telecrm/employee-summary
export const getEmployeeAssignmentSummary = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { search, page, limit } = req.query;
    const [staffList, aggregated] = await Promise.all([
      AdminUserModel.find({ isActive: { $ne: false } })
        .select('id name email isMainAdmin role')
        .sort({ name: 1 })
        .lean(),
      CallLeadModel.aggregate([
        { $match: { assignedTo: { $ne: null } } },
        {
          $group: {
            _id: '$assignedTo',
            assignedToName: { $first: '$assignedToName' },
            totalAssigned: { $sum: 1 },
            uncalledCount: {
              $sum: { $cond: [{ $eq: ['$status', 'Not Called'] }, 1, 0] },
            },
            followedUpCount: {
              $sum: { $cond: [{ $ne: ['$status', 'Not Called'] }, 1, 0] },
            },
            interestedCount: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['Interested', 'Converted']] },
                  1,
                  0,
                ],
              },
            },
            lastAssignedAt: { $max: '$assignedAt' },
          },
        },
      ]),
    ]);

    const aggMap = new Map<string, any>();
    for (const row of aggregated) {
      aggMap.set(String(row._id), row);
    }

    const allSummary = staffList.map((s: any) => {
      const a = aggMap.get(String(s.id));
      aggMap.delete(String(s.id));
      return {
        empId: String(s.id),
        empName: s.name || 'Employee',
        email: s.email || '',
        totalAssigned: a?.totalAssigned || 0,
        uncalledCount: a?.uncalledCount || 0,
        followedUpCount: a?.followedUpCount || 0,
        interestedCount: a?.interestedCount || 0,
        lastAssignedAt: a?.lastAssignedAt || null,
      };
    });

    // Include any historical assignedTo IDs not in active staff list
    for (const [id, a] of aggMap.entries()) {
      allSummary.push({
        empId: id,
        empName: a.assignedToName || 'Former Employee',
        email: '',
        totalAssigned: a.totalAssigned || 0,
        uncalledCount: a.uncalledCount || 0,
        followedUpCount: a.followedUpCount || 0,
        interestedCount: a.interestedCount || 0,
        lastAssignedAt: a.lastAssignedAt || null,
      });
    }

    allSummary.sort(
      (a, b) => b.totalAssigned - a.totalAssigned || a.empName.localeCompare(b.empName)
    );

    const totals = {
      employees: allSummary.length,
      assigned: allSummary.reduce((sum, r) => sum + r.totalAssigned, 0),
      uncalled: allSummary.reduce((sum, r) => sum + r.uncalledCount, 0),
      followedUp: allSummary.reduce((sum, r) => sum + r.followedUpCount, 0),
    };

    const q = search ? String(search).trim().toLowerCase() : '';
    const filtered = q
      ? allSummary.filter(
          (r) =>
            r.empName.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
        )
      : allSummary;

    const pageNum = Math.max(1, parseInt(String(page || '1'), 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(limit || '10'), 10) || 10));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const start = (pageNum - 1) * limitNum;
    const paged = filtered.slice(start, start + limitNum);

    res.status(200).json({
      success: true,
      message: 'Employee assignment summary retrieved successfully',
      count: paged.length,
      totals,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages,
      },
      data: paged,
    });
  }
);

const US_STATE_TO_TZ: Record<string, string> = {
  // EST
  CT: 'EST', DE: 'EST', DC: 'EST', FL: 'EST', GA: 'EST', IN: 'EST', KY: 'EST',
  ME: 'EST', MD: 'EST', MA: 'EST', MI: 'EST', NH: 'EST', NJ: 'EST', NY: 'EST',
  NC: 'EST', OH: 'EST', PA: 'EST', RI: 'EST', SC: 'EST', VT: 'EST', VA: 'EST', WV: 'EST',
  // CST
  AL: 'CST', AR: 'CST', IL: 'CST', IA: 'CST', KS: 'CST', LA: 'CST', MN: 'CST',
  MS: 'CST', MO: 'CST', NE: 'CST', ND: 'CST', OK: 'CST', SD: 'CST', TN: 'CST', TX: 'CST', WI: 'CST',
  // MST
  AZ: 'MST', CO: 'MST', ID: 'MST', MT: 'MST', NM: 'MST', UT: 'MST', WY: 'MST',
  // PST
  CA: 'PST', NV: 'PST', OR: 'PST', WA: 'PST',
  // AKST / HST
  AK: 'AKST', HI: 'HST',
};

function getLeadTimezone(location?: string): string {
  const loc = String(location || '').trim().toUpperCase();
  if (!loc) return 'Other';
  if (loc.includes('INDIA') || loc.includes('IST') || loc.includes('HYDERABAD') || loc.includes('BANGALORE') || loc.includes('MUMBAI')) {
    return 'IST';
  }
  // Match trailing 2-letter US state code (e.g., "Austin TX", "New York, NY")
  const match = loc.match(/(?:^|[\s,])([A-Z]{2})\b\s*$/);
  if (match && US_STATE_TO_TZ[match[1]]) {
    return US_STATE_TO_TZ[match[1]];
  }
  return 'Other';
}

// GET /api/admin/telecrm/my-calls
export const getMyCalls = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const requestedEmpId = req.query.empId ? String(req.query.empId) : '';
    const status = req.query.status ? String(req.query.status) : '';
    const tab = req.query.tab ? String(req.query.tab) : '';
    const tz = req.query.tz ? String(req.query.tz) : 'All';
    const hasPaginationParams = req.query.page !== undefined || req.query.limit !== undefined;
    const pageNum = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(req.query.limit || '10'), 10) || 10));

    const isAdmin =
      req.admin?.isMainAdmin ||
      ['super admin', 'superadmin', 'admin'].includes(String(req.admin?.role || '').toLowerCase());

    const targetEmpId =
      (requestedEmpId === 'ALL' || requestedEmpId === 'all') && isAdmin
        ? null
        : requestedEmpId && isAdmin
          ? requestedEmpId
          : req.admin?.id;

    const query: any = {};
    if (targetEmpId) {
      query.assignedTo = targetEmpId;
    } else {
      query.assignedTo = { $ne: null };
    }

    if (status && status !== 'All') {
      query.status = status;
    }

    const allLeads = await CallLeadModel.find(query)
      .sort({ assignedAt: -1, createdAt: 1 })
      .lean();

    const isVoicemailStatus = (st?: string) => /voice\s*mail/i.test(String(st || ''));

    const toCallList = allLeads.filter((l: any) => (l.status || 'Not Called') === 'Not Called');
    const voicemailList = allLeads.filter((l: any) => isVoicemailStatus(l.status));
    const followUpList = allLeads.filter(
      (l: any) => Boolean(l.followUpDate) && !isVoicemailStatus(l.status)
    );
    const unFollowUpList = allLeads.filter(
      (l: any) =>
        (l.status || 'Not Called') !== 'Not Called' &&
        !l.followUpDate &&
        !isVoicemailStatus(l.status)
    );

    // Select tab slice
    const tabList =
      tab === 'to-call'
        ? toCallList
        : tab === 'follow-ups'
          ? followUpList
          : tab === 'voicemails'
            ? voicemailList
            : tab === 'un-followups'
              ? unFollowUpList
              : allLeads;

    // Compute dynamic timezone counts for the active tab (before applying tz filter)
    const tzCounts: Record<string, number> = {};
    for (const l of tabList as any[]) {
      const abbr = getLeadTimezone(l.location);
      tzCounts[abbr] = (tzCounts[abbr] || 0) + 1;
    }

    // Apply dynamic timezone filter
    const filteredList =
      tz && tz !== 'All'
        ? tabList.filter((l: any) => getLeadTimezone(l.location) === tz)
        : tabList;

    const total = filteredList.length;
    const totalPages = Math.max(1, Math.ceil(total / limitNum));
    const pagedList = hasPaginationParams
      ? filteredList.slice((pageNum - 1) * limitNum, pageNum * limitNum)
      : filteredList.slice(0, 300);

    res.status(200).json({
      success: true,
      message: 'Assigned calls retrieved successfully',
      count: pagedList.length,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        tabTotal: tabList.length,
        totalPages,
        toCallCount: toCallList.length,
        followUpCount: followUpList.length,
        voicemailCount: voicemailList.length,
        unFollowUpCount: unFollowUpList.length,
        tzCounts,
      },
      data: pagedList.map(({ _id, __v, ...rest }: any) => rest),
    });
  }
);

// POST /api/admin/telecrm/calls/complete
export const completeCall = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { leadId, newStatus, followUpDate, note, durationSec } = req.body;

    if (!leadId || !newStatus) {
      ApiResponse.error(res, 'leadId and newStatus are required', 400);
      return;
    }

    const lead = await CallLeadModel.findOne({ id: leadId });
    if (!lead) {
      ApiResponse.error(res, 'Lead not found', 404);
      return;
    }

    const now = new Date().toISOString();
    const fromStatus = lead.status;
    const duration = Math.max(0, Number(durationSec || 0));

    lead.status = String(newStatus);
    lead.followUpDate = followUpDate || null;
    lead.note = note !== undefined ? String(note) : lead.note;
    lead.callDurationSec = (lead.callDurationSec || 0) + duration;
    lead.lastCalledAt = now;
    lead.updatedAt = now;
    await lead.save();

    const log = await CallLogModel.create({
      id: `clog_${Date.now()}`,
      leadId: lead.id,
      sheetId: lead.sheetId,
      sheetName: lead.sheetName,
      empId: req.admin?.id || lead.assignedTo || 'admin',
      empName: req.admin?.name || lead.assignedToName || 'Admin',
      leadName: lead.name,
      phone: lead.phone,
      fromStatus,
      toStatus: String(newStatus),
      followUpDate: followUpDate || null,
      durationSec: duration,
      note: note || '',
      createdAt: now,
    });

    ApiResponse.success(
      res,
      { lead: lead.toJSON(), log: log.toJSON() },
      'Call completed and logged successfully'
    );
  }
);

// GET /api/admin/telecrm/call-logs
export const getCallLogs = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { empId, status, search, page, limit } = req.query;
    const query: any = {};

    if (empId && empId !== 'All') query.empId = String(empId);
    if (status && status !== 'All') query.toStatus = String(status);
    if (search) {
      const q = String(search).trim();
      query.$or = [
        { leadName: { $regex: q, $options: 'i' } },
        { phone: { $regex: q, $options: 'i' } },
        { empName: { $regex: q, $options: 'i' } },
        { note: { $regex: q, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(String(page || '1'), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit || '20'), 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [total, logs] = await Promise.all([
      CallLogModel.countDocuments(query),
      CallLogModel.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    const pagination = {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    };

    ApiResponse.paginated(
      res,
      logs.map(({ _id, __v, ...rest }: any) => rest),
      pagination,
      'Call logs retrieved successfully'
    );
  }
);

// =========================================================================
// CALL STATUSES CRUD
// =========================================================================

const seedDefaultCallStatuses = async (): Promise<void> => {
  const count = await CallStatusModel.countDocuments();
  if (count > 0) return;

  const now = new Date().toISOString();
  const defaults = [
    { id: 'st_not_called', name: 'Not Called', type: 'Active', color: '#64748B', needsDate: false, needsNote: false, hideToday: false, order: 0 },
    { id: 'st_connected', name: 'Connected', type: 'Active', color: '#1D4A88', needsDate: false, needsNote: true, hideToday: false, order: 1 },
    { id: 'st_follow_up', name: 'Follow Up', type: 'Follow Up', color: '#D48316', needsDate: true, needsNote: true, hideToday: true, order: 2 },
    { id: 'st_callback', name: 'Callback', type: 'Follow Up', color: '#F59E0B', needsDate: true, needsNote: false, hideToday: true, order: 3 },
    { id: 'st_interested', name: 'Interested', type: 'Final', color: '#059669', needsDate: false, needsNote: true, hideToday: true, order: 4 },
    { id: 'st_no_answer', name: 'No Answer', type: 'Active', color: '#94A3B8', needsDate: false, needsNote: false, hideToday: false, order: 5 },
    { id: 'st_not_interested', name: 'Not Interested', type: 'Final', color: '#DC2626', needsDate: false, needsNote: true, hideToday: true, order: 6 },
    { id: 'st_converted', name: 'Converted', type: 'Final', color: '#047857', needsDate: false, needsNote: true, hideToday: true, order: 7 },
  ];

  await CallStatusModel.insertMany(
    defaults.map((d) => ({ ...d, isActive: true, createdAt: now, updatedAt: now }))
  );
};

// GET /api/admin/telecrm/statuses
export const getCallStatuses = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    await seedDefaultCallStatuses();
    const { type, isActive, search, page, limit } = req.query;
    const query: any = {};

    if (type && type !== 'All') query.type = String(type);
    if (isActive === 'true') query.isActive = true;
    else if (isActive === 'false') query.isActive = false;
    if (search) {
      query.name = { $regex: String(search).trim(), $options: 'i' };
    }

    const pageNum = Math.max(1, parseInt(String(page || '1'), 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(String(limit || '20'), 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [total, statuses] = await Promise.all([
      CallStatusModel.countDocuments(query),
      CallStatusModel.find(query)
        .sort({ order: 1, createdAt: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
    ]);

    const pagination = {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum) || 1,
    };

    ApiResponse.paginated(
      res,
      statuses.map(({ _id, __v, ...rest }: any) => rest),
      pagination,
      'Call statuses retrieved successfully'
    );
  }
);

// POST /api/admin/telecrm/statuses
export const createCallStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { name, type, color, needsDate, needsNote, hideToday, isActive } = req.body;
    if (!name || !String(name).trim()) {
      ApiResponse.error(res, 'Status name is required', 400);
      return;
    }

    const exists = await CallStatusModel.findOne({
      name: new RegExp(`^${String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
    });
    if (exists) {
      ApiResponse.error(res, 'Call status with this name already exists', 409);
      return;
    }

    const count = await CallStatusModel.countDocuments();
    const now = new Date().toISOString();
    const created = await CallStatusModel.create({
      id: `st_${Date.now()}`,
      name: String(name).trim(),
      type: type || 'Active',
      color: color || '#D48316',
      needsDate: Boolean(needsDate),
      needsNote: Boolean(needsNote),
      hideToday: Boolean(hideToday),
      isActive: isActive !== undefined ? Boolean(isActive) : true,
      order: count,
      createdAt: now,
      updatedAt: now,
    });

    ApiResponse.success(res, created.toJSON(), 'Call status created successfully', 201);
  }
);

// PUT /api/admin/telecrm/statuses/:id
export const updateCallStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const { name, type, color, needsDate, needsNote, hideToday, isActive } = req.body;

    const updated = await CallStatusModel.findOneAndUpdate(
      { id },
      {
        $set: {
          ...(name !== undefined ? { name: String(name).trim() } : {}),
          ...(type !== undefined ? { type } : {}),
          ...(color !== undefined ? { color } : {}),
          ...(needsDate !== undefined ? { needsDate: Boolean(needsDate) } : {}),
          ...(needsNote !== undefined ? { needsNote: Boolean(needsNote) } : {}),
          ...(hideToday !== undefined ? { hideToday: Boolean(hideToday) } : {}),
          ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
          updatedAt: new Date().toISOString(),
        },
      },
      { new: true }
    );

    if (!updated) {
      ApiResponse.error(res, 'Call status not found', 404);
      return;
    }

    ApiResponse.success(res, updated.toJSON(), 'Call status updated successfully');
  }
);

// PATCH /api/admin/telecrm/statuses/:id/toggle
export const toggleCallStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const doc = await CallStatusModel.findOne({ id });
    if (!doc) {
      ApiResponse.error(res, 'Call status not found', 404);
      return;
    }

    doc.isActive = !doc.isActive;
    doc.updatedAt = new Date().toISOString();
    await doc.save();

    ApiResponse.success(res, doc.toJSON(), 'Call status toggled successfully');
  }
);

// GET /api/admin/telecrm/work-session/me
export const getMyWorkSession = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const now = new Date();
    const shiftDate = now.toISOString().slice(0, 10);
    ApiResponse.success(
      res,
      {
        id: `ws_${req.admin?.id || 'emp'}_${shiftDate}`,
        employee: req.admin?.id || '',
        employeeName: req.admin?.name || 'Employee',
        shiftDate,
        status: 'Active',
        loginAt: now.toISOString(),
        totalWorkSec: 0,
        totalBreakSec: 0,
        breaks: [],
      },
      'Work session retrieved'
    );
  }
);

// DELETE /api/admin/telecrm/statuses/:id
export const deleteCallStatus = asyncHandler(
  async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const { id } = req.params;
    const deleted = await CallStatusModel.findOneAndDelete({ id });
    if (!deleted) {
      ApiResponse.error(res, 'Call status not found', 404);
      return;
    }

    ApiResponse.success(res, { id }, 'Call status deleted successfully');
  }
);
