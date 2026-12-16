import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { storeService, categoryService } from '../services/adminService';
import {
  extractGiftCardsFromWorkbook,
  downloadGiftCardSampleExcel,
  downloadFullGiftCardSampleExcel
} from '../utils/giftCardExcel';
import {
  Search,
  Plus,
  Edit3,
  Trash2,
  Store,
  Ticket,
  Gift,
  ArrowLeft,
  Eye,
  PlusCircle,
  Upload,
  Download,
  FileText,
  CheckCircle2,
  AlertTriangle,
  X
} from 'lucide-react';

const STORE_HEADER_NAMES = new Set(['store name', 'store_name', 'store', 'name', 'brand', 'brand name']);

/**
 * Extract store rows ({ name, status }) from an uploaded Excel/CSV workbook.
 * Deduplicates store names case-insensitively while preserving order.
 */
const extractStoresFromWorkbook = (workbook) => {
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!rows || rows.length === 0) return [];

  const headerRow = rows[0].map((cell) => String(cell || '').trim().toLowerCase());
  const nameColIdx = headerRow.findIndex((h) => STORE_HEADER_NAMES.has(h));
  const statusColIdx = headerRow.findIndex((h) => h === 'status');

  const dataRows = nameColIdx !== -1 ? rows.slice(1) : rows;
  const colIdx = nameColIdx !== -1 ? nameColIdx : 0;

  const seen = new Set();
  const parsed = [];

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];
    const rawName = String(row[colIdx] || '').trim();
    if (!rawName) continue;
    if (i === 0 && nameColIdx === -1 && STORE_HEADER_NAMES.has(rawName.toLowerCase())) {
      continue;
    }

    const key = rawName.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let status = 'Active';
    if (statusColIdx !== -1) {
      const rawStatus = String(row[statusColIdx] || '').trim().toLowerCase();
      if (rawStatus === 'inactive' || rawStatus === '0') {
        status = 'Inactive';
      }
    }
    parsed.push({ name: rawName, status });
  }

  return parsed;
};

// Helper to get initials
const getInitials = (name) => {
  return name.substring(0, 2).toUpperCase();
};

// Helper to get matching avatar gradient
const getAvatarGradient = (name) => {
  const colors = [
    'linear-gradient(135deg, #6D28D9 0%, #8B5CF6 100%)',
    'linear-gradient(135deg, #0D9488 0%, #14B8A6 100%)',
    'linear-gradient(135deg, #4F46E5 0%, #818CF8 100%)',
    'linear-gradient(135deg, #EC4899 0%, #F472B6 100%)',
    'linear-gradient(135deg, #F59E0B 0%, #FBBF24 100%)',
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) {
    sum += name.charCodeAt(i);
  }
  return colors[sum % colors.length];
};

const getLogoUrl = (logoPath) => {
  if (!logoPath) return null;
  if (logoPath.startsWith('http://') || logoPath.startsWith('https://')) {
    return logoPath;
  }
  const baseHost = 'https://api.shoptosave.in';
  const cleanPath = logoPath.startsWith('/') ? logoPath : `/${logoPath}`;
  return `${baseHost}${cleanPath}`;
};

let lastFetchTime = 0;

