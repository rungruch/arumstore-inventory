"use client";
import React from "react";

interface LoadingModalProps {
  isOpen: boolean;
  title?: string;
  message?: string;
}

const LoadingModal: React.FC<LoadingModalProps> = ({ isOpen, title = "กำลังโหลด...", message = "กรุณารอสักครู่..." }) => {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 flex items-center justify-center z-60" style={{ backgroundColor: "rgba(0, 0, 0, 0.5)" }}>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-xs mx-auto dark:bg-zinc-800 flex flex-col items-center p-8">
        <svg className="animate-spin h-10 w-10 text-green-600 mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"></path>
        </svg>
        <h2 className="text-lg font-bold text-green-700 dark:text-green-400 mb-2">{title}</h2>
        <p className="text-gray-600 dark:text-white text-center">{message}</p>
      </div>
    </div>
  );
};

export default LoadingModal;
