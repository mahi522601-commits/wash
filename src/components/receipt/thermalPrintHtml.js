import { formatCurrency, computeServiceBreakdown } from '../../utils/formatters';
import { generateQrImageUrl } from '../../utils/qrCode';

const escapeHtml = (val) => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

/**
 * Generates a 100% self-contained 80mm thermal receipt HTML document
 * (72mm effective print width for DCode DC3R1 / 576 dots @ 203 DPI).
 * Zero dependency on global app stylesheets — immune to A4 @page rules
 * and body.has-open-receipt-modal print hiding rules.
 */
export const buildThermalReceiptPrintHtml = (
  receiptData,
  config = {},
  { includeInternalNotes = false, pageHeightMm = 160 } = {}
) => {
  if (!receiptData) return '';

  const {
    invoiceNumber = '',
    orderNumber = '',
    invoiceDate = '',
    receiptGeneratedDate = '',
    customer = {},
    serviceName = '',
    schedule = {},
    items = [],
    priceSnapshot,
    paymentStatus,
    paymentMethod = 'CASH',
    paymentId,
    customerStage,
    internalNotes,
  } = receiptData;

  const logoSrc =
    typeof window !== 'undefined'
      ? `${window.location.origin}/techwashlogo.webp`
      : '/techwashlogo.webp';

  const trackingUrl = `https://techwashlaundry.com/track-order?id=${encodeURIComponent(orderNumber)}`;
  const trackingQrUrl = generateQrImageUrl(trackingUrl, 160);

  const serviceBreakdown = computeServiceBreakdown(receiptData || { items, serviceName });
  const totalGarmentsPieces =
    serviceBreakdown && serviceBreakdown.length > 0
      ? serviceBreakdown.reduce((sum, s) => sum + s.count, 0)
      : items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);

  const hasWeightBatch = items.some(
    (it) => it.isWeightItem || (it.weightKg && Number(it.weightKg) > 0)
  );

  const isFullyPaid = receiptData.balanceAmount === 0 || paymentStatus === 'PAID';
  const isPartial = !isFullyPaid && Number(receiptData.receivedAmount || 0) > 0;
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
  const itemsSubtotal = priceSnapshot?.itemsSubtotal || receiptData.totalAmount || 0;
  const balanceDue = Number(receiptData.balanceAmount || 0);
  const deliveryDateLabel =
    receiptData.deliveryDate ||
    schedule.deliveryDate ||
    (priceSnapshot?.expressFee > 0 ? '24H Express' : 'Standard 48H');
  const deliverySlotLabel = receiptData.deliverySlot || schedule.deliverySlot || '';

  const websiteClean = config.website
    ? config.website.replace(/^https?:\/\//, '')
    : '';

  const itemRowsHtml = items
    .map((item) => {
      const itemServiceName = item.serviceName || item.service || serviceName || '';
      const itemSubServiceName = item.name || item.title || item.subServiceName || 'Item';
      const showServiceLabel =
        itemServiceName &&
        itemServiceName.toLowerCase() !== itemSubServiceName.toLowerCase();
      const unitPriceVal =
        item.unitPrice !== undefined ? item.unitPrice : item.price || 0;
      const lineTotalVal =
        item.lineTotal !== undefined
          ? item.lineTotal
          : item.totalPrice || (item.quantity || 1) * unitPriceVal;
      const isZeroLine = item.unitPrice === 0 && item.lineTotal === 0;
      const rateText = isZeroLine
        ? hasWeightBatch
          ? 'Incl.'
          : '₹0'
        : formatCurrency(unitPriceVal);
      const amtText = isZeroLine ? '₹0' : formatCurrency(lineTotalVal);
      const metaParts = [];
      if (item.weightKg > 0) metaParts.push(`${item.weightKg} Kg`);
      if (item.dimensions) metaParts.push(item.dimensions);

      return `
        <tr>
          <td class="col-item">
            <div class="item-name">${escapeHtml(itemSubServiceName)}</div>
            ${showServiceLabel ? `<div class="item-srv">${escapeHtml(itemServiceName)}</div>` : ''}
            ${metaParts.length ? `<div class="item-meta">${escapeHtml(metaParts.join(' • '))}</div>` : ''}
          </td>
          <td class="col-qty mono">${escapeHtml(item.quantity || 1)}</td>
          <td class="col-rate mono">${escapeHtml(rateText)}</td>
          <td class="col-amt mono bold">${escapeHtml(amtText)}</td>
        </tr>
      `;
    })
    .join('');

  const breakdownRowsHtml = (serviceBreakdown || [])
    .map(
      (sb) => `
        <div class="row sm">
          <span class="trunc">${escapeHtml(sb.serviceName)}:</span>
          <span class="mono bold nowrap">${escapeHtml(sb.count)} Pcs${sb.weightKg > 0 ? ` (${escapeHtml(sb.weightKg)} Kg)` : ''}</span>
        </div>
      `
    )
    .join('');

  const notesHtml =
    schedule.instructions || (includeInternalNotes && internalNotes)
      ? `
        <div class="sec sm">
          ${schedule.instructions ? `<div><strong>Note:</strong> ${escapeHtml(schedule.instructions)}</div>` : ''}
          ${includeInternalNotes && internalNotes ? `<div><strong>Internal:</strong> ${escapeHtml(internalNotes)}</div>` : ''}
        </div>
      `
      : '';

  const qrHtml =
    config.showTrackingQr !== false
      ? `
        <div class="sec center">
          <div class="qr-title">Scan to Track Live Status</div>
          <img class="qr-img" src="${escapeHtml(trackingQrUrl)}" alt="Tracking QR" />
          <div class="qr-code mono bold">${escapeHtml(orderNumber)}</div>
        </div>
      `
      : '';

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Bill ${escapeHtml(invoiceNumber)}</title>
  <style id="thermal-exact-page">
    @page {
      size: 80mm ${pageHeightMm}mm;
      margin: 0mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      width: 80mm;
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #000000;
      font-family: 'Segoe UI', Arial, Helvetica, sans-serif;
      font-size: 10px;
      line-height: 1.25;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #thermal-receipt-root {
      width: 72mm;
      margin: 0 auto;
      padding: 1.5mm 1mm 2.5mm 1mm;
      color: #000000;
      background: #ffffff;
    }
    .sec {
      padding: 4px 0;
      border-bottom: 1px dashed #000000;
    }
    .sec-last {
      padding-top: 4px;
    }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .black { font-weight: 900; }
    .upper { text-transform: uppercase; }
    .mono {
      font-family: Consolas, 'Courier New', monospace;
      font-variant-numeric: tabular-nums;
    }
    .nowrap { white-space: nowrap; }
    .trunc {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      padding-right: 4px;
    }
    .logo {
      width: 30px;
      height: 30px;
      object-fit: contain;
      filter: grayscale(100%) contrast(200%);
      margin: 0 auto 2px auto;
      display: block;
    }
    .brand {
      font-size: 13px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: -0.02em;
      line-height: 1.1;
    }
    .branch {
      font-size: 8.5px;
      font-weight: 700;
      text-transform: uppercase;
      margin-top: 1px;
    }
    .addr {
      font-size: 8px;
      line-height: 1.15;
      margin-top: 1px;
      word-break: break-word;
    }
    .phone {
      font-size: 8.5px;
      font-weight: 700;
      margin-top: 2px;
    }
    .title {
      font-size: 9.5px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 6px;
      font-size: 9px;
      line-height: 1.25;
      margin: 1px 0;
    }
    .row.sm { font-size: 8px; }
    .row.xs { font-size: 7.5px; }
    .row .val { text-align: right; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.5px;
      color: #000000;
    }
    thead tr {
      border-bottom: 1.2px solid #000000;
      font-size: 8px;
      font-weight: 900;
      text-transform: uppercase;
    }
    th {
      padding-bottom: 2px;
      vertical-align: bottom;
    }
    tbody tr {
      border-bottom: 1px dotted #666666;
    }
    tbody tr:last-child {
      border-bottom: none;
    }
    td {
      padding: 2px 0;
      vertical-align: top;
    }
    .col-item { text-align: left; padding-right: 4px; word-break: break-word; }
    .col-qty { text-align: center; width: 7mm; padding: 2px 2px; }
    .col-rate { text-align: right; width: 11mm; padding: 2px 2px; white-space: nowrap; }
    .col-amt { text-align: right; width: 13mm; padding: 2px 0 2px 2px; white-space: nowrap; }
    .item-name { font-weight: 700; font-size: 9px; line-height: 1.15; }
    .item-srv { font-size: 7.5px; font-weight: 600; text-transform: uppercase; line-height: 1.1; }
    .item-meta { font-size: 7.5px; line-height: 1.1; }
    .summary-box {
      margin-top: 3px;
      padding-top: 2px;
      border-top: 1px dotted #444444;
    }
    .grand-total {
      margin: 3px 0;
      padding: 3px 0;
      border-top: 2px solid #000000;
      border-bottom: 2px solid #000000;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
      font-weight: 900;
    }
    .split-box { padding-left: 8px; font-size: 8px; }
    .status-line {
      margin-top: 3px;
      padding-top: 2px;
      border-top: 1px dotted #444444;
    }
    .qr-title {
      font-size: 8px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      margin-bottom: 2px;
    }
    .qr-img {
      width: 20mm;
      height: 20mm;
      object-fit: contain;
      display: block;
      margin: 0 auto;
      background: #ffffff;
    }
    .qr-code { font-size: 8px; margin-top: 1px; }
    .footer-msg { font-size: 8px; font-weight: 700; line-height: 1.15; }
    .footer-end { font-size: 7.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 2px; }
  </style>
</head>
<body>
  <div id="thermal-receipt-root">
    <div class="sec center">
      <img class="logo" src="${escapeHtml(logoSrc)}" alt="Tech Wash" onerror="this.style.display='none'" />
      <div class="brand">${escapeHtml(config.businessName || 'TECH WASH')}</div>
      ${receiptData.storeBranch ? `<div class="branch">${escapeHtml(receiptData.storeBranch)}</div>` : ''}
      <div class="addr">${escapeHtml(receiptData.storeAddress || config.address || 'Shaikpet Main Rd, Manikonda, Hyderabad - 500089')}</div>
      <div class="phone">Ph: ${escapeHtml(receiptData.storePhone || config.phone || '+91 90008 13444')}${websiteClean ? ` | ${escapeHtml(websiteClean)}` : ''}</div>
    </div>

    <div class="sec center">
      <div class="title">OFFICIAL BILL / RECEIPT</div>
    </div>

    <div class="sec">
      <div class="row"><span>Bill No:</span><span class="mono black val">${escapeHtml(invoiceNumber)}</span></div>
      ${orderNumber && orderNumber !== invoiceNumber ? `<div class="row"><span>Order ID:</span><span class="mono bold val">${escapeHtml(orderNumber)}</span></div>` : ''}
      <div class="row"><span>Date:</span><span class="val">${escapeHtml(receiptGeneratedDate || invoiceDate)}</span></div>
      <div class="row"><span>Status:</span><span class="bold upper val">${escapeHtml(customerStage ? customerStage.replace(/_/g, ' ') : 'CONFIRMED')}${receiptData.terminalCode ? ` | ${escapeHtml(receiptData.terminalCode)}` : ''}</span></div>
    </div>

    <div class="sec">
      <div class="row">
        <span class="black upper trunc">${escapeHtml((customer.name || 'VALUED CUSTOMER').toUpperCase())}</span>
        <span class="mono bold nowrap">${escapeHtml(customer.phone || 'N/A')}</span>
      </div>
      ${customer.address ? `<div class="addr">${escapeHtml(customer.address)}</div>` : ''}
      <div class="row sm"><span>Pickup:</span><span class="val">${escapeHtml(schedule.pickupDate || 'Today')}${schedule.pickupSlot ? ` (${escapeHtml(schedule.pickupSlot)})` : ''}</span></div>
      <div class="row sm"><span class="bold">Delivery:</span><span class="black val">${escapeHtml(deliveryDateLabel)}${deliverySlotLabel ? ` (${escapeHtml(deliverySlotLabel)})` : ''}</span></div>
    </div>

    <div class="sec">
      <table>
        <thead>
          <tr>
            <th class="col-item">Item</th>
            <th class="col-qty">Qty</th>
            <th class="col-rate">Rate</th>
            <th class="col-amt">Amt</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
        </tbody>
      </table>
      <div class="summary-box">
        ${breakdownRowsHtml}
        <div class="row bold"><span>TOTAL PIECES:</span><span class="mono">${escapeHtml(totalGarmentsPieces)} Pcs</span></div>
      </div>
    </div>

    <div class="sec">
      <div class="row"><span>Subtotal:</span><span class="mono bold">${escapeHtml(formatCurrency(itemsSubtotal))}</span></div>
      ${priceSnapshot?.expressFee > 0 ? `<div class="row"><span>Express Priority:</span><span class="mono bold">+${escapeHtml(formatCurrency(priceSnapshot.expressFee))}</span></div>` : ''}
      ${priceSnapshot?.deliveryFee > 0 ? `<div class="row"><span>Delivery${priceSnapshot.distanceKm ? ` (${escapeHtml(priceSnapshot.distanceKm)}km)` : ''}:</span><span class="mono bold">${escapeHtml(formatCurrency(priceSnapshot.deliveryFee))}</span></div>` : ''}

      <div class="grand-total">
        <span>GRAND TOTAL</span>
        <span class="mono">${escapeHtml(formatCurrency(grandTotal))}</span>
      </div>

      <div class="row"><span>Paid / Received:</span><span class="mono bold">${escapeHtml(formatCurrency(receiptData.receivedAmount || 0))}</span></div>
      ${
        isSplitPayment
          ? `
            <div class="split-box">
              <div class="row sm"><span>• Cash:</span><span class="mono">${escapeHtml(formatCurrency(receiptData.paymentBreakdown.cash))}</span></div>
              <div class="row sm"><span>• UPI:</span><span class="mono">${escapeHtml(formatCurrency(receiptData.paymentBreakdown.upi))}</span></div>
            </div>
          `
          : ''
      }
      <div class="row bold"><span>Balance Due:</span><span class="mono">${balanceDue > 0 ? escapeHtml(formatCurrency(balanceDue)) : '₹0 (CLEARED)'}</span></div>

      <div class="row sm status-line">
        <span class="black upper">${escapeHtml(statusText)}</span>
        <span class="bold upper val">${escapeHtml(paymentModeText)}</span>
      </div>
      ${paymentId ? `<div class="row xs mono">Ref: ${escapeHtml(paymentId)}</div>` : ''}
    </div>

    ${notesHtml}
    ${qrHtml}

    <div class="sec-last center">
      <div class="footer-msg">${escapeHtml(config.thankYouMessage || 'Thank you for choosing Tech Wash Laundry!')}</div>
      <div class="footer-end">*** THANK YOU, VISIT AGAIN ***</div>
    </div>
  </div>
</body>
</html>`;
};

const computeHeightMm = (el, fallback = 150) => {
  if (!el) return fallback;
  const px = Math.max(el.scrollHeight || 0, el.getBoundingClientRect?.().height || 0);
  if (px > 0) {
    // Exact px (96dpi) -> mm, plus minimal 3mm cutter clearance (no wasted paper!)
    return Math.max(70, Math.ceil((px * 25.4) / 96) + 3);
  }
  return fallback;
};

/**
 * Prints an 80mm thermal receipt directly from an isolated hidden iframe
 * without opening a blocking modal or leaking any global A4/@media print rules.
 */
export const printThermalReceiptDirect = (
  receiptData,
  config = {},
  { includeInternalNotes = false, previewEl = null, onAfterPrint = null } = {}
) => {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !receiptData) {
    return false;
  }

  const oldFrame = document.getElementById('techwash-thermal-print-frame');
  if (oldFrame) oldFrame.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'techwash-thermal-print-frame';
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '80mm';
  iframe.style.height = '1px';
  iframe.style.border = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument || win?.document;
  if (!doc || !win) {
    iframe.remove();
    return false;
  }

  const estHeightMm = computeHeightMm(previewEl, 150);
  const html = buildThermalReceiptPrintHtml(receiptData, config, {
    includeInternalNotes,
    pageHeightMm: estHeightMm,
  });

  doc.open();
  doc.write(html);
  doc.close();

  const triggerIframePrint = () => {
    try {
      const innerRoot = doc.getElementById('thermal-receipt-root');
      const exactHeightMm = computeHeightMm(innerRoot || doc.body, estHeightMm);
      const pageStyle = doc.getElementById('thermal-exact-page');
      if (pageStyle) {
        pageStyle.textContent = pageStyle.textContent.replace(
          /size:\s*80mm\s+[\d.]+mm;/,
          `size: 80mm ${exactHeightMm}mm;`
        );
      }
      win.addEventListener(
        'afterprint',
        () => {
          setTimeout(() => {
            if (iframe.parentNode) iframe.remove();
          }, 500);
          if (typeof onAfterPrint === 'function') onAfterPrint();
        },
        { once: true }
      );

      win.focus();
      win.print();
    } catch (err) {
      if (iframe.parentNode) iframe.remove();
      if (typeof onAfterPrint === 'function') onAfterPrint(err);
    }
  };

  const imgs = Array.from(doc.images || []);
  if (imgs.length === 0) {
    setTimeout(triggerIframePrint, 80);
    return true;
  }

  let settled = false;
  const finishOnce = () => {
    if (settled) return;
    settled = true;
    setTimeout(triggerIframePrint, 60);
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
  setTimeout(finishOnce, 1200);
  return true;
};
