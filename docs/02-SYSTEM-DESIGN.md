# System Design Specification
## Project: Money History — Couple Personal Finance & Auto-Slip Tracker

---

## 1. High-Level Architecture

ระบบออกแบบเป็น **Modular Monolith (Next.js App Router Full-Stack PWA)** ร่วมกับ **Lightweight Python OCR Microservice (OpenThai OCR 2.2 ONNX)** และ **Thin Client Connectors (Android Companion App + iOS Shortcut)** เพื่อให้ดูแลรักษาง่าย ทำงานรวดเร็ว และอยู่ภายใน Free Tier 0 บาทได้ 100%

```mermaid
flowchart TB
    subgraph Clients["Clients (Android + iPhone + Desktop)"]
        PWA["PWA Web App (Next.js)<br/>iOS Safari / Android Chrome / Desktop"]
        AndroidApp["Android Companion App (Kotlin)<br/>Auto-Scan Bank Slip Folders"]
        IOSShortcut["iOS Shortcut<br/>Share Sheet / App Automation"]
    end

    subgraph Core["Core Web & API Layer (Vercel Free)"]
        NextUI["Next.js App Router UI<br/>Dashboard / Inbox / Savings / Budgets"]
        NextAPI["Next.js Route Handlers (REST API)<br/>Auth / Transactions / Slips / Analytics / Cron"]
        WebPush["Web Push Engine (VAPID)<br/>iOS 16.4+ & Android Push"]
    end

    subgraph OCR["OCR Worker (Hugging Face Spaces CPU Basic - Free)"]
        FastAPI["FastAPI OCR Service"]
        QR["QR Code Decoder<br/>(EMVCo Thai Slip Ref ID)"]
        OpenThai["OpenThai 2.2 OCR Text<br/>(ONNX Runtime ~8MB CPU)"]
        Parser["Bank Slip Parser<br/>(SCB / KBank / Dime / Generic)"]
    end

    subgraph Data["Database Layer (Neon PostgreSQL Free)"]
        PG[("PostgreSQL 16<br/>Drizzle ORM")]
    end

    subgraph Scheduler["Cron Scheduler (GitHub Actions Free)"]
        Cron["Daily & Digest Triggers<br/>(08:00 & 20:30 ICT)"]
    end

    PWA -->|"HTTPS + Cookie Auth"| NextUI
    PWA -->|"HTTPS + Cookie Auth"| NextAPI
    AndroidApp -->|"POST /api/slips/ingest<br/>(Bearer API Token)"| NextAPI
    IOSShortcut -->|"POST /api/slips/ingest<br/>(Bearer API Token)"| NextAPI

    NextAPI -->|"SQL (Serverless Pool)"| PG
    NextAPI -->|"POST /ocr/parse<br/>(X-OCR-Secret, Image in RAM)"| FastAPI
    FastAPI --> QR
    FastAPI --> OpenThai
    QR --> Parser
    OpenThai --> Parser
    Parser -->|"JSON Metadata Only<br/>(Image Discarded Immediately)"| NextAPI

    NextAPI --> WebPush
    WebPush -->|"Push Notification"| PWA
    Cron -->|"POST /api/cron/run<br/>(X-Cron-Secret)"| NextAPI
```

---

## 2. Technology Stack

