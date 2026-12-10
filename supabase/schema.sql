-- ============================================================================
-- SRRC Report — Supabase PostgreSQL Schema & Cloud Storage Setup
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. โครงการ / หน้างาน (Projects)
CREATE TABLE IF NOT EXISTS projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT,
  name TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  archived_concrete_m3 NUMERIC(12, 3) NOT NULL DEFAULT 0,
  archived_rebar_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  archived_slip_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. ยอดสรุปรายเดือนที่ปิดงวดแล้ว (Archived Monthly Summaries)
CREATE TABLE IF NOT EXISTS archived_monthly_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_be INTEGER NOT NULL,
  month_no INTEGER NOT NULL CHECK (month_no BETWEEN 1 AND 12),
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL,
  category TEXT NOT NULL,
  total_qty NUMERIC(14, 3) NOT NULL DEFAULT 0,
  total_weight_kg NUMERIC(14, 3) NOT NULL DEFAULT 0,
  slip_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. สินค้า / วัสดุ / ปูน และสต๊อก (Materials & Stock)
CREATE TABLE IF NOT EXISTS materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT UNIQUE,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'other' CHECK (
    category IN ('concrete', 'rebar', 'steel_plate', 'formwork', 'wire_mesh', 'hardware', 'electrical_pipe', 'other')
  ),
  unit TEXT NOT NULL DEFAULT 'ชิ้น',
  diameter_mm NUMERIC(8, 2),
  length_m NUMERIC(8, 2),
  weight_per_unit_kg NUMERIC(10, 4),
  unit_price NUMERIC(12, 2),
  track_stock BOOLEAN NOT NULL DEFAULT TRUE,
  current_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  min_stock NUMERIC(12, 3) NOT NULL DEFAULT 0,
  pending_qty NUMERIC(12, 3) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. หัวใบขออนุมัติสินค้าเข้าหน้างาน (Requisitions)
CREATE TABLE IF NOT EXISTS requisitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no TEXT NOT NULL UNIQUE,
  slip_type TEXT NOT NULL CHECK (slip_type IN ('concrete', 'material')),
  order_date DATE NOT NULL,
  use_date DATE,
  use_time TEXT DEFAULT '',
  purpose TEXT NOT NULL DEFAULT 'order' CHECK (purpose IN ('order', 'produce_cut', 'other')),
  source_dept TEXT NOT NULL DEFAULT '',
  project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  project_name TEXT NOT NULL DEFAULT '',
  site_detail TEXT DEFAULT '',
  requester TEXT DEFAULT '',
  supervisor TEXT DEFAULT '',
  approver_1 TEXT DEFAULT '',
  approver_1_date DATE,
  approver_2 TEXT DEFAULT '',
  approver_2_date DATE,
  preparer TEXT DEFAULT '',
  preparer_date DATE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'cancelled', 'revised')),
  parent_order_no TEXT,
  notes TEXT DEFAULT '',
  photos JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requisitions_order_date ON requisitions(order_date DESC);
CREATE INDEX IF NOT EXISTS idx_requisitions_project_name ON requisitions(project_name);
CREATE INDEX IF NOT EXISTS idx_requisitions_status ON requisitions(status);

-- 5. รายการสินค้าในใบเบิก (Requisition Items)
CREATE TABLE IF NOT EXISTS requisition_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requisition_id UUID NOT NULL REFERENCES requisitions(id) ON DELETE CASCADE,
  line_no INTEGER NOT NULL DEFAULT 1,
  material_id UUID REFERENCES materials(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  quantity NUMERIC(12, 3) NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'ชิ้น',
  weight_kg NUMERIC(12, 3) NOT NULL DEFAULT 0,
  unit_price NUMERIC(12, 2),
  total_price NUMERIC(14, 2),
  fulfillment_type TEXT NOT NULL DEFAULT 'stock' CHECK (
    fulfillment_type IN ('stock', 'purchase_new', 'direct_concrete', 'hold_no_issue')
  ),
  use_date DATE,
  item_note TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_requisition_items_req_id ON requisition_items(requisition_id);

-- 6. ประวัติเคลื่อนไหวสต๊อก (Stock Movements)
CREATE TABLE IF NOT EXISTS stock_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES materials(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out', 'adjust', 'return_cancel')),
  quantity NUMERIC(12, 3) NOT NULL,
  balance_after NUMERIC(12, 3) NOT NULL,
  reference_order_no TEXT DEFAULT '',
  note TEXT DEFAULT '',
  created_by TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_mat_id ON stock_movements(material_id, created_at DESC);

-- 7. ตั้งค่าระบบและประวัติ Dropdown (App Settings)
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. ประวัติการ Backup / ปิดงวด (Backup Snapshots)
CREATE TABLE IF NOT EXISTS backup_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_type TEXT NOT NULL CHECK (backup_type IN ('daily', 'monthly', 'archive_purge')),
  period_label TEXT NOT NULL,
  record_count INTEGER NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Row Level Security (Open Anon Policy แบบเดียวกับ Web-Work-v3 เพื่อใช้งานร่วมกัน)
-- ============================================================================
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE archived_monthly_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE requisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE requisition_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE backup_snapshots ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'projects', 'archived_monthly_summaries', 'materials', 'requisitions',
    'requisition_items', 'stock_movements', 'app_settings', 'backup_snapshots'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Allow all anon access" ON %I;', tbl);
    EXECUTE format('CREATE POLICY "Allow all anon access" ON %I FOR ALL USING (true) WITH CHECK (true);', tbl);
  END LOOP;
END $$;

-- ============================================================================
-- Cloud Storage Bucket สำหรับรูปถ่ายหน้างาน/บิล/แบบ
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('srrc-slip-photos', 'srrc-slip-photos', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read srrc-slip-photos" ON storage.objects;
CREATE POLICY "Public read srrc-slip-photos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'srrc-slip-photos');

DROP POLICY IF EXISTS "Public insert srrc-slip-photos" ON storage.objects;
CREATE POLICY "Public insert srrc-slip-photos"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'srrc-slip-photos');

DROP POLICY IF EXISTS "Public delete srrc-slip-photos" ON storage.objects;
CREATE POLICY "Public delete srrc-slip-photos"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'srrc-slip-photos');
