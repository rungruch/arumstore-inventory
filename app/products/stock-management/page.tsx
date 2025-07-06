"use client";

import { useState, useEffect, useRef } from "react";
import { getAllActiveProducts, getProductWarehousePaginated, generateRandomAdjustTransactionId, createAdjustStockTransaction } from "@/app/firebase/firestore";
import ProtectedRoute from "@/components/ProtectedRoute";
import { useAuth } from '@/app/contexts/AuthContext';
import { useUserActivity } from "@/hooks/useUserActivity";
import { Search, Package, Scan, Plus, Minus, Printer, CheckCircle, AlertCircle, BarChart3 } from "lucide-react";
import Image from "next/image";
import { toast, Toaster } from "react-hot-toast";
import ClientBarcodeComponent from "@/components/ClientBarcodeComponent";

interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  price: {
    buy_price: number;
    sell_price: number;
  };
  stocks: Record<string, number>;
  pending_stock: Record<string, number>;
  unit_type: string;
  sku_image?: string;
  barcode?: string; // Make barcode optional
}

interface Warehouse {
  id: string;
  warehouse_id: string;
  warehouse_name: string;
  type: string;
  details: string;
}

interface ScannedItem {
  product: Product;
  quantity: number;
  warehouse: string;
  timestamp: number;
}

type OperationMode = 'add' | 'reduce' | 'print';

