"use client";

import { getTotalSellTransactionCount, getSellTransactionByTransactionId, updateOrderTransactionStatus, getSellTransactionsByDate, deleteSellTransaction, updateShippingImageOnly } from "@/app/firebase/firestore";
import { getSellTransactionPaginatedSimple } from "@/app/firebase/firestorePagination";
import { useState, useEffect, useRef } from "react";
import FlexTable from "@/components/FlexTable";
import { ChevronLeft, ChevronRight } from "lucide-react";
import AddOrderPopup from "@/components/AddOrder";
import Link from "next/link";
import { NavigationLink } from "@/components/providers/navigation-link";
import { OrderStatus, OrderStatusDisplay, STATUS_TRANSITIONS, OrderStatusFilter, PaymentStatus, PaymentStatusDisplay, PaymentStatusFilter, ShippingStatusDisplay, ShippingStatusFilter } from "@/app/firebase/enum"
import Modal from "@/components/modal";
import { ModalTitle } from '@/components/enum';
import ShippingDetailsForm from "@/components/AddShippingDetail";
import PaymentDetailsForm from "@/components/AddPaymentDetail";
import * as XLSX from 'xlsx-js-style';
import { newTransaction, ExcelExportRow } from '@/components/interface';
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from '@/app/contexts/AuthContext';
import { useUserActivity } from "@/hooks/useUserActivity";
import { generateEncryptedTrackingUrl } from "@/lib/encryption-utils";
import { getFile, uploadFile } from "@/app/firebase/storage";
import { compressImage, compressionPresets } from "@/lib/image-compression";
import { toast, Toaster } from 'react-hot-toast';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"

interface ModalState {
  isOpen: boolean;
  title: string;
  message: string;
}

interface ModalState2 {
  isOpen: boolean;
  title: string;
  message: string;
  id: string;
}

const filterTransactionsBySearch = (transactions: any[], searchTerm: string) => {
  const searchLower = searchTerm.toLowerCase().trim();
  if (!searchLower) return transactions;

  return transactions.filter((transaction) => {
    const searchableFields = [
      transaction.transaction_id?.toLowerCase() || '',
      transaction.client_name?.toLowerCase() || '',
      transaction.client_tel?.toLowerCase() || '',
      transaction.client_email?.toLowerCase() || '',
      transaction.tax_id?.toLowerCase() || '',
      transaction.notes?.toLowerCase() || '',
      transaction.shipping_address?.toLowerCase() || '',
      ...(transaction.items?.map((item: any) => item.name?.toLowerCase() || '') || []),
      ...(transaction.items?.map((item: any) => item.sku?.toLowerCase() || '') || [])
    ];

    return searchableFields.some(field => field.includes(searchLower));
  });
};

const filterTransactionsByStatus = (
  transactions: any[],
  statusFilter: OrderStatusFilter,
  paymentStatusFilter: PaymentStatusFilter,
  shippingStatusFilter: ShippingStatusFilter
) => {
  let filtered = transactions;

  if (statusFilter && statusFilter !== OrderStatusFilter.ALL) {
    filtered = filtered.filter((t) => t.status === statusFilter);
  }
  if (paymentStatusFilter && paymentStatusFilter !== PaymentStatusFilter.ALL) {
    filtered = filtered.filter((t) => t.payment_status === paymentStatusFilter);
  }
  if (shippingStatusFilter && shippingStatusFilter !== ShippingStatusFilter.ALL) {
    filtered = filtered.filter((t) => t.shipping_status === shippingStatusFilter);
  }

  return filtered;
};

const updateCachedTransaction = (
  transactions: any[],
  transactionId: string,
  updater: (tx: any) => any
) => transactions.map(tx => (tx.transaction_id === transactionId ? updater(tx) : tx));

const removeCachedTransaction = (transactions: any[], transactionId: string) =>
  transactions.filter(tx => tx.transaction_id !== transactionId);

const refreshCachedTransaction = async (
  transactionId: string,
  isCacheLoaded: boolean,
  setAllTransactionsCache: React.Dispatch<React.SetStateAction<any[]>>
) => {
  if (!isCacheLoaded) return;
  try {
    const fresh = await getSellTransactionByTransactionId(transactionId);
    if (!fresh) return;

    const txId = (fresh as any).transaction_id || (fresh as any).id || transactionId;
    setAllTransactionsCache(prev => {
      const exists = prev.some(t => t.transaction_id === txId);
      if (exists) {
        return updateCachedTransaction(prev, txId, () => ({ ...fresh, transaction_id: txId }));
      }
      return [{ ...fresh, transaction_id: txId }, ...prev];
    });
  } catch (error) {
    console.error("Error refreshing cached transaction:", error);
  }
};

