# Infrastructure Design Specification (Zero-Cost Architecture)
## Project: Money History — 100% Cloud Free Tier (฿0 / month)

---

## 1. Deployment Topology

สถาปัตยกรรมทั้งหมดออกแบบให้ใช้บริการ **Cloud Free Tier 100%** โดยไม่ต้องผูกบัตรเครดิต (No Credit Card Required) และเข้าใช้งานได้จากทุกที่ผ่าน 4G/5G ตลอด 24 ชั่วโมง

```mermaid
flowchart LR
    subgraph Devices["User Devices (Anywhere via 4G/5G/Wi-Fi)"]
        iPhone["iPhone<br/>Safari PWA + iOS Shortcut"]
        Android["Android<br/>Chrome PWA + Companion APK"]
        PC["Desktop / Laptop<br/>Web Browser"]
    end

    subgraph Edge["Vercel Hobby (Free - Singapore sin1)"]
        NextApp["Next.js 15 Full-Stack App<br/>PWA UI + REST API + VAPID Push"]
    end

    subgraph DB["Neon PostgreSQL (Free - AWS Singapore)"]
        NeonPG[("PostgreSQL 16<br/>0.5 GB Storage<br/>Auto-scale to 0")]
    end

    subgraph Compute["Hugging Face Spaces (Free CPU Basic)"]
        HF["Docker Container<br/>2 vCPU / 16 GB RAM<br/>FastAPI + OpenThai 2.2 ONNX"]
    end

    subgraph DevOps["GitHub (Free Repo & Actions)"]
        GHA_Cron["GitHub Actions Cron<br/>08:00 & 20:30 ICT"]
        GHA_Build["GitHub Actions CI/CD<br/>Android APK Build & OCR Sync"]
    end

    iPhone -->|"HTTPS"| NextApp
    Android -->|"HTTPS"| NextApp
    PC -->|"HTTPS"| NextApp

    NextApp -->|"TLS Pooled SQL"| NeonPG
    NextApp -->|"HTTPS + X-OCR-Secret"| HF
    GHA_Cron -->|"POST /api/cron/daily<br/>+ Keep-Warm /health"| NextApp
    GHA_Cron -->|"GET /health"| HF
    GHA_Build -.->|"Push Docker"| HF
    GHA_Build -.->|"Release .apk"| Android
```

---

## 2. Service Stack & Cost Verification (฿0 / month)

| Component | Provider & Plan | Free Tier Specs | Expected Usage (2 คน) | Safety Margin | Monthly Cost |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **Web PWA + REST API** | **Vercel (Hobby)** | 100 GB Bandwidth, 100k+ Serverless Invocations, HTTPS + Auto-SSL, Region `sin1` (Singapore) | ~0.5 GB Bandwidth, ~3,000 Requests/month | **> 98% เหลือ** | **฿0** |
| **Database** | **Neon (Free)** | 0.5 GB Storage, 100 CU-hours/month, Auto-suspend, Region `ap-southeast-1` (Singapore) | ~2–5 MB/ปี, ~15–25 CU-hours/month | **> 75% เหลือ** | **฿0** |
| **OCR Microservice** | **Hugging Face Spaces (CPU Basic)** | **2 vCPU, 16 GB RAM**, Docker SDK, Sleep หลังไม่มี Traffic 48 ชม. | RAM จริง ~450–600 MB, ~150–300 สลิป/เดือน | **> 95% เหลือ** | **฿0** |
| **Push Notifications** | **Web Push (VAPID)** | ยิงตรงถึง Apple APNs / Google FCM ผ่านมาตรฐาน W3C Web Push ไม่จำกัดจำนวน | ~100–300 ข้อความ/เดือน | **ไม่จำกัด** | **฿0** |
| **Cron & APK Build** | **GitHub Actions** | 2,000 นาที/เดือน (Private Repo) | Cron ~5 นาที/เดือน + APK Build ~5 นาที/ครั้ง | **> 99% เหลือ** | **฿0** |
| **Domain (Optional)** | `*.vercel.app` | ฟรีพร้อม HTTPS (รองรับ PWA + Web Push สมบูรณ์) | 1 Subdomain | — | **฿0** |
| **TOTAL** | | | | | **฿0 / เดือน** |

### ทำไมเลือกชุดนี้แทนตัวเลือกอื่น?
1. **ทำไมเลือก Neon แทน Supabase Free Tier?**
   - Supabase Free Tier จะ **Pause โปรเจกต์ถาวร** หากไม่มีการใช้งานเกิน 7 วัน (ต้องเข้าไปกด Unpause เอง) ส่วน **Neon** ใช้ Auto-suspend ที่ตื่นเองอัตโนมัติใน ~300ms ทันทีที่มี Request เข้ามา และมี Region Singapore ใกล้ไทยมาก
