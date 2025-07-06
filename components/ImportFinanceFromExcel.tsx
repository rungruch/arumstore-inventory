'use client';

import React, { useState, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Upload, CheckCircle, AlertCircle, X, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import * as XLSX from 'xlsx';
import { ExpenseTransaction, IncomeTransaction } from '@/app/finance/interface';
import { createExpenseTransaction, createIncomeTransaction, getWallets } from '@/app/firebase/firestoreFinance';
import { WalletCollection } from '@/app/finance/interface';
import { finance_transaction_type, payment_status } from '@/app/finance/enum';
import { Timestamp } from 'firebase/firestore';
import { auth } from '@/app/firebase/clientApp';
import { useAuthState } from 'react-firebase-hooks/auth';

interface ExcelFinanceRow {
  'วันที่': string;
  'กระเป๋าเงิน': string;
  'ประเภท': string;
  'รายการ': string;
  'จำนวนเงิน': number;
}

interface ImportResult {
  success: number;
  errors: Array<{ row: number; error: string; data: ExcelFinanceRow }>;
}

interface ImportFinanceFromExcelProps {
  transactionType: finance_transaction_type;
  onImportSuccess?: () => void;
}

export default function ImportFinanceFromExcel({ transactionType, onImportSuccess }: ImportFinanceFromExcelProps) {
  const [user] = useAuthState(auth);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [previewData, setPreviewData] = useState<ExcelFinanceRow[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const [wallets, setWallets] = useState<WalletCollection[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const fetchWallets = async () => {
      try {
        const walletsData = await getWallets();
        setWallets(walletsData);
      } catch (error) {
        console.error('Error fetching wallets:', error);
      }
    };
    fetchWallets();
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
        const jsonData = XLSX.utils.sheet_to_json<ExcelFinanceRow>(worksheet);

        if (jsonData.length === 0) {
          alert('ไฟล์ Excel ว่างเปล่าหรือไม่มีข้อมูล');
          return;
        }

        // Validate required columns
        const firstRow = jsonData[0];
        const requiredColumns = ['วันที่', 'กระเป๋าเงิน', 'ประเภท', 'รายการ', 'จำนวนเงิน'];
        const missingColumns = requiredColumns.filter(col => !(col in firstRow));
        
        if (missingColumns.length > 0) {
          alert(`ไม่พบคอลัมน์ที่จำเป็น: ${missingColumns.join(', ')}`);
          return;
        }

        setPreviewData(jsonData);
        setShowPreview(true);
        setImportResult(null);
      } catch (error) {
        console.error('Error reading Excel file:', error);
        alert('เกิดข้อผิดพลาดในการอ่านไฟล์ Excel');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const parseExcelDate = (dateValue: any): Date | null => {
    if (!dateValue) return null;

    // Handle Excel serial date number
    if (typeof dateValue === 'number') {
      const excelEpoch = new Date(1900, 0, 1);
      const days = dateValue - 2; // Excel date system adjustment
      return new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000);
    }

    // Handle string dates
    const dateStr = dateValue.toString().trim();
    if (!dateStr) return null;

    console.log(`Parsing date: "${dateStr}"`); // Debug log

    // Helper function to try parsing as DD/MM/YYYY format
    const tryParseAsDDMMYYYY = (day: number, month: number, year: number, hours = 0, minutes = 0, seconds = 0): Date | null => {
      // Validate day and month ranges for DD/MM/YYYY
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        const parsed = new Date(year, month - 1, day, hours, minutes, seconds);
        // Check if the date is valid (e.g., not Feb 30th)
        if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) {
          return parsed;
        }
      }
      return null;
    };

    // Try multiple date formats (with and without time)
    const formats = [
      // DD/MM/YYYY HH:mm:ss or D/M/YYYY HH:mm:ss
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
      // DD/MM/YYYY HH:mm or D/M/YYYY HH:mm
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{1,2})$/,
      // DD/MM/YYYY or D/M/YYYY
      /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
      // DD-MM-YYYY HH:mm:ss or D-M-YYYY HH:mm:ss
      /^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
      // DD-MM-YYYY HH:mm or D-M-YYYY HH:mm
      /^(\d{1,2})-(\d{1,2})-(\d{4})\s+(\d{1,2}):(\d{1,2})$/,
      // DD-MM-YYYY or D-M-YYYY  
      /^(\d{1,2})-(\d{1,2})-(\d{4})$/,
      // YYYY-MM-DD HH:mm:ss
      /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2}):(\d{1,2})$/,
      // YYYY-MM-DD HH:mm
      /^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})$/,
      // YYYY-MM-DD
      /^(\d{4})-(\d{1,2})-(\d{1,2})$/
    ];

    // Try DD/MM/YYYY HH:mm:ss format first
    const ddmmyyyyhhmss = dateStr.match(formats[0]);
    if (ddmmyyyyhhmss) {
      const first = parseInt(ddmmyyyyhhmss[1]);
      const second = parseInt(ddmmyyyyhhmss[2]);
      const year = parseInt(ddmmyyyyhhmss[3]);
      const hours = parseInt(ddmmyyyyhhmss[4]);
      const minutes = parseInt(ddmmyyyyhhmss[5]);
      const seconds = parseInt(ddmmyyyyhhmss[6]);
      
      // Always try DD/MM/YYYY first (prioritize Thai format)
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year, hours, minutes, seconds);
      if (ddmmResult) {
        console.log(`Parsed "${dateStr}" as DD/MM/YYYY: ${ddmmResult.toLocaleDateString('th-TH')} ${ddmmResult.toLocaleTimeString()}`);
        return ddmmResult;
      }
      
      // If DD/MM/YYYY fails and first > 12, try MM/DD/YYYY as fallback
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year, hours, minutes, seconds);
        if (mmddResult) return mmddResult;
      }
    }

    // Try DD/MM/YYYY HH:mm format
    const ddmmyyyyhhmm = dateStr.match(formats[1]);
    if (ddmmyyyyhhmm) {
      const first = parseInt(ddmmyyyyhhmm[1]);
      const second = parseInt(ddmmyyyyhhmm[2]);
      const year = parseInt(ddmmyyyyhhmm[3]);
      const hours = parseInt(ddmmyyyyhhmm[4]);
      const minutes = parseInt(ddmmyyyyhhmm[5]);
      
      // Always try DD/MM/YYYY first (prioritize Thai format)
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year, hours, minutes);
      if (ddmmResult) {
        console.log(`Parsed "${dateStr}" as DD/MM/YYYY: ${ddmmResult.toLocaleDateString('th-TH')} ${ddmmResult.toLocaleTimeString()}`);
        return ddmmResult;
      }
      
      // If DD/MM/YYYY fails and first > 12, try MM/DD/YYYY as fallback
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year, hours, minutes);
        if (mmddResult) return mmddResult;
      }
    }

    // Try DD/MM/YYYY format
    const ddmmyyyy = dateStr.match(formats[2]);
    if (ddmmyyyy) {
      const first = parseInt(ddmmyyyy[1]);
      const second = parseInt(ddmmyyyy[2]);
      const year = parseInt(ddmmyyyy[3]);
      
      // Always try DD/MM/YYYY first (prioritize Thai format)
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year);
      if (ddmmResult) {
        console.log(`Parsed "${dateStr}" as DD/MM/YYYY: ${ddmmResult.toLocaleDateString('th-TH')}`);
        return ddmmResult;
      }
      
      // If DD/MM/YYYY fails and first > 12, try MM/DD/YYYY as fallback
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year);
        if (mmddResult) return mmddResult;
      }
    }

    // Try DD-MM-YYYY HH:mm:ss format
    const ddmmyyyyhhmss2 = dateStr.match(formats[3]);
    if (ddmmyyyyhhmss2) {
      const first = parseInt(ddmmyyyyhhmss2[1]);
      const second = parseInt(ddmmyyyyhhmss2[2]);
      const year = parseInt(ddmmyyyyhhmss2[3]);
      const hours = parseInt(ddmmyyyyhhmss2[4]);
      const minutes = parseInt(ddmmyyyyhhmss2[5]);
      const seconds = parseInt(ddmmyyyyhhmss2[6]);
      
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year, hours, minutes, seconds);
      if (ddmmResult) return ddmmResult;
      
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year, hours, minutes, seconds);
        if (mmddResult) return mmddResult;
      }
    }

    // Try DD-MM-YYYY HH:mm format
    const ddmmyyyyhhmm2 = dateStr.match(formats[4]);
    if (ddmmyyyyhhmm2) {
      const first = parseInt(ddmmyyyyhhmm2[1]);
      const second = parseInt(ddmmyyyyhhmm2[2]);
      const year = parseInt(ddmmyyyyhhmm2[3]);
      const hours = parseInt(ddmmyyyyhhmm2[4]);
      const minutes = parseInt(ddmmyyyyhhmm2[5]);
      
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year, hours, minutes);
      if (ddmmResult) return ddmmResult;
      
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year, hours, minutes);
        if (mmddResult) return mmddResult;
      }
    }

    // Try DD-MM-YYYY format
    const ddmmyyyy2 = dateStr.match(formats[5]);
    if (ddmmyyyy2) {
      const first = parseInt(ddmmyyyy2[1]);
      const second = parseInt(ddmmyyyy2[2]);
      const year = parseInt(ddmmyyyy2[3]);
      
      const ddmmResult = tryParseAsDDMMYYYY(first, second, year);
      if (ddmmResult) return ddmmResult;
      
      if (first > 12) {
        const mmddResult = tryParseAsDDMMYYYY(second, first, year);
        if (mmddResult) return mmddResult;
      }
    }

    // Try YYYY-MM-DD HH:mm:ss format (this is unambiguous)
    const yyyymmddhhmss = dateStr.match(formats[6]);
    if (yyyymmddhhmss) {
      const year = parseInt(yyyymmddhhmss[1]);
      const month = parseInt(yyyymmddhhmss[2]) - 1;
      const day = parseInt(yyyymmddhhmss[3]);
      const hours = parseInt(yyyymmddhhmss[4]);
      const minutes = parseInt(yyyymmddhhmss[5]);
      const seconds = parseInt(yyyymmddhhmss[6]);
      const parsed = new Date(year, month, day, hours, minutes, seconds);
      if (!isNaN(parsed.getTime())) return parsed;
    }

    // Try YYYY-MM-DD HH:mm format (this is unambiguous)
    const yyyymmddhhmm = dateStr.match(formats[7]);
    if (yyyymmddhhmm) {
      const year = parseInt(yyyymmddhhmm[1]);
      const month = parseInt(yyyymmddhhmm[2]) - 1;
      const day = parseInt(yyyymmddhhmm[3]);
      const hours = parseInt(yyyymmddhhmm[4]);
      const minutes = parseInt(yyyymmddhhmm[5]);
      const parsed = new Date(year, month, day, hours, minutes);
      if (!isNaN(parsed.getTime())) return parsed;
    }

    // Try YYYY-MM-DD format (this is unambiguous)
    const yyyymmdd = dateStr.match(formats[8]);
    if (yyyymmdd) {
      const year = parseInt(yyyymmdd[1]);
      const month = parseInt(yyyymmdd[2]) - 1;
      const day = parseInt(yyyymmdd[3]);
      const parsed = new Date(year, month, day);
      if (!isNaN(parsed.getTime())) return parsed;
    }

    // Fallback to native Date parsing
    const fallbackDate = new Date(dateStr);
    return !isNaN(fallbackDate.getTime()) ? fallbackDate : null;
  };

  const validateFinanceData = (excelRow: ExcelFinanceRow): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];

    // Validate required fields
    if (!excelRow['รายการ']?.trim()) {
      errors.push('รายการไม่สามารถเว้นว่างได้');
    }

    if (!excelRow['จำนวนเงิน'] || isNaN(Number(excelRow['จำนวนเงิน'])) || Number(excelRow['จำนวนเงิน']) <= 0) {
      errors.push('จำนวนเงินต้องเป็นตัวเลขที่มากกว่า 0');
    }

    // Validate wallet exists
    const walletName = excelRow['กระเป๋าเงิน']?.trim();
    if (walletName && !wallets.find(w => w.wallet_name === walletName)) {
      errors.push(`ไม่พบกระเป๋าเงิน: ${walletName}`);
    }

    // Validate date format
    const dateValue = excelRow['วันที่'];
    if (dateValue) {
      const parsedDate = parseExcelDate(dateValue);
      if (!parsedDate) {
        errors.push('รูปแบบวันที่ไม่ถูกต้อง (ใช้รูปแบบ DD/MM/YYYY หรือ DD/MM/YYYY HH:mm:ss เช่น 12/06/2025 หรือ 12/06/2025 13:45:00)');
      }
    }

    return { isValid: errors.length === 0, errors };
  };

  const mapExcelToTransaction = (excelRow: ExcelFinanceRow, transactionId: string): ExpenseTransaction | IncomeTransaction => {
    const wallet = wallets.find(w => w.wallet_name === excelRow['กระเป๋าเงิน']?.trim());
    const amount = Number(excelRow['จำนวนเงิน']);
    const itemName = excelRow['รายการ']?.trim() || '';
    const itemType = excelRow['ประเภท']?.trim() || '';
    
    // Parse date or use current date
    const parsedDate = parseExcelDate(excelRow['วันที่']);
    const transactionDate = parsedDate || new Date();
    
    const baseTransaction = {
      transaction_id: transactionId,
      transaction_type: transactionType,
      client_name: '',
      client_address: '',
      branch_name: '',
      branch_id: '',
      tax_id: '',
      client_tel: '',
      client_email: '',
      items: [{
        name: itemName,
        type: itemType,
        amount: amount.toString()
      }],
      total_amount: amount,
      total_amount_no_vat: amount,
      total_vat: 0,
      notes: `${itemName}`,
      payment_status: payment_status.COMPLETED,
      payment_deatils: wallet ? {
        payment_method: 'อัตโนมัติ',
        payment_date: Timestamp.fromDate(transactionDate),
        wallet_id: wallet.wallet_id,
        wallet_name: wallet.wallet_name,
        payment_amount: amount
      } : undefined,
      created_date: Timestamp.fromDate(transactionDate),
      updated_date: Timestamp.now()
    };

    return baseTransaction as ExpenseTransaction | IncomeTransaction;
  };

  const generateTransactionId = async (): Promise<string> => {
    const currentDate = new Date();
    const year = currentDate.getFullYear().toString().substr(-2);
    const month = (currentDate.getMonth() + 1).toString().padStart(2, '0');
    const day = currentDate.getDate().toString().padStart(2, '0');
    
    const baseId = `${transactionType === finance_transaction_type.INCOME ? 'INC' : 'EXP'}${year}${month}${day}`;
    const randomPart = Math.floor(10000 + Math.random() * 90000).toString();
    
    return `${baseId}-${randomPart}`;
  };

  const handleImport = async () => {
    if (!previewData.length || !user) return;

    setIsImporting(true);
    setProgress(0);
    setImportResult({ success: 0, errors: [] });

    let successCount = 0;
    const errors: Array<{ row: number; error: string; data: ExcelFinanceRow }> = [];

    for (let i = 0; i < previewData.length; i++) {
      const excelRow = previewData[i];
      const rowNumber = i + 2; // +2 because Excel rows start at 1 and we skip header

      try {
        // Validate data
        const validation = validateFinanceData(excelRow);
        if (!validation.isValid) {
          errors.push({
            row: rowNumber,
            error: validation.errors.join(', '),
            data: excelRow
          });
          continue;
        }

        // Generate transaction ID
        const transactionId = await generateTransactionId();

        // Map to transaction interface
        const transactionData = mapExcelToTransaction(excelRow, transactionId);

        // Create transaction
        if (transactionType === finance_transaction_type.INCOME) {
          await createIncomeTransaction(transactionData as IncomeTransaction);
        } else {
          await createExpenseTransaction(transactionData as ExpenseTransaction);
        }
        
        successCount++;

      } catch (error) {
        console.error(`Error importing transaction at row ${rowNumber}:`, error);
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
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const downloadTemplate = () => {
    const currentDate = new Date();
    const formatDate = (date: Date) => {
      const day = date.getDate();
      const month = date.getMonth() + 1;
      const year = date.getFullYear();
      return `${day}/${month}/${year}`;
    };

    const formatDateTime = (date: Date) => {
      const day = date.getDate();
      const month = date.getMonth() + 1;
      const year = date.getFullYear();
      const hours = date.getHours().toString().padStart(2, '0');
      const minutes = date.getMinutes().toString().padStart(2, '0');
      const seconds = date.getSeconds().toString().padStart(2, '0');
      return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
    };

    const templateData = [
      {
        'วันที่': formatDate(currentDate),
        'กระเป๋าเงิน': wallets.length > 0 ? wallets[0].wallet_name : 'เงินสด',
        'ประเภท': transactionType === finance_transaction_type.INCOME ? 'รายรับ' : 'รายจ่าย',
        'รายการ': transactionType === finance_transaction_type.INCOME ? 'ขายสินค้า' : 'ซื้อวัตถุดิบ',
        'จำนวนเงิน': 1000
      },
      {
        'วันที่': formatDateTime(new Date(currentDate.getTime() - 24 * 60 * 60 * 1000)), // Yesterday with time
        'กระเป๋าเงิน': wallets.length > 1 ? wallets[1].wallet_name : 'ธนาคาร',
        'ประเภท': transactionType === finance_transaction_type.INCOME ? 'รายรับ' : 'รายจ่าย',
        'รายการ': transactionType === finance_transaction_type.INCOME ? 'ค่าบริการ' : 'ค่าเช่า',
        'จำนวนเงิน': 5000
      },
      {
        'วันที่': '12/6/2025 13:45:00', // Example with date and time (DD/MM/YYYY format)
        'กระเป๋าเงิน': wallets.length > 0 ? wallets[0].wallet_name : 'เงินสด',
        'ประเภท': transactionType === finance_transaction_type.INCOME ? 'รายรับ' : 'รายจ่าย',
        'รายการ': transactionType === finance_transaction_type.INCOME ? 'ดอกเบี้ย' : 'ค่าไฟฟ้า',
        'จำนวนเงิน': 2500
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Finance');
    
    // Set column widths
    const colWidths = [
      { wch: 18 },  // วันที่ (increased width for date-time)
      { wch: 20 },  // กระเป๋าเงิน
      { wch: 15 },  // ประเภท
      { wch: 30 },  // รายการ
      { wch: 15 }   // จำนวนเงิน
    ];
    ws['!cols'] = colWidths;

    const filename = `แม่แบบ${transactionType === finance_transaction_type.INCOME ? 'รายรับ' : 'รายจ่าย'}.xlsx`;
    XLSX.writeFile(wb, filename);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            นำเข้า{transactionType === finance_transaction_type.INCOME ? 'รายรับ' : 'รายจ่าย'}จากไฟล์ Excel
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!showPreview && !importResult && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-6 text-center">
                <FileSpreadsheet className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-500 mb-4" />
                <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                  อัปโหลดไฟล์ Excel ที่มีรูปแบบคอลัมน์ดังนี้:
                </p>
                <div className="text-xs bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 p-3 rounded mb-4 font-mono">
                  วันที่, กระเป๋าเงิน, ประเภท, รายการ, จำนวนเงิน
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mb-4">
                  * สถานะจะถูกตั้งเป็น "เสร็จสมบูรณ์" โดยอัตโนมัติ<br/>
                  * รูปแบบวันที่รองรับ: DD/MM/YYYY หรือ DD/MM/YYYY HH:mm:ss (เช่น 12/06/2025 หรือ 12/06/2025 13:45:00)<br/>
                  * ระบบจะตีความรูปแบบเป็น วัน/เดือน/ปี เป็นหลัก (Thai format)
                </div>
                <div className="flex flex-col sm:flex-row gap-3 items-center">
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept=".xlsx,.xls"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <Button
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-2"
                  >
                    <Upload className="h-4 w-4" />
                    เลือกไฟล์ Excel
                  </Button>
                  <Button
                    variant="outline"
                    onClick={downloadTemplate}
                    className="flex items-center gap-2"
                  >
                    <Download className="h-4 w-4" />
                    ดาวน์โหลดแม่แบบ
                  </Button>
                </div>
              </div>
            </div>
          )}

          {showPreview && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">
                  ตัวอย่างข้อมูล ({previewData.length} รายการ)
                </h3>
                <Button variant="outline" size="sm" onClick={resetImport}>
                  <X className="h-4 w-4 mr-2" />
                  ยกเลิก
                </Button>
              </div>
              
              <div className="border rounded-lg overflow-hidden dark:border-gray-700">
                <div className="max-h-60 overflow-auto">
                  <table className="min-w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-800">
                      <tr>
                        <th className="px-3 py-2 text-left text-gray-900 dark:text-gray-100">วันที่</th>
                        <th className="px-3 py-2 text-left text-gray-900 dark:text-gray-100">กระเป๋าเงิน</th>
                        <th className="px-3 py-2 text-left text-gray-900 dark:text-gray-100">ประเภท</th>
                        <th className="px-3 py-2 text-left text-gray-900 dark:text-gray-100">รายการ</th>
                        <th className="px-3 py-2 text-right text-gray-900 dark:text-gray-100">จำนวนเงิน</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.slice(0, 10).map((row, index) => {
                        const parsedDate = parseExcelDate(row['วันที่']);
                        const displayDate = parsedDate 
                          ? parsedDate.toLocaleDateString('th-TH', { 
                              day: 'numeric', 
                              month: 'short', 
                              year: 'numeric' 
                            })
                          : row['วันที่']?.toString() || '-';
                        
                        return (
                          <tr key={index} className="border-t dark:border-gray-700">
                            <td className="px-3 py-2 text-gray-900 dark:text-gray-100">{displayDate}</td>
                            <td className="px-3 py-2 text-gray-900 dark:text-gray-100">{row['กระเป๋าเงิน'] || '-'}</td>
                            <td className="px-3 py-2 text-gray-900 dark:text-gray-100">{row['ประเภท'] || '-'}</td>
                            <td className="px-3 py-2 text-gray-900 dark:text-gray-100">{row['รายการ'] || '-'}</td>
                            <td className="px-3 py-2 text-right text-gray-900 dark:text-gray-100">
                              {typeof row['จำนวนเงิน'] === 'number' 
                                ? `฿${row['จำนวนเงิน'].toLocaleString()}` 
                                : row['จำนวนเงิน'] || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {previewData.length > 10 && (
                  <div className="p-3 bg-gray-50 dark:bg-gray-800 text-sm text-gray-600 dark:text-gray-300 text-center">
                    แสดง 10 รายการแรก จากทั้งหมด {previewData.length} รายการ
                  </div>
                )}
              </div>
              
              <div className="flex justify-end">
                <Button 
                  onClick={handleImport}
                  disabled={isImporting}
                  className="flex items-center gap-2"
                >
                  {isImporting ? (
                    <>
                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
                      กำลังนำเข้า...
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-4 w-4" />
                      เริ่มนำเข้าข้อมูล
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {isImporting && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm text-gray-900 dark:text-gray-100">
                <span>ความคืบหน้า</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} className="w-full" />
            </div>
          )}

          {importResult && (
            <div className="space-y-4">
              <Alert>
                <CheckCircle className="h-4 w-4" />
                <AlertDescription>
                  นำเข้าข้อมูลเสร็จสิ้น: สำเร็จ {importResult.success} รายการ
                  {importResult.errors.length > 0 && `, ผิดพลาด ${importResult.errors.length} รายการ`}
                </AlertDescription>
              </Alert>

              {importResult.errors.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-red-600 dark:text-red-400">รายการที่เกิดข้อผิดพลาด:</h4>
                  <div className="max-h-40 overflow-auto space-y-1">
                    {importResult.errors.map((error, index) => (
                      <Alert key={index} variant="destructive">
                        <AlertCircle className="h-4 w-4" />
                        <AlertDescription>
                          แถว {error.row}: {error.error} ({error.data['รายการ']})
                        </AlertDescription>
                      </Alert>
                    ))}
                  </div>
                </div>
              )}

              <Button onClick={resetImport} variant="outline">
                นำเข้าใหม่
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
