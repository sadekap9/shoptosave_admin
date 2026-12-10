import * as XLSX from 'xlsx';

const SKU_HEADERS = new Set(['voucher sku', 'voucher_sku', 'sku', 'sku code', 'sku_code', 'skus']);
const CATEGORY_HEADERS = new Set(['category id', 'category_id', 'category', 'cat_id', 'mapped category']);
const STORE_HEADERS = new Set(['store id', 'store_id', 'store', 'store name', 'store_name']);

/**
 * Resolve a raw category value (numeric ID, "CAT-001", or category name) to a numeric category ID.
 */
export const resolveCategoryId = (rawVal, categoriesList = []) => {
  const val = String(rawVal ?? '').trim();
  if (!val) return null;

  if (/^\d+$/.test(val)) {
    return Number(val);
  }

  const catPrefixMatch = val.match(/^cat[-_]?0*(\d+)$/i);
  if (catPrefixMatch) {
    return Number(catPrefixMatch[1]);
  }

  const matched = categoriesList.find(
    (c) => String(c.category_name || c.name || '').trim().toLowerCase() === val.toLowerCase()
  );
  return matched ? Number(matched.id) : null;
};

/**
 * Resolve a raw store value (numeric ID or store name) to a numeric store ID.
 */
export const resolveStoreId = (rawVal, storesList = []) => {
  const val = String(rawVal ?? '').trim();
  if (!val) return null;

  if (/^\d+$/.test(val)) {
    return Number(val);
  }

  const matched = storesList.find(
    (s) => String(s.store_name || s.name || '').trim().toLowerCase() === val.toLowerCase()
  );
  return matched ? Number(matched.rawStore?.id || matched.id) : null;
};

/**
 * Extract gift card rows ({ sku, rawCategory, categoryId, rawStore, storeId })
 * from an uploaded Excel/CSV workbook. Deduplicates SKUs case-insensitively.
 */
export const extractGiftCardsFromWorkbook = (workbook, categoriesList = [], storesList = []) => {
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!rows || rows.length === 0) return [];

  const headerRow = rows[0].map((cell) => String(cell || '').trim().toLowerCase());
  const skuColIdx = headerRow.findIndex((h) => SKU_HEADERS.has(h));
  const catColIdx = headerRow.findIndex((h) => CATEGORY_HEADERS.has(h));
  const storeColIdx = headerRow.findIndex((h) => STORE_HEADERS.has(h));

  const hasHeader = skuColIdx !== -1 || catColIdx !== -1 || storeColIdx !== -1;
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const effectiveSkuIdx = skuColIdx !== -1 ? skuColIdx : 0;
  const effectiveCatIdx = catColIdx !== -1 ? catColIdx : 1;

  const seen = new Set();
  const parsed = [];

  for (const row of dataRows) {
    const sku = String(row[effectiveSkuIdx] ?? '').trim();
    if (!sku) continue;

    const key = sku.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawCategory = String(row[effectiveCatIdx] ?? '').trim();
    const categoryId = resolveCategoryId(rawCategory, categoriesList);

    const rawStore = storeColIdx !== -1 ? String(row[storeColIdx] ?? '').trim() : '';
    const storeId = rawStore ? resolveStoreId(rawStore, storesList) : null;

    parsed.push({
      sku,
      rawCategory,
      categoryId,
      rawStore,
      storeId
    });
  }

  return parsed;
};

/**
 * Download a sample Excel template for bulk gift card import (Voucher SKU + Category ID).
 */
export const downloadGiftCardSampleExcel = () => {
  const sampleRows = [
    ['Voucher SKU', 'Category ID'],
    ['EGCGBAB001', 1],
    ['EGCGBASS001', 2]
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCards');
  XLSX.writeFile(workbook, 'gift_cards_sample.xlsx');
};

/**
 * Download a sample Excel template including Store ID, Category ID, and SKU.
 */
export const downloadFullGiftCardSampleExcel = () => {
  const sampleRows = [
    ['Store ID', 'Category ID', 'SKU'],
    [1, 1, 'EGCGBAB001'],
    [2, 2, 'EGCGBASS001']
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCards');
  XLSX.writeFile(workbook, 'gift_cards_full_sample.xlsx');
};
