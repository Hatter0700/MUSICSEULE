"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type CoverCropperProps = {
  file: File;
  onCancel: () => void;
  onConfirm: (file: File) => void;
};

const VIEWPORT_SIZE = 280;
const OUTPUT_SIZE = 1200;
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

type ImageSize = {
  width: number;
  height: number;
};

type Offset = {
  x: number;
  y: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getBaseDisplaySize(imageSize: ImageSize) {
  const ratio = imageSize.width / imageSize.height;

  if (ratio >= 1) {
    return {
      width: VIEWPORT_SIZE * ratio,
      height: VIEWPORT_SIZE,
      scale: VIEWPORT_SIZE / imageSize.height,
    };
  }

  return {
    width: VIEWPORT_SIZE,
    height: VIEWPORT_SIZE / ratio,
    scale: VIEWPORT_SIZE / imageSize.width,
  };
}

function getClampedOffset(offset: Offset, imageSize: ImageSize | null, zoom: number) {
  if (!imageSize) {
    return offset;
  }

  const base = getBaseDisplaySize(imageSize);
  const maxX = Math.max((base.width * zoom - VIEWPORT_SIZE) / 2, 0);
  const maxY = Math.max((base.height * zoom - VIEWPORT_SIZE) / 2, 0);

  return {
    x: clamp(offset.x, -maxX, maxX),
    y: clamp(offset.y, -maxY, maxY),
  };
}

function createCroppedCover(file: File, imageSize: ImageSize, offset: Offset, zoom: number) {
  return new Promise<File>((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);

      const base = getBaseDisplaySize(imageSize);
      const displayScale = base.scale * zoom;
      const sourceSize = VIEWPORT_SIZE / displayScale;
      const sourceX = (imageSize.width - sourceSize) / 2 - offset.x / displayScale;
      const sourceY = (imageSize.height - sourceSize) / 2 - offset.y / displayScale;

      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;

      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("浏览器暂时无法处理封面裁剪。"));
        return;
      }

      context.fillStyle = "#f6f7f2";
      context.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceSize,
        sourceSize,
        0,
        0,
        OUTPUT_SIZE,
        OUTPUT_SIZE
      );

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("封面裁剪失败，请重新选择图片。"));
            return;
          }

          const baseName = file.name.replace(/\.[^.]+$/, "") || "cover";
          resolve(new File([blob], `${baseName}-square.jpg`, { type: "image/jpeg" }));
        },
        "image/jpeg",
        0.9
      );
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("封面图片读取失败，请重新选择图片。"));
    };

    image.src = objectUrl;
  });
}

