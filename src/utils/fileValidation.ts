/**
 * fileValidation.ts
 * Rigorous MIME, Magic Bytes, and Structural PDF inspection for judicial document attachments.
 * Prevents disguised files, executable payloads, corrupted PDFs, and fake extensions.
 */
import { PDFDocument } from 'pdf-lib';

export interface FileValidationResult {
  valid: boolean;
  detectedType?: 'pdf' | 'jpeg' | 'png';
  mimeType?: string;
  pageCount?: number;
  error?: string;
}

export const MAX_PDF_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Validates file binary header (Magic Bytes) against declared extension.
 */
export function validateFileContent(
  buffer: Buffer,
  originalFilename: string
): FileValidationResult {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'الملف فارغ لا يحتوي على أي بيانات.' };
  }

  if (buffer.length > MAX_PDF_FILE_SIZE_BYTES) {
    return { valid: false, error: 'حجم الملف يتجاوز الحد الأقصى المسموح به (15 ميجابايت).' };
  }

  const ext = originalFilename.toLowerCase().split('.').pop() || '';

  // Check PDF Magic Bytes: %PDF- (25 50 44 46 2D)
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    if (ext !== 'pdf') {
      return {
        valid: false,
        error: `امتداد الملف (.${ext}) لا يتطابق مع نوع المحتوى الفعلي (PDF).`,
      };
    }
    return { valid: true, detectedType: 'pdf', mimeType: 'application/pdf' };
  }

  // Check PNG Magic Bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    if (ext !== 'png') {
      return {
        valid: false,
        error: `امتداد الملف (.${ext}) لا يتطابق مع نوع المحتوى الفعلي (PNG).`,
      };
    }
    return { valid: true, detectedType: 'png', mimeType: 'image/png' };
  }

  // Check JPEG Magic Bytes: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    if (ext !== 'jpg' && ext !== 'jpeg') {
      return {
        valid: false,
        error: `امتداد الملف (.${ext}) لا يتطابق مع نوع المحتوى الفعلي (JPEG).`,
      };
    }
    return { valid: true, detectedType: 'jpeg', mimeType: 'image/jpeg' };
  }

  if (ext === 'pdf') {
    return {
      valid: false,
      error: 'الملف المرفق يحمل امتداد PDF لكنه ملف غير صالح أو مزيف (Magic Bytes لا تتطابق مع مواصفة PDF الرسمية).',
    };
  }

  if (ext === 'jpg' || ext === 'jpeg' || ext === 'png') {
    return {
      valid: false,
      error: `الملف المرفق لا يحتوي على ترويسة صورة صالحة (${ext.toUpperCase()}).`,
    };
  }

  return {
    valid: false,
    error: 'نوع الملف غير مدعوم. يُشترط إرفاق المستند بصيغة PDF صالحة.',
  };
}

/**
 * Strictly validates that an uploaded file for Inbound Registration is a genuine,
 * readable, non-corrupted PDF document without altering a single byte of the original buffer.
 */
export async function validateOfficialPdfBuffer(
  buffer: Buffer | undefined | null,
  originalFilename: string,
  declaredMimeType?: string
): Promise<FileValidationResult> {
  if (!buffer || buffer.length === 0) {
    return { valid: false, error: 'الملف المرفق فارغ ولا يحتوي على أي بيانات.' };
  }

  if (buffer.length > MAX_PDF_FILE_SIZE_BYTES) {
    return { valid: false, error: 'حجم ملف PDF يتجاوز الحد الأقصى المسموح به (15 ميجابايت).' };
  }

  const trimmedName = (originalFilename || '').trim();
  const ext = trimmedName.toLowerCase().split('.').pop() || '';
  if (ext !== 'pdf') {
    return {
      valid: false,
      error: 'يُشترط إرفاق المستند الأصلي بصيغة PDF فقط (.pdf). الأنواع الأخرى غير مقبولة.',
    };
  }

  if (
    declaredMimeType &&
    declaredMimeType !== 'application/pdf' &&
    declaredMimeType !== 'application/x-pdf' &&
    declaredMimeType !== 'application/octet-stream'
  ) {
    return {
      valid: false,
      error: `نوع المحتوى المعلن (${declaredMimeType}) غير مدعوم. يُقبل ملف PDF فقط.`,
    };
  }

  // 1. Verify %PDF- header magic bytes
  if (
    buffer.length < 32 ||
    buffer[0] !== 0x25 ||
    buffer[1] !== 0x50 ||
    buffer[2] !== 0x44 ||
    buffer[3] !== 0x46 ||
    buffer[4] !== 0x2d
  ) {
    return {
      valid: false,
      error: 'الملف المرفق تالف أو مزيف: ترويسة المستند لا تطابق مواصفة PDF الرسمية (%PDF-).',
    };
  }

  // 2. Verify %%EOF marker exists in tail (last 4 KB)
  const tailSlice = buffer.subarray(Math.max(0, buffer.length - 4096));
  if (!tailSlice.includes(Buffer.from('%%EOF'))) {
    return {
      valid: false,
      error: 'ملف PDF المرفق غير مكتمل أو مقتطع (علامة نهاية المستند %%EOF مفقودة).',
    };
  }

  // 3. Parse PDF structure in read-only mode (does NOT modify original buffer)
  try {
    const parsedPdf = await PDFDocument.load(buffer, {
      ignoreEncryption: true,
      updateMetadata: false,
    });
    const pageCount = parsedPdf.getPageCount();
    if (!pageCount || pageCount < 1) {
      return {
        valid: false,
        error: 'ملف PDF المرفق لا يحتوي على أي صفحات قابلة للقراءة.',
      };
    }

    return {
      valid: true,
      detectedType: 'pdf',
      mimeType: 'application/pdf',
      pageCount,
    };
  } catch {
    return {
      valid: false,
      error: 'فشل فحص سلامة ملف PDF: المستند تالف بنيوياً ولا يمكن فتحه أو معاينته.',
    };
  }
}
