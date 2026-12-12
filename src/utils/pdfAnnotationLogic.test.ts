import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { PDFDocument } from 'pdf-lib';
import { normalizeStrokePoints, denormalizeStrokePoints, DraftStorageManager } from './draftStorage';
import { PdfFlattenService } from '../services/pdfFlattenService';
import { AnnotationDraft, AnnotationStroke } from '../types/annotation';

test('1. Coordinate normalization and denormalization accurately preserves ratios', () => {
  const points = [
    { x: 100, y: 200, pressure: 0.5 },
    { x: 300, y: 400, pressure: 0.8 },
  ];
  const pageWidth = 600;
  const pageHeight = 800;

  const normalized = normalizeStrokePoints(points, pageWidth, pageHeight);
  assert.equal(normalized[0].xRatio, 100 / 600);
  assert.equal(normalized[0].yRatio, 200 / 800);
  assert.equal(normalized[1].xRatio, 300 / 600);
  assert.equal(normalized[1].yRatio, 400 / 800);

  // Denormalize on a scaled canvas (e.g. Zoom 150% -> 900x1200)
  const scaledWidth = 900;
  const scaledHeight = 1200;
  const denormalized = denormalizeStrokePoints(normalized, scaledWidth, scaledHeight);

  assert.equal(Math.round(denormalized[0].x), 150);
  assert.equal(Math.round(denormalized[0].y), 300);
  assert.equal(Math.round(denormalized[1].x), 450);
  assert.equal(Math.round(denormalized[1].y), 600);
});

test('2. Approval guard strictly blocks approval when sync is pending or local-only', () => {
  const draft: AnnotationDraft = {
    transactionId: 'inb-test-1',
    version: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'معالي النائب العام',
    strokes: [],
    syncStatus: 'local_only',
  };

  // Blocked because local_only
  const check1 = DraftStorageManager.canApproveDraft(draft, false);
  assert.equal(check1.canApprove, false);
  assert.match(check1.reason || '', /محفوظة محلياً فقط/);

  // Blocked because sync is in progress
  const check2 = DraftStorageManager.canApproveDraft({ ...draft, syncStatus: 'syncing' }, false);
  assert.equal(check2.canApprove, false);

  const check3 = DraftStorageManager.canApproveDraft({ ...draft, syncStatus: 'synced_server' }, true);
  assert.equal(check3.canApprove, false);

  // Allowed only when confirmed synced on server and not dirty
  const check4 = DraftStorageManager.canApproveDraft({ ...draft, syncStatus: 'synced_server' }, false);
  assert.equal(check4.canApprove, true);
});

test('3. Generates new independent PDF with valid structure, leaves original untouched', async () => {
  // Create a minimal valid original PDF
  const samplePdf = await PDFDocument.create();
  const page1 = samplePdf.addPage([595, 842]); // A4
  page1.drawText('Official Judicial Document - Inbound Baseline Test');
  const originalBytes = await samplePdf.save();
  const originalSha = crypto.createHash('sha256').update(originalBytes).digest('hex');

  // Define sample stroke
  const stroke: AnnotationStroke = {
    id: 'stroke-1',
    pageNumber: 1,
    color: '#58141E',
    lineWidth: 3,
    points: [{ x: 50, y: 50 }, { x: 200, y: 150 }],
    normalizedPoints: [
      { xRatio: 50 / 595, yRatio: 50 / 842 },
      { xRatio: 200 / 595, yRatio: 150 / 842 },
    ],
    tool: 'pen',
    createdAt: Date.now(),
  };

  const result = await PdfFlattenService.flattenAndSign(originalBytes, [stroke], {
    inboundNumber: 'و-2026-999',
    directedBy: 'سعادة المستشار د. ناصر بن صالح المعمري',
    directiveDate: '2026-11-03 14:00',
    actionRequired: 'إجراء قضائي عاجل',
    decisionType: 'approved',
  });

  // Verify resulting bytes
  assert.ok(result.signedPdfBytes.length > 0);
  assert.equal(result.pageCount, 1);
  assert.ok(result.sha256.length === 64);

  // Verify magic bytes of output
  const header = Buffer.from(result.signedPdfBytes.slice(0, 5)).toString('ascii');
  assert.equal(header, '%PDF-');

  // Verify original bytes were NOT altered
  const verifyOriginalSha = crypto.createHash('sha256').update(originalBytes).digest('hex');
  assert.equal(verifyOriginalSha, originalSha, 'Original PDF bytes must remain completely unchanged');

  // Verify signed PDF has a different, unique SHA-256
  assert.notEqual(result.sha256, originalSha, 'Signed PDF must have an independent SHA-256');
});

test('4. Handles multi-page documents and varied page dimensions', async () => {
  const multiPdf = await PDFDocument.create();
  multiPdf.addPage([595, 842]); // Page 1: Portrait A4
  multiPdf.addPage([842, 595]); // Page 2: Landscape A4
  const multiBytes = await multiPdf.save();

  const strokes: AnnotationStroke[] = [
    {
      id: 's-p1',
      pageNumber: 1,
      color: '#004488',
      lineWidth: 2,
      points: [{ x: 10, y: 10 }, { x: 50, y: 50 }],
      normalizedPoints: [{ xRatio: 0.1, yRatio: 0.1 }, { xRatio: 0.3, yRatio: 0.3 }],
      tool: 'pen',
      createdAt: Date.now(),
    },
    {
      id: 's-p2',
      pageNumber: 2,
      color: '#58141E',
      lineWidth: 4,
      points: [{ x: 20, y: 20 }, { x: 80, y: 80 }],
      normalizedPoints: [{ xRatio: 0.2, yRatio: 0.2 }, { xRatio: 0.6, yRatio: 0.6 }],
      tool: 'pen',
      createdAt: Date.now(),
    },
  ];

  const result = await PdfFlattenService.flattenAndSign(multiBytes, strokes, {
    inboundNumber: 'و-2026-1000',
    directedBy: 'معالي النائب العام',
    directiveDate: '2026-11-03 15:00',
  });

  assert.equal(result.pageCount, 2);
  assert.ok(result.signedPdfBytes.length > multiBytes.length);
});
