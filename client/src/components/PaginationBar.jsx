import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * Reusable pagination bar with sliding 5-page window and automatic scroll-to-top.
 */
const PaginationBar = ({
  page,
  totalPages,
  totalItems,
  itemLabel = 'items',
  onPageChange,
  scrollTargetRef,
  activeClassName = 'bg-[#0c2a5e] text-white shadow-2xs',
}) => {
  if (!totalPages || totalPages <= 1) return null;

  const visibleCount = Math.min(5, totalPages);
  const startPage = Math.max(1, Math.min(page - 2, totalPages - visibleCount + 1));

  const handleSelectPage = (nextPage) => {
    const clamped = Math.max(1, Math.min(totalPages, nextPage));
    if (clamped === page) return;

    onPageChange(clamped);

    requestAnimationFrame(() => {
      if (scrollTargetRef?.current) {
        scrollTargetRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      const mainEl = document.querySelector('main');
      if (mainEl && typeof mainEl.scrollTo === 'function') {
        mainEl.scrollTo({ top: 0, behavior: 'smooth' });
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  return (
    <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs flex items-center justify-between flex-wrap gap-3">
      <span className="text-xs text-slate-500 font-medium">
        Showing page <b className="text-slate-800">{page}</b> of <b className="text-slate-800">{totalPages}</b> ({totalItems} total {itemLabel})
      </span>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => handleSelectPage(page - 1)}
          disabled={page === 1}
          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Prev</span>
        </button>

        <div className="flex items-center gap-1">
          {Array.from({ length: visibleCount }, (_, idx) => {
            const num = startPage + idx;
            return (
              <button
                type="button"
                key={num}
                onClick={() => handleSelectPage(num)}
                className={`w-8 h-8 rounded-xl text-xs font-bold transition cursor-pointer ${
                  page === num ? activeClassName : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => handleSelectPage(page + 1)}
          disabled={page === totalPages}
          className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 cursor-pointer"
        >
          <span>Next</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

export default PaginationBar;
