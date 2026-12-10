import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { storeService, categoryService } from '../services/adminService';
import PaginationControls from './PaginationControls';
import {
  extractGiftCardsFromWorkbook,
  downloadFullGiftCardSampleExcel
} from '../utils/giftCardExcel';
import {
  RefreshCw,
  Search,
  Gift,
  ChevronRight,
  Wifi,
  Cpu,
  X,
  CheckCircle2,
  AlertTriangle,
  Upload,
  FileText,
  Download
} from 'lucide-react';

const SKU_HEADER_NAMES = new Set(['sku', 'sku code', 'sku_code', 'skus', 'product sku', 'product_sku']);

/**
 * Deduplicate an array of SKU strings case-insensitively while preserving order.
 */
const dedupeSkus = (rawList) => {
  const seen = new Set();
  const unique = [];
  for (const raw of rawList) {
    const sku = String(raw || '').trim();
    if (!sku) continue;
    const key = sku.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(sku);
    }
  }
  return unique;
};

/**
 * Extract SKU codes from an uploaded Excel/CSV workbook.
 * Supports a column titled "SKU" / "SKU Code" or plain values in the first column.
 */
const extractSkusFromWorkbook = (workbook) => {
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!rows || rows.length === 0) return [];

  const headerRow = rows[0].map((cell) => String(cell || '').trim().toLowerCase());
  const skuColIdx = headerRow.findIndex((h) => SKU_HEADER_NAMES.has(h));

  if (skuColIdx !== -1) {
    return dedupeSkus(rows.slice(1).map((row) => row[skuColIdx]));
  }

  // Fallback: read first non-empty column values (skipping row 0 if it looks like a header)
  const firstColValues = rows.map((row) => row[0]);
  if (firstColValues.length > 0 && SKU_HEADER_NAMES.has(String(firstColValues[0] || '').trim().toLowerCase())) {
    return dedupeSkus(firstColValues.slice(1));
  }
  return dedupeSkus(firstColValues);
};

