import { NextRequest, NextResponse } from 'next/server';
import { generateRandomAdjustTransactionId, createAdjustStockTransaction } from '@/app/firebase/firestore';
import { authenticateApiKey } from '@/app/api/middleware/auth';

/**
 * POST /api/products/adjust-stock
 * 
 * Adjusts the stock quantity for a product in a specific warehouse
 * Requires valid API key in Authorization header
 * 
 * Request Body:
 * {
 *   "productId": "AA-01-BLK-6000K",
 *   "sku": "AA-01-BLK-6000K",
 *   "warehouse": "คลังสินค้าหลัก",
 *   "quantity": 15,
 *   "newBuyPrice": 350,
 *   "notes": "Stock adjustment reason",
 *   "adjustedBy": "user@example.com"
 * }
 * 
 * @returns JSON response with transaction details
 */
export async function POST(request: NextRequest) {
  // Authenticate API key
  const authError = await authenticateApiKey(request);
  if (authError) return authError;

  try {
    // Parse request body
    const body = await request.json();
    
    // Validate required fields
    const { productId, sku, warehouse, quantity, adjustedBy } = body;
    
    if (!productId || !sku || !warehouse || quantity === undefined || !adjustedBy) {
      return NextResponse.json({
        success: false,
        error: 'Missing required fields',
        message: 'Required fields: productId, sku, warehouse, quantity, adjustedBy',
      }, { status: 400 });
    }

    // Validate quantity is a non-negative number
    if (typeof quantity !== 'number' || quantity < 0) {
      return NextResponse.json({
        success: false,
        error: 'Invalid quantity',
        message: 'Quantity must be a non-negative number',
      }, { status: 400 });
    }

    // Optional fields with defaults
    const newBuyPrice = body.newBuyPrice || 0;
    const notes = body.notes || '';

    // Generate transaction ID
    const transactionId = await generateRandomAdjustTransactionId();

    // Create adjust stock transaction
    const result = await createAdjustStockTransaction(
      transactionId,
      {
        productId: productId,
        sku: sku,
        quantity: quantity,
        newBuyPrice: newBuyPrice
      },
      warehouse,
      notes,
      adjustedBy, // created_by
      adjustedBy  // updated_by
    );

    // Return success response
    return NextResponse.json({
      success: true,
      message: 'Stock adjusted successfully',
      data: {
        transactionId: transactionId,
        productId: productId,
        sku: sku,
        warehouse: warehouse,
        newQuantity: quantity,
        newBuyPrice: newBuyPrice,
        adjustedBy: adjustedBy,
        notes: notes
      }
    }, { status: 200 });

  } catch (error) {
    console.error('Error adjusting stock:', error);
    
    // Return error response
    return NextResponse.json({
      success: false,
      error: 'Failed to adjust stock',
      message: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 500 });
  }
}
