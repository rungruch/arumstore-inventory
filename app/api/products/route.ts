import { NextRequest, NextResponse } from 'next/server';
import { getAllActiveProducts } from '@/app/firebase/firestore';
import { authenticateApiKey } from '@/app/api/middleware/auth';

/**
 * GET /api/products
 * 
 * Fetches all active products from Firestore
 * Requires valid API key in Authorization header
 * 
 * @returns JSON array of active products with details
 */
export async function GET(request: NextRequest) {
  // Authenticate API key
  const authError = await authenticateApiKey(request);
  if (authError) return authError;

  try {
    // Fetch all active products from Firestore
    const products = await getAllActiveProducts();

    // Return success response with products data
    return NextResponse.json({
      success: true,
      count: products.length,
      data: products,
    }, { status: 200 });

  } catch (error) {
    console.error('Error fetching products:', error);
    
    // Return error response
    return NextResponse.json({
      success: false,
      error: 'Failed to fetch products',
      message: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 500 });
  }
}
