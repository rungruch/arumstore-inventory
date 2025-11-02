import { NextRequest, NextResponse } from 'next/server';
import { getAllActiveProducts } from '@/app/firebase/firestore';

/**
 * GET /api/products
 * 
 * Fetches all active products from Firestore
 * 
 * @returns JSON array of active products with details
 */
export async function GET(request: NextRequest) {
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
