import { 
  collection, 
  query, 
  where, 
  orderBy, 
  limit, 
  startAfter, 
  endBefore, 
  getDocs, 
  getCountFromServer, 
  limitToLast,
  QueryDocumentSnapshot,
  DocumentData
} from 'firebase/firestore';
import { db } from '@/app/firebase/clientApp';
import { TransactionType, OrderStatusFilter, PaymentStatusFilter, ShippingStatusFilter } from '@/app/firebase/enum';

interface PaginationResult {
  data: any[];
  firstDoc: QueryDocumentSnapshot<DocumentData> | null;
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  count: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export async function getSellTransactionPaginatedNew(
  direction: 'first' | 'next' | 'prev' = 'first',
  cursor: QueryDocumentSnapshot<DocumentData> | null = null,
  pageSize: number = 10,
  statusFilter?: OrderStatusFilter,
  paymentStatusFilter?: PaymentStatusFilter,
  shippingStatusFilter?: ShippingStatusFilter
): Promise<PaginationResult> {
  try {
    const baseQuery = collection(db, "transactions");
    const conditions = [where("transaction_type", "==", TransactionType.SELL)];
    
    // Add order status filter
    if (statusFilter && statusFilter !== OrderStatusFilter.ALL) {
      conditions.push(where("status", "==", statusFilter));
    }

    // Add payment status filter
    if (paymentStatusFilter && paymentStatusFilter !== PaymentStatusFilter.ALL) {
      conditions.push(where("payment_status", "==", paymentStatusFilter));
    }

    // Add shipping status filter
    if (shippingStatusFilter && shippingStatusFilter !== ShippingStatusFilter.ALL) {
      conditions.push(where("shipping_status", "==", shippingStatusFilter));
    }

    let q;
    
    if (direction === 'first') {
      // First page
      q = query(
        baseQuery,
        ...conditions,
        orderBy("created_date", "desc"),
        limit(pageSize)
      );
    } else if (direction === 'next' && cursor) {
      // Next page
      q = query(
        baseQuery,
        ...conditions,
        orderBy("created_date", "desc"),
        startAfter(cursor),
        limit(pageSize)
      );
    } else if (direction === 'prev' && cursor) {
      // Previous page - this is the tricky part
      q = query(
        baseQuery,
        ...conditions,
        orderBy("created_date", "desc"),
        endBefore(cursor),
        limitToLast(pageSize)
      );
    } else {
      // Fallback to first page
      q = query(
        baseQuery,
        ...conditions,
        orderBy("created_date", "desc"),
        limit(pageSize)
      );
    }

    const querySnapshot = await getDocs(q);
    const docs = querySnapshot.docs;
    
    // Get total count
    const totalCount = await getCountFromServer(
      query(baseQuery, ...conditions)
    ).then(res => res.data().count);
    
    // Check if there are more pages
    const hasNext = await checkHasNext(docs[docs.length - 1], conditions, baseQuery);
    const hasPrev = await checkHasPrev(docs[0], conditions, baseQuery);
    
    return {
      data: docs.map((doc) => ({ id: doc.id, ...doc.data() })),
      firstDoc: docs[0] || null,
      lastDoc: docs[docs.length - 1] || null,
      count: totalCount,
      hasNext,
      hasPrev
    };
  } catch (error) {
    console.error("Error fetching paginated transactions:", error);
    return {
      data: [],
      firstDoc: null,
      lastDoc: null,
      count: 0,
      hasNext: false,
      hasPrev: false
    };
  }
}

async function checkHasNext(
  lastDoc: QueryDocumentSnapshot<DocumentData> | undefined,
  conditions: any[],
  baseQuery: any
): Promise<boolean> {
  if (!lastDoc) return false;
  
  try {
    const nextQuery = query(
      baseQuery,
      ...conditions,
      orderBy("created_date", "desc"),
      startAfter(lastDoc),
      limit(1)
    );
    
    const nextSnapshot = await getDocs(nextQuery);
    return !nextSnapshot.empty;
  } catch (error) {
    console.error("Error checking next page:", error);
    return false;
  }
}

async function checkHasPrev(
  firstDoc: QueryDocumentSnapshot<DocumentData> | undefined,
  conditions: any[],
  baseQuery: any
): Promise<boolean> {
  if (!firstDoc) return false;
  
  try {
    const prevQuery = query(
      baseQuery,
      ...conditions,
      orderBy("created_date", "desc"),
      endBefore(firstDoc),
      limitToLast(1)
    );
    
    const prevSnapshot = await getDocs(prevQuery);
    return !prevSnapshot.empty;
  } catch (error) {
    console.error("Error checking previous page:", error);
    return false;
  }
}

// Alternative simpler approach using offset-based pagination
// This is less efficient but easier to understand and implement
export async function getSellTransactionPaginatedSimple(
  page: number = 1,
  pageSize: number = 10,
  statusFilter?: OrderStatusFilter,
  paymentStatusFilter?: PaymentStatusFilter,
  shippingStatusFilter?: ShippingStatusFilter
): Promise<{
  data: any[];
  totalPages: number;
  currentPage: number;
  totalCount: number;
  hasNext: boolean;
  hasPrev: boolean;
}> {
  try {
    const baseQuery = collection(db, "transactions");
    const conditions = [where("transaction_type", "==", TransactionType.SELL)];
    
    // Add filters
    if (statusFilter && statusFilter !== OrderStatusFilter.ALL) {
      conditions.push(where("status", "==", statusFilter));
    }
    if (paymentStatusFilter && paymentStatusFilter !== PaymentStatusFilter.ALL) {
      conditions.push(where("payment_status", "==", paymentStatusFilter));
    }
    if (shippingStatusFilter && shippingStatusFilter !== ShippingStatusFilter.ALL) {
      conditions.push(where("shipping_status", "==", shippingStatusFilter));
    }

    // Get total count first
    const totalCount = await getCountFromServer(
      query(baseQuery, ...conditions)
    ).then(res => res.data().count);
    
    const totalPages = Math.ceil(totalCount / pageSize);
    const offset = (page - 1) * pageSize;
    
    // For offset-based pagination, we need to fetch all documents up to the desired offset
    // This is not efficient for large datasets, but it's simple and works correctly
    const allDocsQuery = query(
      baseQuery,
      ...conditions,
      orderBy("created_date", "desc"),
      limit(offset + pageSize)
    );
    
    const allDocsSnapshot = await getDocs(allDocsQuery);
    const allDocs = allDocsSnapshot.docs;
    
    // Slice the documents to get the current page
    const pageData = allDocs.slice(offset, offset + pageSize);
    
    return {
      data: pageData.map((doc) => ({ id: doc.id, ...doc.data() })),
      totalPages,
      currentPage: page,
      totalCount,
      hasNext: page < totalPages,
      hasPrev: page > 1
    };
  } catch (error) {
    console.error("Error fetching paginated transactions:", error);
    return {
      data: [],
      totalPages: 0,
      currentPage: 1,
      totalCount: 0,
      hasNext: false,
      hasPrev: false
    };
  }
}

// Contacts pagination with simple approach
export async function getContactsPaginatedSimple(
  page: number = 1,
  pageSize: number = 10,
  statusFilter: string = "ALL"
) {
  try {
    // Build query to get all contacts (or filtered)
    let queryBuilder = query(collection(db, "contacts"));
    
    // Add status filter if not "ALL"
    if (statusFilter !== "ALL") {
      queryBuilder = query(queryBuilder, where("group", "==", statusFilter));
    }
    
    // Order by name
    queryBuilder = query(queryBuilder, orderBy("name", "asc"));
    
    const allSnapshot = await getDocs(queryBuilder);
    
    const allContacts = allSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Calculate pagination
    const totalCount = allContacts.length;
    const startIndex = (page - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const contacts = allContacts.slice(startIndex, endIndex);
    
    return {
      contacts,
      totalCount,
      hasMore: endIndex < totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / pageSize)
    };
  } catch (error) {
    console.error("Error in getContactsPaginatedSimple:", error);
    throw error;
  }
}

// Purchase transactions pagination with simple approach
export async function getPurchaseTransactionPaginatedSimple(
  page: number = 1,
  pageSize: number = 10,
  statusFilter?: string
) {
  try {
    // Build query to get all purchase transactions
    let queryBuilder = query(
      collection(db, "transactions"),
      where("transaction_type", "==", TransactionType.BUY)
    );
    
    // Add status filter if specified
    if (statusFilter && statusFilter !== "ALL") {
      queryBuilder = query(queryBuilder, where("status", "==", statusFilter));
    }
    
    // Order by creation date descending
    queryBuilder = query(queryBuilder, orderBy("created_date", "desc"));
    
    const allSnapshot = await getDocs(queryBuilder);
    
    const allTransactions = allSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Calculate pagination
    const totalCount = allTransactions.length;
    const startIndex = (page - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    const data = allTransactions.slice(startIndex, endIndex);
    
    return {
      data,
      totalCount,
      hasMore: endIndex < totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / pageSize),
      lastDoc: data.length > 0 ? data[data.length - 1] : null
    };
  } catch (error) {
    console.error("Error in getPurchaseTransactionPaginatedSimple:", error);
    throw error;
  }
}
