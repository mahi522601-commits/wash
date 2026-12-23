import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { receiptService } from '../../services/receiptService';
import { whatsappNotificationService } from '../../services/whatsappNotificationService';
import { generateInvoicePDFBlob } from '../../services/pdfInvoiceGenerator';
import { PrintReceipt } from './PrintReceipt';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Input } from '../ui/Input';
import { 
  Printer, 
  Download, 
  Eye, 
  FileText, 
  RotateCcw, 
  Check, 
  X, 
  Sliders, 
  Smartphone, 
  Maximize2,
  MessageSquare,
  Send,
  Loader2
} from 'lucide-react';

export const ReceiptModal = ({
  isOpen,
  onClose,
  order,
  defaultPreviewMode = 'THERMAL_80',
}) => {
  const [config, setConfig] = useState(null);
  const [receiptData, setReceiptData] = useState(null);
  const [includeInternalNotes, setIncludeInternalNotes] = useState(false);
  const [previewMode, setPreviewMode] = useState(defaultPreviewMode); // 'THERMAL_80' | 'A4' | 'MOBILE'
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);
  const [whatsAppDeliveryStatus, setWhatsAppDeliveryStatus] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setPreviewMode(defaultPreviewMode);
    }
  }, [isOpen, defaultPreviewMode]);

  useEffect(() => {
    if (isOpen) {
      document.body.classList.add('has-open-receipt-modal');
    } else {
      document.body.classList.remove('has-open-receipt-modal');
    }
    return () => {
      document.body.classList.remove('has-open-receipt-modal');
    };
  }, [isOpen]);

  // Measure exact rendered receipt height and inject strict numeric @page { size: 80mm <height>mm }
  // (Chromium ignores `size: 80mm auto` and falls back to A4!)
  const getThermalHeightMm = (receiptEl) => {
    if (!receiptEl) return 150;
    const rectHeightPx = Math.max(
      receiptEl.scrollHeight || 0,
      receiptEl.getBoundingClientRect?.().height || 0
    );
    if (rectHeightPx > 0) {
      // Exact px (96dpi) -> mm, plus minimal 3mm cutter clearance (no wasted paper!)
      return Math.max(70, Math.ceil((rectHeightPx * 25.4) / 96) + 3);
    }
    return 150;
  };

  const applyThermalPageSize = () => {
    const styleId = 'techwash-dynamic-page-size';
    let styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    const receiptEl = document.getElementById('techwash-printable-receipt');
    const heightMm = getThermalHeightMm(receiptEl);
    styleEl.textContent = `@page { size: 80mm ${heightMm}mm; margin: 0mm; }`;
  };

  // Dedicated zero-A4 isolated iframe printer for 80mm thermal roll (DCode DC3R1 / 72mm print width)
  const printThermalInIsolatedIframe = () => {
    const receiptEl = document.getElementById('techwash-printable-receipt');
    if (!receiptEl) {
      window.print();
      return;
    }

    const oldFrame = document.getElementById('techwash-thermal-print-frame');
    if (oldFrame) oldFrame.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'techwash-thermal-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '80mm';
    iframe.style.height = '1px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      window.print();
      return;
    }

    // Collect active stylesheets (Tailwind compiled styles) so preview & print match 1:1
    const styleTags = Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
      .filter((el) => el.id !== 'techwash-dynamic-page-size')
      .map((el) => {
        if (el.tagName === 'LINK') {
          return `<link rel="stylesheet" href="${el.href}" />`;
        }
        // Strip any global A4 @page rule before injecting into the thermal print iframe
        const cleaned = (el.textContent || '').replace(/@page\s*\{[^}]*\}/gi, '');
        return `<style>${cleaned}</style>`;
      })
      .join('\n');

    const receiptCloneHtml = receiptEl.outerHTML;
    const estHeightMm = getThermalHeightMm(receiptEl);

    doc.open();
    doc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bill ${receiptData?.invoiceNumber || ''}</title>
  ${styleTags}
  <style id="thermal-exact-page">
    @page {
      size: 80mm ${estHeightMm}mm;
      margin: 0mm;
    }
    html, body {
      width: 80mm !important;
      max-width: 80mm !important;
      min-width: 0 !important;
      height: auto !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      overflow: visible !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    #techwash-printable-receipt,
    .thermal-receipt-80 {
      width: 72mm !important;
      max-width: 72mm !important;
      min-width: 72mm !important;
      margin: 0 auto !important;
      padding: 1mm 0.5mm 2mm 0.5mm !important;
      border: none !important;
      box-shadow: none !important;
      border-radius: 0 !important;
      background: #ffffff !important;
      color: #000000 !important;
      page-break-inside: auto !important;
      break-inside: auto !important;
    }
    #techwash-printable-receipt * {
      color: #000000 !important;
      border-color: #000000 !important;
      background-color: transparent !important;
    }
    #techwash-printable-receipt img {
      background-color: #ffffff !important;
      filter: grayscale(100%) contrast(180%) !important;
    }
  </style>
