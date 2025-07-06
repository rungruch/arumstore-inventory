import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader } from '@zxing/library';

interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  onError: (error: string) => void;
  isScanning: boolean;
}

const BarcodeScanner: React.FC<BarcodeScannerProps> = ({ onScan, onError, isScanning }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [codeReader, setCodeReader] = useState<BrowserMultiFormatReader | null>(null);
  const [scanning, setScanning] = useState(false);

  useEffect(() => {
    const reader = new BrowserMultiFormatReader();
    setCodeReader(reader);

    return () => {
      reader.reset();
    };
  }, []);

  useEffect(() => {
    if (isScanning && codeReader && videoRef.current) {
      startScanning();
    } else if (!isScanning && codeReader) {
      stopScanning();
    }
  }, [isScanning, codeReader]);

  const startScanning = async () => {
    if (!codeReader || !videoRef.current || scanning) return;

    try {
      setScanning(true);
      
      // Get video input devices
      const videoInputDevices = await codeReader.listVideoInputDevices();
      
      if (videoInputDevices.length === 0) {
        onError('ไม่พบอุปกรณ์กล้อง');
        return;
      }

      // Try to use back camera (environment) if available
      const backCamera = videoInputDevices.find(device => 
        device.label.toLowerCase().includes('back') || 
        device.label.toLowerCase().includes('environment')
      );
      
      const deviceId = backCamera ? backCamera.deviceId : videoInputDevices[0].deviceId;

      // Start decoding from video device
      codeReader.decodeFromVideoDevice(deviceId, videoRef.current, (result, error) => {
        if (result) {
          onScan(result.getText());
        }
        if (error) {
          // Don't report every scan attempt as an error
          if (!(error.name === 'NotFoundException')) {
            console.error('Barcode scan error:', error);
          }
        }
      });
    } catch (error) {
      console.error('Error starting barcode scanner:', error);
      onError('ไม่สามารถเริ่มการสแกนได้');
      setScanning(false);
    }
  };

  const stopScanning = () => {
    if (codeReader) {
      codeReader.reset();
      setScanning(false);
    }
  };

  return (
    <div className="barcode-scanner">
      <video 
        ref={videoRef} 
        className="w-full max-w-md rounded-lg"
        style={{ display: isScanning ? 'block' : 'none' }}
      />
      {isScanning && (
        <div className="mt-2 text-sm text-gray-600 dark:text-gray-400 text-center">
          วางบาร์โค้ดไว้ตรงกลางหน้าจอเพื่อสแกน
        </div>
      )}
    </div>
  );
};

export default BarcodeScanner;
