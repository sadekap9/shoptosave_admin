import apiClient from './apiClient';

export const bannerService = {
  /**
   * Fetch all banners from the backend
   */
  async getBanners(page = 1, limit = 1000) {
    return apiClient.get(`/banners/list?page=${page}&limit=${limit}`);
  },

  /**
   * Add a new banner (multipart/form-data)
   * @param {Object} data - Banner attributes including image file
   */
  async addBanner(data) {
    const formData = new FormData();
    
    if (data.banner_image) {
      formData.append('banner_image', data.banner_image);
    }
    
    return apiClient.post('/banners/add', formData);
  },

  /**
   * Update a banner's status
   * @param {number|string} id - Banner ID
   * @param {number} status - 1 for active, 0 for inactive
   */
  async updateBannerStatus(id, status) {
    return apiClient.patch(`/banners/status/${id}`, { status });
  }
};

export const categoryService = {
  /**
   * Fetch categories from backend
   */
  async getCategories(page = 1, limit = 1000) {
    return apiClient.get(`/store-categories/admin/list?page=${page}&limit=${limit}`);
  },

  /**
   * Add new category (multipart/form-data)
   */
  async addCategory(name, status, logoFile) {
    const formData = new FormData();
    formData.append('category_name', name);
    formData.append('status', status === 'Active' ? 1 : 0);
    if (logoFile) {
      formData.append('logo', logoFile);
    }
    return apiClient.post('/store-categories/add', formData);
  },

  /**
   * Update category (multipart/form-data)
   */
  async updateCategory(id, name, status, logoFile) {
    const formData = new FormData();
    formData.append('category_name', name);
    formData.append('status', status === 'Active' ? 1 : 0);
    if (logoFile) {
      formData.append('logo', logoFile);
    }
    return apiClient.patch(`/store-categories/update/${id}`, formData);
  },

  /**
   * Delete category
   */
  async deleteCategory(id) {
    return apiClient.delete(`/store-categories/delete/${id}`);
  }
};

export const couponService = {
  /**
   * Fetch paginated coupons/offers from the backend
   * @param {number} page  - Page number (1-based)
   * @param {number} limit - Items per page
   */
  async getCoupons(page = 1, limit = 10) {
    return apiClient.get(`/offers/list?page=${page}&limit=${limit}`);
  },

  /**
   * Add a new coupon/offer
   * @param {Object} data - Coupon fields matching the API payload
   */
  async addCoupon(data) {
    const payload = {
      offer_name: data.offer_name,
      offer_type: Number(data.offer_type),
      value: Number(data.value),
      start_date: data.start_date,
      end_date: data.end_date,
      status: Number(data.status),
    };
    if (data.description) payload.description = data.description;
    if (data.store_id) payload.store_id = Number(data.store_id);
    if (data.gift_card_id) payload.gift_card_id = Number(data.gift_card_id);

    return apiClient.post('/offers/add', payload);
  },

  /**
   * Update an existing coupon/offer
   * @param {number|string} id - Coupon ID
   * @param {Object} data - Coupon fields matching the API payload
   */
  async updateCoupon(id, data) {
    const payload = {
      offer_name: data.offer_name,
      offer_type: Number(data.offer_type),
      value: Number(data.value),
      start_date: data.start_date,
      end_date: data.end_date,
      status: Number(data.status),
      store_id: data.store_id ? Number(data.store_id) : null,
      gift_card_id: data.gift_card_id ? Number(data.gift_card_id) : null,
    };
    if (data.description !== undefined) payload.description = data.description;
    if (data.store_id) {
      payload.store_id = Number(data.store_id);
      payload.gift_card_id = null;
    } else if (data.gift_card_id) {
      payload.gift_card_id = Number(data.gift_card_id);
      payload.store_id = null;
    } else {
      payload.store_id = null;
      payload.gift_card_id = null;
    }

    return apiClient.patch(`/offers/update/${id}`, payload);
  },

  /**
   * Update an existing coupon/offer status
   * @param {number|string} id - Coupon ID
   * @param {number} status - 1 for active, 0 for inactive
   */
  async updateCouponStatus(id, status) {
    return apiClient.patch(`/offers/update-status/${id}`, { status });
  },

  /**
   * Delete a coupon/offer
   * @param {number|string} id - Coupon ID
   */
  async deleteCoupon(id) {
    return apiClient.delete(`/offers/delete/${id}`);
  },
};

