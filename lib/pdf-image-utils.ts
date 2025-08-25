/**
 * Utility functions for handling images in PDF generation
 * Ensures all images are loaded and converted to supported formats before rendering
 */

/**
 * Convert image URL to base64 data URI
 * Handles format conversion for unsupported types (WebP, HEIC, etc.)
 */
export async function imageUrlToDataUri(url: string): Promise<string> {
  try {
    // Fetch the image
    const response = await fetch(url, { 
      cache: 'no-store',
      headers: {
        'Accept': 'image/*'
      }
    });
    
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.status}`);
    }

    const blob = await response.blob();
    const contentType = blob.type;

    // Check if format is supported by @react-pdf/renderer (JPEG, PNG, SVG)
    const supportedFormats = ['image/jpeg', 'image/jpg', 'image/png', 'image/svg+xml'];
    
    if (supportedFormats.includes(contentType)) {
      // Directly convert to base64
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } else {
      // Convert unsupported formats (WebP, HEIC, etc.) to PNG
      return convertToSupportedFormat(blob);
    }
  } catch (error) {
    throw error;
  }
}

/**
 * Convert unsupported image formats to PNG using Canvas
 */
async function convertToSupportedFormat(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        
        if (!ctx) {
          throw new Error('Could not get canvas context');
        }

        // Set canvas size to image size (or max 400px for performance)
        const maxSize = 400;
        const ratio = Math.min(maxSize / img.width, maxSize / img.height);
        canvas.width = img.width * ratio;
        canvas.height = img.height * ratio;

        // Draw image to canvas
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        
        // Convert to PNG data URI
        const dataUri = canvas.toDataURL('image/png', 0.8);
        resolve(dataUri);
      } catch (error) {
        reject(error);
      }
    };
    
    img.onerror = () => reject(new Error('Failed to load image for conversion'));
    img.src = URL.createObjectURL(blob);
  });
}

/**
 * Prefetch all images in the data and convert them to base64
 * Call this before rendering the PDF document
 */
export async function prefetchDocumentImages(data: any): Promise<any> {
  try {
    const itemsWithImages = await Promise.allSettled(
      data.items.map(async (item: any) => {
        if (!item.imageUrl) {
          return item;
        }

        try {
          const imageData = await imageUrlToDataUri(item.imageUrl);
          return { ...item, imageData };
        } catch (error) {
          return { ...item, imageError: true };
        }
      })
    );

    // Extract successful results
    const processedItems = itemsWithImages.map((result, index) => {
      if (result.status === 'fulfilled') {
        return result.value;
      } else {
        return { ...data.items[index], imageError: true };
      }
    });

    return {
      ...data,
      items: processedItems
    };
  } catch (error) {
    return data; // Return original data if prefetch fails
  }
}

/**
 * Validate if URL is absolute (required for PDF rendering in some contexts)
 */
export function ensureAbsoluteUrl(url: string, baseUrl?: string): string {
  if (!url) return url;
  
  // Already absolute
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  
  // Relative URL - make absolute
  if (baseUrl) {
    return new URL(url, baseUrl).toString();
  }
  
  // Fallback: assume current origin
  if (typeof window !== 'undefined') {
    return new URL(url, window.location.origin).toString();
  }
  
  return url;
}
