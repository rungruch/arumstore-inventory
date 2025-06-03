"use client";
import { useState, useEffect } from "react";

interface FinanceFilterProps {
  onDateRangeChange: (startDate: Date | null, endDate: Date | null) => void;
  onLimitChange: (limit: number) => void;
  transactionCount: number;
  totalDisplayed: number;
  selectedLimit: number;
  onDateFilterReset?: () => void;
}

export default function FinanceFilter({
  onDateRangeChange,
  onLimitChange,
  transactionCount,
  totalDisplayed,
  selectedLimit,
  onDateFilterReset
}: FinanceFilterProps) {
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");

  const handleStartDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setStartDate(value);
    const startDateObj = value ? new Date(value) : null;
    const endDateObj = endDate ? new Date(endDate) : null;
    onDateRangeChange(startDateObj, endDateObj);
    
    // Reset limit to show all filtered data when date changes
    if (onDateFilterReset) {
      onDateFilterReset();
    }
  };

  const handleEndDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setEndDate(value);
    const startDateObj = startDate ? new Date(startDate) : null;
    const endDateObj = value ? new Date(value) : null;
    onDateRangeChange(startDateObj, endDateObj);
    
    // Reset limit to show all filtered data when date changes
    if (onDateFilterReset) {
      onDateFilterReset();
    }
  };

  const clearDateFilter = () => {
    setStartDate("");
    setEndDate("");
    onDateRangeChange(null, null);
  };

  const formatDateForInput = (date: Date): string => {
    return date.toISOString().split('T')[0];
  };

  const setQuickDateRange = (days: number) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    
    setStartDate(formatDateForInput(start));
    setEndDate(formatDateForInput(end));
    onDateRangeChange(start, end);
    
    // Reset limit to show all filtered data when quick date filter is applied
    if (onDateFilterReset) {
      onDateFilterReset();
    }
  };

  return (
    <div className="bg-white dark:bg-zinc-800 rounded-xl shadow-sm border border-gray-100 dark:border-zinc-700 p-4 mb-6">
      <div className="flex flex-col gap-4">
        
        {/* Transaction Count & Limit Selection */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 justify-between">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="flex items-center space-x-2 text-sm">
              <span className="text-gray-500 dark:text-gray-400">แสดง:</span>
              <select
                className="border rounded-md px-2 py-1 bg-white dark:bg-zinc-700 dark:border-zinc-600 text-sm min-w-0"
                value={selectedLimit}
                onChange={(e) => onLimitChange(parseInt(e.target.value))}
              >
                <option value="0">ทั้งหมด</option>
                <option value="5">5 รายการ</option>
                <option value="10">10 รายการ</option>
                <option value="25">25 รายการ</option>
                <option value="50">50 รายการ</option>
                <option value="100">100 รายการ</option>
              </select>
            </div>
            
            <div className="text-sm text-gray-600 dark:text-gray-400">
              แสดง <span className="font-semibold text-blue-600 dark:text-blue-400">{totalDisplayed}</span> จาก 
              <span className="font-semibold text-gray-800 dark:text-gray-200"> {transactionCount}</span> รายการ
            </div>
          </div>

          {/* Quick Date Filters - Moved to top row on mobile */}
          <div className="flex flex-wrap gap-1 sm:hidden">
            <button
              onClick={() => setQuickDateRange(7)}
              className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors"
            >
              7 วัน
            </button>
            <button
              onClick={() => setQuickDateRange(30)}
              className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors"
            >
              30 วัน
            </button>
            <button
              onClick={() => setQuickDateRange(90)}
              className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors"
            >
              90 วัน
            </button>
            {(startDate || endDate) && (
              <button
                onClick={clearDateFilter}
                className="px-3 py-1 text-xs bg-red-100 dark:bg-red-900 text-red-600 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-800 rounded transition-colors"
              >
                ล้าง
              </button>
            )}
          </div>
        </div>

        {/* Date Range Filter */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <span className="text-gray-500 dark:text-gray-400 text-sm font-medium shrink-0">ช่วงวันที่:</span>
          
          {/* Date inputs container with responsive design */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 w-full sm:w-auto">
              <div className="w-full sm:w-auto">
                <label className="block text-xs text-gray-400 mb-1 sm:hidden">วันที่เริ่มต้น</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={handleStartDateChange}
                  className="w-full sm:w-auto border rounded-md px-3 py-2 bg-white dark:bg-zinc-700 dark:border-zinc-600 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-0"
                  placeholder="วันที่เริ่มต้น"
                />
              </div>
              
              <span className="text-gray-400 text-sm hidden sm:inline">ถึง</span>
              
              <div className="w-full sm:w-auto">
                <label className="block text-xs text-gray-400 mb-1 sm:hidden">วันที่สิ้นสุด</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={handleEndDateChange}
                  className="w-full sm:w-auto border rounded-md px-3 py-2 bg-white dark:bg-zinc-700 dark:border-zinc-600 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500 min-w-0"
                  placeholder="วันที่สิ้นสุด"
                />
              </div>
            </div>
            
            {/* Quick Date Filters - Hidden on mobile, shown on larger screens */}
            <div className="hidden sm:flex gap-1 flex-wrap">
              <button
                onClick={() => setQuickDateRange(7)}
                className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
              >
                7 วัน
              </button>
              <button
                onClick={() => setQuickDateRange(30)}
                className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
              >
                30 วัน
              </button>
              <button
                onClick={() => setQuickDateRange(90)}
                className="px-3 py-1 text-xs bg-blue-100 dark:bg-blue-900 text-blue-700 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-800 rounded transition-colors whitespace-nowrap"
              >
                90 วัน
              </button>
              {(startDate || endDate) && (
                <button
                  onClick={clearDateFilter}
                  className="px-3 py-1 text-xs bg-red-100 dark:bg-red-900 text-red-600 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-800 rounded transition-colors whitespace-nowrap"
                >
                  ล้าง
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