export const storeService = {
  /**
   * Fetch stores list from backend
   */
  async getStores(page = 1, limit = 1000) {
    return apiClient.get(`/stores/list?page=${page}&limit=${limit}`);
  },

  /**
   * Register a new store (multipart/form-data)
   */
  async addStore(name, logoFile, status = 'Active') {
    const formData = new FormData();
    formData.append('store_name', name);
    formData.append('status', status === 'Active' || status === 1 || status === '1' ? 1 : 0);
    if (logoFile) {
      formData.append('logo', logoFile);
    }
    return apiClient.post('/stores/add', formData);
  },

  /**
   * Update store details (multipart/form-data)
   */
  async updateStore(id, name, logoFile, status) {
    const formData = new FormData();
    formData.append('store_name', name);
    formData.append('status', status === 'Active' ? 1 : 0);
    if (logoFile) {
      formData.append('logo', logoFile);
    }
    return apiClient.patch(`/stores/update/${id}`, formData);
  },

  /**
   * Add a voucher/gift card mapping to a store
   */
  async addVoucher(storeId, sku, categoryIdsOrId, giftcardImage) {
    const formData = new FormData();
    const ids = (Array.isArray(categoryIdsOrId) ? categoryIdsOrId : String(categoryIdsOrId ?? '').split(','))
      .map((id) => Number(String(id ?? '').trim()))
      .filter((id) => Number.isInteger(id) && id > 0);
    formData.append('store_id', Number(storeId));
    formData.append('sku', sku.trim());
    if (ids.length > 0) {
      formData.append('category_id', ids[0]);
      formData.append('category_ids', ids.join(','));
    }
    if (giftcardImage) {
      formData.append('giftcard_image', giftcardImage);
    }
    return apiClient.post('/gift-cards/add', formData);
  },

  /**
   * Update voucher/gift card mapping
   */
  async updateVoucher(id, storeId, sku, categoryIdsOrId, giftcardImage, giftCardName) {
    const formData = new FormData();
    const ids = (Array.isArray(categoryIdsOrId) ? categoryIdsOrId : String(categoryIdsOrId ?? '').split(','))
      .map((cid) => Number(String(cid ?? '').trim()))
      .filter((cid) => Number.isInteger(cid) && cid > 0);
    formData.append('store_id', Number(storeId));
    formData.append('sku', sku.trim());
    if (ids.length > 0) {
      formData.append('category_id', ids[0]);
      formData.append('category_ids', ids.join(','));
    }
    if (giftCardName !== undefined && giftCardName !== null && String(giftCardName).trim() !== '') {
      formData.append('gift_card_name', String(giftCardName).trim());
    }
    if (giftcardImage) {
      formData.append('giftcard_image', giftcardImage);
    }
    return apiClient.patch(`/gift-cards/update/${id}`, formData);
  },

  /**
   * Update only the gift card name by ID
   */
  async updateGiftCardName(id, giftCardName) {
    return apiClient.patch(`/gift-cards/update/${id}`, {
      gift_card_name: String(giftCardName || '').trim()
    });
  },

  /**
   * Get synced products/vouchers from Woohoo
   */
  async getSyncedProducts(page = 1, limit = 5000) {
    return apiClient.get(`/woohoo/products?page=${page}&limit=${limit}`);
  },

  /**
   * Get mapped vouchers/gift cards for a store
   */
  async getStoreVouchers(storeId, page = 1, limit = 1000) {
    return apiClient.get(`/gift-cards/store/${storeId}?page=${page}&limit=${limit}`);
  },

  /**
   * Fetch all gift cards in the catalog
   */
  async getGiftCards(page = 1, limit = 1000) {
    return apiClient.get(`/gift-cards/admin/list?page=${page}&limit=${limit}`);
  },

  /**
   * Fetch a single gift card details by ID (Admin)
   */
  async getGiftCardById(id) {
    return apiClient.get(`/gift-cards/${id}`);
  },


  /**
   * Delete a gift card mapping from a store
   */
  async deleteVoucher(id) {
    return apiClient.delete(`/gift-cards/delete/${id}`);
  },

  /**
   * Delete a store
   */
  async deleteStore(id) {
    return apiClient.delete(`/stores/delete/${id}`);
  },

  /**
   * Fetch Woohoo product catalog details by SKU (requires custom Woohoo Bearer Token)
   */
  async getWoohooProductBySku(sku, woohooToken) {
    return apiClient.get(`/woohoo/catalog/products/${sku}`, {
      headers: {
        'Authorization': `Bearer ${woohooToken}`
      }
    });
  },

  /**
   * Fetch Woohoo2 product catalog details by SKU (requires custom Woohoo2 Bearer Token)
   */
  async getWoohoo2ProductBySku(sku, woohooToken) {
    return apiClient.get(`/woohoo2/catalog/products/${sku}`, {
      headers: {
        'Authorization': `Bearer ${woohooToken}`
      }
    });
  },

  /**
   * Generate Woohoo authorization code
   */
  async generateWoohooCode() {
    return apiClient.post('/woohoo/auth/generate-code');
  },

  /**
   * Generate Woohoo2 authorization code
   */
  async generateWoohoo2Code() {
    return apiClient.post('/woohoo2/auth/generate-code');
  },

  /**
   * Generate Woohoo bearer token using authorization code
   */
  async generateWoohooToken(authorizationCode) {
    return apiClient.post('/woohoo/auth/generate-token', {
      authorizationCode
    });
  },

  /**
   * Generate Woohoo2 bearer token using authorization code
   */
  async generateWoohoo2Token(authorizationCode) {
    return apiClient.post('/woohoo2/auth/generate-token', {
      authorizationCode
    });
  },

  /**
   * Update gift card status (uses standard admin login token)
   */
  async updateGiftCardStatus(id, status) {
    return apiClient.patch(`/gift-cards/update/${id}`, { status });
  }
};

