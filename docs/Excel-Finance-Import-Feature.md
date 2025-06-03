# Excel Import Feature for Finance Transactions

## Overview
The Excel import feature allows users to quickly import multiple finance transactions (both income and expenses) from Excel files with Thai headers. The system automatically creates completed transactions with proper wallet balance updates.

## File Format Requirements

### Required Columns (Thai Headers)
| Column Header | Type | Description | Example |
|---------------|------|-------------|---------|
| วันที่ | Date | Transaction date | 31/5/2025 |
| กระเป๋าเงิน | Text | Wallet name | เงินสด, บัญชีธนาคาร |
| ประเภท | Text | Item type | ค่าใช้จ่าย, รายได้ |
| รายการ | Text | Item description | ค่าไฟฟ้า, ขายสินค้า |
| จำนวนเงิน | Number | Amount | 1500 |

### Supported Date Formats
- **DD/MM/YYYY** (recommended): `31/5/2025`, `1/6/2025`
- **DD-MM-YYYY**: `31-5-2025`, `1-6-2025`
- **YYYY-MM-DD**: `2025-05-31`, `2025-06-01`
- **Excel Serial Numbers**: Automatically converted

## Features

### 1. File Upload & Preview
- Drag & drop or click to upload Excel files (.xlsx, .xls)
- Real-time data preview (first 10 rows)
- Data validation with error reporting
- Column header validation

### 2. Data Validation
- **Required Fields**: รายการ (item name) and จำนวนเงิน (amount)
- **Amount Validation**: Must be positive numbers
- **Wallet Validation**: Must match existing wallets in system
- **Date Validation**: Flexible date format parsing

### 3. Transaction Creation
- Automatic transaction ID generation with prefixes:
  - Income: `INC25060X-XXXXX`
  - Expense: `EXP25060X-XXXXX`
- Payment status automatically set to "COMPLETED"
- Wallet balances updated automatically
- Proper Firestore integration

### 4. User Interface
- Modern card-based design
- Progress tracking during import
- Detailed error reporting with row numbers
- Template download with sample data
- Success/error summary

## Integration

### Pages Integration
The Excel import component is integrated into:

1. **Other Outcome Page** (`/finance/other-outcome`)
   - Blue "นำเข้า Excel" button
   - For expense transactions

2. **Other Income Page** (`/finance/other-income`)
   - Green "นำเข้า Excel" button
   - For income transactions

### Component Usage
```tsx
import ImportFinanceFromExcel from "@/components/ImportFinanceFromExcel";

<ImportFinanceFromExcel 
  transactionType={finance_transaction_type.EXPENSE} // or INCOME
  onImportSuccess={() => {
    // Refresh data and close form
    setFormTrigger(!formTrigger);
    setShowImportForm(false);
  }}
/>
```

## Sample Data

A sample Excel file is provided: `sample_finance_transactions.xlsx`

Example data structure:
```
วันที่        กระเป๋าเงิน    ประเภท      รายการ        จำนวนเงิน
31/5/2025     เงินสด        ค่าใช้จ่าย   ค่าไฟฟ้า      1500
1/6/2025      บัญชีธนาคาร   รายได้       ขายสินค้า     5000
```

## Technical Details

### Dependencies
- `xlsx@0.18.5` - Excel file processing
- React Firebase hooks for authentication
- Firestore for data persistence
- Lucide React for icons

### Key Functions
- `parseExcelDate()` - Robust date parsing for multiple formats
- `validateFinanceData()` - Comprehensive data validation
- `mapExcelToTransaction()` - Maps Excel data to transaction interface
- `generateTransactionId()` - Creates unique transaction IDs

### Error Handling
- File format validation
- Column header verification
- Data type validation
- Wallet existence checks
- Duplicate transaction prevention
- Detailed error reporting with row numbers

## Security & Permissions
- Requires "finance" module "create" permission
- User authentication via Firebase Auth
- Protected routes implementation
- Wallet access validation

## Performance
- Batch processing with progress updates
- Memory-efficient Excel parsing
- Async transaction creation
- Real-time progress feedback

## Future Enhancements
- CSV format support
- Import history tracking
- Bulk edit capabilities
- Advanced data mapping options
- Custom validation rules
- Import scheduling
