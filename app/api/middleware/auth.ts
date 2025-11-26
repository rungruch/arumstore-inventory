import { NextRequest, NextResponse } from 'next/server';
import { validateApiKey } from '@/app/firebase/firestore';

/**
 * Authentication middleware for API routes
 * 
 * Validates API key from Authorization header
 * Expected header format: "Bearer ak_xxxxx..."
 */
export async function authenticateApiKey(request: NextRequest): Promise<NextResponse | null> {
  try {
    // Get Authorization header
    const authHeader = request.headers.get('authorization');
    
    if (!authHeader) {
      return NextResponse.json({
        success: false,
        error: 'Unauthorized',
        message: 'Missing Authorization header. Please provide an API key.',
      }, { status: 401 });
    }

    // Check if it's Bearer token format
    if (!authHeader.startsWith('Bearer ')) {
      return NextResponse.json({
        success: false,
        error: 'Unauthorized',
        message: 'Invalid Authorization format. Use: Bearer <api_key>',
      }, { status: 401 });
    }

    // Extract API key
    const apiKey = authHeader.substring(7); // Remove 'Bearer ' prefix

    if (!apiKey || apiKey.trim() === '') {
      return NextResponse.json({
        success: false,
        error: 'Unauthorized',
        message: 'API key is empty.',
      }, { status: 401 });
    }

    // Validate API key
    const validatedKey = await validateApiKey(apiKey.trim());

    if (!validatedKey) {
      return NextResponse.json({
        success: false,
        error: 'Unauthorized',
        message: 'Invalid or inactive API key.',
      }, { status: 401 });
    }

    // API key is valid, return null to allow the request to proceed
    return null;

  } catch (error) {
    console.error('Error in API authentication:', error);
    return NextResponse.json({
      success: false,
      error: 'Authentication Error',
      message: 'Failed to authenticate request.',
    }, { status: 500 });
  }
}
