import React, { useState, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { storeService, categoryService } from '../services/adminService';
import PaginationControls from './PaginationControls';
import {
  Tag,
  ShoppingBag,
  Eye,
  ArrowRight,
  FileText,
  Gift,
  ArrowLeft,
  Store,
  Trash2,
  Edit3,
  Upload,
  Download,
  X,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

const getBrandGradient = (brandName) => {
  const name = (brandName || '').toLowerCase();
  if (name.includes('amazon')) return 'linear-gradient(135deg, #232f3e 0%, #146eb4 100%)';
  if (name.includes('flipkart')) return 'linear-gradient(135deg, #2874f0 0%, #004ba0 100%)';
  if (name.includes('myntra')) return 'linear-gradient(135deg, #fe3f6c 0%, #e7184a 100%)';
  if (name.includes('swiggy')) return 'linear-gradient(135deg, #fc8019 0%, #d45e0c 100%)';
  if (name.includes('zomato')) return 'linear-gradient(135deg, #cb202d 0%, #9a101b 100%)';
  if (name.includes('nykaa')) return 'linear-gradient(135deg, #fc2779 0%, #c40a50 100%)';
  if (name.includes('google')) return 'linear-gradient(135deg, #4285f4 0%, #34a853 100%)';
  if (name.includes('ajio')) return 'linear-gradient(135deg, #2d3e50 0%, #1e293b 100%)';

  const colors = [
    ['#6D28D9', '#8B5CF6'],
    ['#0D9488', '#14B8A6'],
    ['#4F46E5', '#818CF8'],
    ['#0284C7', '#38BDF8'],
    ['#059669', '#34D399'],
    ['#DB2777', '#F472B6']
  ];
  let sum = 0;
  for (let i = 0; i < name.length; i++) {
    sum += name.charCodeAt(i);
  }
  const pair = colors[sum % colors.length];
  return `linear-gradient(135deg, ${pair[0]} 0%, ${pair[1]} 100%)`;
};

const getGiftCardImageUrl = (imagePath) => {
  if (!imagePath) return null;
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://')) {
    return imagePath;
  }
  const baseHost = 'https://api.shoptosave.in';
  const cleanPath = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return `${baseHost}${cleanPath}`;
};

let lastFetchTime = 0;

const GiftCardCatalogView = ({ triggerToast }) => {
  const [catalog, setCatalog] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0); // 0 = Buy Catalog, 1 = Sell Catalog
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(20);

  const [selectedCard, setSelectedCard] = useState(null);
  const [openDeleteDialog, setOpenDeleteDialog] = useState(false);
  const [cardToDelete, setCardToDelete] = useState(null);

  // Stores & Categories for Export / Edit
  const [storesList, setStoresList] = useState([]);
  const [categoriesList, setCategoriesList] = useState([]);

  // Edit Gift Card Dialog state (for adding picture / editing mapping / name)
  const [openEditDialog, setOpenEditDialog] = useState(false);
  const [editingCard, setEditingCard] = useState(null);
  const [editGiftCardName, setEditGiftCardName] = useState('');
  const [editStoreId, setEditStoreId] = useState('');
  const [editCategoryIds, setEditCategoryIds] = useState([]);
  const [editSku, setEditSku] = useState('');
  const [editImage, setEditImage] = useState(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Bulk Update Gift Card Names Dialog state
  const [openBulkNameDialog, setOpenBulkNameDialog] = useState(false);
  const [bulkNameRows, setBulkNameRows] = useState([]);
  const [bulkNameFileName, setBulkNameFileName] = useState('');
  const [isUpdatingNames, setIsUpdatingNames] = useState(false);
  const [bulkNameResults, setBulkNameResults] = useState([]);
  const [bulkNameSummary, setBulkNameSummary] = useState(null);

  const fetchData = async () => {
    setIsLoading(true);
    try {
      const [response, storesRes, catsRes] = await Promise.all([
        storeService.getGiftCards(),
        storeService.getStores(1, 1000).catch(() => null),
        categoryService.getCategories().catch(() => null)
      ]);
      if (storesRes && storesRes.success && storesRes.result?.data) {
        setStoresList(storesRes.result.data);
      }
      if (catsRes && catsRes.success && catsRes.result?.data) {
        setCategoriesList(catsRes.result.data);
      }
      if (response && response.success && response.result && response.result.data) {
        const fetchedCards = Array.isArray(response.result.data)
          ? response.result.data
          : (response.result.data.giftCards || []);
        const mappedCards = fetchedCards.map((card) => {
          const mainCategory = card.category_name || 'General';

          // Safely parse discounts JSON or string
          let discountsArr = [];
          if (card.discounts) {
            if (Array.isArray(card.discounts)) {
              discountsArr = card.discounts;
            } else if (typeof card.discounts === 'string') {
              try {
                discountsArr = JSON.parse(card.discounts);
              } catch (e) {
                const num = parseFloat(card.discounts);
                if (!isNaN(num)) {
                  discountsArr = [num];
                }
              }
            }
          }

          // Priority: API offer data (most specific) > cashback_percentage > discounts array > NA
          let buyDiscount = 'NA';
          let offerTypeLabel = '';
          if (card.max_offer_value && parseFloat(card.max_offer_value) > 0) {
            offerTypeLabel = card.max_offer_type === 1 ? 'Discount' : 'Cashback';
            buyDiscount = `${parseFloat(card.max_offer_value)}%`;
          } else if (card.cashback_percentage !== undefined && card.cashback_percentage !== null && parseFloat(card.cashback_percentage) > 0) {
            buyDiscount = `${parseFloat(card.cashback_percentage)}%`;
            offerTypeLabel = 'Cashback';
          } else if (discountsArr.length > 0) {
            buyDiscount = `${discountsArr[0]}%`;
            offerTypeLabel = 'Discount';
          }

          // Sell payout rate from resell_margin
          const sellPayout = card.payout_enabled === 1
            ? (card.resell_margin !== undefined && card.resell_margin !== null
                ? `${(100 - parseFloat(card.resell_margin)).toFixed(1)}%`
                : '90.0%')
            : 'N/A';

          return {
            id: card.id,
            brand: card.gift_card_name || card.brand_name || 'N/A',
            category: mainCategory,
            allCategories: [],
            allowBuy: true,
            allowSell: card.payout_enabled === 1,
            buyDiscount,
            offerTypeLabel,
            sellPayout,
            status: card.status === 1 ? 'Active' : 'Disabled',
            stock: card.stock || (100 + (card.id % 5) * 20),
            bg: getBrandGradient(card.gift_card_name || card.brand_name),
            raw: card,
          };
        });
        setCatalog(mappedCards);
      } else {
        triggerToast(response?.message || 'Failed to fetch gift cards', 'error');
      }
    } catch (err) {
      console.error('Error fetching catalog data:', err);
      triggerToast(err.message || 'An error occurred while fetching the gift card catalog', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenEdit = (card) => {
    setEditingCard(card);
    setEditGiftCardName(card.raw?.gift_card_name || card.brand || '');
    setEditStoreId(card.raw?.store_id ? String(card.raw.store_id) : '');
    const existingIds = Array.isArray(card.raw?.category_ids) && card.raw.category_ids.length > 0
      ? card.raw.category_ids.map(Number).filter(Boolean)
      : (card.raw?.category_id ? [Number(card.raw.category_id)] : []);
    setEditCategoryIds(existingIds);
    setEditSku(card.raw?.sku || '');
    setEditImage(null);
    setOpenEditDialog(true);
  };

  const toggleEditCategory = (catId) => {
    const numId = Number(catId);
    setEditCategoryIds((prev) =>
      prev.includes(numId) ? prev.filter((id) => id !== numId) : [...prev, numId]
    );
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingCard) return;
    if (!editGiftCardName.trim() || !editStoreId || editCategoryIds.length === 0 || !editSku.trim()) {
      triggerToast('Gift Card Name, Store, at least one Category, and SKU are required', 'warning');
      return;
    }

    setIsSavingEdit(true);
    try {
      const response = await storeService.updateVoucher(
        editingCard.id,
        editStoreId,
        editSku.trim(),
        editCategoryIds,
        editImage,
        editGiftCardName.trim()
      );
      if (response && response.success) {
        triggerToast(`Gift card "${editGiftCardName.trim()}" updated successfully!`, 'success');
        setOpenEditDialog(false);
        setEditingCard(null);
        setEditImage(null);
        await fetchData();
      } else {
        triggerToast(response?.message || 'Failed to update gift card', 'error');
      }
    } catch (err) {
      console.error('Update gift card error:', err);
      triggerToast(err.message || 'An error occurred while updating gift card', 'error');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const resetBulkNameDialog = () => {
    if (isUpdatingNames) return;
    setBulkNameRows([]);
    setBulkNameFileName('');
    setBulkNameResults([]);
    setBulkNameSummary(null);
    setOpenBulkNameDialog(false);
  };

  const handleDownloadSampleNameExcel = () => {
    const sampleRows = [
      ['Voucher SKU', 'Gift Card Name'],
      ...(catalog.length > 0
        ? catalog.map((c) => [c.raw?.sku || '', c.brand || ''])
        : [['EGCGBAB001', 'Absolute Barbecues E-Gift Card'], ['EGCGBASS001', 'Allen Solly E-Gift Card']])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
    worksheet['!cols'] = [{ wch: 22 }, { wch: 42 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCardNames');
    XLSX.writeFile(workbook, 'gift_card_names.xlsx');
    triggerToast(
      catalog.length > 0
        ? `Downloaded ${catalog.length} gift cards with current names (gift_card_names.xlsx)`
        : 'Downloaded sample gift card names sheet',
      'success'
    );
  };

  const handleBulkNameExcelChange = async (e) => {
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

      const norm = (val) => String(val ?? '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const headerRow = nonEmptyRows[0].map(norm);
      const skuCol = headerRow.findIndex((h) => ['vouchersku', 'sku', 'skucode'].includes(h));
      const idCol = headerRow.findIndex((h) => ['giftcardid', 'id', 'cardid'].includes(h));
      const nameCol = headerRow.findIndex((h) => ['giftcardname', 'name', 'title', 'giftcardbrand'].includes(h));

      const hasHeader = skuCol !== -1 || idCol !== -1 || nameCol !== -1;
      const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

      const effectiveSkuIdx = skuCol !== -1 ? skuCol : (idCol === -1 ? 0 : -1);
      const effectiveIdIdx = idCol;
      const effectiveNameIdx = nameCol !== -1 ? nameCol : 1;

      const parsed = dataRows
        .map((row) => {
          const sku = effectiveSkuIdx !== -1 ? String(row[effectiveSkuIdx] ?? '').trim() : '';
          const rawId = effectiveIdIdx !== -1 ? String(row[effectiveIdIdx] ?? '').trim() : '';
          const giftCardName = effectiveNameIdx !== -1 ? String(row[effectiveNameIdx] ?? '').trim() : '';
          return { sku, rawId, giftCardName };
        })
        .filter((r) => r.sku || r.rawId || r.giftCardName);

      if (parsed.length === 0) {
        triggerToast('No valid rows found. Include Voucher SKU (or Gift Card ID) and Gift Card Name columns.', 'warning');
        setBulkNameRows([]);
        setBulkNameFileName('');
        e.target.value = '';
        return;
      }

      setBulkNameRows(parsed);
      setBulkNameFileName(file.name);
      setBulkNameResults([]);
      setBulkNameSummary(null);
    } catch (err) {
      console.error('Failed to read gift card names Excel file:', err);
      triggerToast('Could not read file. Please upload a valid .xlsx, .xls, or .csv file.', 'error');
      setBulkNameRows([]);
      setBulkNameFileName('');
    } finally {
      e.target.value = '';
    }
  };

  const handleBulkNameSubmit = async (e) => {
    e.preventDefault();
    if (bulkNameRows.length === 0) {
      triggerToast('Please upload an Excel or CSV file first', 'warning');
      return;
    }

    const bySku = new Map();
    const byId = new Map();
    catalog.forEach((c) => {
      if (c.raw?.sku) bySku.set(String(c.raw.sku).trim().toLowerCase(), c);
      if (c.id !== undefined && c.id !== null) byId.set(String(c.id).trim(), c);
    });

    setBulkNameResults(
      bulkNameRows.map((item) => ({
        identifier: item.sku || item.rawId || '-',
        giftCardName: item.giftCardName || '-',
        status: 'pending',
        message: 'Waiting...'
      }))
    );
    setBulkNameSummary(null);
    setIsUpdatingNames(true);

    let successCount = 0;
    let unchangedCount = 0;
    let failedCount = 0;

    try {
      for (let i = 0; i < bulkNameRows.length; i++) {
        const item = bulkNameRows[i];
        const matched =
          (item.sku && bySku.get(item.sku.toLowerCase())) ||
          (item.rawId && byId.get(item.rawId)) ||
          null;

        if (!matched) {
          failedCount++;
          setBulkNameResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'error', message: 'Gift card not found for SKU/ID' } : row
            )
          );
          continue;
        }

        if (!item.giftCardName) {
          failedCount++;
          setBulkNameResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'error', message: 'Gift Card Name is empty' } : row
            )
          );
          continue;
        }

        const currentName = String(matched.raw?.gift_card_name || matched.brand || '').trim();
        if (currentName === item.giftCardName.trim()) {
          unchangedCount++;
          setBulkNameResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'skipped', message: 'Unchanged' } : row
            )
          );
          continue;
        }

        setBulkNameResults((prev) =>
          prev.map((row, idx) =>
            idx === i ? { ...row, status: 'adding', message: 'Updating...' } : row
          )
        );

        try {
          const response = await storeService.updateGiftCardName(matched.id, item.giftCardName);
          if (response && response.success) {
            successCount++;
            setBulkNameResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'success', message: 'Name updated' } : row
              )
            );
          } else {
            failedCount++;
            const msg = response?.errors?.[0]?.message || response?.message || 'Failed to update name';
            setBulkNameResults((prev) =>
              prev.map((row, idx) =>
                idx === i ? { ...row, status: 'error', message: msg } : row
              )
            );
          }
        } catch (err) {
          failedCount++;
          const msg = err.data?.errors?.[0]?.message || err.data?.message || err.message || 'Failed to update name';
          setBulkNameResults((prev) =>
            prev.map((row, idx) =>
              idx === i ? { ...row, status: 'error', message: msg } : row
            )
          );
        }
      }

      setBulkNameSummary({ successCount, unchangedCount, failedCount, total: bulkNameRows.length });
      if (successCount > 0) {
        await fetchData();
        triggerToast(`Updated ${successCount} gift card name${successCount > 1 ? 's' : ''}`, 'success');
      } else {
        triggerToast('No gift card names were updated. Check the report.', 'warning');
      }
    } finally {
      setIsUpdatingNames(false);
    }
  };

  const handleDownloadBulkNameReport = () => {
    const rows = [
      ['SKU / ID', 'Gift Card Name', 'Status', 'Message'],
      ...bulkNameResults.map((r) => [r.identifier, r.giftCardName, r.status.toUpperCase(), r.message])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCardNameReport');
    XLSX.writeFile(workbook, 'gift_card_names_update_report.xlsx');
    triggerToast('Report downloaded (gift_card_names_update_report.xlsx)', 'success');
  };

  const handleExportGiftCards = () => {
    const rows = [
      ['Gift Card ID', 'Voucher SKU', 'Category ID', 'Category Name', 'Store ID', 'Store Name', 'Gift Card Name'],
      ...(catalog.length > 0
        ? catalog.map((c) => [
            c.id || '',
            c.raw?.sku || '',
            Array.isArray(c.raw?.category_ids) && c.raw.category_ids.length > 0
              ? c.raw.category_ids.join(',')
              : (c.raw?.category_id || ''),
            c.category || '',
            c.raw?.store_id || '',
            c.raw?.store_name || '',
            c.brand || ''
          ])
        : [[1, 'EGCGBAB001', 1, 'Food', 1, 'Sample Store', 'Sample Gift Card']])
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCards');
    XLSX.writeFile(workbook, 'gift_cards_list.xlsx');
    triggerToast(
      catalog.length > 0
        ? `Exported ${catalog.length} gift cards to gift_cards_list.xlsx`
        : 'Exported sample gift card sheet (gift_cards_list.xlsx)',
      'success'
    );
  };

  useEffect(() => {
    const now = Date.now();
    if (now - lastFetchTime > 500) {
      lastFetchTime = now;
      fetchData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleStatus = async (id, currentStatus) => {
    const nextStatusVal = currentStatus === 'Active' ? 0 : 1;
    const nextStatusText = currentStatus === 'Active' ? 'Disabled' : 'Active';
    try {
      const response = await storeService.updateGiftCardStatus(id, nextStatusVal);
      if (response && response.success) {
        setCatalog(
          catalog.map((c) => {
            if (c.id === id) {
              triggerToast(`"${c.brand}" status updated to ${nextStatusText}`, 'success');
              return { ...c, status: nextStatusText };
            }
            return c;
          })
        );
        setSelectedCard((prev) =>
          prev && prev.id === id ? { ...prev, status: nextStatusText } : prev
        );
      } else {
        triggerToast(response?.message || 'Failed to update status', 'error');
      }
    } catch (err) {
      console.error('Failed to update status:', err);
      let errorMsg = err.message || 'An error occurred while updating status';
      if (err.data && err.data.message) {
        errorMsg = err.data.message;
      }
      triggerToast(errorMsg, 'error');
    }
  };

  const handleDeleteGiftCard = (id, brand) => {
    setCardToDelete({ id, brand });
    setOpenDeleteDialog(true);
  };

  const handleConfirmDeleteGiftCard = async () => {
    if (!cardToDelete) return;
    try {
      const response = await storeService.deleteVoucher(cardToDelete.id);
      if (response && response.success) {
        triggerToast(`Gift card "${cardToDelete.brand}" deleted successfully!`, 'success');
        setCatalog(catalog.filter((c) => c.id !== cardToDelete.id));
        if (selectedCard && selectedCard.id === cardToDelete.id) {
          setSelectedCard(null);
        }
      } else {
        triggerToast(response?.message || 'Failed to delete gift card', 'error');
      }
    } catch (err) {
      console.error('Failed to delete gift card:', err);
      let errorMsg = err.message || 'An error occurred while deleting';
      if (err.data && err.data.message) {
        errorMsg = err.data.message;
      }
      triggerToast(errorMsg, 'error');
    } finally {
      setOpenDeleteDialog(false);
      setCardToDelete(null);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab]);

  const filteredCatalog = catalog.filter((card) => {
    const matchesTab = activeTab === 0 ? card.allowBuy : card.allowSell;
    return matchesTab;
  });

  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedCatalog = filteredCatalog.slice(startIndex, startIndex + itemsPerPage);

  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[450px] w-full">
        <svg className="animate-spin h-8 w-8 text-primary" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      </div>
    );
  }

  if (selectedCard) {
    return (
      <div className="w-full max-w-full box-border animate-fadeIn pt-4">
        {/* Back Button */}
        <div className="flex items-center gap-2 mb-6">
          <button
            onClick={() => setSelectedCard(null)}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 bg-white border border-slate-200/80 px-3.5 py-2 rounded-xl transition-all shadow-sm hover:shadow active:scale-95"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
        </div>

        {/* Details Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
          {/* Left Column: Preview card */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-6">
            <div
              className="w-full h-44 rounded-2xl text-white flex flex-col justify-end shadow-md relative overflow-hidden border border-slate-200/80"
              style={{
                background: selectedCard?.raw?.giftcard_image
                  ? `url(${getGiftCardImageUrl(selectedCard.raw.giftcard_image)}) no-repeat center/cover`
                  : (selectedCard?.bg || 'linear-gradient(135deg, #6D28D9 0%, #8B5CF6 100%)')
              }}
            >
              {selectedCard?.raw?.giftcard_image && (
                <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/60 z-0" />
              )}
              <div className="p-6 relative z-10">
                <h3 className="font-extrabold text-lg leading-tight drop-shadow-sm">
                  {selectedCard?.raw?.gift_card_name || selectedCard?.brand}
                </h3>
                <p className="text-[10px] font-bold opacity-85 mt-1 uppercase tracking-wide">
                  {selectedCard?.raw?.store_name || 'Gift Card'}
                </p>
              </div>
            </div>

            <div className="space-y-4 pt-2">
              <div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Category
                </span>
                <span className="text-xs font-bold text-primary">
                  {selectedCard.category}
                </span>
              </div>

              <div>
                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Status
                </span>
                <button
                  onClick={() => handleToggleStatus(selectedCard.id, selectedCard.status)}
                  className={`text-xs font-bold transition-all active:scale-95 hover:underline block w-fit ${
                    selectedCard.status === 'Active' ? 'text-emerald-650' : 'text-red-650'
                  }`}
                >
                  {selectedCard.status === 'Active' ? 'Active' : 'Inactive'}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Full specs */}
          <div className="lg:col-span-2 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-sm space-y-6">
            <h2 className="text-sm font-extrabold text-slate-900 border-b border-slate-100 pb-3">
              Gift Card Specifications
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 border border-slate-200/60 rounded-xl hover:bg-slate-100 hover:border-slate-300 transition-all duration-200">
                <span className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  <FileText className="w-4 h-4 text-pink-500" />
                  Card Type
                </span>
                <span className="text-sm font-bold text-slate-800 uppercase">
                  {selectedCard.raw.product_type?.replace('-', ' ') || 'e-gift-card'}
                </span>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200/60 rounded-xl hover:bg-slate-100 hover:border-slate-300 transition-all duration-200">
                <span className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  <Tag className="w-4 h-4 text-violet-500" />
                  Brand Name
                </span>
                <span className="text-sm font-bold text-slate-800">
                  {selectedCard.raw.brand_name || 'N/A'}
                </span>
              </div>

              <div className="p-4 bg-slate-50 border border-slate-200/60 rounded-xl hover:bg-slate-100 hover:border-slate-300 transition-all duration-200">
                <span className="flex items-center gap-1.5 text-[9px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                  <Store className="w-4 h-4 text-indigo-500" />
                  Store Name
                </span>
                <span className="text-sm font-bold text-slate-800">
                  {selectedCard.raw.store_name || 'N/A'}
                </span>
              </div>
            </div>

            {selectedCard.raw.short_description && (
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Short Description
                </span>
                <p className="text-xs text-slate-650 bg-slate-50 p-4 border-l-4 border-primary rounded-r-xl leading-relaxed whitespace-pre-line">
                  {selectedCard.raw.short_description}
                </p>
              </div>
            )}

            {selectedCard.raw.description && (
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Product Description
                </span>
                <p className="text-xs text-slate-650 bg-slate-50 p-4 border-l-4 border-indigo-500 rounded-r-xl leading-relaxed">
                  {selectedCard.raw.description}
                </p>
              </div>
            )}

            {!selectedCard.raw.description && !selectedCard.raw.short_description && (
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Product Description
                </span>
                <p className="text-xs text-slate-650 bg-slate-50 p-4 border-l-4 border-primary rounded-r-xl leading-relaxed">
                  No description available for this gift card.
                </p>
              </div>
            )}

            {selectedCard.raw.redeem_steps && (
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Steps To Redeem
                </span>
                <div
                  className="bg-slate-50 border border-slate-200/60 rounded-xl p-4 text-xs text-slate-650 leading-relaxed
                  [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4 [&_li]:mb-1.5 [&_a]:text-primary [&_a]:font-bold hover:[&_a]:underline"
                  dangerouslySetInnerHTML={{ __html: selectedCard.raw.redeem_steps }}
                />
              </div>
            )}

            {selectedCard.raw.things_to_note && (
              <div className="p-4 bg-amber-50/50 border-l-4 border-amber-500 rounded-r-xl">
                <span className="text-[10px] font-bold text-amber-600 block mb-0.5">IMPORTANT NOTES</span>
                <p className="text-xs text-amber-850 leading-relaxed font-semibold">
                  {selectedCard.raw.things_to_note}
                </p>
              </div>
            )}

            {selectedCard.raw.tnc_link && (
              <a
                href={selectedCard.raw.tnc_link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-[#6D28D9] hover:text-[#5B21B6] text-xs font-bold w-fit hover:underline pt-2"
              >
                View Official Terms & Conditions Link
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full box-border animate-fadeIn pt-4">
      {/* Main Mode Switcher Tab Bar */}
      <div className="border-b border-slate-200/80 mb-6 flex flex-wrap justify-between items-center gap-3 pb-2">
        <div className="flex gap-1">
          <button
            onClick={() => setActiveTab(0)}
            className={`flex items-center gap-2 px-6 pb-3 text-sm font-bold border-b-2 transition-all ${
              activeTab === 0
                ? 'border-primary text-primary'
                : 'border-transparent text-slate-450 hover:text-slate-700'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            Buy Gift Cards
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pb-1">
          <button
            type="button"
            onClick={() => {
              setBulkNameRows([]);
              setBulkNameFileName('');
              setBulkNameResults([]);
              setBulkNameSummary(null);
              setOpenBulkNameDialog(true);
            }}
            className="flex items-center gap-2 border border-purple-200 bg-purple-50 hover:bg-purple-100 text-[#6D28D9] px-4 py-2 text-xs font-bold rounded-xl transition-all"
          >
            <Upload className="w-4 h-4" />
            Bulk Update Names
          </button>
          <button
            type="button"
            onClick={handleExportGiftCards}
            className="flex items-center gap-2 border border-slate-200 hover:border-[#6D28D9] hover:bg-[#F5F3FF] hover:text-[#6D28D9] text-slate-600 px-4 py-2 text-xs font-bold rounded-xl transition-all"
          >
            <Download className="w-4 h-4" />
            Export Gift Cards
          </button>
        </div>
      </div>

      {/* Catalog Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        {filteredCatalog.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center py-16 px-4 bg-white">
            <Gift className="w-12 h-12 text-slate-300 opacity-50 mb-3" />
            <h3 className="text-base font-extrabold text-slate-900 mb-1">
              No Gift Cards Available
            </h3>
            <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
              {activeTab === 0
                ? "There are currently no active purchase gift cards registered in this catalog."
                : "There are currently no active sell gift cards registered in this catalog."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto w-full">
            <table className="min-w-full text-left">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-slate-100">
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 pl-6">ID</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Gift Card Brand</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Category</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">SKU</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Denominations</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Validity</th>
                  {activeTab === 0 ? (
                    <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Discount %</th>
                  ) : (
                    <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3">Platform Payout Rate</th>
                  )}
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 text-center">Status</th>
                  <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-6 py-3 text-right pr-6">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedCatalog.map((card) => {
                  const isLive = card.status === 'Active';
                  return (
                    <tr
                      key={card.id}
                      className="hover:bg-violet-50/10 transition-colors"
                    >
                      <td className="px-4 py-4 pl-6 whitespace-nowrap">
                        <span className="text-xs font-bold text-slate-500">{card.id}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          {card.raw?.giftcard_image ? (
                            <img
                              src={getGiftCardImageUrl(card.raw.giftcard_image)}
                              alt={card.brand}
                              className="w-11 h-7 rounded object-cover bg-white border shadow-sm flex-shrink-0"
                            />
                          ) : (
                            <div
                              className="w-11 h-7 rounded flex items-center justify-center text-white shadow-sm flex-shrink-0"
                              style={{ background: card.bg }}
                            >
                              <Gift className="w-3.5 h-3.5" />
                            </div>
                          )}
                          <span className="text-xs font-bold text-slate-800">{card.brand}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="text-[10px] font-bold text-primary">
                          {card.category}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs font-mono font-semibold text-slate-600">
                        {card.raw?.sku || 'N/A'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs font-bold text-slate-800">
                        {card.raw?.currency_symbol || '₹'}{parseFloat(card.raw?.min_denomination || 0).toFixed(0)} - {card.raw?.currency_symbol || '₹'}{parseFloat(card.raw?.max_denomination || 0).toLocaleString()}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs font-semibold text-slate-650">
                        {card.raw?.validity || 'N/A'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-xs font-extrabold">
                        {activeTab === 0 ? (
                          card.buyDiscount === 'NA' ? (
                            <span className="text-slate-400 font-semibold">NA</span>
                          ) : (
                            <span className="text-primary">
                              {card.buyDiscount} <span className="text-[10px] font-bold text-slate-400">{card.offerTypeLabel}</span>
                            </span>
                          )
                        ) : (
                          <span className="text-emerald-500">{card.sellPayout} Payout</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-center whitespace-nowrap">
                        <button
                          onClick={() => handleToggleStatus(card.id, card.status)}
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-[10px] font-bold border transition-all ${
                            isLive
                              ? 'bg-emerald-50 text-emerald-600 border-emerald-500/10 hover:bg-emerald-100'
                              : 'bg-red-50 text-red-600 border-red-500/10 hover:bg-red-100'
                          }`}
                        >
                          {isLive ? 'Active' : 'Inactive'}
                        </button>
                      </td>
                      <td className="px-6 py-4 text-right pr-6 whitespace-nowrap">
                        <div className="flex justify-end gap-1.5 ml-auto w-fit">
                          <button
                            onClick={async () => {
                              try {
                                const response = await storeService.getGiftCardById(card.id);
                                if (response && response.success && response.result?.data) {
                                  const fullCard = response.result.data;
                                  const mainCategory = fullCard.category_name || 'General';

                                  // Safely parse discounts JSON or string
                                  let discountsArr = [];
                                  if (fullCard.discounts) {
                                    if (Array.isArray(fullCard.discounts)) {
                                      discountsArr = fullCard.discounts;
                                    } else if (typeof fullCard.discounts === 'string') {
                                      try {
                                        discountsArr = JSON.parse(fullCard.discounts);
                                      } catch (e) {
                                        const num = parseFloat(fullCard.discounts);
                                        if (!isNaN(num)) {
                                          discountsArr = [num];
                                        }
                                      }
                                    }
                                  }

                                  // Priority: API offer data > cashback_percentage > discounts array > NA
                                  let buyDiscount = 'NA';
                                  let offerTypeLabel = '';
                                  if (fullCard.max_offer_value && parseFloat(fullCard.max_offer_value) > 0) {
                                    offerTypeLabel = fullCard.max_offer_type === 1 ? 'Discount' : 'Cashback';
                                    buyDiscount = `${parseFloat(fullCard.max_offer_value)}%`;
                                  } else if (fullCard.cashback_percentage !== undefined && fullCard.cashback_percentage !== null && parseFloat(fullCard.cashback_percentage) > 0) {
                                    buyDiscount = `${parseFloat(fullCard.cashback_percentage)}%`;
                                    offerTypeLabel = 'Cashback';
                                  } else if (discountsArr.length > 0) {
                                    buyDiscount = `${discountsArr[0]}%`;
                                    offerTypeLabel = 'Discount';
                                  }

                                  // Sell payout rate from resell_margin
                                  const sellPayout = fullCard.payout_enabled === 1
                                    ? (fullCard.resell_margin !== undefined && fullCard.resell_margin !== null
                                        ? `${(100 - parseFloat(fullCard.resell_margin)).toFixed(1)}%`
                                        : '90.0%')
                                    : 'N/A';

                                  setSelectedCard({
                                    id: fullCard.id,
                                    brand: fullCard.gift_card_name || fullCard.brand_name || 'N/A',
                                    category: mainCategory,
                                    allCategories: [],
                                    allowBuy: true,
                                    allowSell: fullCard.payout_enabled === 1,
                                    buyDiscount,
                                    offerTypeLabel,
                                    sellPayout,
                                    status: fullCard.status === 1 ? 'Active' : 'Disabled',
                                    stock: fullCard.stock || (100 + (fullCard.id % 5) * 20),
                                    bg: getBrandGradient(fullCard.gift_card_name || fullCard.brand_name),
                                    raw: fullCard,
                                  });
                                } else {
                                  triggerToast(response?.message || 'Failed to fetch gift card details', 'error');
                                }
                              } catch (err) {
                                console.error('Error fetching gift card details:', err);
                                triggerToast('Error loading gift card details', 'error');
                              }
                            }}
                            className="flex items-center justify-center border border-primary/30 text-primary hover:bg-primary/5 p-1.5 rounded-lg transition-colors"
                            title="Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleOpenEdit(card)}
                            className="flex items-center justify-center border border-blue-300 text-blue-600 hover:bg-blue-50 p-1.5 rounded-lg transition-colors"
                            title="Edit Gift Card / Upload Picture"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDeleteGiftCard(card.id, card.brand)}
                            className="flex items-center justify-center border border-red-300 text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors"
                            title="Delete"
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
        )}

        {filteredCatalog.length > 0 && (
          <PaginationControls
            totalItems={filteredCatalog.length}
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
            itemLabel="gift cards"
          />
        )}
      </div>

      {/* Delete Confirm Dialog */}
      {openDeleteDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-sm overflow-hidden animate-fadeIn">
            <div className="pt-6 px-6 pb-2">
              <h3 className="text-sm font-extrabold text-red-500 tracking-tight">Delete Gift Card</h3>
            </div>
            <div className="px-6 pb-4">
              <p className="text-xs text-slate-650 leading-relaxed">
                Are you sure you want to delete gift card <strong>"{cardToDelete?.brand}"</strong>?
              </p>
            </div>
            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                onClick={() => {
                  setOpenDeleteDialog(false);
                  setCardToDelete(null);
                }}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDeleteGiftCard}
                className="px-4 py-2 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors shadow-md"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Gift Card Dialog (Picture / Category / Store) */}
      {openEditDialog && editingCard && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Edit Gift Card</h3>
                <p className="text-[11px] text-slate-400 font-semibold mt-0.5 truncate max-w-[280px]">
                  {editingCard.brand} ({editingCard.raw?.sku})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenEditDialog(false)}
                disabled={isSavingEdit}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit}>
              <div className="p-6 space-y-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Gift Card Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={isSavingEdit}
                    value={editGiftCardName}
                    onChange={(e) => setEditGiftCardName(e.target.value)}
                    placeholder="Enter gift card name"
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary outline-none text-slate-700 font-semibold"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Store *
                  </label>
                  <select
                    required
                    disabled={isSavingEdit}
                    value={editStoreId}
                    onChange={(e) => setEditStoreId(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary outline-none text-slate-700 font-semibold"
                  >
                    <option value="">-- Select Store --</option>
                    {storesList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.store_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Categories * ({editCategoryIds.length} selected)
                    </label>
                    {editCategoryIds.length > 0 && (
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={() => setEditCategoryIds([])}
                        className="text-[11px] font-semibold text-slate-400 hover:text-rose-500 transition-colors"
                      >
                        Clear all
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-3 rounded-xl border border-slate-200 bg-slate-50 max-h-44 overflow-y-auto">
                    {categoriesList.map((c) => {
                      const isSelected = editCategoryIds.includes(Number(c.id));
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={isSavingEdit}
                          onClick={() => toggleEditCategory(c.id)}
                          className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold border text-left transition-all ${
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
                          <span className="truncate">{c.category_name} (ID: {c.id})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Gift Card Picture
                  </label>
                  {editImage ? (
                    <div className="flex flex-col items-center gap-1 p-3 rounded-xl border border-violet-100 bg-violet-50/20">
                      <span className="text-[9px] font-bold text-primary uppercase">New Picture Preview</span>
                      <img
                        src={URL.createObjectURL(editImage)}
                        alt="Preview"
                        className="w-24 h-14 rounded-lg object-cover border border-slate-200"
                      />
                    </div>
                  ) : (
                    editingCard.raw?.giftcard_image && (
                      <div className="flex flex-col items-center gap-1 p-3 rounded-xl border border-slate-100 bg-slate-50">
                        <span className="text-[9px] font-bold text-slate-400 uppercase">Current Picture</span>
                        <img
                          src={getGiftCardImageUrl(editingCard.raw.giftcard_image)}
                          alt={editingCard.brand}
                          className="w-24 h-14 rounded-lg object-cover border border-slate-200"
                        />
                      </div>
                    )
                  )}

                  <label className="w-full py-4 px-4 flex flex-col items-center justify-center gap-1 text-xs font-semibold text-slate-500 hover:text-primary border border-dashed border-slate-250 hover:border-primary/50 bg-slate-50/50 rounded-xl cursor-pointer transition-all">
                    <Upload className="w-5 h-5 text-slate-400" />
                    <span className="truncate max-w-[260px]">
                      {editImage ? editImage.name : 'Choose Gift Card Picture'}
                    </span>
                    <input
                      type="file"
                      hidden
                      disabled={isSavingEdit}
                      accept="image/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file && file.size > 20 * 1024 * 1024) {
                          triggerToast('Image size exceeds 20MB limit.', 'error');
                          e.target.value = '';
                          return;
                        }
                        setEditImage(file || null);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOpenEditDialog(false)}
                  disabled={isSavingEdit}
                  className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEdit}
                  className="px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-primary to-secondary hover:from-[#7C3AED] hover:to-[#8B5CF6] rounded-xl shadow-md disabled:opacity-50"
                >
                  {isSavingEdit ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Update Gift Card Names Dialog */}
      {openBulkNameDialog && (
        <div className="fixed inset-0 z-[1500] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[3px]">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden animate-fadeIn">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-slate-900">Bulk Update Gift Card Names</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Upload Excel/CSV with Voucher SKU (or Gift Card ID) and Gift Card Name — only names will be updated.
                </p>
              </div>
              <button
                type="button"
                onClick={resetBulkNameDialog}
                disabled={isUpdatingNames}
                className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleBulkNameSubmit} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {!bulkNameSummary && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
                    <div className="text-xs text-slate-600">
                      <span className="font-bold text-slate-800">Step 1:</span> Download all gift cards with their current names, edit the names you want, then upload below.
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadSampleNameExcel}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#6D28D9] text-xs font-bold text-[#6D28D9] transition-all"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download All Names Excel
                    </button>
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-200 hover:border-[#8B5CF6] rounded-2xl p-6 bg-slate-50/60 cursor-pointer transition-all">
                    <Upload className="w-7 h-7 text-[#6D28D9]" />
                    <span className="text-xs font-bold text-slate-700">
                      {bulkNameFileName ? `Selected: ${bulkNameFileName}` : 'Click to upload Excel / CSV file'}
                    </span>
                    <span className="text-[11px] text-slate-400">Columns: Voucher SKU, Gift Card Name</span>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleBulkNameExcelChange}
                      disabled={isUpdatingNames}
                      className="hidden"
                    />
                  </label>

                  {bulkNameRows.length > 0 && (
                    <div className="bg-purple-50/50 border border-purple-100 rounded-xl p-3.5">
                      <p className="text-xs font-bold text-[#6D28D9] mb-2">
                        Ready to update {bulkNameRows.length} gift card name{bulkNameRows.length > 1 ? 's' : ''}
                      </p>
                      <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] text-slate-600">
                        {bulkNameRows.slice(0, 10).map((r, idx) => (
                          <div key={idx} className="flex items-center justify-between bg-white px-3 py-1.5 rounded-lg border border-slate-100">
                            <span className="font-mono text-slate-500">{r.sku || r.rawId}</span>
                            <span className="font-semibold text-slate-800 truncate ml-3">{r.giftCardName}</span>
                          </div>
                        ))}
                        {bulkNameRows.length > 10 && (
                          <p className="text-[11px] text-slate-400 pt-1">+{bulkNameRows.length - 10} more rows...</p>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {bulkNameSummary && (
                <div className="grid grid-cols-3 gap-3">
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">Updated</span>
                    <span className="text-2xl font-black text-emerald-600">{bulkNameSummary.successCount}</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">Unchanged</span>
                    <span className="text-2xl font-black text-amber-600">{bulkNameSummary.unchangedCount}</span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">Failed</span>
                    <span className="text-2xl font-black text-rose-600">{bulkNameSummary.failedCount}</span>
                  </div>
                </div>
              )}

              {bulkNameResults.length > 0 && (
                <div className="max-h-56 overflow-y-auto space-y-1.5 border border-slate-100 rounded-xl p-2 bg-slate-50/50">
                  {bulkNameResults.map((res, idx) => (
                    <div key={idx} className="flex items-center justify-between px-3 py-2 rounded-lg bg-white border border-slate-100 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {res.status === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : res.status === 'error' ? (
                          <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                        ) : (
                          <div className="w-3.5 h-3.5 rounded-full border-2 border-purple-200 border-t-[#6D28D9] animate-spin shrink-0" />
                        )}
                        <span className="font-mono text-slate-500 shrink-0">{res.identifier}</span>
                        <span className="font-bold text-slate-800 truncate">{res.giftCardName}</span>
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
                {bulkNameSummary ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDownloadBulkNameReport}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] rounded-xl shadow-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download Report
                    </button>
                    <button
                      type="button"
                      onClick={resetBulkNameDialog}
                      className="px-4 py-2 text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl"
                    >
                      Close
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={resetBulkNameDialog}
                      disabled={isUpdatingNames}
                      className="px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-100 rounded-xl disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isUpdatingNames || bulkNameRows.length === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-[#6D28D9] to-[#8B5CF6] rounded-xl shadow-md disabled:opacity-50"
                    >
                      {isUpdatingNames ? 'Updating...' : `Update ${bulkNameRows.length || ''} Names`}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default GiftCardCatalogView;