2. **ทำไมเลือก Hugging Face Spaces แทน Render Free Tier สำหรับ OCR?**
   - Render Free Tier ให้ RAM แค่ **512 MB** (ซึ่งปริ่มมากสำหรับ Python + OpenCV + ONNX Runtime) และหลับภายใน **15 นาที** ส่วน **Hugging Face Spaces CPU Basic** ให้ **16 GB RAM + 2 vCPU ฟรี** และหลับก็ต่อเมื่อไม่มี Traffic นานถึง **48 ชั่วโมง**!
3. **ทำไมไม่เก็บภาพสลิปบน S3/R2/Cloudinary?**
   - เพราะผู้ใช้เลือก **ลบรูปสลิปทันทีหลัง OCR เสร็จ** จึงไม่จำเป็นต้องใช้ Object Storage เลย ตัดจุดเสี่ยงค่าใช้จ่ายแฝงและเพิ่มความเป็นส่วนตัว 100%

---

## 3. Handling Cold Starts & Reliability (Free Tier Engineering)

แม้ใช้ Free Tier ทั้งหมด เราออกแบบกลไกป้องกันอาการช้า/ล่มไว้ล่วงหน้า:

1. **ป้องกัน HF Spaces หลับ (48-Hour Sleep Mitigation):**
   - งาน GitHub Actions Cron ประจำวัน (รันวันละ 2 รอบ เวลา `08:00` และ `20:30` น. ICT) จะยิง `GET /health` ไปที่ OCR Service ด้วย → ทำให้ Space ตื่นพร้อมใช้งานตลอดเวลา (ห่างกันไม่เกิน 12.5 ชม. ไม่เคยแตะ 48 ชม.)
   - กรณี Space เพิ่งถูก Restart จากฝั่ง HF: Next.js API จะตั้ง Timeout 45 วินาที + Auto-retry 1 ครั้ง และบน UI แสดงสถานะ `"กำลังปลุกระบบ OCR สักครู่..."` อย่างชัดเจน
2. **Vercel Serverless Function Timeout Mitigation:**
   - Vercel Hobby จำกัด Timeout ต่อ Request ที่ 10–60 วินาที (รองรับ `maxDuration = 60` บน App Router)
   - สำหรับ **Batch Upload (เช่น 10–20 สลิปพร้อมกัน):** Frontend จะยิงเข้า `/api/slips/ingest` **ทีละ 2 รูปแบบ Parallel Queue** แทนการยัด 20 รูปใน Request เดียว ทำให้:
     - ไม่มีวันติด Timeout ของ Vercel หรือ Payload Limit (4.5 MB/Request)
     - UI แสดง Progress bar แบบ Real-time (`อ่านแล้ว 7/12 ใบ...`)
     - Frontend บีบอัดภาพก่อนอัปโหลด (Canvas Resize max width 1280px, JPEG 0.85 → ขนาดเหลือ ~150 KB/รูป) ประหยัดเน็ตมือถือและไวขึ้น 5 เท่า
3. **Neon Connection Pooling:**
   - ใช้ `@neondatabase/serverless` (HTTP/WebSocket driver) คู่กับ Drizzle ORM เพื่อให้ทำงานกับ Serverless Function ของ Vercel ได้โดยไม่เกิดปัญหา Connection Exhaustion

---

## 4. Regional & Latency Optimization

- **Vercel Function Region:** กำหนด `preferredRegion = 'sin1'` (Singapore) ใน Route Handlers เพื่อให้ใกล้ผู้ใช้งานในไทย (~35–50ms) และอยู่ติดกับ Database
- **Neon Database Region:** เลือก `AWS Asia Pacific (Singapore) ap-southeast-1` เพื่อให้ Latency ระหว่าง Vercel ↔ Neon ต่ำสุด (< 10ms)

---

## 5. Security & Secrets Management