export const subadminService = {
  /**
   * Fetch sub-admins list from backend
   */
  async getSubAdmins(page = 1, limit = 1000) {
    return apiClient.get(`/sub-admin/list?page=${page}&limit=${limit}`);
  },

  /**
   * Add a new sub-admin
   */
  async addSubAdmin(name, email, phone, password, status = 'Active', menuAccess = null) {
    const payload = {
      name,
      email,
      phone,
      password,
      is_active: status === 'Active' ? 1 : 0
    };
    if (Array.isArray(menuAccess)) {
      payload.menu_access = menuAccess;
    }
    return apiClient.post('/sub-admin/add', payload);
  },

  /**
   * Update sub-admin details
   */
  async updateSubAdmin(id, name, email, phone, password, status, menuAccess = null) {
    const payload = {
      name,
      email,
      phone,
      is_active: status === 'Active' ? 1 : 0
    };
    if (password && password.trim() !== '') {
      payload.password = password;
    }
    if (Array.isArray(menuAccess)) {
      payload.menu_access = menuAccess;
    }
    return apiClient.patch(`/sub-admin/update/${id}`, payload);
  },

  /**
   * Delete sub-admin
   */
  async deleteSubAdmin(id) {
    return apiClient.delete(`/sub-admin/delete/${id}`);
  }
};

export const userService = {
  /**
   * Fetch all users from backend
   */
  async getUsers(page = 1, limit = 5000) {
    return apiClient.get(`/user/get-all?page=${page}&limit=${limit}`);
  },

  /**
   * Update user active status
   */
  async updateUserStatus(id, isActive) {
    return apiClient.patch(`/user/status/${id}`, { is_active: isActive });
  }
};

export const orderService = {
  /**
   * Fetch paginated orders from backend (Admin only)
   */
  async getOrders(params = {}) {
    const queryParams = new URLSearchParams();
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
        queryParams.append(key, params[key]);
      }
    });
    return apiClient.get(`/admin/orders?${queryParams.toString()}`);
  },

  /**
   * Fetch full order details by ID (Admin only)
   */
  async getOrderById(id) {
    return apiClient.get(`/admin/order/${id}`);
  }
};

export const disputeService = {
  /**
   * Fetch all disputes for admin (with pagination)
   */
  async getDisputes(page = 1, limit = 10) {
    return apiClient.get(`/disputes/admin/list?page=${page}&limit=${limit}`);
  },

  /**
   * Update dispute status
   */
  async updateDisputeStatus(disputeId, status) {
    return apiClient.patch(`/disputes/${disputeId}/status`, { status: Number(status) });
  }
};

export const sellGiftCardService = {
  /**
   * Fetch all sell gift card requests with filters, search, and pagination
   */
  async getSellRequests(params = {}) {
    const queryParams = new URLSearchParams();
    Object.keys(params).forEach(key => {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
        queryParams.append(key, params[key]);
      }
    });
    return apiClient.get(`/admin/sell-gift-cards?${queryParams.toString()}`);
  },

  /**
   * Fetch details of a specific request
   */
  async getRequestDetails(id) {
    return apiClient.get(`/admin/sell-gift-cards/${id}`);
  },

  /**
   * Approve sell request
   */
  async approveRequest(id, offeredAmount) {
    return apiClient.patch(`/admin/sell-gift-cards/${id}/approve`, {
      offered_amount: Number(offeredAmount)
    });
  },

  /**
   * Reject sell request
   */
  async rejectRequest(id, rejectionReason) {
    return apiClient.patch(`/admin/sell-gift-cards/${id}/reject`, {
      rejection_reason: rejectionReason
    });
  }
};