const WoohooSyncView = ({ systemStatus, onSyncWoohoo, triggerToast }) => {
  const [syncedProducts, setSyncedProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);

  // Sync Dialog state
  const [openSyncDialog, setOpenSyncDialog] = useState(false);
  const [syncMode, setSyncMode] = useState('single'); // 'single' | 'excel'
  const [skuInput, setSkuInput] = useState('');
  const [excelSkus, setExcelSkus] = useState([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [providerSelect, setProviderSelect] = useState('1'); // '1' = Woohoo, '2' = Woohoo 2
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncResults, setSyncResults] = useState([]);
  const [syncSummary, setSyncSummary] = useState(null);

  // Import Gift Cards (Store ID + Category ID + SKU) Dialog state
  const [openGiftCardImportDialog, setOpenGiftCardImportDialog] = useState(false);
  const [gcStoresList, setGcStoresList] = useState([]);
  const [gcCategoriesList, setGcCategoriesList] = useState([]);
  const [gcExistingSkus, setGcExistingSkus] = useState(new Set());
  const [gcExcelRows, setGcExcelRows] = useState([]);
  const [gcExcelFileName, setGcExcelFileName] = useState('');
  const [isImportingGiftCards, setIsImportingGiftCards] = useState(false);
  const [gcImportResults, setGcImportResults] = useState([]);
  const [gcImportSummary, setGcImportSummary] = useState(null);

  // Search query
  const [searchQuery, setSearchQuery] = useState('');

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  const loadData = async () => {
    setLoadingProducts(true);
    try {
      const response = await storeService.getSyncedProducts();
      if (response && response.success && response.result && response.result.data) {
        setSyncedProducts(response.result.data);
      }
    } catch (error) {
      console.error('Failed to load synced products:', error);
      triggerToast(`Failed to load synced products catalog${error?.message ? `: ${error.message}` : ''}`, 'error');
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const regenerateProviderToken = async (provider, tokenKey) => {
    if (provider === 2) {
      const codeRes = await storeService.generateWoohoo2Code();
      if (!codeRes || !codeRes.success || !codeRes.result?.authorizationCode) {
        throw new Error(codeRes?.message || 'Failed to generate authorization code for Woohoo 2');
      }
      const tokenRes = await storeService.generateWoohoo2Token(codeRes.result.authorizationCode);
      if (!tokenRes || !tokenRes.success || !tokenRes.result?.token) {
        throw new Error(tokenRes?.message || 'Failed to exchange token for Woohoo 2');
      }
      localStorage.setItem(tokenKey, tokenRes.result.token);
      return tokenRes.result.token;
    }

    const codeRes = await storeService.generateWoohooCode();
    if (!codeRes || !codeRes.success || !codeRes.result?.authorizationCode) {
      throw new Error(codeRes?.message || 'Failed to generate authorization code for Woohoo 1');
    }
    const tokenRes = await storeService.generateWoohooToken(codeRes.result.authorizationCode);
    if (!tokenRes || !tokenRes.success || !tokenRes.result?.token) {
      throw new Error(tokenRes?.message || 'Failed to exchange token for Woohoo 1');
    }
    localStorage.setItem(tokenKey, tokenRes.result.token);
    return tokenRes.result.token;
  };

  const syncSingleSkuWithToken = async (sku, provider, tokenKey, currentToken) => {
    let activeToken = currentToken;
    const callApi = (tok) =>
      provider === 2
        ? storeService.getWoohoo2ProductBySku(sku, tok)
        : storeService.getWoohooProductBySku(sku, tok);

    if (activeToken) {
      try {
        const productData = await callApi(activeToken);
        return { productData, token: activeToken };
      } catch (err) {
        const isTokenRejected =
          err.status === 401 ||
          (err.data && err.data.message && err.data.message.includes('token_rejected')) ||
          (err.message && err.message.includes('token_rejected'));

        if (!isTokenRejected) {
          throw err;
        }
        console.warn(`Woohoo ${provider} bearer token rejected/expired. Regenerating...`);
      }
    }

    activeToken = await regenerateProviderToken(provider, tokenKey);
    const productData = await callApi(activeToken);
    return { productData, token: activeToken };
  };

  const resetSyncDialog = () => {
    setSkuInput('');
    setExcelSkus([]);
    setExcelFileName('');
    setSyncResults([]);
    setSyncSummary(null);
    setOpenSyncDialog(false);
  };

  const handleExcelFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const extracted = extractSkusFromWorkbook(workbook);

      if (extracted.length === 0) {
        triggerToast('No SKUs found in the uploaded sheet. Put SKUs in column A or under a "SKU" header.', 'warning');
        setExcelSkus([]);
        setExcelFileName('');
        e.target.value = '';
        return;
      }

      setExcelSkus(extracted);
      setExcelFileName(file.name);
      setSyncResults([]);
      setSyncSummary(null);
    } catch (err) {
      console.error('Failed to read Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setExcelSkus([]);
      setExcelFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportSkus = () => {
    const rows = [
      ['SKU', 'Product Name'],
      ...(syncedProducts.length > 0
        ? syncedProducts.map((p) => [p.sku || '', p.name || ''])
        : [['EGCGBAB001', 'Example Gift Card']])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'SKUs');
    XLSX.writeFile(workbook, 'woohoo_skus.xlsx');
    triggerToast(
      syncedProducts.length > 0
        ? `Exported ${syncedProducts.length} SKUs to woohoo_skus.xlsx`
        : 'Exported sample SKU sheet (woohoo_skus.xlsx)',
      'success'
    );
  };

  const openSyncModal = (mode) => {
    setSyncMode(mode);
    setSyncResults([]);
    setSyncSummary(null);
    setExcelSkus([]);
    setExcelFileName('');
    setOpenSyncDialog(true);
  };

  const openGiftCardImportModal = async () => {
    setGcExcelRows([]);
    setGcExcelFileName('');
    setGcImportResults([]);
    setGcImportSummary(null);
    setOpenGiftCardImportDialog(true);

    try {
      const [storesRes, catsRes, gcRes] = await Promise.all([
        storeService.getStores(1, 1000).catch(() => null),
        categoryService.getCategories().catch(() => null),
        storeService.getGiftCards().catch(() => null)
      ]);
      if (storesRes && storesRes.success && storesRes.result?.data) {
        setGcStoresList(storesRes.result.data);
      }
      if (catsRes && catsRes.success && catsRes.result?.data) {
        setGcCategoriesList(catsRes.result.data);
      }
      if (gcRes && gcRes.success && gcRes.result?.data) {
        const list = Array.isArray(gcRes.result.data)
          ? gcRes.result.data
          : (gcRes.result.data.giftCards || []);
        setGcExistingSkus(new Set(list.map((g) => g.sku?.trim().toLowerCase()).filter(Boolean)));
      }
    } catch (err) {
      console.error('Failed to preload stores/categories for gift card import:', err);
    }
  };

  const resetGiftCardImportDialog = () => {
    setGcExcelRows([]);
    setGcExcelFileName('');
    setGcImportResults([]);
    setGcImportSummary(null);
    setOpenGiftCardImportDialog(false);
  };

  const handleGiftCardExcelChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const extracted = extractGiftCardsFromWorkbook(workbook, gcCategoriesList, gcStoresList);

      if (extracted.length === 0) {
        triggerToast('No rows found. Include "Store ID", "Category ID", and "SKU" columns.', 'warning');
        setGcExcelRows([]);
        setGcExcelFileName('');
        e.target.value = '';
        return;
      }

      setGcExcelRows(extracted);
      setGcExcelFileName(file.name);
      setGcImportResults([]);
      setGcImportSummary(null);
    } catch (err) {
      console.error('Failed to read gift card Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setGcExcelRows([]);
      setGcExcelFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleGiftCardImportSubmit = async (e) => {
    e.preventDefault();
    if (gcExcelRows.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    const existingSkuSet = new Set(gcExistingSkus);
    setGcImportResults(
      gcExcelRows.map((item) => ({
        sku: item.sku,
        storeId: item.storeId || item.rawStore || '-',
        categoryId: item.categoryId || item.rawCategory || '-',
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setGcImportSummary(null);
    setIsImportingGiftCards(true);

    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < gcExcelRows.length; i++) {
        const item = gcExcelRows[i];

        if (existingSkuSet.has(item.sku.toLowerCase())) {
          skippedCount++;
          setGcImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
            )
          );
          continue;
        }

        if (!item.storeId) {
          failedCount++;
          setGcImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'error', message: `Invalid Store ID (${item.rawStore || 'empty'})` }
                : row
            )
          );
          continue;
        }

        if (!item.categoryId) {
          failedCount++;
          setGcImportResults((prev) =>
            prev.map((row, idx) =>
              idx === i
                ? { ...row, status: 'error', message: `Invalid Category ID (${item.rawCategory || 'empty'})` }
                : row
            )
          );
          continue;
        }

        setGcImportResults((prev) =>
          prev.map((row, idx) =>
            idx === i ? { ...row, status: 'adding', message: 'Adding...' } : row
          )
        );

        try {
          const response = await storeService.addVoucher(item.storeId, item.sku, item.categoryId, null);
          if (response && response.success) {
            existingSkuSet.add(item.sku.toLowerCase());
            successCount++;
            setGcImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'success', message: 'Added (edit in Gift Cards to add picture)' } : row
              )
            );
          } else {
            const msg = response?.errors?.[0]?.message || response?.message || 'Failed to add gift card';
            if (msg.toLowerCase().includes('unique')) {
              skippedCount++;
              setGcImportResults((prev) =>
                prev.map((row, idx) =>
                  idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
                )
              );
            } else {
              failedCount++;
              setGcImportResults((prev) =>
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
            setGcImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'skipped', message: 'Already exists' } : row
              )
            );
          } else {
            failedCount++;
            setGcImportResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        }
      }

      setGcExistingSkus(existingSkuSet);
      setGcImportSummary({
        total: gcExcelRows.length,
        success: successCount,
        skipped: skippedCount,
        failed: failedCount
      });

      const toastType = failedCount > 0 && successCount === 0 ? 'error' : 'success';
      triggerToast(
        `Gift card import finished: ${successCount} added, ${skippedCount} skipped, ${failedCount} failed`,
        toastType
      );
    } finally {
      setIsImportingGiftCards(false);
    }
  };

  const handleDownloadGiftCardImportReport = () => {
    if (!gcImportSummary) return;

    const statusLabels = {
      success: 'Added',
      skipped: 'Already Exists',
      error: 'Invalid / Failed'
    };

    const workbook = XLSX.utils.book_new();
    const summaryRows = [
      ['Metric', 'Count'],
      ['Total Processed', gcImportSummary.total],
      ['Added', gcImportSummary.success],
      ['Already Exists', gcImportSummary.skipped],
      ['Invalid / Failed', gcImportSummary.failed],
      ['Generated At', new Date().toLocaleString('en-IN')]
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

    const invalidRows = gcImportResults
      .filter((r) => r.status === 'error')
      .map((r) => [r.storeId, r.categoryId, r.sku, r.message || 'Invalid / Failed']);
    if (invalidRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet([['Store ID', 'Category ID', 'SKU', 'Reason'], ...invalidRows]),
        'Invalid SKUs'
      );
    }

    const detailRows = gcImportResults.map((r) => [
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

  const handleDownloadSyncReport = () => {
    if (!syncSummary) return;

    const statusLabels = {
      success: 'Added',
      skipped: 'Already Synced',
      error: 'Invalid / Failed'
    };

    const workbook = XLSX.utils.book_new();

    const summaryRows = [
      ['Metric', 'Count'],
      ['Total Processed', syncSummary.total],
      ['Added', syncSummary.success],
      ['Already Synced', syncSummary.skipped],
      ['Invalid / Failed SKUs', syncSummary.failed],
      ['Generated At', new Date().toLocaleString('en-IN')]
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(summaryRows), 'Summary');

    const invalidRows = syncResults
      .filter((r) => r.status === 'error')
      .map((r) => [r.sku, r.message || 'Invalid / Failed']);
    if (invalidRows.length > 0) {
      XLSX.utils.book_append_sheet(
        workbook,
        XLSX.utils.aoa_to_sheet([['Invalid SKU', 'Reason'], ...invalidRows]),
        'Invalid SKUs'
      );
    }

    const detailRows = syncResults.map((r) => [
      r.sku,
      statusLabels[r.status] || r.status,
      r.message || ''
    ]);
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet([['SKU', 'Status', 'Details'], ...detailRows]),
      'All Results'
    );

    XLSX.writeFile(workbook, 'woohoo_sync_report.xlsx');
    triggerToast('Sync report downloaded (woohoo_sync_report.xlsx)', 'success');
  };

  const handleDownloadSampleExcel = () => {
    const sampleRows = [
      ['SKU'],
      ['EGCGBAB001'],
      ['EGCGBASS001'],
      ['EGCGBRNL022']
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'SKUs');
    XLSX.writeFile(workbook, 'woohoo_skus_sample.xlsx');
  };

  const handleSyncSubmit = async (e) => {
    e.preventDefault();
    const skus = syncMode === 'excel'
      ? excelSkus
      : dedupeSkus([skuInput]);

    if (skus.length === 0) {
      triggerToast(
        syncMode === 'excel'
          ? 'Please upload an Excel/CSV file containing at least one SKU'
          : 'Please enter a valid SKU',
        'warning'
      );
      return;
    }

    const existingSkuSet = new Set(
      syncedProducts.map((p) => p.sku?.toLowerCase()).filter(Boolean)
    );

    const initialResults = skus.map((sku) => ({
      sku,
      status: 'pending',
      message: 'Waiting...'
    }));
    setSyncResults(initialResults);
    setSyncSummary(null);
    setIsSyncing(true);

    const provider = Number(providerSelect);
    const tokenKey = provider === 2 ? 'woohoo2_bearer_token' : 'woohoo_bearer_token';
    let token = localStorage.getItem(tokenKey);

    let successCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < skus.length; i++) {
        const sku = skus[i];

        if (existingSkuSet.has(sku.toLowerCase())) {
          skippedCount++;
          setSyncResults((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? { ...item, status: 'skipped', message: 'Already synced' }
                : item
            )
          );
          continue;
        }

        setSyncResults((prev) =>
          prev.map((item, idx) =>
            idx === i
              ? { ...item, status: 'syncing', message: 'Syncing...' }
              : item
          )
        );

        try {
          const res = await syncSingleSkuWithToken(sku, provider, tokenKey, token);
          token = res.token;
          existingSkuSet.add(sku.toLowerCase());
          successCount++;

          const productName = res.productData?.result?.name || sku;
          setSyncResults((prev) =>
            prev.map((item, idx) =>
              idx === i
                ? { ...item, status: 'success', message: productName }
                : item
            )
          );
        } catch (err) {
          if (err.status === 409 || err.data?.alreadyExists) {
            existingSkuSet.add(sku.toLowerCase());
            skippedCount++;
            setSyncResults((prev) =>
              prev.map((item, idx) =>
                idx === i
                  ? { ...item, status: 'skipped', message: 'Already synced' }
                  : item
              )
            );
          } else {
            failedCount++;
            const errorMsg =
              err.data?.message || err.message || 'Failed to sync SKU';
            setSyncResults((prev) =>
              prev.map((item, idx) =>
                idx === i
                  ? { ...item, status: 'error', message: errorMsg }
                  : item
              )
            );
          }
        }
      }

      setSyncSummary({
        total: skus.length,
        success: successCount,
        skipped: skippedCount,
        failed: failedCount
      });

      if (successCount > 0) {
        onSyncWoohoo();
        await loadData();
      }

      if (skus.length === 1) {
        if (successCount === 1) {
          triggerToast(`Product "${skus[0]}" synced successfully!`, 'success');
          resetSyncDialog();
        } else if (skippedCount === 1) {
          triggerToast('SKU already added', 'error');
        } else {
          triggerToast(`Failed to sync "${skus[0]}"`, 'error');
        }
      } else {
        const toastType = failedCount > 0 && successCount === 0 ? 'error' : 'success';
        triggerToast(
          `Batch finished: ${successCount} synced, ${skippedCount} skipped, ${failedCount} failed`,
          toastType
        );
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const activeSkus = syncMode === 'excel' ? excelSkus : dedupeSkus([skuInput]);
  const existingSkuLookup = new Set(
    syncedProducts.map((p) => p.sku?.toLowerCase()).filter(Boolean)
  );
  const alreadySyncedPreviewCount = activeSkus.filter((s) =>
    existingSkuLookup.has(s.toLowerCase())
  ).length;
  const newSkusPreviewCount = activeSkus.length - alreadySyncedPreviewCount;

  const filteredProducts = syncedProducts.filter((p) => {
    const nameMatch = p.name?.toLowerCase().includes(searchQuery.toLowerCase());
    const skuMatch = p.sku?.toLowerCase().includes(searchQuery.toLowerCase());
    return nameMatch || skuMatch;
  });

  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedProducts = filteredProducts.slice(startIndex, startIndex + itemsPerPage);

  return (
    <div className="w-full max-w-full box-border animate-fadeIn">
      {/* Header section */}
      <div className="mb-8 flex justify-between items-center flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-1 mb-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Integrations
            </span>
            <ChevronRight className="w-3 h-3 text-slate-350" />
            <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
              Woohoo Api Bridge
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Woohoo Integration Sync
          </h2>
          <p className="text-xs text-slate-450 mt-1">
            Sync digital products from Woohoo by SKU and configure cashback store catalogs in the database.
          </p>
        </div>
        
        {systemStatus?.lastSync && (
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100/80 border border-slate-200/50 text-[10px] font-bold text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            Last Sync: {systemStatus.lastSync}
          </div>
        )}
      </div>

      {/* Sync Telemetry Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-6">
        {/* Synced Products Card */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex items-center justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1 h-full bg-gradient-to-b from-primary to-secondary" />
          <div>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
              Synced Products
            </span>
            <h3 className="text-xl font-extrabold text-slate-900 tracking-tight group-hover:text-primary transition-colors">
              {syncedProducts.length}
            </h3>
          </div>
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform duration-300">
            <Gift className="w-4 h-4 animate-pulse" />
          </div>
        </div>

        {/* API Status Card */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex items-center justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
          <div>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
              Woohoo API Status
            </span>
            <div className="flex items-center gap-1.5">
              <h3 className="text-xl font-extrabold text-emerald-600 tracking-tight">
                ONLINE
              </h3>
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-500 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform duration-300">
            <Wifi className="w-4 h-4" />
          </div>
        </div>

        {/* Environment Card */}
        <div className="bg-white border border-slate-200/80 rounded-xl p-4 flex items-center justify-between hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:-translate-y-0.5 transition-all duration-300 relative overflow-hidden group">
          <div className="absolute top-0 left-0 w-1 h-full bg-teal-500" />
          <div>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-0.5">
              Environment
            </span>
            <h3 className="text-lg font-extrabold text-teal-650 tracking-tight">
              SANDBOX / BETA
            </h3>
          </div>
          <div className="w-9 h-9 rounded-lg bg-teal-50 text-teal-650 flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform duration-300">
            <Cpu className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Synced Products Directory Section */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        {/* Table Title and Search Row */}
        <div className="p-6 border-b border-slate-100 bg-white flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="relative w-full md:w-80">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-slate-400" />
            </span>
            <input
              type="text"
              placeholder="Search synced gift cards..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-[#F1F5F9] focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none transition-all duration-200 text-slate-900 font-medium placeholder-slate-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleExportSkus}
              className="flex items-center justify-center gap-2 border border-slate-200 hover:border-[#6D28D9] hover:bg-[#F5F3FF] hover:text-[#6D28D9] text-slate-600 px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
            >
              <Download className="w-4 h-4" />
              Export SKUs
            </button>
            <button
              type="button"
              onClick={() => openSyncModal('excel')}
              className="flex items-center justify-center gap-2 border border-primary/30 bg-primary/5 text-primary hover:bg-primary hover:text-white px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
            >
              <Upload className="w-4 h-4" />
              Import Excel
            </button>
            <button
              type="button"
              onClick={openGiftCardImportModal}
              className="flex items-center justify-center gap-2 border border-emerald-500/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white px-4 py-2.5 text-xs font-bold rounded-xl transition-all"
            >
              <Gift className="w-4 h-4" />
              Import Gift Cards
            </button>
            <button
              type="button"
              onClick={() => openSyncModal('single')}
              className="flex items-center justify-center gap-2 text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] px-5 py-2.5 text-xs font-bold rounded-xl transition-all shadow-[0_4px_14px_rgba(109,40,217,0.25)] active:scale-95 duration-200"
            >
              <RefreshCw className="w-4 h-4" />
              Sync New Gift Card
            </button>
          </div>
        </div>

        {/* Synced Table */}
        <div className="overflow-x-auto w-full">
          <table className="min-w-full text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-100">
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5 pl-6">
                  Gift Card Name
                </th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5">
                  SKU Code
                </th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3.5 text-center pr-6">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingProducts ? (
                <tr>
                  <td colSpan={3} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <svg className="animate-spin h-8 w-8 text-primary" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                      <span className="text-xs font-semibold text-slate-400">Loading synced catalogs...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-20 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Gift className="w-10 h-10 text-slate-355 opacity-40 mb-1" />
                      <span className="text-xs font-bold text-slate-400">No synced gift card products found.</span>
                      <p className="text-[10px] text-slate-400 max-w-[240px] leading-relaxed">
                        Try searching with another query or sync a new SKU directly from the Woohoo network.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedProducts.map((product, idx) => (
                  <tr
                    key={product.sku || idx}
                    className="hover:bg-violet-50/10 transition-all duration-155 group"
                  >
                    <td className="px-6 py-4 pl-6 whitespace-nowrap">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-r from-primary/10 to-secondary/15 text-primary flex items-center justify-center shadow-sm group-hover:scale-105 transition-transform">
                          <Gift className="w-4 h-4 text-primary" />
                        </div>
                        <span className="text-xs font-extrabold text-slate-800 group-hover:text-primary transition-colors">
                          {product.name || 'Digital Gift Card'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span className="font-mono text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200/50">
                        {product.sku}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center pr-6 whitespace-nowrap">
                      <span className="inline-flex items-center px-3.5 py-1 rounded-full text-[10px] font-extrabold border bg-emerald-50 text-emerald-600 border-emerald-500/10">
                        Synced
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Row */}
        <PaginationControls
          totalItems={filteredProducts.length}
          currentPage={currentPage}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
          onItemsPerPageChange={(newLimit) => {
            setItemsPerPage(newLimit);
            setCurrentPage(1);
          }}
          onShowMore={() => {
            setItemsPerPage(currentPage * itemsPerPage + 20);
            setCurrentPage(1);
          }}
          itemLabel="listings"
        />
      </div>

      {/* Sync Dialog */}
      {openSyncDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px] animate-fadeIn">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-slideUp flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <h3 className="text-sm font-extrabold text-slate-900">Sync Gift Card Listings</h3>
              <button
                type="button"
                onClick={resetSyncDialog}
                disabled={isSyncing}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSyncSubmit} className="flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                {!syncSummary && (
                  <>
                    {/* Mode Toggle: Single SKU vs Excel Upload */}
                    <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200/70">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => {
                          setSyncMode('single');
                          setSyncResults([]);
                          setSyncSummary(null);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                          syncMode === 'single'
                            ? 'bg-white text-primary shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        Single SKU
                      </button>
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => {
                          setSyncMode('excel');
                          setSyncResults([]);
                          setSyncSummary(null);
                        }}
                        className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                          syncMode === 'excel'
                            ? 'bg-white text-primary shadow-sm'
                            : 'text-slate-500 hover:text-slate-800'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload Excel / CSV
                      </button>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        API Provider *
                      </label>
                      <select
                        disabled={isSyncing}
                        value={providerSelect}
                        onChange={(e) => setProviderSelect(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none transition-all duration-200 text-slate-800"
                      >
                        <option value="1">Woohoo 1</option>
                        <option value="2">Woohoo 2</option>
                      </select>
                    </div>

                    {syncMode === 'single' ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            Woohoo SKU Code *
                          </label>
                          {alreadySyncedPreviewCount > 0 && (
                            <span className="text-[10px] font-bold text-amber-600">
                              Already synced
                            </span>
                          )}
                        </div>
                        <input
                          type="text"
                          required
                          disabled={isSyncing}
                          placeholder="e.g. EGCGBAB001"
                          value={skuInput}
                          onChange={(e) => {
                            setSkuInput(e.target.value);
                            if (syncResults.length > 0) {
                              setSyncResults([]);
                              setSyncSummary(null);
                            }
                          }}
                          className="w-full px-3.5 py-2 text-sm font-mono rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none transition-all duration-200 text-slate-800"
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                            Upload SKU Sheet (.xlsx, .xls, .csv) *
                          </label>
                          <button
                            type="button"
                            onClick={handleDownloadSampleExcel}
                            disabled={isSyncing}
                            className="text-[10px] font-bold text-primary hover:underline"
                          >
                            Download Sample .xlsx
                          </button>
                        </div>

                        <label className={`w-full py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold border-2 border-dashed rounded-xl transition-all ${
                          isSyncing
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
                            Put all SKUs in a column titled "SKU" (or Column A). Duplicate SKUs are skipped automatically.
                          </span>
                          <input
                            type="file"
                            hidden
                            disabled={isSyncing}
                            accept=".xlsx,.xls,.csv"
                            onChange={handleExcelFileChange}
                          />
                        </label>

                        {excelSkus.length > 0 && (
                          <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                            <span className="font-bold text-slate-700">
                              {excelSkus.length} {excelSkus.length === 1 ? 'SKU' : 'SKUs'} found
                              {alreadySyncedPreviewCount > 0 && (
                                <span className="text-amber-600">
                                  {' '}({alreadySyncedPreviewCount} already synced, {newSkusPreviewCount} new)
                                </span>
                              )}
                            </span>
                            {!isSyncing && (
                              <button
                                type="button"
                                onClick={() => {
                                  setExcelSkus([]);
                                  setExcelFileName('');
                                  setSyncResults([]);
                                  setSyncSummary(null);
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
                  </>
                )}

                {syncSummary && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200/70 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                          Added
                        </span>
                        <span className="text-lg font-extrabold text-emerald-600">
                          {syncSummary.success}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/70 text-center">
                        <span className="text-[10px] font-bold text-amber-700 uppercase block">
                          Already Synced
                        </span>
                        <span className="text-lg font-extrabold text-amber-600">
                          {syncSummary.skipped}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200/70 text-center">
                        <span className="text-[10px] font-bold text-red-700 uppercase block">
                          Invalid SKUs
                        </span>
                        <span className="text-lg font-extrabold text-red-600">
                          {syncSummary.failed}
                        </span>
                      </div>
                    </div>

                    {syncSummary.failed > 0 && (
                      <div className="p-3 rounded-xl bg-red-50/70 border border-red-200 space-y-1.5">
                        <span className="text-[11px] font-extrabold text-red-700 block">
                          Invalid / Failed SKUs ({syncSummary.failed}):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {syncResults
                            .filter((r) => r.status === 'error')
                            .map((r) => (
                              <span
                                key={`invalid-${r.sku}`}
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

                {syncResults.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>
                        {syncSummary
                          ? `Completed: ${syncSummary.success} synced, ${syncSummary.skipped} skipped, ${syncSummary.failed} failed`
                          : `Syncing ${syncResults.filter((r) => r.status !== 'pending' && r.status !== 'syncing').length} of ${syncResults.length}...`}
                      </span>
                    </div>
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                      {syncResults.map((item) => (
                        <div
                          key={item.sku}
                          className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.status === 'syncing' && (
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
                {syncSummary && (
                  <button
                    type="button"
                    onClick={handleDownloadSyncReport}
                    className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetSyncDialog}
                  disabled={isSyncing}
                  className="px-5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-40"
                >
                  {syncSummary ? 'Close' : 'Cancel'}
                </button>
                {!syncSummary && (
                  <button
                    type="submit"
                    disabled={isSyncing || activeSkus.length === 0}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isSyncing && (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )}
                    {isSyncing
                      ? 'Syncing...'
                      : activeSkus.length > 1
                        ? `Sync ${activeSkus.length} SKUs`
                        : 'Sync'}
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Gift Cards (Store ID + Category ID + SKU) Dialog */}
      {openGiftCardImportDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[4px] animate-fadeIn">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-slideUp flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-white">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Import Gift Cards from Excel</h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5">
                  Upload a sheet with Store ID, Category ID, and SKU columns.
                </p>
              </div>
              <button
                type="button"
                onClick={resetGiftCardImportDialog}
                disabled={isImportingGiftCards}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleGiftCardImportSubmit} className="flex flex-col overflow-hidden">
              <div className="p-6 space-y-4 overflow-y-auto">
                {!gcImportSummary && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Upload Gift Card Sheet (.xlsx, .xls, .csv) *
                      </label>
                      <button
                        type="button"
                        onClick={downloadFullGiftCardSampleExcel}
                        disabled={isImportingGiftCards}
                        className="text-[10px] font-bold text-primary hover:underline"
                      >
                        Download Sample .xlsx
                      </button>
                    </div>

                    <label className={`w-full py-5 px-4 flex flex-col items-center justify-center gap-1.5 text-xs font-semibold border-2 border-dashed rounded-xl transition-all ${
                      isImportingGiftCards
                        ? 'opacity-50 cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                        : 'cursor-pointer border-slate-250 hover:border-primary/50 hover:bg-violet-50/20 bg-slate-50/60 text-slate-600'
                    }`}>
                      {gcExcelFileName ? (
                        <FileText className="w-6 h-6 text-primary" />
                      ) : (
                        <Upload className="w-6 h-6 text-slate-400" />
                      )}
                      <span className="font-bold text-slate-700 text-center break-all">
                        {gcExcelFileName || 'Click to choose Excel or CSV file'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium text-center">
                        Required columns: "Store ID", "Category ID", and "SKU". Duplicate SKUs are skipped automatically.
                      </span>
                      <input
                        type="file"
                        hidden
                        disabled={isImportingGiftCards}
                        accept=".xlsx,.xls,.csv"
                        onChange={handleGiftCardExcelChange}
                      />
                    </label>

                    {gcExcelRows.length > 0 && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                        <span className="font-bold text-slate-700">
                          {gcExcelRows.length} {gcExcelRows.length === 1 ? 'gift card' : 'gift cards'} found
                        </span>
                        {!isImportingGiftCards && (
                          <button
                            type="button"
                            onClick={() => {
                              setGcExcelRows([]);
                              setGcExcelFileName('');
                              setGcImportResults([]);
                              setGcImportSummary(null);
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

                {gcImportSummary && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200/70 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                          Added
                        </span>
                        <span className="text-lg font-extrabold text-emerald-600">
                          {gcImportSummary.success}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/70 text-center">
                        <span className="text-[10px] font-bold text-amber-700 uppercase block">
                          Already Exists
                        </span>
                        <span className="text-lg font-extrabold text-amber-600">
                          {gcImportSummary.skipped}
                        </span>
                      </div>
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200/70 text-center">
                        <span className="text-[10px] font-bold text-red-700 uppercase block">
                          Invalid / Failed
                        </span>
                        <span className="text-lg font-extrabold text-red-600">
                          {gcImportSummary.failed}
                        </span>
                      </div>
                    </div>

                    {gcImportSummary.failed > 0 && (
                      <div className="p-3 rounded-xl bg-red-50/70 border border-red-200 space-y-1.5">
                        <span className="text-[11px] font-extrabold text-red-700 block">
                          Invalid / Failed SKUs ({gcImportSummary.failed}):
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {gcImportResults
                            .filter((r) => r.status === 'error')
                            .map((r) => (
                              <span
                                key={`gc-invalid-${r.sku}`}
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

                {gcImportResults.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
                      <span>
                        {gcImportSummary
                          ? `Completed: ${gcImportSummary.success} added, ${gcImportSummary.skipped} skipped, ${gcImportSummary.failed} failed`
                          : `Adding ${gcImportResults.filter((r) => r.status !== 'pending' && r.status !== 'adding').length} of ${gcImportResults.length}...`}
                      </span>
                    </div>
                    <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/50">
                      {gcImportResults.map((item) => (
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
                {gcImportSummary && (
                  <button
                    type="button"
                    onClick={handleDownloadGiftCardImportReport}
                    className="px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Report
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetGiftCardImportDialog}
                  disabled={isImportingGiftCards}
                  className="px-5 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-40"
                >
                  {gcImportSummary ? 'Close' : 'Cancel'}
                </button>
                {!gcImportSummary && (
                  <button
                    type="submit"
                    disabled={isImportingGiftCards || gcExcelRows.length === 0}
                    className="px-5 py-2.5 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {isImportingGiftCards && (
                      <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                      </svg>
                    )}
                    {isImportingGiftCards
                      ? 'Adding Gift Cards...'
                      : gcExcelRows.length > 0
                        ? `Import ${gcExcelRows.length} Gift Cards`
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

export default WoohooSyncView;
