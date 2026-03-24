-- Cloud Partner Intelligence Tool — Full Database Schema
-- Run this in the Supabase SQL editor

-- User profiles (extends Supabase auth.users)
CREATE TABLE profiles (
  id UUID REFERENCES auth.users PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT CHECK (role IN ('ae', 'bdm', 'admin')) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- AE to BDM mapping (composite key: ae_email + cloud_partner)
CREATE TABLE ae_bdm_mapping (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  ae_email TEXT NOT NULL,
  ae_name TEXT,
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')) NOT NULL,
  bdm_name TEXT NOT NULL,
  bdm_email TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(ae_email, cloud_partner)
);

-- SKU lookup table
CREATE TABLE sku_lookup (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  sku_code TEXT UNIQUE NOT NULL,
  product_name TEXT NOT NULL,
  azure_marketplace BOOLEAN DEFAULT FALSE,
  azure_marketplace_url TEXT,
  aws_marketplace BOOLEAN DEFAULT FALSE,
  aws_marketplace_url TEXT,
  cosell_eligible_msft BOOLEAN DEFAULT FALSE,
  cosell_eligible_aws BOOLEAN DEFAULT FALSE,
  positioning_copy TEXT,
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Upload batches (audit log for all file uploads)
CREATE TABLE upload_batches (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  file_type TEXT CHECK (file_type IN ('sfdc_export', 'msft_partner_list', 'aws_partner_list', 'sku_table', 'ae_bdm_mapping')) NOT NULL,
  filename TEXT,
  row_count INTEGER,
  uploaded_by TEXT,
  uploaded_at TIMESTAMPTZ DEFAULT NOW(),
  notes TEXT
);

-- SFDC opportunities (from manual export)
CREATE TABLE opportunities (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_name TEXT NOT NULL,
  opportunity_name TEXT NOT NULL,
  stage TEXT,
  arr NUMERIC,
  close_date DATE,
  owner_email TEXT NOT NULL,
  owner_name TEXT,
  cloud_partner_sfdc TEXT,
  sku_code TEXT,
  eb_name TEXT,
  eb_title TEXT,
  eb_email TEXT,
  champion_name TEXT,
  champion_title TEXT,
  champion_email TEXT,
  notes TEXT,
  confidence_tier INTEGER CHECK (confidence_tier IN (1, 2, 3)),
  inferred_cloud_partner TEXT CHECK (inferred_cloud_partner IN ('msft', 'aws', 'both')),
  tier2_signals JSONB,
  ae_confirmed BOOLEAN DEFAULT FALSE,
  ae_confirmed_at TIMESTAMPTZ,
  ae_confirmed_by TEXT,
  upload_batch_id UUID REFERENCES upload_batches(id),
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partner managed account lists
CREATE TABLE partner_accounts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')) NOT NULL,
  account_name TEXT NOT NULL,
  pdm_name TEXT,
  pdm_email_raw TEXT,
  pdm_email TEXT,
  domain TEXT,
  upload_batch_id UUID REFERENCES upload_batches(id),
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Fuzzy match results between opportunities and partner accounts
CREATE TABLE account_matches (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID REFERENCES opportunities(id),
  partner_account_id UUID REFERENCES partner_accounts(id),
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')) NOT NULL,
  match_score NUMERIC,
  match_method TEXT CHECK (match_method IN ('exact', 'domain', 'fuzzy', 'manual')),
  status TEXT CHECK (status IN ('auto_confirmed', 'pending_review', 'confirmed', 'rejected')) NOT NULL,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Outbound email activity log
CREATE TABLE email_activity (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID REFERENCES opportunities(id),
  ae_email TEXT NOT NULL,
  to_email TEXT NOT NULL,
  to_name TEXT,
  cc_email TEXT,
  cc_name TEXT,
  subject TEXT,
  body TEXT,
  template_used TEXT CHECK (template_used IN ('A', 'B')),
  send_mode TEXT CHECK (send_mode IN ('gmail_oauth', 'google_doc')),
  confidence_tier INTEGER,
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')),
  gmail_message_id TEXT,
  google_doc_url TEXT,
  sent_at TIMESTAMPTZ DEFAULT NOW()
);

-- Manual notes per account
CREATE TABLE account_notes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID REFERENCES opportunities(id),
  author_email TEXT,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable Row Level Security on all tables
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE ae_bdm_mapping ENABLE ROW LEVEL SECURITY;
ALTER TABLE sku_lookup ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE partner_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_activity ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_notes ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Allow authenticated users to read all data
CREATE POLICY "Authenticated users can read profiles" ON profiles FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read ae_bdm_mapping" ON ae_bdm_mapping FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read sku_lookup" ON sku_lookup FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read upload_batches" ON upload_batches FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read opportunities" ON opportunities FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read partner_accounts" ON partner_accounts FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read account_matches" ON account_matches FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read email_activity" ON email_activity FOR SELECT USING (auth.role() = 'authenticated');
CREATE POLICY "Authenticated users can read account_notes" ON account_notes FOR SELECT USING (auth.role() = 'authenticated');

-- Write policies: use service role key for server-side mutations (bypasses RLS)
-- AEs can update their own opportunity confirmations
CREATE POLICY "AEs can confirm tier2 tags" ON opportunities FOR UPDATE USING (
  owner_email = (SELECT email FROM profiles WHERE id = auth.uid())
);

-- Users can insert their own email activity
CREATE POLICY "Users can insert email_activity" ON email_activity FOR INSERT WITH CHECK (
  ae_email = (SELECT email FROM profiles WHERE id = auth.uid())
);

-- Users can insert account notes
CREATE POLICY "Users can insert account_notes" ON account_notes FOR INSERT WITH CHECK (
  author_email = (SELECT email FROM profiles WHERE id = auth.uid())
);
