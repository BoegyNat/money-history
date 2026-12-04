# End-to-End Implementation Plan
## Project: Money History — Couple Personal Finance & Auto-Slip Tracker

แผนการพัฒนาแบ่งออกเป็น **7 Phases** ที่ส่งมอบและทดสอบได้จริงทีละ Phase เพื่อให้ตรวจสอบความถูกต้องได้ต่อเนื่องจนพร้อม Deploy ใช้งานจริงที่ต้นทุน **฿0/เดือน**

---

## Overview Roadmap

```mermaid
flowchart LR
    P1["Phase 1<br/>Foundation, DB & Auth"] --> P2["Phase 2<br/>Transactions & Categories"]
    P2 --> P3["Phase 3<br/>OpenThai OCR & Slip Inbox"]
    P3 --> P4["Phase 4<br/>Budgets, Dime & Recurring"]
    P4 --> P5["Phase 5<br/>Dashboard & CSV Import"]
    P5 --> P6["Phase 6<br/>Web Push & Cron Alerts"]
    P6 --> P7["Phase 7<br/>Android App, iOS & Deploy"]
```

---

## Phase 1: Foundation, Monorepo, Database & Auth
**Goal:** วางโครงสร้างโปรเจกต์, ฐานข้อมูล, ระบบล็อกอิน 2 คน และ PWA Shell ที่พร้อมใช้งานบนมือถือ

### Tasks
1. สร้างโครงสร้าง Monorepo (`apps/web`, `services/ocr`, `apps/android-sync`, `shortcuts`, `docker-compose.yml`)
2. Init **Next.js 15 (App Router, TypeScript)** + **Tailwind CSS** + **shadcn/ui** + PWA Manifest (`manifest.ts`, App Icons, Mobile Bottom Navigation Bar)
3. ออกแบบและสร้าง **Drizzle ORM Schema** ครบทุกตารางตาม `02-SYSTEM-DESIGN.md` พร้อม Migration Scripts
4. สร้าง **Seed Script** ตั้งต้น:
   - ผู้ใช้ 2 คน: **โบกี้** (`bogie`) และ **กวาง** (`kwang`)
   - หมวดหมู่เริ่มต้นครบทั้ง **18 หมวด** พร้อมไอคอน สี และประเภท (`INCOME` / `EXPENSE` / `REIMBURSABLE`)
   - กฎ Keyword ตั้งต้นสำหรับ Auto-Categorization
   - เป้าหมายการออมหลักใน **Dime** (`เงินออมหลัก`)
5. พัฒนา Auth API (`/api/auth/login`, `/api/auth/logout`, `/api/auth/me`, Change Password) + Middleware ป้องกันทุก Route
6. พัฒนา **Personal API Token Manager** (`/api/tokens`) + หน้าสร้าง/ลบ Token พร้อม QR Code สำหรับเชื่อม Android/iOS

### Verification
- รัน Migration + Seed สำเร็จบน PostgreSQL
- ล็อกอินสลับระหว่างบัญชี `โบกี้` และ `กวาง` ได้จริง + Middleware บล็อกหน้าที่ไม่ได้ล็อกอิน
- Build ผ่านไม่มี TypeScript / Lint Error

---

## Phase 2: Core Transactions, Dynamic Categories & Reimbursement
**Goal:** จดรายรับ-รายจ่ายด้วยมือได้เร็วกว่า AppSheet, แก้หมวดหมู่ได้เองในแอป และจัดการค่าใช้จ่ายบริษัทได้ครบ

### Tasks
1. พัฒนา **Transactions API** (`GET/POST/PATCH/DELETE /api/transactions`) รองรับ Filter ครบทุกมิติ + Validation ด้วย Zod
2. พัฒนาหน้า **Quick Manual Entry** (Mobile-First Modal/Sheet): กรอกจำนวนเงินไว, เลือกหมวดหมู่แบบ Icon Grid, ปุ่มสลับเจ้าของ (`โบกี้` / `กวาง` / `กองกลาง`), เลือกบัญชี (`SCB` / `กสิกร` / `เงินสด` / `Dime`), รองรับ `TRANSFER` และ `REIMBURSABLE`
3. พัฒนาหน้า **Transactions History**: ค้นหาตาม Note/ชื่อรายการ, กรองตามเดือน/หมวด/เจ้าของ/บัญชี/ประเภท, แก้ไขและลบได้
4. พัฒนา **Dynamic Category Manager** (`/settings/categories`): เพิ่ม/แก้ชื่อ/เปลี่ยนไอคอนและสี/จัดลำดับ/Archive หมวดหมู่ได้ทันทีโดยไม่กระทบข้อมูลเดิม
5. พัฒนา **Keyword Rule Manager** (`/settings/rules`): เพิ่ม/แก้/ลบกฎจับคู่คำใน Note → หมวดหมู่ & เจ้าของ
6. พัฒนาหน้า **Company Reimbursements**: แสดงรายการสำรองจ่ายบริษัทที่สถานะ `รอเบิก` พร้อมปุ่มกด `"ได้รับเงินคืนแล้ว"` (บันทึกวันที่คืน)

