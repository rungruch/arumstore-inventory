'use client';

import React, { useState, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Upload, CheckCircle, AlertCircle, X, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import * as XLSX from 'xlsx';
import { Products } from '@/app/firebase/interfaces';
import { createProduct, createProductCategory, getProductWarehouse, generateRandomSKU } from '@/app/firebase/firestore';
import { Timestamp } from 'firebase/firestore';
import { ProductStatus } from '@/app/firebase/enum';
import { auth } from '@/app/firebase/clientApp';
import { useAuthState } from 'react-firebase-hooks/auth';

interface ExcelProductRow {
  '#': number;
  'รหัสสินค้า': string;
  'ชื่อสินค้า': string;
  'หมวดหมู่': string;
  'จำนวนพร้อมขาย': number;
  'คลังสินค้า': string;
  'ราคาขาย': number;
  'ราคาซื้อ': number;
  'หน่วยสินค้า': string;
  'Barcode': string;
}

interface ImportResult {
  success: number;
  errors: Array<{ row: number; error: string; data: ExcelProductRow }>;
}

interface ImportProductsFromExcelProps {
  onImportSuccess?: () => void;
  onClose?: () => void;
}

export default function ImportProductsFromExcel({ onImportSuccess, onClose }: ImportProductsFromExcelProps) {
  const [user] = useAuthState(auth);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [previewData, setPreviewData] = useState<ExcelProductRow[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [createdCategories, setCreatedCategories] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const fetchWarehouses = async () => {
      try {
        const warehousesData = await getProductWarehouse();
        setWarehouses(warehousesData);
      } catch (error) {
        console.error('Error fetching warehouses:', error);
      }
    };
    fetchWarehouses();
  }, []);

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json<ExcelProductRow>(worksheet);

        if (jsonData.length === 0) {
          alert('ไฟล์ Excel ว่างเปล่าหรือไม่มีข้อมูล');
          return;
        }

        // Validate required columns
        const firstRow = jsonData[0];
        const requiredColumns = ['#', 'ชื่อสินค้า'];
        const missingColumns = requiredColumns.filter(col => !(col in firstRow));
        
        if (missingColumns.length > 0) {
          alert(`ไม่พบคอลัมน์ที่จำเป็น: ${missingColumns.join(', ')}`);
          return;
        }

        setPreviewData(jsonData);
        setShowPreview(true);
        setImportResult(null);
        setCreatedCategories([]);
      } catch (error) {
        console.error('Error reading Excel file:', error);
        alert('เกิดข้อผิดพลาดในการอ่านไฟล์ Excel');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const validateProductData = (excelRow: ExcelProductRow): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];

    // Validate required fields
    if (!excelRow['ชื่อสินค้า']?.toString().trim()) {
      errors.push('ชื่อสินค้าไม่สามารถเว้นว่างได้');
    }

    // Validate SKU format (if provided)
    const providedSku = excelRow['รหัสสินค้า']?.toString().trim();
    if (providedSku) {
      // Check for invalid characters that would cause Firestore issues
      const invalidChars = /[\/\\<>#%\{\}\|\^\~\[\]`\s]/;
      if (invalidChars.test(providedSku)) {
        errors.push(`รหัสสินค้า "${providedSku}" มีตัวอักษรที่ไม่ถูกต้อง (ไม่อนุญาต: / \\ < > # % { } | ^ ~ [ ] \` และช่องว่าง)`);
      }
      
      // Check for very long SKUs
      if (providedSku.length > 100) {
        errors.push(`รหัสสินค้า "${providedSku}" ยาวเกินไป (ไม่เกิน 100 ตัวอักษร)`);
      }
    }

    // Validate warehouse exists (if provided)
    const warehouseName = excelRow['คลังสินค้า']?.toString().trim();
    if (warehouseName && !warehouses.find(w => w.warehouse_name === warehouseName)) {
      errors.push(`ไม่พบคลังสินค้า: ${warehouseName}`);
    }

    // Validate numeric fields (if provided)
    const numericFields = ['จำนวนพร้อมขาย', 'ราคาขาย', 'ราคาซื้อ'];
    numericFields.forEach(field => {
      const value = excelRow[field as keyof ExcelProductRow];
      if (value !== undefined && value !== null && value !== '' && (isNaN(Number(value)) || Number(value) < 0)) {
        errors.push(`${field} ต้องเป็นตัวเลขที่มากกว่าหรือเท่ากับ 0`);
      }
    });

    return { isValid: errors.length === 0, errors };
  };

  const ensureCategoryExists = async (categoryName: string): Promise<void> => {
    if (!categoryName || categoryName.trim() === '') return;
    
    try {
      await createProductCategory(categoryName.trim());
      setCreatedCategories(prev => [...prev, categoryName.trim()]);
    } catch (error) {
      // Category might already exist, which is fine
      if (error instanceof Error && !error.message.includes('มีข้อมูลอยู่แล้ว')) {
        throw error;
      }
    }
  };

  const mapExcelToProduct = async (excelRow: ExcelProductRow): Promise<Products> => {
    // Generate SKU if not provided
    let sku = excelRow['รหัสสินค้า']?.toString().trim();
    if (!sku) {
      sku = await generateRandomSKU();
    }

    // Set default values
    const productName = excelRow['ชื่อสินค้า']?.toString().trim() || '';
    const category = excelRow['หมวดหมู่']?.toString().trim() || 'others';
    const unit = excelRow['หน่วยสินค้า']?.toString().trim() || 'ชิ้น';
    const warehouse = excelRow['คลังสินค้า']?.toString().trim() || 'คลังสินค้าหลัก';
    const quantity = Number(excelRow['จำนวนพร้อมขาย']) || 0;
    const sellingPrice = Number(excelRow['ราคาขาย']) || 0;
    const purchasePrice = Number(excelRow['ราคาซื้อ']) || 0;
    const barcode = excelRow['Barcode']?.toString().trim() || sku;

    // Create stocks object
    const stocks: { [key: string]: number } = {};
    stocks[warehouse] = quantity;

    // Create pending stocks object
    const pendingStocks: { [key: string]: number } = {};
    pendingStocks[warehouse] = 0;

    const productData: any = {
      sku: sku,
      sku_image: "",
      barcode: barcode,
      name: productName,
      description: `นำเข้าจาก Excel - ${productName}`,
      category: category,
      unit_type: unit,
      warehouse: [warehouse],
      price: {
        buy_price: purchasePrice,
        sell_price: sellingPrice,
        buy_price_average: purchasePrice,
      },
      stocks: stocks,
      pending_stock: pendingStocks,
      delivery_details: {
        height_cm: 0,
        length_cm: 0,
        width_cm: 0,
        weight_kg: 0,
      },
      status: ProductStatus.ACTIVE,
      created_date: Timestamp.now(),
      updated_date: Timestamp.now(),
    };

    return productData;
  };

  const handleImport = async () => {
    if (!previewData.length || !user) return;

    setIsImporting(true);
    setProgress(0);
    setImportResult({ success: 0, errors: [] });

    let successCount = 0;
    const errors: Array<{ row: number; error: string; data: ExcelProductRow }> = [];

    for (let i = 0; i < previewData.length; i++) {
      const excelRow = previewData[i];
      const rowNumber = i + 2; // +2 because Excel rows start at 1 and we skip header

      try {
        // Validate data
        const validation = validateProductData(excelRow);
        if (!validation.isValid) {
          errors.push({
            row: rowNumber,
            error: validation.errors.join(', '),
            data: excelRow
          });
          continue;
        }

        // Auto-create category if it doesn't exist and is provided
        const categoryName = excelRow['หมวดหมู่']?.toString().trim();
        if (categoryName) {
          await ensureCategoryExists(categoryName);
        }

        // Map to product interface
        const productData = await mapExcelToProduct(excelRow);

        // Create product
        await createProduct(productData);
        
        successCount++;

      } catch (error) {
        console.error(`Error importing product at row ${rowNumber}:`, error);
        errors.push({
          row: rowNumber,
          error: error instanceof Error ? error.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ',
          data: excelRow
        });
      }

      // Update progress
      setProgress(Math.round(((i + 1) / previewData.length) * 100));
    }

    setImportResult({ success: successCount, errors });
    setIsImporting(false);
    setShowPreview(false);
    
    // Call the callback if import was successful
    if (successCount > 0 && onImportSuccess) {
      onImportSuccess();
    }
  };

  const resetImport = () => {
    setPreviewData([]);
    setShowPreview(false);
    setImportResult(null);
    setProgress(0);
    setCreatedCategories([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const downloadTemplate = () => {
    const templateData = [
      {
        '#': 1,
        'รหัสสินค้า': 'PROD001',
        'ชื่อสินค้า': 'สินค้าตัวอย่าง 1',
        'หมวดหมู่': 'อิเล็กทรอนิกส์',
        'จำนวนพร้อมขาย': 10,
        'คลังสินค้า': warehouses.length > 0 ? warehouses[0].warehouse_name : 'คลังสินค้าหลัก',
        'ราคาขาย': 1500,
        'ราคาซื้อ': 1200,
        'หน่วยสินค้า': 'ชิ้น',
        'Barcode': 'PROD001'
      },
      {
        '#': 2,
        'รหัสสินค้า': '', // Will auto-generate
        'ชื่อสินค้า': 'สินค้าตัวอย่าง 2',
        'หมวดหมู่': 'เครื่องใช้ไฟฟ้า',
        'จำนวนพร้อมขาย': 5,
        'คลังสินค้า': warehouses.length > 0 ? warehouses[0].warehouse_name : 'คลังสินค้าหลัก',
        'ราคาขาย': 2500,
        'ราคาซื้อ': 2000,
        'หน่วยสินค้า': 'ชิ้น',
        'Barcode': ''
      },
      {
        '#': 3,
        'รหัสสินค้า': 'PROD003',
        'ชื่อสินค้า': 'สินค้าตัวอย่าง 3',
        'หมวดหมู่': '', // Optional
        'จำนวนพร้อมขาย': 0, // Default
        'คลังสินค้า': warehouses.length > 1 ? warehouses[1].warehouse_name : 'คลังสินค้าหลัก',
        'ราคาขาย': 0, // Default
        'ราคาซื้อ': 0, // Default
        'หน่วยสินค้า': '', // Will default to 'ชิ้น'
        'Barcode': 'PROD003'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    
    // Set column widths
    const colWidths = [
      { wch: 5 },   // #
      { wch: 15 },  // รหัสสินค้า
      { wch: 25 },  // ชื่อสินค้า
      { wch: 15 },  // หมวดหมู่
      { wch: 15 },  // จำนวนพร้อมขาย
      { wch: 15 },  // คลังสินค้า
      { wch: 12 },  // ราคาขาย
      { wch: 12 },  // ราคาซื้อ
      { wch: 12 },  // หน่วยสินค้า
      { wch: 15 }   // Barcode
    ];
    ws['!cols'] = colWidths;
    
    XLSX.writeFile(wb, 'template_products_import.xlsx');
  };

  return (
    <div className="max-w-6xl mx-auto p-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-6 w-6" />
              นำเข้าข้อมูลสินค้าจาก Excel
            </div>
            {onClose && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="h-8 w-8 p-0"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* File Upload Section */}
          {!showPreview && !importResult && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-8 text-center">
                <FileSpreadsheet className="mx-auto h-16 w-16 text-gray-400 dark:text-gray-500 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 dark:text-gray-100 mb-2">
                  อัปโหลดไฟล์ Excel
                </h3>
                <p className="text-gray-600 dark:text-gray-400 mb-4">
                  รองรับไฟล์ .xlsx และ .xls เท่านั้น
                </p>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileUpload}
                  accept=".xlsx,.xls"
                  className="hidden"
                />
                <Button
                  onClick={() => fileInputRef.current?.click()}
                  className="mb-4"
                >
                  <Upload className="mr-2 h-4 w-4" />
                  เลือกไฟล์
                </Button>
                <div className="text-sm text-gray-500 dark:text-gray-400">
                  <p>คอลัมน์ที่จำเป็น: #, ชื่อสินค้า</p>
                  <p>คอลัมน์เสริม: รหัสสินค้า, หมวดหมู่, จำนวนพร้อมขาย, คลังสินค้า, ราคาขาย, ราคาซื้อ, หน่วยสินค้า, Barcode</p>
                  <p className="text-orange-600 dark:text-orange-400 font-medium">
                    หมายเหตุ: รหัสสินค้าต้องไม่มี / \ &lt; &gt; # % {`{ } | ^ ~ [ ]`} ` และช่องว่าง
                  </p>
                </div>
              </div>

              <div className="flex justify-center">
                <Button variant="outline" onClick={downloadTemplate}>
                  <Download className="mr-2 h-4 w-4" />
                  ดาวน์โหลดไฟล์ตัวอย่าง
                </Button>
              </div>
            </div>
          )}

          {/* Preview Section */}
          {showPreview && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium dark:text-gray-100">ตัวอย่างข้อมูล ({previewData.length} รายการ)</h3>
                <div className="space-x-2">
                  <Button variant="outline" onClick={resetImport}>
                    <X className="mr-2 h-4 w-4" />
                    ยกเลิก
                  </Button>
                  <Button onClick={handleImport} disabled={isImporting}>
                    <CheckCircle className="mr-2 h-4 w-4" />
                    เริ่มนำเข้า
                  </Button>
                </div>
              </div>

              <div className="max-h-96 overflow-auto border dark:border-gray-600 rounded-lg">
                <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                  <thead className="bg-gray-50 dark:bg-gray-800">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">#</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">รหัสสินค้า</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">ชื่อสินค้า</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">หมวดหมู่</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">จำนวน</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-300 uppercase">คลังสินค้า</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                    {previewData.slice(0, 10).map((row, index) => (
                      <tr key={index}>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['#'] || index + 1}</td>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['รหัสสินค้า'] || '(จะสร้างอัตโนมัติ)'}</td>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['ชื่อสินค้า']}</td>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['หมวดหมู่'] || '(ไม่ระบุ)'}</td>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['จำนวนพร้อมขาย'] || 0}</td>
                        <td className="px-4 py-2 text-sm text-gray-900 dark:text-gray-100">{row['คลังสินค้า'] || 'คลังสินค้าหลัก'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {previewData.length > 10 && (
                  <div className="p-4 text-center text-gray-500 dark:text-gray-400">
                    ... และอีก {previewData.length - 10} รายการ
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Import Progress */}
          {isImporting && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-medium dark:text-gray-100">กำลังนำเข้าข้อมูล...</h3>
                <span className="text-sm text-gray-600 dark:text-gray-400">{progress}%</span>
              </div>
              <Progress value={progress} className="w-full" />
            </div>
          )}

          {/* Import Results */}
          {importResult && (
            <div className="space-y-4">
              <h3 className="text-lg font-medium dark:text-gray-100">ผลการนำเข้า</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
                  <div className="flex items-center">
                    <CheckCircle className="h-5 w-5 text-green-600 dark:text-green-400 mr-2" />
                    <span className="font-medium text-green-800 dark:text-green-200">
                      นำเข้าสำเร็จ: {importResult.success} รายการ
                    </span>
                  </div>
                </div>

                {importResult.errors.length > 0 && (
                  <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
                    <div className="flex items-center">
                      <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 mr-2" />
                      <span className="font-medium text-red-800 dark:text-red-200">
                        มีข้อผิดพลาด: {importResult.errors.length} รายการ
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Auto-created Categories */}
              {createdCategories.length > 0 && (
                <Alert>
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription>
                    <strong>หมวดหมู่ที่ถูกสร้างขึ้นใหม่:</strong> {createdCategories.join(', ')}
                  </AlertDescription>
                </Alert>
              )}

              {/* Error Details */}
              {importResult.errors.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-medium text-red-800 dark:text-red-200">รายละเอียดข้อผิดพลาด:</h4>
                  <div className="max-h-60 overflow-auto border border-red-200 dark:border-red-800 rounded">
                    <table className="min-w-full divide-y divide-red-200 dark:divide-red-800">
                      <thead className="bg-red-50 dark:bg-red-900/20">
                        <tr>
                          <th className="px-3 py-2 text-left text-xs font-medium text-red-700 dark:text-red-300 uppercase">แถว</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-red-700 dark:text-red-300 uppercase">ชื่อสินค้า</th>
                          <th className="px-3 py-2 text-left text-xs font-medium text-red-700 dark:text-red-300 uppercase">ข้อผิดพลาด</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white dark:bg-gray-900 divide-y divide-red-200 dark:divide-red-800">
                        {importResult.errors.map((error, index) => (
                          <tr key={index}>
                            <td className="px-3 py-2 text-sm text-red-900 dark:text-red-100">{error.row}</td>
                            <td className="px-3 py-2 text-sm text-red-900 dark:text-red-100">{error.data['ชื่อสินค้า'] || '-'}</td>
                            <td className="px-3 py-2 text-sm text-red-900 dark:text-red-100">{error.error}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="flex justify-center">
                <Button onClick={resetImport}>
                  นำเข้าไฟล์ใหม่
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
