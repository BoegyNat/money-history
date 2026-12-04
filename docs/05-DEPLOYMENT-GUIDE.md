# คู่มือ Deploy ขึ้น Production (100% Free Tier — ฿0 / เดือน)

คู่มือทีละขั้นตอนสำหรับนำ **Money History** ขึ้นใช้งานจริงบน Cloud Free Tier ทั้งหมด (ไม่ต้องผูกบัตรเครดิต) ใช้เวลาประมาณ 15 นาที

---

## ขั้นที่ 1: Push โค้ดขึ้น GitHub (Private Repository)

1. สร้าง **Private Repository** ใหม่บน GitHub (เช่น `money-history`)
2. รันคำสั่งในโฟลเดอร์ `c:\Projects\money-history`:
   ```powershell
   git add .
   git commit -m "feat: Money History v1.0 complete (Phases 1-7)"
   git remote add origin https://github.com/<username>/money-history.git
   git push -u origin main
   ```

---

## ขั้นที่ 2: สร้างฐานข้อมูล Neon PostgreSQL (ฟรี 0.5 GB — Singapore)

1. สมัครและเข้าใช้งานที่ [neon.tech](https://neon.tech) (ฟรี ไม่ต้องใช้บัตรเครดิต)
2. กด **New Project** → ตั้งชื่อ `money-history` → เลือก Region: **`AWS Asia Pacific (Singapore) ap-southeast-1`**
3. คัดลอก **Pooled Connection String** (`postgresql://neondb_owner:...@ep-...-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`)
4. รัน Migration และ Seed ฐานข้อมูล Production จากเครื่องคุณครั้งเดียว:
   ```powershell
   cd apps/web
   $env:DATABASE_URL="postgresql://..."
   $env:SEED_BOGIE_PASSWORD="ตั้งรหัสผ่านของโบกี้"
   $env:SEED_KWANG_PASSWORD="ตั้งรหัสผ่านของกวาง"
   pnpm db:migrate
   pnpm db:seed
   ```

---

## ขั้นที่ 3: Deploy OpenThai 2.2 OCR บน Hugging Face Spaces (ฟรี 2 vCPU / 16 GB RAM)

1. สมัคร/ล็อกอินที่ [huggingface.co](https://huggingface.co)
2. สร้าง Space ใหม่: **New Space** → ตั้งชื่อ เช่น `money-history-ocr` → เลือก SDK: **`Docker`** (Blank) → Hardware: **`CPU basic (2 vCPU · 16 GB RAM · Free)`**
3. ไปที่แท็บ **Settings → Variables and secrets** ของ Space แล้วเพิ่ม **New Secret**:
   - Name: `OCR_API_SECRET`
   - Value: สุ่มสตริงยาว 32+ ตัวอักษร (เช่นรันใน PowerShell: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
4. สร้าง Hugging Face Access Token (`Settings → Access Tokens → Write`) แล้วนำไปใส่ใน GitHub Repo → **Settings → Secrets and variables → Actions**:
   - `HF_TOKEN` = Access Token ของ Hugging Face
   - `HF_SPACE_REPO` = `<hf-username>/money-history-ocr`
5. ไปที่แท็บ **Actions** บน GitHub → เลือก **`Deploy OpenThai OCR to Hugging Face Spaces`** → กด **Run workflow**
6. รอ Docker Build ~2 นาที → ทดสอบเปิด `https://<hf-username>-money-history-ocr.hf.space/health` จะต้องเห็น `{"status":"ok","model":"OpenThai2.2-OCR-Text","ready":true}`

---

## ขั้นที่ 4: Deploy Web PWA บน Vercel (ฟรี Hobby Plan — Singapore)

1. สมัคร/ล็อกอินที่ [vercel.com](https://vercel.com) ด้วย GitHub
2. กด **Add New → Project** → เลือก Repo `money-history`
3. ตั้งค่า **Root Directory** เป็น **`apps/web`** (สำคัญ!)
4. สุ่มค่าความลับบนเครื่องคุณก่อนใส่ Environment Variables:
   ```powershell
   # สุ่ม JWT_SECRET และ CRON_SECRET
   node -e "const c=require('crypto'); console.log('JWT_SECRET=' + c.randomBytes(32).toString('hex')); console.log('CRON_SECRET=' + c.randomBytes(32).toString('hex'));"

   # สุ่มคีย์ VAPID สำหรับ PWA Web Push
   node -e "const wp=require('./apps/web/node_modules/web-push'); console.log(wp.generateVAPIDKeys());"
   ```
5. ใส่ **Environment Variables** ใน Vercel ให้ครบทั้ง 8 ตัว:

| Key | Value |
| :--- | :--- |
| `DATABASE_URL` | Neon Pooled Connection String จากขั้นที่ 2 |
| `JWT_SECRET` | ค่าที่สุ่มจากขั้นที่ 4 |
| `OCR_SERVICE_URL` | `https://<hf-username>-money-history-ocr.hf.space` |
| `OCR_API_SECRET` | ค่าเดียวกับที่ตั้งใน Hugging Face Space ขั้นที่ 3 |
| `CRON_SECRET` | ค่าที่สุ่มจากขั้นที่ 4 |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `publicKey` จากขั้นที่ 4 |
| `VAPID_PRIVATE_KEY` | `privateKey` จากขั้นที่ 4 |
| `VAPID_SUBJECT` | `mailto:your-email@example.com` |

6. กด **Deploy** → จะได้ URL จริงพร้อม HTTPS เช่น `https://money-history-xxx.vercel.app`

---

## ขั้นที่ 5: เปิดใช้งาน GitHub Actions Cron & ดาวน์โหลด Android `.apk`

1. ไปที่ GitHub Repo → **Settings → Secrets and variables → Actions** แล้วเพิ่มอีก 2 Secrets:
   - `APP_URL` = `https://money-history-xxx.vercel.app` (URL จาก Vercel)
   - `CRON_SECRET` = ค่าเดียวกับใน Vercel
2. ระบบจะรันแจ้งเตือนอัตโนมัติทุกวันเวลา **08:00 น.** และ **20:30 น.** พร้อม Keep-Warm OCR Worker อัตโนมัติ (ฟรี 100%)
3. สำหรับเครื่อง **Android**: ไปที่ GitHub → แท็บ **Actions** → **`Build Android Companion APK`** → กด **Run workflow** → ดาวน์โหลด Artifact **`money-history-sync-apk`** นำไฟล์ `money-history-sync.apk` ไปติดตั้งบนมือถือ Android ได้ทันที!

---

## ขั้นที่ 6: ตั้งค่าเริ่มต้นหลังเปิดใช้งาน (สำหรับ โบกี้ & กวาง)

1. **ติดตั้ง PWA ลงหน้าจอโฮมทั้ง 2 เครื่อง:**
   - **iPhone:** เปิด URL ใน Safari → กดแชร์ → **เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)**
   - **Android:** เปิด URL ใน Chrome → กดเมนู 3 จุด → **ติดตั้งแอป (Install App)**
2. **เปิดแจ้งเตือน Web Push:** เข้าแอปที่ติดตั้งบนหน้าจอโฮม → **ตั้งค่า → การแจ้งเตือน & PWA Web Push** → กด **เปิดแจ้งเตือนบนเครื่องนี้** และกด **ส่งแจ้งเตือนทดสอบ**
3. **นำเข้าประวัติเก่า 4–5 เดือนจาก Google Sheet:** ไปที่ **ตั้งค่า → นำเข้า Google Sheet (CSV)** → อัปโหลดไฟล์ CSV จาก Google Sheet เดิม
4. **เชื่อมต่อสลิปอัตโนมัติ:**
   - **เครื่อง Android:** สร้าง Token ใน **ตั้งค่า** → วาง URL + Token ลงแอป `Money History Sync` → กด **ขอสิทธิ์อ่านรูป** + **บันทึกตั้งค่า**
   - **เครื่อง iPhone:** ทำตามคู่มือใน [`shortcuts/ios-shortcut-guide.md`](../shortcuts/ios-shortcut-guide.md) (ใช้เวลา ~3 นาที)
