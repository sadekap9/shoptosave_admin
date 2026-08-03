import React, { useState, useEffect } from 'react';
import {
  Check,
  X,
  Eye,
  EyeOff,
  Info,
  ChevronRight,
  Gavel,
  Coins,
  CheckSquare,
  Search,
  Filter,
  Calendar,
  Loader2,
  XCircle
} from 'lucide-react';
import { sellGiftCardService, storeService, userService } from '../services/adminService';

const SellRequestsView = ({ triggerToast }) => {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRequests, setTotalRequests] = useState(0);

  // Filters State
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(''); // '' = All, 1 = Pending, 2 = Approved, 3 = Rejected
  const [brand, setBrand] = useState('');
  const [user, setUser] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Dropdown lists
  const [brandsList, setBrandsList] = useState([]);
  const [usersList, setUsersList] = useState([]);

  // Modal / Drawer State
  const [selectedReq, setSelectedReq] = useState(null);
  const [showDetailsDrawer, setShowDetailsDrawer] = useState(false);

  // Actions Dialog State
  const [showApproveDialog, setShowApproveDialog] = useState(false);
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [actionReq, setActionReq] = useState(null);
  const [offeredAmount, setOfferedAmount] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // View toggle for masking
  const [showPins, setShowPins] = useState({}); // maps requestId -> boolean

  // Stat Cards values (computed locally based on list/filters or simple totals)
  const [stats, setStats] = useState({
    pendingCount: 0,
    totalFaceValue: 0,
    totalPayoutValue: 0
  });

  // Helper: Mask Card Number (e.g. 1234 **** **** 5678)
  const maskCardNumber = (num) => {
    if (!num) return '';
    const cleanNum = num.replace(/\s+/g, '');
    if (cleanNum.length <= 8) return '**** ' + cleanNum.slice(-4);
    return cleanNum.slice(0, 4) + ' **** **** ' + cleanNum.slice(-4);
  };

  // Helper: Calculate fee percentage
  const getFeePercentage = (req) => {
    if (req.offered_amount !== null && req.offered_amount !== undefined) {
      const cardAmt = parseFloat(req.card_amount) || 0;
      const offeredAmt = parseFloat(req.offered_amount) || 0;
      if (cardAmt > 0) {
        return Math.round((1 - offeredAmt / cardAmt) * 100);
      }
    }
    const brandName = (req.brand_name || '').toLowerCase();
    if (brandName.includes('amazon')) return 3;
    if (brandName.includes('flipkart')) return 5;
    if (brandName.includes('myntra')) return 8;
    if (brandName.includes('zomato')) return 6;
    if (brandName.includes('swiggy')) return 5;
    if (brandName.includes('nykaa')) return 7;
    return 8; // default
  };

  // Helper: Calculate Payout Amount
  const getPayoutAmount = (req) => {
    if (req.offered_amount !== null && req.offered_amount !== undefined) {
      return parseFloat(req.offered_amount) || 0;
    }
    const cardAmt = parseFloat(req.card_amount) || 0;
    const feePercent = getFeePercentage(req);
    return cardAmt - (cardAmt * feePercent / 100);
  };

  // Fetch filter metadata (brands and users)
  const fetchMetadata = async () => {
    try {
      const [brandsRes, usersRes] = await Promise.all([
        storeService.getGiftCards(1, 1000),
        userService.getUsers()
      ]);
      
      if (brandsRes?.success && brandsRes?.result?.data) {
        const dataVal = brandsRes.result.data;
        const fetchedBrands = Array.isArray(dataVal) ? dataVal : (dataVal.giftCards || []);
        setBrandsList(fetchedBrands);
      }
      if (usersRes?.success && usersRes?.result) {
        const usersData = usersRes.result.data || usersRes.result;
        setUsersList(Array.isArray(usersData) ? usersData : []);
      }
    } catch (err) {
      console.error('Error fetching filter metadata:', err);
    }
  };

  // Fetch Requests
  const fetchRequests = async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 10,
        search,
        status,
        brand,
        user,
        start_date: startDate,
        end_date: endDate
      };
      const response = await sellGiftCardService.getSellRequests(params);
      if (response?.success && response?.result) {
        const fetchedData = response.result.data || [];
        setRequests(fetchedData);
        if (response.result.pagination) {
          setTotalPages(response.result.pagination.totalPages || 1);
          setTotalRequests(response.result.pagination.total || 0);
        }

        // Calculate stats
        let pending = 0;
        let faceVal = 0;
        let payoutVal = 0;

        fetchedData.forEach(r => {
          if (r.status === 1) pending++;
          faceVal += parseFloat(r.card_amount) || 0;
          payoutVal += getPayoutAmount(r);
        });

        setStats({
          pendingCount: pending,
          totalFaceValue: faceVal,
          totalPayoutValue: payoutVal
        });
      }
    } catch (err) {
      console.error('Fetch sell requests error:', err);
      triggerToast(err.message || 'Failed to fetch sell requests', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMetadata();
  }, []);

  useEffect(() => {
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, status, brand, user, startDate, endDate]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    fetchRequests();
  };

  const handleResetFilters = () => {
    setSearch('');
    setStatus('');
    setBrand('');
    setUser('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  // Open Approve Dialog
  const handleOpenApprove = (req) => {
    setActionReq(req);
    const projectedPayout = getPayoutAmount(req);
    setOfferedAmount(projectedPayout.toString());
    setShowApproveDialog(true);
  };

  // Submit Approval
  const handleConfirmApprove = async () => {
    if (!offeredAmount || parseFloat(offeredAmount) <= 0) {
      triggerToast('Please specify a valid offered payout amount', 'warning');
      return;
    }
    setActionLoading(true);
    try {
      const response = await sellGiftCardService.approveRequest(actionReq.id, offeredAmount);
      if (response?.success) {
        triggerToast('Gift card request approved and payout credited successfully!', 'success');
        setShowApproveDialog(false);
        fetchRequests();
        if (selectedReq && selectedReq.id === actionReq.id) {
          setShowDetailsDrawer(false);
        }
      }
    } catch (err) {
      console.error('Approve request error:', err);
      triggerToast(err.message || 'Failed to approve request', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Open Reject Dialog
  const handleOpenReject = (req) => {
    setActionReq(req);
    setRejectionReason('');
    setShowRejectDialog(true);
  };

  // Submit Rejection
  const handleConfirmReject = async () => {
    if (!rejectionReason.trim()) {
      triggerToast('Please provide a rejection reason', 'warning');
      return;
    }
    setActionLoading(true);
    try {
      const response = await sellGiftCardService.rejectRequest(actionReq.id, rejectionReason);
      if (response?.success) {
        triggerToast('Gift card request rejected successfully.', 'success');
        setShowRejectDialog(false);
        fetchRequests();
        if (selectedReq && selectedReq.id === actionReq.id) {
          setShowDetailsDrawer(false);
        }
      }
    } catch (err) {
      console.error('Reject request error:', err);
      triggerToast(err.message || 'Failed to reject request', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle mask/unmask PIN
  const togglePinVisibility = (id) => {
    setShowPins(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const getStatusBadge = (statusVal) => {
    switch (statusVal) {
      case 1:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-full bg-amber-50 text-amber-600 border border-amber-200/50">
            🟡 Pending
          </span>
        );
      case 2:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200/50">
            🟢 Approved
          </span>
        );
      case 3:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold rounded-full bg-red-50 text-red-600 border border-red-200/50">
            🔴 Rejected
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div className="w-full max-w-full box-border animate-fadeIn relative text-left">
      {/* Header section */}
      <div className="mb-8 flex justify-between items-center flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-1 mb-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Management
            </span>
            <ChevronRight className="w-3 h-3 text-slate-355" />
            <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
              Sell Gift Cards
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Sell Gift Card Requests
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Review user resell submissions, verify voucher codes, credit payouts, or reject claims.
          </p>
        </div>
      </div>

      {/* Security stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 mb-8">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-md transition-all duration-200">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Awaiting Review</span>
            <h3 className="text-2xl font-black text-slate-900">{stats.pendingCount}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Active pending cases</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <Gavel className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-md transition-all duration-200">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Face Value</span>
            <h3 className="text-2xl font-black text-slate-900">₹{stats.totalFaceValue.toLocaleString('en-IN')}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Submitted card collateral</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-50 text-[#8B5CF6] flex items-center justify-center">
            <Coins className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-md transition-all duration-200">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Projected Payouts</span>
            <h3 className="text-2xl font-black text-emerald-500">₹{stats.totalPayoutValue.toLocaleString('en-IN')}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Net user rewards</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-500 flex items-center justify-center">
            <CheckSquare className="w-4.5 h-4.5" />
          </div>
        </div>
      </div>

      {/* Advanced Filters Block */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 mb-6 shadow-xs">
        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-4 flex items-center gap-2">
          <Filter className="w-4.5 h-4.5 text-primary" />
          Filter &amp; Search Ledger
        </h3>
        
        <form onSubmit={handleSearchSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            
            {/* Search Bar */}
            <div className="lg:col-span-2 relative">
              <span className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Search Keywords</span>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Request ID, Customer, Brand..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 pl-9 pr-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-primary focus:bg-white transition-all shadow-2xs"
                />
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
              </div>
            </div>

            {/* Status Filter */}
            <div>
              <span className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-primary focus:bg-white transition-all"
              >
                <option value="">All Statuses</option>
                <option value="1">🟡 Pending</option>
                <option value="2">🟢 Approved</option>
                <option value="3">🔴 Rejected</option>
              </select>
            </div>

            {/* Brand Filter */}
            <div>
              <span className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Brand Catalog</span>
              <select
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-primary focus:bg-white transition-all"
              >
                <option value="">All Brands</option>
                {brandsList.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.gift_card_name || b.brand_name || 'N/A'}
                  </option>
                ))}
              </select>
            </div>

            {/* User Filter */}
            <div>
              <span className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Customer User</span>
              <select
                value={user}
                onChange={(e) => setUser(e.target.value)}
                className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-primary focus:bg-white transition-all"
              >
                <option value="">All Users</option>
                {usersList.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.email}
                  </option>
                ))}
              </select>
            </div>

            {/* Start Date */}
            <div>
              <span className="text-[9px] font-bold text-slate-400 uppercase block mb-1">Start Date</span>
              <div className="relative">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-1.5 px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-primary focus:bg-white transition-all"
                />
              </div>
            </div>

          </div>

          <div className="flex justify-between items-center flex-wrap gap-4 pt-2 border-t border-slate-100">
            <div>
              <span className="text-[10px] text-slate-400 font-bold">
                Showing {requests.length} of {totalRequests} total requests matching filters.
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 bg-slate-100 rounded-xl transition-all cursor-pointer"
              >
                Reset Filters
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold text-white bg-primary hover:bg-primary-dark rounded-xl transition-all shadow-sm cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Main Ledger Table */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto w-full">
          <table className="min-w-full text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-100">
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 pl-6">Request ID</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5">Customer User</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5">Brand</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5">Card Number</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5">PIN</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 text-right">Amount</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 text-center">Fee</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 text-right">Payout</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 text-center">Status</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5">Submitted On</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-5 py-3.5 text-center pr-6">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs font-semibold">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-24 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                      <span className="text-slate-400 font-bold">Loading sell requests...</span>
                    </div>
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-24 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <CheckSquare className="w-12 h-12 text-slate-300 opacity-50" />
                      <span className="text-slate-400 font-bold">No gift card sell-back requests found!</span>
                    </div>
                  </td>
                </tr>
              ) : (
                requests.map((req) => {
                  const requestId = `SRQ-${req.id.toString().padStart(4, '0')}`;
                  const feePercent = getFeePercentage(req);
                  const payoutVal = getPayoutAmount(req);
                  const showPin = !!showPins[req.id];

                  return (
                    <tr key={req.id} className="hover:bg-violet-50/10 transition-colors">
                      {/* ID */}
                      <td className="px-5 py-4 pl-6 font-mono font-bold text-primary whitespace-nowrap">
                        {requestId}
                      </td>

                      {/* Customer User */}
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-slate-800 font-bold">{req.user_name || 'Customer'}</span>
                          <span className="text-[9.5px] text-slate-400 font-bold">{req.user_email}</span>
                        </div>
                      </td>

                      {/* Brand */}
                      <td className="px-5 py-4 whitespace-nowrap text-slate-700">
                        {req.brand_name}
                      </td>

                      {/* Card Number */}
                      <td className="px-5 py-4 whitespace-nowrap font-mono text-[11px] text-slate-500">
                        {maskCardNumber(req.card_number)}
                      </td>

                      {/* PIN */}
                      <td className="px-5 py-4 whitespace-nowrap font-mono text-[11px] text-slate-500">
                        <div className="flex items-center gap-1.5">
                          <span>{showPin ? req.card_pin : '••••'}</span>
                          <button
                            type="button"
                            onClick={() => togglePinVisibility(req.id)}
                            className="p-1 rounded hover:bg-slate-100 text-slate-450 hover:text-slate-800 transition-colors"
                          >
                            {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>

                      {/* Amount */}
                      <td className="px-5 py-4 text-right whitespace-nowrap text-slate-900 font-bold">
                        ₹{parseFloat(req.card_amount).toLocaleString('en-IN')}
                      </td>

                      {/* Processing Fee */}
                      <td className="px-5 py-4 text-center whitespace-nowrap text-slate-400">
                        {feePercent}%
                      </td>

                      {/* Payout */}
                      <td className="px-5 py-4 text-right whitespace-nowrap text-emerald-600 font-extrabold">
                        ₹{payoutVal.toLocaleString('en-IN')}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-4 text-center whitespace-nowrap">
                        {getStatusBadge(req.status)}
                      </td>

                      {/* Submitted On */}
                      <td className="px-5 py-4 whitespace-nowrap text-[10px] text-slate-400">
                        {req.created_at ? new Date(req.created_at).toLocaleString() : 'N/A'}
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-4 text-center pr-6 whitespace-nowrap">
                        <div className="flex justify-center items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedReq(req);
                              setShowDetailsDrawer(true);
                            }}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                            title="View Full Credentials & logs"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>

                          {req.status === 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenApprove(req)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold transition-all cursor-pointer flex items-center gap-0.5 shadow-xs"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenReject(req)}
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-red-200 text-red-500 hover:bg-red-50 font-bold transition-all cursor-pointer flex items-center gap-0.5"
                              >
                                <X className="w-3.5 h-3.5" />
                                Reject
                              </button>
                            </>
                          )}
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
        {!loading && totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-[#F8FAFC] flex items-center justify-between flex-wrap gap-4">
            <span className="text-xs font-semibold text-slate-500">
              Page {page} of {totalPages} ({totalRequests} total submissions)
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

      {/* DRAWER: View Details */}
      {showDetailsDrawer && selectedReq && (
        <div className="fixed inset-0 z-[1500] flex justify-end bg-slate-900/50 backdrop-blur-[1px] animate-fadeIn">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl overflow-y-auto flex flex-col animate-slideLeft text-slate-800">
            {/* Drawer Header */}
            <div className="px-6 py-5 border-b border-slate-100 flex justify-between items-center">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Gavel className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Request Credentials Review
                  </h3>
                  <span className="text-[10px] text-slate-400 font-bold">
                    SRQ-{selectedReq.id.toString().padStart(4, '0')}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setShowDetailsDrawer(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-700 transition-colors"
              >
                <X className="w-5 h-5" strokeWidth={2.5} />
              </button>
            </div>

            {/* Drawer Content */}
            <div className="flex-1 p-6 space-y-6">
              
              {/* User Details Box */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Customer Profile details
                </h4>
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2 text-xs font-semibold">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Full Name:</span>
                    <span className="text-slate-800 font-bold">{selectedReq.user_name || 'Customer'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Registered Email:</span>
                    <span className="text-slate-800">{selectedReq.user_email}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Mobile Phone:</span>
                    <span className="text-slate-800">{selectedReq.user_phone || 'N/A'}</span>
                  </div>
                </div>
              </div>

              {/* Gift Card Details Box */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Voucher Credentials &amp; Financials
                </h4>
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-3 text-xs font-semibold">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Gift Card Brand:</span>
                    <span className="text-slate-800 font-bold">{selectedReq.brand_name}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Card Number:</span>
                    <span className="font-mono text-[11px] text-slate-850 font-bold">{selectedReq.card_number}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-slate-400">Security PIN:</span>
                    <span className="font-mono text-[11px] text-[#8B5CF6] font-extrabold">{selectedReq.card_pin}</span>
                  </div>
                  
                  <div className="border-t border-slate-200/50 my-1" />

                  <div className="flex justify-between">
                    <span className="text-slate-400">Face Value Amount:</span>
                    <span className="text-slate-900 font-bold">₹{parseFloat(selectedReq.card_amount).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Applicable Processing Fee:</span>
                    <span className="text-slate-500">{getFeePercentage(selectedReq)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Fee Amount Deducted:</span>
                    <span className="text-slate-500">₹{(parseFloat(selectedReq.card_amount) * getFeePercentage(selectedReq) / 100).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-450 font-bold">Calculated Payout:</span>
                    <span className="text-emerald-600 font-extrabold text-sm">₹{getPayoutAmount(selectedReq).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* Submission / Status Logs Box */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Request Submission logs
                </h4>
                <div className="bg-slate-50 border border-slate-100 rounded-2xl p-4 space-y-2 text-xs font-semibold">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Request ID:</span>
                    <span className="text-slate-800 font-mono">SRQ-{selectedReq.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Date &amp; Time:</span>
                    <span className="text-slate-700">{selectedReq.created_at ? new Date(selectedReq.created_at).toLocaleString() : 'N/A'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Current Status:</span>
                    <span>{getStatusBadge(selectedReq.status)}</span>
                  </div>

                  {selectedReq.status === 2 && (
                    <>
                      <div className="border-t border-slate-200/50 my-1" />
                      <div className="flex justify-between text-emerald-600">
                        <span>Approved By Admin:</span>
                        <span>#{selectedReq.approved_by || 'System'}</span>
                      </div>
                      <div className="flex justify-between text-emerald-600">
                        <span>Approved At:</span>
                        <span>{selectedReq.approved_at ? new Date(selectedReq.approved_at).toLocaleString() : 'N/A'}</span>
                      </div>
                    </>
                  )}

                  {selectedReq.status === 3 && (
                    <>
                      <div className="border-t border-slate-200/50 my-1" />
                      <div className="flex justify-between text-red-500">
                        <span>Rejected By Admin:</span>
                        <span>#{selectedReq.rejected_by || 'System'}</span>
                      </div>
                      <div className="flex justify-between text-red-500">
                        <span>Rejected At:</span>
                        <span>{selectedReq.rejected_at ? new Date(selectedReq.rejected_at).toLocaleString() : 'N/A'}</span>
                      </div>
                      <div className="flex flex-col text-left text-red-500 mt-1">
                        <span>Rejection Reason:</span>
                        <p className="p-2.5 bg-red-50 rounded-xl mt-1 border border-red-100 font-bold leading-relaxed">{selectedReq.rejection_reason}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>

            </div>

            {/* Drawer Footer Actions */}
            {selectedReq.status === 1 && (
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenReject(selectedReq)}
                  className="flex-1 px-4 py-3 border border-red-200 text-red-500 hover:bg-red-50 font-bold rounded-xl text-xs transition-colors cursor-pointer text-center flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" /> Reject Card Claim
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenApprove(selectedReq)}
                  className="flex-1 px-4 py-3 bg-emerald-500 hover:bg-emerald-600 text-white font-bold rounded-xl text-xs transition-colors shadow-md cursor-pointer text-center flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" /> Approve &amp; Credit Payout
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DIALOG: Approve Request Confirmation */}
      {showApproveDialog && actionReq && (
        <div className="fixed inset-0 z-[1600] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-fadeIn flex flex-col text-slate-800">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-500 flex items-center justify-center">
                <Check className="w-4.5 h-4.5" strokeWidth={2.5} />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">Confirm Gift Card Approval</h3>
            </div>
            
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                By approving this claim, you confirm that the gift card details and balance have been validated. Payout funds will be immediately credited to the user's wallet.
              </p>
              
              <div className="p-4 bg-slate-50 border border-slate-100 rounded-2xl text-xs font-semibold space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Card Value:</span>
                  <span className="text-slate-900">₹{parseFloat(actionReq.card_amount).toLocaleString()}</span>
                </div>
                <div className="flex justify-between font-bold text-slate-800">
                  <span>Standard Payout:</span>
                  <span className="text-emerald-600">₹{getPayoutAmount(actionReq).toLocaleString()}</span>
                </div>
              </div>

              {/* Editable/Confirmatory Payout Amount input */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-455 uppercase tracking-wider block">Offered Payout Amount (₹)</span>
                <input
                  type="number"
                  value={offeredAmount}
                  onChange={(e) => setOfferedAmount(e.target.value)}
                  className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 px-3 text-xs font-bold text-slate-800 focus:outline-none focus:border-emerald-500 focus:bg-white transition-all shadow-2xs"
                  placeholder="Enter final payout amount"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setShowApproveDialog(false)}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleConfirmApprove}
                className="px-5 py-2 text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 rounded-lg transition-colors shadow-md cursor-pointer flex items-center gap-1"
              >
                {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Approve
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIALOG: Reject Request Confirmation */}
      {showRejectDialog && actionReq && (
        <div className="fixed inset-0 z-[1600] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]">
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden animate-fadeIn flex flex-col text-slate-800">
            <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-red-50 text-red-500 flex items-center justify-center">
                <X className="w-4.5 h-4.5" strokeWidth={2.5} />
              </div>
              <h3 className="text-base font-extrabold text-slate-900">Confirm Gift Card Rejection</h3>
            </div>
            
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 leading-relaxed font-semibold">
                Please specify the reason for rejecting this resell request. This reason will be logged and displayed to the user in their transaction history ledger.
              </p>
              
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-455 uppercase tracking-wider block">Rejection Reason</span>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="w-full bg-[#FAFAFC] border border-slate-200 rounded-xl py-2 px-3 text-xs font-semibold text-slate-800 focus:outline-none focus:border-red-500 focus:bg-white transition-all shadow-2xs h-24 resize-none leading-relaxed"
                  placeholder="e.g. Invalid security PIN code, Card already redeemed, Incorrect balance, etc."
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <button
                type="button"
                disabled={actionLoading}
                onClick={() => setShowRejectDialog(false)}
                className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actionLoading}
                onClick={handleConfirmReject}
                className="px-5 py-2 text-xs font-bold text-white bg-red-500 hover:bg-red-600 rounded-lg transition-colors shadow-md cursor-pointer flex items-center gap-1"
              >
                {actionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Confirm &amp; Reject
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SellRequestsView;
