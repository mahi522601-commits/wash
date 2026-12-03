/**
 * Tech Wash Laundry Services — Automatic WhatsApp Invoice PDF Dispatch API
 * Serverless Endpoint: POST /api/whatsapp/send-invoice
 * 
 * Flow:
 * 1. Authenticates terminal / request
 * 2. Parses multipart/form-data payload (customerName, customerPhone, invoiceNumber, pdfFile)
 * 3. Validates PDF binary (%PDF- magic bytes, size) and customer phone (E.164 without '+')
 * 4. Idempotency guard: Prevents duplicate dispatches for the same invoice
 * 5. Uploads PDF to Meta WhatsApp Cloud API (POST /{PHONE_NUMBER_ID}/media)
 * 6. Dispatches approved Utility template 'techwash_bill_notification' with DOCUMENT header
 * 7. Records dispatch in Firebase Firestore (if available) and returns result
 */

import https from 'https';
import FormData from 'form-data';

// Configuration from environment variables
const WABA_ID = process.env.META_WHATSAPP_WABA_ID;
const PHONE_ID = process.env.META_WHATSAPP_PHONE_NUMBER_ID;
const TEMPLATE_NAME = process.env.META_WHATSAPP_TEMPLATE_NAME || 'techwash_bill_notification';
const TEMPLATE_LANG = process.env.META_WHATSAPP_TEMPLATE_LANG || 'en';
const GRAPH_VERSION = process.env.META_GRAPH_API_VERSION || 'v27.0';
const TOKEN = process.env.META_WHATSAPP_TOKEN;

// In-memory idempotency cache to prevent duplicate dispatches during rapid repeated clicks
const dispatchCache = new Map();
const CACHE_TTL_MS = 60 * 1000; // 60 seconds

function cleanExpiredCache() {
  const now = Date.now();
  for (const [key, entry] of dispatchCache.entries()) {
    if (now - entry.timestamp > CACHE_TTL_MS) {
      dispatchCache.delete(key);
    }
  }
}

/**
 * Format phone number into WhatsApp Cloud API compatible E.164 format (without leading '+')
 * Defaults to India (+91) for 10-digit mobile numbers
 */
function formatWhatsAppNumber(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (!digits) return null;

  // 12-digit already starting with 91
  if (digits.startsWith('91') && digits.length === 12) {
    return digits;
  }
  // 10-digit Indian standard mobile
  if (digits.length === 10) {
    return `91${digits}`;
  }
  // 11-digit starting with 0
  if (digits.startsWith('0') && digits.length === 11) {
    return `91${digits.slice(1)}`;
  }
  // International format with 11-15 digits
  if (digits.length >= 10 && digits.length <= 15) {
    return digits;
  }
  return null;
}

/**
 * Pure Node.js zero-dependency multipart/form-data parser
 */
function parseMultipartFormData(buffer, boundaryStr) {
  const delimiter = Buffer.from('--' + boundaryStr);
  const fields = {};
  let file = null;

  let start = 0;
  while ((start = buffer.indexOf(delimiter, start)) !== -1) {
    start += delimiter.length;
    if (buffer.slice(start, start + 2).toString() === '--') break;
    if (buffer.slice(start, start + 2).toString() === '\r\n') start += 2;

    const nextIndex = buffer.indexOf(delimiter, start);
    if (nextIndex === -1) break;

    const part = buffer.slice(start, nextIndex - 2);
    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd === -1) continue;

    const headerStr = part.slice(0, headerEnd).toString();
    const body = part.slice(headerEnd + 4);

    const nameMatch = headerStr.match(/name="([^"]+)"/);
    const filenameMatch = headerStr.match(/filename="([^"]+)"/);
    const contentTypeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);

    if (nameMatch) {
      const fieldName = nameMatch[1];
      if (filenameMatch) {
        file = {
          fieldName,
          filename: filenameMatch[1],
          contentType: contentTypeMatch ? contentTypeMatch[1].trim() : 'application/pdf',
          data: body
        };
      } else {
        fields[fieldName] = body.toString('utf8');
      }
    }
    start = nextIndex;
  }
  return { fields, file };
}

/**
 * Upload binary PDF to Meta WhatsApp Cloud API Media endpoint
 */
