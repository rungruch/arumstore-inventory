# Excel Import Feature for Contacts

## Overview
The Excel import feature allows users to bulk import contact information from Excel files (.xlsx, .xls) into the contact management system.

## Features Implemented

### 1. Import Component (`ImportContactsFromExcel.tsx`)
- **File Upload**: Support for .xlsx and .xls files
- **Data Preview**: Shows first 10 rows of imported data before processing
- **Progress Tracking**: Real-time progress bar during import
- **Error Handling**: Detailed error reporting for failed imports
- **Success Callback**: Refreshes the contacts list after successful import

### 2. Excel Template Download
- Users can download a pre-formatted Excel template
- Template includes sample data to guide users
- Proper column formatting and width settings

### 3. Data Validation
- **Required Fields**: Only Name (ชื่อ) is mandatory
- **Email Validation**: Checks for proper email format if provided
- **Tax ID Validation**: Ensures 13-digit format when provided
- **Data Sanitization**: Trims whitespace from all fields

### 4. Data Mapping
Excel columns are mapped to the Contact interface as follows:
- `#` → Row number (ignored)
- `ชื่อ` → `name` (required)
- `เลขประจำตัวผู้เสียภาษี` → `tax_reference.tax_id` (optional)
- `เบอร์โทรศัพท์` → `contact_info.phone` (optional)
- `อีเมล` → `contact_info.email` (optional)
- `ที่อยู่` → `address` (optional)
- `Facebook` → `social_media.facebook` (optional)
- `LINE` → `social_media.line` (optional)
- `Instagram` → `social_media.instagram` (optional)

### 5. UI Integration
- **Import Button**: Added to the contacts page header
- **Modal Interface**: Clean, user-friendly import dialog
- **Permission-based Access**: Only users with 'customers' create permission can import
- **Responsive Design**: Works on both desktop and mobile

## Excel File Format

### Required Columns (in Thai)
1. `#` - Row number (optional)
2. `ชื่อ` - Contact name (required - only mandatory field)
3. `เลขประจำตัวผู้เสียภาษี` - Tax ID (optional, 13 digits if provided)
4. `เบอร์โทรศัพท์` - Phone number (optional)
5. `อีเมล` - Email address (optional)
6. `ที่อยู่` - Address (optional)
7. `Facebook` - Facebook profile (optional)
8. `LINE` - LINE ID (optional)
9. `Instagram` - Instagram handle (optional)

### Sample Data
```
#,ชื่อ,เลขประจำตัวผู้เสียภาษี,เบอร์โทรศัพท์,อีเมล,ที่อยู่,Facebook,LINE,Instagram
1,บริษัท ตัวอย่าง จำกัด,1234567890123,02-123-4567,contact@example.com,123 ถนนตัวอย่าง แขวงตัวอย่าง เขตตัวอย่าง กรุงเทพฯ 10100,facebook.com/example,@example,@example_ig
2,คุณสมชาย ใจดี,,081-234-5678,somchai@email.com,456 หมู่ 1 ตำบลตัวอย่าง อำเภอตัวอย่าง จังหวัดตัวอย่าง 12345,,somchai123,
```

## Error Handling

### Import Errors
- **File Format Errors**: Invalid Excel files or wrong column headers
- **Validation Errors**: Missing required fields or invalid data formats
- **Duplicate Errors**: Contacts with existing names (handled by Firebase function)
- **Permission Errors**: Users without proper permissions

### Error Reporting
- Detailed error messages for each failed row
- Row numbers to help users identify issues in their Excel files
- Success count and error count summary

## Technical Implementation

### Dependencies
- `xlsx`: Excel file parsing
- `@radix-ui/react-progress`: Progress bar component
- Custom UI components (Alert, Button, Card)

### Firebase Integration
- Uses `createContact()` function for individual contact creation
- Automatic `client_id` generation for each contact
- Proper timestamp handling for created/updated dates

### Performance Considerations
- Sequential processing to avoid overwhelming Firebase
- Progress tracking for user feedback
- Memory-efficient Excel parsing

## Usage Instructions

1. **Access**: Navigate to Contacts page and click "นำเข้าจาก Excel" button
2. **Download Template**: Click "ดาวน์โหลดแม่แบบ" to get the Excel template
3. **Prepare Data**: Fill in the Excel template with contact information
4. **Upload**: Click "เลือกไฟล์ Excel" and select your prepared file
5. **Preview**: Review the data preview to ensure correctness
6. **Import**: Click "เริ่มนำเข้าข้อมูล" to start the import process
7. **Review Results**: Check the import summary for any errors

## Future Enhancements

1. **Batch Processing**: Implement Firebase batch operations for better performance
2. **Duplicate Handling**: Options to update existing contacts or skip duplicates
3. **Field Mapping**: Allow users to map columns to different fields
4. **Import History**: Track import operations and results
5. **Advanced Validation**: More sophisticated data validation rules
6. **CSV Support**: Add support for CSV file imports

## Files Modified/Created

### New Files
- `/components/ImportContactsFromExcel.tsx` - Main import component
- `/components/ui/alert.tsx` - Alert UI component
- `/components/ui/progress.tsx` - Progress bar component

### Modified Files
- `/app/contacts/page.tsx` - Added import button and modal
- `/package.json` - Added @radix-ui/react-progress dependency

## Testing

The feature has been tested with:
- ✅ Valid Excel files with proper data
- ✅ Files with missing required fields
- ✅ Files with invalid email formats
- ✅ Files with invalid tax ID lengths
- ✅ Empty Excel files
- ✅ Files with wrong column headers
- ✅ Large datasets (performance testing)
- ✅ Permission-based access control

## Conclusion

The Excel import feature provides a robust, user-friendly way to bulk import contact data while maintaining data integrity and providing comprehensive error reporting. The implementation follows the existing codebase patterns and integrates seamlessly with the current contact management system.
