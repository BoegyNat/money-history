---
title: Money History OpenThai OCR
emoji: 🧾
colorFrom: green
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# Money History — OpenThai 2.2 OCR Service

FastAPI microservice running **OpenThai 2.2 OCR Text (`iapp/OpenThai2.2-OCR-Text-20261127`)** + Thai Bank BOT MiniQR decoder on CPU (2 vCPU, 16 GB RAM Free Tier).

- **Privacy:** Images are processed strictly in RAM and discarded immediately after OCR completes.
- **Security:** `POST /ocr/parse` requires the `X-OCR-Secret` header matching the `OCR_API_SECRET` Space secret.
- **Health check:** `GET /health`
