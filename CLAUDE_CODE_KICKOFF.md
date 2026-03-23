# Cloud Partner Intelligence Tool — Claude Code Kickoff

## What you're building

A multi-user web app that powers co-sell motions between an internal sales team and cloud partners (Microsoft and AWS). It ingests spreadsheet data, fuzzy-matches accounts, infers cloud partner fit using a three-tier confidence model, and generates personalised outreach emails sent via Gmail OAuth or exported to Google Doc.

---

## Stack — use exactly this, no variations

- **Framework:** Next.js 14 (App Router)
- **Database:** Supabase (Postgres + Auth + Storage)
- **Hosting:** Vercel
- **Auth:** Supabase Auth with Google Workspace OAuth provider
- **Email:** Gmail API via OAuth 2.0 (Google Cloud Console app — approval in progress)
- **Google Doc export:** Google Drive API (same OAuth app as Gmail)
- **AI:** Anthropic Claude API (claude-sonnet-4-20250514) — used for SKU copy enhancement and Notes inference
- **File parsing:** papaparse (CSV), xlsx (Excel)
- **Fuzzy matching:** fuse.js or rapidfuzz-js
- **Styling:** Tailwind CSS + shadcn/ui
- **Language:** TypeScript throughout

---

## Users & Auth

Single Google Workspace OAuth login flow covers three things simultaneously:
1. App login (Supabase Auth)
2. Gmail API access (send emails / create drafts)
3. Google Drive API access (create Google Docs)

**User roles — store on the profile table:**
- `ae` — Account Executive. Views their own opportunities, confirms Tier 2 tags, generates and sends emails.
- `bdm` — Internal Business Development Manager. Views activity across all AEs they are mapped to.
- `admin` — Sales Ops. Runs all data uploads and manages the match review queue. Single user in v1.

---

## Database Schema — build these tables exactly

```sql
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
  positioning_copy TEXT,         -- raw copy from product marketing
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- SFDC opportunities (from manual export)
CREATE TABLE opportunities (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  account_name TEXT NOT NULL,
  opportunity_name TEXT NOT NULL,
  stage TEXT,
  arr NUMERIC,
  close_date DATE,
  owner_email TEXT NOT NULL,     -- join key to ae_bdm_mapping
  owner_name TEXT,
  cloud_partner_sfdc TEXT,       -- raw value from SFDC field (may be blank)
  sku_code TEXT,
  eb_name TEXT,
  eb_title TEXT,
  eb_email TEXT,
  champion_name TEXT,
  champion_title TEXT,
  champion_email TEXT,
  notes TEXT,
  -- Tier assigned by the tool
  confidence_tier INTEGER CHECK (confidence_tier IN (1, 2, 3)),
  inferred_cloud_partner TEXT CHECK (inferred_cloud_partner IN ('msft', 'aws', 'both', NULL)),
  tier2_signals JSONB,           -- {sku_hit: bool, keywords_msft: [], keywords_aws: []}
  ae_confirmed BOOLEAN DEFAULT FALSE,
  ae_confirmed_at TIMESTAMPTZ,
  ae_confirmed_by TEXT,
  upload_batch_id UUID,
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Partner managed account lists
CREATE TABLE partner_accounts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')) NOT NULL,
  account_name TEXT NOT NULL,
  pdm_name TEXT,
  pdm_email_raw TEXT,            -- alias for MSFT, full email for AWS
  pdm_email TEXT,                -- normalised full email (tool appends @microsoft.com for MSFT)
  domain TEXT,
  upload_batch_id UUID,
  uploaded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Fuzzy match results between opportunities and partner accounts
CREATE TABLE account_matches (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID REFERENCES opportunities(id),
  partner_account_id UUID REFERENCES partner_accounts(id),
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')) NOT NULL,
  match_score NUMERIC,           -- 0-100
  match_method TEXT CHECK (match_method IN ('exact', 'domain', 'fuzzy', 'manual')),
  status TEXT CHECK (status IN ('auto_confirmed', 'pending_review', 'confirmed', 'rejected')) NOT NULL,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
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

-- Outbound email activity log
CREATE TABLE email_activity (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  opportunity_id UUID REFERENCES opportunities(id),
  ae_email TEXT NOT NULL,
  to_email TEXT NOT NULL,        -- Cloud PDM
  to_name TEXT,
  cc_email TEXT,                 -- Internal BDM
  cc_name TEXT,
  subject TEXT,
  body TEXT,
  template_used TEXT CHECK (template_used IN ('A', 'B')),  -- A = personalised, B = generic
  send_mode TEXT CHECK (send_mode IN ('gmail_oauth', 'google_doc')),
  confidence_tier INTEGER,
  cloud_partner TEXT CHECK (cloud_partner IN ('msft', 'aws')),
  gmail_message_id TEXT,         -- returned by Gmail API on send
  google_doc_url TEXT,           -- returned by Drive API on export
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
```

