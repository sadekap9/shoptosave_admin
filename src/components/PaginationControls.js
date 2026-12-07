import React from 'react';

const PRESET_LIMITS = [10, 20, 50, 100];
const ALL_LIMIT = 100000;

/**
 * Reusable pagination footer with limit selector (10, 20, 50, 100, All),
 * Show More action, and page navigation controls.
 */
const PaginationControls = ({
  totalItems,
  currentPage,
  itemsPerPage,
  onPageChange,
  onItemsPerPageChange,
  onShowMore,
  itemLabel = 'listings'
}) => {
  if (!totalItems || totalItems <= 0) {
    return null;
  }

  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const hasMore = endIndex < totalItems;
  const isCustomLimit = !PRESET_LIMITS.includes(itemsPerPage) && itemsPerPage < ALL_LIMIT;

  const getPageNumbers = () => {
    const maxButtons = 5;
    if (totalPages <= maxButtons) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    let start = Math.max(1, currentPage - 2);
    let end = Math.min(totalPages, start + maxButtons - 1);
    if (end - start + 1 < maxButtons) {
      start = Math.max(1, end - maxButtons + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  };

  return (
    <div className="px-6 py-4 border-t border-slate-100 bg-[#F8FAFC]/50 flex items-center justify-between flex-wrap gap-3">
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs font-semibold text-slate-500">
          Showing <span className="font-extrabold text-slate-800">{startIndex + 1}</span> to{' '}
          <span className="font-extrabold text-slate-800">{endIndex}</span> of{' '}
          <span className="font-extrabold text-slate-800">{totalItems}</span> {itemLabel}
        </span>

        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-400">Per page:</span>
          <select
            value={itemsPerPage >= ALL_LIMIT ? ALL_LIMIT : itemsPerPage}
            onChange={(e) => onItemsPerPageChange(Number(e.target.value))}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 cursor-pointer"
          >
            {PRESET_LIMITS.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
            {isCustomLimit && (
              <option value={itemsPerPage}>{itemsPerPage}</option>
            )}
            <option value={ALL_LIMIT}>All</option>
          </select>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {hasMore && onShowMore && (
          <button
            type="button"
            onClick={onShowMore}
            className="px-3 py-1.5 rounded-lg border border-primary/30 bg-primary/5 text-primary hover:bg-primary hover:text-white text-xs font-bold transition-all"
          >
            Show More (+{Math.min(20, totalItems - endIndex)})
          </button>
        )}

        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(currentPage - 1, 1))}
              disabled={currentPage === 1}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-650 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              Previous
            </button>
            {getPageNumbers().map((pageNum) => (
              <button
                type="button"
                key={pageNum}
                onClick={() => onPageChange(pageNum)}
                className={`w-8 h-8 rounded-lg text-xs font-extrabold transition-all ${
                  currentPage === pageNum
                    ? 'bg-primary text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-650 hover:bg-slate-50'
                }`}
              >
                {pageNum}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onPageChange(Math.min(currentPage + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-650 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default PaginationControls;
