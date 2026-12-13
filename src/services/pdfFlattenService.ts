import { PDFDocument, rgb, StandardFonts, degrees } from 'pdf-lib';
import crypto from 'crypto';
import { AnnotationStroke } from '../types/annotation';

export interface FlattenOptions {
  inboundNumber: string;
  directedBy: string;
  directiveDate: string;
  directiveText?: string;
  actionRequired?: string;
  decisionType?: 'approved' | 'rejected' | 'referred';
}

/**
 * Parses a hex color string (e.g. #58141E) into pdf-lib RGB values (0.0 to 1.0)
 */
function parseHexToRgb(hex: string): { r: number; g: number; b: number } {
  const cleanHex = hex.replace('#', '');
  if (cleanHex.length === 6) {
    const r = parseInt(cleanHex.substring(0, 2), 16) / 255;
    const g = parseInt(cleanHex.substring(2, 4), 16) / 255;
    const b = parseInt(cleanHex.substring(4, 6), 16) / 255;
    return { r, g, b };
  }
  // Default to judicial burgundy (#58141E)
  return { r: 88 / 255, g: 20 / 255, b: 30 / 255 };
}

/**
 * Service to flatten visual stylus annotations and judicial stamps into a new, independent PDF document.
 * Strictly preserves the original PDF without any modifications to its bytes.
 */
export class PdfFlattenService {
  /**
   * Flattens strokes onto a clone of the original PDF, computes SHA-256,
   * and verifies resulting PDF structural integrity.
   */
  static async flattenAndSign(
    originalPdfBytes: Uint8Array | Buffer,
    strokes: AnnotationStroke[],
    options: FlattenOptions
  ): Promise<{
    signedPdfBytes: Uint8Array;
    sha256: string;
    pageCount: number;
    sizeBytes: number;
  }> {
    // 1. Load original document into pdf-lib memory
    const pdfDoc = await PDFDocument.load(originalPdfBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();
    const pageCount = pages.length;

    if (pageCount === 0) {
      throw new Error('مستند PDF فارغ ولا يحتوي على صفحات صالحة.');
    }

    // Embed standard fonts for metadata and annotation notes
    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    // 2. Render each stroke on its respective page
    for (const stroke of strokes) {
      const pageIndex = stroke.pageNumber - 1;
      if (pageIndex < 0 || pageIndex >= pageCount) continue;

      const page = pages[pageIndex];
      const { width, height } = page.getSize();
      const strokeColor = parseHexToRgb(stroke.color);
      const points = stroke.normalizedPoints;

      if (!points || points.length < 2) continue;

      // In PDF coordinate space, (0, 0) is at Bottom-Left, whereas Web Canvas is at Top-Left.
      // Convert normalized points:
      // pdfX = xRatio * width
      // pdfY = height - (yRatio * height)
      for (let i = 0; i < points.length - 1; i++) {
        const p1 = points[i];
        const p2 = points[i + 1];

        const x1 = p1.xRatio * width;
        const y1 = height - p1.yRatio * height;
        const x2 = p2.xRatio * width;
        const y2 = height - p2.yRatio * height;

        page.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness: Math.max(1, stroke.lineWidth),
          color: rgb(strokeColor.r, strokeColor.g, strokeColor.b),
          opacity: stroke.tool === 'highlighter' ? 0.4 : 1.0,
        });
      }
    }

    // 3. Add official Judicial Verification Stamp on the first page
    const firstPage = pages[0];
    const { width: p1Width, height: p1Height } = firstPage.getSize();

    // Draw a neat footer seal bar at the bottom
    const bannerHeight = 34;
    const bannerY = 8;
    const bannerX = 12;
    const bannerWidth = p1Width - 24;

    firstPage.drawRectangle({
      x: bannerX,
      y: bannerY,
      width: bannerWidth,
      height: bannerHeight,
      color: rgb(245 / 255, 240 / 255, 235 / 255),
      borderColor: rgb(197 / 255, 160 / 255, 89 / 255), // Judicial Gold
      borderWidth: 1,
    });

    const isRejected = options.decisionType === 'rejected';
    const decisionLabel = options.decisionType === 'referred'
      ? '[SIGNED & REFERRED TO DEPARTMENT HEAD]'
      : isRejected
        ? '[REJECTED - REFUSED]'
        : '[JUDICIALLY DIRECTED & APPROVED]';

    // Standard fonts in pdf-lib only support WinAnsi (ASCII/Latin-1).
    // Ensure all drawn strings contain only ASCII characters, while the Arabic handwritten strokes
    // are drawn as vector lines.
    const safeInboundNumber = options.inboundNumber.replace(/[^\x20-\x7E]/g, '').trim() || '2026';
    const safeDate = options.directiveDate.replace(/[^\x20-\x7E]/g, '').trim();

    firstPage.drawText(`PUBLIC PROSECUTION - OFFICIAL JUDICIAL DIRECTIVE ${decisionLabel}`, {
      x: bannerX + 8,
      y: bannerY + 18,
      size: 8,
      font,
      color: isRejected ? rgb(0.7, 0.1, 0.1) : rgb(88 / 255, 20 / 255, 30 / 255),
    });

    firstPage.drawText(
      `Inbound Ref: ${safeInboundNumber} | Verified Time: ${safeDate} | Judicial Baseline: Phase-1-Approved`,
      {
        x: bannerX + 8,
        y: bannerY + 6,
        size: 7,
        font: fontRegular,
        color: rgb(0.25, 0.25, 0.25),
      }
    );

    // 4. Serialize to independent binary bytes
    const signedPdfBytes = await pdfDoc.save();

    // 5. Compute SHA-256 Checksum
    const sha256 = crypto.createHash('sha256').update(signedPdfBytes).digest('hex');

    // 6. Strict integrity check: Ensure output has valid PDF header
    const headerString = Buffer.from(signedPdfBytes.slice(0, 5)).toString('ascii');
    if (!headerString.startsWith('%PDF-')) {
      throw new Error('فشل التحقق من بنية المستند النهائي: ترويسة PDF غير صالحة.');
    }

    // Verify it re-loads without corruption
    await PDFDocument.load(signedPdfBytes);

    return {
      signedPdfBytes,
      sha256,
      pageCount,
      sizeBytes: signedPdfBytes.length,
    };
  }
}
