"use client";

import React, { useEffect, useRef, useState } from 'react';

interface ClientBarcodeProps {
  value: string;
  width?: number;
  height?: number;
  displayValue?: boolean;
  className?: string;
}

const ClientBarcodeComponent: React.FC<ClientBarcodeProps> = ({
  value,
  width = 2,
  height = 80,
  displayValue = true,
  className = ""
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const generateBarcode = async () => {
      if (canvasRef.current && value) {
        try {
          // Dynamic import for client-side only
          const JsBarcode = (await import('jsbarcode')).default;
          
          JsBarcode(canvasRef.current, value, {
            format: "CODE128",
            width: width,
            height: height,
            displayValue: displayValue,
            fontSize: 14,
            textMargin: 5,
            background: "#ffffff",
            lineColor: "#000000"
          });
          setError(null);
        } catch (error) {
          console.error("Error generating barcode:", error);
          setError("Failed to generate barcode");
        }
      }
    };

    generateBarcode();
  }, [value, width, height, displayValue]);

  if (!value) {
    return null;
  }

  if (error) {
    return (
      <div className={`bg-gray-100 p-4 text-center ${className}`}>
        <div className="text-sm text-gray-600">Barcode: {value}</div>
        <div className="text-xs text-red-500 mt-1">{error}</div>
      </div>
    );
  }

  return (
    <canvas 
      ref={canvasRef} 
      className={className}
      style={{ display: 'block' }}
    />
  );
};

export default ClientBarcodeComponent;