</head>
<body class="has-open-receipt-modal thermal-80-print">
  ${receiptCloneHtml}
</body>
</html>`);
    doc.close();

    const triggerIframePrint = () => {
      try {
        const innerReceipt = doc.getElementById('techwash-printable-receipt');
        const exactHeightMm = getThermalHeightMm(innerReceipt || doc.body);
        const pageStyle = doc.getElementById('thermal-exact-page');
        if (pageStyle) {
          pageStyle.textContent = pageStyle.textContent.replace(
            /size:\s*80mm\s+[\d.]+mm;/,
            `size: 80mm ${exactHeightMm}mm;`
          );
        }
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        window.print();
      } finally {
        setTimeout(() => {
          const stale = document.getElementById('techwash-thermal-print-frame');
          if (stale) stale.remove();
        }, 1500);
      }
    };

    // Wait briefly for logo & QR images to finish loading inside the iframe
    const imgs = Array.from(doc.images || []);
    if (imgs.length === 0) {
      setTimeout(triggerIframePrint, 120);
      return;
    }

    let settled = false;
    const finishOnce = () => {
      if (settled) return;
      settled = true;
      setTimeout(triggerIframePrint, 80);
    };

    let remaining = imgs.length;
    imgs.forEach((img) => {
      if (img.complete) {
        remaining -= 1;
        if (remaining <= 0) finishOnce();
      } else {
        img.addEventListener('load', () => {
          remaining -= 1;
          if (remaining <= 0) finishOnce();
        });
        img.addEventListener('error', () => {
          remaining -= 1;
          if (remaining <= 0) finishOnce();
        });
      }
    });
    // Safety fallback timeout so printing never hangs if an image fails/slows
    setTimeout(finishOnce, 1200);
  };

  // Dynamically set @page size for 80mm thermal roll printing (for Ctrl+P too)
  useEffect(() => {
    const styleId = 'techwash-dynamic-page-size';
    const isThermalActive = isOpen && previewMode === 'THERMAL_80';

    if (isThermalActive) {
      document.body.classList.add('thermal-80-print');
      applyThermalPageSize();
      const t1 = setTimeout(applyThermalPageSize, 120);
      const t2 = setTimeout(applyThermalPageSize, 500);
      window.addEventListener('beforeprint', applyThermalPageSize);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
        window.removeEventListener('beforeprint', applyThermalPageSize);
        document.body.classList.remove('thermal-80-print');
        const existing = document.getElementById(styleId);
        if (existing) existing.remove();
      };
    }

    document.body.classList.remove('thermal-80-print');
    const existing = document.getElementById(styleId);
    if (existing) existing.remove();
    return undefined;
  }, [isOpen, previewMode, receiptData, config]);

  useEffect(() => {
    if (order && isOpen) {
      receiptService.getReceiptConfig().then((cfg) => {
        setConfig(cfg);
        const mapped = receiptService.mapOrderToReceiptData(order, cfg);
        setReceiptData(mapped);
      });
      const initialPhone = order.whatsapp || order.phone || order.customer?.whatsapp || order.customer?.phone || '';
      setWhatsappPhone(initialPhone);
    }
  }, [order, isOpen]);

  if (!isOpen || !order || !receiptData || !config) return null;

  const handlePrint = () => {
    if (previewMode === 'THERMAL_80') {
      applyThermalPageSize();
      printThermalInIsolatedIframe();
      return;
    }
    setTimeout(() => {
      window.print();
    }, 80);
  };

  const handleSendWhatsAppInvoice = async () => {
    const phone = whatsappPhone || order.whatsapp || order.phone || order.customer?.phone;
    if (!phone) {
      alert('Please enter a valid mobile number to send via WhatsApp.');
      return;
    }
    setIsSendingWhatsApp(true);
    setWhatsAppDeliveryStatus(null);
    try {
      const pdfBlob = generateInvoicePDFBlob(order);
      const res = await whatsappNotificationService.sendCustomerWhatsAppInvoicePdf({
        order,
        pdfBlob,
        phone,
        customerName: order.customerName || order.customer?.name
      });
      if (res.success) {
        setWhatsAppDeliveryStatus('SENT');
      } else {
        setWhatsAppDeliveryStatus('FAILED');
        alert(`WhatsApp Delivery Notice: ${res.error || 'Failed to dispatch'}\n\nYou can click Retry to attempt sending again.`);
      }
    } catch (err) {
      setWhatsAppDeliveryStatus('FAILED');
      alert(`WhatsApp Delivery Error: ${err.message}`);
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const handleCopyInvoice = async () => {
    const msg = whatsappNotificationService.buildInvoiceWhatsAppMessage(order, receiptData);
    await whatsappNotificationService.copyMessageToClipboard(msg);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const modalContent = (
    <div className="receipt-modal-portal fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/80 backdrop-blur-sm overflow-y-auto print:p-0 print:bg-white print:static print:inset-auto print:overflow-visible print:block">
      
      <div className="relative w-full max-w-5xl bg-slate-100 rounded-3xl shadow-2xl border border-slate-300 flex flex-col max-h-[92vh] overflow-hidden animate-fade-in print:max-h-none print:shadow-none print:border-none print:bg-white print:rounded-none print:overflow-visible print:w-full print:static print:block">
        
        {/* Top Control Bar (Hidden when printing) */}
        <div className="p-4 sm:p-5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          
          {/* Left Title & Status */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-100 text-brand-700 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold font-display text-navy-800">
                  Official Tax Invoice & Print Receipt
                </h3>
                <Badge variant={receiptData.customerStage === 'DELIVERED' ? 'emerald' : receiptData.customerStage === 'OUT_FOR_DELIVERY' ? 'amber' : 'brand'} size="sm">
                  {receiptData.customerStage ? receiptData.customerStage.replace(/_/g, ' ') : 'CONFIRMED'}
                </Badge>
                <Badge variant={(receiptData.balanceAmount || 0) > 0 ? 'red' : 'emerald'} size="sm">
                  {(receiptData.balanceAmount || 0) > 0 ? `₹${receiptData.balanceAmount} DUE` : 'PAID'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500 font-mono">
                {receiptData.invoiceNumber} • Order {receiptData.orderNumber}
              </p>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center flex-wrap gap-2">
            
            {/* Format Indicator (Strictly 80mm Thermal for Billing; A4 only on public web invoice) */}
            {defaultPreviewMode === 'A4' ? (
              <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewMode('A4')}
                  className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    previewMode === 'A4'
                      ? 'bg-white text-navy-800 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  A4 Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('THERMAL_80')}
                  className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                    previewMode === 'THERMAL_80'
                      ? 'bg-white text-navy-800 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  80mm Bill
                </button>
              </div>
            ) : (
              <div className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-bold tracking-wide">
                80mm Roll • DCode DC3R1
              </div>
            )}

            {/* Direct WhatsApp Share Bar */}
            <div className="flex items-center gap-1.5 bg-emerald-50 p-1 rounded-xl border border-emerald-300">
              <input
                type="tel"
                placeholder="Mobile (e.g. 6304845567)"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                className="w-32 sm:w-36 px-2.5 py-1 text-xs font-mono font-bold text-emerald-950 bg-white border border-emerald-300 rounded-lg outline-none"
              />
              <button
                type="button"
                onClick={handleSendWhatsAppInvoice}
                disabled={isSendingWhatsApp}
                className={`px-3 py-1.5 rounded-lg text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-transform active:scale-95 cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed ${
                  whatsAppDeliveryStatus === 'SENT'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : whatsAppDeliveryStatus === 'FAILED'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-[#25D366] hover:bg-[#1EBE5D]'
                }`}
                title="Automatically upload and send invoice PDF via official Meta WhatsApp"
              >
                {isSendingWhatsApp ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Sending PDF...</span>
                  </>
                ) : whatsAppDeliveryStatus === 'SENT' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Sent!</span>
                  </>
                ) : whatsAppDeliveryStatus === 'FAILED' ? (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry PDF</span>
                  </>
                ) : (
                  <>
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp PDF</span>
                  </>
                )}
              </button>
            </div>

            {/* Copy Text Invoice Button */}
            <button
              type="button"
              onClick={handleCopyInvoice}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 font-bold text-xs flex items-center gap-1 shadow-2xs cursor-pointer"
            >
              {isCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Download className="w-3.5 h-3.5" />}
              <span>{isCopied ? 'Copied' : 'Copy'}</span>
            </button>

            {/* Print / Save PDF Trigger Button */}
            <Button
              type="button"
              variant="primary"
              size="md"
              icon={Printer}
              onClick={handlePrint}
              className="shadow-lg shadow-brand-500/20 cursor-pointer"
            >
              {previewMode === 'THERMAL_80' ? 'Print 80mm Bill' : 'Print / Save PDF'}
            </Button>

            {/* Close Modal Button */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

          </div>

        </div>

        {/* Scrollable Receipt Canvas Preview Area */}
        <div className="flex-1 p-4 sm:p-8 overflow-y-auto bg-slate-200/70 flex justify-center items-start print:p-0 print:bg-white print:overflow-visible print:w-full print:static">
          <div
            className={
              previewMode === 'THERMAL_80'
                ? 'w-full flex justify-center print:block print:w-[80mm]'
                : previewMode === 'MOBILE'
                ? 'w-full max-w-sm print:max-w-none print:w-full'
                : 'w-full max-w-[210mm] print:max-w-none print:w-full'
            }
          >
            <PrintReceipt
              receiptData={receiptData}
              config={config}
              includeInternalNotes={includeInternalNotes}
              paperSize={previewMode === 'THERMAL_80' ? '80mm' : 'A4'}
              className="shadow-xl print:shadow-none"
            />
          </div>
        </div>

      </div>

    </div>
  );

  return typeof document !== 'undefined'
    ? createPortal(modalContent, document.body)
    : modalContent;
};

