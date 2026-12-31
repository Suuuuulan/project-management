CREATE TABLE IF NOT EXISTS companies (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  real_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('boss','manager','technician','pm')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  can_view_profit BOOLEAN NOT NULL DEFAULT FALSE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT,
  client_name TEXT,
  company_id INTEGER NOT NULL REFERENCES companies(id),
  manager_user_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('bidding','active','completed','settling','closed')),
  start_date DATE,
  expected_end_date DATE,
  completion_date DATE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contracts (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  contract_no TEXT,
  signed_date DATE,
  progress_pay_ratio NUMERIC(6,2) NOT NULL DEFAULT 0,
  completion_pay_ratio NUMERIC(6,2) NOT NULL DEFAULT 0,
  warranty_ratio NUMERIC(6,2) NOT NULL DEFAULT 0,
  warranty_months INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_contracts_project ON contracts(project_id);

CREATE TABLE IF NOT EXISTS contract_items (
  id SERIAL PRIMARY KEY,
  contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  work_type TEXT NOT NULL,
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (contract_id, work_type)
);

CREATE TABLE IF NOT EXISTS contract_changes (
  id SERIAL PRIMARY KEY,
  contract_id INTEGER NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  change_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT NOT NULL,
  amount_delta NUMERIC(14,2) NOT NULL DEFAULT 0,
  quantity_delta NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS buildings (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  name TEXT NOT NULL,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS floors (
  id SERIAL PRIMARY KEY,
  building_id INTEGER NOT NULL REFERENCES buildings(id),
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS teams (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  leader_name TEXT,
  phone TEXT,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS zones (
  id SERIAL PRIMARY KEY,
  floor_id INTEGER NOT NULL REFERENCES floors(id),
  name TEXT NOT NULL,
  total_quantity NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
  work_type TEXT NOT NULL,
  team_id INTEGER REFERENCES teams(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_zones_floor ON zones(floor_id);

CREATE TABLE IF NOT EXISTS zone_quantity_changes (
  id SERIAL PRIMARY KEY,
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  old_quantity NUMERIC(12,2) NOT NULL,
  new_quantity NUMERIC(12,2) NOT NULL,
  reason TEXT NOT NULL,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS workers (
  id SERIAL PRIMARY KEY,
  team_id INTEGER REFERENCES teams(id),
  name TEXT NOT NULL,
  id_card TEXT,
  work_type TEXT,
  daily_wage NUMERIC(14,2) NOT NULL DEFAULT 0,
  entry_date DATE,
  leave_date DATE,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS team_rates (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  team_id INTEGER NOT NULL REFERENCES teams(id),
  work_type TEXT NOT NULL,
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (project_id, team_id, work_type)
);

CREATE TABLE IF NOT EXISTS progress_records (
  id SERIAL PRIMARY KEY,
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  team_id INTEGER REFERENCES teams(id),
  record_date DATE NOT NULL DEFAULT CURRENT_DATE,
  completed_quantity NUMERIC(12,2) NOT NULL CHECK (completed_quantity >= 0),
  reporter_user_id INTEGER REFERENCES users(id),
  note TEXT,
  attendance_id INTEGER,
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_progress_zone ON progress_records(zone_id);

CREATE TABLE IF NOT EXISTS output_claims (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  claim_type TEXT NOT NULL CHECK (claim_type IN ('monthly','node')),
  period_label TEXT NOT NULL,
  claim_date DATE NOT NULL DEFAULT CURRENT_DATE,
  claimed_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  approved_amount NUMERIC(14,2),
  approved_date DATE,
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','invoiced','partial_paid','paid')),
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS output_claim_items (
  id SERIAL PRIMARY KEY,
  claim_id INTEGER NOT NULL REFERENCES output_claims(id) ON DELETE CASCADE,
  zone_id INTEGER NOT NULL REFERENCES zones(id),
  quantity NUMERIC(12,2) NOT NULL DEFAULT 0,
  unit_price NUMERIC(14,2) NOT NULL DEFAULT 0,
  amount NUMERIC(14,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  claim_id INTEGER REFERENCES output_claims(id),
  invoice_no TEXT NOT NULL,
  invoice_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  tax_rate NUMERIC(6,2) NOT NULL DEFAULT 0,
  company_id INTEGER REFERENCES companies(id),
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  claim_id INTEGER REFERENCES output_claims(id),
  pay_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method TEXT,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  worker_id INTEGER NOT NULL REFERENCES workers(id),
  project_id INTEGER NOT NULL REFERENCES projects(id),
  zone_id INTEGER REFERENCES zones(id),
  work_date DATE NOT NULL,
  days NUMERIC(4,2) NOT NULL CHECK (days > 0),
  daily_wage NUMERIC(14,2) NOT NULL DEFAULT 0,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attendance_project ON attendance(project_id);

CREATE TABLE IF NOT EXISTS wage_payments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  team_id INTEGER REFERENCES teams(id),
  worker_id INTEGER REFERENCES workers(id),
  pay_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  pay_type TEXT NOT NULL CHECK (pay_type IN ('wage','advance')),
  method TEXT,
  handler_user_id INTEGER REFERENCES users(id),
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS deductions (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  claim_id INTEGER REFERENCES output_claims(id),
  team_id INTEGER NOT NULL REFERENCES teams(id),
  worker_id INTEGER REFERENCES workers(id),
  person_name TEXT NOT NULL,
  deduct_type TEXT NOT NULL DEFAULT '罚款/扣款',
  deduct_date DATE NOT NULL DEFAULT CURRENT_DATE,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_deductions_project ON deductions(project_id);
CREATE INDEX IF NOT EXISTS idx_deductions_claim ON deductions(claim_id);

CREATE TABLE IF NOT EXISTS material_advances (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  advance_date DATE NOT NULL DEFAULT CURRENT_DATE,
  item_name TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  payer TEXT,
  reclaimable BOOLEAN NOT NULL DEFAULT FALSE,
  reclaimed BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  claim_id INTEGER REFERENCES output_claims(id),
  zone_id INTEGER REFERENCES zones(id),
  doc_type TEXT NOT NULL CHECK (doc_type IN ('contract','agreement','change','drawing','approval','invoice','photo','other')),
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT,
  uploaded_by INTEGER REFERENCES users(id),
  is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  project_id INTEGER REFERENCES projects(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_json JSONB,
  after_json JSONB,
  ip TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
