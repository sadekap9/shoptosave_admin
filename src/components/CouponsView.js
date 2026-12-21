import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { couponService, storeService } from '../services/adminService';
import {
  Search,
  Plus,
  Tag,
  CheckCircle2,
  Ban,
  Trash2,
  Pencil,
  ArrowLeft,
  Filter,
  Upload,
  Download,
  FileSpreadsheet,
  X,
  AlertCircle
} from 'lucide-react';

const OFFER_TYPE_LABELS = {
  1: 'Instant Discount',
  2: 'Cashback',
};

const formatDate = (isoStr) => {
  if (!isoStr) return '—';
  try {
    return new Date(isoStr).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return isoStr;
  }
};

const formatForDatetimeInput = (isoStr) => {
  if (!isoStr) return '';
  try {
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const pad = (num) => String(num).padStart(2, '0');
    const year = d.getFullYear();
    const month = pad(d.getMonth() + 1);
    const day = pad(d.getDate());
    const hours = pad(d.getHours());
    const minutes = pad(d.getMinutes());
    return `${year}-${month}-${day}T${hours}:${minutes}`;
  } catch {
    return '';
  }
};

const normalizeCouponHeader = (cell) =>
  String(cell ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

const parseExcelDateToIso = (rawVal) => {
  if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') return null;
  if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
    const parsed = XLSX.SSF.parse_date_code(rawVal);
    if (parsed) {
      const dt = new Date(
        parsed.y,
        (parsed.m || 1) - 1,
        parsed.d || 1,
        parsed.H || 0,
        parsed.M || 0,
        parsed.S || 0
      );
      if (!isNaN(dt.getTime())) return dt.toISOString();
    }
  }
  const dt = new Date(String(rawVal).trim());
  if (!isNaN(dt.getTime())) return dt.toISOString();
  return null;
};

const parseOfferType = (rawVal) => {
  const val = String(rawVal ?? '').trim().toLowerCase();
  if (!val) return 1;
  if (val === '1' || val.includes('discount') || val.includes('instant')) return 1;
  if (val === '2' || val.includes('cashback')) return 2;
  return null;
};

const parseCouponStatus = (rawVal) => {
  const val = String(rawVal ?? '').trim().toLowerCase();
  if (!val || val === '1' || val === 'active' || val === 'true') return 1;
  if (val === '0' || val === 'inactive' || val === 'false') return 0;
  return 1;
};

const INITIAL_FORM = {
  offer_name: '',
  offer_type: 1,
  description: '',
  value: '',
  start_date: '',
  end_date: '',
  status: 1,
  store_id: '',
  gift_card_id: '',
};

let lastFetchTime = 0;

// ─── Premium Stat Card ────────────────────────────────────────────────────────
const StatCard = ({ label, value, icon, accentColor, hoverShadow }) => {
  const [hovered, setHovered] = useState(false);
  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between relative overflow-hidden transition-all duration-300 cursor-default"
      style={{
        borderColor: hovered ? accentColor : '#E2E8F0',
        boxShadow: hovered ? `0 12px 30px -10px ${hoverShadow}, 0 4px 12px -5px ${hoverShadow}` : '0 1px 3px rgba(0,0,0,0.04)',
        transform: hovered ? 'translateY(-2px)' : 'none',
      }}
    >
      {/* Accent top bar */}
      <div
        className="absolute top-0 left-0 right-0 h-[3px] transition-opacity duration-300"
        style={{
          background: `linear-gradient(90deg, ${accentColor}, ${accentColor}88)`,
          opacity: hovered ? 1 : 0,
        }}
      />
      <div>
        <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block mb-1.5">{label}</span>
        <h3 className="text-2xl font-black" style={{ color: accentColor }}>{value}</h3>
      </div>
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-300"
        style={{
          backgroundColor: `${accentColor}12`,
          color: accentColor,
          transform: hovered ? 'scale(1.1) rotate(-5deg)' : 'none',
        }}
      >
        {icon}
      </div>
    </div>
  );
};

