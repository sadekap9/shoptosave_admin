import * as XLSX from 'xlsx';

const SKU_HEADERS = new Set(['vouchersku', 'sku', 'skucode', 'skus', 'giftcardsku', 'productsku']);
const CATEGORY_HEADERS = new Set(['categoryid', 'category', 'catid', 'mappedcategory']);
const STORE_HEADERS = new Set(['storeid', 'store', 'storename']);

const normalizeHeader = (cell) =>
  String(cell ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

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
 * Resolve a raw category string containing one or more comma/semicolon-separated
 * category values (e.g. "3,22,11,2,5,6" or "Food, Apparel") into numeric IDs.
 */
export const resolveCategoryIds = (rawVal, categoriesList = []) => {
  const rawStr = String(rawVal ?? '').trim();
  if (!rawStr) return { categoryIds: [], invalidTokens: [] };

  const tokens = rawStr
    .split(/[,;|]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set();
  const categoryIds = [];
  const invalidTokens = [];

  for (const token of tokens) {
    const resolved = resolveCategoryId(token, categoriesList);
    if (resolved) {
      if (!seen.has(resolved)) {
        seen.add(resolved);
        categoryIds.push(resolved);
      }
    } else {
      invalidTokens.push(token);
    }
  }

  return { categoryIds, invalidTokens };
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
  const nonEmptyRows = rows.filter((row) =>
    Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmptyRows.length === 0) return [];

  const headerRow = nonEmptyRows[0].map(normalizeHeader);
  const skuColIdx = headerRow.findIndex((h) => SKU_HEADERS.has(h));
  const catColIdx = headerRow.findIndex((h) => CATEGORY_HEADERS.has(h));
  const storeColIdx = headerRow.findIndex((h) => STORE_HEADERS.has(h));

  const hasHeader = skuColIdx !== -1 || catColIdx !== -1 || storeColIdx !== -1;
  const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

  let effectiveSkuIdx = skuColIdx;
  let effectiveCatIdx = catColIdx;
  let effectiveStoreIdx = storeColIdx;

  if (!hasHeader) {
    const expectStore = (storesList && storesList.length > 0) || nonEmptyRows[0].length >= 3;
    if (expectStore) {
      effectiveStoreIdx = 0;
      const col1 = String(nonEmptyRows[0][1] ?? '').trim();
      const col2 = String(nonEmptyRows[0][2] ?? '').trim();
      const col1LooksLikeCat = /^\d+$/.test(col1) || /^cat[-_]?\d+$/i.test(col1);
      const col2LooksLikeSku = Boolean(col2) && !/^\d+$/.test(col2) && !/^cat[-_]?\d+$/i.test(col2);
      if (col1LooksLikeCat && col2LooksLikeSku) {
        effectiveCatIdx = 1;
        effectiveSkuIdx = 2;
      } else {
        effectiveSkuIdx = 1;
        effectiveCatIdx = 2;
      }
    } else {
      effectiveSkuIdx = 0;
      effectiveCatIdx = 1;
      effectiveStoreIdx = -1;
    }
  } else {
    if (effectiveSkuIdx === -1) effectiveSkuIdx = 0;
    if (effectiveCatIdx === -1) effectiveCatIdx = 1;
  }

  const seen = new Set();
  const parsed = [];

  for (const row of dataRows) {
    const sku = effectiveSkuIdx !== -1 ? String(row[effectiveSkuIdx] ?? '').trim() : '';
    if (!sku) continue;

    const key = sku.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawCategory = effectiveCatIdx !== -1 ? String(row[effectiveCatIdx] ?? '').trim() : '';
    const { categoryIds, invalidTokens } = resolveCategoryIds(rawCategory, categoriesList);
    const categoryId = categoryIds.length > 0 ? categoryIds[0] : null;

    const rawStore = effectiveStoreIdx !== -1 ? String(row[effectiveStoreIdx] ?? '').trim() : '';
    const storeId = rawStore ? resolveStoreId(rawStore, storesList) : null;

    parsed.push({
      sku,
      rawCategory,
      categoryId,
      categoryIds,
      invalidCategoryTokens: invalidTokens,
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
 * Download a sample Excel template including Store ID, SKU, and Category ID.
 */
export const downloadFullGiftCardSampleExcel = () => {
  const sampleRows = [
    ['Store ID', 'SKU', 'Category ID'],
    [1, 'EGCGBAB001', 1],
    [2, 'EGCGBASS001', 2]
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(sampleRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'GiftCards');
  XLSX.writeFile(workbook, 'gift_cards_full_sample.xlsx');
};
