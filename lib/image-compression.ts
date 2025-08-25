/**
 * Image compression utility for file uploads
 * Compresses images to reduce file size while maintaining quality
 */

interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  maxSizeKB?: number;
  outputFormat?: 'image/jpeg' | 'image/png' | 'image/webp';
}

/**
 * Compress an image file
 * @param file - The original image file
 * @param options - Compression options
 * @returns Promise<File> - The compressed image file
 */
export async function compressImage(
  file: File, 
  options: CompressionOptions = {}
): Promise<File> {
  const {
    maxWidth = 800,
    maxHeight = 600,
    quality = 0.8,
    maxSizeKB = 500,
    outputFormat = 'image/jpeg'
  } = options;

  return new Promise((resolve, reject) => {
    // Check if file is actually an image
    if (!file.type.startsWith('image/')) {
      reject(new Error('File is not an image'));
      return;
    }

    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    if (!ctx) {
      reject(new Error('Could not get canvas context'));
      return;
    }

    img.onload = () => {
      try {
        // Calculate new dimensions
        const { width: newWidth, height: newHeight } = calculateDimensions(
          img.width, 
          img.height, 
          maxWidth, 
          maxHeight
        );

        // Set canvas size
        canvas.width = newWidth;
        canvas.height = newHeight;

        // Draw and compress image
        ctx.drawImage(img, 0, 0, newWidth, newHeight);

        // Convert to blob with compression
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to compress image'));
              return;
            }

            // Check if compressed size is acceptable
            const compressedSizeKB = blob.size / 1024;
            
            if (compressedSizeKB <= maxSizeKB) {
              // Size is good, create compressed file
              const compressedFile = new File(
                [blob], 
                getCompressedFileName(file.name, outputFormat),
                { 
                  type: outputFormat,
                  lastModified: Date.now()
                }
              );
              resolve(compressedFile);
            } else {
              // Still too large, try with lower quality
              const lowerQuality = Math.max(0.1, quality - 0.2);
              canvas.toBlob(
                (lowerQualityBlob) => {
                  if (!lowerQualityBlob) {
                    reject(new Error('Failed to compress image with lower quality'));
                    return;
                  }

                  const finalFile = new File(
                    [lowerQualityBlob], 
                    getCompressedFileName(file.name, outputFormat),
                    { 
                      type: outputFormat,
                      lastModified: Date.now()
                    }
                  );
                  resolve(finalFile);
                },
                outputFormat,
                lowerQuality
              );
            }
          },
          outputFormat,
          quality
        );
      } catch (error) {
        reject(error);
      }
    };

    img.onerror = () => {
      reject(new Error('Failed to load image'));
    };

    // Load the image
    img.src = URL.createObjectURL(file);
  });
}

/**
 * Calculate new dimensions while maintaining aspect ratio
 */
function calculateDimensions(
  originalWidth: number, 
  originalHeight: number, 
  maxWidth: number, 
  maxHeight: number
): { width: number; height: number } {
  let { width, height } = { width: originalWidth, height: originalHeight };

  // If image is already smaller than max dimensions, keep original size
  if (width <= maxWidth && height <= maxHeight) {
    return { width, height };
  }

  // Calculate scaling factor
  const widthRatio = maxWidth / width;
  const heightRatio = maxHeight / height;
  const ratio = Math.min(widthRatio, heightRatio);

  return {
    width: Math.round(width * ratio),
    height: Math.round(height * ratio)
  };
}

/**
 * Generate compressed file name
 */
function getCompressedFileName(originalName: string, outputFormat: string): string {
  const nameWithoutExt = originalName.replace(/\.[^/.]+$/, '');
  const ext = outputFormat.split('/')[1];
  return `${nameWithoutExt}_compressed.${ext}`;
}

/**
 * Get file size in human readable format
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`;
}

/**
 * Preset compression configurations
 */
export const compressionPresets = {
  // For product images - good quality, reasonable size
  product: {
    maxWidth: 800,
    maxHeight: 600,
    quality: 0.85,
    maxSizeKB: 300,
    outputFormat: 'image/jpeg' as const
  },
  
  // For thumbnails - smaller size, lower quality acceptable
  thumbnail: {
    maxWidth: 300,
    maxHeight: 300,
    quality: 0.7,
    maxSizeKB: 50,
    outputFormat: 'image/jpeg' as const
  },
  
  // For documents - higher quality, larger size allowed
  document: {
    maxWidth: 1200,
    maxHeight: 1600,
    quality: 0.9,
    maxSizeKB: 800,
    outputFormat: 'image/jpeg' as const
  }
};
