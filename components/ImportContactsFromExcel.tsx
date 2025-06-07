'use client';

import React, { useState, useRef } from 'react';
import { Button } from "@/components/ui/button";
import { FileSpreadsheet, Upload, CheckCircle, AlertCircle, X, Download } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import * as XLSX from 'xlsx';
import { Contact } from '@/app/firebase/interfaces';
import { createContact, generateClientId } from '@/app/firebase/firestore';
import { auth } from '@/app/firebase/clientApp';
import { useAuthState } from 'react-firebase-hooks/auth';

interface ExcelContact {
  '#': number;
  'ชื่อ': string;
  'เลขประจำตัวผู้เสียภาษี': string;
  'เบอร์โทรศัพท์': string;
  'อีเมล': string;
  'ที่อยู่': string;
  'Facebook': string;
  'LINE': string;
  'Instagram': string;
}

interface ImportResult {
  success: number;
  errors: Array<{ row: number; error: string; data: ExcelContact }>;
}

interface ImportContactsFromExcelProps {
  onImportSuccess?: () => void;
}

export default function ImportContactsFromExcel({ onImportSuccess }: ImportContactsFromExcelProps) {
  const [user] = useAuthState(auth);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [progress, setProgress] = useState(0);
  const [previewData, setPreviewData] = useState<ExcelContact[]>([]);
  const [showPreview, setShowPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
        const jsonData = XLSX.utils.sheet_to_json<ExcelContact>(worksheet);

        if (jsonData.length === 0) {
          alert('ไฟล์ Excel ว่างเปล่าหรือไม่มีข้อมูล');
          return;
        }

        // Validate required columns - only Name is required
        const firstRow = jsonData[0];
        const requiredColumns = ['ชื่อ'];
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

  const validateContactData = (excelContact: ExcelContact): { isValid: boolean; errors: string[] } => {
    const errors: string[] = [];

    // Only name is required
    if (!excelContact['ชื่อ']?.trim()) {
      errors.push('ชื่อไม่สามารถเว้นว่างได้');
    }

    // Validate email format if provided
    const email = excelContact['อีเมล']?.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('รูปแบบอีเมลไม่ถูกต้อง');
    }

    return { isValid: errors.length === 0, errors };
  };

  const mapExcelToContact = async (excelContact: ExcelContact): Promise<Partial<Contact>> => {
    const clientId = await generateClientId();
    return {
      client_id: clientId,
      name: excelContact['ชื่อ']?.trim() || '',
      tax_reference: {
        tax_id: excelContact['เลขประจำตัวผู้เสียภาษี']?.trim() || '',
      },
      contact_info: {
        phone: excelContact['เบอร์โทรศัพท์']?.trim() || '',
        email: excelContact['อีเมล']?.trim() || '',
      },
      social_media: {
        facebook: excelContact['Facebook']?.trim() || '',
        line: excelContact['LINE']?.trim() || '',
        instagram: excelContact['Instagram']?.trim() || '',
      },
      address: excelContact['ที่อยู่']?.trim() || '',
      group: 'ลูกค้าทั่วไป',
      notes: ''
    };
  };

  const handleImport = async () => {
    if (!previewData.length || !user) return;

    setIsImporting(true);
    setProgress(0);
    setImportResult({ success: 0, errors: [] });

    let successCount = 0;
    const errors: Array<{ row: number; error: string; data: ExcelContact }> = [];

    for (let i = 0; i < previewData.length; i++) {
      const excelContact = previewData[i];
      const rowNumber = i + 2; // +2 because Excel rows start at 1 and we skip header

      try {
        // Validate data
        const validation = validateContactData(excelContact);
        if (!validation.isValid) {
          errors.push({
            row: rowNumber,
            error: validation.errors.join(', '),
            data: excelContact
          });
          continue;
        }

        // Map to Contact interface
        const contactData = await mapExcelToContact(excelContact);

        // Create contact
        await createContact(contactData as Omit<Contact, 'id' | 'created_date' | 'updated_date'>);
        successCount++;

      } catch (error) {
        console.error(`Error importing contact at row ${rowNumber}:`, error);
        errors.push({
          row: rowNumber,
          error: error instanceof Error ? error.message : 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ',
          data: excelContact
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
    // Create a sample Excel template
    const templateData = [
      {
        '#': 1,
        'ชื่อ': 'บริษัท ตัวอย่าง จำกัด',
        'เลขประจำตัวผู้เสียภาษี': '1234567890123',
        'เบอร์โทรศัพท์': '021234567',
        'อีเมล': 'contact@example.com',
        'ที่อยู่': '123 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10100',
        'Facebook': 'facebook.com/example',
        'LINE': '@example',
        'Instagram': '@example_ig'
      },
      {
        '#': 2,
        'ชื่อ': 'คุณสมชาย ใจดี',
        'เลขประจำตัวผู้เสียภาษี': '',
        'เบอร์โทรศัพท์': '',
        'อีเมล': '',
        'ที่อยู่': '',
        'Facebook': '',
        'LINE': '',
        'Instagram': ''
      },
      {
        '#': 3,
        'ชื่อ': 'ร้านค้าปลีก ABC',
        'เลขประจำตัวผู้เสียภาษี': '',
        'เบอร์โทรศัพท์': '0899998888',
        'อีเมล': 'abc@shop.com',
        'ที่อยู่': '789 ซอยตัวอย่าง ถนนตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10110',
        'Facebook': '',
        'LINE': '',
        'Instagram': '@abc_shop'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Contacts');
    
    // Set column widths
    const colWidths = [
      { wch: 5 },   // #
      { wch: 25 },  // ชื่อ
      { wch: 15 },  // เลขประจำตัวผู้เสียภาษี
      { wch: 15 },  // เบอร์โทรศัพท์
      { wch: 20 },  // อีเมล
      { wch: 40 },  // ที่อยู่
      { wch: 20 },  // Facebook
      { wch: 15 },  // LINE
      { wch: 15 }   // Instagram
    ];
    ws['!cols'] = colWidths;

    XLSX.writeFile(wb, 'แม่แบบข้อมูลลูกค้า.xlsx');
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            นำเข้ารายชื่อลูกค้าจากไฟล์ Excel
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!showPreview && !importResult && (
            <div className="space-y-4">
              <div className="border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg p-6 text-center">
                <FileSpreadsheet className="mx-auto h-12 w-12 text-gray-400 dark:text-gray-500 mb-4" />
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  อัปโหลดไฟล์ Excel ที่มีรูปแบบคอลัมน์ดังนี้ (เฉพาะคอลัมน์ "ชื่อ" เท่านั้นที่จำเป็น):
                </p>
                <div className="text-xs bg-gray-50 dark:bg-gray-800 p-3 rounded mb-4 font-mono text-gray-700 dark:text-gray-300">
                  #, ชื่อ, เลขประจำตัวผู้เสียภาษี, เบอร์โทรศัพท์, อีเมล, ที่อยู่, Facebook, LINE, Instagram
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
                <h3 className="text-lg font-semibold dark:text-gray-100">
                  ตัวอย่างข้อมูล ({previewData.length} รายการ)
                </h3>
                <Button variant="outline" size="sm" onClick={resetImport}>
                  <X className="h-4 w-4 mr-2" />
                  ยกเลิก
                </Button>
              </div>
              
              <div className="max-h-60 overflow-auto border dark:border-gray-600 rounded">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 dark:bg-gray-800 sticky top-0">
                    <tr>
                      <th className="p-2 text-left text-gray-700 dark:text-gray-300">ชื่อ</th>
                      <th className="p-2 text-left text-gray-700 dark:text-gray-300">เบอร์โทรศัพท์</th>
                      <th className="p-2 text-left text-gray-700 dark:text-gray-300">อีเมล</th>
                      <th className="p-2 text-left text-gray-700 dark:text-gray-300">Facebook</th>
                    </tr>
                  </thead>
                  <tbody className="dark:bg-gray-900">
                    {previewData.slice(0, 10).map((contact, index) => (
                      <tr key={index} className="border-b dark:border-gray-700">
                        <td className="p-2 text-gray-900 dark:text-gray-100">{contact['ชื่อ']}</td>
                        <td className="p-2 text-gray-900 dark:text-gray-100">{contact['เบอร์โทรศัพท์']}</td>
                        <td className="p-2 text-gray-900 dark:text-gray-100">{contact['อีเมล']}</td>
                        <td className="p-2 text-gray-900 dark:text-gray-100">{contact['Facebook']}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {previewData.length > 10 && (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  แสดงเพียง 10 รายการแรก จากทั้งหมด {previewData.length} รายการ
                </p>
              )}

              <div className="flex gap-2">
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
              <div className="flex items-center justify-between text-sm">
                <span className="dark:text-gray-200">ความคืบหน้า</span>
                <span className="dark:text-gray-200">{progress}%</span>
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
                          แถว {error.row}: {error.error} ({error.data['ชื่อ']})
                        </AlertDescription>
                      </Alert>
                    ))}
                  </div>
                </div>
              )}

              <Button onClick={resetImport} variant="outline">
                นำเข้าไฟล์ใหม่
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