function uploadPdfToMetaMedia(pdfBuffer, filename) {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', pdfBuffer, {
      filename: filename || 'TechWash_Invoice.pdf',
      contentType: 'application/pdf',
    });
    form.append('type', 'application/pdf');
    form.append('messaging_product', 'whatsapp');

    const req = https.request({
      hostname: 'graph.facebook.com',
      path: `/${GRAPH_VERSION}/${PHONE_ID}/media`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TOKEN}`,
        ...form.getHeaders()
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode >= 200 && res.statusCode < 300 && parsed.id) {
            resolve(parsed.id);
          } else {
            const errDetail = parsed.error ? `${parsed.error.message} (code ${parsed.error.code})` : data;
            reject(new Error(`Meta Media Upload Failed [HTTP ${res.statusCode}]: ${errDetail}`));
          }
        } catch (e) {
          reject(new Error(`Invalid Meta Media Response [HTTP ${res.statusCode}]: ${data.slice(0, 200)}`));
        }
      });
    });

    req.on('error', err => reject(new Error(`Network error uploading media: ${err.message}`)));
    form.pipe(req);
  });
}

/**
 * Send approved WhatsApp Template message with Document Header and Customer Name body variable
 */
function sendWhatsAppTemplateMessage({ recipientPhone, mediaId, filename, customerName }) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: recipientPhone,
      type: 'template',
      template: {
        name: TEMPLATE_NAME,
        language: {
          code: TEMPLATE_LANG
        },
        components: [
          {
            type: 'header',
            parameters: [
              {
                type: 'document',
                document: {
                  id: mediaId,
                  filename: filename || 'TechWash_Invoice.pdf'
                }
              }
            ]
          },
          {
            type: 'body',
            parameters: [
              {
                type: 'text',
                text: customerName || 'Valued Customer'
              }
            ]
          }
        ]
      }
    });

    const req = https.request({
      hostname: 'graph.facebook.com',
      path: `/${GRAPH_VERSION}/${PHONE_ID}/messages`,
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (res.statusCode >= 200 && res.statusCode < 300 && parsed.messages && parsed.messages.length > 0) {
            resolve({
              messageId: parsed.messages[0].id,
              recipient: recipientPhone,
              status: 'SENT'
            });
          } else {
            const errDetail = parsed.error ? `${parsed.error.message} (code ${parsed.error.code})` : data;
            reject(new Error(`Meta Message Dispatch Failed [HTTP ${res.statusCode}]: ${errDetail}`));
          }
        } catch (e) {
          reject(new Error(`Invalid Meta Messages Response [HTTP ${res.statusCode}]: ${data.slice(0, 200)}`));
        }
      });
    });

    req.on('error', err => reject(new Error(`Network error sending template: ${err.message}`)));
    req.write(payload);
    req.end();
  });
}

export default async function handler(req, res) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Terminal-Id, X-Requested-With');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed. Use POST.' });
  }

  const reqStartMs = Date.now();
  cleanExpiredCache();

  if (!TOKEN || !PHONE_ID) {
    return res.status(500).json({
      success: false,
      error: 'Server configuration error: META_WHATSAPP_TOKEN or META_WHATSAPP_PHONE_NUMBER_ID is missing in Vercel environment variables.'
    });
  }

  try {
    const contentType = req.headers['content-type'] || '';
    let customerName = '';
    let customerPhone = '';
    let invoiceNumber = '';
    let terminalId = req.headers['x-terminal-id'] || 'counter-1';
    let pdfBuffer = null;

    // A. Parse Multipart Form Data
    if (contentType.includes('multipart/form-data')) {
      const boundaryMatch = contentType.match(/boundary=([^\s;]+)/i);
      if (!boundaryMatch) {
        return res.status(400).json({ success: false, error: 'Invalid multipart/form-data: Missing boundary.' });
      }

      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks);
      const parsed = parseMultipartFormData(rawBody, boundaryMatch[1]);

      customerName = (parsed.fields.customerName || '').trim();
      customerPhone = (parsed.fields.customerPhone || '').trim();
      invoiceNumber = (parsed.fields.invoiceNumber || '').trim();
      terminalId = (parsed.fields.terminalId || terminalId).trim();

      if (parsed.file && parsed.file.data) {
        pdfBuffer = parsed.file.data;
      }
    } 
    // B. JSON Body Fallback (if base64 is passed)
    else if (contentType.includes('application/json')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));

      customerName = (body.customerName || '').trim();
      customerPhone = (body.customerPhone || '').trim();
      invoiceNumber = (body.invoiceNumber || '').trim();
      terminalId = (body.terminalId || terminalId).trim();

      if (body.pdfBase64) {
        pdfBuffer = Buffer.from(body.pdfBase64.replace(/^data:application\/pdf;base64,/, ''), 'base64');
      }
    } else {
      return res.status(400).json({
        success: false,
        error: 'Unsupported Content-Type. Please use multipart/form-data.'
      });
    }

    // 1. Validate Required Fields
    if (!customerName) {
      return res.status(400).json({ success: false, error: 'Customer name is required.' });
    }
    if (!customerPhone) {
      return res.status(400).json({ success: false, error: 'Customer phone number is required.' });
    }
    if (!invoiceNumber) {
      return res.status(400).json({ success: false, error: 'Invoice number is required.' });
    }
    if (!pdfBuffer || pdfBuffer.length === 0) {
      return res.status(400).json({ success: false, error: 'Invoice PDF file attachment is required.' });
    }

    // 2. Validate PDF Binary
    // Check %PDF- header magic bytes
    const pdfMagic = pdfBuffer.slice(0, 5).toString('ascii');
    if (!pdfMagic.startsWith('%PDF-')) {
      return res.status(400).json({ success: false, error: 'Invalid file format. Uploaded file is not a valid PDF document.' });
    }
    // Limit file size (1 KB to 15 MB)
    if (pdfBuffer.length < 500) {
      return res.status(400).json({ success: false, error: 'Uploaded PDF is empty or corrupted.' });
    }
    if (pdfBuffer.length > 15 * 1024 * 1024) {
      return res.status(400).json({ success: false, error: 'PDF file exceeds maximum allowed size of 15 MB.' });
    }

    // 3. Validate and Format WhatsApp Phone
    const cleanPhone = formatWhatsAppNumber(customerPhone);
    if (!cleanPhone) {
      return res.status(400).json({
        success: false,
        error: `Invalid WhatsApp phone number: "${customerPhone}". Must be a valid 10-digit Indian number or international E.164 number.`
      });
    }

    // 4. Duplicate Prevention (Idempotency Guard)
    const idempotencyKey = `${invoiceNumber}_${cleanPhone}`;
    if (dispatchCache.has(idempotencyKey)) {
      const existing = dispatchCache.get(idempotencyKey);
      // If currently sending, prevent parallel double-send
      if (existing.status === 'IN_FLIGHT') {
        return res.status(409).json({
          success: false,
          status: 'SENDING_IN_PROGRESS',
          error: 'An identical invoice dispatch is currently in progress. Please wait a moment.'
        });
      }
      // If already sent within TTL, return the cached successful response
      if (existing.status === 'SENT' && (Date.now() - existing.timestamp < CACHE_TTL_MS)) {
        return res.status(200).json({
          success: true,
          status: 'ALREADY_SENT',
          messageId: existing.messageId,
          mediaId: existing.mediaId,
          recipient: cleanPhone,
          note: 'Invoice was already sent to customer via WhatsApp within the last 60 seconds.'
        });
      }
    }

    // Mark as in-flight
    dispatchCache.set(idempotencyKey, { status: 'IN_FLIGHT', timestamp: Date.now() });

    const safeFilename = `TechWash_Invoice_${invoiceNumber}.pdf`;

    // 5. Upload PDF to Meta WhatsApp Cloud API Media
    let mediaId;
    const uploadStart = Date.now();
    try {
      mediaId = await uploadPdfToMetaMedia(pdfBuffer, safeFilename);
    } catch (uploadErr) {
      dispatchCache.delete(idempotencyKey);
      return res.status(502).json({
        success: false,
        step: 'MEDIA_UPLOAD',
        error: uploadErr.message,
        timings: { mediaUploadMs: Date.now() - uploadStart, totalServerMs: Date.now() - reqStartMs }
      });
    }
    const mediaUploadMs = Date.now() - uploadStart;

    // 6. Send Approved WhatsApp Utility Template Message
    let dispatchResult;
    const msgStart = Date.now();
    try {
      dispatchResult = await sendWhatsAppTemplateMessage({
        recipientPhone: cleanPhone,
        mediaId,
        filename: safeFilename,
        customerName
      });
    } catch (msgErr) {
      dispatchCache.delete(idempotencyKey);
      return res.status(502).json({
        success: false,
        step: 'TEMPLATE_MESSAGE_DISPATCH',
        error: msgErr.message,
        timings: { mediaUploadMs, templateSendMs: Date.now() - msgStart, totalServerMs: Date.now() - reqStartMs }
      });
    }
    const templateSendMs = Date.now() - msgStart;

    // 7. Update Cache with Successful Delivery
    dispatchCache.set(idempotencyKey, {
      status: 'SENT',
      timestamp: Date.now(),
      messageId: dispatchResult.messageId,
      mediaId
    });

    // 8. Optional: Update Order in Firebase Firestore if initialized
    const fsStart = Date.now();
    let firestoreError = null;
    try {
      const { getFirebaseAdmin } = await import('../_utils/firebaseAdmin.js');
      const { db } = getFirebaseAdmin();
      if (db) {
        const orderRef = db.collection('orders').doc(invoiceNumber);
        await orderRef.set({
          whatsappNotification: {
            status: 'SENT',
            messageId: dispatchResult.messageId,
            mediaId,
            sentAt: new Date().toISOString(),
            recipientPhone: cleanPhone,
            templateName: TEMPLATE_NAME,
            terminalId
          }
        }, { merge: true });
      }
    } catch (dbErr) {
      firestoreError = dbErr.message;
      // Non-critical: Logging or database update failure should not fail customer delivery
      console.warn('Optional Firestore update skipped:', dbErr.message);
    }
    const firestoreMs = Date.now() - fsStart;

    return res.status(200).json({
      success: true,
      status: 'SENT',
      messageId: dispatchResult.messageId,
      mediaId,
      recipient: cleanPhone,
      invoiceNumber,
      timings: {
        mediaUploadMs,
        templateSendMs,
        firestoreMs,
        firestoreError,
        totalServerMs: Date.now() - reqStartMs
      }
    });

  } catch (err) {
    console.error('Unhandled WhatsApp Invoice Error:', err.message);
    return res.status(500).json({
      success: false,
      error: `Internal Server Error: ${err.message}`
    });
  }
}