export default function salesPage() {
  const [search, setSearch] = useState(""); // Search input state
  const [data, setDatas] = useState<any>([]); // Current categories
  const [showPopup, setShowPopup] = useState(false); // Add popup visibility
  const [currentPage, setCurrentPage] = useState(1); // Current page number
  const [totaAllData, setTotalAllData] = useState(0); // Total number of categories
  const [totalData, setTotalData] = useState(0); // Total number of categories
  const [totalPages, setTotalPages] = useState(0); // Total number of pages
  const [hasNext, setHasNext] = useState(false); // Has next page
  const [hasPrev, setHasPrev] = useState(false); // Has previous page
  const [loading, setLoading] = useState(false); // Loading state
  const [pageSize, setPageSize] = useState(20); // Default page size is 20
  const [trigger, setTrigger] = useState(false);
  const { hasPermission, currentUser } = useAuth(); // Get hasPermission and currentUser from AuthContext
  const preSearchFiltersRef = useRef<{
    status: OrderStatusFilter;
    payment: PaymentStatusFilter;
    shipping: ShippingStatusFilter;
  } | null>(null);
  
  // Full search cache - stores all transactions for client-side search
  const [allTransactionsCache, setAllTransactionsCache] = useState<any[]>([]);
  const [isCacheLoaded, setIsCacheLoaded] = useState(false);
  const [isLoadingCache, setIsLoadingCache] = useState(false);

  // Track employee activity on sales page
  useUserActivity({
    profile: 'standard', // Employee-optimized intervals (1min clicks, 30s keyboard)
    trackOnClick: true,
    trackOnKeyboard: true, // Track sales data entry
  });

  const [modalState, setModalState] = useState<ModalState>({
    isOpen: false,
    title: "",
    message: "",
  });
   const [modalState2, setModalState2] = useState<ModalState2>({
      isOpen: false,
      title: "",
      message: "",
      id: ""
    });
  const [shippingDetailsModal, setShippingDetailsModal] = useState<{
    isOpen: boolean;
    transactionId: string | null;
    setShippingMethods?: any | null;
    currentShippingDetails?: any;
    orderShippingAddress?: string;
  }>({
    isOpen: false,
    transactionId: null,
    currentShippingDetails: undefined,
    orderShippingAddress: undefined
  });
  const [hoveredRow, setHoveredRow] = useState<string | null>(null);
  const [tooltipPosition, setTooltipPosition] = useState({ x: 0, y: 0 });
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>(OrderStatusFilter.ALL);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatusFilter>(PaymentStatusFilter.ALL);
  const [shippingStatusFilter, setShippingStatusFilter] = useState<ShippingStatusFilter>(ShippingStatusFilter.ALL);
  const [isFilterCollapsed, setIsFilterCollapsed] = useState(true);
  const [dateRange, setDateRange] = useState({
    startDate: new Date(),
    endDate: new Date()
  });
  const [paymentDetailsModal, setPaymentDetailsModal] = useState<{
    isOpen: boolean;
    transactionId: string | null;
    shouldPayAmount: number;
    currentPaymentStatus?: string;
    currentPaymentMethod?: string;
    currentPaymentDetails?: any;
  }>({
    isOpen: false,
    transactionId: null,
    shouldPayAmount: 0,
    currentPaymentStatus: undefined,
    currentPaymentMethod: undefined,
    currentPaymentDetails: undefined
  });
  const [packingModal, setPackingModal] = useState<{
    isOpen: boolean;
    orders: any[];
    loading: boolean;
    currentIndex: number;
    scannedItems: { [key: string]: number }; // product_sku -> quantity
    barcodeInput: string;
    packingImage: string | null;
    uploadingImage: boolean;
    showImageUpload: boolean;
  }>({
    isOpen: false,
    orders: [],
    loading: false,
    currentIndex: 0,
    scannedItems: {},
    barcodeInput: '',
    packingImage: null,
    uploadingImage: false,
    showImageUpload: false
  });

  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Prevent fetching if search is active (client-side pagination handles it)
    if (search.trim() !== "") return;
    // Once cache is loaded, stay fully client-side until refresh
    if (isCacheLoaded) return;

    const fetchData = async () => {
      try {
        setLoading(true);
        const totalAllCount = await getTotalSellTransactionCount(statusFilter, paymentStatusFilter, shippingStatusFilter);
        setTotalAllData(totalAllCount);
        
        const result = await getSellTransactionPaginatedSimple(currentPage, pageSize, statusFilter, paymentStatusFilter, shippingStatusFilter);
        setDatas(result.data);
        setTotalData(result.totalCount);
        setTotalPages(result.totalPages);
        setHasNext(result.hasNext);
        setHasPrev(result.hasPrev);
        setShowPopup(false);
      } catch (error) {
        console.error("Error fetching products:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [pageSize, trigger, statusFilter, paymentStatusFilter, shippingStatusFilter, currentPage, search, isCacheLoaded]);

  // When cache is loaded, all list views become client-side (no more list refetches)
  useEffect(() => {
    if (!isCacheLoaded) return;

    const isSearching = search.trim() !== "";
    const base = allTransactionsCache;

    // Preserve existing behavior:
    // - Search mode ignores status/payment/shipping filters (search-only)
    // - Non-search mode applies status/payment/shipping filters
    const filtered = isSearching
      ? filterTransactionsBySearch(base, search)
      : filterTransactionsByStatus(base, statusFilter, paymentStatusFilter, shippingStatusFilter);

    const totalCount = filtered.length;
    const computedTotalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(Math.max(1, currentPage), computedTotalPages);

    if (safePage !== currentPage) {
      setCurrentPage(safePage);
      return;
    }

    const startIndex = (safePage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const pageData = filtered.slice(startIndex, endIndex);

    setDatas(pageData);
    setTotalData(totalCount);
    setTotalPages(computedTotalPages);
    setHasNext(safePage < computedTotalPages);
    setHasPrev(safePage > 1);
  }, [
    isCacheLoaded,
    allTransactionsCache,
    search,
    statusFilter,
    paymentStatusFilter,
    shippingStatusFilter,
    currentPage,
    pageSize
  ]);

  // Reload cache when data changes (new transaction added, etc.)
  useEffect(() => {
    // Intentionally do NOT clear cache after it's loaded.
    // Goal: after first search fetches all data, avoid list re-fetches until browser refresh.
  }, [trigger]);

  // Handle page size change
  const handlePageSizeChange = async (event: React.ChangeEvent<HTMLSelectElement>) => {
    const newSize = Number(event.target.value);
    setPageSize(newSize);
    setCurrentPage(1);

    // After cache is loaded, paging is fully client-side
    if (isCacheLoaded) return;

    try {
      setLoading(true);
      // Normal pagination (only when cache not loaded)
      const totalCount = await getTotalSellTransactionCount(statusFilter, paymentStatusFilter, shippingStatusFilter);
      setTotalData(totalCount);
      
      const result = await getSellTransactionPaginatedSimple(1, newSize, statusFilter, paymentStatusFilter, shippingStatusFilter);
      setDatas(result.data);
      setTotalPages(result.totalPages);
      setHasNext(result.hasNext);
      setHasPrev(result.hasPrev);
    } catch (error) {
      console.error("Error fetching data:", error);
    } finally {
      setLoading(false);
    }
  };

  // Handle search functionality
  const handleSearch = async () => {
    try {
      setLoading(true);
      if (search.trim() === "") {
        // Reset to paginated behavior when search is cleared
        if (preSearchFiltersRef.current) {
          // Restore filters that were active before search
          setStatusFilter(preSearchFiltersRef.current.status);
          setPaymentStatusFilter(preSearchFiltersRef.current.payment);
          setShippingStatusFilter(preSearchFiltersRef.current.shipping);
          preSearchFiltersRef.current = null;
        } else {
          setStatusFilter(OrderStatusFilter.ALL);
          setPaymentStatusFilter(PaymentStatusFilter.ALL);
          setShippingStatusFilter(ShippingStatusFilter.ALL);
        }
        setCurrentPage(1);

        // If cache is already loaded, stay client-side and do not refetch.
        if (isCacheLoaded) return;

        const totalCount = await getTotalSellTransactionCount(statusFilter, paymentStatusFilter, shippingStatusFilter);
        setTotalData(totalCount);
        
        const result = await getSellTransactionPaginatedSimple(1, pageSize, statusFilter, paymentStatusFilter, shippingStatusFilter);
        setDatas(result.data);
        setTotalPages(result.totalPages);
        setHasNext(result.hasNext);
        setHasPrev(result.hasPrev);
      } else {
        // Capture current filters before entering search (only once per search session)
        if (!preSearchFiltersRef.current) {
          preSearchFiltersRef.current = {
            status: statusFilter,
            payment: paymentStatusFilter,
            shipping: shippingStatusFilter
          };
        }

        // Load all transactions into cache if not already loaded
        let cacheData = allTransactionsCache;
        
        if (!isCacheLoaded && !isLoadingCache) {
          setIsLoadingCache(true);
          try {
            // Fetch all sell transactions (no filters for comprehensive search)
            const allTransactions = await getSellTransactionPaginatedSimple(
              1, 
              5000, // Large number to get all records
              OrderStatusFilter.ALL, 
              PaymentStatusFilter.ALL, 
              ShippingStatusFilter.ALL
            );
            cacheData = allTransactions.data; // Use local variable for immediate access
            setAllTransactionsCache(allTransactions.data);
            setIsCacheLoaded(true);
          } catch (error) {
            console.error("Error loading transaction cache:", error);
            setIsLoadingCache(false);
            setLoading(false);
            return; // Exit if cache loading fails
          } finally {
            setIsLoadingCache(false);
          }
        }

        // Let useEffect handle filtering/slicing once cache is loaded
        setStatusFilter(OrderStatusFilter.ALL);
        setPaymentStatusFilter(PaymentStatusFilter.ALL);
        setShippingStatusFilter(ShippingStatusFilter.ALL);
        setCurrentPage(1);
      }
    } catch (error) {
      console.error("Error during search:", error);
    } finally {
      setLoading(false);
    }
  };

  // Handle next page navigation
  const handleNextPage = async () => {
    if (!hasNext || currentPage >= totalPages) return; // Prevent invalid navigation
    
    const nextPage = currentPage + 1;
    setCurrentPage(nextPage);
    
    // If cache is loaded, the local-mode effect will update the visible data.
    if (isCacheLoaded) return;
    // The server fetch useEffect will handle fetching the new data for regular pagination.
  };

  // Handle previous page navigation
  const handlePrevPage = async () => {
    if (!hasPrev || currentPage <= 1) return; // Prevent invalid navigation
    
    const prevPage = currentPage - 1;
    setCurrentPage(prevPage);
    
    // If cache is loaded, the local-mode effect will update the visible data.
    if (isCacheLoaded) return;
    // The server fetch useEffect will handle fetching the new data for regular pagination.
  };

  const handleStatusChange = async (
    transactionId: string,
    currentStatus: OrderStatus,
    newStatus: OrderStatus
  ) => {
    try {
      setLoading(true);

      await updateOrderTransactionStatus(transactionId, currentStatus, newStatus, currentUser?.displayName || currentUser?.email || 'UNKNOWN');

      setModalState({
        isOpen: true,
        title: ModalTitle.SUCCESS,
        message: "สถานะรายการขายถูกอัปเดตเรียบร้อย"
      });

      // Update cache locally to avoid refetch when cache is loaded
      if (isCacheLoaded) {
        setAllTransactionsCache(prev => updateCachedTransaction(prev, transactionId, tx => ({
          ...tx,
          status: newStatus
        })));
      } else {
        // Fall back to server fetch path
        setTrigger(prev => !prev);
      }
    } catch (error) {
      console.error("Status update error:", error);
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: error instanceof Error
          ? error.message
          : "เกิดข้อผิดพลาดในการอัปเดตสถานะ"
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTransaction = async (transactionId: string) => {

    try {
      setLoading(true);
      
      // Delete transaction (mark as deleted and update status to CANCELLED)
      await deleteSellTransaction(transactionId, true);

      closeModal2();

      // Show success message
      setModalState({
        isOpen: true,
        title: ModalTitle.SUCCESS,
        message: "ลบรายการขายเรียบร้อยแล้ว"
      });

      if (isCacheLoaded) {
        setAllTransactionsCache(prev => removeCachedTransaction(prev, transactionId));
      } else {
        // Refresh data from server path
        setTrigger(prev => !prev);
      }
    } catch (error) {
      console.error("Delete transaction error:", error);
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: error instanceof Error
          ? error.message
          : "เกิดข้อผิดพลาดในการลบรายการขาย"
      });
    } finally {
      setLoading(false);
    }
  };

  const closeModal = (): void => {
    setModalState(prev => ({
      ...prev,
      isOpen: false
    }));
  };

    const closeModal2 = (): void => {
    setModalState2(prev => ({
      ...prev,
      isOpen: false
    }));
  };

  // Update the function to open shipping details modal with current details
  const openShippingDetailsModal = (transactionId: string, shipping_method: string, currentShippingAddress: any, currentShippingDetails?: any) => {
    setShippingDetailsModal({
      isOpen: true,
      transactionId: transactionId,
      setShippingMethods: shipping_method,
      currentShippingDetails: currentShippingDetails,
      orderShippingAddress: currentShippingAddress
    });
  };

  // Function to close shipping details modal
  const closeShippingDetailsModal = () => {
    setShippingDetailsModal({
      isOpen: false,
      transactionId: null,
      setShippingMethods: null,
      currentShippingDetails: undefined
    });
  };

  const openPaymentDetailsModal = (transactionId: string, shouldPayAmount: number, currentPaymentStatus: string, currentPaymentMethod: string, currentPaymentDetails: any) => {
    setPaymentDetailsModal({
      isOpen: true,
      transactionId: transactionId,
      shouldPayAmount: shouldPayAmount,
      currentPaymentStatus: currentPaymentStatus,
      currentPaymentMethod: currentPaymentMethod,
      currentPaymentDetails: currentPaymentDetails
    });
  };

  const closePaymentDetailsModal = () => {
    setPaymentDetailsModal({
      isOpen: false,
      transactionId: null,
      shouldPayAmount: 0,
      currentPaymentStatus: undefined,
      currentPaymentMethod: undefined,
      currentPaymentDetails: undefined
    });
  };

  // Toggle Add Category Popup
  const togglePopup = () => setShowPopup(!showPopup);

  // Toggle Packing Modal
  const togglePackingModal = async () => {
    if (!packingModal.isOpen) {
      setPackingModal({ 
        isOpen: true, 
        orders: [], 
        loading: true, 
        currentIndex: 0,
        scannedItems: {},
        barcodeInput: '',
        packingImage: null,
        uploadingImage: false,
        showImageUpload: false
      });
      try {
        // Fetch orders for packing: either APPROVED or SHIPPING status,
        // with payment COMPLETED and shipping PENDING
        // order status shipping can have any payment status
        const [approvedResult, shippingResult] = await Promise.all([
          getSellTransactionPaginatedSimple(
            1,
            50, // Get up to 50 approved orders
            OrderStatusFilter.APPROVED, 
            PaymentStatusFilter.COMPLETED, 
            ShippingStatusFilter.PENDING
          ),
          getSellTransactionPaginatedSimple(
            1,
            50, // Get up to 50 shipping orders  
            OrderStatusFilter.SHIPPING, 
            PaymentStatusFilter.ALL, 
            ShippingStatusFilter.PENDING
          )
        ]);

        // Combine and deduplicate orders
        const combinedOrders = [...approvedResult.data, ...shippingResult.data];
        const uniqueOrders = combinedOrders.filter((order, index, self) => 
          index === self.findIndex(o => o.transaction_id === order.transaction_id)
        );

        // Sort by created_date descending
        const sortedOrders = uniqueOrders.sort((a, b) => {
          if (!a.created_date || !b.created_date) return 0;
          return b.created_date.toDate().getTime() - a.created_date.toDate().getTime();
        });
        setPackingModal({ 
          isOpen: true, 
          orders: sortedOrders, 
          loading: false, 
          currentIndex: 0,
          scannedItems: {},
          barcodeInput: '',
          packingImage: null,
          uploadingImage: false,
          showImageUpload: false
        });
      } catch (error) {
        console.error("Error fetching packing orders:", error);
        setPackingModal({ 
          isOpen: true, 
          orders: [], 
          loading: false, 
          currentIndex: 0,
          scannedItems: {},
          barcodeInput: '',
          packingImage: null,
          uploadingImage: false,
          showImageUpload: false
        });
      }
    } else {
      setPackingModal({ 
        isOpen: false, 
        orders: [], 
        loading: false, 
        currentIndex: 0,
        scannedItems: {},
        barcodeInput: '',
        packingImage: null,
        uploadingImage: false,
        showImageUpload: false
      });
    }
  };

  const closePackingModal = () => {
    setPackingModal({ 
      isOpen: false, 
      orders: [], 
      loading: false, 
      currentIndex: 0,
      scannedItems: {},
      barcodeInput: '',
      packingImage: null,
      uploadingImage: false,
      showImageUpload: false
    });
  };

  const goToNextOrder = () => {
    setPackingModal(prev => ({
      ...prev,
      currentIndex: prev.currentIndex < prev.orders.length - 1 ? prev.currentIndex + 1 : 0,
      scannedItems: {},
      barcodeInput: '',
      packingImage: null,
      showImageUpload: false
    }));
    // Focus barcode input when switching orders
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 100);
  };

  const goToPrevOrder = () => {
    setPackingModal(prev => ({
      ...prev,
      currentIndex: prev.currentIndex > 0 ? prev.currentIndex - 1 : prev.orders.length - 1,
      scannedItems: {},
      barcodeInput: '',
      packingImage: null,
      showImageUpload: false
    }));
    // Focus barcode input when switching orders
    setTimeout(() => {
      barcodeInputRef.current?.focus();
    }, 100);
  };

  // Barcode scanning logic
  const handleBarcodeInput = (barcode: string) => {
    const currentOrder = packingModal.orders[packingModal.currentIndex];
    if (!currentOrder) return;

    // Find product in current order that matches the barcode
    const matchingProduct = currentOrder.items?.find((item: any) => 
      item.sku === barcode || item.barcode === barcode
    );

    if (matchingProduct) {
      const currentScannedCount = packingModal.scannedItems[matchingProduct.sku] || 0;
      const requiredQuantity = matchingProduct.quantity;

      // Add scanned item (allow over-scanning)
      setPackingModal(prev => ({
        ...prev,
        scannedItems: {
          ...prev.scannedItems,
          [matchingProduct.sku]: currentScannedCount + 1
        },
        barcodeInput: ''
      }));

      // Show appropriate message based on quantity
      if (currentScannedCount + 1 > requiredQuantity) {
        toast.error(`⚠️ ${matchingProduct.name} เกินจำนวนที่ต้องการ! (${currentScannedCount + 1}/${requiredQuantity}) ใช้ปุ่มลดเพื่อแก้ไข`, {
          duration: 3000,
          style: {
            background: '#FEF2F2',
            color: '#DC2626',
            border: '1px solid #FECACA',
          },
        });
      } else if (currentScannedCount + 1 === requiredQuantity) {
        toast.success(`✅ ${matchingProduct.name} สแกนครบแล้ว! (${currentScannedCount + 1}/${requiredQuantity})`, {
          duration: 2000,
          style: {
            background: '#F0FDF4',
            color: '#166534',
            border: '1px solid #BBF7D0',
          },
        });
      } else {
        toast.success(`สแกน ${matchingProduct.name} สำเร็จ (${currentScannedCount + 1}/${requiredQuantity})`, {
          duration: 2000,
        });
      }
    } else {
      toast.error('❌ สินค้าไม่ถูกต้อง! ไม่พบบาร์โค้ดนี้ในออเดอร์', {
        duration: 3000,
        style: {
          background: '#FEF2F2',
          color: '#B91C1C',
          border: '1px solid #FECACA',
        },
      });
      setPackingModal(prev => ({ ...prev, barcodeInput: '' }));
    }
  };

  // Check if all items are scanned correctly (exact quantities, not over-scanned)
  const isOrderFullyScanned = () => {
    const currentOrder = packingModal.orders[packingModal.currentIndex];
    if (!currentOrder || !currentOrder.items) return false;

    return currentOrder.items.every((item: any) => {
      const scannedQty = packingModal.scannedItems[item.sku] || 0;
      return scannedQty === item.quantity; // Exact match required
    });
  };

  // Check if any item is over-scanned
  const hasOverScannedItems = () => {
    const currentOrder = packingModal.orders[packingModal.currentIndex];
    if (!currentOrder || !currentOrder.items) return false;

    return currentOrder.items.some((item: any) => {
      const scannedQty = packingModal.scannedItems[item.sku] || 0;
      return scannedQty > item.quantity;
    });
  };

  // Image upload handler
  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setPackingModal(prev => ({ ...prev, uploadingImage: true }));

    try {
      const compressedFile = await compressImage(file, compressionPresets.document);
      const imagePath = await uploadFile(compressedFile, `packing/${Date.now()}_${file.name}`);
      const imageUrl = await getFile(imagePath);
      
      setPackingModal(prev => ({ 
        ...prev, 
        packingImage: imageUrl,
        uploadingImage: false
      }));
      
      toast.success('อัพโหลดรูปภาพสำเร็จ');
    } catch (error) {
      console.error('Error uploading image:', error);
      setPackingModal(prev => ({ ...prev, uploadingImage: false }));
      toast.error('เกิดข้อผิดพลาดในการอัพโหลดรูปภาพ');
    }
  };

  // Save packing data
  const savePacking = async () => {
    const currentOrder = packingModal.orders[packingModal.currentIndex];
    if (!currentOrder || !packingModal.packingImage) {
      toast.error('กรุณาเลือกรูปภาพสำหรับการแพ็ค');
      return;
    }

    try {
      setPackingModal(prev => ({ ...prev, uploadingImage: true }));

      // Update shipping details with packing image
      await updateShippingImageOnly(currentOrder.id, packingModal.packingImage);

      toast.success('บันทึกข้อมูลการแพ็คสำเร็จ');
      
      // Move to next order or close if this was the last one
      const remainingOrders = packingModal.orders.filter((_, index) => 
        index !== packingModal.currentIndex
      );
      
      if (remainingOrders.length > 0) {
        setPackingModal(prev => ({
          ...prev,
          orders: remainingOrders,
          currentIndex: 0,
          scannedItems: {},
          barcodeInput: '',
          packingImage: null,
          uploadingImage: false,
          showImageUpload: false
        }));
        setTimeout(() => {
          barcodeInputRef.current?.focus();
        }, 100);
      } else {
        closePackingModal();
        toast.success('แพ็คสินค้าทั้งหมดเสร็จสิ้น');
      }
    } catch (error) {
      console.error('Error saving packing data:', error);
      setPackingModal(prev => ({ ...prev, uploadingImage: false }));
      toast.error('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    }
  };

  // Add keyboard navigation for packing modal
  useEffect(() => {
    const handleKeyPress = (event: KeyboardEvent) => {
      if (packingModal.isOpen && packingModal.orders.length > 1) {
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          event.preventDefault();
          goToNextOrder();
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          event.preventDefault();
          goToPrevOrder();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          closePackingModal();
        }
      }
    };

    document.addEventListener('keydown', handleKeyPress);
    return () => {
      document.removeEventListener('keydown', handleKeyPress);
    };
  }, [packingModal.isOpen, packingModal.orders.length]);

  const handleStatusFilterChange = (newStatus: OrderStatusFilter | undefined) => {
    setStatusFilter(newStatus || OrderStatusFilter.ALL);
    setCurrentPage(1);
    // The useEffect will handle fetching new data with the filter
  };

  const handlePaymentStatusFilterChange = (newStatus: PaymentStatusFilter | undefined) => {
    setPaymentStatusFilter(newStatus || PaymentStatusFilter.ALL);
    setCurrentPage(1);
  };

  const handleShippingStatusFilterChange = (newStatus: ShippingStatusFilter | undefined) => {
    setShippingStatusFilter(newStatus || ShippingStatusFilter.ALL);
    setCurrentPage(1);
  };

  // Function to copy encrypted tracking link to clipboard
  const copyEncryptedTrackingLink = async (transactionId: string) => {
    try {
      const encryptedUrl = generateEncryptedTrackingUrl(transactionId);
      await navigator.clipboard.writeText(encryptedUrl);
      
      // // Show success message
      // setModalState({
      //   isOpen: true,
      //   title: ModalTitle.SUCCESS,
      //   message: "คัดลอกลิงก์ติดตามปลอดภัยแล้ว"
      // });

      // Close the dropdown
      const dropdown = document.getElementById(`more-dropdown-${transactionId}`);
      if (dropdown) {
        dropdown.classList.add('hidden');
      }
    } catch (error) {
      console.error('Error copying encrypted tracking link:', error);
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: "เกิดข้อผิดพลาดในการคัดลอกลิงก์ติดตาม"
      });
    }
  };

  const statusButtons: Array<{ value: OrderStatusFilter; label: string }> = [
    { value: OrderStatusFilter.ALL, label: 'ทั้งหมด' },
    { value: OrderStatusFilter.PENDING, label: OrderStatusDisplay.PENDING  },
    { value: OrderStatusFilter.APPROVED, label: OrderStatusDisplay.APPROVED },
    { value: OrderStatusFilter.SHIPPING, label: OrderStatusDisplay.SHIPPING },
    { value: OrderStatusFilter.CANCELLED, label: OrderStatusDisplay.CANCELLED }
  ];

  const paymentStatusButtons: Array<{ value: PaymentStatusFilter; label: string }> = [
    { value: PaymentStatusFilter.ALL, label: 'ทั้งหมด' },
    { value: PaymentStatusFilter.PENDING, label: PaymentStatusDisplay.NONE },
    { value: PaymentStatusFilter.COMPLETED, label: PaymentStatusDisplay.PAID },
    { value: PaymentStatusFilter.PENDING_REFUND, label: PaymentStatusDisplay.PENDING_REFUND },
    { value: PaymentStatusFilter.REFUNDED, label: PaymentStatusDisplay.REFUNDED }
  ];

  const shippingStatusButtons: Array<{ value: ShippingStatusFilter; label: string }> = [
    { value: ShippingStatusFilter.ALL, label: 'ทั้งหมด' },
    { value: ShippingStatusFilter.PENDING, label: ShippingStatusDisplay.PENDING },
    { value: ShippingStatusFilter.SHIPPED, label: ShippingStatusDisplay.SHIPPED }
  ];

  const handleExportToExcel = async () => {
    try {
      setLoading(true);
      // Use the selected date range instead of hardcoded dates
      const allTransactions = await getSellTransactionsByDate(
        dateRange.startDate,
        dateRange.endDate
      );

      const excelData: ExcelExportRow[] = (allTransactions as newTransaction[]).map((transaction, idx) => ({
        'ลำดับ': (idx + 1).toString(),
        'รหัสรายการ': transaction.transaction_id,
        'ชื่อ': transaction.client_name,
        'วันที่': transaction.created_date
          ? new Date(transaction.created_date.toDate()).toLocaleDateString('th-TH', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
          })
          : '-',
        'เลขที่ผู้เสียภาษี': transaction.tax_id,
        'ค่าส่ง': Number(transaction.shipping_cost.toFixed(2)),
        'ยอดรวม': Number(transaction.total_amount_no_vat.toFixed(2)),
        'ภาษีมูลค่าเพิ่ม': Number(transaction.total_vat.toFixed(2)),
        'ยอดสุทธิ': Number(transaction.total_amount.toFixed(2)),
        'สถานะ': OrderStatusDisplay[transaction.status as keyof typeof OrderStatusDisplay] || transaction.status,
        'สร้างโดย': transaction.created_by || '-'
      }));

      // Create worksheet from data
      const ws = XLSX.utils.json_to_sheet(excelData);

      // Add a summary row with Excel SUM formula for 'ยอดสุทธิ'
      const totalRows = excelData.length + 1; // +1 for header row

      excelData.push({
        'ลำดับ': '',
        'รหัสรายการ': '',
        'ชื่อ': 'รวมทั้งหมด',
        'วันที่': '',
        'เลขที่ผู้เสียภาษี': '',
        'ค่าส่ง': { f: `SUM(F3:F${totalRows + 1})` },
        'ยอดรวม': { f: `SUM(G3:G${totalRows + 1})` },
        'ภาษีมูลค่าเพิ่ม': { f: `SUM(H3:H${totalRows + 1})` },
        'ยอดสุทธิ': { f: `SUM(I3:I${totalRows + 1})` },
        'สถานะ': '',
        'สร้างโดย': ''
      });

      // Move the table data below
      XLSX.utils.sheet_add_json(ws, excelData, { origin: "A2", skipHeader: false });

      // add header and merge
      ws['A1'] = {
        t: 's',
        v: `รายการขายระหว่าง ${dateRange.startDate.toLocaleDateString('th-TH')} ถึง ${dateRange.endDate.toLocaleDateString('th-TH')}`,
        s: {
          font: { bold: true, sz: 11 },
          alignment: { horizontal: 'center', vertical: 'center' },
          fill: { patternType: "solid", fgColor: { rgb: "D9D9D9" } }
        }
      };
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Object.keys(excelData[0] || {}).length - 1 } }];

      const colWidths = [
        { wch: 5 },
        { wch: 15 },
        { wch: 60 },
        { wch: 10 },
        { wch: 30 },
        { wch: 10 },
        { wch: 15 },
        { wch: 15 },
        { wch: 15 },
        { wch: 20 },
        { wch: 20 },
      ];
      ws['!cols'] = colWidths;

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "รายการขาย");

      // Generate filename with current date
      const fileName = `รายงานยอดขาย_${dateRange.startDate.toLocaleDateString('th-TH')}_${dateRange.endDate.toLocaleDateString('th-TH')}.xlsx`;

      // Save file
      XLSX.writeFile(wb, fileName);
    } catch (error) {
      console.error("Error exporting to Excel:", error);
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: "เกิดข้อผิดพลาดในการส่งออกข้อมูล"
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
    <ProtectedRoute module="sales" action="view">
      <Modal
        isOpen={modalState.isOpen}
        onClose={closeModal}
        title={modalState.title}
        message={modalState.message}
      />

      <Modal
        isOpen={modalState2.isOpen}
        onClose={closeModal2}
        title={modalState2.title}
        message={modalState2.message}
        onConfirm={() => handleDeleteTransaction(modalState2.id)}  
        />

      {shippingDetailsModal.isOpen && shippingDetailsModal.transactionId && (
        <ShippingDetailsForm
          transactionId={shippingDetailsModal.transactionId}
          currentShippingMethods={shippingDetailsModal.setShippingMethods}
          currentShippingDetails={shippingDetailsModal.currentShippingDetails?.shipping_details}
          orderShippingAddress={shippingDetailsModal.orderShippingAddress}
          onSubmitSuccess={() => {
            // Close the modal
            closeShippingDetailsModal();
            // Show success modal
            setModalState({
              isOpen: true,
              title: ModalTitle.SUCCESS,
              message: "บันทึกข้อมูลการจัดส่งสำเร็จ"
            });
            // Refresh cache (light) and keep server fallback for non-cached mode
            if (shippingDetailsModal.transactionId) {
              refreshCachedTransaction(shippingDetailsModal.transactionId, isCacheLoaded, setAllTransactionsCache);
            }
            if (!isCacheLoaded) {
              setTrigger(prev => !prev);
            }
          }}
          onCancel={closeShippingDetailsModal}
        />
      )}

      {paymentDetailsModal.isOpen && paymentDetailsModal.transactionId && (
        <PaymentDetailsForm
          transactionId={paymentDetailsModal.transactionId}
          shouldPayAmount={paymentDetailsModal.shouldPayAmount || 0}
          currentPaymentStatus={paymentDetailsModal.currentPaymentStatus || PaymentStatus.PENDING} 
          currentPaymentMethod={paymentDetailsModal.currentPaymentMethod || ""}  
          currentPaymentDetails={paymentDetailsModal.currentPaymentDetails}
          onSubmitSuccess={() => {
            // Close the modal
            closePaymentDetailsModal();

            // Show success modal
            setModalState({
              isOpen: true,
              title: ModalTitle.SUCCESS,
              message: "บันทึกข้อมูลการชำระสำเร็จ"
            });

            // Refresh cache (light) and keep server fallback for non-cached mode
            if (paymentDetailsModal.transactionId) {
              refreshCachedTransaction(paymentDetailsModal.transactionId, isCacheLoaded, setAllTransactionsCache);
            }
            if (!isCacheLoaded) {
              setTrigger(prev => !prev);
            }
          } }
          onCancel={closePaymentDetailsModal}      />
      )}

      {/* Packing Modal */}
      {packingModal.isOpen && (
        <div className="fixed inset-0 flex items-center justify-center z-50"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.5)' }}>
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-4xl w-full mx-4 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
              <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center">
                <span className="mr-2">📦</span>
                แพ็คสินค้า
                {packingModal.orders.length > 1 && !packingModal.loading && (
                  <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">
                    (← → เพื่อนำทาง)
                  </span>
                )}
              </h2>
              <button
                onClick={closePackingModal}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Modal Content - Scrollable */}
            <div className="flex-1 overflow-y-auto p-4">
              {packingModal.loading ? (
                <div className="flex justify-center items-center py-12">
                  <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-orange-600"></div>
                  <span className="ml-3 text-sm text-gray-600 dark:text-gray-400">กำลังโหลด...</span>
                </div>
              ) : packingModal.orders.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-4xl mb-3">📦</div>
                  <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
                    ไม่มีรายการที่ต้องแพ็ค
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    รายการทั้งหมดได้ถูกแพ็คและส่งออกแล้ว
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Order Navigation Header */}
                  <div className="bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg p-3">
                    <div className="flex justify-between items-center mb-2">
                      <h3 className="text-sm font-semibold text-orange-800 dark:text-orange-200">
                        รายการที่ {packingModal.currentIndex + 1} / {packingModal.orders.length}
                      </h3>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={goToPrevOrder}
                          disabled={packingModal.orders.length <= 1}
                          className={`p-1 rounded transition-colors ${
                            packingModal.orders.length <= 1
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                              : 'bg-orange-200 hover:bg-orange-300 text-orange-800'
                          }`}
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                          </svg>
                        </button>
                        <button
                          onClick={goToNextOrder}
                          disabled={packingModal.orders.length <= 1}
                          className={`p-1 rounded transition-colors ${
                            packingModal.orders.length <= 1
                              ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                              : 'bg-orange-200 hover:bg-orange-300 text-orange-800'
                          }`}
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                          </svg>
                        </button>
                      </div>
                    </div>
                    <div className="text-xs text-orange-700 dark:text-orange-300">
                      ทั้งหมด {packingModal.orders.length} ออเดอร์ | มูลค่า {packingModal.orders.reduce((sum, order) => sum + order.total_amount, 0).toLocaleString('th-TH')} บาท
                    </div>
                  </div>

                  {/* Current Order Display */}
                  {(() => {
                    const currentOrder = packingModal.orders[packingModal.currentIndex];
                    if (!currentOrder) return null;
                    
                    return (
                      <div className="border border-orange-300 dark:border-orange-600 rounded-lg p-4 bg-white dark:bg-gray-800">
                        {/* Order Header - Compact */}
                        <div className="flex justify-between items-start mb-4">
                          <div>
                            <NavigationLink 
                              href={`/sales/details/${currentOrder.transaction_id}`}
                              className="text-blue-600 dark:text-blue-400 hover:underline font-mono text-sm font-bold"
                            >
                              {currentOrder.transaction_id}
                            </NavigationLink>
                            {/* <div className="text-xs text-gray-600 dark:text-gray-400 mt-1">
                              {new Date(currentOrder.created_date.toDate()).toLocaleDateString('th-TH')} | {currentOrder.warehouse}
                            </div> */}
                            <div className="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
                              {currentOrder.client_name}
                              <span className={`px-2 py-1 rounded-full text-xs font-semibold ${
                                currentOrder.status === 'APPROVED' 
                                  ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                                  : 'bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200'
                              }`}>
                                {OrderStatusDisplay[currentOrder.status as keyof typeof OrderStatusDisplay] || currentOrder.status}
                              </span>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-lg font-bold text-green-600 dark:text-green-400">
                              {currentOrder.total_amount.toLocaleString('th-TH')} ฿
                            </div>
                          </div>
                        </div>

                        {/* Items List with Scanning Progress */}
                        <div className="border-t border-gray-200 dark:border-gray-700 pt-3">
                          <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-2 flex items-center gap-1">
                            📦 สินค้า ({currentOrder.items.length} รายการ)
                          </h4>
                          <div className="space-y-2">
                            {currentOrder.items.map((item: any, itemIndex: number) => {
                              const scannedCount = packingModal.scannedItems[item.sku] || 0;
                              const isExactlyScanned = scannedCount === item.quantity;
                              const isOverScanned = scannedCount > item.quantity;
                              const isPartiallyScanned = scannedCount > 0 && scannedCount < item.quantity;
                              
                              return (
                                <div key={itemIndex} className={`flex justify-between items-center p-3 rounded-lg text-sm border-2 ${
                                  isExactlyScanned 
                                    ? 'bg-green-50 dark:bg-green-900/20 border-green-300 dark:border-green-600' 
                                    : isOverScanned
                                    ? 'bg-red-50 dark:bg-red-900/20 border-red-300 dark:border-red-600'
                                    : isPartiallyScanned
                                    ? 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-300 dark:border-yellow-600'
                                    : 'bg-gray-50 dark:bg-gray-700 border-gray-200 dark:border-gray-600'
                                }`}>
                                  <div className="flex-1 min-w-0">
                                    <div className="font-medium text-gray-900 dark:text-white truncate flex items-center gap-2">
                                      {isExactlyScanned && <span className="text-green-600">✅</span>}
                                      {isOverScanned && <span className="text-red-600">❌</span>}
                                      {isPartiallyScanned && <span className="text-yellow-600">⏳</span>}
                                      {!scannedCount && <span className="text-gray-400">⭕</span>}
                                      {item.name.includes('บริการติดตั้ง') && <span className="text-blue-600">🔧</span>}
                                      {item.name}
                                    </div>
                                    <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                                      SKU: {item.sku}
                                      {item.name.includes('บริการติดตั้ง') && (
                                        <span className="ml-2 px-1 py-0.5 bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200 rounded text-xs font-medium">
                                          บริการ
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {/* Service completion button for installation services */}
                                    {item.name.includes('บริการติดตั้ง') && !isExactlyScanned && (
                                      <button
                                        onClick={() => {
                                          setPackingModal(prev => ({
                                            ...prev,
                                            scannedItems: {
                                              ...prev.scannedItems,
                                              [item.sku]: item.quantity // Set to exact quantity
                                            }
                                          }));
                                          toast.success(`✅ บริการ ${item.name} เสร็จสิ้น`, { 
                                            duration: 2000,
                                            style: {
                                              background: '#F0FDF4',
                                              color: '#166534',
                                              border: '1px solid #BBF7D0',
                                            },
                                          });
                                        }}
                                        className="px-3 py-1 bg-blue-500 hover:bg-blue-600 text-white rounded-md text-xs font-medium transition-colors flex items-center gap-1"
                                      >
                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                        </svg>
                                        ติดตั้งแล้ว
                                      </button>
                                    )}

                                    {/* Complete button for high quantity items (> 10) when partially scanned */}
                                    {scannedCount > 0 && item.quantity > 10 && !isExactlyScanned && (
                                      <button
                                        onClick={() => {
                                          setPackingModal(prev => ({
                                            ...prev,
                                            scannedItems: {
                                              ...prev.scannedItems,
                                              [item.sku]: item.quantity // Set to exact quantity
                                            }
                                          }));
                                          toast.success(`✅ ${item.name} ครบแล้ว (${item.quantity}/${item.quantity})`, { 
                                            duration: 2000,
                                            style: {
                                              background: '#F0FDF4',
                                              color: '#166534',
                                              border: '1px solid #BBF7D0',
                                            },
                                          });
                                        }}
                                        className="px-3 py-1 bg-green-500 hover:bg-green-600 text-white rounded-md text-xs font-medium transition-colors flex items-center gap-1"
                                      >
                                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                        </svg>
                                        ครบ
                                      </button>
                                    )}

                                    {/* Decrease button - only show if scanned > 0 */}
                                    {scannedCount > 0 && (
                                      <button
                                        onClick={() => {
                                          setPackingModal(prev => ({
                                            ...prev,
                                            scannedItems: {
                                              ...prev.scannedItems,
                                              [item.sku]: Math.max(0, scannedCount - 1)
                                            }
                                          }));
                                          toast.success(`ลดจำนวน ${item.name}`, { duration: 1500 });
                                        }}
                                        className="w-6 h-6 bg-red-500 hover:bg-red-600 text-white rounded-full flex items-center justify-center text-xs font-bold transition-colors"
                                      >
                                        -
                                      </button>
                                    )}
                                    
                                    {/* Count display */}
                                    <div className="text-right">
                                      <div className={`font-bold text-lg ${
                                        isExactlyScanned 
                                          ? 'text-green-600 dark:text-green-400' 
                                          : isOverScanned
                                          ? 'text-red-600 dark:text-red-400'
                                          : isPartiallyScanned
                                          ? 'text-yellow-600 dark:text-yellow-400'
                                          : 'text-gray-600 dark:text-gray-400'
                                      }`}>
                                        {scannedCount}/{item.quantity}
                                        {isOverScanned && <span className="text-xs ml-1 text-red-500">มากเกิน!</span>}
                                      </div>
                                      <div className="text-xs text-gray-600 dark:text-gray-400">
                                        {item.price.toLocaleString('th-TH')} ฿/ชิ้น
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Shipping Info - Compact */}
                        {currentOrder.shipping_address && (
                          <div className="border-t border-gray-200 dark:border-gray-700 pt-3 mt-3">
                            <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-1 flex items-center gap-1">
                              🚚 ที่อยู่จัดส่ง
                            </h4>
                            <div className="text-xs text-gray-600 dark:text-gray-400 p-2 bg-blue-50 dark:bg-blue-900/20 rounded">
                              {currentOrder.shipping_address}
                              {currentOrder.shipping_method && (
                                <div className="mt-1 font-medium">วิธีส่ง: {currentOrder.shipping_method}</div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Shipping Details Form */}
                        {isOrderFullyScanned() && (
                          <div className="border-t border-gray-200 dark:border-gray-700 pt-4 mt-4">
                            <h4 className="text-sm font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
                              � เพิ่มข้อมูลการจัดส่ง
                            </h4>
                            <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                              <ShippingDetailsForm
                                transactionId={currentOrder.transaction_id}
                                currentShippingMethods={currentOrder.shipping_method}
                                currentShippingDetails={currentOrder.shipping_details}
                                orderShippingAddress={currentOrder.shipping_address}
                                onSubmitSuccess={() => {
                                  // Show success message
                                  toast.success('บันทึกข้อมูลการจัดส่งสำเร็จ');
                                  
                                  // Move to next order or close if this was the last one
                                  const remainingOrders = packingModal.orders.filter((_, index) => 
                                    index !== packingModal.currentIndex
                                  );
                                  
                                  if (remainingOrders.length > 0) {
                                    setPackingModal(prev => ({
                                      ...prev,
                                      orders: remainingOrders,
                                      currentIndex: 0,
                                      scannedItems: {},
                                      barcodeInput: '',
                                      packingImage: null,
                                      uploadingImage: false,
                                      showImageUpload: false
                                    }));
                                    setTimeout(() => {
                                      barcodeInputRef.current?.focus();
                                    }, 100);
                                  } else {
                                    closePackingModal();
                                    toast.success('แพ็คสินค้าทั้งหมดเสร็จสิ้น');
                                  }
                                }}
                                onCancel={() => {
                                  // Just refocus on barcode input without closing
                                  setTimeout(() => {
                                    barcodeInputRef.current?.focus();
                                  }, 100);
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* Compact Barcode Scanner Footer */}
            <div className="bg-blue-50 dark:bg-blue-900/20 border-t border-blue-200 dark:border-blue-800 p-3 flex-shrink-0">
              <div className="flex items-center gap-3">
                {/* Scanner Icon & Label */}
                <div className="flex items-center gap-2 text-blue-800 dark:text-blue-200">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h2M4 4h5a3 3 0 013 3v6a3 3 0 01-3 3H9m11-4h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h2M4 4h5a3 3 0 013 3v6a3 3 0 01-3 3H9" />
                  </svg>
                  <span className="text-sm font-semibold">สแกน:</span>
                </div>
                
                {/* Barcode Input */}
                <div className="flex-1">
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    value={packingModal.barcodeInput}
                    onChange={(e) => setPackingModal(prev => ({ ...prev, barcodeInput: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleBarcodeInput(packingModal.barcodeInput);
                      }
                    }}
                    placeholder="แสกนหรือพิมพ์บาร์โค้ดสินค้าแล้วกด Enter"
                    className="w-full px-3 py-2 text-sm border border-blue-300 dark:border-blue-600 rounded focus:ring-1 focus:ring-blue-500 focus:border-transparent dark:bg-gray-700 dark:text-white font-mono"
                    autoComplete="off"
                  />
                </div>
                
                {/* Add & Focus Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleBarcodeInput(packingModal.barcodeInput)}
                    disabled={!packingModal.barcodeInput.trim()}
                    className="px-3 py-2 text-sm bg-blue-600 hover:bg-blue-700 disabled:bg-gray-400 text-white rounded transition-colors"
                  >
                    เพิ่ม
                  </button>
                  <button
                    onClick={() => {
                      if (barcodeInputRef.current) {
                        barcodeInputRef.current.focus();
                      }
                    }}
                    className="px-2 py-2 bg-green-600 text-white rounded hover:bg-green-700 transition-colors"
                    title="เปิดการสแกน"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </button>
                </div>
                
                {/* Progress Indicator */}
                {packingModal.orders[packingModal.currentIndex] && (
                  <div className="flex items-center gap-2 text-sm">
                    <span className="text-blue-800 dark:text-blue-200 font-medium">
                      {Object.keys(packingModal.scannedItems).filter(sku => {
                        const currentOrder = packingModal.orders[packingModal.currentIndex];
                        const item = currentOrder.items.find((item: any) => item.sku === sku);
                        const scannedCount = packingModal.scannedItems[sku] || 0;
                        return item && scannedCount === item.quantity; // Exact match only
                      }).length}/{packingModal.orders[packingModal.currentIndex].items.length}
                    </span>
                    <div className="w-12 bg-gray-200 dark:bg-gray-600 rounded-full h-2">
                      <div 
                        className={`h-2 rounded-full transition-all duration-300 ${
                          hasOverScannedItems() ? 'bg-red-500' : 'bg-blue-600'
                        }`}
                        style={{ 
                          width: `${packingModal.orders[packingModal.currentIndex] ? (Object.keys(packingModal.scannedItems).filter(sku => {
                            const currentOrder = packingModal.orders[packingModal.currentIndex];
                            const item = currentOrder.items.find((item: any) => item.sku === sku);
                            const scannedCount = packingModal.scannedItems[sku] || 0;
                            return item && scannedCount === item.quantity; // Exact match only
                          }).length / packingModal.orders[packingModal.currentIndex].items.length) * 100 : 0}%` 
                        }}
                      ></div>
                    </div>
                    {hasOverScannedItems() && (
                      <span className="text-xs text-red-600 dark:text-red-400 font-medium">เกิน</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer - Always visible */}
            <div className="flex justify-between items-center p-3 border-t border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 flex-shrink-0">
              {packingModal.orders.length > 0 && !packingModal.loading ? (
                <>
                  {/* Left side - Previous button */}
                  <button
                    onClick={goToPrevOrder}
                    disabled={packingModal.orders.length <= 1}
                    className={`flex items-center gap-1 px-3 py-1 text-sm rounded transition-colors ${
                      packingModal.orders.length <= 1
                        ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                        : 'bg-orange-500 hover:bg-orange-600 text-white'
                    }`}
                  >
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                    </svg>
                    ก่อนหน้า
                  </button>

                  {/* Center - Order counter */}
                  <div className="text-center">
                    <div className="text-xs text-gray-600 dark:text-gray-400">
                      ออเดอร์ {packingModal.currentIndex + 1}/{packingModal.orders.length}
                    </div>
                  </div>

                  {/* Right side - Next and Close buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={goToNextOrder}
                      disabled={packingModal.orders.length <= 1}
                      className={`flex items-center gap-1 px-3 py-1 text-sm rounded transition-colors ${
                        packingModal.orders.length <= 1
                          ? 'bg-gray-200 text-gray-400 cursor-not-allowed'
                          : 'bg-orange-500 hover:bg-orange-600 text-white'
                      }`}
                    >
                      ถัดไป
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                    <button
                      onClick={closePackingModal}
                      className="px-3 py-1 text-sm bg-gray-500 hover:bg-gray-600 text-white rounded transition-colors"
                    >
                      ปิด
                    </button>
                  </div>
                </>
              ) : (
                /* Simple close button when no orders or loading */
                <div className="w-full flex justify-end">
                  <button
                    onClick={closePackingModal}
                    className="px-3 py-1 text-sm bg-gray-500 hover:bg-gray-600 text-white rounded transition-colors"
                  >
                    ปิด
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto p-5">
        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between mb-4 gap-2">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">รายการขาย</h1>
            <h2 className="text-lg font-semibold text-gray-700 dark:text-gray-300">
              จำนวน {totaAllData} รายการ
            </h2>
          </div>
          <div className="flex gap-2">
            {hasPermission('sales', 'view') && (
              <button
                onClick={togglePackingModal}
                className="text-white py-3 px-4 sm:px-6 rounded-lg bg-gradient-to-r from-orange-600 to-orange-700 hover:from-orange-700 hover:to-orange-800 dark:from-orange-500 dark:to-orange-600 dark:hover:from-orange-600 dark:hover:to-orange-700 transition-all duration-300 shadow-lg hover:shadow-xl transform hover:scale-105 font-semibold tracking-wide text-sm sm:text-base whitespace-nowrap"
              >
                แพ็คสินค้า
              </button>
            )}
            {hasPermission('sales', 'create') && (
              <button
                onClick={togglePopup}
                className="text-white py-3 px-4 sm:px-6 rounded-lg bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-800 hover:to-slate-900 dark:from-slate-600 dark:to-slate-700 dark:hover:from-slate-700 dark:hover:to-slate-800 transition-all duration-300 shadow-lg hover:shadow-xl transform hover:scale-105 font-semibold tracking-wide text-sm sm:text-base whitespace-nowrap"
              >
                เพิ่มรายการขาย
              </button>
            )}
          </div>
        </div>

        {/* Enhanced Search and Filter Section */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg border border-gray-200 dark:border-gray-700 p-6 mb-6 backdrop-blur-sm">
          {/* Search Section */}
          <div className="mb-6 pb-6 border-b border-gray-200 dark:border-gray-700">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
              {/* Search Input */}
              <div className="flex-1 max-w-lg">
                <label className="flex items-center text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                  <div className="p-1.5 bg-gradient-to-r from-purple-500 to-pink-600 rounded-lg mr-2">
                    <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                    </svg>
                  </div>
                  ค้นหาข้อมูลแบบเต็มรูปแบบ
                  {isCacheLoaded && (
                    <span className="ml-2 text-xs bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full">
                      ✓ พร้อมใช้งาน
                    </span>
                  )}
                </label>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    {isLoadingCache ? (
                      <div className="animate-spin rounded-full h-5 w-5 border-t-2 border-b-2 border-blue-500"></div>
                    ) : (
                      <svg className="h-5 w-5 text-gray-400 group-focus-within:text-blue-500 transition-colors duration-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                      </svg>
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="ค้นหาทุกฟิลด์: ชื่อ, เบอร์, อีเมล, เลขผู้เสียภาษี, รหัสสินค้า, ชื่อสินค้า..."
                    className="block w-full pl-12 pr-24 py-3 border border-gray-300 dark:border-gray-600 rounded-xl leading-5 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 shadow-sm hover:shadow-md focus:shadow-lg"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSearch();
                      }
                    }}
                    disabled={isLoadingCache}
                  />
                  <div className="absolute inset-y-0 right-0 pr-2 flex items-center">
                    <button
                      onClick={handleSearch}
                      disabled={isLoadingCache || loading}
                      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                        isLoadingCache || loading
                          ? 'bg-gray-300 dark:bg-gray-600 text-gray-500 cursor-not-allowed'
                          : 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm hover:shadow-md'
                      }`}
                    >
                      {isLoadingCache || loading ? (
                        <span className="flex items-center gap-1">
                          <div className="animate-spin rounded-full h-3 w-3 border-t-2 border-b-2 border-white"></div>
                          รอ...
                        </span>
                      ) : (
                        'ค้นหา'
                      )}
                    </button>
                  </div>
                </div>
                {/* Search Info */}
                <div className="mt-2 text-xs text-gray-500 dark:text-gray-400">
                  {isCacheLoaded ? (
                    <span className="flex items-center gap-1">
                      <svg className="w-3 h-3 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                      ค้นหาได้ทันทีจาก {allTransactionsCache.length} รายการ (ไม่ต้องรอโหลด)
                    </span>
                  ) : (
                    <div className="flex items-center gap-1">
                    <span>🔍 ไม่ควรกดรีเฟรชหน้าบ่อย ๆ เพื่อลดการใช้แบนด์วิธ</span>
                    <span>💡 ครั้งแรกจะโหลดข้อมูลทั้งหมด (~1-2 วินาที) หลังจากนั้นค้นหาแบบทันที</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Date Range and Export Section */}
              <div className="flex flex-col sm:flex-row gap-6 lg:ml-8">
                {/* Date Range */}
                <div className="flex flex-col">
                  <label className="flex items-center text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
                    <div className="p-1.5 bg-gradient-to-r from-orange-500 to-red-600 rounded-lg mr-2">
                      <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"></path>
                      </svg>
                    </div>
                    ช่วงวันที่ส่งออก
                  </label>
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <input
                      type="date"
                      value={dateRange.startDate.toISOString().split("T")[0]}
                      onChange={(e) =>
                        setDateRange((prev) => ({
                          ...prev,
                          startDate: new Date(e.target.value),
                        }))
                      }
                      className="w-full sm:w-auto border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 shadow-sm hover:shadow-md focus:shadow-lg"
                    />
                    <div className="hidden sm:flex items-center justify-center w-8 h-8 bg-gray-100 dark:bg-gray-700 rounded-full">
                      <svg className="w-4 h-4 text-gray-500 dark:text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3"></path>
                      </svg>
                    </div>
                    <div className="sm:hidden text-xs text-gray-500 dark:text-gray-400">ถึง</div>
                    <input
                      type="date"
                      value={dateRange.endDate.toISOString().split("T")[0]}
                      onChange={(e) =>
                        setDateRange((prev) => ({
                          ...prev,
                          endDate: new Date(e.target.value),
                        }))
                      }
                      className="w-full sm:w-auto border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2 text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 shadow-sm hover:shadow-md focus:shadow-lg"
                    />
                  </div>
                </div>

                {/* Export Button */}
                <div className="flex flex-col justify-end">
                  <button
                    onClick={handleExportToExcel}
                    disabled={loading}
                    className={`inline-flex items-center px-6 py-3 rounded-xl text-sm font-semibold text-white transition-all duration-200 shadow-lg hover:shadow-xl transform hover:scale-105 backdrop-blur-sm ${
                      loading
                        ? 'bg-gray-400/70 cursor-not-allowed transform-none backdrop-blur-sm'
                        : 'bg-gradient-to-r from-emerald-500/80 to-teal-600/80 hover:from-emerald-600/90 hover:to-teal-700/90 focus:outline-none focus:ring-2 focus:ring-emerald-400/50 focus:ring-offset-2 border border-white/20 backdrop-blur-md'
                    }`}
                  >
                    <svg className="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                    </svg>
                    {loading ? "กำลังส่งออก..." : "ส่งออก Excel"}
                    {loading && (
                      <div className="ml-2 w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Filter Section */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
            {/* Filter Header with Quick Filters */}
            <div className="flex flex-col">
              <div className="flex items-center mb-3">
                <div className="p-1.5 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg mr-2">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.707A1 1 0 013 7V4z"></path>
                  </svg>
                </div>
                <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">ตัวกรองข้อมูล</h3>
                {/* Active filters count */}
                {(statusFilter !== OrderStatusFilter.ALL || paymentStatusFilter !== PaymentStatusFilter.ALL || shippingStatusFilter !== ShippingStatusFilter.ALL) && (
                  <span className="ml-2 inline-flex items-center justify-center w-5 h-5 text-xs bg-blue-500 text-white rounded-full">
                    {[
                      statusFilter !== OrderStatusFilter.ALL,
                      paymentStatusFilter !== PaymentStatusFilter.ALL,
                      shippingStatusFilter !== ShippingStatusFilter.ALL
                    ].filter(Boolean).length}
                  </span>
                )}
              </div>
              
              {/* Quick Filter Buttons */}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-semibold border transition-all duration-200
                    bg-white text-gray-700 hover:bg-gray-50 border-gray-300
                    dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 dark:border-gray-600
                    hover:shadow-md transform hover:scale-105"
                  onClick={() => {
                    setStatusFilter(OrderStatusFilter.ALL);
                    setPaymentStatusFilter(PaymentStatusFilter.ALL);
                    setShippingStatusFilter(ShippingStatusFilter.ALL);
                  }}
                >
                  ทั้งหมด
                </button>
                <button
                  type="button"
                  className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-semibold border transition-all duration-200
                    bg-white text-gray-700 hover:bg-gray-50 border-gray-300
                    dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 dark:border-gray-600
                    hover:shadow-md transform hover:scale-105"
                  onClick={() => {
                    setStatusFilter(OrderStatusFilter.APPROVED);
                    setPaymentStatusFilter(PaymentStatusFilter.COMPLETED);
                    setShippingStatusFilter(ShippingStatusFilter.PENDING);
                  }}
                >
                  ชำระแล้วรอส่ง
                </button>
                <button
                  type="button"
                  className="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-xs font-semibold border transition-all duration-200
                    bg-white text-gray-700 hover:bg-gray-50 border-gray-300
                    dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700 dark:border-gray-600
                    hover:shadow-md transform hover:scale-105"
                  onClick={() => {
                    setStatusFilter(OrderStatusFilter.SHIPPING);
                    setPaymentStatusFilter(PaymentStatusFilter.COMPLETED);
                    setShippingStatusFilter(ShippingStatusFilter.PENDING);
                  }}
                >
                  เก็บปลายทางรอส่ง
                </button>
              </div>
            </div>
            
            {/* Toggle Button */}
            <button
              onClick={() => setIsFilterCollapsed(!isFilterCollapsed)}
              className="flex items-center justify-center sm:justify-start space-x-2 px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 rounded-lg transition-all duration-200 border border-gray-300 dark:border-gray-600 whitespace-nowrap"
            >
              <span className="hidden sm:inline">{isFilterCollapsed ? 'แสดงตัวกรอง' : 'ซ่อนตัวกรอง'}</span>
              <span className="sm:hidden">{isFilterCollapsed ? 'แสดง' : 'ซ่อน'}</span>
              <svg 
                className={`w-4 h-4 transform transition-transform duration-200 ${isFilterCollapsed ? 'rotate-180' : ''}`} 
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"></path>
              </svg>
            </button>
          </div>
          
          {/* Compact Summary when collapsed */}
          {isFilterCollapsed && (statusFilter !== OrderStatusFilter.ALL || paymentStatusFilter !== PaymentStatusFilter.ALL || shippingStatusFilter !== ShippingStatusFilter.ALL) && (
            <div className="mb-4 p-4 bg-gray-50 dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">ตัวกรองที่ใช้งาน:</span>
                {statusFilter !== OrderStatusFilter.ALL && (
                  <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-gray-600 text-white">
                    คำสั่งซื้อ: {statusButtons.find(b => b.value === statusFilter)?.label}
                  </span>
                )}
                {paymentStatusFilter !== PaymentStatusFilter.ALL && (
                  <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-blue-500 text-white">
                    ชำระเงิน: {paymentStatusButtons.find(b => b.value === paymentStatusFilter)?.label}
                  </span>
                )}
                {shippingStatusFilter !== ShippingStatusFilter.ALL && (
                  <span className="inline-flex items-center px-2 py-1 rounded text-xs font-medium bg-green-500 text-white">
                    จัดส่ง: {shippingStatusButtons.find(b => b.value === shippingStatusFilter)?.label}
                  </span>
                )}
                <button
                  onClick={() => {
                    setStatusFilter(OrderStatusFilter.ALL);
                    setPaymentStatusFilter(PaymentStatusFilter.ALL);
                    setShippingStatusFilter(ShippingStatusFilter.ALL);
                  }}
                  className="inline-flex items-center px-2 py-1 text-xs font-medium text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                >
                  <svg className="w-3 h-3 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path>
                  </svg>
                  ล้าง
                </button>
              </div>
            </div>
          )}
          
          {/* Collapsible Filter Content */}
          <div className={`transition-all duration-300 overflow-hidden ${
            isFilterCollapsed ? 'max-h-0 opacity-0' : 'max-h-none opacity-100'
          }`}>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Order Status Filter */}
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 rounded-xl p-5 border border-gray-200 dark:border-gray-600 hover:shadow-md transition-all duration-300">
              <div className="flex items-center space-x-3 mb-4">
                <div className="flex items-center justify-center w-8 h-8 bg-gray-500 rounded-full">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                  </svg>
                </div>
                <h4 className="text-base font-semibold text-gray-800 dark:text-gray-200">สถานะคำสั่งซื้อ</h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {statusButtons.map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => handleStatusFilterChange(value)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 border ${
                      statusFilter === value
                        ? "bg-gray-900 dark:bg-gray-700 text-white shadow-lg transform scale-105 border-gray-900 dark:border-gray-700"
                        : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 hover:shadow-md border-gray-300 dark:border-gray-600"
                    }`}
                  >
                    {label}
                    {statusFilter === value && totalData > 0 && (
                      <span className="ml-2 inline-flex items-center justify-center w-5 h-5 text-xs bg-white/30 text-white backdrop-blur-sm rounded-full border border-white/20">
                        {totalData}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Payment Status Filter */}
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 rounded-xl p-5 border border-gray-200 dark:border-gray-600 hover:shadow-md transition-all duration-300">
              <div className="flex items-center space-x-3 mb-4">
                <div className="flex items-center justify-center w-8 h-8 bg-blue-500 rounded-full">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"></path>
                  </svg>
                </div>
                <h4 className="text-base font-semibold text-gray-800 dark:text-gray-200">สถานะการชำระเงิน</h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {paymentStatusButtons.map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => handlePaymentStatusFilterChange(value)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 border ${
                      paymentStatusFilter === value
                        ? "bg-gray-900 dark:bg-gray-700 text-white shadow-lg transform scale-105 border-gray-900 dark:border-gray-700"
                        : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 hover:shadow-md border-gray-300 dark:border-gray-600"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Shipping Status Filter */}
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-600 rounded-xl p-5 border border-gray-200 dark:border-gray-600 hover:shadow-md transition-all duration-300">
              <div className="flex items-center space-x-3 mb-4">
                <div className="flex items-center justify-center w-8 h-8 bg-green-500 rounded-full">
                  <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path>
                  </svg>
                </div>
                <h4 className="text-base font-semibold text-gray-800 dark:text-gray-200">สถานะการจัดส่ง</h4>
              </div>
              <div className="flex flex-wrap gap-2">
                {shippingStatusButtons.map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => handleShippingStatusFilterChange(value)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200 border ${
                      shippingStatusFilter === value
                        ? "bg-gray-900 dark:bg-gray-700 text-white shadow-lg transform scale-105 border-gray-900 dark:border-gray-700"
                        : "bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700 hover:shadow-md border-gray-300 dark:border-gray-600"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Active Filters Summary */}
          {(statusFilter !== OrderStatusFilter.ALL || paymentStatusFilter !== PaymentStatusFilter.ALL || shippingStatusFilter !== ShippingStatusFilter.ALL) && (
            <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-600">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></div>
                    <span className="text-sm font-medium text-gray-700 dark:text-gray-300">ตัวกรองที่ใช้งาน:</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {statusFilter !== OrderStatusFilter.ALL && (
                      <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-gradient-to-r from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-600 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-600">
                        <svg className="w-3 h-3 mr-1.5" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path>
                        </svg>
                        คำสั่งซื้อ: {statusButtons.find(b => b.value === statusFilter)?.label}
                      </span>
                    )}
                    {paymentStatusFilter !== PaymentStatusFilter.ALL && (
                      <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-gradient-to-r from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-600 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-600">
                        <svg className="w-3 h-3 mr-1.5 text-blue-500" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"></path>
                        </svg>
                        ชำระเงิน: {paymentStatusButtons.find(b => b.value === paymentStatusFilter)?.label}
                      </span>
                    )}
                    {shippingStatusFilter !== ShippingStatusFilter.ALL && (
                      <span className="inline-flex items-center px-3 py-1.5 rounded-full text-xs font-medium bg-gradient-to-r from-gray-100 to-gray-200 dark:from-gray-700 dark:to-gray-600 text-gray-800 dark:text-gray-200 border border-gray-300 dark:border-gray-600">
                        <svg className="w-3 h-3 mr-1.5 text-green-500" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"></path>
                        </svg>
                        จัดส่ง: {shippingStatusButtons.find(b => b.value === shippingStatusFilter)?.label}
                      </span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setStatusFilter(OrderStatusFilter.ALL);
                    setPaymentStatusFilter(PaymentStatusFilter.ALL);
                    setShippingStatusFilter(ShippingStatusFilter.ALL);
                  }}
                  className="inline-flex items-center px-4 py-2 text-sm font-medium text-gray-600 dark:text-gray-400 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-600 hover:text-gray-800 dark:hover:text-gray-200 transition-all duration-200 shadow-sm hover:shadow-md"
                >
                  <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                  </svg>
                  ล้างตัวกรอง
                </button>
              </div>
            </div>
          )}
          </div>
        </div>

        {/* Data Table with Loading State */}
        {loading ? (
          <div className="flex justify-center items-center py-20 opacity-100 transition-opacity duration-500 animate-pulse">
            <div className="animate-spin rounded-full h-12 w-12 border-t-4 border-slate-600 dark:border-slate-400 border-solid"></div>
            <span className="ml-4 text-slate-600 dark:text-slate-400">กำลังโหลด...</span>
          </div>
        ) : (
          <div className={`transition-opacity duration-500 ${loading ? "opacity-0" : "opacity-100"}`}>
            {showPopup && <div><AddOrderPopup trigger={trigger} setTrigger={setTrigger} /></div>}
            <div className="mb-10" />
            <FlexTable
              datas={data}
              customHeader={
                <tr className="text-left h-[9vh] bg-gray-50 dark:bg-zinc-700">
                  <th className="p-2 w-[5%] text-center font-semibold text-gray-900 dark:text-gray-100">#</th>
                  <th className="p-2 w-[10%] font-semibold text-gray-900 dark:text-gray-100">วันที่</th>
                  <th className="p-2 w-[10%] font-semibold text-gray-900 dark:text-gray-100">รายการ</th>
                  <th className="p-2 w-[25%] font-semibold text-gray-900 dark:text-gray-100">ลูกค้า</th>
                  <th className="p-2 flex-1 font-semibold text-gray-900 dark:text-gray-100">มูลค่า</th>
                  <th className="p-2 flex-1 font-semibold text-gray-900 dark:text-gray-100">สถานะ</th>
                  <th className="p-2 flex-1 font-semibold text-gray-900 dark:text-gray-100">วันส่งสินค้า</th>
                  <th className="p-2 flex-1 font-semibold text-gray-900 dark:text-gray-100">ชำระเงิน</th>
                  <th className="p-2 flex-1 font-semibold text-gray-900 dark:text-gray-100">สร้างโดย</th>
                  <th className="p-2 w-[5%] font-semibold text-gray-900 dark:text-gray-100"> </th>
                </tr>
              }
              customRow={(data, index) => (
                <tr key={data.id} className="border-b border-gray-200 dark:border-zinc-700 transition-all duration-300 ease-in-out hover:bg-gray-50 dark:hover:bg-zinc-700">
                  <td className="p-2 w-[5%] text-center text-gray-700 dark:text-gray-300">{index + 1 + (currentPage - 1) * pageSize}</td>
                  <td className="p-2 w-[10%] whitespace-nowrap overflow-hidden text-ellipsis text-gray-700 dark:text-gray-300">
                    {data.created_date ?
                      new Date(data.created_date.toDate()).toLocaleString('th-TH', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })
                      : "-"}
                  </td>
                  <td
                    className="p-2 w-[10%] whitespace-nowrap text-gray-700 dark:text-gray-300"
                    onMouseEnter={(e) => {
                      setHoveredRow(data.transaction_id);
                      setTooltipPosition({
                        x: e.clientX,
                        y: e.clientY
                      });
                    }}
                    onMouseMove={(e) => {
                      setTooltipPosition({
                        x: e.clientX,
                        y: e.clientY
                      });
                    }}
                    onMouseLeave={() => setHoveredRow(null)}
                  >
                    <div className="cursor-pointer hover:underline ">
                      <NavigationLink href={`/sales/details/${data.transaction_id}`} className="text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:underline cursor-pointer font-mono">
                        {data.transaction_id}
                      </NavigationLink>
                      
                      {hoveredRow === data.transaction_id && (
                        <div
                          className="absolute bg-white border border-gray-200 shadow-lg rounded-md p-3 z-50 dark:bg-zinc-800 dark:border-zinc-600 transaction-tooltip"
                          style={{
                            top: window.innerWidth <= 768 ? '50%' : `${tooltipPosition.y - 90}px`,
                            left: window.innerWidth <= 768 ? '50%' : `${tooltipPosition.x + 20}px`,
                            transform: window.innerWidth <= 768 ? 'translate(-50%, -50%)' : 'none',
                            width: window.innerWidth <= 768 ? '90vw' : '350px',
                            maxHeight: '70vh',
                            overflow: 'auto',
                            position: window.innerWidth <= 768 ? 'fixed' : 'absolute'
                          }}
                        >
                          <h3 className="font-bold text-gray-900 dark:text-gray-100 border-b border-gray-200 dark:border-zinc-600 pb-1 mb-2 flex items-center justify-between">
                            <span>{data.transaction_id}</span>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setHoveredRow(null);
                              }}
                              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <line x1="18" y1="6" x2="6" y2="18"></line>
                                <line x1="6" y1="6" x2="18" y2="18"></line>
                              </svg>
                            </button>
                          </h3>
                          
                          <div className="text-sm grid grid-cols-2 gap-x-2 gap-y-1 text-gray-700 dark:text-gray-300">
                            <p><span className="font-semibold text-gray-900 dark:text-gray-100">วันที่:</span> {data.created_date ?
                              new Date(data.created_date.toDate()).toLocaleString('th-TH', {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              }) : "-"}
                            </p>
                            <p><span className="font-semibold text-gray-900 dark:text-gray-100">ลูกค้า:</span> {data.client_name}</p>
                            <p><span className="font-semibold text-gray-900 dark:text-gray-100">มูลค่า:</span> {data.total_amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท</p>
                            <p><span className="font-semibold text-gray-900 dark:text-gray-100">ช่องทางขาย:</span> {data.sell_method}</p>
                            
                            {data.payment_method && (
                              <p><span className="font-semibold text-gray-900 dark:text-gray-100">ชำระโดย:</span> {data.payment_method}</p>
                            )}
                            {data.note && (
                              <p><span className="font-semibold text-gray-900 dark:text-gray-100">หมายเหตุ:</span> {data.note}</p>
                            )}
                            
                            <div className="col-span-2 mt-2 border-t border-gray-200 dark:border-gray-600 pt-2">
                              <p className="font-semibold text-gray-900 dark:text-gray-100">คลังสินค้า: {data.warehouse}</p>
                              <p className="font-semibold text-gray-900 dark:text-gray-100">รายการสินค้า:</p>
                              <div className="pl-2 mt-1 max-h-28 overflow-y-auto">
                                {data.items.map((item: any, idx: any) => (
                                  <div key={idx} className="break-words text-xs text-gray-700 dark:text-gray-300">
                                    - {item.name} ({item.price}฿) : {item.quantity} ชิ้น
                                  </div>
                                ))}
                              </div>
                            </div>
                            
                            {data.shipping_details && (
                              <div className="col-span-2 mt-2 pt-1 border-t">
                                <p><span className="font-semibold">ส่งโดย:</span> {data.shipping_details.shipping_method}</p>
                                {data.shipping_details.tracking_number && (
                                  <p><span className="font-semibold">เลขพัสดุ:</span> {data.shipping_details.tracking_number}</p>
                                )}
                              </div>
                            )}
                            
                            {data.notes && (
                              <div className="col-span-2 mt-1">
                                <p><span className="font-semibold">หมายเหตุ:</span> {data.notes}</p>
                              </div>
                            )}
                            
                            <div className="col-span-2 mt-2 text-xs text-gray-500 border-t pt-1">
                              <div className="flex flex-col xs:flex-row xs:justify-between">
                                <p className="truncate">สร้างโดย: {data.created_by}</p>
                                <p className="truncate">อัพเดตล่าสุด: {data.updated_by}</p>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className="p-2 w-[25%] whitespace-nowrap overflow-hidden text-ellipsis max-w-[200px]"
                  title={data.client_name}>
                    <NavigationLink href={`/contacts/${data.client_id}`} className="text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:underline truncate cursor-pointer max-w-[200px] block overflow-hidden text-ellipsis whitespace-nowrap font-medium">
                      {data.client_name}
                    </NavigationLink>
                  </td>
                  <td className="p-2 flex-1 font-mono">{data.total_amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td className="p-2">
                    <div className="relative" style={{ width: "140px" }}>
                      <button
                        onClick={(e) => {
                          if (!hasPermission('sales', 'edit')) return;
                          e.stopPropagation();
                          const dropdown = document.getElementById(`status-dropdown-${data.transaction_id}`);
                          
                          // Close all other status dropdowns
                          document.querySelectorAll('[id^="status-dropdown-"]').forEach(el => {
                            if (el.id !== `status-dropdown-${data.transaction_id}`) {
                              el.classList.add('hidden');
                            }
                          });

                          if (dropdown) {
                            dropdown.classList.toggle('hidden');
                            
                            if (!dropdown.classList.contains('hidden')) {
                              const button = e.currentTarget;
                              const rect = button.getBoundingClientRect();
                              
                              // Calculate position
                              // Force a reflow to ensure we get correct height
                              const dropdownHeight = dropdown.offsetHeight || 200;
                              const spaceBelow = window.innerHeight - rect.bottom;
                              
                              let top = rect.bottom + 4;
                              // If not enough space below and enough space above, position above
                              if (spaceBelow < dropdownHeight && rect.top > dropdownHeight) {
                                top = rect.top - dropdownHeight - 4;
                              }

                              dropdown.style.position = 'fixed';
                              dropdown.style.top = `${top}px`;
                              dropdown.style.left = `${rect.left}px`;
                              dropdown.style.width = `${rect.width}px`;

                              // Add scroll listener to close dropdown on scroll
                              const scrollHandler = () => {
                                dropdown.classList.add('hidden');
                                window.removeEventListener('scroll', scrollHandler, true);
                                document.removeEventListener('click', clickHandler);
                              };
                              
                              const clickHandler = (event: MouseEvent) => {
                                if (!dropdown.contains(event.target as Node) && event.target !== e.currentTarget) {
                                  dropdown.classList.add('hidden');
                                  document.removeEventListener('click', clickHandler);
                                  window.removeEventListener('scroll', scrollHandler, true);
                                }
                              };
                              
                              setTimeout(() => {
                                document.addEventListener('click', clickHandler);
                                window.addEventListener('scroll', scrollHandler, true);
                              }, 0);
                            }
                          }
                        }}
                        disabled={!hasPermission('sales', 'edit')}
                        className={`w-full px-3 py-2 text-sm rounded-lg border transition-all duration-200 flex items-center justify-between
                          ${data.status === OrderStatus.PENDING ? 'bg-gray-50 dark:bg-gray-700 border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300' : ''}
                          ${data.status === OrderStatus.APPROVED ? 'bg-green-50 dark:bg-green-900/30 border-green-300 dark:border-green-700 text-green-700 dark:text-green-400' : ''}
                          ${data.status === OrderStatus.SHIPPING ? 'bg-yellow-50 dark:bg-yellow-900/30 border-yellow-300 dark:border-yellow-700 text-yellow-700 dark:text-yellow-400' : ''}
                          ${data.status === OrderStatus.CANCELLED ? 'bg-red-50 dark:bg-red-900/30 border-red-300 dark:border-red-700 text-red-600 dark:text-red-400' : ''}
                          ${hasPermission('sales', 'edit') ? 'hover:shadow-md cursor-pointer' : 'opacity-50 cursor-not-allowed'}
                          font-medium shadow-sm`}
                      >
                        <span>{OrderStatusDisplay[data.status as keyof typeof OrderStatusDisplay]}</span>
                        {hasPermission('sales', 'edit') && (
                          <svg className="h-4 w-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        )}
                      </button>

                      {/* Custom Dropdown Menu */}
                      <div
                        id={`status-dropdown-${data.transaction_id}`}
                        className="fixed hidden z-[9999] bg-white dark:bg-gray-800 rounded-lg shadow-xl border border-gray-200 dark:border-gray-600 py-1"
                      >
                        {[
                          { value: OrderStatus.PENDING, label: OrderStatusDisplay.PENDING, color: 'gray' },
                          { value: OrderStatus.APPROVED, label: OrderStatusDisplay.APPROVED, color: 'green' },
                          { value: OrderStatus.SHIPPING, label: OrderStatusDisplay.SHIPPING, color: 'yellow' },
                          { value: OrderStatus.CANCELLED, label: OrderStatusDisplay.CANCELLED, color: 'red' }
                        ].map((option) => {
                          const isDisabled = !STATUS_TRANSITIONS[data.status as keyof typeof STATUS_TRANSITIONS]?.includes(option.value);
                          const isSelected = data.status === option.value;
                          
                          return (
                            <button
                              key={option.value}
                              onClick={() => {
                                if (!isDisabled) {
                                  handleStatusChange(data.transaction_id, data.status, option.value);
                                  document.getElementById(`status-dropdown-${data.transaction_id}`)?.classList.add('hidden');
                                }
                              }}
                              disabled={isDisabled}
                              className={`w-full px-4 py-2.5 text-sm text-left transition-all duration-150 flex items-center gap-2
                                ${isDisabled ? 'opacity-40 cursor-not-allowed bg-gray-50 dark:bg-gray-700/50' : 'cursor-pointer'}
                                ${!isDisabled && option.color === 'gray' ? 'hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-300' : ''}
                                ${!isDisabled && option.color === 'green' ? 'hover:bg-green-50 dark:hover:bg-green-900/30 text-green-700 dark:text-green-400' : ''}
                                ${!isDisabled && option.color === 'yellow' ? 'hover:bg-yellow-50 dark:hover:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400' : ''}
                                ${!isDisabled && option.color === 'red' ? 'hover:bg-red-50 dark:hover:bg-red-900/30 text-red-600 dark:text-red-400' : ''}
                                ${isSelected ? 'bg-blue-50 dark:bg-blue-900/30' : ''}`}
                            >
                              {isSelected && (
                                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                                </svg>
                              )}
                              <span className={`${isSelected ? 'font-semibold' : ''}`}>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    </td>
                  <td className="p-2 whitespace-nowrap">
                    {/* Handle three shipping states: full details, packed only, or no data */}
                    {data.shipping_details && data.shipping_details.shipping_date ? (
                      // Case 1: Full shipping details (has shipping_date)
                      <TooltipProvider>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <div
                              onClick={() => openShippingDetailsModal(data.transaction_id, data.shipping_method, data.shipping_address, data)}
                              className="cursor-pointer"
                            >
                              <div className="hover:underline">
                                {new Date(data?.shipping_details?.shipping_date ? data.shipping_details.shipping_date.toDate() : 0).toLocaleString('th-TH', {
                                  year: 'numeric',
                                  month: 'short',
                                  day: 'numeric',
                                })}
                              </div>
                              <div className="text-sm text-gray-600 dark:text-zinc-300">
                                {data.shipping_details.shipping_method}
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[450px] max-h-[70vh] overflow-y-auto overflow-x-hidden z-50 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 shadow-xl p-0 rounded-lg">
                            <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-zinc-800 dark:to-zinc-800 px-4 py-3 border-b border-gray-200 dark:border-zinc-700">
                              <h3 className="font-semibold text-base text-gray-900 dark:text-white flex items-center gap-2">
                                <svg className="w-5 h-5 text-blue-600 dark:text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                                </svg>
                                รายละเอียดการจัดส่ง
                              </h3>
                            </div>
                            <div className="p-4 space-y-3 text-sm">
                              <div className="flex items-start gap-2">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[100px]">วิธีการจัดส่ง:</span>
                                <span className="text-gray-900 dark:text-white font-medium">{data.shipping_details.shipping_method}</span>
                              </div>
                              <div className="flex items-start gap-2">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[100px]">วันที่ส่ง:</span>
                                <span className="text-gray-900 dark:text-white">{
                                  new Date(data.shipping_details.shipping_date.toDate()).toLocaleString('th-TH', {
                                    year: 'numeric',
                                    month: 'short',
                                    day: 'numeric'
                                  })
                                }</span>
                              </div>
                              {data.shipping_details.tracking_number && (
                                <div className="flex items-start gap-2">
                                  <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[100px]">เลขพัสดุ:</span>
                                  <span className="text-gray-900 dark:text-white font-mono text-xs bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded">{data.shipping_details.tracking_number}</span>
                                </div>
                              )}
                              {data.shipping_details.image && (
                                <div className="mt-3 pt-3 border-t border-gray-200 dark:border-zinc-700">
                                  <p className="font-medium text-gray-700 dark:text-gray-300 mb-2">รูปภาพการจัดส่ง</p>
                                  <img
                                    src={data.shipping_details.image}
                                    alt="Uploaded preview"
                                    className="w-full max-w-[200px] h-auto object-cover rounded-lg shadow-md border border-gray-200 dark:border-zinc-700"
                                  />
                                </div>
                              )}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : data.shipping_details && data.shipping_details.image ? (
                      // Case 2: Packed only (has image but no shipping_date)
                      <TooltipProvider>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <div
                              onClick={() => openShippingDetailsModal(data.transaction_id, data.shipping_method, data.shipping_address, data)}
                              className="cursor-pointer"
                            >
                              <div className="flex items-center gap-2">
                                <div className="w-3 h-3 bg-orange-500 rounded-full"></div>
                                <span className="text-orange-600 dark:text-orange-400 font-medium">แพ็คแล้ว</span>
                              </div>
                              <div className="text-xs text-orange-500 dark:text-orange-400 mt-1">
                                คลิกเพื่อเพิ่มข้อมูลจัดส่ง
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[450px] max-h-[70vh] overflow-y-auto overflow-x-hidden z-50 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 shadow-xl p-0 rounded-lg">
                            <div className="bg-gradient-to-r from-orange-50 to-amber-50 dark:from-zinc-800 dark:to-zinc-800 px-4 py-3 border-b border-gray-200 dark:border-zinc-700">
                              <h3 className="font-semibold text-base text-gray-900 dark:text-white flex items-center gap-2">
                                <div className="w-2 h-2 bg-orange-500 rounded-full animate-pulse"></div>
                                สถานะการแพ็ค
                              </h3>
                            </div>
                            <div className="p-4 space-y-3 text-sm">
                              <div className="flex items-center gap-2 bg-orange-50 dark:bg-orange-900/20 px-3 py-2 rounded-md">
                                <span className="font-medium text-gray-700 dark:text-gray-300">สถานะ:</span>
                                <span className="text-orange-600 dark:text-orange-400 font-semibold">แพ็คแล้ว</span>
                              </div>
                              <p className="text-gray-600 dark:text-gray-400 leading-relaxed">สินค้าได้ถูกแพ็คเรียบร้อยแล้ว</p>
                              <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 px-3 py-2 rounded-md">
                                <p className="text-sm text-blue-700 dark:text-blue-400 flex items-center gap-2">
                                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                  </svg>
                                  คลิกเพื่อเพิ่มข้อมูลการจัดส่ง
                                </p>
                              </div>
                              {data.shipping_details.image && (
                                <div className="mt-3 pt-3 border-t border-gray-200 dark:border-zinc-700">
                                  <p className="font-medium text-gray-700 dark:text-gray-300 mb-2">รูปภาพการแพ็ค</p>
                                  <img
                                    src={data.shipping_details.image}
                                    alt="Packing image"
                                    className="w-full max-w-[200px] h-auto object-cover rounded-lg shadow-md border border-gray-200 dark:border-zinc-700"
                                  />
                                </div>
                              )}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    ) : (
                      // Case 3: No shipping details at all
                        hasPermission('sales', 'edit') ? (
                        <button
                          onClick={() => openShippingDetailsModal(data.transaction_id,data.shipping_method, data.shipping_address)}
                          className="text-gray-600 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 flex items-center gap-1 transition-colors duration-200"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                          <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                          </svg>
                          รอแพ็คสินค้า
                        </button>
                        ) : null
                    )}
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {/* Render different UI based on payment status */}
                    {data.payment_status === PaymentStatus.COMPLETED && (
                      <TooltipProvider>
                        <Tooltip delayDuration={0}>
                          <TooltipTrigger asChild>
                            <div
                              onClick={() => openPaymentDetailsModal(data.transaction_id, data.total_amount, data.payment_status, data.payment_method, data.payment_details)}
                              className="cursor-pointer"
                            >
                        <div className="cursor-pointer hover:underline">
                          {new Date(data.payment_details.payment_date.toDate()).toLocaleString('th-TH', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}

                        </div>
                        <div className="text-sm text-green-600 dark:text-green-400 font-medium">
                          {data.payment_method}
                        </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-[450px] max-h-[70vh] overflow-y-auto overflow-x-hidden z-50 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-700 shadow-xl p-0 rounded-lg">
                            <div className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-zinc-800 dark:to-zinc-800 px-4 py-3 border-b border-gray-200 dark:border-zinc-700">
                              <h3 className="font-semibold text-base text-gray-900 dark:text-white flex items-center gap-2">
                                <svg className="w-5 h-5 text-green-600 dark:text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                </svg>
                                รายละเอียดการชำระเงิน
                              </h3>
                            </div>
                            <div className="p-4 space-y-3 text-sm">
                              <div className="flex items-start gap-2">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[110px]">สถานะ:</span>
                                <span className="text-green-600 dark:text-green-400 font-semibold">{PaymentStatusDisplay[data.payment_status as keyof typeof PaymentStatusDisplay] || 'ไม่ระบุ'}</span>
                              </div>
                              <div className="flex items-start gap-2 bg-green-50 dark:bg-green-900/20 px-3 py-2 rounded-md">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[110px]">ยอดรวม:</span>
                                <span className="text-gray-900 dark:text-white font-bold text-base">{data.payment_details.payment_amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท</span>
                              </div>
                              <div className="flex items-start gap-2">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[110px]">วิธีการชำระ:</span>
                                <span className="text-gray-900 dark:text-white font-medium">{data.payment_method}</span>
                              </div>
                              <div className="flex items-start gap-2">
                                <span className="font-medium text-gray-700 dark:text-gray-300 min-w-[110px]">วันที่ชำระ:</span>
                                <span className="text-gray-900 dark:text-white">{
                                  new Date(data.payment_details.payment_date.toDate()).toLocaleString('th-TH', {
                                    year: 'numeric',
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit'
                                  })
                                }</span>
                              </div>
                              {data.payment_details.image && (
                                <div className="mt-3 pt-3 border-t border-gray-200 dark:border-zinc-700">
                                  <p className="font-medium text-gray-700 dark:text-gray-300 mb-2">หลักฐานการชำระเงิน</p>
                                  <img
                                    src={data.payment_details.image}
                                    alt="Payment proof"
                                    className="w-full max-w-[200px] h-auto object-cover rounded-lg shadow-md border border-gray-200 dark:border-zinc-700"
                                  />
                                </div>
                              )}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    )}

                    {data.payment_status === PaymentStatus.PENDING_REFUND && (
                      <div
                        onClick={() => openPaymentDetailsModal(data.transaction_id, data.total_amount, data.payment_status, data.payment_method, data.payment_details)}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <svg className="w-4 h-4 text-orange-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1" />
                          </svg>
                          <span className="text-orange-600 dark:text-orange-400 font-medium">รอคืนเงิน</span>
                        </div>
                        <div className="text-xs text-orange-500 dark:text-orange-400 mt-1">
                          {data.payment_details?.payment_amount ? `฿${data.payment_details.payment_amount.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}
                        </div>
                      </div>
                    )}

                    {data.payment_status === PaymentStatus.REFUNDED && (
                      <div
                        onClick={() => openPaymentDetailsModal(data.transaction_id, data.total_amount, data.payment_status, data.payment_method, data.payment_details)}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center gap-2">
                          <svg className="w-4 h-4 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2zM10 8.5a.5.5 0 11-1 0 .5.5 0 011 0zm5 5a.5.5 0 11-1 0 .5.5 0 011 0z" />
                          </svg>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">คืนเงินแล้ว</span>
                        </div>
                        <div className="text-xs text-blue-500 dark:text-blue-400 mt-1">
                          {data.payment_details ? new Date(data.payment_details.payment_date.toDate()).toLocaleDateString('th-TH') : ''}
                        </div>
                      </div>
                    )}

                    {data.payment_status === PaymentStatus.PENDING && hasPermission('sales', 'edit') && (
                      <button
                        onClick={() => openPaymentDetailsModal(data.transaction_id, data.total_amount, data.payment_status, data.payment_method, data.payment_details)}
                        className="text-gray-600 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 flex flex-col items-start gap-1 transition-colors duration-200"
                      >
                        <div className="flex items-center gap-1">
                          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/>
                          </svg>
                          <span className="text-yellow-600 dark:text-yellow-400 font-medium">รอชำระ</span>
                        </div>
                        {data.payment_details && data.payment_details.image && (
                          <span className="text-xs bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200 px-2 py-1 rounded">
                            รอยืนยันหลักฐาน
                          </span>
                        )}
                      </button>
                    )}

                    {/* Fallback for unknown payment status */}
                    {!data.payment_status && hasPermission('sales', 'edit') && (
                      <button
                        onClick={() => openPaymentDetailsModal(data.transaction_id, data.total_amount, PaymentStatus.PENDING, data.payment_method, data.payment_details)}
                        className="text-gray-600 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300 flex items-center gap-1 transition-colors duration-200"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/>
                        </svg>
                        <span className="text-gray-500 dark:text-gray-400">เพิ่มข้อมูลชำระ</span>
                      </button>
                    )}
                  </td>
                  <td className="p-2 whitespace-nowrap overflow-hidden text-ellipsis text-gray-700 dark:text-gray-300">
                    {data.created_by}
                  </td>
                  <td className="p-2 w-[5%] relative">
                    <div className="relative inline-block">
                      <button
                        onClick={(e) => {
                          e.stopPropagation(); // Prevent event from bubbling up
                          // Toggle dropdown visibility
                          const dropdown = document.getElementById(`more-dropdown-${data.transaction_id}`);

                          // Close all other dropdowns first
                          document.querySelectorAll('[id^="more-dropdown-"]').forEach(el => {
                            if (el.id !== `more-dropdown-${data.transaction_id}`) {
                              el.classList.add('hidden');
                              // Clean up any existing event listeners
                              const existingEvents = (el as any)._eventCleanup;
                              if (existingEvents) {
                                existingEvents();
                                delete (el as any)._eventCleanup;
                              }
                            }
                          });

                          if (dropdown) {
                            dropdown.classList.toggle('hidden');

                            // Position the dropdown relative to the button
                            if (!dropdown.classList.contains('hidden')) {
                              const button = e.currentTarget;
                              const rect = button.getBoundingClientRect();

                              // Calculate position for fixed positioning (no need for scroll offset)
                              let topPosition = rect.bottom;
                              let leftPosition = rect.right - dropdown.offsetWidth;

                              // Check if dropdown would go off right edge
                              if (leftPosition < 0) {
                                leftPosition = rect.left;
                              }

                              // Check if dropdown would go off bottom of viewport
                              const viewportHeight = window.innerHeight;
                              const dropdownHeight = dropdown.offsetHeight || 200; // fallback height
                              const spaceBelow = viewportHeight - rect.bottom;
                              
                              if (spaceBelow < dropdownHeight && rect.top > dropdownHeight) {
                                // Not enough space below, position above if there's space
                                topPosition = rect.top - dropdownHeight;
                              } else if (spaceBelow < dropdownHeight) {
                                // Not enough space above or below, position at top of screen with scrolling
                                topPosition = 10;
                              }
                              
                              // Apply positioning
                              dropdown.style.top = `${topPosition}px`;
                              dropdown.style.left = `${leftPosition}px`;
                              dropdown.style.zIndex = '9999';

                              // Add scroll event listener to reposition dropdown during scroll
                              const updatePosition = () => {
                                if (!dropdown.classList.contains('hidden')) {
                                  const newRect = button.getBoundingClientRect();
                                  let newTopPosition = newRect.bottom;
                                  let newLeftPosition = newRect.right - dropdown.offsetWidth;

                                  if (newLeftPosition < 0) {
                                    newLeftPosition = newRect.left;
                                  }

                                  const viewportHeight = window.innerHeight;
                                  const dropdownHeight = dropdown.offsetHeight || 200;
                                  const spaceBelow = viewportHeight - newRect.bottom;
                                  
                                  if (spaceBelow < dropdownHeight && newRect.top > dropdownHeight) {
                                    newTopPosition = newRect.top - dropdownHeight;
                                  } else if (spaceBelow < dropdownHeight) {
                                    newTopPosition = 10;
                                  }

                                  dropdown.style.top = `${newTopPosition}px`;
                                  dropdown.style.left = `${newLeftPosition}px`;
                                }
                              };

                              // Add event listeners for repositioning and closing
                              const scrollHandler = updatePosition;
                              const resizeHandler = updatePosition;

                              // Store cleanup function for later use
                              const cleanup = () => {
                                window.removeEventListener('scroll', scrollHandler, true);
                                window.removeEventListener('resize', resizeHandler);
                              };
                              (dropdown as any)._eventCleanup = cleanup;

                              // Add click event listener to document to close dropdown when clicking outside
                              setTimeout(() => {
                                const clickHandler = (event: MouseEvent) => {
                                  if (!dropdown.contains(event.target as Node) && event.target !== button) {
                                    dropdown.classList.add('hidden');
                                    document.removeEventListener('click', clickHandler);
                                    cleanup();
                                    delete (dropdown as any)._eventCleanup;
                                  }
                                };

                                document.addEventListener('click', clickHandler);
                                window.addEventListener('scroll', scrollHandler, true); // Use capture phase for all scroll events
                                window.addEventListener('resize', resizeHandler);
                              }, 0);
                            }
                          }
                        }}
                        className="flex items-center text-blue-900 hover:text-blue-600 dark:text-gray-100 dark:hover:text-gray-300 whitespace-nowrap text-sm hover:bg-gray-300 dark:hover:bg-zinc-700 rounded transition-colors duration-200"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <circle cx="12" cy="5" r="1.5" fill="currentColor" />
                          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
                          <circle cx="12" cy="19" r="1.5" fill="currentColor" />
                        </svg>
                      </button>

                        {/* Move dropdown to portal root to avoid table containment issues */}
                        <div
                        id={`more-dropdown-${data.transaction_id}`}
                        className="fixed hidden z-50 w-56 bg-white shadow-lg rounded-md border border-gray-200 dark:bg-zinc-800 max-h-[80vh] overflow-y-auto"
                        >
                        <div className="py-1">
                          {hasPermission('sales', 'view') && (
                            <Link href={`/sales/details/${data.transaction_id}`} className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700">
                              ดูรายละเอียด
                            </Link>
                          )}
                          {hasPermission('sales', 'view') && (
                            <button
                              onClick={() => copyEncryptedTrackingLink(data.transaction_id)}
                              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 flex items-center gap-2"
                            >
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                              </svg>
                              คัดลอกลิงก์ติดตามสถานะ
                            </button>
                          )}
                          {hasPermission('sales', 'create') && (
                            <>
                          <Link href={`/sales/create?ref=${data.transaction_id}`} className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                            สร้างรายการซ้ำ
                          </Link>
                          </>
                          )}
                          {hasPermission('sales', 'edit') && data.status !== OrderStatus.CANCELLED && (
                            <>
                          <Link href={`/sales/edit/${data.transaction_id}`} className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700">
                            แก้ไขรายการขาย
                          </Link>
                          </>
                          )}
                          {/* Collapsible Print Documents Section */}
                          <div className="border-t border-gray-200 my-1" />
                          <div>
                            <button
                              onClick={() => {
                                const collapseElement = document.getElementById(`print-collapse-${data.transaction_id}`);
                                if (collapseElement) {
                                  collapseElement.classList.toggle('hidden');
                                }
                              }}
                              className="block w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-100 dark:text-white dark:hover:bg-gray-700 flex items-center justify-between"
                            >
                              <span>พิมพ์เอกสาร</span>
                              <svg 
                                className="w-4 h-4 transition-transform duration-200" 
                                xmlns="http://www.w3.org/2000/svg" 
                                fill="none" 
                                viewBox="0 0 24 24" 
                                stroke="currentColor"
                              >
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                              </svg>
                            </button>
                            
                            <div id={`print-collapse-${data.transaction_id}`} className="hidden">
                              <Link href={`/documents/tax?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์เอกสาร
                              </Link>
                              <Link href={`/documents/invoice-generated?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์ใบกำกับภาษี/ใบเสร็จรับเงิน
                              </Link>
                              <Link href={`/documents/quotation-generated?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์ใบเสนอราคา
                              </Link>
                              <Link href={`/documents/simplify-invoice-generated?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์ใบแจ้งหนี้
                              </Link>
                              <Link href={`/documents/shipping-generated?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์ใบส่งสินค้า
                              </Link>
                              <Link href={`/documents/shipping-label-generated?transaction_id=${data.transaction_id}`} className="block px-8 py-2 text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700" target="_blank" rel="noopener noreferrer">
                                พิมพ์ฉลากจัดส่ง
                              </Link>
                            </div>
                          </div>
                          {(data.status === OrderStatus.PENDING || data.status === OrderStatus.SHIPPING) && hasPermission('sales', 'delete') && (
                            <>
                              <div className="border-t border-gray-200 my-1" />
                              <button
                                onClick={() => {
                                  // Close the dropdown
                                  const dropdown = document.getElementById(`more-dropdown-${data.transaction_id}`);
                                  if (dropdown) {
                                    dropdown.classList.add('hidden');
                                  }

                                  setModalState2({
                                    isOpen: true,
                                    title: ModalTitle.DELETE,
                                    message: `คุณต้องการลบรายการ ${data.transaction_id} ใช่หรือไม่?`,
                                    id: data.transaction_id
                                  });
                                }}
                                className="block w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-red-100 dark:text-red-400 dark:hover:bg-red-700"
                              >
                                ลบรายการขาย
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            />
          </div>
        )}

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row justify-between items-center mt-6 p-4 bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-100 dark:border-gray-700 gap-4">
          <div className="flex items-center space-x-3">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">แถว/หน้า:</span>
            <select
              value={pageSize}
              onChange={handlePageSizeChange}
              className="border border-gray-200 dark:border-gray-600 rounded-lg p-2 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-slate-500 dark:focus:ring-slate-400 focus:border-transparent shadow-sm hover:shadow-md transition-all duration-200"
            >
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="20">20</option>
              <option value="50">50</option>
            </select>
            {search.trim() !== "" && isCacheLoaded && (
              <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                🔍 ค้นหาแบบ Full Search
              </span>
            )}
            {isLoadingCache && (
              <span className="text-xs text-orange-600 dark:text-orange-400 font-medium animate-pulse">
                ⏳ กำลังโหลดข้อมูลทั้งหมด...
              </span>
            )}
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handlePrevPage}
              disabled={!hasPrev}
              className={`px-4 py-2 rounded-lg transition-all duration-200 flex items-center justify-center min-w-[40px] ${!hasPrev
                ? "bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                : "bg-slate-700 dark:bg-slate-600 text-white hover:bg-slate-800 dark:hover:bg-slate-700 shadow-md hover:shadow-lg transform hover:scale-105"
                }`}
            >
              <ChevronLeft size={16} />
            </button>
            <div className="px-4 py-2 bg-gray-50 dark:bg-gray-700 rounded-lg">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{currentPage} / {totalPages}</span>
            </div>
            <button
              onClick={handleNextPage}
              disabled={!hasNext}
              className={`px-4 py-2 rounded-lg transition-all duration-200 flex items-center justify-center min-w-[40px] ${!hasNext
                ? "bg-gray-100 dark:bg-gray-700 text-gray-400 dark:text-gray-500 cursor-not-allowed"
                : "bg-slate-700 dark:bg-slate-600 text-white hover:bg-slate-800 dark:hover:bg-slate-700 shadow-md hover:shadow-lg transform hover:scale-105"
                }`}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>
      </ProtectedRoute>
      <Toaster 
        position="top-right"
        toastOptions={{
          duration: 3000,
          style: {
            background: '#363636',
            color: '#fff',
          },
        }}
      />
    </> 
  );
}
