import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  AnnotationStroke,
  InputInteractionMode,
  Point,
} from '../../types/annotation';
import { normalizeStrokePoints, denormalizeStrokePoints } from '../../utils/draftStorage';

interface StylusAnnotationCanvasProps {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  scale: number;
  strokes: AnnotationStroke[];
  onStrokesChange: (updatedStrokes: AnnotationStroke[]) => void;
  activeColor: string;
  activeLineWidth: number;
  activeTool: 'pen' | 'highlighter' | 'eraser';
  interactionMode: InputInteractionMode;
  isReadOnly?: boolean;
}

export const StylusAnnotationCanvas: React.FC<StylusAnnotationCanvasProps> = ({
  pageNumber,
  pageWidth,
  pageHeight,
  scale,
  strokes,
  onStrokesChange,
  activeColor,
  activeLineWidth,
  activeTool,
  interactionMode,
  isReadOnly = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const currentPointsRef = useRef<Point[]>([]);
  const lastPenTimeRef = useRef<number>(0);

  // Redraw all strokes for the current page onto the canvas
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const pageStrokes = strokes.filter((s) => s.pageNumber === pageNumber);

    for (const stroke of pageStrokes) {
      if (!stroke.normalizedPoints || stroke.normalizedPoints.length < 2) continue;

      const pts = denormalizeStrokePoints(stroke.normalizedPoints, canvas.width, canvas.height);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);

      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }

      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.lineWidth * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (stroke.tool === 'highlighter') {
        ctx.globalAlpha = 0.35;
      } else {
        ctx.globalAlpha = 1.0;
      }

      ctx.stroke();
      ctx.restore();
    }
  }, [strokes, pageNumber, scale]);

  // Keep canvas buffer size synced with page dimensions * scale
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const targetWidth = Math.round(pageWidth * scale);
    const targetHeight = Math.round(pageHeight * scale);

    if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;
    }

    redrawCanvas();
  }, [pageWidth, pageHeight, scale, redrawCanvas]);

  // Handle pointer down with comprehensive Palm Rejection
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isReadOnly || interactionMode === 'pan_zoom') return;

    const now = Date.now();
    const isPen = e.pointerType === 'pen';
    const isTouch = e.pointerType === 'touch';

    // 1. Palm Rejection Rule A: Stylus Mode isolates accidental touch/palm while allowing Stylus Pen & Mouse
    if (interactionMode === 'stylus_only' && isTouch) {
      return;
    }

    // 2. Palm Rejection Rule B: Adaptive Stylus Lock-in
    // If a pen was recently used (< 1500ms ago), ignore all touch events (palm resting on glass)
    if (isTouch && now - lastPenTimeRef.current < 1500) {
      return;
    }

    // 3. Palm Rejection Rule C: Geometry Contact Size Filter
    // Accidental wrist / palm touch has a large contact geometry (width > 22 or height > 22)
    if (isTouch && (e.width > 22 || e.height > 22)) {
      return;
    }

    // Ignore secondary pointers while a primary stroke is already active
    if (isDrawingRef.current && activePointerIdRef.current !== null && activePointerIdRef.current !== e.pointerId) {
      return;
    }

    if (isPen) {
      lastPenTimeRef.current = now;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    isDrawingRef.current = true;
    activePointerIdRef.current = e.pointerId;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    currentPointsRef.current = [{
      x,
      y,
      pressure: e.pressure > 0 ? e.pressure : 0.5,
      time: now,
    }];

    // Eraser Tool immediate point check
    if (activeTool === 'eraser') {
      eraseNearPoint(x, y);
    }
  };

  const eraseNearPoint = (x: number, y: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const threshold = 18 * scale;
    const remaining = strokes.filter((stroke) => {
      if (stroke.pageNumber !== pageNumber) return true;
      const pts = denormalizeStrokePoints(stroke.normalizedPoints, canvas.width, canvas.height);
      const isHit = pts.some((p) => Math.hypot(p.x - x, p.y - y) <= threshold);
      return !isHit;
    });

    if (remaining.length !== strokes.length) {
      onStrokesChange(remaining);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isReadOnly || interactionMode === 'pan_zoom') return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;

    const isPen = e.pointerType === 'pen';
    const isTouch = e.pointerType === 'touch';
    const now = Date.now();

    if (interactionMode === 'stylus_only' && isTouch) return;
    if (isTouch && (now - lastPenTimeRef.current < 1500 || e.width > 22 || e.height > 22)) return;

    if (isPen) lastPenTimeRef.current = now;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (activeTool === 'eraser') {
      eraseNearPoint(x, y);
      return;
    }

    currentPointsRef.current.push({
      x,
      y,
      pressure: e.pressure > 0 ? e.pressure : 0.5,
      time: now,
    });

    // Draw active segment directly onto canvas for sub-16ms latency
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pts = currentPointsRef.current;
    if (pts.length >= 2) {
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = activeColor;
      ctx.lineWidth = activeLineWidth * scale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (activeTool === 'highlighter') {
        ctx.globalAlpha = 0.35;
      } else {
        ctx.globalAlpha = 1.0;
      }

      ctx.stroke();
      ctx.restore();
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    if (activePointerIdRef.current !== null && e.pointerId !== activePointerIdRef.current) return;
    if (interactionMode === 'stylus_only' && e.pointerType === 'touch') return;

    isDrawingRef.current = false;
    activePointerIdRef.current = null;

    const canvas = canvasRef.current;
    if (!canvas) return;

    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (activeTool === 'eraser') {
      currentPointsRef.current = [];
      return;
    }

    const pts = currentPointsRef.current;
    if (pts.length >= 2) {
      const normalized = normalizeStrokePoints(pts, canvas.width, canvas.height);
      const newStroke: AnnotationStroke = {
        id: `str-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        pageNumber,
        color: activeColor,
        lineWidth: activeLineWidth,
        points: pts,
        normalizedPoints: normalized,
        tool: activeTool,
        createdAt: Date.now(),
      };

      onStrokesChange([...strokes, newStroke]);
    }

    currentPointsRef.current = [];
  };

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        touchAction: interactionMode === 'pan_zoom' ? 'pan-x pan-y' : 'none',
        pointerEvents: isReadOnly ? 'none' : 'auto',
      }}
      className={`absolute inset-0 z-10 w-full h-full select-none ${
        interactionMode === 'pan_zoom'
          ? 'cursor-grab'
          : activeTool === 'eraser'
          ? 'cursor-crosshair'
          : 'cursor-crosshair'
      }`}
    />
  );
};