---

## Five Data Upload Flows — Admin Panel

Build a dedicated `/admin` route with five upload sections, one per file type. Each upload:
1. Accepts CSV or XLSX
2. Shows a column mapping step (user maps their columns to expected fields)
3. Validates required fields and shows errors before import
4. On confirm — inserts rows with a new `upload_batch_id`
5. Displays row count, timestamp, and any warnings after import

### Special logic per file type:

**MSFT Partner List:**
- `pdm_email` = `pdm_email_raw.trim().toLowerCase() + '@microsoft.com'`
- Handle edge cases: already contains @, has trailing spaces, uppercase
- After upload — automatically trigger fuzzy matching against current opportunities

**AWS Partner List:**
- `pdm_email` = `pdm_email_raw.trim().toLowerCase()` (full email, use as-is)
- After upload — automatically trigger fuzzy matching

**SFDC Export:**
- After upload — automatically run Tier assignment (see Tiering Logic below)
- After tiering — automatically run fuzzy matching against current partner lists

**SKU Table:**
- Validate that `sku_code` values don't conflict with existing entries
- After upload — re-run Tier assignment for any opportunities whose tier2_signals reference a SKU

**AE-to-BDM Mapping:**
- Upsert on (ae_email, cloud_partner) — replaces existing mapping entries

---

## Tiering Logic — run server-side after SFDC upload

```typescript
// For each opportunity:

function assignTier(opp: Opportunity, skuTable: SKULookup[]): TierResult {
  // TIER 1 — cloud_partner_sfdc field is populated
  if (opp.cloud_partner_sfdc && opp.cloud_partner_sfdc !== '') {
    return {
      tier: 1,
      inferred_cloud_partner: normalisePartner(opp.cloud_partner_sfdc),
      signals: null
    }
  }

  const signals = { sku_hit: false, sku_partners: [], keywords_msft: [], keywords_aws: [] }

  // Check A — SKU lookup
  const sku = skuTable.find(s => s.sku_code === opp.sku_code)
  if (sku) {
    if (sku.azure_marketplace || sku.cosell_eligible_msft) {
      signals.sku_hit = true
      signals.sku_partners.push('msft')
    }
    if (sku.aws_marketplace || sku.cosell_eligible_aws) {
      signals.sku_hit = true
      signals.sku_partners.push('aws')
    }
  }

  // Check B — Notes keyword scan
  const notes = (opp.notes || '').toLowerCase()
  const msftKeywords = ['azure', 'microsoft', 'teams', 'm365', 'copilot', 'msft', 'azure marketplace', 'csp']
  const awsKeywords = ['aws', 'amazon', 'ec2', 's3', 'govcloud', 'aws marketplace', 'isv accelerate']

  signals.keywords_msft = msftKeywords.filter(k => notes.includes(k))
  signals.keywords_aws = awsKeywords.filter(k => notes.includes(k))

  const msftScore = (signals.sku_partners.includes('msft') ? 2 : 0) + signals.keywords_msft.length
  const awsScore = (signals.sku_partners.includes('aws') ? 2 : 0) + signals.keywords_aws.length

  // TIER 2 — any signals found
  if (msftScore > 0 || awsScore > 0) {
    let inferred: string
    if (msftScore > 0 && awsScore > 0) inferred = 'both'
    else if (msftScore > 0) inferred = 'msft'
    else inferred = 'aws'

    return { tier: 2, inferred_cloud_partner: inferred, signals }
  }

  // TIER 3 — no signals
  return { tier: 3, inferred_cloud_partner: null, signals }
}
```

---

## Fuzzy Matching Logic — run server-side after any upload

```typescript
// For each partner account, find best matching opportunity by account_name
// Steps:
// 1. Normalise: lowercase, trim, strip suffixes (ltd|inc|corp|llc|gmbh|plc|co\b)
// 2. Exact match on normalised name → score 100, method 'exact', status 'auto_confirmed'
// 3. Domain match if both have domain field → score 100, method 'domain', status 'auto_confirmed'  
// 4. Fuse.js token-sort fuzzy match:
//    score >= 90 → status 'auto_confirmed'
//    score 70-89 → status 'pending_review'
//    score < 70  → no match, skip
// Store results in account_matches table
// Do NOT re-match pairs that are already 'confirmed' or 'rejected' in the cache
```

