import React, { useState, useEffect } from 'react';
import {
  Search,
  ChevronRight,
  ShoppingBag,
  CheckCircle2,
  Clock,
  Coins,
  Eye,
  ArrowLeft,
  Loader2
} from 'lucide-react';
import { orderService } from '../services/adminService';

const OrdersView = ({ orders: mockOrders }) => {
  const [ordersList, setOrdersList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [stats, setStats] = useState({
    totalOrders: 0,
    completeCount: 0,
    processingCount: 0,
    failedCount: 0,
    totalVolume: 0
  });
  const [fetchingDetailId, setFetchingDetailId] = useState(null);

  const handleViewOrder = async (orderId) => {
    setFetchingDetailId(orderId);
    try {
      const res = await orderService.getOrderById(orderId);
      if (res && res.success && res.result && res.result.data) {
        setSelectedOrder(res.result.data);
      } else {
        const fallback = ordersList.find(o => o.id === orderId);
        if (fallback) setSelectedOrder(fallback);
      }
    } catch (err) {
      console.error('Fetch order detail error:', err);
      const fallback = ordersList.find(o => o.id === orderId);
      if (fallback) setSelectedOrder(fallback);
    } finally {
      setFetchingDetailId(null);
    }
  };

  const fetchOrders = async () => {
    setLoading(true);
    try {
      let apiStatus = undefined;
      if (statusFilter === 'Complete') apiStatus = 2;
      else if (statusFilter === 'Processing') apiStatus = 1;
      else if (statusFilter === 'Failed') apiStatus = 4;
      else if (statusFilter === 'Cancelled') apiStatus = 3;
      else if (statusFilter === 'Pending') apiStatus = 0;
      else if (statusFilter === 'Refunded') apiStatus = 5;

      const params = {
        page,
        limit: 10,
        status: apiStatus,
      };

      if (searchTerm.trim() !== '') {
        if (/^\d+$/.test(searchTerm.trim())) {
          params.order_id = Number(searchTerm.trim());
        } else if (searchTerm.trim().startsWith('ORDER_') || searchTerm.trim().startsWith('AAJ')) {
          params.woohoo_reference_no = searchTerm.trim();
        } else {
          params.user = searchTerm.trim();
        }
      }

      const response = await orderService.getOrders(params);
      if (response && response.success && response.result) {
        setOrdersList(response.result.data || []);
        if (response.result.pagination) {
          setTotalPages(response.result.pagination.totalPages || 1);
          setTotalOrders(response.result.pagination.total || 0);
        }
        if (response.result.stats) {
          setStats(response.result.stats);
        } else {
          const fallbackStats = {
            totalOrders: response.result.pagination?.total || response.result.data?.length || 0,
            completeCount: (response.result.data || []).filter(o => o.status === 'Complete' || o.status === 2).length,
            processingCount: (response.result.data || []).filter(o => o.status === 'Processing' || o.status === 1).length,
            failedCount: (response.result.data || []).filter(o => o.status === 'Failed' || o.status === 4).length,
            totalVolume: (response.result.data || []).reduce((sum, o) => sum + (parseFloat(String(o.amount || '0').replace(/[^0-9.]/g, '')) || 0), 0)
          };
          setStats(fallbackStats);
        }
      }
    } catch (err) {
      console.error('Fetch orders error:', err);
      if (mockOrders) {
        setOrdersList(mockOrders);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter]);

  const handleSearchSubmit = (e) => {
    e?.preventDefault();
    setPage(1);
    fetchOrders();
  };

  // Bind stat counts from backend API
  const totalCount = stats.totalOrders;
  const completeCount = stats.completeCount;
  const processingCount = stats.processingCount;
  const failedCount = stats.failedCount;
  const totalVolume = stats.totalVolume;

  // If an order is selected, render the full page details view instead of a popup
  if (selectedOrder) {
    return (
      <div className="w-full max-w-full box-border animate-fadeIn relative">
        {/* Navigation Breadcrumb */}
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSelectedOrder(null)}
              className="p-2.5 rounded-full bg-white border border-slate-200 hover:bg-slate-50 hover:shadow-md transition-all active:scale-95 flex items-center justify-center shrink-0 cursor-pointer shadow-sm text-slate-750"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <div>
              <div className="flex items-center gap-1 mb-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Orders</span>
                <ChevronRight className="w-3 h-3 text-slate-350" />
                <span className="text-[10px] font-bold text-[#6D28D9] uppercase tracking-wider">#{selectedOrder.id}</span>
              </div>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">Order #{selectedOrder.id} Details</h2>
            </div>
          </div>
          <button
            onClick={() => setSelectedOrder(null)}
            className="px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-750 font-bold rounded-xl text-xs active:scale-95 transition-all shadow-sm flex items-center gap-2 cursor-pointer"
          >
            Back to Ledger
          </button>
        </div>

        {/* Full Details Container */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          {/* Left panel: Info summary (8 columns) */}
          <div className="lg:col-span-8 space-y-6">
            
            {/* Core details card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm text-left">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-3 mb-4">Transaction Info</h3>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-5 gap-x-4 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Customer Name</p>
                  <p className="font-extrabold text-slate-900 mt-1">{selectedOrder.user_name || selectedOrder.user || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Customer Email</p>
                  <p className="font-extrabold text-slate-900 mt-1 truncate" title={selectedOrder.user_email}>{selectedOrder.user_email || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Phone Number</p>
                  <p className="font-extrabold text-slate-900 mt-1">{selectedOrder.user_phone || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Ordered Date</p>
                  <p className="font-semibold text-slate-700 mt-1">
                    {selectedOrder.created_at ? new Date(selectedOrder.created_at).toLocaleString() : (selectedOrder.timestamp || 'N/A')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Voucher Brand</p>
                  <p className="font-extrabold text-slate-900 mt-1">{selectedOrder.gift_card_name || selectedOrder.brand || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Quantity Purchased</p>
                  <p className="font-extrabold text-slate-900 mt-1">{selectedOrder.quantity || 1} unit(s)</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">SKU Identifier</p>
                  <p className="font-mono font-bold text-slate-650 mt-1">{selectedOrder.sku || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase">Is Self Purchase?</p>
                  <p className="font-bold text-slate-800 mt-1">
                    {selectedOrder.is_self_purchase === 1 ? 'Yes' : 'No'}
                  </p>
                </div>
              </div>
            </div>

            {/* Distributed Card Codes details */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm text-left">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-3 mb-4">Voucher Codes Distributed</h3>
              
              {selectedOrder.woohoo_response?.cards && selectedOrder.woohoo_response.cards.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {selectedOrder.woohoo_response.cards.map((card, idx) => {
                    const cnFormat = card.formats?.find(f => f.key === 'CNONLY')?.value;
                    const cardNumber = card.cardNumber || cnFormat || 'N/A';
                    return (
                      <div key={idx} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                        <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                          <span className="text-xs font-black text-primary uppercase">Card #{idx + 1}</span>
                          <span className="text-[11px] font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-0.5 rounded border border-emerald-200/30">Value: ₹{card.amount}</span>
                        </div>
                        
                        <div>
                          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Card Number / Code</p>
                          <p className="text-xs font-mono font-bold text-slate-800 break-all bg-white border border-slate-150 p-2.5 rounded-lg select-all">{cardNumber}</p>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PIN</p>
                            <p className="text-xs font-mono font-bold text-slate-800 bg-white border border-slate-150 p-2.5 rounded-lg select-all">{card.cardPin || 'N/A'}</p>
                          </div>
                          <div>
                            <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Validity</p>
                            <p className="text-[10px] font-semibold text-slate-700 bg-white border border-slate-150 p-2.5 rounded-lg truncate">
                              {card.validity ? new Date(card.validity).toLocaleDateString() : 'N/A'}
                            </p>
                          </div>
                        </div>
                        
                        {card.barcode && (
                          <div className="pt-2 border-t border-slate-200/50 flex justify-between items-center text-[10px]">
                            <span className="font-bold text-slate-400 uppercase">Barcode</span>
                            <span className="font-mono text-slate-500 select-all truncate max-w-[150px]">{card.barcode}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : selectedOrder.couponCode && selectedOrder.couponCode !== 'N/A' && selectedOrder.couponCode !== 'Pending' ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 max-w-md space-y-2.5">
                  <div>
                    <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Coupon Code</p>
                    <p className="text-xs font-mono font-bold text-slate-800 bg-white border border-slate-150 p-2.5 rounded-lg select-all">{selectedOrder.couponCode}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">PIN</p>
                      <p className="text-xs font-mono font-bold text-slate-800 bg-white border border-slate-150 p-2.5 rounded-lg select-all">{selectedOrder.couponPin || 'N/A'}</p>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Expiry</p>
                      <p className="text-xs font-semibold text-slate-700 bg-white border border-slate-150 p-2.5 rounded-lg">{selectedOrder.couponExpiry || 'N/A'}</p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-50 border border-slate-200 p-8 rounded-xl text-center text-slate-400 font-semibold">
                  No card code distributions recorded for this order.
                </div>
              )}
            </div>
          </div>

          {/* Right panel: Financial summary & Status actions (4 columns) */}
          <div className="lg:col-span-4 space-y-6">
            
            {/* Status overview */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm text-left">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-3 mb-4">Pipeline Status</h3>
              
              <div className="flex flex-col gap-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-bold text-slate-400 uppercase">Process Status</span>
                  <span className={`inline-flex px-3 py-1 rounded-full text-[10px] font-extrabold border ${
                    selectedOrder.status === 'Complete' || selectedOrder.status === 2
                      ? 'bg-emerald-50 text-emerald-600 border-emerald-500/20'
                      : selectedOrder.status === 'Processing' || selectedOrder.status === 1
                      ? 'bg-amber-50 text-amber-600 border-amber-500/20'
                      : 'bg-red-50 text-red-600 border-red-500/20'
                  }`}>
                    {selectedOrder.status === 2 ? 'Complete' : selectedOrder.status === 1 ? 'Processing' : selectedOrder.status}
                  </span>
                </div>
                
                {selectedOrder.woohoo_reference_no && (
                  <div className="flex justify-between items-center text-xs pt-1.5 border-t border-slate-50">
                    <span className="font-semibold text-slate-500">Woohoo Reference</span>
                    <span className="font-mono font-bold text-slate-800">{selectedOrder.woohoo_reference_no}</span>
                  </div>
                )}
                {selectedOrder.woohoo_order_id && (
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-semibold text-slate-500">Woohoo Order ID</span>
                    <span className="font-mono font-bold text-slate-800">{selectedOrder.woohoo_order_id}</span>
                  </div>
                )}
                {selectedOrder.failure_reason && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[10px] font-bold text-red-500 uppercase tracking-wider block mb-1">Failure Reason</span>
                    <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200/50 p-2.5 rounded-lg">
                      {selectedOrder.failure_reason}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Financial ledger */}
            <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 text-left">
              <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider border-b border-slate-100 pb-3 mb-1">Financial Summary</h3>
              
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-500">Subtotal Amount</span>
                  <span className="font-bold text-slate-800">₹{selectedOrder.amount}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-500">Discount Availed</span>
                  <span className="font-bold text-emerald-600">-₹{selectedOrder.discount_amount || selectedOrder.instantDiscount || '0.00'}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-500">Cashback Earned</span>
                  <span className="font-bold text-teal-600">₹{selectedOrder.cashback_amount || selectedOrder.cashback || '0.00'}</span>
                </div>
                <div className="border-t border-slate-100 pt-3 flex justify-between items-center">
                  <span className="font-extrabold text-slate-700">Final Paid Price</span>
                  <span className="text-base font-black text-primary">₹{selectedOrder.payable_amount || selectedOrder.amount}</span>
                </div>
              </div>
            </div>

          </div>

        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full box-border animate-fadeIn relative">
      {/* Header section */}
      <div className="mb-8 flex justify-between items-center flex-wrap gap-4">
        <div className="text-left">
          <div className="flex items-center gap-1 mb-1.5">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Sales
            </span>
            <ChevronRight className="w-3 h-3 text-slate-350" />
            <span className="text-[10px] font-bold text-primary uppercase tracking-wider">
              Orders Ledger
            </span>
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
            Gift Card Orders
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Track transaction purchases, order processing pipelines, and client distributions.
          </p>
        </div>
      </div>

      {/* Stats cards row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8">
        {/* Card 1 */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-[0_4px_20px_0_rgba(109,40,217,0.06)] hover:border-primary transition-all duration-200 text-left">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Orders</span>
            <h3 className="text-2xl font-black text-slate-900">{totalCount}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Purchased gift cards</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
            <ShoppingBag className="w-4.5 h-4.5" />
          </div>
        </div>

        {/* Card 2 */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-[0_4px_20px_0_rgba(16,185,129,0.06)] hover:border-emerald-500 transition-all duration-200 text-left">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Completed Handover</span>
            <h3 className="text-2xl font-black text-emerald-500">{completeCount}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Delivered successfully</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="w-4.5 h-4.5" />
          </div>
        </div>

        {/* Card 3 */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-[0_4px_20px_0_rgba(245,158,11,0.06)] hover:border-amber-500 transition-all duration-200 text-left">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Active / Failed</span>
            <h3 className="text-2xl font-black text-amber-500">
              {processingCount} <span className="text-xs text-red-500 font-bold">/ {failedCount} Failed</span>
            </h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Processing queue status</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center">
            <Clock className="w-4.5 h-4.5" />
          </div>
        </div>

        {/* Card 4 */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center justify-between hover:shadow-[0_4px_20px_0_rgba(13,148,136,0.06)] hover:border-teal-500 transition-all duration-200 text-left">
          <div>
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">Total Volume</span>
            <h3 className="text-2xl font-black text-slate-900 font-sans">₹{totalVolume.toLocaleString('en-IN')}</h3>
            <span className="text-[10px] text-slate-400 block mt-1 font-semibold">Total checkout value</span>
          </div>
          <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center">
            <Coins className="w-4.5 h-4.5" />
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm">
        {/* Filters bar */}
        <div className="p-6 border-b border-slate-100 bg-white flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="relative flex-1 md:max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <Search className="w-4 h-4 text-slate-400" />
            </span>
            <input
              type="text"
              placeholder="Search by order ID, customer name, email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 bg-[#F8FAFC] hover:bg-[#F1F5F9] focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 outline-none transition-all duration-200 text-slate-900 font-medium placeholder-slate-400"
            />
          </form>

          <div className="flex gap-3">
            <select
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-[#F8FAFC] focus:bg-white focus:border-primary outline-none transition-all text-slate-700 font-semibold w-full md:w-44 cursor-pointer"
            >
              <option value="All">All Statuses</option>
              <option value="Pending">Pending (0)</option>
              <option value="Processing">Processing (1)</option>
              <option value="Complete">Complete (2)</option>
              <option value="Cancelled">Cancelled (3)</option>
              <option value="Failed">Failed (4)</option>
              <option value="Refunded">Refunded (5)</option>
            </select>
          </div>
        </div>

        {/* Orders Table */}
        <div className="overflow-x-auto w-full">
          <table className="min-w-full text-left">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-100">
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 pl-6">Order ID</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Customer</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Gift Name</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 text-center">Qty</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Store</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Category</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Total Amount</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 text-center">Reward</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3">Order Placed</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 text-center">Status</th>
                <th className="text-[11px] font-bold text-slate-500 uppercase tracking-wider px-4 py-3 text-center pr-6">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={11} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="w-8 h-8 text-primary animate-spin" />
                      <span className="text-xs font-semibold text-slate-400">Loading orders from server...</span>
                    </div>
                  </td>
                </tr>
              ) : ordersList.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-16 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <ShoppingBag className="w-10 h-10 text-slate-300 opacity-50" />
                      <span className="text-xs font-semibold text-slate-400">No orders recorded matching your criteria.</span>
                    </div>
                  </td>
                </tr>
              ) : (
                ordersList.map((order) => {
                  const status = order.status;
                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-violet-50/50 transition-colors"
                    >
                      <td className="px-4 py-4 pl-6 text-[11px] font-mono font-bold text-primary whitespace-nowrap">
                        #{order.id}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-bold text-slate-800">
                        <div className="flex flex-col text-left">
                          <span>{order.user_name || order.user || 'N/A'}</span>
                          {order.user_email && <span className="text-[9.5px] text-slate-400 font-semibold mt-0.5">{order.user_email}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-bold text-slate-800 text-left">
                        {order.gift_card_name || order.brand}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-bold text-slate-700 text-center">
                        {order.quantity || 1}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-medium text-slate-600 text-left">
                        {order.store || order.brand || 'N/A'}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-[11px] font-medium text-slate-500 text-left">
                        {order.category || 'N/A'}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-xs font-extrabold text-slate-900 text-left">
                        ₹{order.amount || order.payable_amount}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-center">
                        {order.discount_amount && Number(order.discount_amount) > 0 ? (
                          <div className="flex flex-col items-center">
                            <span className="text-xs font-black text-emerald-600">₹{order.discount_amount}</span>
                            <span className="text-[9px] font-bold text-emerald-600/70 uppercase tracking-wider mt-0.5">Inst. Discount</span>
                          </div>
                        ) : order.cashback_amount && Number(order.cashback_amount) > 0 ? (
                          <div className="flex flex-col items-center">
                            <span className="text-xs font-black text-teal-600">₹{order.cashback_amount}</span>
                            <span className="text-[9px] font-bold text-teal-600/70 uppercase tracking-wider mt-0.5">Cashback</span>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-slate-400">None</span>
                        )}
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap text-[10px] text-slate-500 font-semibold text-left">
                        {order.created_at ? new Date(order.created_at).toLocaleDateString() : (order.timestamp || 'N/A')}
                      </td>
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold border ${
                          status === 'Complete' || status === 2
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-500/20'
                            : status === 'Processing' || status === 1
                            ? 'bg-amber-50 text-amber-600 border-amber-500/20'
                            : 'bg-red-50 text-red-600 border-red-500/20'
                        }`}>
                          {status === 2 ? 'Complete' : status === 1 ? 'Processing' : status === 0 ? 'Pending' : status === 3 ? 'Cancelled' : status === 4 ? 'Failed' : status === 5 ? 'Refunded' : status}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-center pr-6 whitespace-nowrap">
                        <button
                          onClick={() => handleViewOrder(order.id)}
                          disabled={fetchingDetailId === order.id}
                          className="p-1.5 bg-primary/5 text-primary hover:bg-primary hover:text-white rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                          title="View Details"
                        >
                          {fetchingDetailId === order.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination controls */}
        {!loading && totalPages > 1 && (
          <div className="p-4 border-t border-slate-100 bg-[#F8FAFC] flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">
              Page {page} of {totalPages} ({totalOrders} total)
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

export default OrdersView;
