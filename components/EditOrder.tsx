"use client";
import { useState, useEffect, FormEvent, ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { getProductByID, getProductBySKU, getSellTransactionByTransactionId, generateRandomSellTransactionId, getProductWarehouse, createSellTransactionv2, updateSellTransaction, getContactsByName, getContactsPaginated, getSalesMethods, getShippingMethods } from "@/app/firebase/firestore";
import Modal from "@/components/modal";
import { ModalTitle } from '@/components/enum';
import { Timestamp } from "firebase/firestore";
import { createContact } from "@/app/firebase/firestore";
import ProductSection from "./ProductSection";
import {VatType, TransactionType} from "@/app/firebase/enum";
import { OrderHistoryEntry, StatusChangeEntry } from "@/app/firebase/interfaces";
import { useAuth } from "@/app/contexts/AuthContext";
import { OrderStatus, ShippingStatus, PaymentStatus } from "@/app/firebase/enum";

// Define types for the component
interface Warehouse {
  [key: string]: any;
}

interface OrderItem {
  [key: string]: any;
}

interface formOrderItem {
    name: string;
    sku: string;
    quantity: number;
    initial_quantity: number;
    price: number;
    discount: number;
    subtotal: number;
    warehouse_id: string;  
    unit_type: string;
}

interface OrderState {
  transaction_id: string;
  transaction_type: TransactionType;
  sell_method: string;
  vat_type: VatType;
  client_chat_name: string;
  client_name: string;
  client_id: string;
  client_tel: string;
  client_email: string;
  client_address: string;
  client_description: string;
  tax_id: string;
  branch_name: string;
  branch_id: string;
  warehouse: string;
  shipping_method: string;
  shipping_address: string;
  notes: string;
  shipping_cost: number;
}

interface ModalState {
  isOpen: boolean;
  title: string;
  message: string;
}

interface EditSellOrderFormProps {
  trigger?: boolean;
  setTrigger?: React.Dispatch<React.SetStateAction<boolean>>;
  ref_transaction_id?: string; // Made optional to support both ways
  transactionId?: string; // Added new prop for route param
}

interface FormattedOrderData extends OrderState {
  status: string;
  items: formOrderItem[];
  total_discount: number;
  total_amount: number;
  total_vat: number;
  total_amount_no_vat: number;
  payment_method: string;
  payment_status: string;
  shipping_status: string;
  created_by: string;
  updated_by: string;
  created_date: any;
  updated_date: any;
  status_history: StatusChangeEntry[];
  edit_history: OrderHistoryEntry[];
}

interface Contact {
  id: string;
  name: string;
  client_id: string;
  tel: string;
  email: string;
  address: string;
  tax_id: string;
  branch_name: string;
  branch_id: string;
}

interface Product {
  id: string;
  product_code: string;
  product_name: string;
  quantity: number;
  price: number;
  discount?: number;
  total: number;
  stock?: number;
  unit_type: string;
}

export default function EditSellOrderForm({ 
  trigger,
  setTrigger,
  ref_transaction_id,
  transactionId,
}: EditSellOrderFormProps) {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [salesMethods, setSalesMethods] = useState<Array<{value: string, label: string}>>([]);
  const [shippingMethods, setShippingMethods] = useState<Array<{value: string, label: string}>>([]);
  const router = useRouter();
  const { currentUser, hasPermission } = useAuth();
  const userName = currentUser?.displayName || currentUser?.email || "UNKNOW";
  
  // Get the transaction ID from either prop
  const actualTransactionId = transactionId || ref_transaction_id;
  
  const [orderState, setOrderState] = useState<OrderState>({
    transaction_id: "",
    transaction_type: TransactionType.SELL,
    sell_method: "",
    vat_type: VatType.VAT7,
    client_chat_name: "",
    client_name: "",
    client_id: "",
    client_tel: "",
    client_email: "",
    client_address: "",
    client_description: "",
    tax_id: "",
    branch_name: "",
    branch_id: "",
    warehouse: "คลังสินค้าหลัก",
    shipping_method: "หน้าร้าน",
    shipping_address: "",
    notes: "",
    shipping_cost: 0
  });

  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [totalOrderAmount, setTotalOrderAmount] = useState<number>(0);
  const [totalVatAmount, setTotalVatAmount] = useState<number>(0);
  const [totalOrderAmountNoVat, setTotalOrderAmountNoVat] = useState<number>(0);
  const [totalDiscountAmount, setTotalDiscountAmount] = useState<number>(0);

  const [validationError, setValidationError] = useState<string>("");
  const [isCreateContactDisabled, setisCreateContactDisabled] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [lastSubmitTime, setLastSubmitTime] = useState<number>(0);
  const [modalState, setModalState] = useState<ModalState>({
    isOpen: false,
    title: "",
    message: "",
  });

  const [confirmModalState, setConfirmModalState] = useState({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  const [contactSuggestions, setContactSuggestions] = useState<any[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [originalTransactionData, setOriginalTransactionData] = useState<any>(null);

  const [products, setProducts] = useState<Product[]>([
      { id: '', product_code: '', product_name: '', quantity: 0, price: 0, discount: 0, total: 0, unit_type: 'ชิ้น' }
    ]);

  const [allDiscountAmount, setAllDiscountAmount] = useState<number>(0);
  const [isDiscountPercent, setIsDiscountPercent] = useState<boolean>(false);
    

  useEffect(() => {
    const fetchData = async (): Promise<void> => {
      if (actualTransactionId) { // Use actualTransactionId instead of ref_transaction_id
        let transactionData:any = await getSellTransactionByTransactionId(actualTransactionId);
        
        // Check if the transaction can be edited (allow PENDING, APPROVED, and SHIPPING)
        if (transactionData.status === OrderStatus.CANCELLED) {
          setModalState({
            isOpen: true,
            title: ModalTitle.ERROR,
            message: "ไม่สามารถแก้ไขรายการที่ถูกยกเลิกแล้ว",
          });
          router.push("/sales"); // Redirect back to sales page
          return;
        }

  // Load stored absolute discount, then convert to percent after we have product data
  const storedAbsoluteDiscount = Number(transactionData.total_discount || 0);
  setOriginalTransactionData(transactionData); // Store original data
  setOrderState(prev => ({
          ...prev,
          transaction_id: sanitizeValue(transactionData.transaction_id) || actualTransactionId,
          transaction_type: sanitizeValue(transactionData.transaction_type),
          sell_method: sanitizeValue(transactionData.sell_method),
          vat_type: sanitizeValue(transactionData.vat_type),
          client_chat_name: sanitizeValue(transactionData.client_chat_name), 
          client_name: sanitizeValue(transactionData.client_name),
          client_id: sanitizeValue(transactionData.client_id),
          client_tel: sanitizeValue(transactionData.client_tel),
          client_email: sanitizeValue(transactionData.client_email),
          client_address: sanitizeValue(transactionData.client_address),
          client_description: sanitizeValue(transactionData.client_description),
          tax_id: sanitizeValue(transactionData.tax_id),
          branch_name: sanitizeValue(transactionData.branch_name),
          branch_id: sanitizeValue(transactionData.branch_id),
          warehouse: sanitizeValue(transactionData.warehouse) || "คลังสินค้าหลัก",
          shipping_method: sanitizeValue(transactionData.shipping_method) || "หน้าร้าน",
          shipping_address: sanitizeValue(transactionData.shipping_address),
          notes: sanitizeValue(transactionData.notes),
          shipping_cost: Number(transactionData.shipping_cost) || 0
        }));
        let transformedItemData = await transformItemData(transactionData.items);
        setProducts(transformedItemData)

        // Convert absolute discount -> percent (one-time) if base sum > 0
        try {
          const absoluteDiscount = storedAbsoluteDiscount;
          const baseSum = transformedItemData.reduce((acc: number, it: any) => {
            const qty = Number(it.quantity || 0);
            const price = Number(it.price || 0);
            return acc + qty * price;
          }, 0);

          if (baseSum > 0 && absoluteDiscount > 0) {
            const percent = (absoluteDiscount / baseSum) * 100;
            setAllDiscountAmount(Number(percent.toFixed(2)));
            setIsDiscountPercent(true);
          } else {
            setAllDiscountAmount(absoluteDiscount);
            setIsDiscountPercent(false);
          }
        } catch (err) {
          setAllDiscountAmount(storedAbsoluteDiscount);
          setIsDiscountPercent(false);
        }

        setisCreateContactDisabled(!!transactionData.client_id); // Disable contact creation if client_id exists
      } else {
        // Handle case where no transaction ID is provided
        setModalState({
          isOpen: true,
          title: ModalTitle.ERROR,
          message: "ไม่พบรหัสรายการสำหรับแก้ไข",
        });
      }

      try {
        const warehouseData = await getProductWarehouse();
        setWarehouses(warehouseData);
        
        const methodsData = await getSalesMethods();
        setSalesMethods(methodsData);

        const shippingMethodsData = await getShippingMethods();
        setShippingMethods(shippingMethodsData);
      } catch (error) {
        setModalState({
          isOpen: true,
          title: ModalTitle.ERROR,
          message: `เกิดข้อผิดพลาด: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    };
    fetchData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actualTransactionId]); // Depend on actualTransactionId to refetch if it changes

    const handleSaveContact = async () => {
      if (!orderState.client_name.trim()) {
        setModalState({
          isOpen: true,
          title: ModalTitle.WARNING,
          message: "กรุณากรอกชื่อผู้ติดต่อ",
        });
        return;
      }
      try {
        const contact = {
          name: sanitizeValue(orderState.client_name),
          client_id: "",
          tax_reference: {
            tax_id: sanitizeValue(orderState.tax_id),
            branch_name: sanitizeValue(orderState.branch_name),
            branch_number: sanitizeValue(orderState.branch_id)
          },
          contact_info: {
            name: "",
            email: sanitizeValue(orderState.client_email),
            phone: sanitizeValue(orderState.client_tel),
            home_phone: "",
            fax: ""
          },
          social_media: {
            facebook: "",
            line: "",
            instagram: ""
          },
          address: sanitizeValue(orderState.client_address),
          group: "",
          notes: "",
          created_date: Timestamp.now(),
          updated_date: Timestamp.now()
        };
  
        let address  = await createContact(contact);

        setOrderState(prev => ({
          ...prev,
          client_id: address.client_id,
        }));
        setisCreateContactDisabled(true); // Disable after creating/linking contact

      } catch (error) {
        setModalState({
          isOpen: true,
          title: ModalTitle.ERROR,
          message: `ไม่สามารถสร้างผู้ติดต่อได้: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    };

  // const generateSKU = async (): Promise<void> => { // Not needed for edit
  //   try {
  //     const id = await generateRandomSellTransactionId();
  //     setOrderState(prev => ({
  //       ...prev,
  //       transaction_id: id,
  //     }));
  //   } catch (error) {
  //     setModalState({
  //       isOpen: true,
  //       title: ModalTitle.ERROR,
  //       message: `ไม่สามารถสร้างรายการได้: ${error instanceof Error ? error.message : String(error)}`,
  //     });
  //   }
  // };

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>): void => {
    const { name, value } = e.target;
    setOrderState(prev => ({
      ...prev,
      [name]: value
    }));
    setValidationError("");
  };

  const handleClientNameChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const { value } = e.target;
    setOrderState(prev => ({
      ...prev,
      client_name: value,
      // Reset related client fields if name changes, to encourage re-selection or new contact creation
      client_id: "",
      client_tel: "",
      client_email: "",
      client_address: "",
      tax_id: "",
      branch_name: "",
      branch_id: ""
    }));
    setisCreateContactDisabled(false);

    if (value.length >= 2) {
      try {
        const contacts = await getContactsByName(value);
        setContactSuggestions(contacts);
        setShowSuggestions(true);
      } catch (error) {
        console.error("Error fetching contacts:", error);
      }
    } else {
      setContactSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const handleClientNameClick = async () => {
    try {
      const { contacts } = await getContactsPaginated(null, 50);  
      setContactSuggestions(contacts);
      setShowSuggestions(true);
    } catch (error) {
      console.error("Error fetching contacts:", error);
    }
  };

  const handleContactSelect = (contact : any) => {
    setOrderState(prev => ({
      ...prev,
      client_name: sanitizeValue(contact.name),
      client_id: sanitizeValue(contact.client_id),
      client_tel: sanitizeValue(contact.contact_info?.phone),
      client_email: sanitizeValue(contact.contact_info?.email),
      client_address: sanitizeValue(contact.address),
      tax_id: sanitizeValue(contact.tax_reference?.tax_id),
      branch_name: sanitizeValue(contact.tax_reference?.branch_name),
      branch_id: sanitizeValue(contact.tax_reference?.branch_number)
    }));
    setShowSuggestions(false);
    setisCreateContactDisabled(true);
  };

  async function transformItemData(originalData: any[]): Promise<Product[]> {
    if (!originalData) return []; // Add a guard for undefined originalData
    return Promise.all(originalData.map(async item => {
      let leatest_product:any = await getProductBySKU(item.sku);
      return {
        id: item.sku,
        product_code: item.sku,
        product_name: leatest_product.name,
        quantity: item.quantity ?? 0,
        price: item.price,
        discount: item.discount ?? 0,
        total: item.subtotal ?? 0,
        stock: leatest_product.stocks?.[orderState.warehouse] ?? leatest_product.stocks?.['คลังสินค้าหลัก'] ?? 0, // Safer stock access
        unit_type: leatest_product.unit_type
      };
    }));
  }

  const handleProductsChange = (products: OrderItem[], totalAmount: number, totalAmountNoVat: number, vatAmount: number, totalDiscount: number = 0, isPercentDiscount: boolean = false): void => {
    setOrderItems(products);
    setTotalOrderAmount(totalAmount);
    setTotalOrderAmountNoVat(totalAmountNoVat);
    setTotalVatAmount(vatAmount);
    setTotalDiscountAmount(totalDiscount);
    setIsDiscountPercent(isPercentDiscount);
  };

  const handleSaveConfirmation = (): void => {
    // Prevent showing confirmation modal if another modal is open or already submitting
    if (modalState.isOpen || isSubmitting) {
      return;
    }
    
    if (!orderState.transaction_id.trim()) {
      setValidationError("ไม่พบรหัสรายการสำหรับแก้ไข");
      setModalState({
        isOpen: true,
        title: ModalTitle.WARNING,
        message: `ไม่พบรหัสรายการสำหรับแก้ไข`,
      });
      return;
    }
    
    if (!orderItems.length || orderItems.every(item => item.id === '')) {
      setValidationError("กรุณาเพิ่มสินค้าในรายการ");
      setModalState({
        isOpen: true,
        title: ModalTitle.WARNING,
        message: `กรุณาเพิ่มสินค้าในรายการ`,
      });
      return;
    }

    const shippingCost = Number(orderState.shipping_cost);
    if (Math.abs((shippingCost + totalOrderAmountNoVat + totalVatAmount) - totalOrderAmount) > 1) {
      setValidationError("ยอดรวมไม่ถูกต้อง กรุณาลองอีกครั้ง");
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: "ยอดรวมไม่ถูกต้อง กรุณาลองอีกครั้ง",
      });
      return;
    }

    // Show confirmation modal
    const originalTotal = originalTransactionData?.total_amount || 0;
    const originalDiscount = originalTransactionData?.total_discount || 0;
    const newTotal = totalOrderAmount;
    const newDiscount = totalDiscountAmount;
    
    const totalDifference = newTotal - originalTotal;
    const discountDifference = newDiscount - originalDiscount;
    
    const totalDifferenceText = totalDifference > 0 ? `+${totalDifference.toLocaleString()}` : `${totalDifference.toLocaleString()}`;
    const discountDifferenceText = discountDifference > 0 ? `+${discountDifference.toLocaleString()}` : `${discountDifference.toLocaleString()}`;
    
    const totalChangeColor = totalDifference > 0 ? "เพิ่มขึ้น" : totalDifference < 0 ? "ลดลง" : "ไม่เปลี่ยนแปลง";
    const discountChangeColor = discountDifference > 0 ? "เพิ่มขึ้น" : discountDifference < 0 ? "ลดลง" : "ไม่เปลี่ยนแปลง";
    
    const comparisonMessage = `คุณต้องการบันทึกการแก้ไขรายการขายนี้หรือไม่?

📊 เปรียบเทียบยอดรวม:
• ยอดเดิม: ${originalTotal.toLocaleString()} บาท
• ยอดใหม่: ${newTotal.toLocaleString()} บาท
• ความแตกต่าง: ${totalDifferenceText} บาท (${totalChangeColor})

💰 เปรียบเทียบส่วนลด:
• ส่วนลดเดิม: ${originalDiscount.toLocaleString()} บาท
• ส่วนลดใหม่: ${newDiscount.toLocaleString()} บาท${newTotal > 0 ? ` (${((newDiscount / (totalOrderAmountNoVat + newDiscount)) * 100).toFixed(1)}%)` : ''}
• ความแตกต่าง: ${discountDifferenceText} บาท (${discountChangeColor})

${(totalDifference !== 0 || discountDifference !== 0) ? '⚠️ การเปลี่ยนแปลงนี้จะส่งผลต่อยอดขายและสต็อกสินค้า' : '✅ ไม่มีการเปลี่ยนแปลงยอดรวมและส่วนลด'}`;
    
    setConfirmModalState({
      isOpen: true,
      title: ModalTitle.CONFIRM,
      message: comparisonMessage,
      onConfirm: handleSave,
    });
  };

  const handleSave = async (): Promise<void> => { // This will become handleUpdate
    try {
      setIsSubmitting(true);
      setValidationError("");
      setConfirmModalState(prev => ({ ...prev, isOpen: false })); // Close confirmation modal

      // Create a new edit history entry to record this change
      const newEditHistoryEntry: OrderHistoryEntry = {
        updated_at: Timestamp.now(),
        created_by: userName,
        old_value: {
          items: originalTransactionData?.items,
          total_amount: originalTransactionData?.total_amount
        },
        new_value: {
          items: orderItems.filter(item => item.id !== '').map(item => ({
            name: item.product_name,
            sku: item.product_code,
            quantity: item.quantity,
            price: item.price
          })),
          total_amount: totalOrderAmount
        }
      };

      // Only include fields that are allowed to be edited in the formatted transaction data
      const formattedTransactionData: FormattedOrderData = {
        // Fields that can be edited by user
        sell_method: orderState.sell_method,
        vat_type: orderState.vat_type,
        client_chat_name: orderState.client_chat_name,
        client_name: orderState.client_name,
        client_id: orderState.client_id,
        client_tel: orderState.client_tel,
        client_email: orderState.client_email,
        client_address: orderState.client_address,
        client_description: orderState.client_description,
        tax_id: orderState.tax_id,
        branch_name: orderState.branch_name,
        branch_id: orderState.branch_id,
        warehouse: orderState.warehouse,
        shipping_method: orderState.shipping_method,
        shipping_address: orderState.shipping_address,
        notes: orderState.notes,
        shipping_cost: Number(orderState.shipping_cost),
        
        // Modified items data
        items: orderItems.filter(item => item.id !== '').map(item => ({
          name: item.product_name,
          sku: item.product_code,
          quantity: item.quantity,
          unit_type: item.unit_type,
          initial_quantity: item.stock,
          price: item.price,
          discount: item.discount,
          subtotal: item.total,
          warehouse_id: orderState.warehouse
        })),
        
        // Updated calculation fields
        total_discount: totalDiscountAmount,
        total_amount_no_vat: totalOrderAmountNoVat,
        total_vat: totalVatAmount,
        total_amount: totalOrderAmount,
        
        // Fields that should not be modified - preserve original values
        transaction_id: originalTransactionData.transaction_id,
        transaction_type: originalTransactionData.transaction_type,
        status: originalTransactionData.status,
        payment_method: originalTransactionData.payment_method || "",
        payment_status: originalTransactionData.payment_status || PaymentStatus.PENDING,
        shipping_status: originalTransactionData.shipping_status || ShippingStatus.PENDING,
        created_by: originalTransactionData.created_by || userName,
        created_date: originalTransactionData.created_date || Timestamp.now(),
        
        // Fields that should be updated for this edit
        updated_by: userName,
        updated_date: Timestamp.now(),
        
        // Add the new edit history entry while preserving existing history
        status_history: originalTransactionData.status_history || [],
        edit_history: [...(originalTransactionData.edit_history || []), newEditHistoryEntry]
      };

      // Update the sell transaction - use transaction_id
      const cleanedTransactionData = filterUndefinedValues(formattedTransactionData);
      await updateSellTransaction(orderState.transaction_id, cleanedTransactionData);

      setModalState({
        isOpen: true,
        title: ModalTitle.SUCCESS,
        message: "รายการถูกแก้ไขเรียบร้อยแล้ว",
      });

      if (trigger !== undefined && setTrigger !== undefined) {
        setTrigger(!trigger);
      }
      else {
        router.push("/sales"); // Redirect back to sales page after successful edit
      }

    } catch (error) {
      setValidationError("เกิดข้อผิดพลาด: " + String(error));
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: `${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = async (e: FormEvent<HTMLFormElement>): Promise<void> => {
    e.preventDefault();
    
    // Prevent multiple submissions and debounce rapid clicks
    const now = Date.now();
    if (isSubmitting || (now - lastSubmitTime < 1000)) { // 1 second debounce
      return;
    }
    setLastSubmitTime(now);
    
    try {
      if(orderState.client_id === "" && orderState.client_name.trim() !== ""){
        let contacts: any = await getContactsByName(orderState.client_name);
        let contactFiltered = contacts.filter((contact: Contact) => contact.name === orderState.client_name);
        if (contactFiltered.length === 0) {
          // If it's an edit form, creating a new contact might need confirmation or different UI flow
          // For now, let's assume we might still want to create/link if no ID but name exists
          await handleSaveContact(); 
        }
        else if (contactFiltered.length > 0 && contactFiltered[0].client_id) {
          setOrderState(prev => ({
            ...prev,
            client_id: contactFiltered[0].client_id,
          }));
          setisCreateContactDisabled(true);
        }
      }
    } catch (error) {
      setModalState({
        isOpen: true,
        title: ModalTitle.ERROR,
        message: `${error instanceof Error ? error.message : String(error)}`,
      });
      return; // Stop here if there's an error
    }
    
    // Only proceed to confirmation if no errors occurred
    handleSaveConfirmation(); // This will call the confirmation logic
  };

  const closeModal = (): void => {
    setModalState(prev => ({
      ...prev,
      isOpen: false
    }));
  };

  const closeConfirmModal = (): void => {
    setConfirmModalState(prev => ({
      ...prev,
      isOpen: false
    }));
  };

  // Utility function to sanitize values and remove undefined
  const sanitizeValue = (value: any): any => {
    if (value === undefined || value === null) {
      return "";
    }
    return value;
  };

  // Utility function to filter out undefined values from objects before Firestore operations
  const filterUndefinedValues = (obj: any): any => {
    const filtered: any = {};
    for (const [key, value] of Object.entries(obj)) {
      if (value !== undefined) {
        if (typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Timestamp)) {
          filtered[key] = filterUndefinedValues(value);
        } else {
          filtered[key] = value;
        }
      }
    }
    return filtered;
  };

  return (
    <>
      <Modal 
        isOpen={modalState.isOpen} 
        onClose={closeModal} 
        title={modalState.title} 
        message={modalState.message}
      />
      
      {/* Confirmation Modal */}
      <Modal 
        isOpen={confirmModalState.isOpen} 
        onClose={closeConfirmModal} 
        onConfirm={confirmModalState.onConfirm}
        title={ModalTitle.CONFIRM} 
        message={confirmModalState.message}
      />

      <div className="p-4 rounded-lg shadow-lg w-full mx-auto bg-white dark:bg-zinc-800">
        <h1 className="text-xl font-semibold mb-4">แก้ไขรายการขาย</h1> {/* Changed title */}
        <form onSubmit={handleFormSubmit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="p-4 border border-gray-200 rounded-lg dark:border-gray-700 bg-white dark:bg-zinc-800 shadow-md">
              <h3 className="text-sm font-semibold mb-3 text-gray-700 dark:text-gray-300">ข้อมูล</h3>
              <div className="relative mb-3">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ประเภท</label>
                <input 
                  type="text" 
                  name="transaction_type" 
                  placeholder="ประเภท" 
                  value={'สินค้าขายออก'} 
                  disabled={true} 
                  onChange={handleChange} 
                  className="w-full border p-2 pt-1 rounded-md text-sm bg-gray-100 dark:bg-zinc-700 dark:border-gray-700" 
                />
              </div>
              
              <div className="relative mb-3">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">รายการ<span className="text-red-500">*</span></label> 
                <input 
                  type="text" 
                  name="transaction_id" 
                  placeholder="รหัสรายการ" 
                  disabled={true} // Transaction ID should not be editable
                  value={orderState.transaction_id} 
                  onChange={handleChange} 
                  className="w-full border p-2 pt-1 rounded-md text-sm bg-gray-100 dark:bg-zinc-700 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                />
              </div>
              
              <div className="relative mb-3">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ช่องทางการขาย<span className="text-red-500">*</span></label> 
                <select
                  name="sell_method"
                  value={orderState.sell_method}
                  onChange={handleChange}
                  required
                  className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                >
                  <option value="">เลือกช่องทางการขาย</option>
                  {salesMethods.length > 0 ? (
                    salesMethods.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="ร้านค้า">ร้านค้า</option>
                      <option value="Facebook">Facebook</option>
                      <option value="Line">Line</option>
                      <option value="เว็บไซต์">เว็บไซต์</option>
                      <option value="Instagram">Instagram</option>
                      <option value="อื่นๆ">อื่นๆ</option>
                    </>
                  )}
                </select>
              </div>

              <div className="relative mb-3">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ชื่อแชท</label> 
                <input 
                  type="text" 
                  name="client_chat_name" 
                  placeholder="ชื่อแชท" 
                  value={orderState.client_chat_name} 
                  onChange={handleChange} 
                  className="w-full border p-2 pt-1 rounded-md text-sm  dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                />
              </div>
              
              <div className="relative">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ประเภทภาษี</label> 
                <select
                  name="vat_type"
                  value={orderState.vat_type}
                  onChange={handleChange}
                  className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all"
                >
                  <option value={VatType.VAT0}>รวมภาษีมูลค่าเพิ่ม 7%</option>
                  <option value={VatType.VAT7}>แยกภาษีมูลค่าเพิ่ม 7%</option>
                  <option value={VatType.NO_VAT}>ไม่มีภาษีมูลค่าเพิ่ม</option>
                </select>
              </div>
            </div>
            <div className="p-4 border border-gray-200 rounded-lg dark:border-gray-700 bg-white dark:bg-zinc-800 shadow-md">
              <h3 className="text-sm font-semibold mb-3 text-gray-700 dark:text-gray-300">ข้อมูลลูกค้าจัดส่ง</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-md dark:border-gray-700 mb-3 ">
                <div className="relative">
                  <input 
                    type="text" 
                    name="client_name" 
                    placeholder="ชื่อ" 
                    value={orderState.client_name} 
                    onChange={handleClientNameChange}
                    onClick={handleClientNameClick}
                    className="w-full border p-2 rounded-md mb-2 text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                    autoComplete="off"
                    required
                  /> 
                  <span className="absolute right-3 top-2 text-red-500">*</span>
                  <div ref={(node) => {
                    const handleClickOutside = (e: MouseEvent) => {
                      if (node && !node.contains(e.target as Node)) {
                        setShowSuggestions(false);
                      }
                    };
                    if (node) {
                      document.addEventListener('mousedown', handleClickOutside);
                    }
                    return () => {
                      document.removeEventListener('mousedown', handleClickOutside);
                    };
                  }}>
                    {showSuggestions && contactSuggestions.length > 0 && (
                      <div className="absolute z-10 w-full bg-white border rounded-md shadow-lg max-h-60 overflow-y-auto dark:bg-zinc-800 animate-fadeIn">
                        {contactSuggestions.map((contact) => (
                          <div
                            key={contact.id}
                            className="p-2 hover:bg-gray-100 cursor-pointer dark:hover:bg-zinc-700 transition-colors"
                            onClick={() => handleContactSelect(contact)}
                          >
                            <div className="font-semibold">{contact.name}</div>
                            <div className="text-sm text-gray-600 dark:text-gray-400">{contact.tel}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <input 
                  type="text" 
                  name="client_id" 
                  placeholder="รหัสลูกค้า" 
                  value={orderState.client_id} 
                  onChange={handleChange} 
                  className="w-full border p-2 rounded-md mb-2 text-sm bg-gray-100 dark:bg-zinc-700 dark:border-gray-700" 
                  disabled={true}
                />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="relative">
                  <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">เบอร์โทร</label>
                  <input 
                    type="text" 
                    name="client_tel" 
                    value={orderState.client_tel} 
                    onChange={handleChange} 
                    className="w-full border p-2 pt-1 rounded-md mb-3 text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                  />
                </div>
                <div className="relative">
                  <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">อีเมล</label>
                  <input 
                    type="text" 
                    name="client_email" 
                    value={orderState.client_email} 
                    onChange={handleChange} 
                    className="w-full border p-2 pt-1 rounded-md mb-3 text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                  />
                </div>
              </div>
              <div className="relative mb-3">
                <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ที่อยู่</label>
                <input 
                  type="text" 
                  name="client_address" 
                  value={orderState.client_address} 
                  onChange={handleChange} 
                  className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                />
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                <div className="relative">
                  <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">เลขประจำตัวผู้เสียภาษี</label>
                  <input 
                    type="text" 
                    name="tax_id" 
                    value={orderState.tax_id} 
                    onChange={handleChange} 
                    className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                  />
                </div>
                <div className="relative">
                  <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">ชื่อสาขา</label>
                  <input 
                    type="text" 
                    name="branch_name" 
                    value={orderState.branch_name} 
                    onChange={handleChange} 
                    className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                  />
                </div>
                <div className="relative">
                  <label className="absolute -top-2 left-2 text-xs bg-white dark:bg-zinc-800 px-1 text-gray-500 dark:text-gray-400">รหัสสาขา</label>
                  <input 
                    type="text" 
                    name="branch_id" 
                    value={orderState.branch_id} 
                    onChange={handleChange} 
                    className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all" 
                  />
                </div>
              </div>

              {hasPermission('customers', 'create') && !isCreateContactDisabled ? ( // Only show if contact can be created and is not yet linked/disabled
                <button
                  type="button"
                  className={`w-fit h-fit p-2 px-4 text-sm rounded-md text-white ${
                    isCreateContactDisabled
                      ? "bg-gray-500 cursor-not-allowed"
                      : "bg-gradient-to-r from-gray-800 to-gray-900 hover:from-gray-700 hover:to-gray-800 text-white rounded text-sm transition-colors"
                  } transition-colors flex items-center gap-1 shadow-sm`}
                  disabled={isCreateContactDisabled}
                  onClick={handleSaveContact}
                >
                  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" fill="currentColor" className="bi bi-person-plus" viewBox="0 0 16 16">
                    <path d="M6 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm2-3a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm4 8c0 1-1 1-1 1H1s-1 0-1-1 1-4 6-4 6 3 6 4zm-1-.004c-.001-.246-.154-.986-.832-1.664C9.516 10.68 8.289 10 6 10c-2.29 0-3.516.68-4.168 1.332-.678.678-.83 1.418-.832 1.664h10z"/>
                    <path fillRule="evenodd" d="M13.5 5a.5.5 0 0 1 .5.5V7h1.5a.5.5 0 0 1 0 1H14v1.5a.5.5 0 0 1-1 0V8h-1.5a.5.5 0 0 1 0-1H13V5.5a.5.5 0 0 1 .5-.5z"/>
                  </svg>
                  เพิ่มลูกค้า
                </button>
              ) : null}
            </div>
          </div>

          <ProductSection 
            onProductsChange={handleProductsChange} 
            warehouseName={orderState.warehouse}
            vatType={orderState.vat_type}
            shippingCost={orderState.shipping_cost}
            products={products} // Pass loaded products
            setProducts={setProducts} // Pass setProducts to allow ProductSection to update them
            initialTotalDiscount={allDiscountAmount}
            initialIsPercentDiscount={true} // Default to fixed amount since no type field exists
          />

          <div className="mt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <div className="mb-4"> 
              <h3 className="text-sm font-semibold mb-2">ช่องทางจัดส่ง</h3>
              <select
                  name="shipping_method"
                  value={orderState.shipping_method}
                  onChange={handleChange}
                  required
                  className="w-full border p-2 rounded-md mb-2 text-sm dark:border-gray-700"
                >
                  {shippingMethods.length > 0 ? (
                    shippingMethods.map((method) => (
                      <option key={method.value} value={method.value}>
                        {method.label}
                      </option>
                    ))
                  ) : (
                    <>
                      <option value={"หน้าร้าน"}>หน้าร้าน</option>
                      <option value={"ไปรษณีย์"}>ไปรษณีย์</option>
                    </>
                  )}
                </select>

              <h3 className="text-sm font-semibold mb-2">ที่อยู่จัดส่ง</h3>
              <textarea
                name="shipping_address"
                value={orderState.shipping_address}
                onChange={handleChange}
                rows={3}
                className="w-full border p-2 pt-1 rounded-md text-sm dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all resize-none mb-2"
              />

              <h3 className="text-sm font-semibold mb-2">หมายเหตุ</h3>
              <input 
                type="text" 
                name="notes" 
                placeholder="หมายเหตุ" 
                value={orderState.notes} 
                onChange={handleChange} 
                className="w-full border p-2 rounded-md mb-2 text-sm dark:border-gray-700" 
              />
              </div>
              <div className="mb-4">
                <h3 className="text-sm font-semibold mb-2">ออกจากคลังสินค้า</h3>
                <select 
                  name="warehouse" 
                  value={orderState.warehouse} 
                  onChange={handleChange} 
                  className="w-full border p-2 rounded-md mb-2 text-sm dark:border-gray-700"
                >
                  <option value="" disabled>เลือกคลังสินค้า</option>
                  {warehouses.map((warehouse) => (
                    <option key={warehouse.warehouse_name} value={warehouse.warehouse_name}>
                      {warehouse.warehouse_name}
                    </option>
                  ))}
                </select>
                <h3 className="text-sm font-semibold mb-2">ค่าส่ง</h3>
                <input 
                type="number" 
                inputMode="numeric"
                min="0" 
                required
                name="shipping_cost" 
                placeholder="ค่าส่ง" 
                onWheel={(e) => (e.target as HTMLInputElement).blur()}
                value={orderState.shipping_cost} 
                onChange={handleChange} 
                className="w-full border p-2 rounded-md mb-2 text-sm dark:border-gray-700" 
              />
              </div>
            </div>
          </div>

          {validationError && <p className="text-red-500 text-sm mb-4">{validationError}</p>}
          <div className="flex justify-end space-x-2 mt-4">
            <button 
              type="submit" 
              className={`py-2 px-4 rounded-md text-white ${isSubmitting ? "bg-gray-500 cursor-not-allowed" : "bg-black hover:bg-gray-800"} transition`} 
              disabled={isSubmitting || !orderState.transaction_id} // Disable if no transaction ID
            >
              {isSubmitting ? "กำลังบันทึก..." : "บันทึกการแก้ไข"} {/* Changed button text */}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
