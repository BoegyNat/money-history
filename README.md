# Money History — Couple Personal Finance & Auto-Slip Tracker

แอปบันทึกรายรับ-รายจ่ายอัตโนมัติจากสลิปธนาคาร (**SCB EASY, K PLUS, Dime!, เป๋าตัง**) และบริหารเงินออม **Dime!** สำหรับ 2 คน (**โบกี้ & กวาง**) ออกแบบให้รันบน **100% Cloud Free Tier (฿0/เดือน)**

## Core Capabilities
- **OpenThai 2.2 OCR + BOT MiniQR Decoder:** อ่านสลิปบน CPU ใน ~0.5–0.7 วินาที, กันสลิปซ้ำด้วย Ref ID 100%, **ประมวลผลใน RAM และลบรูปทิ้งทันที** ไม่เก็บรูปถาวร
- **Multi-Channel Slip Ingest:**
  - **PWA Batch Upload** (สูงสุด 20 สลิปพร้อมกัน + ย่อภาพบน Client)
  - **Android Auto-Slip Companion App** (`apps/android-sync`) สแกนโฟลเดอร์สลิปเบื้องหลังทุก 15 นาที + รองรับ Android Share Sheet
  - **iOS Shortcut** (`shortcuts/ios-shortcut-guide.md`) แชร์จากแอปธนาคารหรือส่งอัตโนมัติหลังปิดแอปธนาคาร
- **Dynamic Categories & 3-Tier Auto-Categorization:** แก้ไข/เพิ่ม/ซ่อนหมวดหมู่และตั้งกฎ Keyword เดาหมวดจาก Note ได้ในแอปทันทีโดยไม่ต้อง Build ใหม่
- **Budgets, Dime Savings & Month-End Rollover:** ตั้งงบรายหมวดพร้อมเตือน 80%/100%, บริหารหลายกระปุกออม Dime, ถอนเงินออมพร้อมเหตุผล, ปิดงบสิ้นเดือนใน 1 คลิก และจัดการรายจ่ายคงที่ประจำเดือน
- **Company Reimbursements:** แยกหมวด `ค่าใช้จ่ายจากบริษัท` (`รอเบิก` / `เบิกคืนแล้ว`) ออกจากรายจ่ายส่วนตัว
- **Interactive Dashboard (Recharts):** สรุป วัน/เดือน/ปี, แยกหมวดหมู่, แยก **โบกี้ vs กวาง vs กองกลาง**, แยกบัญชี, แนวโน้มสุทธิ 12 เดือน/รายปี และแนวโน้มเงินออม Dime
- **PWA Web Push Notifications & Cron:** แจ้งเตือนครบทุกกรณีทั้ง Android & iPhone (iOS 16.4+) ฟรีไม่จำกัดข้อความ
- **Google Sheet CSV Import & UTF-8 BOM Export:** ย้ายประวัติเก่าเข้าแอปใหม่พร้อมกันซ้ำ และส่งออกสำรองได้ทุกเมื่อ

## Monorepo Structure
```text
money-history/
├── apps/
│   ├── web/                # Next.js 15 PWA + REST API + Drizzle PostgreSQL
│   └── android-sync/       # Kotlin Jetpack Compose Android Auto-Slip Companion App
├── services/
│   └── ocr/                # Python FastAPI + OpenThai 2.2 OCR Text (ONNX) + MiniQR
├── shortcuts/
│   └── ios-shortcut-guide.md
├── docs/
│   ├── 01-BRD.md
│   ├── 02-SYSTEM-DESIGN.md
│   ├── 03-INFRASTRUCTURE-DESIGN.md
│   ├── 04-IMPLEMENTATION-PLAN.md
│   └── 05-DEPLOYMENT-GUIDE.md
└── .github/workflows/      # Daily Cron, HF Spaces OCR Sync, Android APK Builder
```

## Quick Local Development
```powershell
# 1. Start local PostgreSQL 16 (port 5439)
pnpm db:up

# 2. Run migrations & seed (bogie/bogie1234, kwang/kwang1234, 18 categories, 35 rules, 3 Dime goals)
pnpm db:migrate
pnpm db:seed

# 3. Start OpenThai 2.2 OCR Service (Terminal 1 -> http://localhost:8000)
pnpm dev:ocr

# 4. Start Next.js PWA Web App (Terminal 2 -> http://localhost:3000)
pnpm dev:web
```

## Production Deployment (฿0 / month)
ดูขั้นตอนแบบละเอียดทั้งหมดใน [docs/05-DEPLOYMENT-GUIDE.md](docs/05-DEPLOYMENT-GUIDE.md)
