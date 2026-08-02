import React, { useState, useEffect } from 'react';
import {
  MessageSquare,
  Loader2
} from 'lucide-react';
import { disputeService } from '../services/adminService';

const DisputesView = ({ triggerToast }) => {
  const [disputesList, setDisputesList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalDisputes, setTotalDisputes] = useState(0);

  const fetchDisputes = async () => {
    setLoading(true);
    try {
      const response = await disputeService.getDisputes(page, 10);
      if (response && response.success && response.result) {
        setDisputesList(response.result.data || []);
        if (response.result.pagination) {
          setTotalPages(response.result.pagination.totalPages || 1);
          setTotalDisputes(response.result.pagination.total || 0);
        }
      }
    } catch (err) {
      console.error('Fetch disputes error:', err);
      triggerToast(err.message || 'Failed to fetch disputes from server', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDisputes();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const handleStatusChange = async (disputeId, nextStatus) => {
    setUpdatingId(disputeId);
    try {
      const response = await disputeService.updateDisputeStatus(disputeId, nextStatus);
      if (response && response.success) {
        triggerToast('Dispute status updated successfully', 'success');
        // Update local status state
        setDisputesList(prev =>
          prev.map(d => (d.id === disputeId ? { ...d, status: Number(nextStatus) } : d))
        );
      }
    } catch (err) {
      console.error('Update dispute status error:', err);
      triggerToast(err.message || 'Failed to update dispute status', 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  const getStatusStyles = (status) => {
    switch (status) {
      case 1: // Open
        return 'bg-blue-50 text-blue-600 border-blue-200/50';
      case 2: // In Progress
        return 'bg-amber-50 text-amber-600 border-amber-200/50';
      case 3: // Resolved
        return 'bg-emerald-50 text-emerald-600 border-emerald-200/50';
      case 4: // Closed
        return 'bg-red-50 text-red-600 border-red-200/50';
      default:
        return 'bg-slate-50 text-slate-500 border-slate-150';
    }
  };

  return (
    <div className="w-full max-w-full box-border animate-fadeIn relative">
      {/* Header section */}
      <div className="mb-8 flex justify-between items-center flex-wrap gap-4 text-left">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Customer Disputes
          </h2>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        {/* Table Title bar */}
        <div className="p-6 border-b border-slate-100 bg-white">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-[#6D28D9]" />
            Dispute Cases Ledger
          </h3>
        </div>

        {/* Disputes Table */}
        <div className="overflow-x-auto w-full">
          <table className="min-w-full text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-100">
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 pl-6">ID</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Customer</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Subject</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Message</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Created At</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 text-center pr-6">Status Pipeline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                      <span className="text-xs font-semibold text-slate-400">Loading disputes from server...</span>
                    </div>
                  </td>
                </tr>
              ) : disputesList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <MessageSquare className="w-10 h-10 text-slate-300 opacity-50" />
                      <span className="text-xs font-semibold text-slate-400">No disputes recorded.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                disputesList.map((dispute) => {
                  return (
                    <tr
                      key={dispute.id}
                      className="hover:bg-violet-50/30 transition-colors"
                    >
                      {/* ID */}
                      <td className="px-4 py-4 pl-6 text-[11px] font-mono font-bold text-primary whitespace-nowrap">
                        #{dispute.id}
                      </td>

                      {/* Customer Info */}
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-bold text-slate-800">
                        <div className="flex flex-col text-left">
                          <span>{dispute.user_name || 'N/A'}</span>
                          {dispute.user_email && (
                            <span className="text-[9.5px] text-slate-400 font-semibold mt-0.5">{dispute.user_email}</span>
                          )}
                        </div>
                      </td>

                      {/* Subject */}
                      <td className="px-4 py-4 font-bold text-slate-750">
                        {dispute.subject || 'N/A'}
                      </td>

                      {/* Message */}
                      <td className="px-4 py-4 text-slate-600 max-w-sm break-words leading-relaxed text-[11px]">
                        {dispute.message}
                      </td>

                      {/* Created At */}
                      <td className="px-4 py-4 whitespace-nowrap text-[10px] text-slate-500 font-semibold">
                        {dispute.created_at ? new Date(dispute.created_at).toLocaleString() : 'N/A'}
                      </td>

                      {/* Status Dropdown */}
                      <td className="px-4 py-4 text-center pr-6 whitespace-nowrap">
                        {updatingId === dispute.id ? (
                          <div className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-semibold">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" /> Updating...
                          </div>
                        ) : (
                          <select
                            value={dispute.status}
                            onChange={(e) => handleStatusChange(dispute.id, e.target.value)}
                            className={`px-2.5 py-1 text-[10px] rounded-md font-bold outline-none border cursor-pointer transition-all ${getStatusStyles(dispute.status)}`}
                          >
                            <option value="1" className="bg-white text-blue-600 font-bold">Open</option>
                            <option value="2" className="bg-white text-amber-600 font-bold">In Progress</option>
                            <option value="3" className="bg-white text-emerald-600 font-bold">Resolved</option>
                            <option value="4" className="bg-white text-red-600 font-bold">Closed</option>
                          </select>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {!loading && totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-[#F8FAFC] flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Page {page} of {totalPages} ({totalDisputes} total cases)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page === 1}
                onClick={() => setPage(prev => Math.max(1, prev - 1))}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 transition-all cursor-pointer text-slate-750"
              >
                Previous
              </button>
              <button
                disabled={page === totalPages}
                onClick={() => setPage(prev => Math.min(totalPages, prev + 1))}
                className="px-3.5 py-1.5 text-xs font-bold rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 transition-all cursor-pointer text-slate-750"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DisputesView;