### Verification
- ทดสอบสร้าง/แก้/ลบรายการครบทั้ง 4 ประเภท (`INCOME`, `EXPENSE`, `TRANSFER`, `REIMBURSABLE`)
- ทดสอบเพิ่มหมวดหมู่ใหม่และ Archive หมวดเก่า → ใช้งานได้ทันทีในหน้ากรอกมือโดยข้อมูลเก่ายังแสดงถูกต้อง

---

## Phase 3: OpenThai 2.2 OCR Microservice & Slip Inbox Pipeline
**Goal:** อ่านสลิป SCB / กสิกร / Dime อัตโนมัติด้วย OpenThai OCR Text + กันซ้ำด้วย Ref ID + ลบรูปทิ้งทันทีหลังอ่าน

### Tasks
1. สร้าง **FastAPI OCR Service (`services/ocr`)**:
   - โหลดและรันโมเดล **OpenThai 2.2 OCR Text** (`det.onnx`, `rec.onnx`, `rec2.onnx`, `judge9.onnx`) ผ่าน `onnxruntime` (CPU-only)
   - เพิ่ม **Thai Slip MiniQR Decoder** (OpenCV / `pyzbar`) เพื่อดึง Bank Code + Transaction Ref ID แม่นยำ 100%
   - เขียน **Bank Slip Parsers** แยกเฉพาะสำหรับ **SCB**, **KBank (K PLUS)**, **Dime!** และ **Generic Fallback** (แปลงวันที่ พ.ศ. → ค.ศ., ดึงยอดเงิน, เวลา, Note, Ref ID, ผู้รับ)
   - บังคับประมวลผลใน RAM เท่านั้น (ไม่เซฟไฟล์ลง Disk) + ตรวจ Header `X-OCR-Secret`
   - สร้าง `Dockerfile` ที่พร้อม Deploy ลง **Hugging Face Spaces (CPU Basic)** และทดสอบผ่าน Unit Tests ด้วยสลิปจำลอง/จริง
2. พัฒนา **Slip Ingest & Inbox API** (`/api/slips/ingest`, `/api/slips/inbox`, `/confirm`, `/confirm-all`, `/reject`):
   - ตรวจซ้ำ 2 ชั้น (`ref_id` + `dedup_fingerprint`)
   - เรียกใช้ **3-Tier Auto-Categorization Engine** (Keyword Rules → Historical Note Memory → Smart Default)
3. พัฒนาหน้า **Slip Inbox & Batch Upload**:
   - เลือกรูปสลิปทีละหลายรูป (สูงสุด 20 รูป) → ย่อภาพบน Client (Canvas 1280px JPEG) → อัปโหลดแบบ Parallel Queue (ทีละ 2 รูป) พร้อม Progress Bar
   - แสดงการ์ดสลิปรอยืนยันพร้อมหมวดหมู่และเจ้าของที่ระบบเดาให้ แก้ไข Inline ได้ + ปุ่ม **Confirm ทีละใบ**, **Confirm All**, และ **Reject**

### Verification
- ทดสอบ Unit Test Parser ของ SCB, KBank, Dime ผ่านทั้งหมด
- ทดสอบอัปโหลดสลิปซ้ำใบเดิม → ระบบแจ้ง `DUPLICATE` และไม่สร้างซ้ำ
- ตรวจสอบว่าไม่มีไฟล์รูปสลิปถูกเก็บลง Disk หรือ Database หลัง OCR เสร็จ

---

## Phase 4: Monthly Budgets, Dime Savings & Recurring Expenses
**Goal:** คุมงบรายหมวด, บริหารเงินออม Dime ครบ Flow ต้นเดือน-สิ้นเดือน, และจัดการรายจ่ายคงที่อัตโนมัติ

### Tasks
1. พัฒนา **Budgets Module** (`/budgets`):
   - กำหนดงบรายหมวด + งบรวมประจำเดือนปฏิทิน
   - ปุ่ม **"คัดลอกงบจากเดือนก่อนหน้า"**
   - แสดง Progress Bar เขียว (`<80%`) / เหลือง (`80–99%`) / แดง (`>=100%`) พร้อมยอดคงเหลือต่อวัน
