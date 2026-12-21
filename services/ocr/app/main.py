from __future__ import annotations

import os
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, UploadFile

from .qr_decoder import decode_slip_miniqr
from .slip_parser import parse_slip_ocr

MODEL_DIR = Path(
    os.environ.get(
        "MODEL_DIR",
        str(Path(__file__).resolve().parent.parent / "models" / "OpenThai2.2-OCR-Text"),
    )
)
OCR_API_SECRET = os.environ.get("OCR_API_SECRET", "dev-ocr-shared-secret")
MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB

_ocr_engine = None


def _load_engine():
    global _ocr_engine
    if _ocr_engine is not None:
        return _ocr_engine

    if not MODEL_DIR.exists():
        from huggingface_hub import snapshot_download

        snapshot_download(
            "iapp/OpenThai2.2-OCR-Text-20261127",
            local_dir=str(MODEL_DIR),
            ignore_patterns=["pytorch/*"],
        )

    model_str = str(MODEL_DIR)
    if model_str not in sys.path:
        sys.path.insert(0, model_str)

    from runtime.line_engine import LineOCR  # type: ignore

    _ocr_engine = LineOCR(model_str, threads=1)
    return _ocr_engine


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _load_engine()
    yield


app = FastAPI(
    title="Money History — OpenThai 2.2 OCR Service",
    version="1.0.0",
    lifespan=lifespan,
)


@app.api_route("/health", methods=["GET", "HEAD"])
def health():
    return {
        "status": "ok",
        "model": "OpenThai2.2-OCR-Text",
        "ready": _ocr_engine is not None,
    }


@app.post("/ocr/parse")
async def parse_slip_endpoint(
    file: UploadFile = File(...),
    x_ocr_secret: str | None = Header(default=None, alias="X-OCR-Secret"),
):
    if OCR_API_SECRET and x_ocr_secret != OCR_API_SECRET:
        raise HTTPException(status_code=401, detail="Invalid OCR API secret")

    # Read strictly into RAM — never written to disk!
    image_bytes = await file.read()
    try:
        if not image_bytes:
            raise HTTPException(status_code=400, detail="Empty file")
        if len(image_bytes) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Image exceeds 10 MB limit")

        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None:
            raise HTTPException(status_code=400, detail="Invalid or unsupported image")

        t0 = time.perf_counter()
        engine = _load_engine()

        # 1. Decode BOT MiniQR in memory (100% exact Ref ID + Sending Bank Code)
        qr_res = decode_slip_miniqr(bgr)

        # 2. Run OpenThai 2.2 OCR directly on BGR ndarray in memory
        ocr_res = engine.read(bgr)

        # 3. Parse bank slip fields (with targeted ROI crop fallback for SCB/KBank amount)
        parsed = parse_slip_ocr(
            ocr_result=ocr_res,
            qr=qr_res,
            bgr_image=bgr,
            ocr_fn=engine.read,
            filename=file.filename,
        )
        elapsed_ms = int((time.perf_counter() - t0) * 1000)

        return {
            "ok": True,
            "elapsed_ms": elapsed_ms,
            "qr_found": qr_res is not None,
            "parsed": parsed.to_dict(),
        }
    finally:
        # Explicitly drop references to image buffers immediately
        del image_bytes