const StoresView = ({ triggerToast }) => {
  const [stores, setStores] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);
  const [storeLogo, setStoreLogo] = useState(null);
  const [editLogo, setEditLogo] = useState(null);
  const [mappedSkus, setMappedSkus] = useState([]);

  const fetchStoresList = async (cats = categoriesList) => {
    try {
      const storeResponse = await storeService.getStores();
      if (storeResponse && storeResponse.success && storeResponse.result && storeResponse.result.data) {
        const mappedStores = storeResponse.result.data.map((store) => {
          const matchedCategory = cats.find(
            (c) => String(c.id) === String(store.category_id)
          );

          return {
            id: store.id,
            name: store.store_name,
            image: store.logo || '',
            category: matchedCategory ? matchedCategory.category_name : 'Unknown',
            status: store.status === 0 ? 'Inactive' : 'Active',
            vouchers: [],
            vouchersCount: store.voucher_count || 0,
            rawStore: store,
          };
        });
        setStores(mappedStores);
      }
    } catch (error) {
      console.error('Fetch stores list error:', error);
      triggerToast('Failed to load stores list', 'error');
    }
  };

  const fetchStoreVouchers = async (storeId) => {
    try {
      const response = await storeService.getStoreVouchers(storeId);
      if (response && response.success && response.result && response.result.data) {
        const mappedVouchers = response.result.data.map((item) => ({
          id: item.id,
          sku: item.sku,
          gift_card_name: item.gift_card_name || item.name || '',
          featured: item.featured === true || Number(item.featured) === 1 ? 1 : 0,
          giftcard_image: item.giftcard_image || '',
          category_id: item.category_id || '',
          category_ids: Array.isArray(item.category_ids) ? item.category_ids : (item.category_id ? [item.category_id] : []),
          category_name: item.category_name || '',
          validity: item.validity || '',
          product_type: item.product_type || '',
          min_denomination: item.min_denomination,
          max_denomination: item.max_denomination
        }));

        setStores((prevStores) => prevStores.map((s) => {
          if (String(s.rawStore?.id || s.id) === String(storeId)) {
            return { ...s, vouchers: mappedVouchers, vouchersCount: mappedVouchers.length };
          }
          return s;
        }));

        setSelectedStore((prevSelected) => {
          if (prevSelected && String(prevSelected.rawStore?.id || prevSelected.id) === String(storeId)) {
            return { ...prevSelected, vouchers: mappedVouchers };
          }
          return prevSelected;
        });
      }
    } catch (error) {
      console.error('Error fetching store vouchers:', error);
      triggerToast('Failed to load vouchers list for this store', 'error');
    }
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        const catResponse = await categoryService.getCategories();
        let fetchedCategories = [];
        if (catResponse && catResponse.success && catResponse.result && catResponse.result.data) {
          fetchedCategories = catResponse.result.data;
          setCategoriesList(fetchedCategories);
        }
        await fetchStoresList(fetchedCategories);

        // Fetch synced products for SKU dropdown
        const productsResponse = await storeService.getSyncedProducts();
        if (productsResponse && productsResponse.success && productsResponse.result && productsResponse.result.data) {
          setSyncedProducts(productsResponse.result.data);
        }

        // Fetch all currently mapped gift card SKUs to hide them from the dropdown
        const giftCardsRes = await storeService.getGiftCards();
        if (giftCardsRes && giftCardsRes.success && giftCardsRes.result && giftCardsRes.result.data) {
          const skus = giftCardsRes.result.data.map(gc => gc.sku).filter(Boolean);
          setMappedSkus(skus);
        }
      } catch (error) {
        console.error('Error loading data in StoresView:', error);
        triggerToast(`Failed to load stores or categories data${error?.message ? `: ${error.message}` : ''}`, 'error');
      }
    };

    const now = Date.now();
    if (now - lastFetchTime > 500) {
      lastFetchTime = now;
      loadData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Dialog States
  const [openAddDialog, setOpenAddDialog] = useState(false);
  const [openEditDialog, setOpenEditDialog] = useState(false);
  const [openImportDialog, setOpenImportDialog] = useState(false);

  // Bulk Excel import states
  const [excelStores, setExcelStores] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importResults, setImportResults] = useState([]);
  const [importSummary, setImportSummary] = useState(null);

  const [viewMode, setViewMode] = useState('list'); // 'list' or 'vouchers'
  const [openedVouchersListFirst, setOpenedVouchersListFirst] = useState(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);

  // Form input states (Add)
  const [storeName, setStoreName] = useState('');
  const [storeStatus, setStoreStatus] = useState('Active');

  // Form input states (Edit)
  const [selectedStore, setSelectedStore] = useState(null);
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState('Active');

  // Voucher management states

  const [voucherFormMode, setVoucherFormMode] = useState(null); // null = List, 'add' = Add, 'edit' = Edit

  // Voucher form states
  const [vchSku, setVchSku] = useState('');
  const [vchFeatured, setVchFeatured] = useState(0);
  const [vchCategoryIds, setVchCategoryIds] = useState([]);
  const [syncedProducts, setSyncedProducts] = useState([]);
  const [showSkuDropdown, setShowSkuDropdown] = useState(false);
  const [vchImage, setVchImage] = useState(null);
  const [selectedVoucher, setSelectedVoucher] = useState(null);

  // Bulk Voucher Excel import states (for selectedStore)
  const [openVoucherImportDialog, setOpenVoucherImportDialog] = useState(false);
  const [excelVouchers, setExcelVouchers] = useState([]);
  const [voucherExcelFileName, setVoucherExcelFileName] = useState('');
  const [isImportingVouchers, setIsImportingVouchers] = useState(false);
  const [voucherImportResults, setVoucherImportResults] = useState([]);
  const [voucherImportSummary, setVoucherImportSummary] = useState(null);

  // Global Gift Card Excel import states (Store ID + SKU + Category ID from Stores list)
  const [openGlobalGcImportDialog, setOpenGlobalGcImportDialog] = useState(false);
  const [globalGcRows, setGlobalGcRows] = useState([]);
  const [globalGcFileName, setGlobalGcFileName] = useState('');
  const [isImportingGlobalGc, setIsImportingGlobalGc] = useState(false);
  const [globalGcResults, setGlobalGcResults] = useState([]);
  const [globalGcSummary, setGlobalGcSummary] = useState(null);

  const handleAddSubmit = async (e) => {
    e.preventDefault();
    if (!storeName.trim()) {
      triggerToast('Please fill in the store name', 'warning');
      return;
    }
    if (!storeLogo) {
      triggerToast('Please select a store logo file', 'warning');
      return;
    }
    try {
      const response = await storeService.addStore(
        storeName.trim(),
        storeLogo,
        storeStatus
      );

      if (response && response.success) {
        await fetchStoresList(categoriesList);
        triggerToast(`Store "${storeName.trim()}" registered successfully!`, 'success');

        // Reset fields & close
        setStoreName('');
        setStoreLogo(null);
        setOpenAddDialog(false);
      } else {
        triggerToast(response.message || 'Failed to register store', 'error');
      }
    } catch (err) {
      console.error('Add Store API error:', err);
      triggerToast(err.message || 'An error occurred while registering the store', 'error');
    }
  };

  const resetImportDialog = () => {
    setExcelStores([]);
    setExcelFileName('');
    setImportResults([]);
    setImportSummary(null);
    setOpenImportDialog(false);
  };

  const handleExportStores = () => {
    const rows = [
      ['Store ID', 'Store Name', 'Status'],
      ...(stores.length > 0
        ? stores.map((s) => [s.rawStore?.id || s.id || '', s.name || '', s.status || 'Active'])
        : [[1, 'Amazon', 'Active'], [2, 'Flipkart', 'Active']])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Stores');
    XLSX.writeFile(workbook, 'stores_list.xlsx');
    triggerToast(
      stores.length > 0
        ? `Exported ${stores.length} stores to stores_list.xlsx`
        : 'Exported sample store sheet (stores_list.xlsx)',
      'success'
    );
  };

  const handleDownloadSampleStoreExcel = () => {
    const sampleRows = [
      ['Store Name', 'Status'],
      ['Amazon', 'Active'],
      ['Flipkart', 'Active'],
      ['Myntra', 'Active']
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Stores');
    XLSX.writeFile(workbook, 'stores_sample.xlsx');
  };

  const handleStoreExcelChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const extracted = extractStoresFromWorkbook(workbook);

      if (extracted.length === 0) {
        triggerToast('No stores found in the uploaded sheet. Put names in a "Store Name" column or Column A.', 'warning');
        setExcelStores([]);
        setExcelFileName('');
        e.target.value = '';
        return;
      }

      setExcelStores(extracted);
      setExcelFileName(file.name);
      setImportResults([]);
      setImportSummary(null);
    } catch (err) {
      console.error('Failed to read store Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setExcelStores([]);
      setExcelFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportStoresSubmit = async (e) => {
    e.preventDefault();
    if (excelStores.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    const existingStoreSet = new Set(
      stores.map((s) => s.name?.trim().toLowerCase()).filter(Boolean)
    );

    setImportResults(
      excelStores.map((item) => ({
        name: item.name,
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setImportSummary(null);
    setIsImporting(true);

    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < excelStores.length; i++) {
        const item = excelStores[i];

        if (existingStoreSet.has(item.name.toLowerCase())) {
          skippedCount++;
          setImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'skipped', message: 'Already exists' }
                : row
            )
          );
          continue;
        }

        setImportResults((prev) =>
          prev.map((row, idx) =>
            idx === i
              ? { ...row, status: 'adding', message: 'Adding...' }
              : row
          )
        );

        try {
          const response = await storeService.addStore(item.name, null, item.status);
          if (response && response.success) {
            existingStoreSet.add(item.name.toLowerCase());
            successCount++;
            setImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i
                  ? { ...row, status: 'success', message: 'Added (edit to add picture)' }
                  : row
              )
            );
          } else {
            const msg = response?.message || 'Failed to add store';
            if (msg.toLowerCase().includes('already exists')) {
              skippedCount++;
              setImportResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
                )
              );
            } else {
              failedCount++;
              setImportResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'error', message: msg } : row
                )
              );
            }
          }
        } catch (err) {
          const msg = err.data?.message || err.message || 'Failed to add store';
          if (msg.toLowerCase().includes('already exists')) {
            skippedCount++;
            setImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
              )
            );
          } else {
            failedCount++;
            setImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        }
      }

      setImportSummary({
        total: excelStores.length,
        success: successCount,
        skipped: skippedCount,
        failed: failedCount
      });

      if (successCount > 0) {
        await fetchStoresList(categoriesList);
      }

      const toastType = failedCount > 0 && successCount === 0 ? 'error' : 'success';
      triggerToast(
        `Store import finished: ${successCount} added, ${skippedCount} skipped, ${failedCount} failed`,
        toastType
      );
    } finally {
      setIsImporting(false);
    }
  };

  const handleOpenEdit = (store) => {
    setSelectedStore(store);
    setEditName(store.name);
    setEditLogo(null);
    setEditStatus(store.status);
    setOpenEditDialog(true);
  };

  const handleOpenViewDetails = (store) => {
    setSelectedStore(store);
    setVoucherFormMode(null);
    setOpenedVouchersListFirst(true);

    const storeId = store.rawStore?.id || store.id;
    fetchStoreVouchers(storeId);

    setViewMode('vouchers');
  };

  const handleOpenAddVoucherDirectly = (store) => {
    setSelectedStore(store);

    // Open the Add Voucher form mode immediately
    setVchSku('');
    setVchFeatured(0);
    setVchCategoryIds(categoriesList.length > 0 ? [Number(categoriesList[0].id)] : []);
    setVoucherFormMode('add');
    setOpenedVouchersListFirst(false);

    const storeId = store.rawStore?.id || store.id;
    fetchStoreVouchers(storeId);

    setViewMode('vouchers');
  };

  const handleCancelVoucherForm = () => {
    setShowSkuDropdown(false);
    if (openedVouchersListFirst) {
      setVoucherFormMode(null);
    } else {
      setViewMode('list');
    }
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editName.trim()) {
      triggerToast('Please fill in the store name', 'warning');
      return;
    }
    try {
      const databaseId = selectedStore.rawStore?.id || selectedStore.id;
      const response = await storeService.updateStore(
        databaseId,
        editName.trim(),
        editLogo,
        editStatus
      );

      if (response && response.success) {
        await fetchStoresList(categoriesList);
        triggerToast(`Store "${editName.trim()}" updated successfully!`, 'success');
        setOpenEditDialog(false);
      } else {
        triggerToast(response.message || 'Failed to update store', 'error');
      }
    } catch (err) {
      console.error('Update Store API error:', err);
      triggerToast(err.message || 'An error occurred while updating the store', 'error');
    }
  };

  const handleExportStoreVouchers = () => {
    const storeVouchers = selectedStore?.vouchers || [];
    const rows = [
      ['Gift Card ID', 'Voucher SKU', 'Category ID', 'Category Name', 'Gift Card Name'],
      ...(storeVouchers.length > 0
        ? storeVouchers.map((v) => {
            const catIds = Array.isArray(v.category_ids) && v.category_ids.length > 0
              ? v.category_ids
              : (v.category_id ? [v.category_id] : []);
            const catNames = v.category_name || catIds
              .map((cid) => categoriesList.find((c) => String(c.id) === String(cid))?.category_name)
              .filter(Boolean)
              .join(', ');
            return [
              v.id || '',
              v.sku || '',
              catIds.join(','),
              catNames,
              v.gift_card_name || ''
            ];
          })
        : [[1, 'EGCGBAB001', categoriesList[0]?.id || 1, categoriesList[0]?.category_name || 'Food', 'Sample Gift Card']])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCards');
    const safeName = (selectedStore?.name || 'store').replace(/[^a-z0-9]+/gi, '_').toLowerCase();
    XLSX.writeFile(workbook, `${safeName}_gift_cards.xlsx`);
    triggerToast(
      storeVouchers.length > 0
        ? `Exported ${storeVouchers.length} gift cards for ${selectedStore?.name}`
        : `Exported sample gift card sheet for ${selectedStore?.name}`,
      'success'
    );
  };

  const resetVoucherImportDialog = () => {
    const hadAdded = voucherImportSummary && voucherImportSummary.success > 0;
    setExcelVouchers([]);
    setVoucherExcelFileName('');
    setVoucherImportResults([]);
    setVoucherImportSummary(null);
    setOpenVoucherImportDialog(false);
    if (hadAdded) {
      setVoucherFormMode(null);
    }
  };

  const handleVoucherExcelChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const extracted = extractGiftCardsFromWorkbook(workbook, categoriesList);

      if (extracted.length === 0) {
        triggerToast('No gift card rows found. Include "Voucher SKU" and "Category ID" columns.', 'warning');
        setExcelVouchers([]);
        setVoucherExcelFileName('');
        e.target.value = '';
        return;
      }

      setExcelVouchers(extracted);
      setVoucherExcelFileName(file.name);
      setVoucherImportResults([]);
      setVoucherImportSummary(null);
    } catch (err) {
      console.error('Failed to read voucher Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setExcelVouchers([]);
      setVoucherExcelFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportVouchersSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStore || excelVouchers.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    const storeId = selectedStore.rawStore?.id || selectedStore.id;
    const existingSkuSet = new Set(
      mappedSkus.map((s) => s?.trim().toLowerCase()).filter(Boolean)
    );

    setVoucherImportResults(
      excelVouchers.map((item) => ({
        sku: item.sku,
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setVoucherImportSummary(null);
    setIsImportingVouchers(true);

    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < excelVouchers.length; i++) {
        const item = excelVouchers[i];

        if (existingSkuSet.has(item.sku.toLowerCase())) {
          skippedCount++;
          setVoucherImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
            )
          );
          continue;
        }

        if (!item.categoryIds || item.categoryIds.length === 0 || (item.invalidCategoryTokens && item.invalidCategoryTokens.length > 0)) {
          failedCount++;
          setVoucherImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'error', message: `Invalid Category ID (${item.rawCategory || 'empty'})` }
                : row
            )
          );
          continue;
        }

        setVoucherImportResults((prev) =>
          prev.map((row, idx) =>
            idx === i ? { ...row, status: 'adding', message: 'Adding...' } : row
          )
        );

        try {
          const response = await storeService.addVoucher(storeId, item.sku, item.categoryIds, null);
          if (response && response.success) {
            existingSkuSet.add(item.sku.toLowerCase());
            setMappedSkus((prev) => [...prev, item.sku]);
            successCount++;
            setVoucherImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'success', message: 'Added (edit to add picture)' } : row
              )
            );
          } else {
            const msg = response?.errors?.[0]?.message || response?.message || 'Failed to add gift card';
            if (msg.toLowerCase().includes('unique')) {
              skippedCount++;
              setVoucherImportResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
                )
              );
            } else {
              failedCount++;
              setVoucherImportResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'error', message: msg } : row
                )
              );
            }
          }
        } catch (err) {
          const msg = err.data?.errors?.[0]?.message || err.data?.message || err.message || 'Failed to add gift card';
          if (msg.toLowerCase().includes('unique')) {
            skippedCount++;
            setVoucherImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
              )
            );
          } else {
            failedCount++;
            setVoucherImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        }
      }

      setVoucherImportSummary({
        total: excelVouchers.length,
        success: successCount,
        skipped: skippedCount,
        failed: failedCount
      });

      if (successCount > 0) {
        await fetchStoreVouchers(storeId);
      }

      const toastType = failedCount > 0 && successCount === 0 ? 'error' : 'success';
      triggerToast(
        `Gift card import finished: ${successCount} added, ${skippedCount} skipped, ${failedCount} failed`,
        toastType
      );
    } finally {
      setIsImportingVouchers(false);
    }
  };

  const resetGlobalGcImportDialog = () => {
    setGlobalGcRows([]);
    setGlobalGcFileName('');
    setGlobalGcResults([]);
    setGlobalGcSummary(null);
    setOpenGlobalGcImportDialog(false);
  };

  const handleGlobalGcExcelChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const extracted = extractGiftCardsFromWorkbook(workbook, categoriesList, stores);

      if (extracted.length === 0) {
        triggerToast('No rows found. Include "Store ID", "SKU", and "Category ID" columns.', 'warning');
        setGlobalGcRows([]);
        setGlobalGcFileName('');
        e.target.value = '';
        return;
      }

      setGlobalGcRows(extracted);
      setGlobalGcFileName(file.name);
      setGlobalGcResults([]);
      setGlobalGcSummary(null);
    } catch (err) {
      console.error('Failed to read gift card Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setGlobalGcRows([]);
      setGlobalGcFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleGlobalGcImportSubmit = async (e) => {
    e.preventDefault();
    if (globalGcRows.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    const existingSkuSet = new Set(
      mappedSkus.map((s) => s?.trim().toLowerCase()).filter(Boolean)
    );

    setGlobalGcResults(
      globalGcRows.map((item) => ({
        sku: item.sku,
        storeId: item.storeId || item.rawStore || '-',
        categoryId: item.categoryIds?.length ? item.categoryIds.join(',') : (item.rawCategory || '-'),
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setGlobalGcSummary(null);
    setIsImportingGlobalGc(true);

    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < globalGcRows.length; i++) {
        const item = globalGcRows[i];

        if (existingSkuSet.has(item.sku.toLowerCase())) {
          skippedCount++;
          setGlobalGcResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
            )
          );
          continue;
        }

        if (!item.storeId) {
          failedCount++;
          setGlobalGcResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'error', message: `Invalid Store ID (${item.rawStore || 'empty'})` }
                : row
            )
          );
          continue;
        }

        if (!item.categoryIds || item.categoryIds.length === 0 || (item.invalidCategoryTokens && item.invalidCategoryTokens.length > 0)) {
          failedCount++;
          setGlobalGcResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'error', message: `Invalid Category ID (${item.rawCategory || 'empty'})` }
                : row
            )
          );
          continue;
        }

        setGlobalGcResults((prev) =>
          prev.map((row, idx) =>
            idx === i ? { ...row, status: 'adding', message: 'Adding...' } : row
          )
        );

        try {
          const response = await storeService.addVoucher(item.storeId, item.sku, item.categoryIds, null);
          if (response && response.success) {
            existingSkuSet.add(item.sku.toLowerCase());
            setMappedSkus((prev) => [...prev, item.sku]);
            successCount++;
            setGlobalGcResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'success', message: 'Added (edit to add picture)' } : row
              )
            );
          } else {
            const msg = response?.errors?.[0]?.message || response?.message || 'Failed to add gift card';
            if (msg.toLowerCase().includes('unique')) {
              skippedCount++;
              setGlobalGcResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
                )
              );
            } else {
              failedCount++;
              setGlobalGcResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'error', message: msg } : row
                )
              );
            }
          }
        } catch (err) {
          const msg = err.data?.errors?.[0]?.message || err.data?.message || err.message || 'Failed to add gift card';
          if (msg.toLowerCase().includes('unique')) {
            skippedCount++;
            setGlobalGcResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
              )
            );
          } else {
            failedCount++;
            setGlobalGcResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        }
      }

      setGlobalGcSummary({
        total: globalGcRows.length,
        success: successCount,
        skipped: skippedCount,
        failed: failedCount
      });

      if (successCount > 0) {
        await fetchStoresList(categoriesList);
      }

      const toastType = failedCount > 0 && successCount === 0 ? 'error' : 'success';
      triggerToast(
        `Gift card import finished: ${successCount} added, ${skippedCount} skipped, ${failedCount} failed`,
        toastType
      );
    } finally {
      setIsImportingGlobalGc(false);
    }
  };

  const handleDownloadGlobalGcReport = () => {
    if (!globalGcSummary) return;

    const statusLabels = {
      success: 'Added',
      skipped: 'Already Exists',
      error: 'Invalid / Failed'
    };

    const workbook = XLSX.utils.book_new();
    const summaryRows = [
      ['Metric', 'Count'],
      ['Total Processed', globalGcSummary.total],
      ['Added', globalGcSummary.success],
      ['Already Exists', globalGcSummary.skipped],
      ['Invalid / Failed', globalGcSummary.failed],
      ['Generated At', new Date().toLocaleString('en-IN')]
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

    const invalidRows = globalGcResults
      .filter((r) => r.status === 'error')
      .map((r) => [r.storeId, r.categoryId, r.sku, r.message || 'Invalid / Failed']);
    if (invalidRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet([['Store ID', 'Category ID', 'SKU', 'Reason'], ...invalidRows]),
        'Invalid SKUs'
      );
    }

    const detailRows = globalGcResults.map((r) => [
      r.storeId,
      r.categoryId,
      r.sku,
      statusLabels[r.status] || r.status,
      r.message || ''
    ]);
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([['Store ID', 'Category ID', 'SKU', 'Status', 'Details'], ...detailRows]),
      'All Results'
    );

    XLSX.writeFile(workbook, 'gift_card_import_report.xlsx');
    triggerToast('Gift card import report downloaded (gift_card_import_report.xlsx)', 'success');
  };

  const handleOpenAddVoucher = () => {
    setVchSku('');
    setVchFeatured(0);
    setVchCategoryIds(categoriesList.length > 0 ? [Number(categoriesList[0].id)] : []);
    setVchImage(null);
    setSelectedVoucher(null);
    setVoucherFormMode('add');
  };

  const handleOpenEditVoucher = (v) => {
    setSelectedVoucher(v);
    setVchSku(v.sku);
    setVchFeatured(v.featured);
    const existingIds = Array.isArray(v.category_ids) && v.category_ids.length > 0
      ? v.category_ids.map(Number).filter(Boolean)
      : (v.category_id ? [Number(v.category_id)] : []);
    setVchCategoryIds(existingIds);
    setVchImage(null);
    setVoucherFormMode('edit');
  };

  const toggleVoucherCategory = (catId) => {
    const numId = Number(catId);
    setVchCategoryIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    );
  };

  const handleVoucherSubmit = async (e) => {
    e.preventDefault();
    if (!vchSku.trim()) {
      triggerToast('Please enter a SKU', 'warning');
      return;
    }
    if (vchCategoryIds.length === 0) {
      triggerToast('Please select at least one category', 'warning');
      return;
    }

    try {
      if (voucherFormMode === 'add') {
        const storeId = selectedStore.rawStore?.id || selectedStore.id;
        const response = await storeService.addVoucher(storeId, vchSku, vchCategoryIds, vchImage);

        if (response && response.success) {
          triggerToast(`Voucher SKU "${vchSku.trim()}" registered successfully!`, 'success');
          setMappedSkus((prev) => [...prev, vchSku.trim()]);
          await fetchStoreVouchers(storeId);
        } else {
          // Parse potential errors list from return payload
          const errorsList = response?.errors || [];
          const hasUniqueError = errorsList.some((err) => err.message && err.message.toLowerCase().includes('unique'));

          if (hasUniqueError) {
            triggerToast('Gift card already added for this store', 'error');
          } else {
            const firstErrorMsg = errorsList[0]?.message || response?.message || 'Failed to register voucher mapping';
            triggerToast(firstErrorMsg, 'error');
          }
          return;
        }
      } else if (voucherFormMode === 'edit') {
        const storeId = selectedStore.rawStore?.id || selectedStore.id;
        const response = await storeService.updateVoucher(selectedVoucher.id, storeId, vchSku, vchCategoryIds, vchImage);

        if (response && response.success) {
          triggerToast(`Voucher SKU "${vchSku.trim()}" updated successfully!`, 'success');
          setMappedSkus((prev) => {
            const filtered = prev.filter((sku) => sku !== selectedVoucher.sku);
            return [...filtered, vchSku.trim()];
          });
          await fetchStoreVouchers(storeId);
        } else {
          const errorsList = response?.errors || [];
          const firstErrorMsg = errorsList[0]?.message || response?.message || 'Failed to update voucher';
          triggerToast(firstErrorMsg, 'error');
          return;
        }
      }

      if (openedVouchersListFirst) {
        setVoucherFormMode(null);
      } else {
        setViewMode('list');
      }
    } catch (err) {
      console.error('Voucher Mapping Submission error:', err);
      // Parse exception errors from axios/fetch responses
      const errorMsg = err.response?.data?.errors?.[0]?.message || err.response?.data?.message || '';
      if (errorMsg.toLowerCase().includes('unique')) {
        triggerToast('Gift card already added for this store', 'error');
      } else {
        triggerToast(errorMsg || err.message || 'An error occurred while submitting voucher mapping', 'error');
      }
    }
  };

  const handleDeleteVoucher = async (voucherId) => {
    try {
      const response = await storeService.deleteVoucher(voucherId);
      if (response && response.success) {
        const deletedVoucher = (selectedStore.vouchers || []).find((v) => v.id === voucherId);
        const updatedVouchers = (selectedStore.vouchers || []).filter((v) => v.id !== voucherId);

        if (deletedVoucher) {
          setMappedSkus((prev) => prev.filter((sku) => sku !== deletedVoucher.sku));
        }

        const updatedStores = stores.map((s) => {
          if (s.id === selectedStore.id) {
            return {
              ...s,
              vouchers: updatedVouchers,
              vouchersCount: updatedVouchers.length,
            };
          }
          return s;
        });

        setStores(updatedStores);
        setSelectedStore({
          ...selectedStore,
          vouchers: updatedVouchers,
        });

        triggerToast('Voucher deleted successfully.', 'error');
      } else {
        triggerToast(response?.message || 'Failed to delete voucher', 'error');
      }
    } catch (err) {
      console.error('Delete Voucher API error:', err);
      triggerToast(err.message || 'An error occurred while deleting the voucher', 'error');
    }
  };

  const handleOpenDelete = (store) => {
    setSelectedStore(store);
    setOpenDeleteDialog(true);
  };

  const handleDeleteConfirm = async () => {
    if (selectedStore) {
      try {
        const databaseId = selectedStore.rawStore?.id || selectedStore.id;
        const response = await storeService.deleteStore(databaseId);
        if (response && response.success) {
          setStores(stores.filter((s) => s.id !== selectedStore.id));
          triggerToast(`Store "${selectedStore.name}" has been deleted successfully!`, 'success');
          setOpenDeleteDialog(false);
        } else {
          triggerToast(response?.message || 'Failed to delete store', 'error');
        }
      } catch (err) {
        console.error('Delete Store API error:', err);
        triggerToast(err.message || 'An error occurred while deleting the store', 'error');
      }
    }
  };

  const existingStoreLookup = new Set(
    stores.map((s) => s.name?.trim().toLowerCase()).filter(Boolean)
  );
  const alreadyExistsPreviewCount = excelStores.filter((item) =>
    existingStoreLookup.has(item.name.toLowerCase())
  ).length;
  const newStoresPreviewCount = excelStores.length - alreadyExistsPreviewCount;

  const filteredStores = stores.filter((store) => {
    const query = String(searchTerm ?? '').toLowerCase();
    const matchesSearch =
      String(store.name ?? '').toLowerCase().includes(query) ||
      String(store.id ?? '').toLowerCase().includes(query);
    const matchesStatus = statusFilter === 'All' || store.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const filteredProducts = syncedProducts.filter(
    (p) =>
      (!mappedSkus.includes(p.sku) ||
        (voucherFormMode === 'edit' && selectedVoucher?.sku === p.sku)) &&
      (String(p.name ?? '').toLowerCase().includes(String(vchSku ?? '').toLowerCase()) ||
        String(p.sku ?? '').toLowerCase().includes(String(vchSku ?? '').toLowerCase()))
  );

  const mappedSkuLookup = new Set(
    mappedSkus.map((s) => s?.trim().toLowerCase()).filter(Boolean)
  );
  const voucherAlreadyExistsCount = excelVouchers.filter((item) =>
    mappedSkuLookup.has(item.sku.toLowerCase())
  ).length;
  const voucherNewCount = excelVouchers.length - voucherAlreadyExistsCount;

  if (viewMode === 'vouchers') {
    return (
      <div className="w-full max-w-full box-border animate-fadeIn">
        {/* Header with Title & Back Button + Excel Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setViewMode('list')}
              className="p-2.5 text-[#8B5CF6] hover:bg-violet-50 rounded-xl transition-all flex-shrink-0"
              title="Back to Stores"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            
            <div className="w-8 h-8 rounded-xl bg-violet-100/60 text-[#8B5CF6] flex items-center justify-center flex-shrink-0 shadow-sm">
              <Store className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight leading-none">
                {selectedStore?.name}
              </h2>
              <span className="text-[10px] font-extrabold text-slate-400 mt-1 block">Store ID: {selectedStore?.id}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportStoreVouchers}
              className="flex items-center gap-2 border border-slate-200 bg-white hover:border-[#6D28D9] hover:bg-[#F5F3FF] hover:text-[#6D28D9] text-slate-600 px-4 py-2 text-xs font-bold rounded-xl transition-all shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              Export Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setExcelVouchers([]);
                setVoucherExcelFileName('');
                setVoucherImportResults([]);
                setVoucherImportSummary(null);
                setOpenVoucherImportDialog(true);
              }}
              className="flex items-center gap-2 border border-primary/30 bg-primary/5 text-primary hover:bg-primary hover:text-white px-4 py-2 text-xs font-bold rounded-xl transition-all shadow-sm"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Excel
            </button>
          </div>
        </div>

        {/* Main white card block */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm">
          {voucherFormMode === null ? (
            /* Voucher List View */
            <div className="space-y-6">
              {/* List Header Row */}
              <div className="pb-4 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h4 className="font-extrabold text-base text-slate-950">Active Vouchers</h4>
                  <p className="text-xs text-slate-400 mt-0.5 font-medium">
                    Manage digital reward listings under {selectedStore?.name}.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleOpenAddVoucher}
                    className="flex items-center gap-2 text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] px-4 py-2 text-xs font-bold rounded-xl transition-all shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Voucher
                  </button>
                </div>
              </div>

              {/* List Table/Cards */}
              {(!selectedStore?.vouchers || selectedStore.vouchers.length === 0) ? (
                <div className="flex flex-col items-center justify-center py-16 border border-dashed border-slate-200 bg-[#F8FAFC] rounded-2xl gap-2 text-center">
                  <Ticket className="w-10 h-10 text-slate-300 opacity-50" />
                  <span className="text-xs font-semibold text-slate-400">No vouchers mapped for this store.</span>
                </div>
              ) : (
                <div className="border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm bg-white">
                  {/* Desktop Vouchers Table */}
                  <div className="hidden sm:block overflow-x-auto">
                    <table className="min-w-full text-left">
                      <thead className="bg-[#F8FAFC]">
                        <tr className="border-b border-slate-150">
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">Gift Card Name</th>
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">Category</th>
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">Type</th>
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">Validity</th>
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">Range</th>
                          <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5 text-right pr-6">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedStore.vouchers.map((v) => {
                          const isFeatured = v.featured === 1;
                          return (
                            <tr key={v.id} className="hover:bg-violet-50/10 transition-colors">
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="flex items-center gap-3">
                                  {v.giftcard_image ? (
                                    <img
                                      src={getLogoUrl(v.giftcard_image)}
                                      alt={v.gift_card_name}
                                      className="w-10 h-10 rounded-lg object-cover bg-white border border-slate-150 shadow-sm flex-shrink-0"
                                    />
                                  ) : (
                                    <div className="w-10 h-10 rounded-lg flex items-center justify-center bg-violet-50 text-violet-500 border border-violet-100 flex-shrink-0">
                                      <Ticket className="w-4 h-4" />
                                    </div>
                                  )}
                                  <div>
                                    <span className="text-xs font-bold text-slate-800 truncate max-w-[250px] block">
                                      {v.gift_card_name || syncedProducts.find((p) => p.sku === v.sku)?.name || v.sku}
                                    </span>
                                    <span className="text-[10px] text-slate-400 block mt-0.5 font-bold">SKU: {v.sku}</span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className="text-xs font-bold text-slate-600">
                                  {v.category_name ||
                                    (Array.isArray(v.category_ids) && v.category_ids.length > 0
                                      ? v.category_ids
                                          .map((cid) => categoriesList.find((c) => String(c.id) === String(cid))?.category_name)
                                          .filter(Boolean)
                                          .join(', ')
                                      : categoriesList.find((c) => String(c.id) === String(v.category_id))?.category_name) ||
                                    'N/A'}
                                </span>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className="text-xs font-bold text-slate-600">
                                  {v.product_type || 'N/A'}
                                </span>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className="text-xs font-bold text-slate-600">
                                  {v.validity || 'N/A'}
                                </span>
                              </td>
                              <td className="px-6 py-4 whitespace-nowrap">
                                <span className="text-xs font-bold text-slate-600">
                                  {v.min_denomination !== undefined && v.min_denomination !== null
                                    ? `₹${v.min_denomination} - ₹${v.max_denomination || v.min_denomination}`
                                    : 'N/A'}
                                </span>
                              </td>

                              <td className="px-6 py-4 text-right pr-6 whitespace-nowrap">
                                <div className="flex justify-end gap-1.5 ml-auto w-fit">
                                  <button
                                    onClick={() => handleOpenEditVoucher(v)}
                                    title="Edit Voucher Details"
                                    className="w-8 h-8 flex items-center justify-center bg-violet-50 text-[#8B5CF6] hover:bg-[#8B5CF6] hover:text-white rounded-lg transition-all duration-200 shadow-sm"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteVoucher(v.id)}
                                    title="Delete Voucher Mapping"
                                    className="w-8 h-8 flex items-center justify-center bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-lg transition-all duration-200 shadow-sm"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Vouchers Card List */}
                  <div className="block sm:hidden divide-y divide-slate-100 bg-white">
                    {selectedStore.vouchers.map((v) => {
                      const isFeatured = v.featured === 1;
                      return (
                        <div key={v.id} className="p-4 flex flex-col gap-3">
                          <div className="flex items-center gap-3">
                            {v.giftcard_image ? (
                              <img
                                src={getLogoUrl(v.giftcard_image)}
                                alt={v.gift_card_name}
                                className="w-12 h-12 rounded-lg object-cover bg-white border border-slate-150 shadow-sm flex-shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-lg flex items-center justify-center bg-violet-50 text-violet-500 flex-shrink-0">
                                <Ticket className="w-5 h-5" />
                              </div>
                            )}
                            <div className="flex-1 min-w-0">
                              <h5 className="text-xs font-bold text-slate-800 truncate">
                                {v.gift_card_name || syncedProducts.find((p) => p.sku === v.sku)?.name || v.sku}
                              </h5>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-1 text-[9px] text-slate-400 font-semibold">
                                <span>SKU: {v.sku}</span>
                                {(() => {
                                  const catName =
                                    v.category_name ||
                                    (Array.isArray(v.category_ids) && v.category_ids.length > 0
                                      ? v.category_ids
                                          .map((cid) => categoriesList.find((c) => String(c.id) === String(cid))?.category_name)
                                          .filter(Boolean)
                                          .join(', ')
                                      : categoriesList.find((c) => String(c.id) === String(v.category_id))?.category_name);
                                  return catName ? (<><span className="w-0.5 h-0.5 rounded-full bg-slate-300 flex-shrink-0" /><span>Category: {catName}</span></>) : null;
                                })()}
                                {v.product_type && (
                                  <>
                                    <span className="w-0.5 h-0.5 rounded-full bg-slate-300 flex-shrink-0" />
                                    <span>Type: {v.product_type}</span>
                                  </>
                                )}
                                {v.validity && (
                                  <>
                                    <span className="w-0.5 h-0.5 rounded-full bg-slate-300 flex-shrink-0" />
                                    <span>Validity: {v.validity}</span>
                                  </>
                                )}
                                {(v.min_denomination !== undefined && v.min_denomination !== null) && (
                                  <>
                                    <span className="w-0.5 h-0.5 rounded-full bg-slate-300 flex-shrink-0" />
                                    <span>Range: ₹{v.min_denomination}-₹{v.max_denomination || v.min_denomination}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-end border-t border-slate-50 pt-2">
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => handleOpenEditVoucher(v)}
                                className="px-3 py-1.5 flex items-center gap-1 bg-violet-50 text-[#8B5CF6] hover:bg-[#8B5CF6] hover:text-white rounded-lg text-[10px] font-bold transition-all"
                              >
                                <Edit3 className="w-3 h-3" />
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteVoucher(v.id)}
                                className="px-3 py-1.5 flex items-center gap-1 bg-red-50 text-red-500 hover:bg-red-500 hover:text-white rounded-lg text-[10px] font-bold transition-all"
                              >
                                <Trash2 className="w-3 h-3" />
                                Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}


            </div>
          ) : (
            /* Voucher Form View (Add/Edit) */
            <div className="max-w-xl mx-auto space-y-6">
              {/* <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
                <button
                  type="button"
                  onClick={handleCancelVoucherForm}
                  className="p-2 text-[#8B5CF6] hover:bg-violet-50 rounded-xl transition-all flex-shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div>
                  <h4 className="font-extrabold text-base text-slate-950 leading-tight">
                    {voucherFormMode === 'add' ? 'Register New Voucher' : 'Modify Voucher Details'}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5 font-medium">
                    {voucherFormMode === 'add' ? 'Add digital reward listings to the catalog.' : 'Update voucher configurations.'}
                  </p>
                </div>
              </div> */}

              <form onSubmit={handleVoucherSubmit} className="space-y-5">
                {/* Product Autocomplete Dropdown Search */}
                <div className="flex flex-col gap-1.5 relative">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Voucher SKU *
                  </label>
                  <div className="relative">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Search className="w-4 h-4 text-[#8B5CF6]" />
                    </span>
                    <input
                      type="text"
                      required
                      placeholder="Search synced products by name, or type custom SKU..."
                      value={vchSku}
                      onChange={(e) => {
                        setVchSku(e.target.value);
                        setShowSkuDropdown(true);
                      }}
                      onFocus={() => setShowSkuDropdown(true)}
                      className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/10 outline-none transition-all text-slate-800 font-medium placeholder-slate-400 shadow-sm"
                    />
                  </div>

                  {showSkuDropdown && filteredProducts.length > 0 && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowSkuDropdown(false)} />
                      <ul className="absolute z-50 left-0 right-0 top-full mt-1.5 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-1 divide-y divide-slate-100/70 animate-fadeIn">
                        {filteredProducts.map((option) => (
                          <li
                            key={option.sku}
                            onClick={() => {
                              setVchSku(option.sku);
                              setShowSkuDropdown(false);
                            }}
                            className="flex flex-col text-left py-2 px-3.5 cursor-pointer hover:bg-violet-50/50 rounded-lg transition-colors"
                          >
                            <span className="text-xs font-bold text-slate-800 leading-snug">{option.name}</span>
                            <span className="text-[10px] text-[#8B5CF6] font-bold tracking-wide mt-0.5">SKU: {option.sku}</span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Mapped Categories * ({vchCategoryIds.length} selected)
                    </label>
                    {vchCategoryIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setVchCategoryIds([])}
                        className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl border border-slate-200 bg-[#F8FAFC] max-h-48 overflow-y-auto">
                    {categoriesList.filter((cat) => cat.status === 1).map((cat) => {
                      const isSelected = vchCategoryIds.includes(Number(cat.id));
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => toggleVoucherCategory(cat.id)}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold border text-left transition-all ${
                            isSelected
                              ? 'bg-[#F5F3FF] border-[#8B5CF6] text-[#6D28D9] shadow-sm'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold shrink-0 border ${
                              isSelected
                                ? 'bg-[#6D28D9] border-[#6D28D9] text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            ✓
                          </span>
                          <span className="truncate">{cat.category_name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Gift Card Image Upload */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Gift Card Image (Optional)
                  </label>
                  
                  {vchImage ? (
                    <div className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-violet-100 bg-violet-50/10 shadow-sm animate-fadeIn">
                      <span className="text-[9px] font-bold text-[#8B5CF6] block uppercase tracking-wider">New Image Preview</span>
                      <img
                        src={URL.createObjectURL(vchImage)}
                        alt="Voucher Preview"
                        className="w-20 h-12 rounded-lg object-cover border border-slate-150 shadow-sm"
                      />
                    </div>
                  ) : (
                    selectedVoucher && selectedVoucher.giftcard_image && (
                      <div className="flex flex-col items-center gap-1.5 p-3 rounded-xl border border-slate-100 bg-[#F8FAFC] shadow-sm animate-fadeIn">
                        <span className="text-[9px] font-bold text-slate-400 block uppercase tracking-wider">Current Image</span>
                        <img
                          src={getLogoUrl(selectedVoucher.giftcard_image)}
                          alt="Current Voucher"
                          className="w-20 h-12 rounded-lg object-cover border border-slate-150 shadow-sm"
                        />
                      </div>
                    )
                  )}
                  
                  <label className="w-full py-4 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-[#8B5CF6] hover:bg-violet-50/20 border border-dashed border-slate-250 hover:border-[#8B5CF6]/50 bg-slate-50/50 rounded-xl cursor-pointer transition-all duration-200">
                    <PlusCircle className="w-5 h-5 text-slate-400" />
                    <span>{vchImage ? vchImage.name : 'Select Gift Card Image'}</span>
                    <span className="text-[9px] text-slate-400 font-normal">PNG, JPG or WEBP up to 20MB</span>
                    <input
                      type="file"
                      hidden
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file && file.size > 20 * 1024 * 1024) {
                          triggerToast('Image size exceeds 20MB limit. Please choose a smaller file.', 'error');
                          e.target.value = '';
                          return;
                        }
                        setVchImage(file);
                      }}
                    />
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={handleCancelVoucherForm}
                    className="px-5 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-xl transition-all shadow-md"
                  >
                    {voucherFormMode === 'add' ? 'Create Voucher' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* DIALOG 5: Bulk Import Vouchers from Excel / CSV for Selected Store */}
        {openVoucherImportDialog && (
          <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px] animate-fadeIn">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-lg overflow-hidden animate-slideUp flex flex-col max-h-[90vh]">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Import Gift Cards to {selectedStore?.name}
                    </h3>
                    <p className="text-[11px] text-slate-400 font-semibold">
                      Added without pictures — edit any voucher afterward to upload its picture.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetVoucherImportDialog}
                  disabled={isImportingVouchers}
                  className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleImportVouchersSubmit} className="flex flex-col overflow-hidden">
                <div className="p-6 space-y-4 overflow-y-auto">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Upload Voucher Sheet (.xlsx, .xls, .csv) *
                    </label>
                    <button
                      type="button"
                      onClick={downloadGiftCardSampleExcel}
                      disabled={isImportingVouchers}
                      className="text-[10px] font-bold text-primary hover:underline"
                    >
                      Download Sample .xlsx
                    </button>
                  </div>

                  <label className={`w-full py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold border-2 border-dashed rounded-xl transition-all ${
                    isImportingVouchers
                      ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                      : 'cursor-pointer border-slate-250 hover:border-primary/50 hover:bg-violet-50/20 bg-slate-50/60 text-slate-600'
                  }`}>
                    {voucherExcelFileName ? (
                      <FileText className="w-6 h-6 text-primary" />
                    ) : (
                      <Upload className="w-6 h-6 text-slate-400" />
                    )}
                    <span className="font-bold text-slate-700 text-center break-all">
                      {voucherExcelFileName || 'Click to choose Excel or CSV file'}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium text-center">
                      Columns: "Voucher SKU" and "Category ID". Duplicate SKUs are skipped automatically.
                    </span>
                    <input
                      type="file"
                      hidden
                      disabled={isImportingVouchers}
                      accept=".xlsx,.xls,.csv"
                      onChange={handleVoucherExcelChange}
                    />
                  </label>

                  {excelVouchers.length > 0 && (
                    <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                      <span className="font-bold text-slate-700">
                        {excelVouchers.length} {excelVouchers.length === 1 ? 'gift card' : 'gift cards'} found
                        {voucherAlreadyExistsCount > 0 && (
                          <span className="text-amber-600">
                            {' '}({voucherAlreadyExistsCount} already exist, {voucherNewCount} new)
                          </span>
                        )}
                      </span>
                      {!isImportingVouchers && (
                        <button
                          type="button"
                          onClick={() => {
                            setExcelVouchers([]);
                            setVoucherExcelFileName('');
                            setVoucherImportResults([]);
                            setVoucherImportSummary(null);
                          }}
                          className="text-red-500 font-bold hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}

                  {voucherImportResults.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                        <span>
                          {voucherImportSummary
                            ? `Completed: ${voucherImportSummary.success} added, ${voucherImportSummary.skipped} skipped, ${voucherImportSummary.failed} failed`
                            : `Adding ${voucherImportResults.filter((r) => r.status !== 'pending' && r.status !== 'adding').length} of ${voucherImportResults.length}...`}
                        </span>
                      </div>
                      <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                        {voucherImportResults.map((item) => (
                          <div
                            key={item.sku}
                            className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {item.status === 'adding' && (
                                <svg className="animate-spin h-3.5 w-3.5 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24">
                                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                                </svg>
                              )}
                              {item.status === 'success' && (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                              )}
                              {item.status === 'skipped' && (
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                              )}
                              {item.status === 'error' && (
                                <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                              )}
                              {item.status === 'pending' && (
                                <span className="w-2 h-2 rounded-full bg-slate-300 mx-0.5 flex-shrink-0" />
                              )}
                              <span className="font-mono font-bold text-slate-800 flex-shrink-0">
                                {item.sku}
                              </span>
                            </div>
                            <span
                              className={`truncate text-[11px] font-semibold ${
                                item.status === 'success'
                                  ? 'text-emerald-600'
                                  : item.status === 'skipped'
                                    ? 'text-amber-600'
                                    : item.status === 'error'
                                      ? 'text-red-600'
                                      : 'text-slate-400'
                              }`}
                              title={item.message}
                            >
                              {item.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={resetVoucherImportDialog}
                    disabled={isImportingVouchers}
                    className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-40"
                  >
                    {voucherImportSummary ? 'Close' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isImportingVouchers || excelVouchers.length === 0}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isImportingVouchers && (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )}
                    {isImportingVouchers
                      ? 'Adding Gift Cards...'
                      : excelVouchers.length > 0
                        ? `Import ${excelVouchers.length} Gift Cards`
                        : 'Import Gift Cards'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="w-full max-w-full box-border animate-fadeIn">
      {/* Header with Title & Add Button */}
      <div className="flex flex-wrap justify-between items-center gap-3 mb-8">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Stores
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportStores}
            className="flex items-center gap-2 border border-slate-200 hover:border-[#6D28D9] hover:bg-[#F5F3FF] hover:text-[#6D28D9] text-slate-600 px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
          >
            <Download className="w-4 h-4" />
            Export Stores
          </button>
          <button
            type="button"
            onClick={() => {
              setExcelStores([]);
              setExcelFileName('');
              setImportResults([]);
              setImportSummary(null);
              setOpenImportDialog(true);
            }}
            className="flex items-center gap-2 border border-primary/30 bg-primary/5 text-primary hover:bg-primary hover:text-white px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
          >
            <Upload className="w-4 h-4" />
            Import Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setGlobalGcRows([]);
              setGlobalGcFileName('');
              setGlobalGcResults([]);
              setGlobalGcSummary(null);
              setOpenGlobalGcImportDialog(true);
            }}
            className="flex items-center gap-2 border border-emerald-500/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
          >
            <Gift className="w-4 h-4" />
            Import Gift Cards
          </button>
          <button
            onClick={() => setOpenAddDialog(true)}
            className="flex items-center gap-2 text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] px-4 py-2.5 text-xs font-bold rounded-xl transition-all shadow-[0_4px_14px_rgba(109,40,217,0.25)]"
          >
            <Plus className="w-4 h-4" />
            Add Store
          </button>
        </div>
      </div>

      {/* Main card Stores directory */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        {/* Search & Filter Row */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-6 border-b border-slate-100 bg-white gap-4">
          <div className="relative w-full sm:w-80">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-slate-400" />
            </span>
            <input
              type="text"
              placeholder="Search store name or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-[#F1F5F9] focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none transition-all duration-200 text-slate-900 font-medium placeholder-slate-400"
            />
          </div>

          <div className="flex gap-3 w-full sm:w-auto">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full sm:w-44 px-3 py-2 text-xs rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white focus:border-primary outline-none transition-all text-slate-700 font-semibold"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive Only</option>
            </select>
          </div>
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto w-full">
          <table className="min-w-full text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-100">
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 pl-6">ID</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Store Name</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 text-center">Vouchers</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 text-center">Status</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 text-right pr-6">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStores.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Store className="w-10 h-10 text-slate-300 opacity-50" />
                      <span className="text-xs font-semibold text-slate-400">No stores found matching criteria.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredStores.map((store) => {
                  const isActive = store.status === 'Active';
                  return (
                    <tr
                      key={store.id}
                      className="hover:bg-violet-50/10 transition-colors"
                    >
                      <td className="px-6 py-4 pl-6 whitespace-nowrap">
                        <span className="text-xs font-extrabold text-slate-400">
                          {store.id}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          {store.image ? (
                            <img
                              src={getLogoUrl(store.image)}
                              alt={store.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-150 shadow-sm flex-shrink-0"
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-extrabold text-xs shadow-sm flex-shrink-0"
                              style={{ background: getAvatarGradient(store.name) }}
                            >
                              {getInitials(store.name)}
                            </div>
                          )}
                          <span className="text-xs font-bold text-slate-800">{store.name}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-center whitespace-nowrap">
                        <span className="text-xs font-bold text-slate-700">
                          {store.vouchersCount || 0} Vouchers
                        </span>
                      </td>
                      <td className="px-6 py-4 text-center whitespace-nowrap">
                        <span className={`text-xs font-bold ${
                          isActive ? 'text-emerald-600' : 'text-red-500'
                        }`}>
                          {store.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right pr-6 whitespace-nowrap">
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenViewDetails(store)}
                            title="View Store Details & Vouchers"
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-violet-50 text-[#8B5CF6] hover:bg-[#8B5CF6] hover:text-white transition-all duration-200"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(store)}
                            title="Edit Store Profile"
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-500 hover:text-white transition-all duration-200"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenAddVoucherDirectly(store)}
                            title="Add Voucher"
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white transition-all duration-200"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenDelete(store)}
                            title="Delete Store"
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-red-50 text-red-600 hover:bg-red-500 hover:text-white transition-all duration-200"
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

        {/* Mobile Card List View */}
        <div className="block md:hidden p-4 space-y-4 bg-slate-50/50">
          {filteredStores.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-center bg-white rounded-2xl border border-slate-200/60 shadow-sm">
              <Store className="w-10 h-10 text-slate-300 opacity-50" />
              <span className="text-xs font-semibold text-slate-400">No stores found matching criteria.</span>
            </div>
          ) : (
            filteredStores.map((store) => {
              const isActive = store.status === 'Active';
              return (
                <div key={store.id} className="bg-white rounded-2xl border border-slate-200/60 p-4 shadow-sm hover:shadow-md transition-all duration-200 space-y-4">
                  {/* Header: Logo, Name, ID, Status */}
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      {store.image ? (
                        <img
                          src={getLogoUrl(store.image)}
                          alt={store.name}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-150 shadow-sm flex-shrink-0"
                        />
                      ) : (
                        <div
                          className="w-12 h-12 rounded-xl flex items-center justify-center text-white font-extrabold text-sm shadow-sm flex-shrink-0"
                          style={{ background: getAvatarGradient(store.name) }}
                        >
                          {getInitials(store.name)}
                        </div>
                      )}
                      <div>
                        <h4 className="text-sm font-bold text-slate-800 leading-tight">{store.name}</h4>
                        <span className="text-[10px] font-extrabold text-slate-400 mt-0.5 block">{store.id}</span>
                      </div>
                    </div>
                    
                    <span className={`text-xs font-bold ${
                      isActive ? 'text-emerald-600' : 'text-red-500'
                    }`}>
                      {store.status}
                    </span>
                  </div>

                  {/* Vouchers Info */}
                  <div className="flex justify-between items-center bg-[#F8FAFC] rounded-xl p-3 border border-slate-100">
                    <span className="text-xs font-semibold text-slate-500">Vouchers</span>
                    <span className="text-xs font-bold text-slate-700">
                      {store.vouchersCount || 0} Vouchers
                    </span>
                  </div>

                  {/* Action Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100/60">
                    <button
                      onClick={() => handleOpenViewDetails(store)}
                      className="py-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-violet-50 text-[#8B5CF6] hover:bg-[#8B5CF6] hover:text-white transition-all duration-200 text-xs font-bold"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View Vouchers
                    </button>
                    <button
                      onClick={() => handleOpenEdit(store)}
                      className="py-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-blue-50 text-blue-600 hover:bg-blue-500 hover:text-white transition-all duration-200 text-xs font-bold"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit Profile
                    </button>
                    <button
                      onClick={() => handleOpenAddVoucherDirectly(store)}
                      className="py-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-500 hover:text-white transition-all duration-200 text-xs font-bold"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      Add Voucher
                    </button>
                    <button
                      onClick={() => handleOpenDelete(store)}
                      className="py-2.5 flex items-center justify-center gap-1.5 rounded-xl bg-red-50 text-red-600 hover:bg-red-500 hover:text-white transition-all duration-200 text-xs font-bold"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete Store
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* DIALOG 1: Add Store */}
      {openAddDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px]">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-md overflow-hidden animate-fadeIn relative">
            {/* Close Button */}
            <button
              onClick={() => {
                setStoreName('');
                setStoreLogo(null);
                setOpenAddDialog(false);
              }}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-all"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-3 bg-white">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shadow-sm">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Register Store</h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">Add a new store listing to the system.</p>
              </div>
            </div>

            <form onSubmit={handleAddSubmit}>
              <div className="p-6 space-y-5">
                {/* Store Name Input */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Store Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Myntra, Amazon"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-white hover:border-slate-350 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none transition-all text-slate-800 shadow-sm"
                  />
                </div>

                {/* Logo Upload Dropzone */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Store Logo *
                  </label>
                  <label className="w-full flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-[#8B5CF6]/50 bg-slate-50/40 hover:bg-violet-50/10 rounded-xl p-5 cursor-pointer transition-all duration-200">
                    <Upload className="w-5 h-5 text-slate-450 mb-1.5" />
                    <span className="text-xs font-semibold text-slate-700 truncate max-w-[250px]">
                      {storeLogo ? storeLogo.name : 'Choose Logo Image'}
                    </span>
                    <span className="text-[9px] text-slate-455 mt-1 font-semibold">PNG, JPG, SVG up to 20MB</span>
                    <input
                      type="file"
                      required
                      hidden
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file && file.size > 20 * 1024 * 1024) {
                          triggerToast('Image size exceeds 20MB limit. Please choose a smaller file.', 'error');
                          e.target.value = '';
                          return;
                        }
                        setStoreLogo(file);
                      }}
                    />
                  </label>
                </div>

                {/* Visibility Status */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Visibility Status *
                  </label>
                  <select
                    value={storeStatus}
                    onChange={(e) => setStoreStatus(e.target.value)}
                    className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-white hover:border-slate-350 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all"
                  >
                    <option value="Active">Active (Permitted)</option>
                    <option value="Inactive">Inactive (Suspended)</option>
                  </select>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="px-6 py-4 bg-slate-50/50 border-t border-slate-100 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setStoreName('');
                    setStoreLogo(null);
                    setOpenAddDialog(false);
                  }}
                  className="px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-all"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-xl transition-all shadow-md hover:shadow-lg active:scale-[0.98]"
                >
                  Register Store
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DIALOG 2: Edit Store Profile */}
      {openEditDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px]">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-xl overflow-hidden animate-fadeIn relative flex flex-col max-h-[90vh]">
            {/* Close Button */}
            <button
              onClick={() => setOpenEditDialog(false)}
              className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-lg transition-all"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-3 bg-white">
              <div className="w-10 h-10 rounded-xl bg-violet-100/60 text-[#8B5CF6] flex items-center justify-center shadow-sm">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">
                  Edit Store Profile
                </h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">Modify profiles and metadata details.</p>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto">
              <form onSubmit={handleEditSubmit} className="flex flex-col h-full justify-between">
                <div className="p-6 space-y-5">
                  

                  {/* Store Name Input */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Store Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Myntra, Amazon"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-white hover:border-slate-350 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none transition-all text-slate-800 shadow-sm"
                    />
                  </div>

                  {/* Upload new image & current thumbnail display */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Store Logo (Optional)
                    </label>
                    <div className="flex items-center gap-4">
                      {selectedStore?.image && (
                        <div className="relative group w-14 h-14 rounded-xl border border-slate-200 overflow-hidden bg-white shadow-sm flex-shrink-0">
                          <img
                            src={getLogoUrl(selectedStore.image)}
                            alt="Current Logo"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                            <span className="text-[8px] text-white font-extrabold">CURRENT</span>
                          </div>
                        </div>
                      )}
                      <label className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 hover:border-[#8B5CF6]/50 bg-slate-50/40 hover:bg-violet-50/10 rounded-xl p-4 cursor-pointer transition-all duration-200">
                        <Upload className="w-5 h-5 text-slate-450 mb-1.5" />
                        <span className="text-xs font-semibold text-slate-700 truncate max-w-[200px]">
                          {editLogo ? editLogo.name : 'Upload New Logo'}
                        </span>
                        <span className="text-[9px] text-slate-455 mt-1 font-semibold">PNG, JPG, SVG up to 20MB</span>
                        <input
                          type="file"
                          hidden
                          accept="image/*"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            if (file && file.size > 20 * 1024 * 1024) {
                              triggerToast('Image size exceeds 20MB limit. Please choose a smaller file.', 'error');
                              e.target.value = '';
                              return;
                            }
                            setEditLogo(file);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  {/* Visibility Status */}
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                      Visibility Status *
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className="w-full px-4 py-2.5 text-sm rounded-xl border border-slate-200 bg-white hover:border-slate-350 focus:border-[#8B5CF6] focus:ring-4 focus:ring-[#8B5CF6]/5 outline-none text-slate-700 font-semibold shadow-sm transition-all"
                    >
                      <option value="Active">Active </option>
                      <option value="Inactive">Inactive </option>
                    </select>
                  </div>
                </div>

                {/* Footer buttons */}
                <div className="px-6 py-4 bg-slate-50/50 border-t border-slate-100 flex justify-end gap-2.5 mt-auto">
                  <button
                    type="button"
                    onClick={() => setOpenEditDialog(false)}
                    className="px-4 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-all"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 text-xs font-bold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-xl transition-all shadow-md hover:shadow-lg active:scale-[0.98]"
                  >
                    Save Details
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 3: Delete Confirm Dialog */}
      {openDeleteDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-fadeIn">
            <div className="pt-6 px-6 pb-2">
              <h3 className="text-sm font-extrabold text-red-500 tracking-tight">Delete Store</h3>
            </div>
            <div className="px-6 pb-4">
              <p className="text-xs text-slate-650 leading-relaxed">
                Are you sure you want to delete store <strong>"{selectedStore?.name}"</strong>?
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => setOpenDeleteDialog(false)}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDeleteConfirm}
                className="px-4 py-2 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors shadow-md"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG 4: Bulk Import Stores from Excel / CSV */}
      {openImportDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px] animate-fadeIn">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-lg overflow-hidden animate-slideUp flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                  <Upload className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Import Stores from Excel</h3>
                  <p className="text-[11px] text-slate-400 font-semibold">
                    Stores are created without logos — edit any store afterward to upload its picture.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetImportDialog}
                disabled={isImporting}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleImportStoresSubmit} className="flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Upload Store Sheet (.xlsx, .xls, .csv) *
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadSampleStoreExcel}
                    disabled={isImporting}
                    className="text-[10px] font-bold text-primary hover:underline"
                  >
                    Download Sample .xlsx
                  </button>
                </div>

                <label className={`w-full py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold border-2 border-dashed rounded-xl transition-all ${
                  isImporting
                    ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                    : 'cursor-pointer border-slate-250 hover:border-primary/50 hover:bg-violet-50/20 bg-slate-50/60 text-slate-600'
                }`}>
                  {excelFileName ? (
                    <FileText className="w-6 h-6 text-primary" />
                  ) : (
                    <Upload className="w-6 h-6 text-slate-400" />
                  )}
                  <span className="font-bold text-slate-700 text-center break-all">
                    {excelFileName || 'Click to choose Excel or CSV file'}
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium text-center">
                    Put store names in a "Store Name" column (or Column A). Optional "Status" column (Active / Inactive).
                  </span>
                  <input
                    type="file"
                    hidden
                    disabled={isImporting}
                    accept=".xlsx,.xls,.csv"
                    onChange={handleStoreExcelChange}
                  />
                </label>

                {excelStores.length > 0 && (
                  <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                    <span className="font-bold text-slate-700">
                      {excelStores.length} {excelStores.length === 1 ? 'store' : 'stores'} found
                      {alreadyExistsPreviewCount > 0 && (
                        <span className="text-amber-600">
                          {' '}({alreadyExistsPreviewCount} already exist, {newStoresPreviewCount} new)
                        </span>
                      )}
                    </span>
                    {!isImporting && (
                      <button
                        type="button"
                        onClick={() => {
                          setExcelStores([]);
                          setExcelFileName('');
                          setImportResults([]);
                          setImportSummary(null);
                        }}
                        className="text-red-500 font-bold hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                )}

                {importResults.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>
                        {importSummary
                          ? `Completed: ${importSummary.success} added, ${importSummary.skipped} skipped, ${importSummary.failed} failed`
                          : `Adding ${importResults.filter((r) => r.status !== 'pending' && r.status !== 'adding').length} of ${importResults.length}...`}
                      </span>
                    </div>
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                      {importResults.map((item) => (
                        <div
                          key={item.name}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.status === 'adding' && (
                              <svg className="animate-spin h-3.5 w-3.5 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                              </svg>
                            )}
                            {item.status === 'success' && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                            )}
                            {item.status === 'skipped' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                            )}
                            {item.status === 'error' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                            )}
                            {item.status === 'pending' && (
                              <span className="w-2 h-2 rounded-full bg-slate-300 mx-0.5 flex-shrink-0" />
                            )}
                            <span className="font-bold text-slate-800 truncate">
                              {item.name}
                            </span>
                          </div>
                          <span
                            className={`truncate text-[11px] font-semibold flex-shrink-0 ${
                              item.status === 'success'
                                ? 'text-emerald-600'
                                : item.status === 'skipped'
                                  ? 'text-amber-600'
                                  : item.status === 'error'
                                    ? 'text-red-600'
                                    : 'text-slate-400'
                            }`}
                            title={item.message}
                          >
                            {item.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetImportDialog}
                  disabled={isImporting}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-40"
                >
                  {importSummary ? 'Close' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={isImporting || excelStores.length === 0}
                  className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isImporting && (
                    <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                  )}
                  {isImporting
                    ? 'Adding Stores...'
                    : excelStores.length > 0
                      ? `Import ${excelStores.length} Stores`
                      : 'Import Stores'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DIALOG 6: Bulk Import Gift Cards (Store ID + SKU + Category ID) */}
      {openGlobalGcImportDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px] animate-fadeIn">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xl w-full max-w-lg overflow-hidden animate-slideUp flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Gift className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900">Import Gift Cards from Excel</h3>
                  <p className="text-[11px] text-slate-400 font-semibold">
                    Upload a sheet with Store ID, SKU, and Category ID columns.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetGlobalGcImportDialog}
                disabled={isImportingGlobalGc}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGlobalGcImportSubmit} className="flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                {!globalGcSummary && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Upload Gift Card Sheet (.xlsx, .xls, .csv) *
                      </label>
                      <button
                        type="button"
                        onClick={downloadFullGiftCardSampleExcel}
                        disabled={isImportingGlobalGc}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        Download Sample .xlsx
                      </button>
                    </div>

                    <label className={`w-full py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold border-2 border-dashed rounded-xl transition-all ${
                      isImportingGlobalGc
                        ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                        : 'cursor-pointer border-slate-250 hover:border-primary/50 hover:bg-violet-50/20 bg-slate-50/60 text-slate-600'
                    }`}>
                      {globalGcFileName ? (
                        <FileText className="w-6 h-6 text-primary" />
                      ) : (
                        <Upload className="w-6 h-6 text-slate-400" />
                      )}
                      <span className="font-bold text-slate-700 text-center break-all">
                        {globalGcFileName || 'Click to choose Excel or CSV file'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium text-center">
                        Required columns: "Store ID", "SKU", and "Category ID". Duplicate SKUs are skipped automatically.
                      </span>
                      <input
                        type="file"
                        hidden
                        disabled={isImportingGlobalGc}
                        accept=".xlsx,.xls,.csv"
                        onChange={handleGlobalGcExcelChange}
                      />
                    </label>

                    {globalGcRows.length > 0 && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                        <span className="font-bold text-slate-700">
                          {globalGcRows.length} {globalGcRows.length === 1 ? 'gift card' : 'gift cards'} found
                        </span>
                        {!isImportingGlobalGc && (
                          <button
                            type="button"
                            onClick={() => {
                              setGlobalGcRows([]);
                              setGlobalGcFileName('');
                              setGlobalGcResults([]);
                              setGlobalGcSummary(null);
                            }}
                            className="text-red-500 font-bold hover:underline"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {globalGcSummary && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200/70 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                          Added
                        </span>
                        <span className="text-lg font-extrabold text-emerald-600">
                          {globalGcSummary.success}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/70 text-center">
                        <span className="text-[10px] font-bold text-amber-700 uppercase block">
                          Already Exists
                        </span>
                        <span className="text-lg font-extrabold text-amber-600">
                          {globalGcSummary.skipped}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200/70 text-center">
                        <span className="text-[10px] font-bold text-red-700 uppercase block">
                          Invalid / Failed
                        </span>
                        <span className="text-lg font-extrabold text-red-600">
                          {globalGcSummary.failed}
                        </span>
                      </div>
                    </div>

                    {globalGcSummary.failed > 0 && (
                      <div className="p-3 rounded-xl bg-red-50/70 border border-red-200 space-y-1.5">
                        <span className="text-[11px] font-extrabold text-red-700 block">
                          Invalid / Failed SKUs ({globalGcSummary.failed}):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {globalGcResults
                            .filter((r) => r.status === 'error')
                            .map((r) => (
                              <span
                                key={`global-gc-invalid-${r.sku}`}
                                title={r.message}
                                className="px-2 py-0.5 rounded-md bg-white border border-red-200 font-mono text-[11px] font-bold text-red-600"
                              >
                                {r.sku}
                              </span>
                            ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {globalGcResults.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>
                        {globalGcSummary
                          ? `Completed: ${globalGcSummary.success} added, ${globalGcSummary.skipped} skipped, ${globalGcSummary.failed} failed`
                          : `Adding ${globalGcResults.filter((r) => r.status !== 'pending' && r.status !== 'adding').length} of ${globalGcResults.length}...`}
                      </span>
                    </div>
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                      {globalGcResults.map((item) => (
                        <div
                          key={item.sku}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.status === 'adding' && (
                              <svg className="animate-spin h-3.5 w-3.5 text-primary flex-shrink-0" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                              </svg>
                            )}
                            {item.status === 'success' && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                            )}
                            {item.status === 'skipped' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                            )}
                            {item.status === 'error' && (
                              <AlertTriangle className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />
                            )}
                            {item.status === 'pending' && (
                              <span className="w-2 h-2 rounded-full bg-slate-300 mx-0.5 flex-shrink-0" />
                            )}
                            <span className="font-mono font-bold text-slate-800 flex-shrink-0">
                              {item.sku}
                            </span>
                            <span className="text-[10px] text-slate-400 font-semibold flex-shrink-0">
                              (S:{item.storeId} · C:{item.categoryId})
                            </span>
                          </div>
                          <span
                            className={`truncate text-[11px] font-semibold ${
                              item.status === 'success'
                                ? 'text-emerald-600'
                                : item.status === 'skipped'
                                  ? 'text-amber-600'
                                  : item.status === 'error'
                                    ? 'text-red-600'
                                    : 'text-slate-400'
                            }`}
                            title={item.message}
                          >
                            {item.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
                {globalGcSummary && (
                  <button
                    type="button"
                    onClick={handleDownloadGlobalGcReport}
                    className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetGlobalGcImportDialog}
                  disabled={isImportingGlobalGc}
                  className="px-5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-40"
                >
                  {globalGcSummary ? 'Close' : 'Cancel'}
                </button>
                {!globalGcSummary && (
                  <button
                    type="submit"
                    disabled={isImportingGlobalGc || globalGcRows.length === 0}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isImportingGlobalGc && (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )}
                    {isImportingGlobalGc
                      ? 'Adding Gift Cards...'
                      : globalGcRows.length > 0
                        ? `Import ${globalGcRows.length} Gift Cards`
                        : 'Import Gift Cards'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default StoresView;