2. พัฒนา **Dime Savings Module** (`/savings`):
   - สร้าง/แก้ไข **เป้าหมายการออมย่อย** (เช่น เงินออมหลัก, ฉุกเฉิน, ท่องเที่ยว) + แสดงยอดรวม Dime ทั้งหมด
   - บันทึก **ฝากออม (Deposit)** และ **ถอนเงินออม (Withdraw พร้อมเหตุผล)** ลง `savings_ledger`
   - ตั้งเป้าออมประจำเดือน + แสดงประวัติการออมทั้งหมด
   - พัฒนา **Month-End Rollover Wizard (ปิดงบสิ้นเดือน):** คำนวณเงินเหลือ/ขาดของเดือน → ปุ่ม 1 คลิกเพื่อโอนเข้าเป้าหมายออม Dime หรือบันทึกถอนจาก Dime
3. พัฒนา **Recurring Expenses Module** (`/recurring`):
   - สร้าง/แก้/ปิดใช้งานรายจ่ายคงที่ประจำเดือน (`REMIND_ONLY` หรือ `AUTO_CREATE`)
   - ปุ่ม **"จ่ายแล้ว"** สำหรับเดือนปัจจุบัน (แก้ยอดจริงก่อนบันทึกได้ เช่น ค่าไฟ/ค่าน้ำ)

### Verification
- ทดสอบเพิ่มรายการรายจ่ายจนแตะ 80% และเกิน 100% → แถบงบและสถานะเปลี่ยนสีถูกต้อง
- ทดสอบฝาก/ถอนเงินออมและ Month-End Rollover → ยอด Dime Balance และประวัติคำนวณตรงทุกบาท

---

## Phase 5: Interactive Dashboard, Analytics & CSV Migration
**Goal:** Dashboard กราฟครบทุกมิติตามความต้องการ และนำเข้าข้อมูลเก่า 4–5 เดือนจาก Google Sheet ได้สมบูรณ์

### Tasks
1. พัฒนา **Analytics API** (`/api/analytics/summary`, `/api/analytics/trends`) โดยแยก `TRANSFER` และ `REIMBURSABLE` ออกจากรายจ่ายส่วนตัว
2. พัฒนาหน้า **Dashboard (`/`)**:
   - ตัวเลือกช่วงเวลา **รายวัน / รายเดือน / รายปี** พร้อมปุ่มเลื่อนช่วงเวลาก่อนหน้า/ถัดไป
   - **KPI Summary Cards:** รายรับ, รายจ่าย, คงเหลือสุทธิ, อัตราการออม (%), ยอด Dime รวม, ยอดรอเบิกบริษัท
   - **Category Breakdown:** Donut Chart + Ranked Bar เทียบกับงบ (คลิก Drill-down ดูรายการย่อยได้)
   - **Person & Account Breakdown:** เปรียบเทียบ **โบกี้ vs กวาง vs กองกลาง** และแยกตามบัญชี **SCB / กสิกร / เงินสด**
   - **Income vs Expense & Net Trend:** Combo Bar + Line Chart ย้อนหลัง 12 เดือน และเปรียบเทียบรายปี
   - **Savings Trend:** Area Chart ยอดออมสะสม Dime + แท่งฝาก-ถอนรายเดือน
3. พัฒนา **CSV Import Wizard** (`/settings/import`):
   - อัปโหลด CSV จาก Google Sheet เดิม → Map คอลัมน์ & Map ชื่อหมวดหมู่/เจ้าของ → Preview + ตรวจซ้ำ → Commit นำเข้าข้อมูลทั้งหมด
4. พัฒนา **CSV Export** (`/api/export/csv`) แบบ UTF-8 with BOM เปิดใน Excel ภาษาไทยได้ทันที

### Verification
- ทดสอบ Import ข้อมูลตัวอย่าง 100+ รายการ → ยอดรวมบน Dashboard ตรงกับไฟล์ต้นฉบับ 100%
- ตรวจสอบ Responsive UI บนขนาดจอมือถือ (375px–430px) และ Desktop

---

## Phase 6: Comprehensive Notification System (PWA Web Push + Cron)
**Goal:** แจ้งเตือนครบทุกกรณีบนมือถือทั้ง Android และ iPhone แบบ 0 บาทไม่จำกัดข้อความ

### Tasks
1. สร้าง **Service Worker (`public/sw.js`)** รองรับ `push` และ `notificationclick` event (กดแจ้งเตือนแล้วเปิดตรงหน้าปลายทาง เช่น `/inbox`, `/budgets`, `/savings`)
2. พัฒนา **VAPID Web Push Engine** (`web-push`) + หน้าเปิดรับแจ้งเตือนและตั้งค่า Notification Preferences (เปิด/ปิดแต่ละประเภท + Quiet Hours)
3. พัฒนา **In-App Notification Center** (กระดิ่งมุมบน + Badge นับจำนวนยังไม่อ่าน + Mark all as read)
4. ผูก **Real-Time Event Triggers** (พร้อม `dedup_key` กันยิงซ้ำ):
   - งบรายหมวด/งบรวมแตะ `80%`, `100%`, หรือเกินงบ
   - การถอนเงินออมจาก Dime หรืออีกฝ่ายบันทึกรายการใหญ่เกินเกณฑ์ที่ตั้งไว้
