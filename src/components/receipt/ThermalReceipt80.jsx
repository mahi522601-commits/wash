import React from 'react';
import { formatCurrency, computeServiceBreakdown } from '../../utils/formatters';
import { generateQrImageUrl } from '../../utils/qrCode';

/**
 * 80mm Thermal Roll Receipt (72mm effective print width — DCode DC3R1 / 576 dots @ 203 DPI)
 * Ultra-compact, pure black-on-white layout with zero wasted paper space.
 */
export const ThermalReceipt80 = ({
  receiptData,
  config = {},
  includeInternalNotes = false,
  className = '',
}) => {
  if (!receiptData) return null;

  const {
    invoiceNumber,
    orderNumber,
    invoiceDate,
    receiptGeneratedDate,
    customer = {},
    serviceName,
    schedule = {},
    items = [],
    priceSnapshot,
    paymentStatus,
    paymentMethod = 'CASH',
    paymentId,
    customerStage,
    internalNotes,
  } = receiptData;

  const origin = 'https://techwashlaundry.com';
  const trackingUrl = `${origin}/track-order?id=${encodeURIComponent(orderNumber)}`;
  const trackingQrUrl = generateQrImageUrl(trackingUrl, 160);

  const serviceBreakdown = React.useMemo(() => {
    return computeServiceBreakdown(receiptData || { items, serviceName });
  }, [receiptData, items, serviceName]);

  const totalGarmentsPieces = React.useMemo(() => {
    if (serviceBreakdown && serviceBreakdown.length > 0) {
      return serviceBreakdown.reduce((sum, s) => sum + s.count, 0);
    }
    return items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
  }, [serviceBreakdown, items]);

  const hasWeightBatch = items.some(
    (it) => it.isWeightItem || (it.weightKg && Number(it.weightKg) > 0)
  );

  const isFullyPaid =
    receiptData.balanceAmount === 0 || paymentStatus === 'PAID';
  const isPartial =
    !isFullyPaid && Number(receiptData.receivedAmount || 0) > 0;
  const isSplitPayment =
    receiptData.paymentBreakdown &&
    Number(receiptData.paymentBreakdown.cash || 0) > 0 &&
    Number(receiptData.paymentBreakdown.upi || 0) > 0;

  const statusText = isFullyPaid
    ? 'FULLY PAID'
    : isPartial
    ? `PARTIAL (DUE ${formatCurrency(receiptData.balanceAmount || 0)})`
    : `UNPAID (DUE ${formatCurrency(receiptData.totalAmount || receiptData.balanceAmount || 0)})`;

  const paymentModeText = isSplitPayment
    ? 'Split (Cash+UPI)'
    : paymentMethod === 'SPLIT'
    ? 'Split Payment'
    : String(paymentMethod || 'CASH').replace(/_/g, ' ');

  const grandTotal = priceSnapshot?.finalTotal || receiptData.totalAmount || 0;
  const itemsSubtotal =
    priceSnapshot?.itemsSubtotal || receiptData.totalAmount || 0;
  const balanceDue = Number(receiptData.balanceAmount || 0);
  const deliveryDateLabel =
    receiptData.deliveryDate ||
    schedule.deliveryDate ||
    (priceSnapshot?.expressFee > 0 ? '24H Express' : 'Standard 48H');
  const deliverySlotLabel =
    receiptData.deliverySlot || schedule.deliverySlot || '';

  return (
    <div
      id="techwash-printable-receipt"
      className={`techwash-receipt-sheet thermal-receipt-80 bg-white text-black font-sans antialiased w-[76mm] max-w-full mx-auto px-[2mm] py-[1.5mm] pb-[2.5mm] border border-slate-300 shadow-lg rounded-sm text-[10px] leading-[1.2] print:w-[72mm] print:max-w-[72mm] print:mx-auto print:px-[0.5mm] print:py-[1mm] print:pb-[2mm] print:border-none print:shadow-none print:rounded-none ${className}`}
      style={{ color: '#000000', backgroundColor: '#ffffff' }}
    >
      {/* 1. HEADER: COMPACT BRAND & BRANCH */}
      <div className="text-center pb-1 border-b border-dashed border-black">
        <div className="flex justify-center mb-0.5">
          <img
            src="/techwashlogo.webp"
            alt="Tech Wash"
            className="w-8 h-8 object-contain grayscale contrast-200"
            onError={(e) => {
              e.target.style.display = 'none';
            }}
          />
        </div>
        <h1 className="text-[13px] font-black uppercase tracking-tight leading-none text-black">
          {config.businessName || 'TECH WASH'}
        </h1>
        {receiptData.storeBranch && (
          <p className="text-[8.5px] font-bold uppercase leading-tight mt-0.5 text-black">
            {receiptData.storeBranch}
          </p>
        )}
        <p className="text-[8px] leading-[1.15] mt-0.5 text-black break-words">
          {receiptData.storeAddress ||
            config.address ||
            'Shaikpet Main Rd, Manikonda, Hyderabad - 500089'}
        </p>
        <p className="text-[8.5px] font-bold mt-0.5 text-black leading-none">
          Ph: {receiptData.storePhone || config.phone || '+91 90008 13444'}
          {config.website ? ` | ${config.website.replace(/^https?:\/\//, '')}` : ''}
        </p>
      </div>

      {/* 2. TITLE BAR */}
      <div className="text-center py-0.5 border-b border-dashed border-black">
        <div className="text-[9.5px] font-black uppercase tracking-wide text-black leading-tight">
          OFFICIAL BILL / RECEIPT
        </div>
      </div>

      {/* 3. BILL & ORDER META */}
      <div className="py-1 border-b border-dashed border-black text-[9px] space-y-[1px] leading-[1.2]">
        <div className="flex justify-between gap-1">
          <span className="font-semibold">Bill No:</span>
          <span className="font-mono font-black text-right">{invoiceNumber}</span>
        </div>
        {orderNumber && orderNumber !== invoiceNumber && (
          <div className="flex justify-between gap-1">
            <span className="font-semibold">Order ID:</span>
            <span className="font-mono font-bold text-right">{orderNumber}</span>
          </div>
        )}
        <div className="flex justify-between gap-1">
          <span className="font-semibold">Date:</span>
          <span className="text-right font-medium">
            {receiptGeneratedDate || invoiceDate}
          </span>
        </div>
        <div className="flex justify-between gap-1">
          <span className="font-semibold">Status:</span>
          <span className="font-bold uppercase text-right">
            {customerStage ? customerStage.replace(/_/g, ' ') : 'CONFIRMED'}
            {receiptData.terminalCode ? ` | ${receiptData.terminalCode}` : ''}
          </span>
        </div>
      </div>

      {/* 4. CUSTOMER & SCHEDULE */}
      <div className="py-1 border-b border-dashed border-black text-[9px] space-y-[1px] leading-[1.2]">
        <div className="flex justify-between gap-1">
          <span className="font-black uppercase truncate">
            {(customer.name || 'VALUED CUSTOMER').toUpperCase()}
          </span>
          <span className="font-mono font-bold whitespace-nowrap">
            {customer.phone || 'N/A'}
          </span>
        </div>
        {customer.address && (
          <div className="text-[8px] leading-[1.15] break-words">
            {customer.address}
          </div>
        )}
        <div className="flex justify-between gap-1 text-[8.5px]">
          <span className="font-semibold">Pickup:</span>
          <span className="text-right">
            {schedule.pickupDate || 'Today'}
            {schedule.pickupSlot ? ` (${schedule.pickupSlot})` : ''}
          </span>
        </div>
        <div className="flex justify-between gap-1 text-[8.5px]">
          <span className="font-bold">Delivery:</span>
          <span className="font-black text-right">
            {deliveryDateLabel}
            {deliverySlotLabel ? ` (${deliverySlotLabel})` : ''}
          </span>
        </div>
      </div>

      {/* 5. ITEMS TABLE */}
      <div className="py-1 border-b border-dashed border-black">
        <table className="w-full border-collapse text-[8.5px] text-black leading-[1.2]">
          <thead>
            <tr className="border-b border-black text-[8px] font-black uppercase">
              <th className="text-left pb-0.5 pr-1 align-bottom">Item</th>
              <th className="text-center pb-0.5 px-0.5 w-[7mm] align-bottom">Qty</th>
              <th className="text-right pb-0.5 px-0.5 w-[11mm] align-bottom">Rate</th>
              <th className="text-right pb-0.5 pl-0.5 w-[13mm] align-bottom">Amt</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const itemServiceName =
                item.serviceName || item.service || serviceName || '';
              const itemSubServiceName =
                item.name || item.title || item.subServiceName || 'Item';
              const showServiceLabel =
                itemServiceName &&
                itemServiceName.toLowerCase() !==
                  itemSubServiceName.toLowerCase();
              const unitPriceVal =
                item.unitPrice !== undefined ? item.unitPrice : item.price || 0;
              const lineTotalVal =
                item.lineTotal !== undefined
                  ? item.lineTotal
                  : item.totalPrice || (item.quantity || 1) * unitPriceVal;
              const isZeroLine = item.unitPrice === 0 && item.lineTotal === 0;

              return (
                <tr
                  key={item.id || idx}
                  className="border-b border-dotted border-black/40 last:border-b-0"
                >
                  <td className="py-[2px] pr-1 align-top break-words">
                    <div className="font-bold text-[9px] leading-tight">
                      {itemSubServiceName}
                    </div>
                    {showServiceLabel && (
                      <div className="text-[7.5px] uppercase font-semibold leading-none">
                        {itemServiceName}
                      </div>
                    )}
                    {(item.weightKg > 0 || item.dimensions) && (
                      <div className="text-[7.5px] leading-tight">
                        {item.weightKg > 0 ? `${item.weightKg} Kg` : ''}
                        {item.weightKg > 0 && item.dimensions ? ' • ' : ''}
                        {item.dimensions ? item.dimensions : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-[2px] px-0.5 text-center align-top font-mono font-bold tabular-nums">
                    {item.quantity || 1}
                  </td>
                  <td className="py-[2px] px-0.5 text-right align-top font-mono tabular-nums whitespace-nowrap">
                    {isZeroLine
                      ? hasWeightBatch
                        ? 'Incl.'
                        : '₹0'
                      : formatCurrency(unitPriceVal)}
                  </td>
                  <td className="py-[2px] pl-0.5 text-right align-top font-mono font-bold tabular-nums whitespace-nowrap">
                    {isZeroLine ? '₹0' : formatCurrency(lineTotalVal)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Compact Services / Piece Count Summary */}
        <div className="mt-1 pt-0.5 border-t border-dotted border-black/60 text-[8px] leading-[1.2] space-y-[1px]">
          {serviceBreakdown &&
            serviceBreakdown.map((sb, i) => (
              <div key={i} className="flex justify-between gap-1">
                <span className="truncate">{sb.serviceName}:</span>
                <span className="font-mono font-bold whitespace-nowrap">
                  {sb.count} Pcs{sb.weightKg > 0 ? ` (${sb.weightKg} Kg)` : ''}
                </span>
              </div>
            ))}
          <div className="flex justify-between font-black text-[8.5px]">
            <span>TOTAL PIECES:</span>
            <span className="font-mono">{totalGarmentsPieces} Pcs</span>
          </div>
        </div>
      </div>

      {/* 6. TOTALS */}
      <div className="py-1 border-b border-dashed border-black text-[9px] leading-[1.2] space-y-[1px]">
        <div className="flex justify-between">
          <span>Subtotal:</span>
          <span className="font-mono font-semibold tabular-nums">
            {formatCurrency(itemsSubtotal)}
          </span>
        </div>

        {priceSnapshot?.expressFee > 0 && (
          <div className="flex justify-between">
            <span>Express Priority:</span>
            <span className="font-mono font-bold tabular-nums">
              +{formatCurrency(priceSnapshot.expressFee)}
            </span>
          </div>
        )}

        {priceSnapshot?.deliveryFee > 0 && (
          <div className="flex justify-between gap-1">
            <span>
              Delivery
              {priceSnapshot.distanceKm ? ` (${priceSnapshot.distanceKm}km)` : ''}:
            </span>
            <span className="font-mono font-semibold tabular-nums whitespace-nowrap">
              {formatCurrency(priceSnapshot.deliveryFee)}
            </span>
          </div>
        )}

        <div className="my-0.5 py-0.5 border-y-2 border-black flex justify-between items-center text-[12px] font-black leading-tight">
          <span>GRAND TOTAL</span>
          <span className="font-mono tabular-nums">
            {formatCurrency(grandTotal)}
          </span>
        </div>

        <div className="flex justify-between">
          <span>Paid / Received:</span>
          <span className="font-mono font-bold tabular-nums">
            {formatCurrency(receiptData.receivedAmount || 0)}
          </span>
        </div>

        {isSplitPayment && (
          <div className="pl-2 text-[8px] space-y-[1px]">
            <div className="flex justify-between">
              <span>• Cash:</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(receiptData.paymentBreakdown.cash)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>• UPI:</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(receiptData.paymentBreakdown.upi)}
              </span>
            </div>
          </div>
        )}

        <div className="flex justify-between font-black text-[9.5px]">
          <span>Balance Due:</span>
          <span className="font-mono tabular-nums">
            {balanceDue > 0 ? formatCurrency(balanceDue) : '₹0 (CLEARED)'}
          </span>
        </div>

        <div className="pt-0.5 mt-0.5 border-t border-dotted border-black/50 flex justify-between gap-1 text-[8px]">
          <span className="font-black uppercase">{statusText}</span>
          <span className="font-bold uppercase text-right">{paymentModeText}</span>
        </div>
        {paymentId && (
          <div className="text-[7.5px] font-mono break-all leading-tight">
            Ref: {paymentId}
          </div>
        )}
      </div>

      {/* 7. NOTES (OPTIONAL) */}
      {(schedule.instructions || (includeInternalNotes && internalNotes)) && (
        <div className="py-0.5 border-b border-dashed border-black text-[8px] leading-[1.15] break-words">
          {schedule.instructions && (
            <div>
              <span className="font-black">Note: </span>
              {schedule.instructions}
            </div>
          )}
          {includeInternalNotes && internalNotes && (
            <div>
              <span className="font-black">Internal: </span>
              {internalNotes}
            </div>
          )}
        </div>
      )}

      {/* 8. LIVE TRACKING QR */}
      {config.showTrackingQr !== false && (
        <div className="py-1 border-b border-dashed border-black text-center">
          <div className="text-[8px] font-black uppercase tracking-wide leading-none mb-0.5">
            Scan to Track Live Status
          </div>
          <img
            src={trackingQrUrl}
            alt="Tracking QR Code"
            className="w-[20mm] h-[20mm] mx-auto object-contain bg-white"
          />
          <div className="text-[7.5px] font-mono font-bold leading-none mt-0.5">
            {orderNumber}
          </div>
        </div>
      )}

      {/* 9. COMPACT FOOTER */}
      <div className="pt-1 text-center text-[8px] leading-[1.15] space-y-[1px]">
        <p className="font-bold">
          {config.thankYouMessage ||
            'Thank you for choosing Tech Wash Laundry!'}
        </p>
        <p className="text-[7.5px] font-bold tracking-wider uppercase">
          *** THANK YOU, VISIT AGAIN ***
        </p>
      </div>
    </div>
  );
};