| Layer | Technology | Why This Choice |
| :--- | :--- | :--- |
| **Frontend & PWA** | **Next.js 15 (App Router)** + **TypeScript** + **Tailwind CSS** + **shadcn/ui** | พัฒนาเร็ว รองรับ Mobile-First UI, PWA Manifest + Service Worker (Web Push) และทำ Full-Stack ในโปรเจกต์เดียว |
| **Charts & Visualization** | **Recharts** | ทำงานลื่นบน React/Next.js, Responsive บนจอมือถือ, รองรับ Donut, Stacked Bar, Combo Bar+Line, Area Chart |
| **Backend API** | **Next.js Route Handlers** + **Zod** | Type-safe End-to-End ระหว่าง API กับ Frontend และ Deploy ฟรีบน Vercel โดยไม่ต้องแยก Server API |
| **ORM & Database** | **Drizzle ORM** + **Neon Serverless PostgreSQL** | Lightweight, Cold-start เร็ว (~300ms), ไม่ Pause ถาวรหลัง 7 วันเหมือน Supabase Free Tier |
| **Authentication** | **Custom JWT (jose) + HTTP-only Cookie + bcryptjs** + **Personal API Tokens (SHA-256)** | เรียบง่าย ปลอดภัย ไม่ผูกติด Auth SaaS ที่คิดเงิน และรองรับ Bearer Token สำหรับ Android/iOS Shortcut |
| **OCR Engine** | **Python 3.11 + FastAPI + OpenThai 2.2 OCR Text (ONNX)** + **OpenCV / pyzbar** | โมเดล Apache-2.0 ขนาด ~8 MB รันบน CPU เร็ว ~0.4–0.6 วินาที/สลิป อ่านภาษาไทย + ฟอนต์ไม่มีหัวแม่นยำ |
| **Notifications** | **`web-push` (VAPID)** | ส่ง Push Notification ฟรีไม่จำกัดถึงทั้ง Android Chrome และ iOS Safari Home Screen PWA |
| **Android Companion** | **Kotlin (Android Native) + WorkManager + MediaStore Observer** | เบา กินแบตน้อย อ่านโฟลเดอร์สลิป (`SCB`, `K PLUS`, `Dime`) อัตโนมัติ Build APK ฟรีผ่าน GitHub Actions |
| **iOS Integration** | **Apple Shortcuts (`.shortcut` template / step-by-step recipe)** | 0 บาท ไม่ต้องมี Apple Developer Account ($99/yr) แชร์สลิปหรือ Trigger หลังปิดแอปธนาคารได้ทันที |

---

## 3. Database Schema Design (PostgreSQL)