---

## Email Generation — two templates, Claude-enhanced SKU copy

### API route: POST /api/email/generate

**Input:** opportunity_id, cloud_partner ('msft' | 'aws')

**Steps:**
1. Fetch opportunity, partner account match, Cloud PDM details, Internal BDM (from ae_bdm_mapping using owner_email + cloud_partner), SKU lookup
2. Enhance SKU positioning copy via Claude API:
```
System: You are a sales assistant helping write co-sell emails to cloud partner contacts.
        Rewrite the following product positioning copy to be more engaging and conversational.
        Tune it specifically for a [MSFT/AWS] audience — reference their ecosystem where natural.
        Keep it to 2-3 sentences maximum.
User: [raw positioning_copy from SKU table]
```
3. Select template based on whether eb_name is populated (Template A) or blank (Template B)
4. Assemble email fields:
   - `from`: AE's Gmail (from their profile)
   - `to`: Cloud PDM email (from partner_accounts.pdm_email)
   - `cc`: Internal BDM email (from ae_bdm_mapping)
   - `subject`: `Co-sell opportunity — {account_name} [{marketplace signal if applicable}]`
   - `body`: assembled from template + Claude-enhanced SKU copy

**Return:** full draft object for display in Email Composer UI

---

## Email Sending — two modes

### Mode 1: Gmail OAuth Draft
**API route: POST /api/email/send-gmail**
- Use Gmail API `users.drafts.create` (NOT `users.messages.send` — create draft only)
- Store `gmail_message_id` in email_activity
- Scope required: `https://www.googleapis.com/auth/gmail.compose`

### Mode 2: Google Doc Export  
**API route: POST /api/email/export-doc**
- Create a Google Doc via Drive API with:
  - Title: `Co-sell email — {account_name} — {date}`
  - Content: formatted with To / CC / Subject / Body sections, clearly labelled
  - Share with AE's Google account (they already own it via OAuth)
- Store `google_doc_url` in email_activity
- Scope required: `https://www.googleapis.com/auth/drive.file`

---

## Page Structure — build in this order

```
/                       → redirect to /dashboard
/auth/login             → Google OAuth sign-in
/dashboard              → summary stats + last upload dates
/overlap/msft           → MSFT overlap report table
/overlap/aws            → AWS overlap report table  
/overlap/dual           → accounts on both lists
/review/tier2           → Tier 2 confirmation queue (AE)
/review/matches         → Fuzzy match review queue (admin)
/accounts/[id]          → Account Detail — full stitched view + email launcher
/email/compose/[id]     → Email Composer — draft, edit, send or export
/activity               → Global activity log
/admin                  → Admin Panel — all five upload flows
/admin/uploads          → Upload history and timestamps
```

---

## Key UI Behaviours

**Tier badges** — shown on every opportunity row:
- Tier 1: green `✅ Confirmed` 
- Tier 2: amber `🔍 Needs Review` — clicking opens confirm/reject modal
- Tier 3: grey `⬜ Not Detected` — shown only in whitespace view, not main overlap report

**Generate Email button** — on Account Detail:
- Active for Tier 1 always
- Active for Tier 2 only after AE has confirmed the tag
- Disabled with tooltip explanation for unconfirmed Tier 2 and Tier 3

**Email Composer:**
- To and CC fields pre-filled but editable
- If BDM lookup fails → show warning banner, CC field left editable for manual entry
- Two action buttons: `Create Gmail Draft` and `Export to Google Doc`
- Default meeting platform copy: Microsoft Teams

**Admin Panel:**
- Each file type shows: filename, upload date, row count, uploaded by
- Warning banner when any file is > 90 days old (partner lists) or > 30 days old (SFDC export)

---

## Environment Variables needed

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_REDIRECT_URI=
NEXTAUTH_SECRET=
NEXTAUTH_URL=
```

---

## Start here

Scaffold the project in this order:
1. `npx create-next-app@latest cloud-partner-tool --typescript --tailwind --app`
2. Install dependencies: `@supabase/supabase-js @supabase/auth-helpers-nextjs shadcn/ui papaparse xlsx fuse.js @anthropic-ai/sdk googleapis`
3. Set up Supabase client and auth helpers
4. Run the full database schema above in Supabase SQL editor
5. Set up Google Workspace OAuth in Supabase Auth providers
6. Build the Admin Panel upload flow first — it's the foundation everything else depends on
7. Then tiering logic and fuzzy matching as server-side utilities
8. Then the overlap report views
9. Then Account Detail and Email Composer last

Do not build placeholder/mock data. Build against the real schema from the start.