const CouponsView = ({ triggerToast }) => {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [stores, setStores] = useState([]);
  const [giftCards, setGiftCards] = useState([]);

  // View mode state: 'list' or 'create'
  const [viewMode, setViewMode] = useState('list');
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [formErrors, setFormErrors] = useState({});

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk selection & action state
  const [selectedCouponIds, setSelectedCouponIds] = useState([]);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  // Bulk Excel import state
  const [openImportDialog, setOpenImportDialog] = useState(false);
  const [excelCoupons, setExcelCoupons] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [isImportingCoupons, setIsImportingCoupons] = useState(false);
  const [importResults, setImportResults] = useState([]);
  const [importSummary, setImportSummary] = useState(null);

  // Pagination state
  const [page, setPage] = useState(0); // 0-based index
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [paginationMeta, setPaginationMeta] = useState({ total: 0, totalPages: 1 });
  const [statsMeta, setStatsMeta] = useState({ total: 0, active: 0, inactive: 0 });

  const fetchCoupons = async (pageNum = page, limitNum = rowsPerPage) => {
    setLoading(true);
    setSelectedCouponIds([]);
    try {
      const response = await couponService.getCoupons(pageNum + 1, limitNum);
      if (response && response.success && response.result && response.result.data) {
        setCoupons(response.result.data);
        if (response.result.pagination) {
          setPaginationMeta({
            total: response.result.pagination.total,
            totalPages: response.result.pagination.totalPages,
          });
        }
        if (response.result.statistics) {
          setStatsMeta({
            total: response.result.statistics.total || 0,
            active: response.result.statistics.active || 0,
            inactive: response.result.statistics.inactive || 0,
          });
        }
      } else {
        setCoupons([]);
      }
    } catch (error) {
      console.error('Fetch coupons error:', error);
      triggerToast(error.message || 'Failed to fetch coupons', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const now = Date.now();
    if (now - lastFetchTime > 500) {
      lastFetchTime = now;
      fetchCoupons(page, rowsPerPage);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rowsPerPage]);

  useEffect(() => {
    // Only fetch these large lists when the user actually wants to create/edit a coupon
    if (viewMode !== 'create') return;
    // Don't refetch if we already have them
    if (stores.length > 0 || giftCards.length > 0) return;

    const fetchSelectData = async () => {
      try {
        const [storeRes, giftRes] = await Promise.all([
          storeService.getStores(1, 1000),
          storeService.getGiftCards(1, 1000)
        ]);
        if (storeRes && storeRes.success && storeRes.result && storeRes.result.data) {
          setStores(Array.isArray(storeRes.result.data) ? storeRes.result.data : []);
        }
        if (giftRes && giftRes.success && giftRes.result && giftRes.result.data) {
          const fetchedCards = Array.isArray(giftRes.result.data)
            ? giftRes.result.data
            : (giftRes.result.data.giftCards || []);
          setGiftCards(fetchedCards);
        }
      } catch (err) {
        console.error('Error fetching stores/giftcards for coupons:', err);
      }
    };
    fetchSelectData();
  }, [viewMode, stores.length, giftCards.length]);

  const handleFormChange = (field) => (e) => {
    const val = e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value;
    setFormData((prev) => {
      const updated = { ...prev, [field]: val };
      if (field === 'store_id') {
        if (updated.gift_card_id && val) {
          const matchingCard = giftCards.find((g) => Number(g.id) === Number(updated.gift_card_id));
          if (!matchingCard || Number(matchingCard.store_id) !== Number(val)) {
            updated.gift_card_id = '';
          }
        }
      }
      return updated;
    });
    if (formErrors[field]) {
      setFormErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.offer_name.trim()) errors.offer_name = 'Offer name is required';
    if (!formData.value || Number(formData.value) <= 0) errors.value = 'Value must be > 0';
    if (Number(formData.value) > 100) errors.value = 'Value percentage must be <= 100';
    if (!formData.start_date) errors.start_date = 'Start date is required';
    if (!formData.end_date) errors.end_date = 'End date is required';
    if (formData.start_date && formData.end_date && formData.start_date >= formData.end_date)
      errors.end_date = 'End date must be after start date';
    return errors;
  };

  const resetForm = () => {
    setFormData(INITIAL_FORM);
    setFormErrors({});
    setEditingCoupon(null);
  };

  const handleEditClick = (coupon) => {
    setEditingCoupon(coupon);
    setFormData({
      offer_name: coupon.offer_name || coupon.title || '',
      description: coupon.description || '',
      offer_type: coupon.offer_type || 1,
      value: coupon.value !== undefined && coupon.value !== null ? coupon.value : '',
      start_date: formatForDatetimeInput(coupon.start_date),
      end_date: formatForDatetimeInput(coupon.end_date),
      status: coupon.status !== undefined ? coupon.status : 1,
      store_id: coupon.store_id || '',
      gift_card_id: coupon.gift_card_id || '',
    });
    setFormErrors({});
    setViewMode('create');
  };

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSubmitting(true);
    try {
      const toIso = (localDt) => {
        if (!localDt) return '';
        return new Date(localDt).toISOString();
      };

      const payload = {
        ...formData,
        start_date: toIso(formData.start_date),
        end_date: toIso(formData.end_date),
      };

      if (!payload.store_id) delete payload.store_id;
      if (!payload.gift_card_id) delete payload.gift_card_id;

      let response;
      if (editingCoupon) {
        response = await couponService.updateCoupon(editingCoupon.id, payload);
      } else {
        response = await couponService.addCoupon(payload);
      }

      if (response && response.success) {
        triggerToast(
          editingCoupon ? 'Coupon updated successfully!' : 'Coupon created successfully!',
          'success'
        );
        resetForm();
        setViewMode('list');
        fetchCoupons(editingCoupon ? page : 0, rowsPerPage);
      } else {
        triggerToast(response?.message || `Failed to ${editingCoupon ? 'update' : 'create'} coupon`, 'error');
      }
    } catch (error) {
      console.error(`${editingCoupon ? 'Update' : 'Add'} coupon error:`, error);
      triggerToast(error.message || `An error occurred while ${editingCoupon ? 'updating' : 'creating'} the coupon`, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (coupon) => {
    const newStatus = coupon.status === 1 ? 0 : 1;
    setCoupons((prev) =>
      prev.map((c) => (c.id === coupon.id ? { ...c, status: newStatus } : c))
    );
    try {
      await couponService.updateCouponStatus(coupon.id, newStatus);
      triggerToast(
        `Coupon "${coupon.offer_name || coupon.title}" is now ${newStatus === 1 ? 'Active' : 'Inactive'}`,
        'info'
      );
      fetchCoupons(page, rowsPerPage);
    } catch (error) {
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, status: coupon.status } : c))
      );
      triggerToast(error.message || 'Failed to update coupon status', 'error');
    }
  };

  const toggleSelectCoupon = (couponId) => {
    setSelectedCouponIds((prev) =>
      prev.includes(couponId)
        ? prev.filter((id) => id !== couponId)
        : [...prev, couponId]
    );
  };

  const handleSelectAllCoupons = () => {
    const visibleIds = filteredCoupons.map((c) => c.id);
    if (visibleIds.length === 0) return;
    const allSelected = visibleIds.every((id) => selectedCouponIds.includes(id));
    if (allSelected) {
      setSelectedCouponIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedCouponIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleBulkStatusChange = async (newStatus) => {
    if (selectedCouponIds.length === 0 || bulkActionLoading) return;
    setBulkActionLoading(true);
    try {
      const results = await Promise.allSettled(
        selectedCouponIds.map((id) => couponService.updateCouponStatus(id, newStatus))
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && r.value?.success !== false
      ).length;
      const failed = results.length - succeeded;
      const statusLabel = newStatus === 1 ? 'Active' : 'Inactive';

      if (failed === 0) {
        triggerToast(`${succeeded} coupon(s) marked as ${statusLabel}`, 'success');
      } else if (succeeded > 0) {
        triggerToast(
          `${succeeded} coupon(s) marked as ${statusLabel}, ${failed} failed`,
          'info'
        );
      } else {
        triggerToast(`Failed to update status for selected coupons`, 'error');
      }
      setSelectedCouponIds([]);
      fetchCoupons(page, rowsPerPage);
    } catch (error) {
      triggerToast(error.message || 'Bulk status update failed', 'error');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (selectedCouponIds.length === 0 || bulkActionLoading) return;
    setBulkActionLoading(true);
    try {
      const results = await Promise.allSettled(
        selectedCouponIds.map((id) => couponService.deleteCoupon(id))
      );
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && r.value?.success !== false
      ).length;
      const failed = results.length - succeeded;

      if (failed === 0) {
        triggerToast(`${succeeded} coupon(s) deleted successfully`, 'success');
      } else if (succeeded > 0) {
        triggerToast(`${succeeded} coupon(s) deleted, ${failed} failed`, 'info');
      } else {
        triggerToast('Failed to delete selected coupons', 'error');
      }
      setBulkDeleteConfirmOpen(false);
      setSelectedCouponIds([]);
      fetchCoupons(page, rowsPerPage);
    } catch (error) {
      triggerToast(error.message || 'Bulk delete failed', 'error');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const resetImportDialog = () => {
    if (isImportingCoupons) return;
    setExcelCoupons([]);
    setExcelFileName('');
    setImportResults([]);
    setImportSummary(null);
    setOpenImportDialog(false);
  };

  const handleDownloadSampleCouponExcel = () => {
    const sampleRows = [
      ['Offer Name', 'Offer Type', 'Store ID (Optional)', 'Gift Card ID (Optional)', 'Percentage Value (%)', 'Start Date & Time', 'End Date & Time'],
      ['Summer Sale 5%', 'Instant Discount', '', '', 5, '2026-12-16 00:00', '2027-01-31 23:59'],
      ['Store Cashback 3%', 'Cashback', 9, '', 3, '2026-12-16 00:00', '2027-01-31 23:59'],
      ['Card Special 2%', 'Instant Discount', 9, 12, 2, '2026-12-16 00:00', '2027-01-31 23:59']
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
    worksheet['!cols'] = [
      { wch: 24 },
      { wch: 18 },
      { wch: 20 },
      { wch: 22 },
      { wch: 22 },
      { wch: 20 },
      { wch: 20 }
    ];

    const instructionRows = [
      ['Column', 'Required', 'Accepted Values / Format', 'Example'],
      ['Offer Name', 'Yes', 'Text (max 255 chars)', 'Summer Sale 5%'],
      ['Offer Type', 'Yes', '"Instant Discount" (or 1), "Cashback" (or 2)', 'Instant Discount'],
      ['Store ID (Optional)', 'No', 'Numeric Store ID from Stores page (blank = All Stores)', '9'],
      ['Gift Card ID (Optional)', 'No', 'Numeric Gift Card ID (blank = All Gift Cards)', '12'],
      ['Percentage Value (%)', 'Yes', 'Number greater than 0 and up to 100', '5'],
      ['Start Date & Time', 'Yes', 'YYYY-MM-DD HH:MM (or Excel date/time)', '2026-12-16 00:00'],
      ['End Date & Time', 'Yes', 'YYYY-MM-DD HH:MM (must be after Start Date)', '2027-01-31 23:59']
    ];
    const instructionSheet = XLSX.utils.aoa_to_sheet(instructionRows);
    instructionSheet['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 52 }, { wch: 20 }];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Coupons');
    XLSX.utils.book_append_sheet(workbook, instructionSheet, 'Instructions');
    XLSX.writeFile(workbook, 'coupons_sample.xlsx');
  };

  const handleCouponExcelChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        triggerToast('The uploaded file has no sheets.', 'warning');
        e.target.value = '';
        return;
      }

      const sheet = workbook.Sheets[firstSheet];
      const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
      const nonEmptyRows = rows.filter(
        (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
      );

      if (nonEmptyRows.length === 0) {
        triggerToast('No rows found in the uploaded file.', 'warning');
        e.target.value = '';
        return;
      }

      const headerRow = nonEmptyRows[0].map(normalizeCouponHeader);
      const findCol = (candidates) => headerRow.findIndex((h) => candidates.includes(h));

      const nameCol = findCol(['offername', 'name', 'title', 'couponname']);
      const typeCol = findCol(['offertype', 'type']);
      const storeCol = findCol(['storeid', 'storeidoptional', 'store', 'applytostore', 'applytostoreoptional']);
      const gcCol = findCol(['giftcardid', 'giftcardidoptional', 'giftcard', 'voucherid', 'applytogiftcard', 'applytogiftcardoptional']);
      const valueCol = findCol(['value', 'valuepct', 'percentagevalue', 'discount', 'percentage', 'percent']);
      const startCol = findCol(['startdate', 'startdatetime', 'start', 'validfrom', 'from']);
      const endCol = findCol(['enddate', 'enddatetime', 'end', 'validto', 'to', 'expiry']);
      const statusCol = findCol(['status']);

      const hasHeader = nameCol !== -1 || typeCol !== -1 || valueCol !== -1;
      const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

      const idx = {
        name: nameCol !== -1 ? nameCol : 0,
        type: typeCol !== -1 ? typeCol : 1,
        store: storeCol !== -1 ? storeCol : 2,
        gc: gcCol !== -1 ? gcCol : 3,
        value: valueCol !== -1 ? valueCol : 4,
        start: startCol !== -1 ? startCol : 5,
        end: endCol !== -1 ? endCol : 6,
        status: statusCol,
      };

      const parsed = dataRows.map((row) => {
        const offer_name = String(row[idx.name] ?? '').trim();
        const offer_type = parseOfferType(row[idx.type]);
        const rawStore = idx.store !== -1 ? String(row[idx.store] ?? '').trim() : '';
        const rawGc = idx.gc !== -1 ? String(row[idx.gc] ?? '').trim() : '';
        const value = Number(String(row[idx.value] ?? '').trim());
        const start_date = parseExcelDateToIso(row[idx.start]);
        const end_date = parseExcelDateToIso(row[idx.end]);
        const status = parseCouponStatus(idx.status !== -1 ? row[idx.status] : 'Active');

        return {
          offer_name,
          offer_type,
          value,
          start_date,
          end_date,
          store_id: rawStore && /^\d+$/.test(rawStore) ? Number(rawStore) : '',
          gift_card_id: rawGc && /^\d+$/.test(rawGc) ? Number(rawGc) : '',
          rawStore,
          rawGc,
          status,
        };
      }).filter((item) => item.offer_name || item.value || item.start_date || item.end_date);

      if (parsed.length === 0) {
        triggerToast('No coupon rows found. Download the sample Excel to check the column format.', 'warning');
        setExcelCoupons([]);
        setExcelFileName('');
        e.target.value = '';
        return;
      }

      setExcelCoupons(parsed);
      setExcelFileName(file.name);
      setImportResults([]);
      setImportSummary(null);
    } catch (err) {
      console.error('Failed to read coupon Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setExcelCoupons([]);
      setExcelFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleExcelImportSubmit = async (e) => {
    e.preventDefault();
    if (excelCoupons.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    setImportResults(
      excelCoupons.map((item) => ({
        offer_name: item.offer_name || '(Unnamed)',
        value: Number.isFinite(item.value) ? `${item.value}%` : '-',
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setImportSummary(null);
    setIsImportingCoupons(true);

    let successCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < excelCoupons.length; i++) {
        const item = excelCoupons[i];

        let validationError = null;
        if (!item.offer_name) validationError = 'Offer name is required';
        else if (!item.offer_type) validationError = 'Invalid Offer Type (use Instant Discount/1 or Cashback/2)';
        else if (!Number.isFinite(item.value) || item.value <= 0 || item.value > 100) validationError = 'Value must be between 0 and 100';
        else if (!item.start_date) validationError = 'Invalid or missing Start Date';
        else if (!item.end_date) validationError = 'Invalid or missing End Date';
        else if (new Date(item.start_date) >= new Date(item.end_date)) validationError = 'End Date must be after Start Date';
        else if (item.rawStore && !item.store_id) validationError = `Invalid Store ID (${item.rawStore})`;
        else if (item.rawGc && !item.gift_card_id) validationError = `Invalid Gift Card ID (${item.rawGc})`;

        if (validationError) {
          failedCount++;
          setImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'error', message: validationError } : row
            )
          );
          continue;
        }

        setImportResults((prev) =>
          prev.map((row, idx) =>
            idx === i ? { ...row, status: 'adding', message: 'Creating...' } : row
          )
        );

        try {
          const response = await couponService.addCoupon(item);
          if (response && response.success) {
            successCount++;
            setImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'success', message: 'Created' } : row
              )
            );
          } else {
            failedCount++;
            const msg = response?.errors?.[0]?.message || response?.message || 'Failed to create coupon';
            setImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        } catch (err) {
          failedCount++;
          const msg = err.data?.errors?.[0]?.message || err.data?.message || err.message || 'Failed to create coupon';
          setImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'error', message: msg } : row
            )
          );
        }
      }

      setImportSummary({ successCount, failedCount, total: excelCoupons.length });
      if (successCount > 0) {
        await fetchCoupons(0, rowsPerPage);
        triggerToast(`Created ${successCount} coupon${successCount > 1 ? 's' : ''} from Excel`, 'success');
      } else {
        triggerToast('No coupons were created. Check the report for details.', 'warning');
      }
    } finally {
      setIsImportingCoupons(false);
    }
  };

  const handleDownloadImportReport = () => {
    const rows = [
      ['Offer Name', 'Value', 'Status', 'Message'],
      ...importResults.map((r) => [r.offer_name, r.value, r.status.toUpperCase(), r.message])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'CouponImportReport');
    XLSX.writeFile(workbook, 'coupon_import_report.xlsx');
    triggerToast('Coupon import report downloaded (coupon_import_report.xlsx)', 'success');
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await couponService.deleteCoupon(deleteTarget.id);
      setCoupons((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      triggerToast(`Coupon "${deleteTarget.offer_name || deleteTarget.title}" deleted`, 'success');
      setDeleteTarget(null);
      if (coupons.length === 1 && page > 0) {
        setPage((p) => p - 1);
      } else {
        fetchCoupons(page, rowsPerPage);
      }
    } catch (error) {
      triggerToast(error.message || 'Failed to delete coupon', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const totalCoupons = statsMeta.total;
  const activeCoupons = statsMeta.active;
  const inactiveCoupons = statsMeta.inactive;

  const filteredGiftCards = giftCards.filter((g) => {
    if (!formData.store_id) return true;
    return Number(g.store_id) === Number(formData.store_id);
  });

  const filteredCoupons = coupons.filter((c) => {
    const q = searchTerm.toLowerCase();
    const titleVal = c.offer_name || c.title || '';
    const matchesSearch = titleVal.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === 'All' ||
      (statusFilter === 'Active' && c.status === 1) ||
      (statusFilter === 'Inactive' && c.status === 0);
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="w-full max-w-full box-border animate-fadeIn">
      {viewMode === 'list' ? (
        <>
          {/* Header Row */}
          <div className="flex justify-between items-start mb-8 flex-wrap gap-4">
            <div />
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setExcelCoupons([]);
                  setExcelFileName('');
                  setImportResults([]);
                  setImportSummary(null);
                  setOpenImportDialog(true);
                }}
                className="flex items-center gap-2 border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[#6D28D9] px-4 py-2.5 text-[11px] font-bold rounded-xl transition-all"
              >
                <Upload className="w-4 h-4" />
                Import Excel
              </button>
              <button
                onClick={() => setViewMode('create')}
                className="flex items-center gap-2 text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] hover:from-[#7C3AED] hover:to-[#9333EA] px-5 py-2.5 text-[11px] font-bold rounded-xl transition-all duration-200 shadow-[0_4px_14px_rgba(109,40,217,0.25)] hover:shadow-[0_8px_25px_rgba(109,40,217,0.35)] hover:-translate-y-0.5 active:translate-y-0"
              >
                <Plus className="w-4 h-4" />
                Add New Coupon
              </button>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-8">
            <StatCard
              label="Total Coupons"
              value={totalCoupons}
              icon={<Tag className="w-5 h-5" />}
              accentColor="#8B5CF6"
              hoverShadow="rgba(139,92,246,0.18)"
            />
            <StatCard
              label="Active Coupons"
              value={activeCoupons}
              icon={<CheckCircle2 className="w-5 h-5" />}
              accentColor="#10B981"
              hoverShadow="rgba(16,185,129,0.18)"
            />
            <StatCard
              label="Inactive Coupons"
              value={inactiveCoupons}
              icon={<Ban className="w-5 h-5" />}
              accentColor="#EF4444"
              hoverShadow="rgba(239,68,68,0.18)"
            />
          </div>

          {/* Main Table Card */}
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
            {/* Search / Filter header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center px-6 py-5 border-b border-slate-100 bg-white gap-4">
              <div className="relative w-full sm:w-80">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Search className="w-4 h-4 text-slate-400" />
                </span>
                <input
                  type="text"
                  placeholder="Search coupon name..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 text-[11px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100/60 focus:bg-white focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/10 outline-none transition-all duration-200 text-slate-900 font-semibold placeholder-slate-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {filteredCoupons.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAllCoupons}
                    disabled={bulkActionLoading}
                    className={`px-3.5 py-2.5 text-[11px] rounded-xl border font-bold transition-all duration-200 cursor-pointer disabled:opacity-50 ${
                      filteredCoupons.length > 0 &&
                      filteredCoupons.every((c) => selectedCouponIds.includes(c.id))
                        ? 'border-[#8B5CF6] bg-violet-50 text-[#6D28D9]'
                        : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                    }`}
                  >
                    {filteredCoupons.length > 0 &&
                    filteredCoupons.every((c) => selectedCouponIds.includes(c.id))
                      ? 'Deselect All'
                      : 'Select All'}
                  </button>
                )}

                <div className="flex items-center gap-1.5 text-slate-400">
                  <Filter className="w-3.5 h-3.5" />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3.5 py-2.5 text-[11px] rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100/60 focus:bg-white focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/10 outline-none transition-all duration-200 text-slate-700 font-bold cursor-pointer"
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active Only</option>
                  <option value="Inactive">Inactive Only</option>
                </select>
              </div>
            </div>

            {/* Bulk Action Bar */}
            {selectedCouponIds.length > 0 && (
              <div className="px-6 py-3 bg-violet-50/70 border-b border-violet-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#6D28D9] text-white text-[11px] font-extrabold">
                    {selectedCouponIds.length}
                  </span>
                  <span className="text-[11px] font-bold text-slate-700">
                    coupon{selectedCouponIds.length > 1 ? 's' : ''} selected
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkActionLoading}
                    onClick={() => handleBulkStatusChange(1)}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-all disabled:opacity-50"
                  >
                    Make Active
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionLoading}
                    onClick={() => handleBulkStatusChange(0)}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-all disabled:opacity-50"
                  >
                    Make Inactive
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionLoading}
                    onClick={() => setBulkDeleteConfirmOpen(true)}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 transition-all flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Selected
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionLoading}
                    onClick={() => setSelectedCouponIds([])}
                    className="px-3 py-1.5 text-[11px] font-bold rounded-lg text-slate-500 hover:text-slate-800 hover:bg-white transition-all disabled:opacity-50"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            {/* Table */}
            <div className="overflow-x-auto w-full">
              <table className="min-w-full text-left">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-100">
                    <th className="px-4 py-3.5 pl-6 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible coupons"
                        checked={
                          filteredCoupons.length > 0 &&
                          filteredCoupons.every((c) => selectedCouponIds.includes(c.id))
                        }
                        onChange={handleSelectAllCoupons}
                        disabled={filteredCoupons.length === 0 || bulkActionLoading}
                        className="w-4 h-4 rounded border-slate-300 text-[#6D28D9] focus:ring-[#8B5CF6] cursor-pointer accent-[#6D28D9]"
                      />
                    </th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">ID</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">Offer Name</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">Store</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">Type</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">Discount</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5">Validity</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5 text-center">Status</th>
                    <th className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider px-5 py-3.5 text-right pr-6">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/80">
                  {loading ? (
                    <tr>
                      <td colSpan={9} className="py-16 text-center bg-white">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-10 h-10 rounded-full border-[3px] border-slate-200 border-t-[#8B5CF6] animate-spin" />
                          <span className="text-[11px] font-semibold text-slate-400">Loading coupons...</span>
                        </div>
                      </td>
                    </tr>
                  ) : filteredCoupons.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-20 text-center bg-white">
                        <div className="flex flex-col items-center gap-3">
                          <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center">
                            <Tag className="w-7 h-7 text-slate-300" />
                          </div>
                          <div>
                            <span className="text-sm font-bold text-slate-400 block">No coupons found</span>
                            <span className="text-[11px] text-slate-350 mt-0.5 block">Try adjusting your search or filters</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredCoupons.map((coupon) => {
                      const isLive = coupon.status === 1;
                      const isSelected = selectedCouponIds.includes(coupon.id);
                      const valNum = parseFloat(coupon.value || 0).toFixed(2);
                      return (
                        <tr
                          key={coupon.id}
                          className={`hover:bg-violet-50/30 transition-colors duration-150 group ${
                            isSelected ? 'bg-violet-50/40' : ''
                          }`}
                        >
                          {/* Checkbox */}
                          <td className="px-4 py-4 pl-6 whitespace-nowrap">
                            <input
                              type="checkbox"
                              aria-label={`Select coupon ${coupon.offer_name || coupon.title || coupon.id}`}
                              checked={isSelected}
                              onChange={() => toggleSelectCoupon(coupon.id)}
                              disabled={bulkActionLoading}
                              className="w-4 h-4 rounded border-slate-300 text-[#6D28D9] focus:ring-[#8B5CF6] cursor-pointer accent-[#6D28D9]"
                            />
                          </td>

                          {/* ID */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="text-[11px] font-bold text-slate-400">#{coupon.id}</span>
                          </td>

                          {/* Offer Name */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="text-[12px] font-bold text-slate-800">{coupon.offer_name || coupon.title}</span>
                          </td>

                          {/* Store */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="text-[11px] font-semibold text-slate-600">
                              {coupon.store_name || coupon.gift_card_name || (
                                <span className="text-slate-400">All Stores</span>
                              )}
                            </span>
                          </td>

                          {/* Type */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                              coupon.offer_type === 1
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}>
                              {OFFER_TYPE_LABELS[coupon.offer_type] || 'Offer'}
                            </span>
                          </td>

                          {/* Discount */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span className="text-[13px] font-extrabold text-[#8B5CF6]">
                              {coupon.display_text || `${valNum}%`}
                            </span>
                          </td>

                          {/* Validity */}
                          <td className="px-5 py-4 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5 text-[10px] font-semibold text-slate-500">
                              <span>{formatDate(coupon.start_date)}</span>
                              <span className="text-slate-400">to {formatDate(coupon.end_date)}</span>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="px-5 py-4 whitespace-nowrap text-center">
                            <button
                              onClick={() => handleToggleStatus(coupon)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-extrabold tracking-wide border transition-all duration-200 ${
                                isLive
                                  ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-red-50 text-red-500 border-red-200 hover:bg-red-100'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-500 pulse-dot-green' : 'bg-red-500 pulse-dot-red'}`} />
                              {isLive ? 'Active' : 'Inactive'}
                            </button>
                          </td>

                          {/* Actions */}
                          <td className="px-5 py-4 whitespace-nowrap text-right pr-6">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleEditClick(coupon)}
                                className="w-8 h-8 flex items-center justify-center rounded-lg bg-violet-50 text-[#8B5CF6] hover:bg-[#8B5CF6] hover:text-white transition-all duration-200"
                                title="Edit Coupon"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteTarget(coupon)}
                                className="w-8 h-8 flex items-center justify-center rounded-lg bg-red-50 text-red-600 hover:bg-red-500 hover:text-white transition-all duration-200"
                                title="Delete Coupon"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filteredCoupons.length > 0 && (
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row justify-between items-center gap-4 text-[11px] font-semibold text-slate-500">
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">Rows per page:</span>
                  <select
                    value={rowsPerPage}
                    onChange={(e) => {
                      setRowsPerPage(parseInt(e.target.value, 10));
                      setPage(0);
                      fetchCoupons(0, parseInt(e.target.value, 10));
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/10 text-slate-700 font-bold cursor-pointer transition-all"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                  <span className="text-slate-400 ml-1">
                    <span className="text-slate-600 font-bold">{page * rowsPerPage + 1}–{Math.min((page + 1) * rowsPerPage, totalCoupons)}</span> of <span className="text-slate-600 font-bold">{totalCoupons}</span>
                  </span>
                </div>

                <div className="flex gap-2">
                  <button
                    disabled={page === 0}
                    onClick={() => {
                      const newPage = page - 1;
                      setPage(newPage);
                      fetchCoupons(newPage, rowsPerPage);
                    }}
                    className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none font-bold"
                  >
                    ← Prev
                  </button>
                  <button
                    disabled={(page + 1) * rowsPerPage >= totalCoupons}
                    onClick={() => {
                      const newPage = page + 1;
                      setPage(newPage);
                      fetchCoupons(newPage, rowsPerPage);
                    }}
                    className="px-4 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 transition-all duration-200 disabled:opacity-40 disabled:pointer-events-none font-bold"
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="animate-fadeIn">
          {/* Header with Title & Back Button */}
          <div className="flex items-center gap-3 mb-8">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setViewMode('list');
              }}
              className="p-2.5 text-[#8B5CF6] hover:bg-violet-50 rounded-xl transition-all flex-shrink-0 border border-transparent hover:border-violet-200"
              title="Back to Coupons"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-100 to-violet-50 text-[#8B5CF6] flex items-center justify-center flex-shrink-0 shadow-sm border border-violet-100">
              <Tag className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="text-[1.65rem] font-extrabold text-slate-900 tracking-tight leading-none">
                {editingCoupon ? `Edit Coupon #${editingCoupon.id}` : 'Create New Coupon'}
              </h2>
              <span className="text-[10px] font-bold text-slate-400 mt-1.5 block">
                {editingCoupon
                  ? 'Modify coupon parameters, or validity details'
                  : 'Add an automatic Instant Discount or Cashback offer for your customers'}
              </span>
            </div>
          </div>

          {/* Form inside a clean white card */}
          <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.04)]">
            <form onSubmit={handleAddSubmit}>
              {/* Section 1: Basic Information */}
              <div className="p-6 border-b border-slate-100">
                <div className="flex items-center gap-2.5 mb-5">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white flex items-center justify-center font-extrabold text-[11px] shadow-sm">1</span>
                  <h4 className="text-[13px] font-bold text-slate-800">Basic Information</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2 flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Offer Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Summer Sale — 10% Off Everything"
                      value={formData.offer_name}
                      onChange={handleFormChange('offer_name')}
                      className={`w-full px-4 py-2.5 text-[12px] rounded-xl border bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 ${
                        formErrors.offer_name ? 'border-red-400 focus:border-red-400 focus:ring-red-500/5' : 'border-slate-200'
                      }`}
                    />
                    {formErrors.offer_name && <span className="text-[10px] text-red-500 font-semibold">{formErrors.offer_name}</span>}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Offer Type *
                    </label>
                    <select
                      value={formData.offer_type}
                      onChange={handleFormChange('offer_type')}
                      className="w-full px-4 py-2.5 text-[12px] rounded-xl border border-slate-200 bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 cursor-pointer"
                    >
                      <option value={1}>Instant Discount</option>
                      <option value={2}>Cashback</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Apply to Store (Optional)
                    </label>
                    <select
                      value={formData.store_id}
                      onChange={handleFormChange('store_id')}
                      className="w-full px-4 py-2.5 text-[12px] rounded-xl border border-slate-200 bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 cursor-pointer"
                    >
                      <option value="">All Stores (Global Offer)</option>
                      {stores.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.store_name} (ID: {s.id})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Apply to Gift Card (Optional)
                    </label>
                    <select
                      value={formData.gift_card_id}
                      onChange={handleFormChange('gift_card_id')}
                      className="w-full px-4 py-2.5 text-[12px] rounded-xl border border-slate-200 bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 cursor-pointer"
                    >
                      <option value="">
                        {formData.store_id ? 'All Gift Cards in Selected Store' : 'All Gift Cards (Global Offer)'}
                      </option>
                      {filteredGiftCards.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.gift_card_name || g.brand_name} (SKU: {g.sku})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Section 2: Discount Percentage */}
              <div className="p-6 border-b border-slate-100">
                <div className="flex items-center gap-2.5 mb-5">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white flex items-center justify-center font-extrabold text-[11px] shadow-sm">2</span>
                  <h4 className="text-[13px] font-bold text-slate-800">Discount Value</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Percentage Value (%) *
                    </label>
                    <input
                      type="number"
                      required
                      min="0.01"
                      max="100"
                      step="0.01"
                      placeholder="e.g. 10"
                      value={formData.value}
                      onChange={handleFormChange('value')}
                      onWheel={(e) => e.target.blur()}
                      className={`w-full px-4 py-2.5 text-[12px] rounded-xl border bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 ${
                        formErrors.value ? 'border-red-400 focus:border-red-400 focus:ring-red-500/5' : 'border-slate-200'
                      }`}
                    />
                    {formErrors.value && <span className="text-[10px] text-red-500 font-semibold">{formErrors.value}</span>}
                  </div>
                </div>
              </div>

              {/* Section 3: Validity & Status */}
              <div className="p-6 border-b border-slate-100">
                <div className="flex items-center gap-2.5 mb-5">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-[#8B5CF6] to-[#6D28D9] text-white flex items-center justify-center font-extrabold text-[11px] shadow-sm">3</span>
                  <h4 className="text-[13px] font-bold text-slate-800">Validity &amp; Status</h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      Start Date &amp; Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={formData.start_date}
                      onChange={handleFormChange('start_date')}
                      onClick={(e) => {
                        if (typeof e.target.showPicker === 'function') {
                          try {
                            e.target.showPicker();
                          } catch (err) {
                            console.error(err);
                          }
                        }
                      }}
                      className={`w-full px-4 py-2.5 text-[12px] rounded-xl border bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 ${
                        formErrors.start_date ? 'border-red-400 focus:border-red-400 focus:ring-red-500/5' : 'border-slate-200'
                      }`}
                    />
                    {formErrors.start_date && <span className="text-[10px] text-red-500 font-semibold">{formErrors.start_date}</span>}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider">
                      End Date &amp; Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={formData.end_date}
                      onChange={handleFormChange('end_date')}
                      onClick={(e) => {
                        if (typeof e.target.showPicker === 'function') {
                          try {
                            e.target.showPicker();
                          } catch (err) {
                            console.error(err);
                          }
                        }
                      }}
                      className={`w-full px-4 py-2.5 text-[12px] rounded-xl border bg-white hover:border-slate-300 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all duration-200 ${
                        formErrors.end_date ? 'border-red-400 focus:border-red-400 focus:ring-red-500/5' : 'border-slate-200'
                      }`}
                    />
                    {formErrors.end_date && <span className="text-[10px] text-red-500 font-semibold">{formErrors.end_date}</span>}
                  </div>
                </div>
              </div>

              {/* Submit actions */}
              <div className="px-6 py-5 bg-slate-50/50 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setViewMode('list');
                  }}
                  className="px-5 py-2.5 text-[11px] font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all duration-200 border border-transparent hover:border-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-2.5 text-[11px] font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] hover:from-[#7C3AED] hover:to-[#9333EA] rounded-xl transition-all duration-200 shadow-[0_4px_14px_rgba(109,40,217,0.25)] hover:shadow-[0_8px_25px_rgba(109,40,217,0.35)] hover:-translate-y-0.5 active:translate-y-0 flex items-center gap-1.5 disabled:opacity-60 disabled:pointer-events-none"
                >
                  {submitting ? (
                    <div className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  ) : editingCoupon ? (
                    <Pencil className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  {submitting
                    ? editingCoupon
                      ? 'Updating...'
                      : 'Creating...'
                    : editingCoupon
                    ? 'Update Coupon'
                    : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BULK EXCEL IMPORT DIALOG */}
      {openImportDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[3px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-[#6D28D9]">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">Bulk Import Coupons from Excel</h3>
                  <p className="text-[11px] text-slate-500">Upload .xlsx, .xls, or .csv with Offer Name, Offer Type, Store ID, Gift Card ID, Value (%), Start Date, and End Date.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetImportDialog}
                disabled={isImportingCoupons}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExcelImportSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {!importSummary && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                    <div className="text-xs text-slate-600">
                      <span className="font-bold text-slate-800">Need the template?</span> Download sample (check the <span className="font-bold text-[#6D28D9]">Instructions</span> tab at the bottom of the Excel file).
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadSampleCouponExcel}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#6D28D9] text-xs font-bold text-[#6D28D9] transition-all"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Sample
                    </button>
                  </div>

                  <div className="bg-purple-50/40 border border-purple-100 rounded-xl p-3.5 text-[11px] text-slate-600 space-y-1">
                    <p className="font-bold text-[#6D28D9]">Excel Column Guide (in order):</p>
                    <p><span className="font-semibold text-slate-800">1. Offer Name *</span> — e.g. Summer Sale 5%</p>
                    <p><span className="font-semibold text-slate-800">2. Offer Type *</span> — <code className="bg-white px-1 rounded">Instant Discount</code> (or <code className="bg-white px-1 rounded">1</code>) / <code className="bg-white px-1 rounded">Cashback</code> (or <code className="bg-white px-1 rounded">2</code>)</p>
                    <p><span className="font-semibold text-slate-800">3. Store ID (Optional)</span> — Numeric Store ID (leave blank for All Stores)</p>
                    <p><span className="font-semibold text-slate-800">4. Gift Card ID (Optional)</span> — Numeric Gift Card ID (leave blank for All Gift Cards)</p>
                    <p><span className="font-semibold text-slate-800">5. Percentage Value (%) *</span> — Number from <code className="bg-white px-1 rounded">1</code> to <code className="bg-white px-1 rounded">100</code></p>
                    <p><span className="font-semibold text-slate-800">6. Start Date & Time *</span> & <span className="font-semibold text-slate-800">7. End Date & Time *</span> — e.g. <code className="bg-white px-1 rounded">2026-12-16 00:00</code></p>
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-200 hover:border-[#8B5CF6] rounded-2xl p-6 bg-slate-50/60 cursor-pointer transition-all">
                    <Upload className="w-7 h-7 text-[#6D28D9]" />
                    <span className="text-xs font-bold text-slate-700">
                      {excelFileName ? `Selected: ${excelFileName}` : 'Click to upload Excel / CSV file'}
                    </span>
                    <span className="text-[11px] text-slate-400">Supports .xlsx, .xls, .csv</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleCouponExcelChange}
                      disabled={isImportingCoupons}
                      className="hidden"
                    />
                  </label>

                  {excelCoupons.length > 0 && (
                    <div className="bg-purple-50/50 border border-purple-100 rounded-xl p-3.5">
                      <p className="text-xs font-bold text-[#6D28D9] mb-2">
                        Ready to import {excelCoupons.length} coupon{excelCoupons.length > 1 ? 's' : ''}
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                        {excelCoupons.slice(0, 10).map((c, idx) => (
                          <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                            <span className="font-semibold text-slate-800 truncate">{c.offer_name || '(Unnamed)'}</span>
                            <span className="text-slate-500 shrink-0 ml-2">
                              {c.offer_type === 2 ? 'Cashback' : 'Discount'} · {Number.isFinite(c.value) ? `${c.value}%` : '-'}
                            </span>
                          </div>
                        ))}
                        {excelCoupons.length > 10 && (
                          <p className="text-[11px] text-slate-400 pt-1">+{excelCoupons.length - 10} more rows...</p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {importSummary && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">Created</span>
                    <span className="text-2xl font-black text-emerald-600">{importSummary.successCount}</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">Failed</span>
                    <span className="text-2xl font-black text-rose-600">{importSummary.failedCount}</span>
                  </div>
                </div>
              )}

              {importResults.length > 0 && (
                <div className="max-h-56 overflow-y-auto space-y-1.5 border border-slate-100 rounded-xl p-2 bg-slate-50/50">
                  {importResults.map((res, idx) => (
                    <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-100 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {res.status === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : res.status === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        ) : (
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-purple-200 border-t-[#6D28D9] animate-spin shrink-0" />
                        )}
                        <span className="font-bold text-slate-800 truncate">{res.offer_name}</span>
                        <span className="text-slate-400 text-[11px] shrink-0">({res.value})</span>
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ml-2 ${
                          res.status === 'success'
                            ? 'text-emerald-600'
                            : res.status === 'error'
                            ? 'text-rose-600'
                            : 'text-slate-500'
                        }`}
                      >
                        {res.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                {importSummary ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDownloadImportReport}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] rounded-xl shadow-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Report
                    </button>
                    <button
                      type="button"
                      onClick={resetImportDialog}
                      className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                    >
                      Close
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={resetImportDialog}
                      disabled={isImportingCoupons}
                      className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isImportingCoupons || excelCoupons.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] rounded-xl shadow-md disabled:opacity-50"
                    >
                      {isImportingCoupons ? 'Importing...' : `Import ${excelCoupons.length || ''} Coupons`}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM DIALOG */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[3px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-fadeIn">
            <div className="pt-6 px-6 pb-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0 border border-red-100">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">Delete Coupon</h3>
                <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                  Are you sure you want to delete <strong className="text-slate-700">"{deleteTarget.offer_name || deleteTarget.title}"</strong>? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 text-[11px] font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all duration-200"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                disabled={deleting}
                className="px-4 py-2 text-[11px] font-bold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-all duration-200 shadow-md hover:shadow-lg flex items-center gap-1.5 disabled:opacity-60"
              >
                {deleting && (
                  <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                )}
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK DELETE CONFIRM DIALOG */}
      {bulkDeleteConfirmOpen && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[3px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-fadeIn">
            <div className="pt-6 px-6 pb-3 flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 flex items-center justify-center flex-shrink-0 border border-red-100">
                <Trash2 className="w-5 h-5 text-red-500" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-900 tracking-tight">Delete Selected Coupons</h3>
                <p className="text-[11px] text-slate-500 leading-relaxed mt-1">
                  Are you sure you want to delete <strong className="text-slate-700">{selectedCouponIds.length}</strong> selected coupon{selectedCouponIds.length > 1 ? 's' : ''}? This action cannot be undone.
                </p>
              </div>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => setBulkDeleteConfirmOpen(false)}
                disabled={bulkActionLoading}
                className="px-4 py-2 text-[11px] font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-all duration-200"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkDeleteConfirm}
                disabled={bulkActionLoading}
                className="px-4 py-2 text-[11px] font-bold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-all duration-200 shadow-md hover:shadow-lg flex items-center gap-1.5 disabled:opacity-60"
              >
                {bulkActionLoading && (
                  <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                )}
                {bulkActionLoading ? 'Deleting...' : `Delete (${selectedCouponIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CouponsView;