### 3.1 Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ api_tokens : owns
    users ||--o{ push_subscriptions : subscribes
    users ||--o{ notifications : receives
    users ||--o{ transactions : creates
    users ||--o{ slip_inbox : uploads

    categories ||--o{ transactions : categorizes
    categories ||--o{ category_rules : matches
    categories ||--o{ budgets : limits
    categories ||--o{ recurring_rules : schedules

    recurring_rules ||--o{ transactions : generates
    slip_inbox ||--o| transactions : confirms_into

    savings_goals ||--o{ savings_ledger : tracks
    savings_goals ||--o{ savings_monthly_targets : sets_target
    transactions ||--o| savings_ledger : links_to

    users {
        uuid id PK
        text username UK
        text display_name
        text password_hash
        text role
        jsonb notification_prefs
        timestamptz created_at
    }

    api_tokens {
        uuid id PK
        uuid user_id FK
        text name
        text token_hash UK
        timestamptz last_used_at
        timestamptz created_at
    }

    categories {
        uuid id PK
        text name
        text type "INCOME | EXPENSE | REIMBURSABLE"
        text icon
        text color
        text default_owner "BOGIE | KWANG | SHARED"
        int sort_order
        boolean is_archived
        timestamptz created_at
    }

    category_rules {
        uuid id PK
        text keyword
        text match_field "NOTE | RECEIVER | ANY"
        uuid category_id FK
        text suggested_owner "BOGIE | KWANG | SHARED"
        int priority
        boolean is_active
    }

    transactions {
        uuid id PK
        text type "INCOME | EXPENSE | TRANSFER | REIMBURSABLE"
        numeric amount "12,2"
        date tx_date
        time tx_time
        text title
        text note
        uuid category_id FK
        text owner "BOGIE | KWANG | SHARED"
        text account "SCB | KBANK | CASH | DIME | OTHER"
        text ref_id UK "Nullable unique for slip dedup"
        text reimbursement_status "NULL | PENDING | REIMBURSED"
        date reimbursed_at
        uuid recurring_rule_id FK
        uuid created_by FK
        text source "MANUAL | OCR_PWA | OCR_ANDROID | OCR_IOS | RECURRING | CSV_IMPORT"
        timestamptz created_at
        timestamptz updated_at
    }

    slip_inbox {
        uuid id PK
        text status "PENDING_REVIEW | CONFIRMED | REJECTED"
        text ref_id UK "Nullable unique"
        text dedup_fingerprint "Hash(date+time+amount+account)"
        numeric parsed_amount "12,2"
        date parsed_date
        time parsed_time
        text parsed_bank "SCB | KBANK | DIME | OTHER"
        text parsed_note
        text parsed_receiver
        text raw_ocr_text
        numeric ocr_confidence "4,3"
        uuid suggested_category_id FK
        text suggested_owner "BOGIE | KWANG | SHARED"
        text suggested_type "INCOME | EXPENSE | TRANSFER | REIMBURSABLE"
        text ingest_channel "PWA_BATCH | ANDROID_APP | IOS_SHORTCUT"
        uuid uploaded_by FK
        uuid confirmed_transaction_id FK
        timestamptz created_at
    }

    budgets {
        uuid id PK
        text month_key "YYYY-MM"
        uuid category_id FK "NULL = Overall Monthly Budget"
        numeric limit_amount "12,2"
        boolean alert_80_sent
        boolean alert_100_sent
        timestamptz updated_at
    }

    savings_goals {
        uuid id PK
        text name
        text icon
        text color
        numeric target_amount "12,2"
        numeric default_monthly_target "12,2"
        boolean is_primary
        boolean is_archived
        timestamptz created_at
    }

    savings_monthly_targets {
        uuid id PK
        text month_key "YYYY-MM"
        uuid goal_id FK "NULL = Total Monthly Savings Goal"
        numeric target_amount "12,2"
    }

    savings_ledger {
        uuid id PK
        uuid goal_id FK
        text entry_type "DEPOSIT | WITHDRAWAL | ROLLOVER_IN | ROLLOVER_OUT"
        numeric amount "12,2"
        date entry_date
        text month_key "YYYY-MM"
        text reason
        uuid linked_transaction_id FK
        uuid created_by FK
        timestamptz created_at
    }

    recurring_rules {
        uuid id PK
        text title
        uuid category_id FK
        numeric expected_amount "12,2"
        text owner "BOGIE | KWANG | SHARED"
        text account "SCB | KBANK | CASH | DIME"
        int due_day "1-31"
        text mode "REMIND_ONLY | AUTO_CREATE"
        boolean is_active
        text last_processed_month "YYYY-MM"
        timestamptz created_at
    }

    push_subscriptions {
        uuid id PK
        uuid user_id FK
        text endpoint UK
        text p256dh
        text auth
        text device_label
        timestamptz created_at
    }

    notifications {
        uuid id PK
        uuid user_id FK
        text type "BUDGET | RECURRING | SLIP_INBOX | SAVINGS | ROLLOVER | PARTNER | DIGEST"
        text title
        text body
        text action_url
        boolean is_read
        text dedup_key UK "Prevent duplicate alerts"
        timestamptz created_at
    }
```

### 3.2 Key Schema Design Decisions
1. **Zero Image Storage:** ไม่มีคอลัมน์เก็บไฟล์หรือ URL รูปภาพสลิปใน `slip_inbox` หรือ `transactions` — เก็บเฉพาะ Metadata + `raw_ocr_text` + `ref_id` ทำให้ Database โตช้ามาก (~1 KB/รายการ → 100,000 รายการใช้แค่ ~100 MB จากโควต้าฟรี 500 MB)
2. **Double-Layer Deduplication:**
   - ชั้นที่ 1: `ref_id` (ได้จาก MiniQR หรือเลขที่อ้างอิงบนสลิป) มี `UNIQUE` index ทั้งใน `slip_inbox` และ `transactions`
   - ชั้นที่ 2: `dedup_fingerprint = sha256(date | time_hhmm | amount | bank)` สำหรับสลิปที่ไม่มี Ref ID
3. **Immutable Savings Ledger:** ยอดเงินออมใน Dime คำนวณจาก `SUM(DEPOSIT + ROLLOVER_IN) - SUM(WITHDRAWAL + ROLLOVER_OUT)` ใน `savings_ledger` ทำให้ยอดไม่เพี้ยน ตรวจสอบย้อนหลังได้ทุกบาท และวาดกราฟแนวโน้มรายเดือนได้แม่นยำ
4. **Reimbursable Isolation:** Dashboard รายจ่ายส่วนตัวจะ Query เฉพาะ `type = 'EXPENSE'` โดยไม่รวม `TRANSFER` และ `REIMBURSABLE` เพื่อป้องกันยอดบวมหลอกตา
5. **Notification Idempotency:** ใช้ `dedup_key` (เช่น `budget_80:2026-12:<cat_id>:<user_id>`) เพื่อการันตีว่าต่อให้ Cron รันซ้ำหรือมีรายการเข้ามาพร้อมกัน ระบบจะไม่ยิงแจ้งเตือนซ้ำซ้อน

---

## 4. OpenThai OCR & Thai Bank Slip Parsing Pipeline

### 4.1 Processing Flow (In-Memory Only)
```mermaid
sequenceDiagram
    participant Client as PWA / Android / iOS Shortcut
    participant Next as Next.js API (/api/slips/ingest)
    participant OCR as FastAPI + OpenThai 2.2 OCR
    participant DB as Neon PostgreSQL

    Client->>Next: POST multipart/form-data (image + token/cookie)
    Next->>Next: Validate Auth, Size (<= 8MB), MIME (JPEG/PNG/WEBP)
    Next->>OCR: POST /ocr/parse (image bytes in memory, X-OCR-Secret)
    OCR->>OCR: 1. Decode Slip MiniQR (EMVCo Ref ID + Bank Code)
    OCR->>OCR: 2. Run OpenThai 2.2 ONNX (det.onnx -> rec.onnx/rec2.onnx)
    OCR->>OCR: 3. Bank Layout Parser (SCB / KBank / Dime / Fallback)
    OCR->>OCR: 4. Discard image buffer from RAM immediately
    OCR-->>Next: JSON { bank, amount, date, time, note, ref_id, receiver, raw_text, confidence }
    Next->>DB: Check Duplicate (ref_id OR dedup_fingerprint)
    alt Already Exists
        Next-->>Client: 200 OK { status: "DUPLICATE", existingId }
    else New Slip
        Next->>DB: Run Auto-Categorization (Keyword Rules + Historical Note Match)
        Next->>DB: Insert into slip_inbox (status = PENDING_REVIEW)
        Next-->>Client: 201 Created { status: "QUEUED", slip }
    end
```

### 4.2 Bank-Specific Extraction Rules
| Bank | Visual/Text Identifiers | Key Fields Extracted |
| :--- | :--- | :--- |
| **SCB (SCB EASY)** | `"SCB"`, `"โอนเงินสำเร็จ"`, `"รหัสอ้างอิง"`, `"บันทึกช่วยจำ"` | - **Amount:** Pattern หลัง `"จำนวนเงิน"` (เช่น `150.00`)<br/>- **Date/Time:** รูปแบบ `04 ธ.ค. 2569 - 12:34` (แปลง พ.ศ. → ค.ศ.)<br/>- **Note:** ข้อความหลัง `"บันทึกช่วยจำ"`<br/>- **Ref ID:** จาก MiniQR (Tag 00/01) หรือหลัง `"รหัสอ้างอิง"` |
| **KBank (K PLUS)** | `"K+"`, `"กสิกร"`, `"โอนเงินสำเร็จ"`, `"เลขที่รายการ"`, `"บันทึกช่วยจำ"` | - **Amount:** Pattern หน้า `"บาท"`<br/>- **Date/Time:** รูปแบบ `4 ธ.ค. 69 12:34 น.` (แปลงปี 2 หลัก พ.ศ. → ค.ศ.)<br/>- **Note:** ข้อความหลัง `"บันทึกช่วยจำ"` / `"หมายเหตุ"`<br/>- **Ref ID:** จาก MiniQR หรือหลัง `"เลขที่รายการ"` |
| **Dime!** | `"Dime"`, `"ออม"`, `"โอนเงิน"`, `"KKP"` | - ตรวจจับการโอนเข้า/ออก Dime เพื่อแนะนำ `suggested_type = 'TRANSFER'` (หรือลิงก์เข้า Savings Deposit/Withdrawal อัตโนมัติ) |
| **Generic Fallback** | สลิปธนาคารอื่น (TTB, Krungthai, Krungsri, BBL, TrueMoney) | - Regex จับยอดเงิน (`[\d,]+\.\d{2}`), วันที่ภาษาไทย/อังกฤษ, เวลา `HH:MM`, Ref ID จาก MiniQR และ Note หลังคำว่า `บันทึกช่วยจำ / หมายเหตุ / Note / Memo` |

### 4.3 Auto-Categorization Engine (3-Tier Scoring)
เมื่อ OCR อ่าน `note` และ `receiver` ได้ ระบบจะเดา `(category_id, owner)` ตามลำดับความสำคัญ:
1. **Tier 1 — User Keyword Rules (`category_rules`):** ตรวจคำตรง/Substring จาก `note` (Priority สูงสุด) เช่น `note` มี `"กาแฟ"` → หมวด `ค่าอาหารผัว` / เจ้าของ `โบกี้`
2. **Tier 2 — Historical Note Memory:** ค้นหาใน `transactions` ย้อนหลัง 180 วันว่าเคยมี `note` หรือ `title` ที่ตรงกันหรือคล้ายกันมากที่สุด (PostgreSQL `pg_trgm` similarity หรือ Exact match) → เลือกหมวดหมู่ที่ผู้ใช้เคยใช้บ่อยสุดสำหรับ Note นั้น
3. **Tier 3 — Smart Default:** ใช้ผู้ที่อัปโหลดสลิป (`uploaded_by`) เป็น `suggested_owner` และหมวด `ค่าใช้จ่ายอื่นๆ` (หากผู้รับเป็น Dime → แนะนำ `TRANSFER`)

---

## 5. REST API Specification (Core Endpoints)

| Domain | Method & Endpoint | Description |
| :--- | :--- | :--- |
| **Auth** | `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/me` | ล็อกอิน/ออกจากระบบ/ตรวจสอบ Session |
| **API Tokens** | `GET/POST /api/tokens` · `DELETE /api/tokens/:id` | สร้าง/ลบ Bearer Token สำหรับ Android App & iOS Shortcut |
| **Slips (OCR)** | `POST /api/slips/ingest` | รับรูปสลิป (1 รูป หรือหลายรูป) → ส่ง OCR → ลบรูป → เก็บเข้า Slip Inbox |
| | `GET /api/slips/inbox` | ดึงรายการสลิปสถานะ `PENDING_REVIEW` |
| | `POST /api/slips/:id/confirm` · `POST /api/slips/confirm-all` | ยืนยันสลิปเป็น `transactions` จริง (แก้ฟิลด์ก่อนยืนยันได้) |
| | `POST /api/slips/:id/reject` | ปฏิเสธสลิป (จำ `ref_id` กันซ้ำ) |
| **Transactions** | `GET /api/transactions` · `POST /api/transactions` | ค้นหา/กรอง/สร้างรายการแบบ Manual |
| | `PATCH /api/transactions/:id` · `DELETE /api/transactions/:id` | แก้ไข/ลบรายการ + อัปเดต Reimburse Status |
| **Categories & Rules** | `GET/POST /api/categories` · `PATCH /api/categories/:id` | CRUD + Reorder + Archive หมวดหมู่แบบ Dynamic |
| | `GET/POST/DELETE /api/category-rules` | จัดการกฎ Keyword Auto-Categorization |
| **Budgets** | `GET /api/budgets?month=YYYY-MM` · `PUT /api/budgets` | ดูยอดใช้จริงเทียบงบ + ตั้งงบรายหมวด |
| | `POST /api/budgets/copy-previous` | คัดลอกงบจากเดือนก่อนหน้า |
| **Savings (Dime)** | `GET/POST/PATCH /api/savings/goals` | จัดการเป้าหมายการออมย่อยใน Dime |
| | `GET/POST /api/savings/ledger` | ดูประวัติฝาก-ถอน + บันทึกฝาก/ถอนเงินออม |
| | `GET /api/savings/rollover?month=YYYY-MM` · `POST /api/savings/rollover` | คำนวณและกดปิดงบสิ้นเดือนเข้า/ออกจาก Dime |
| **Recurring** | `GET/POST/PATCH/DELETE /api/recurring` | จัดการรายจ่ายคงที่ประจำเดือน |
| | `POST /api/recurring/:id/pay` | กดจ่ายรายจ่ายคงที่สำหรับเดือนปัจจุบัน |
| **Dashboard** | `GET /api/analytics/summary?period=day|month|year&date=...` | KPI Cards, Category Breakdown, Person Breakdown, Account Breakdown |
| | `GET /api/analytics/trends?months=12` | กราฟแนวโน้มรายรับ-รายจ่าย-สุทธิ และแนวโน้มยอดออม Dime |
| **Notifications** | `POST /api/push/subscribe` · `DELETE /api/push/subscribe` | ลงทะเบียนรับ PWA Web Push ของเครื่องนั้น |
| | `GET /api/notifications` · `PATCH /api/notifications/read` | ดูและอ่านแจ้งเตือนใน Notification Center |
| **Import/Export** | `POST /api/import/csv/preview` · `POST /api/import/csv/commit` | นำเข้า Google Sheet CSV ย้อนหลังพร้อม Preview |
| | `GET /api/export/csv?from=...&to=...` | ส่งออก CSV (UTF-8 BOM) |
| **Cron** | `POST /api/cron/daily` | รันงานประจำวัน (Recurring, Slip Inbox Reminder, Savings/Rollover Alert, Digest) |

---

## 6. Mobile Connectors Design

### 6.1 Android Auto-Slip Companion App (Kotlin)
- **การทำงาน:**
  1. ผู้ใช้กรอก URL ของแอป + Personal API Token ครั้งเดียว (หรือสแกน QR Code จากหน้า Settings ในเว็บ)
  2. เลือกโฟลเดอร์ที่ต้องการเฝ้าดู (Default: `Pictures/SCB`, `Pictures/K PLUS`, `Pictures/KPlus`, `Pictures/Dime`, `DCIM/Screenshots` โดยเปิด/ปิด Screenshots แยกได้)
  3. ใช้ `WorkManager` (Periodic 15 นาที + `ContentObserver` เมื่อมีรูปใหม่) ตรวจเฉพาะไฟล์ที่เพิ่งถูกสร้างใหม่
  4. ย่อขนาดภาพให้เหมาะสม (max width 1280px, JPEG 85% — อ่าน OCR คมชัดแต่ไฟล์เล็ก ~150KB อัปโหลดไวมาก) แล้ว `POST /api/slips/ingest`
  5. เก็บ Local Hash ของไฟล์ที่อัปโหลดแล้วใน `Room/DataStore` เพื่อไม่ส่งไฟล์เดิมซ้ำ และแสดง Local Notification เมื่อส่งสลิปเข้า Inbox สำเร็จ
- **Distribution (0 บาท):** Compile เป็น `.apk` อัตโนมัติผ่าน **GitHub Actions Release** แล้วดาวน์โหลดติดตั้งตรงบนเครื่อง Android ได้เลย

### 6.2 iOS Shortcut (iPhone)
- **การทำงาน (0 บาท ไม่ต้องลง App Store):**
  1. สร้าง Apple Shortcut ชื่อ **"ส่งสลิปเข้า Money History"** รับ Input เป็น Images (1 หรือหลายรูป)
  2. Resize Image (Width 1280px) → `Get Contents of URL` (`POST https://<app-domain>/api/slips/ingest`, Header `Authorization: Bearer <token>`, Multipart `file`)
  3. แสดง Notification บน iPhone ทันที เช่น `"ส่งสลิปเข้า Inbox แล้ว: ฿145.00 (ค่าอาหารเมีย)"`
- **วิธีเรียกใช้บน iPhone:**
  - กดปุ่ม **Share** จากหน้าสลิป SCB / K PLUS / Photos → เลือก Shortcut นี้ (2 แตะจบ)
  - หรือตั้ง **Personal Automation** ในแอป Shortcuts เช่น *"เมื่อปิดแอป SCB EASY / K PLUS"* → ดึงรูปล่าสุดที่เพิ่งเซฟใน 1 นาทีที่ผ่านมาส่งเข้า API อัตโนมัติ

---

## 7. Security & Privacy Architecture

1. **Zero Permanent Slip Storage:** ไฟล์ภาพสลิปอยู่ใน RAM ของ FastAPI เพียง ~0.5 วินาทีแล้วถูกเคลียร์ทิ้งทันที ไม่มีการเขียนลง Disk หรือ Cloud Storage
2. **Closed 2-User System:** ปิดระบบ Public Registration ถาวร บัญชีผู้ใช้มีเพียง 2 คน (โบกี้ & กวาง) ที่ Seed ไว้ตั้งแต่แรก พร้อมเปลี่ยนรหัสผ่านได้เองในแอป
3. **OCR Endpoint Isolation:** FastAPI บน Hugging Face Spaces บังคับตรวจ `X-OCR-Secret` Header (256-bit random key) ทุก Request ยกเว้น `/health` เพื่อป้องกันไม่ให้บุคคลภายนอกเรียกใช้งาน OCR Worker ได้
4. **Input Validation & Rate Limiting:** ตรวจสอบ Magic Bytes ของไฟล์รูปภาพ (PNG/JPEG/WEBP), จำกัดขนาดไม่เกิน 8 MB/รูป, Validate JSON ทุก Endpoint ด้วย Zod และใช้ Parameterized Queries ผ่าน Drizzle ORM ป้องกัน SQL Injection 100%
