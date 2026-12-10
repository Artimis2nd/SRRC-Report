# คู่มือตั้งค่า Supabase สำหรับ SRRC Report

## 1. สร้างโปรเจกต์ Supabase ใหม่
1. เข้าไปที่ https://supabase.com และสร้าง Project ใหม่ (แนะนำ Region: Singapore)
2. ไปที่เมนู **SQL Editor** -> คลิก **New query**
3. คัดลอกเนื้อหาทั้งหมดในไฟล์ `supabase/schema.sql` มาวางแล้วกด **Run**

## 2. นำ URL และ Key มาใส่ในหน้าเว็บ
1. ไปที่ **Project Settings** -> **API**
2. คัดลอกค่า **Project URL** และ **anon public key**
3. เปิดเว็บ SRRC Report -> ไปที่เมนู **ตั้งค่า & นำเข้าข้อมูล** -> วางค่าทั้งสองแล้วกด **บันทึกการเชื่อมต่อ**
4. กดปุ่ม **นำเข้าข้อมูลใบเบิกปี 2569 (Seed Data)** เพื่อโหลดข้อมูลตั้งต้นเข้าฐานข้อมูล

## 3. ตั้งค่า Auto-Backup รายวัน/รายเดือนบน GitHub Actions
1. ไปที่ GitHub Repository ของโปรเจกต์ -> **Settings** -> **Secrets and variables** -> **Actions**
2. เพิ่ม Repository Secrets 2 ตัว:
   - `SUPABASE_URL`: Project URL ของคุณ
   - `SUPABASE_KEY`: `anon` key (หรือ `service_role` key สำหรับระบบหลังบ้าน)
3. ระบบจะรัน Backup อัตโนมัติทุกวันเวลา 00:00 น. (UTC+7) และเก็บไฟล์ไว้ใน **Actions -> Artifacts** อย่างปลอดภัย