| Secret / Env Var | Where Stored | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | Vercel Env (Encrypted) | Neon PostgreSQL Connection String (`?sslmode=require`) |
| `JWT_SECRET` | Vercel Env (Encrypted) | 256-bit Secret สำหรับ Sign Session Cookie |
| `OCR_SERVICE_URL` | Vercel Env | URL ของ Hugging Face Space Docker API |
| `OCR_API_SECRET` | Vercel Env + HF Space Secret | Shared 256-bit Key ตรวจใน Header `X-OCR-Secret` ป้องกันคนนอกยิง OCR |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Vercel Env (Encrypted) | คู่กุญแจสำหรับส่ง PWA Web Push Notifications |
| `CRON_SECRET` | Vercel Env + GitHub Actions Secret | ป้องกันไม่ให้คนนอกเรียก `/api/cron/daily` |
| `SEED_BOGIE_PASSWORD` / `SEED_KWANG_PASSWORD` | Local / One-time Seed Script | ตั้งรหัสผ่านเริ่มต้นของทั้ง 2 คน (เปลี่ยนได้เองในแอปภายหลัง) |

---

## 6. CI/CD & Repository Structure (Monorepo)

จัดเก็บทุกอย่างใน GitHub Private Repository เดียว (Monorepo) เพื่อให้พัฒนาและ Deploy ครบจบในที่เดียว:

```text
money-history/
├── docs/                       # BRD, System Design, Infra Design, Implementation Plan
├── apps/
│   ├── web/                    # Next.js 15 PWA + REST API + Drizzle Schema
│   └── android-sync/           # Kotlin Android Companion App (Auto-Scan Slip Folders)
├── services/
│   └── ocr/                    # Python FastAPI + OpenThai 2.2 OCR Text + QR Decoder + Dockerfile
├── shortcuts/
│   └── ios-shortcut-guide.md   # คู่มือติดตั้ง iOS Shortcut (Share Sheet + Automation)
├── .github/
│   └── workflows/
│       ├── cron-daily.yml      # Daily 08:00 & 20:30 ICT alerts + OCR keep-warm
│       ├── deploy-ocr-hf.yml   # Sync services/ocr -> Hugging Face Space automatically
│       └── build-android.yml   # Build signed/release Android .apk on tag/dispatch
└── docker-compose.yml          # Local Dev Stack (PostgreSQL 16 + FastAPI OCR Service)
```

### Automated Deployment Flow
1. **Web App (`apps/web`):** เชื่อม GitHub เข้ากับ **Vercel** → Push ขึ้น `main` ปุ๊บ Build & Deploy อัตโนมัติ (Root Directory = `apps/web`)
2. **OCR Service (`services/ocr`):** GitHub Actions (`deploy-ocr-hf.yml`) Push โค้ดใน `services/ocr` ขึ้น Hugging Face Spaces อัตโนมัติเมื่อมีการแก้ไขโฟลเดอร์นี้
3. **Android Companion (`apps/android-sync`):** GitHub Actions (`build-android.yml`) Compile โปรเจกต์ Kotlin ด้วย Gradle และแนบไฟล์ `money-history-sync.apk` ไว้ใน GitHub Releases / Artifacts ให้ดาวน์โหลดลงมือถือ Android ได้ทันทีโดยไม่ต้องเปิด Android Studio
4. **Database Migrations:** รัน `drizzle-kit migrate` ผ่าน CLI ก่อน Deploy Schema ใหม่

---

## 7. Local Development Environment

ระหว่างการพัฒนาและทดสอบบนเครื่อง Windows (`c:\Projects\money-history`):
- **Database:** รัน PostgreSQL 16 ผ่าน Docker (`docker-compose.yml`) หรือต่อตรง Neon Dev Branch (ฟรี)
- **OCR Service:** รัน FastAPI + OpenThai 2.2 OCR Text ในเครื่องผ่าน Python `venv` หรือ Docker Container (`http://localhost:8000`) เพื่อทดสอบกับสลิป SCB / กสิกร / Dime จริงก่อนขึ้น Cloud
- **Web App:** รัน `npm run dev` (`http://localhost:3000`)

---

## 8. Backup & Disaster Recovery (Zero Vendor Lock-in)

1. **Automated & Manual CSV Backup:** ผู้ใช้กด Export CSV ได้จากหน้า Settings ทุกเมื่อ (ข้อมูลธุรกรรม + ประวัติออม Dime)
2. **Database Point-in-Time Restore:** Neon Free Tier เก็บ History ย้อนหลัง 24 ชั่วโมง สามารถกู้คืนข้อมูลก่อนหน้าหากเผลอลบผิดได้
3. **Portable Stack:** เนื่องจากใช้มาตรฐาน PostgreSQL + Next.js + Docker FastAPI หากวันหน้าอยากย้ายไปรันบน Mini PC ที่บ้านหรือ VPS ส่วนตัว สามารถย้ายทั้งระบบด้วย `docker-compose up` ได้ภายใน 10 นาทีโดยไม่ผูกติด Vendor ใดๆ
