import React, { useState } from 'react';
import {
  AlertCircle,
  Camera,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { fileImportService, FileProcessingResult } from '../services/fileImport';
import { SPRING_CONFIG } from './ui/RollingNumber';

interface PrescriptionCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onFileProcessed: (base64: string, sizeBytes: number) => void;
  onOpenManualEntry: () => void;
}

/**
 * Clean mobile bottom sheet for importing a prescription.
 * Strictly 3 actions: Take Photo, Choose from Gallery / PDF, quiet Add Manually link.
 */
export const PrescriptionCaptureModal: React.FC<PrescriptionCaptureModalProps> = ({
  isOpen,
  onClose,
  onFileProcessed,
  onOpenManualEntry,
}) => {
  const prefersReduced = useReducedMotion();
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [overLimitFile, setOverLimitFile] = useState<File | null>(null);

  if (!isOpen) return null;

  const handleClose = () => {
    setErrorMessage(null);
    setOverLimitFile(null);
    onClose();
  };

  const handleIncomingFile = async (file: File) => {
    setErrorMessage(null);
    setOverLimitFile(null);
    setIsProcessing(true);

    try {
      const result: FileProcessingResult = await fileImportService.processFile(file);
      if (result.success && result.base64) {
        setIsProcessing(false);
        onClose();
        onFileProcessed(result.base64, result.fileSize);
        return;
      }
      if (result.isOverLimit) {
        setOverLimitFile(file);
      }
      setErrorMessage(result.errorMessage || 'Could not read this file.');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error importing file.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleIncomingFile(file);
    }
    e.target.value = '';
  };

  const handleCompressAndProceed = async () => {
    if (!overLimitFile) return;
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const result = await fileImportService.compressImage(overLimitFile, 1600, 0.82);
      if (result.success && result.base64) {
        setIsProcessing(false);
        onClose();
        onFileProcessed(result.base64, result.fileSize);
      } else {
        setErrorMessage(result.errorMessage || 'Could not resize photo.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Error resizing photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#111817]/40"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-label="Scan or import prescription"
    >
      <motion.div
        initial={prefersReduced ? false : { y: '100%' }}
        animate={{ y: 0 }}
        transition={prefersReduced ? { duration: 0 } : { type: 'spring', ...SPRING_CONFIG }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[#FFFFFF] border-t border-[#E4E8E5] rounded-t-[16px] px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[#111817]"
      >
        {/* Sheet handle */}
        <div className="w-10 h-1 bg-[#E4E8E5] rounded-[9999px] mx-auto mb-4" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4">
          <div>
            <h3 className="text-[17px] font-semibold text-[#111817]">Scan Prescription</h3>
            <p className="text-[15px] text-[#5A6B68] mt-1">
              Point your camera at the label or import a saved file.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close"
            className="w-9 h-9 rounded-[9999px] bg-[#F7F8F6] border border-[#E4E8E5] text-[#5A6B68] hover:text-[#111817] flex items-center justify-center shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* Error banner */}
        {errorMessage && (
          <div className="mb-4 p-4 bg-[#FEE2E2] border border-[#B91C1C]/25 rounded-[16px] text-[14px] text-[#B91C1C] flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="flex-1 min-w-0">
              <span className="font-semibold block">{errorMessage}</span>
              {overLimitFile && (
                <button
                  type="button"
                  onClick={handleCompressAndProceed}
                  className="mt-2 h-9 px-4 bg-[#B91C1C] text-white rounded-[16px] text-[13px] font-semibold inline-flex items-center gap-2"
                >
                  <RefreshCw className="w-4 h-4" strokeWidth={1.75} />
                  <span>Resize &amp; Continue</span>
                </button>
              )}
            </div>
          </div>
        )}

        {isProcessing ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
            <RefreshCw className="w-7 h-7 text-[#0F6E63] animate-spin" strokeWidth={1.75} />
            <span className="text-[15px] font-semibold text-[#111817]">Preparing image…</span>
            <span className="text-[13px] text-[#5A6B68]">Checking clarity before reading</span>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 1. Primary Mobile Action: Take Photo */}
            <label
              htmlFor="camera-capture-input"
              className="relative w-full h-14 bg-[#0F6E63] hover:bg-[#0B5A51] text-white rounded-[16px] flex items-center justify-center gap-2 text-[15px] font-semibold cursor-pointer overflow-hidden transition-colors"
            >
              <input
                id="camera-capture-input"
                type="file"
                accept="image/*"
                capture="environment"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                onChange={handleFileChange}
              />
              <Camera className="w-5 h-5" strokeWidth={1.75} />
              <span>Take Photo</span>
            </label>

            {/* 2. Secondary Mobile Action: Choose from Gallery / PDF */}
            <label
              htmlFor="gallery-input"
              className="relative w-full h-14 bg-[#FFFFFF] border border-[#E4E8E5] hover:border-[#0F6E63] text-[#111817] rounded-[16px] flex items-center justify-center gap-2 text-[15px] font-semibold cursor-pointer overflow-hidden transition-colors"
            >
              <input
                id="gallery-input"
                type="file"
                accept="image/*,.heic,.heif,.pdf"
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                onChange={handleFileChange}
              />
              <ImageIcon className="w-5 h-5 text-[#0F6E63]" strokeWidth={1.75} />
              <span>Choose from Gallery / PDF</span>
            </label>

            {/* 3. Quiet Manual Entry Link */}
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManualEntry();
                }}
                className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#5A6B68] hover:text-[#0F6E63] py-2 px-4 transition-colors"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Add Manually</span>
              </button>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
};