export function CoverCropper({ file, onCancel, onConfirm }: CoverCropperProps) {
  const [preview, setPreview] = useState<{ file: File; url: string; size: ImageSize } | null>(null);
  const objectUrl = preview?.file === file ? preview.url : "";
  const imageSize = preview?.file === file ? preview.size : null;
  const [offset, setOffset] = useState<Offset>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [message, setMessage] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; offset: Offset } | null>(null);

  useEffect(() => {
    const nextObjectUrl = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      setPreview({ file, url: nextObjectUrl, size: { width: image.naturalWidth, height: image.naturalHeight } });
      setOffset({ x: 0, y: 0 });
      setZoom(1);
      setMessage("");
    };

    image.onerror = () => {
      setMessage("封面图片读取失败，请重新选择图片。");
    };

    image.src = nextObjectUrl;

    return () => {
      image.onload = null;
      image.onerror = null;
      URL.revokeObjectURL(nextObjectUrl);
    };
  }, [file]);

  const baseDisplaySize = useMemo(() => {
    return imageSize ? getBaseDisplaySize(imageSize) : null;
  }, [imageSize]);

  const handleZoomChange = (nextZoom: number) => {
    const normalizedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
    setZoom(normalizedZoom);
    setOffset((current) => getClampedOffset(current, imageSize, normalizedZoom));
  };

  const handleConfirm = async () => {
    if (!imageSize) {
      setMessage("封面还在读取中，请稍等。");
      return;
    }

    setIsProcessing(true);
    setMessage("");

    try {
      const croppedFile = await createCroppedCover(file, imageSize, offset, zoom);
      onConfirm(croppedFile);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "封面裁剪失败，请重新选择图片。");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="cropper-card">
      <div className="cropper-head">
        <div>
          <span>封面裁剪</span>
          <p>拖动图片调整构图，最终会生成正方形封面。</p>
        </div>
        <button type="button" onClick={onCancel} className="cropper-text-button">
          重新选择
        </button>
      </div>

      <div
        className="cropper-stage"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            offset,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const nextOffset = {
            x: drag.offset.x + event.clientX - drag.startX,
            y: drag.offset.y + event.clientY - drag.startY,
          };

          setOffset(getClampedOffset(nextOffset, imageSize, zoom));
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <div className="cropper-mask" />
        {objectUrl && baseDisplaySize ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={objectUrl}
            alt="待裁剪封面"
            draggable={false}
            className="cropper-image"
            style={{
              width: `${baseDisplaySize.width}px`,
              height: `${baseDisplaySize.height}px`,
              transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${zoom})`,
            }}
          />
        ) : (
          <span className="cropper-loading">正在读取封面...</span>
        )}
      </div>

      <label className="cropper-slider">
        <span>缩放</span>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step="0.01"
          value={zoom}
          onChange={(event) => handleZoomChange(Number(event.target.value))}
        />
      </label>

      {message && <p className="cropper-message">{message}</p>}

      <div className="cropper-actions">
        <button type="button" onClick={handleConfirm} disabled={isProcessing || !imageSize} className="cropper-confirm">
          {isProcessing ? "处理中..." : "确认裁剪"}
        </button>
      </div>

      <style jsx>{`
        .cropper-card {
          display: grid;
          gap: 14px;
          margin-top: 12px;
          padding: 14px;
          border: 1px solid rgba(255, 255, 255, 0.16);
          border-radius: 18px;
          background: rgba(5, 8, 10, 0.68);
          color: #f6fff7;
        }

        .cropper-head {
          display: flex;
          justify-content: space-between;
          gap: 12px;
          align-items: flex-start;
        }

        .cropper-head span {
          display: block;
          font-size: 14px;
          font-weight: 800;
        }

        .cropper-head p,
        .cropper-message {
          margin: 4px 0 0;
          color: rgba(246, 255, 247, 0.58);
          font-size: 13px;
          line-height: 1.6;
        }

        .cropper-text-button {
          border: 0;
          background: transparent;
          color: #52e3ff;
          cursor: pointer;
          font-weight: 700;
          white-space: nowrap;
        }

        .cropper-stage {
          position: relative;
          overflow: hidden;
          width: ${VIEWPORT_SIZE}px;
          height: ${VIEWPORT_SIZE}px;
          max-width: 100%;
          margin: 0 auto;
          border-radius: 14px;
          background: #06090b;
          touch-action: none;
          cursor: grab;
        }

        .cropper-stage:active {
          cursor: grabbing;
        }

        .cropper-mask {
          position: absolute;
          inset: 0;
          z-index: 2;
          pointer-events: none;
          border: 1px solid rgba(183, 255, 74, 0.72);
          box-shadow:
            inset 0 0 0 1px rgba(0, 0, 0, 0.48),
            0 0 34px rgba(183, 255, 74, 0.16);
        }

        .cropper-mask::before,
        .cropper-mask::after {
          content: "";
          position: absolute;
          inset: 33.333% 0 auto;
          height: 1px;
          background: rgba(255, 255, 255, 0.22);
        }

        .cropper-mask::after {
          inset: 66.666% 0 auto;
        }

        .cropper-image {
          position: absolute;
          top: 50%;
          left: 50%;
          max-width: none;
          object-fit: fill;
          user-select: none;
          will-change: transform;
        }

        .cropper-loading {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          color: rgba(246, 255, 247, 0.56);
          font-size: 13px;
        }

        .cropper-slider {
          display: grid;
          gap: 8px;
          color: rgba(246, 255, 247, 0.68);
          font-size: 13px;
          font-weight: 700;
        }

        .cropper-slider input {
          width: 100%;
          accent-color: #b7ff4a;
        }

        .cropper-actions {
          display: flex;
          justify-content: flex-end;
        }

        .cropper-confirm {
          min-height: 42px;
          padding: 0 18px;
          border: 0;
          border-radius: 12px;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          color: #06100b;
          cursor: pointer;
          font-weight: 850;
        }

        .cropper-confirm:disabled {
          cursor: wait;
          opacity: 0.64;
        }
      `}</style>
    </div>
  );
}
