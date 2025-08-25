import { useRef, useState, useEffect } from "react";
import { updateShippingDetails, getShippingMethods } from "@/app/firebase/firestore";
import { getFile, uploadFile } from "@/app/firebase/storage";
import { compressImage, compressionPresets, formatFileSize } from "@/lib/image-compression";
import { Timestamp } from 'firebase/firestore';
import { ModalTitle } from '@/components/enum'
import { useAuth } from '@/app/contexts/AuthContext';
import LoadingModal from "@/components/loading-modal";

interface ShippingDetailsFormProps {
  transactionId: string;
  currentShippingMethods: string;
  currentShippingDetails?: {
    shipping_date: Date;
    shipping_method: string;
    recipient_name: string;
    tracking_number?: string;
    image?: string;
    shipping_address?: string;
  };
  orderShippingAddress?: string;
  onSubmitSuccess: () => void;
  onCancel: () => void;
}
export default function ShippingDetailsForm({
  transactionId,
  currentShippingMethods,
  orderShippingAddress,
  currentShippingDetails,
  onSubmitSuccess,
  onCancel
}: ShippingDetailsFormProps) {
  const modalRef = useRef<HTMLDivElement>(null);
  // Convert current shipping date to YYYY-MM-DD format for date input
  const formatDateForInput = (date: Date | Timestamp) => {
    if (!date) return '';
    const jsDate = date instanceof Timestamp ? date.toDate() : date;
    return jsDate.toISOString().split('T')[0];
  };

  const [shippingDate, setShippingDate] = useState(
    currentShippingDetails ? formatDateForInput(currentShippingDetails.shipping_date) : ''
  );
  const [shippingMethod, setShippingMethod] = useState(
    currentShippingDetails?.shipping_method || currentShippingMethods || ''
  );
  const [recipientName, setRecipientName] = useState(
    currentShippingDetails?.recipient_name || ''
  );
  const [trackingNumber, setTrackingNumber] = useState(
    currentShippingDetails?.tracking_number || ''
  );
  const [shippingAddress, setShippingAddress] = useState(
    currentShippingDetails?.shipping_address || orderShippingAddress || ''
  );
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imageUploading, setimageUploading] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [originalFileSize, setOriginalFileSize] = useState<number>(0);
  const [uploaded, setUploaded] = useState(
    currentShippingDetails?.image || ""
  );
  const [modalState, setModalState] = useState({
    isOpen: false,
    title: "",
    message: "",
  });

  const [shippingMethods, setShippingMethods] = useState<Array<{ value: string, label: string }>>([]);
  const { hasPermission, currentUser } = useAuth(); // Get hasPermission and currentUser from AuthContext

  const [loadingModalState, setLoadingModalState] = useState({
    isOpen: false,
    title: "",
    message: "",
  });

  useEffect(() => {
    // Fetch shipping methods from Firestore
    const fetchShippingMethods = async () => {
      const shippingMethodsData = await getShippingMethods();
      setShippingMethods(shippingMethodsData);
    };

    fetchShippingMethods();

    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
        onCancel();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [onCancel]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setSelectedFile(null);
      setOriginalFileSize(0);
      return;
    }
    
    if (!file.type.startsWith('image/')) {
      setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น');
      return;
    }
    
    if (file.size > 5 * 1024 * 1024) { // 5MB limit
      setError('ขนาดไฟล์ต้องไม่เกิน 5MB');
      e.target.value = '';
      return;
    }

    // Store original file size
    setOriginalFileSize(file.size);

    try {
      setIsCompressing(true);
      setError(null);
      
      // Compress using document preset for shipping documents
      const compressedFile = await compressImage(file, compressionPresets.document);
      
      setSelectedFile(compressedFile);
      setUploaded(""); // Clear uploaded when new file is selected
    } catch (error) {
      console.error('Image compression failed:', error);
      
      // If compression fails, use original file but show warning
      setSelectedFile(file);
      setUploaded("");
      setError('ไม่สามารถบีบอัดรูปภาพได้ จะใช้ไฟล์ต้นฉบับ');
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // If you want drag-and-drop support, add this handler to the drop area and call setSelectedFile, setUploaded("")
    const files = e.dataTransfer.files;
    if (files && files[0]) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        if (file.size <= 5 * 1024 * 1024) {
          setSelectedFile(file);
          setUploaded("");
        } else {
          setError('ขนาดไฟล์ต้องไม่เกิน 5MB');
        }
      } else {
        setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น (.jpg, .jpeg, .png)');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    try {
      if (!shippingDate || !shippingMethod || !recipientName) {
        setError('กรุณากรอกข้อมูลให้ครบ');
        setIsLoading(false);
        return;
      }
      let imageUrl = uploaded;
      if (selectedFile) {
        setimageUploading(true);
        setLoadingModalState({
          isOpen: true,
          title: "กำลังอัปโหลด",
          message: "กำลังอัปโหลดรูปภาพ กรุณารอสักครู่...",
        });
        try {
          const folder = "skuImages/";
          const imagePath = await uploadFile(selectedFile, folder);
          imageUrl = await getFile(imagePath);
          setUploaded(imageUrl);
        } catch (error) {
          setModalState({
            isOpen: true,
            title: ModalTitle.ERROR,
            message: `${error instanceof Error ? error.message : String(error)}`,
          });
          setimageUploading(false);
          setIsLoading(false);
          setLoadingModalState({ isOpen: false, title: "", message: "" });
          return;
        }
        setimageUploading(false);
      }
      setLoadingModalState({
        isOpen: true,
        title: "กำลังบันทึก",
        message: "กำลังบันทึกข้อมูล กรุณารอสักครู่...",
      });
      await updateShippingDetails(transactionId, {
        shipping_date: new Date(shippingDate),
        shipping_method: shippingMethod,
        recipient_name: recipientName,
        tracking_number: trackingNumber || "",
        image: imageUrl || "",
        shipping_address: shippingAddress,
      }, currentUser?.displayName || currentUser?.email || 'Unknown User');
      setLoadingModalState({ isOpen: false, title: "", message: "" });
      // Call success callback
      onSubmitSuccess();
    } catch (err) {
      console.error('Error saving shipping details:', err);
      setError('เกิดข้อผิดพลาดในการบันทึกข้อมูล');
      setLoadingModalState({ isOpen: false, title: "", message: "" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 flex justify-center items-center z-50 bg-[#00000066] dark:bg-[#00000099]">
      <div ref={modalRef} className="bg-white p-6 rounded-lg w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto dark:bg-zinc-800">
        <h2 className="text-xl font-bold mb-4 top-0">แก้ไขข้อมูลการจัดส่ง</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative" role="alert">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="recipient_name" className="block mb-2">รายการ</label>
            <input
              type="text"
              id="transaction_id"
              value={transactionId}
              disabled
              required
              className="w-full p-2 border rounded bg-gray-100 text-gray-500 cursor-not-allowed dark:bg-zinc-600"
              placeholder="ข้อมูลตัวอย่าง 6"
            />
          </div>

          <div>
            <label htmlFor="shipping_date" className="block mb-2">วันส่งสินค้า<span className="text-red-500">*</span></label>
            <input
              type="date"
              id="shipping_date"
              value={shippingDate}
              onChange={(e) => setShippingDate(e.target.value)}
              required
              className="w-full p-2 border rounded dark:border-gray-300"
            />
          </div>

          <div>
            <label htmlFor="shipping_method" className="block mb-2">ช่องทางจัดส่ง<span className="text-red-500">*</span></label>
            <select
              name="shipping_method"
              value={shippingMethod}
              onChange={(e) => setShippingMethod(e.target.value)}
              required
              className="w-full p-2 border rounded dark:border-gray-300"
            >
              {shippingMethods.length > 0 ? (
                shippingMethods.map((method) => (
                  <option key={method.value} value={method.value}>
                    {method.label}
                  </option>
                ))
              ) : (
                // Fallback options if no methods are available from Firestore
                <>
                  <option value={"หน้าร้าน"}>หน้าร้าน</option>
                  <option value={"ไปรษณีย์"}>ไปรษณีย์</option>
                </>
              )}
            </select>
          </div>

          <div>
            <label htmlFor="recipient_name" className="block mb-2">ชื่อผู้รับ<span className="text-red-500">*</span></label>
            <input
              type="text"
              id="recipient_name"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              required
              className="w-full p-2 border rounded dark:border-gray-300"
            />
          </div>

          <div>
            <label htmlFor="tracking_number" className="block mb-2">เลขพัสดุ</label>
            <input
              type="text"
              id="tracking_number"
              value={trackingNumber}
              onChange={(e) => setTrackingNumber(e.target.value)}
              className="w-full p-2 border rounded dark:border-gray-300"
            />
          </div>

          <div>
            <label htmlFor="shipping_address" className="block mb-2">ที่อยู่จัดส่ง</label>
            <textarea
              id="shipping_address"
              disabled={true}
              value={shippingAddress}
              onChange={e => setShippingAddress(e.target.value)}
              rows={3}
              className="w-full p-2 border rounded dark:border-gray-300"
              placeholder="กรอกที่อยู่จัดส่ง..."
            />
          </div>

          {hasPermission('sales', 'create') && hasPermission('sales', 'edit') && (
            <>
              <div className="mt-8">
                <label className="block mb-2 font-bold text-gray-700 dark:text-gray-400">รูปสินค้า</label>

                <div
                  className="border-2 border-dashed border-gray-300 rounded-lg p-6 flex flex-col items-center justify-center cursor-pointer hover:bg-gray-100 transition"
                  onClick={() => inputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                >
                  {isCompressing ? (
                    <div className="flex flex-col items-center">
                      <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-3"></div>
                      <p className="text-gray-600">กำลังบีบอัดรูปภาพ...</p>
                    </div>
                  ) : selectedFile ? (
                    <div className="flex flex-col items-center">
                      <img
                        src={URL.createObjectURL(selectedFile)}
                        alt="Selected"
                        className="w-48 h-48 object-cover rounded-md shadow-md mb-3"
                      />
                      <div className="text-center">
                        <p className="text-sm text-gray-600 mb-1">{selectedFile.name}</p>
                        <div className="flex items-center gap-2 text-xs text-gray-500">
                          {originalFileSize > 0 && (
                            <>
                              <span>ต้นฉบับ: {formatFileSize(originalFileSize)}</span>
                              <span>→</span>
                            </>
                          )}
                          <span className="text-green-600 font-medium">
                            บีบอัดแล้ว: {formatFileSize(selectedFile.size)}
                          </span>
                          {originalFileSize > 0 && selectedFile.size < originalFileSize && (
                            <span className="text-green-600">
                              (-{Math.round(((originalFileSize - selectedFile.size) / originalFileSize) * 100)}%)
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <svg
                        className="w-12 h-12 text-gray-400 mb-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0h10m-10 0l10 10m-5 6v-6m-4 0h8"></path>
                      </svg>
                      <p className="text-gray-600">คลิกหรือลากไฟล์มาวางที่นี่</p>
                      <p className="text-sm text-gray-400">รองรับไฟล์ .jpg, .png, .webp (จะบีบอัดอัตโนมัติ)</p>
                    </>
                  )}
                </div>

                {uploaded && (
                  <img
                    src={uploaded}
                    alt="Uploaded preview"
                    className="mt-4 w-48 h-48 object-cover rounded-md shadow-md"
                  />
                )}

                <input
                  type="file"
                  ref={inputRef}
                  className="hidden"
                  onChange={handleFileSelect}
                />
              </div>
                <div className="flex justify-end space-x-2 mt-6 pt-4 border-t border-gray-200 dark:border-zinc-600">
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-6 py-2.5 bg-gray-200 hover:bg-gray-300 dark:bg-zinc-700 dark:hover:bg-zinc-600 text-gray-700 dark:text-gray-300 rounded-lg transition-all duration-200 font-medium"
                  disabled={isLoading || imageUploading}
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className={`px-6 py-2.5 rounded-lg font-medium transition-all duration-200 ${
                    isLoading || imageUploading
                      ? 'bg-gray-400 dark:bg-gray-600 text-white cursor-not-allowed'
                      : 'text-white bg-gradient-to-r from-gray-800 to-gray-900 hover:from-gray-700 hover:to-gray-800 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5'
                  }`}
                  disabled={isLoading || imageUploading}
                >
                  {isLoading || imageUploading ? 'กำลังบันทึก...' : 'บันทึกข้อมูล'}
                </button>
                </div>
            </>
          )}
        </form>
      </div>
      <LoadingModal
        isOpen={loadingModalState.isOpen}
        title={loadingModalState.title}
        message={loadingModalState.message}
      />
    </div>
  );
}
