FROM python:3.11-slim

WORKDIR /app

# System libs required by OpenCV headless
RUN apt-get update && apt-get install -y --no-install-recommends \
    libglib2.0-0 \
    libgomp1 \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download OpenThai 2.2 OCR Text (~8MB ONNX) at build time for fast cold start
RUN python -c "from huggingface_hub import snapshot_download; snapshot_download('iapp/OpenThai2.2-OCR-Text-20261127', local_dir='/app/models/OpenThai2.2-OCR-Text', ignore_patterns=['pytorch/*'])"

COPY app ./app

ENV MODEL_DIR=/app/models/OpenThai2.2-OCR-Text
ENV PORT=8000

EXPOSE 8000

# Honor dynamic $PORT (Render sets PORT=10000, local uses 8000)
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1"]