5. พัฒนา **Daily Cron Engine (`/api/cron/daily`)** + `.github/workflows/cron-daily.yml` (รัน 08:00 และ 20:30 ICT):
   - เช็กรายจ่ายคงที่ครบกำหนดใน 3 วัน / วันนี้ (และ Auto-Create รายการที่ตั้งโหมดอัตโนมัติ)
   - เตือนช่วงค่ำ (20:30 น.) หากมีสลิปค้างอยู่ใน Slip Inbox
   - วันที่ 1 ของเดือน: เตือนหักเงินออมเข้า Dime + ส่งสรุปประจำเดือนที่ผ่านมา
   - 2 วันสุดท้ายของเดือน: เตือนปิดงบสิ้นเดือน (Month-End Rollover)
   - คืนวันอาทิตย์: ส่งสรุปรายสัปดาห์
   - ยิง `GET /health` ไปที่ HF Spaces OCR เพื่อ Keep-Warm ไม่ให้หลับครบ 48 ชม.

### Verification
- ทดสอบส่ง Test Push Notification เด้งจริงบน Chrome และ PWA Home Screen
- ทดสอบเรียก `/api/cron/daily` ซ้ำ 2 รอบในวันเดียวกัน → `dedup_key` ป้องกันการส่งซ้ำ 100%

---

## Phase 7: Android Auto-Slip Companion App, iOS Shortcut & Cloud Deployment
**Goal:** เชื่อมระบบสแกนสลิปอัตโนมัติบน Android + Shortcut บน iPhone และ Deploy ขึ้น Cloud Free Tier ใช้งานจริง

### Tasks
1. สร้าง **Android Companion App (`apps/android-sync`)** ด้วย Kotlin:
   - หน้าตั้งค่ากรอก Server URL + API Token (หรือสแกน QR Code จากเว็บ) + เลือกโฟลเดอร์สลิป (`SCB`, `K PLUS`, `Dime`, `Screenshots`)
   - `WorkManager` + `MediaStore` Scanner ตรวจไฟล์ใหม่, ย่อภาพ, อัปโหลดเข้า `/api/slips/ingest` และจำ Hash กันส่งซ้ำ
   - สร้าง `.github/workflows/build-android.yml` ให้ Compile เป็นไฟล์ `.apk` อัตโนมัติบน GitHub Actions
2. จัดทำ **iOS Shortcut Guide (`shortcuts/ios-shortcut-guide.md`)**:
   - คู่มือทีละขั้นพร้อมภาพ/ค่าคอนฟิกสำหรับสร้าง Shortcut แชร์สลิป + ตั้ง Personal Automation หลังปิดแอป SCB / K PLUS
3. สร้าง CI/CD & Deployment Configs:
   - `.github/workflows/deploy-ocr-hf.yml` สำหรับ Sync `services/ocr` ขึ้น Hugging Face Spaces
   - คู่มือ Deploy Production ทีละขั้น (`docs/05-DEPLOYMENT-GUIDE.md`) สำหรับผูก **Vercel + Neon + Hugging Face Spaces + GitHub Actions**

### Verification
- Build Android `.apk` ผ่านสะอาดและติดตั้งทดสอบบนเครื่อง Android จริง
- ทดสอบ End-to-End Flow บน Production URL: โอนเงิน/อัปโหลดสลิป → OCR อ่านเข้า Inbox → กด Confirm → อัปเดต Dashboard + Push Notification เด้งทั้ง 2 เครื่อง

---

## สิ่งที่ผู้ใช้งานช่วยเตรียมไว้ได้ (เมื่อพร้อมเริ่มลงมือ)
1. **ตัวอย่างสลิป (ไม่บังคับ แต่ช่วยให้ OCR แม่นขึ้นมาก):** รูปสลิป SCB, กสิกร (K PLUS), และ Dime อย่างละ 1–2 ใบ (เซ็นเซอร์ชื่อ/เลขบัญชีได้ แต่ขอให้เห็นโครงสร้างและตำแหน่ง **บันทึกช่วยจำ/Note** ชัดๆ)
2. **หัวคอลัมน์จาก Google Sheet เดิม:** Export ไฟล์ CSV ตัวอย่าง 3–5 แถว (หรือส่งชื่อคอลัมน์ทั้งหมด) เพื่อตั้ง Default Column Mapping ใน CSV Import Wizard ให้กดนำเข้าได้ทันที
3. **บัญชี Free Tier (ใช้ตอน Deploy Phase 7 — ฟรีทั้งหมดไม่ต้องผูกบัตร):**
   - GitHub Account
   - Vercel Account (Hobby Free)
   - Neon Account (Free)
   - Hugging Face Account (Free Spaces)