export default function StockManagementPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [selectedWarehouse, setSelectedWarehouse] = useState<string>('');
  const [operationMode, setOperationMode] = useState<OperationMode>('add');
  const [scannedItems, setScannedItems] = useState<ScannedItem[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [barcodeProduct, setBarcodeProduct] = useState<Product | null>(null);
  const [barcodeInputValue, setBarcodeInputValue] = useState('');
  const [isBarcodeInputFocused, setIsBarcodeInputFocused] = useState(false);
  
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const { hasPermission, currentUser } = useAuth();
  
  // Use user email for tracking who created and modified records
  const userName = currentUser?.displayName || currentUser?.email || "UNKNOWN";

  // Track user activity
  useUserActivity({
    profile: 'standard',
    trackOnClick: true,
    trackOnKeyboard: true,
  });

  // Load products and warehouses
  useEffect(() => {
    const loadData = async () => {
      setLoading(true);
      try {
        const [productsData, warehousesData] = await Promise.all([
          getAllActiveProducts(),
          getProductWarehousePaginated(null, 100) // Get first 100 warehouses
        ]);
        
        // Transform products data to match our interface
        const transformedProducts = productsData.map((product: any) => ({
          ...product,
          barcode: product.barcode || product.sku // Use barcode if available, otherwise use SKU
        }));
        
        setProducts(transformedProducts);
        setWarehouses(warehousesData.warehouses);
        
        // Set default warehouse to 'คลังสินค้าหลัก' if it exists, otherwise use the first warehouse
        const mainWarehouse = warehousesData.warehouses.find(w => w.warehouse_name === 'คลังสินค้าหลัก');
        if (mainWarehouse) {
          setSelectedWarehouse(mainWarehouse.warehouse_id);
        } else if (warehousesData.warehouses.length > 0) {
          setSelectedWarehouse(warehousesData.warehouses[0].warehouse_id);
        }
      } catch (error) {
        console.error("Error loading data:", error);
        toast.error("เกิดข้อผิดพลาดในการโหลดข้อมูล");
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  // Filter products based on search
  const filteredProducts = products.filter(product => 
    product.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    product.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
    product.description.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Handle barcode scan from hardware scanner
  const handleBarcodeScan = (barcode: string) => {
    if (!barcode.trim()) return;
    
    const product = products.find(p => 
      (p.barcode && p.barcode === barcode) || 
      p.sku === barcode
    );
    
    if (product) {
      // Check if this product is already in the scanned items list
      const existingItemIndex = scannedItems.findIndex(item => 
        item.product.id === product.id && item.warehouse === selectedWarehouse
      );
      
      if (existingItemIndex !== -1) {
        // Product already exists, update quantity
        setScannedItems(prev => 
          prev.map((item, index) => 
            index === existingItemIndex 
              ? { ...item, quantity: item.quantity + 1, timestamp: Date.now() }
              : item
          )
        );
        toast.success(`เพิ่มจำนวน: ${product.name} (${scannedItems[existingItemIndex].quantity + 1})`);
      } else {
        // Add new item
        const scannedItem: ScannedItem = {
          product,
          quantity: 1,
          warehouse: selectedWarehouse,
          timestamp: Date.now()
        };
        
        setScannedItems(prev => [...prev, scannedItem]);
        toast.success(`สแกน: ${product.name}`);
      }
    } else {
      toast.error("ไม่พบสินค้าที่ตรงกับบาร์โค้ด");
    }
  };

  // Handle barcode input (for hardware scanners)
  const handleBarcodeInput = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (barcodeInputValue.trim()) {
        handleBarcodeScan(barcodeInputValue.trim());
        setBarcodeInputValue('');
      }
    }
  };

  // Handle barcode input change (for hardware scanners that type fast)
  const handleBarcodeInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setBarcodeInputValue(value);
    
    // Auto-scan if the value looks like a complete barcode (ends with common barcode suffixes)
    if (value.length >= 8 && /[\r\n\t]$/.test(value)) {
      const cleanValue = value.replace(/[\r\n\t]/g, '');
      handleBarcodeScan(cleanValue);
      setBarcodeInputValue('');
    }
  };

  // Focus barcode input when operation mode changes
  useEffect(() => {
    if ((operationMode === 'add' || operationMode === 'reduce') && barcodeInputRef.current) {
      barcodeInputRef.current.focus();
    }
  }, [operationMode]);

  // Auto-focus barcode input on page load
  useEffect(() => {
    if (operationMode === 'add' || operationMode === 'reduce') {
      const timer = setTimeout(() => {
        if (barcodeInputRef.current) {
          barcodeInputRef.current.focus();
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, []);

  // Handle global keyboard events for barcode scanning
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      // If the barcode input is not focused and we're in add/reduce mode
      if ((operationMode === 'add' || operationMode === 'reduce') && 
          document.activeElement !== barcodeInputRef.current &&
          e.key.length === 1) {
        // Focus the barcode input and add the character
        if (barcodeInputRef.current) {
          barcodeInputRef.current.focus();
        }
      }
    };

    document.addEventListener('keydown', handleGlobalKeyDown);
    return () => document.removeEventListener('keydown', handleGlobalKeyDown);
  }, [operationMode]);

  // Handle scanner error
  const handleScannerError = (error: string) => {
    toast.error(error);
  };

  // Update scanned item quantity
  const updateScannedItemQuantity = (index: number, quantity: number) => {
    if (quantity <= 0) {
      setScannedItems(prev => prev.filter((_, i) => i !== index));
    } else {
      setScannedItems(prev => 
        prev.map((item, i) => i === index ? { ...item, quantity } : item)
      );
    }
  };

  // Confirm stock operation
  const confirmStockOperation = async () => {
    if (scannedItems.length === 0) {
      toast.error("ไม่มีรายการสินค้าที่สแกน");
      return;
    }

    if (!selectedWarehouse) {
      toast.error("กรุณาเลือกคลังสินค้า");
      return;
    }

    setLoading(true);
    
    try {
      // Use direct stock update instead of adjust transaction
      for (const scannedItem of scannedItems) {
        // Get current product data
        const product = products.find(p => p.id === scannedItem.product.id);
        if (!product) continue;

        const currentStock = product.stocks[selectedWarehouse] || 0;
        let newStock: number;
        
        if (operationMode === 'add') {
          newStock = currentStock + scannedItem.quantity;
        } else { // reduce
          newStock = Math.max(0, currentStock - scannedItem.quantity);
        }

        // Update the product stock directly
        const { updateDoc, doc } = await import('firebase/firestore');
        const { db } = await import('@/app/firebase/clientApp');
        
        const productRef = doc(db, "products", scannedItem.product.id);
        await updateDoc(productRef, {
          [`stocks.${selectedWarehouse}`]: newStock,
          updated_date: new Date()
        });

        // Create a transaction record for tracking
        const transactionId = await generateRandomAdjustTransactionId();
        await createAdjustStockTransaction(
          transactionId,
          {
            productId: scannedItem.product.id,
            sku: scannedItem.product.sku,
            quantity: newStock, // Set final stock amount
            newBuyPrice: scannedItem.product.price.buy_price
          },
          selectedWarehouse,
          `Stock ${operationMode === 'add' ? 'เพิ่ม' : 'ลด'} จากระบบ Stock Management (${operationMode === 'add' ? '+' : '-'}${scannedItem.quantity})`,
          userName, // created_by
          userName  // updated_by
        );
      }
      
      toast.success(`${operationMode === 'add' ? 'เพิ่ม' : 'ลด'}สต็อกสำเร็จ`);
      setScannedItems([]);
      
      // Refresh products data
      const updatedProducts = await getAllActiveProducts();
      const transformedUpdatedProducts = updatedProducts.map((product: any) => ({
        ...product,
        barcode: product.barcode || product.sku
      }));
      setProducts(transformedUpdatedProducts);
      
    } catch (error) {
      console.error("Error updating stock:", error);
      toast.error("เกิดข้อผิดพลาดในการอัพเดทสต็อก");
    } finally {
      setLoading(false);
    }
  };

  // Print barcode
  const printBarcode = (product: Product) => {
    setBarcodeProduct(product);
    setShowBarcodeModal(true);
  };

  // Select product for printing
  const toggleProductSelection = (productId: string) => {
    setSelectedProducts(prev => 
      prev.includes(productId) 
        ? prev.filter(id => id !== productId)
        : [...prev, productId]
    );
  };

  // Generate barcode data URL for printing
  const generateBarcodeDataURL = async (value: string): Promise<string> => {
    if (typeof window === 'undefined') return '';
    
    const canvas = document.createElement('canvas');
    try {
      // Use dynamic import for client-side only
      const JsBarcode = (await import('jsbarcode')).default;
      
      JsBarcode(canvas, value, {
        format: "CODE128",
        width: 2,
        height: 80,
        displayValue: true,
        fontSize: 14,
        textMargin: 5,
        background: "#ffffff",
        lineColor: "#000000"
      });
      return canvas.toDataURL();
    } catch (error) {
      console.error("Error generating barcode:", error);
      return '';
    }
  };

  // Print selected products barcodes
  const printSelectedBarcodes = async () => {
    if (selectedProducts.length === 0) {
      toast.error("กรุณาเลือกสินค้าที่ต้องการพิมพ์บาร์โค้ด");
      return;
    }

    // Create a new window for printing
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const selectedProductData = products.filter(p => selectedProducts.includes(p.id));
    
    // Generate barcode data URLs
    const barcodeData = await Promise.all(
      selectedProductData.map(async (product) => ({
        ...product,
        barcodeDataURL: await generateBarcodeDataURL(product.barcode || product.sku)
      }))
    );
    
    printWindow.document.write(`
      <html>
        <head>
          <title>Print Barcodes</title>
          <style>
            body { font-family: Arial, sans-serif; margin: 20px; }
            .barcode-item { 
              display: inline-block; 
              margin: 10px; 
              padding: 10px; 
              border: 1px solid #ccc; 
              text-align: center;
              width: 200px;
            }
            .barcode-image { width: 150px; height: auto; }
            .product-info { margin-top: 5px; font-size: 12px; }
          </style>
        </head>
        <body>
          <h2>บาร์โค้ดสินค้า</h2>
          ${barcodeData.map(product => `
            <div class="barcode-item">
              ${product.barcodeDataURL ? 
                `<img src="${product.barcodeDataURL}" class="barcode-image" alt="Barcode" />` :
                `<div style="height: 80px; background: #f0f0f0; display: flex; align-items: center; justify-content: center; margin-bottom: 10px;">No Barcode</div>`
              }
              <div class="product-info">
                <div><strong>${product.name}</strong></div>
                <div>SKU: ${product.sku}</div>
                <div>Barcode: ${product.barcode || product.sku}</div>
              </div>
            </div>
          `).join('')}
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() {
                window.close();
              }, 1000);
            };
          </script>
        </body>
      </html>
    `);
    
    printWindow.document.close();
  };

  return (
    <ProtectedRoute action="view" module="products">
      <div className="container mx-auto p-3 sm:p-5 min-h-screen bg-gray-50 dark:bg-zinc-900">
        <div className="flex flex-col items-start mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white mb-2">
            จัดการสต็อกสินค้า
          </h1>
          <p className="text-gray-600 dark:text-gray-300">
            ระบบจัดการสต็อกด้วยบาร์โค้ดสแกนเนอร์
          </p>
        </div>

        {/* Operation Mode Selection */}
        <div className="bg-white dark:bg-zinc-800 rounded-lg shadow-lg p-6 mb-6">
          <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <BarChart3 className="w-5 h-5" />
            เลือกการดำเนินการ
          </h2>
          
          <div className="flex flex-wrap gap-4 mb-4">
            <button
              onClick={() => setOperationMode('add')}
              className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-colors ${
                operationMode === 'add' 
                  ? 'bg-green-600 text-white' 
                  : 'bg-gray-200 dark:bg-zinc-700 text-gray-700 dark:text-gray-300'
              }`}
            >
              <Plus className="w-4 h-4" />
              เพิ่มสต็อก
            </button>
            
            <button
              onClick={() => setOperationMode('reduce')}
              className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-colors ${
                operationMode === 'reduce' 
                  ? 'bg-red-600 text-white' 
                  : 'bg-gray-200 dark:bg-zinc-700 text-gray-700 dark:text-gray-300'
              }`}
            >
              <Minus className="w-4 h-4" />
              ลดสต็อก
            </button>
            
            <button
              onClick={() => setOperationMode('print')}
              className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-colors ${
                operationMode === 'print' 
                  ? 'bg-blue-600 text-white' 
                  : 'bg-gray-200 dark:bg-zinc-700 text-gray-700 dark:text-gray-300'
              }`}
            >
              <Printer className="w-4 h-4" />
              พิมพ์บาร์โค้ด
            </button>
          </div>

          {/* Warehouse Selection */}
          {(operationMode === 'add' || operationMode === 'reduce') && (
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2">เลือกคลังสินค้า</label>
              <select
                value={selectedWarehouse}
                onChange={(e) => setSelectedWarehouse(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white"
              >
                <option value="">เลือกคลังสินค้า</option>
                {warehouses.map(warehouse => (
                  <option key={warehouse.id} value={warehouse.warehouse_id}>
                    {warehouse.warehouse_name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Barcode Scanner Section */}
        {(operationMode === 'add' || operationMode === 'reduce') && (
          <div className="bg-white dark:bg-zinc-800 rounded-lg shadow-lg p-6 mb-6">
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Scan className="w-5 h-5" />
              สแกนบาร์โค้ด
            </h2>
            
            {/* Instructions */}
            <div className="mb-6 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-700">
              <h3 className="font-medium text-blue-900 dark:text-blue-200 mb-3 flex items-center gap-2">
                <AlertCircle className="w-4 h-4" />
                วิธีการใช้งาน
              </h3>
              <ol className="list-decimal list-inside space-y-2 text-sm text-blue-800 dark:text-blue-300">
                <li>เลือกการดำเนินการ: เพิ่มสต็อก หรือ ลดสต็อก</li>
                <li>คลิกปุ่ม "เปิดการสแกน" ด้านล่าง</li>
                <li>สแกนบาร์โค้ดด้วยเครื่องสแกน หรือพิมพ์ด้วยตนเอง</li>
                <li>เมื่อสแกนครบแล้ว คลิกปุ่ม "ยืนยัน" เพื่อบันทึกข้อมูล</li>
              </ol>
              <div className="mt-3 p-2 bg-yellow-50 dark:bg-yellow-900/20 rounded border border-yellow-200 dark:border-yellow-700">
                <p className="text-xs text-yellow-800 dark:text-yellow-300">
                  <strong>หมายเหตุ:</strong> หากใช้เครื่องสแกนบาร์โค้ด กรุณาตรวจสอบว่าคีย์บอร์ดเป็นภาษาอังกฤษก่อนสแกน
                </p>
              </div>
            </div>
            
            <div className="mb-4">
              <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                สแกนบาร์โค้ดหรือใส่ด้วยตนเอง
              </label>
              <input
                ref={barcodeInputRef}
                type="text"
                value={barcodeInputValue}
                onChange={handleBarcodeInputChange}
                onKeyPress={handleBarcodeInput}
                placeholder="สแกนบาร์โค้ดที่นี่..."
                className="w-full px-4 py-3 border border-gray-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white text-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                onFocus={() => setIsBarcodeInputFocused(true)}
                onBlur={() => setIsBarcodeInputFocused(false)}
                autoComplete="off"
              />
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                {isBarcodeInputFocused ? 
                  "กำลังรอสแกน... (กดปุ่ม Enter หรือใช้ Hardware Scanner)" : 
                  "คลิกที่นี่เพื่อเริ่มสแกน"
                }
              </p>
            </div>

            {/* Quick Manual Input */}
            <div className="mb-4">
              <button
                onClick={() => {
                  if (barcodeInputRef.current) {
                    barcodeInputRef.current.focus();
                  }
                }}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2 transition-colors"
              >
                <Scan className="w-4 h-4" />
                เปิดการสแกน
              </button>
            </div>

            {/* Scanned Items */}
            {scannedItems.length > 0 && (
              <div>
                <h3 className="text-md font-semibold mb-2">รายการที่สแกน</h3>
                <div className="space-y-2 mb-4">
                  {scannedItems.map((item, index) => (
                    <div key={index} className="flex items-center gap-4 p-3 bg-gray-50 dark:bg-zinc-700 rounded-lg">
                      {item.product.sku_image && (
                        <Image
                          src={item.product.sku_image}
                          alt={item.product.name}
                          width={50}
                          height={50}
                          className="rounded"
                        />
                      )}
                      <div className="flex-1">
                        <div className="font-medium">{item.product.name}</div>
                        <div className="text-sm text-gray-600 dark:text-gray-400">
                          SKU: {item.product.sku}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => updateScannedItemQuantity(index, item.quantity - 1)}
                          className="px-2 py-1 bg-red-500 text-white rounded"
                        >
                          -
                        </button>
                        <span className="font-medium">{item.quantity}</span>
                        <button
                          onClick={() => updateScannedItemQuantity(index, item.quantity + 1)}
                          className="px-2 py-1 bg-green-500 text-white rounded"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                
                <button
                  onClick={confirmStockOperation}
                  disabled={loading}
                  className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <CheckCircle className="w-4 h-4" />
                  {loading ? 'กำลังดำเนินการ...' : `ยืนยัน${operationMode === 'add' ? 'เพิ่ม' : 'ลด'}สต็อก`}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Products List - Only show in print mode */}
        {operationMode === 'print' && (
          <div className="bg-white dark:bg-zinc-800 rounded-lg shadow-lg p-6">
            <div className="flex flex-col sm:flex-row gap-4 justify-between items-center mb-4">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <Package className="w-5 h-5" />
                รายการสินค้า
              </h2>
            
            <div className="flex gap-4">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  placeholder="ค้นหาสินค้า..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-4 py-2 border border-gray-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-800 text-gray-900 dark:text-white"
                />
              </div>
              
              {operationMode === 'print' && selectedProducts.length > 0 && (
                <button
                  onClick={printSelectedBarcodes}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 flex items-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  พิมพ์ที่เลือก ({selectedProducts.length})
                </button>
              )}
            </div>
          </div>

          <div className="max-h-96 overflow-auto border border-gray-200 dark:border-zinc-700 rounded-lg">
            <table className="w-full">
              <thead className="sticky top-0 bg-white dark:bg-zinc-800 z-10">
                <tr className="border-b border-gray-200 dark:border-zinc-700">
                  {operationMode === 'print' && (
                    <th className="text-left p-3">
                      <input
                        type="checkbox"
                        checked={selectedProducts.length === filteredProducts.length}
                        onChange={(e) => 
                          setSelectedProducts(
                            e.target.checked 
                              ? filteredProducts.map(p => p.id)
                              : []
                          )
                        }
                      />
                    </th>
                  )}
                  <th className="text-left p-3">รูปภาพ</th>
                  <th className="text-left p-3">ชื่อสินค้า</th>
                  <th className="text-left p-3">SKU</th>
                  <th className="text-left p-3">คงเหลือ</th>
                  <th className="text-left p-3">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.map(product => (
                  <tr key={product.id} className="border-b border-gray-200 dark:border-zinc-700 hover:bg-gray-50 dark:hover:bg-zinc-700">
                    {operationMode === 'print' && (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedProducts.includes(product.id)}
                          onChange={() => toggleProductSelection(product.id)}
                        />
                      </td>
                    )}
                    <td className="p-3">
                      {product.sku_image && (
                        <Image
                          src={product.sku_image}
                          alt={product.name}
                          width={50}
                          height={50}
                          className="rounded"
                        />
                      )}
                    </td>
                    <td className="p-3">
                      <div className="font-medium">{product.name}</div>
                      <div className="text-sm text-gray-600 dark:text-gray-400">
                        {product.description}
                      </div>
                    </td>
                    <td className="p-3 font-mono">{product.sku}</td>
                    <td className="p-3">
                      {Object.values(product.stocks).reduce((a, b) => a + b, 0)} {product.unit_type}
                    </td>
                    <td className="p-3">
                      <button
                        onClick={() => printBarcode(product)}
                        className="px-3 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 flex items-center gap-2"
                      >
                        <Printer className="w-3 h-3" />
                        พิมพ์
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {/* Barcode Modal */}
        {showBarcodeModal && barcodeProduct && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-zinc-800 rounded-lg p-6 max-w-md w-full mx-4">
              <h3 className="text-lg font-semibold mb-4">บาร์โค้ดสินค้า</h3>
              
              <div className="text-center mb-4">
                <div className="flex justify-center mb-2">
                  <ClientBarcodeComponent 
                    value={barcodeProduct.barcode || barcodeProduct.sku}
                    height={80}
                    width={2}
                    displayValue={true}
                  />
                </div>
                <div className="font-medium">{barcodeProduct.name}</div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  SKU: {barcodeProduct.sku}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-400">
                  Barcode: {barcodeProduct.barcode || barcodeProduct.sku}
                </div>
              </div>
              
              <div className="flex gap-2">
                <button
                  onClick={async () => {
                    const barcodeDataURL = await generateBarcodeDataURL(barcodeProduct.barcode || barcodeProduct.sku);
                    const printWindow = window.open('', '_blank');
                    if (printWindow) {
                      printWindow.document.write(`
                        <html>
                          <head>
                            <title>Print Barcode</title>
                            <style>
                              body { font-family: Arial, sans-serif; text-align: center; padding: 20px; }
                              .barcode-image { width: 300px; height: auto; }
                              .product-info { margin-top: 10px; }
                            </style>
                          </head>
                          <body>
                            ${barcodeDataURL ? 
                              `<img src="${barcodeDataURL}" class="barcode-image" alt="Barcode" />` :
                              `<div style="height: 100px; background: #f0f0f0; display: flex; align-items: center; justify-content: center; margin-bottom: 10px;">No Barcode Available</div>`
                            }
                            <div class="product-info">
                              <div><strong>${barcodeProduct.name}</strong></div>
                              <div>SKU: ${barcodeProduct.sku}</div>
                              <div>Barcode: ${barcodeProduct.barcode || barcodeProduct.sku}</div>
                            </div>
                            <script>
                              window.onload = function() {
                                window.print();
                                setTimeout(function() {
                                  window.close();
                                }, 1000);
                              };
                            </script>
                          </body>
                        </html>
                      `);
                      printWindow.document.close();
                    }
                  }}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
                >
                  พิมพ์
                </button>
                <button
                  onClick={() => {
                    setBarcodeProduct(null);
                    setShowBarcodeModal(false);
                  }}
                  className="flex-1 px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <Toaster position="top-right" />
    </ProtectedRoute>
  );
}
