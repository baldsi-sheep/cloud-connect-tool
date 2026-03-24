// Database row types

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: "ae" | "bdm" | "admin";
  created_at: string;
}

export interface AeBdmMapping {
  id: string;
  ae_email: string;
  ae_name: string | null;
  cloud_partner: "msft" | "aws";
  bdm_name: string;
  bdm_email: string;
  uploaded_at: string;
}

export interface SkuLookup {
  id: string;
  sku_code: string;
  product_name: string;
  azure_marketplace: boolean;
  azure_marketplace_url: string | null;
  aws_marketplace: boolean;
  aws_marketplace_url: string | null;
  cosell_eligible_msft: boolean;
  cosell_eligible_aws: boolean;
  positioning_copy: string | null;
  uploaded_at: string;
}

export interface Opportunity {
  id: string;
  account_name: string;
  opportunity_name: string;
  stage: string | null;
  arr: number | null;
  close_date: string | null;
  owner_email: string;
  owner_name: string | null;
  cloud_partner_sfdc: string | null;
  sku_code: string | null;
  eb_name: string | null;
  eb_title: string | null;
  eb_email: string | null;
  champion_name: string | null;
  champion_title: string | null;
  champion_email: string | null;
  notes: string | null;
  confidence_tier: 1 | 2 | 3 | null;
  inferred_cloud_partner: "msft" | "aws" | "both" | null;
  tier2_signals: Tier2Signals | null;
  ae_confirmed: boolean;
  ae_confirmed_at: string | null;
  ae_confirmed_by: string | null;
  upload_batch_id: string | null;
  uploaded_at: string;
}

export interface Tier2Signals {
  sku_hit: boolean;
  sku_partners: string[];
  keywords_msft: string[];
  keywords_aws: string[];
}

export interface PartnerAccount {
  id: string;
  cloud_partner: "msft" | "aws";
  account_name: string;
  pdm_name: string | null;
  pdm_email_raw: string | null;
  pdm_email: string | null;
  domain: string | null;
  upload_batch_id: string | null;
  uploaded_at: string;
}

export interface AccountMatch {
  id: string;
  opportunity_id: string;
  partner_account_id: string;
  cloud_partner: "msft" | "aws";
  match_score: number | null;
  match_method: "exact" | "domain" | "fuzzy" | "manual" | null;
  status: "auto_confirmed" | "pending_review" | "confirmed" | "rejected";
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface UploadBatch {
  id: string;
  file_type: "sfdc_export" | "msft_partner_list" | "aws_partner_list" | "sku_table" | "ae_bdm_mapping";
  filename: string | null;
  row_count: number | null;
  uploaded_by: string | null;
  uploaded_at: string;
  notes: string | null;
}

export interface EmailActivity {
  id: string;
  opportunity_id: string;
  ae_email: string;
  to_email: string;
  to_name: string | null;
  cc_email: string | null;
  cc_name: string | null;
  subject: string | null;
  body: string | null;
  template_used: "A" | "B" | null;
  send_mode: "gmail_oauth" | "google_doc" | null;
  confidence_tier: number | null;
  cloud_partner: "msft" | "aws" | null;
  gmail_message_id: string | null;
  google_doc_url: string | null;
  sent_at: string;
}

export interface AccountNote {
  id: string;
  opportunity_id: string;
  author_email: string | null;
  note: string;
  created_at: string;
}

// Tiering result type
export interface TierResult {
  tier: 1 | 2 | 3;
  inferred_cloud_partner: "msft" | "aws" | "both" | null;
  signals: Tier2Signals | null;
}

// Upload file types
export type FileType = UploadBatch["file_type"];

// Column mapping for uploads
export interface ColumnMapping {
  [expectedField: string]: string; // maps expected field name to user's column name
}
