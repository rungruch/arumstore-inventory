# Stock Management System

## Overview
The Stock Management System is a comprehensive solution for managing inventory with barcode scanner hardware integration. This system allows users to:

1. **View all products** with their current stock levels
2. **Print barcodes** for products 
3. **Add/Reduce stock** using barcode scanning
4. **Hardware barcode scanner integration** for fast inventory management

## Features

### 1. Product List Management
- View all products with images, names, SKUs, and stock levels
- Search functionality to filter products
- Real-time stock level display

### 2. Barcode Printing
- Print individual product barcodes
- Bulk barcode printing for multiple products
- Professional barcode format suitable for hardware scanners

### 3. Stock Operations
- **Add Stock**: Increase inventory levels by scanning barcodes
- **Reduce Stock**: Decrease inventory levels by scanning barcodes
- **Warehouse Selection**: Choose specific warehouse for stock operations
- **Real-time Updates**: Stock levels update immediately after operations

### 4. Hardware Scanner Integration
- **Auto-focus input field** for seamless scanning
- **Global keyboard event handling** for barcode input
- **Automatic barcode detection** from hardware scanner input
- **Support for various barcode formats** (Code 128, EAN, UPC, etc.)

## User Flow

### Adding Stock
1. Select "เพิ่มสต็อก" (Add Stock) mode
2. Choose the target warehouse
3. Use hardware scanner to scan product barcodes
4. Adjust quantities as needed
5. Confirm the operation

### Reducing Stock
1. Select "ลดสต็อก" (Reduce Stock) mode
2. Choose the source warehouse
3. Use hardware scanner to scan product barcodes
4. Adjust quantities as needed
5. Confirm the operation

### Printing Barcodes
1. Select "พิมพ์บาร์โค้ด" (Print Barcode) mode
2. Choose products to print (individual or bulk)
3. Click print to generate barcode labels

## Technical Implementation

### Hardware Scanner Support
- The system works with any USB/wireless barcode scanner that acts as a keyboard input device
- Scanners that append carriage return or line feed characters are automatically handled
- Input field automatically focuses when scanner input is detected

### Database Integration
- Uses Firebase Firestore for real-time data storage
- Automatic transaction logging for all stock movements
- Warehouse-specific stock tracking

### Security & Permissions
- Role-based access control for different operations
- Protected routes ensure only authorized users can access features
- Audit trail for all stock movements

## Hardware Requirements

### Compatible Barcode Scanners
- USB barcode scanners (plug-and-play)
- Wireless barcode scanners (Bluetooth/WiFi)
- 2D/1D barcode readers
- Handheld/Fixed-mount scanners

### Supported Barcode Formats
- Code 128
- EAN-13/EAN-8
- UPC-A/UPC-E
- QR Code
- Data Matrix

## Access
Navigate to `/products/stock-management` or click the "จัดการสต็อก" button from the main products page.

## Browser Compatibility
- Chrome/Chromium browsers (recommended)
- Firefox
- Safari
- Edge

## Notes
- The system is optimized for hardware barcode scanners
- Manual barcode entry is also supported
- All stock movements are logged with timestamps and user information
- Real-time notifications provide immediate feedback for all operations
