-- sponsorship.sql
-- Campus Connect Sponsorship Marketplace schema. Run AFTER schema.sql.
-- Safe to re-run: every object uses IF NOT EXISTS / DROP IF EXISTS.
-- Money is integer rupees. "Estimated" and "verified" numbers live in separate columns.

SET client_min_messages = warning;

-- 1. Third platform role: Swiggy verifier (cannot be self-registered; see auth.js)
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('customer','restaurant','verifier'));

CREATE TABLE IF NOT EXISTS colleges (
  id                  SERIAL PRIMARY KEY,
  name                VARCHAR(150) NOT NULL,
  city                VARCHAR(100) NOT NULL,
  location            VARCHAR(200),
  created_by          INT REFERENCES users(id) ON DELETE SET NULL,
  verification_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                      CHECK (verification_status IN ('PENDING','VERIFIED','REJECTED')),
  verifier_note       TEXT,
  verified_by         INT REFERENCES users(id) ON DELETE SET NULL,
  verified_at         TIMESTAMP,
  created_at          TIMESTAMP DEFAULT NOW()
);

-- Student organiser = existing 'customer' user + this sub-profile (one college + club each)
CREATE TABLE IF NOT EXISTS organiser_profiles (
  user_id    INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  college_id INT NOT NULL REFERENCES colleges(id),
  club_name  VARCHAR(120) NOT NULL,
  bio        TEXT
);

-- Sponsor settings layered on the existing restaurants table. Ratings come from reviews (AVG on read).
CREATE TABLE IF NOT EXISTS sponsor_profiles (
  restaurant_id        INT PRIMARY KEY REFERENCES restaurants(id) ON DELETE CASCADE,
  budget_min           INT NOT NULL DEFAULT 0 CHECK (budget_min >= 0),
  budget_max           INT NOT NULL DEFAULT 10000,
  preferred_categories TEXT[] NOT NULL DEFAULT '{}',
  preferred_cities     TEXT[] NOT NULL DEFAULT '{}',
  objectives           TEXT[] NOT NULL DEFAULT '{}',   -- SALES, AWARENESS, ACQUISITION, REPEAT
  open_to_sponsorship  BOOLEAN NOT NULL DEFAULT TRUE,
  about                TEXT,
  CHECK (budget_max >= budget_min)
);

-- VERIFIED means discoverable (the brief's separate DISCOVERABLE state is merged into it).
-- A verifier rejection sends the event back to DRAFT with verifier_note set.
CREATE TABLE IF NOT EXISTS events (
  id                     SERIAL PRIMARY KEY,
  organiser_id           INT NOT NULL REFERENCES users(id),
  college_id             INT NOT NULL REFERENCES colleges(id),
  name                   VARCHAR(150) NOT NULL,
  description            TEXT,
  category               VARCHAR(50) NOT NULL,
  venue                  VARCHAR(200),
  city                   VARCHAR(100) NOT NULL,
  event_date             DATE NOT NULL,
  expected_footfall      INT NOT NULL CHECK (expected_footfall > 0),  -- ESTIMATE from organiser
  verified_registrations INT CHECK (verified_registrations >= 0),     -- VERIFIED, null until reviewed
  funding_needed         INT NOT NULL CHECK (funding_needed > 0),
  audience_notes         TEXT,
  status                 VARCHAR(30) NOT NULL DEFAULT 'DRAFT'
                         CHECK (status IN ('DRAFT','PENDING_VERIFICATION','VERIFIED','CLOSED','CANCELLED')),
  verifier_note          TEXT,
  created_at             TIMESTAMP DEFAULT NOW(),
  updated_at             TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS event_evidence (
  id            SERIAL PRIMARY KEY,
  event_id      INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  type          VARCHAR(30) NOT NULL CHECK (type IN
                ('COLLEGE_PROOF','PAST_FOOTFALL','PAST_SPONSOR','REGISTRATIONS','PHOTO','OTHER')),
  title         VARCHAR(150),
  url           TEXT NOT NULL,                       -- link for P0; uploaded file URL later
  review_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                CHECK (review_status IN ('PENDING','APPROVED','REJECTED')),
  reviewer_note TEXT,
  reviewed_by   INT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMP DEFAULT NOW()
);

-- Deliverable templates are a JSONB array, the same shape offer_versions snapshots:
-- [{ type, description, quantity, owner: 'ORGANISER'|'RESTAURANT', due_date, evidence_required }]
CREATE TABLE IF NOT EXISTS sponsorship_packages (
  id                 SERIAL PRIMARY KEY,
  event_id           INT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name               VARCHAR(80) NOT NULL,
  cash_amount        INT NOT NULL DEFAULT 0 CHECK (cash_amount >= 0),
  inkind_description TEXT,
  inkind_value       INT NOT NULL DEFAULT 0 CHECK (inkind_value >= 0),
  description        TEXT,
  deliverables       JSONB NOT NULL DEFAULT '[]'
);

-- Once ACCEPTED, the agreement row owns the rest of the lifecycle.
CREATE TABLE IF NOT EXISTS proposals (
  id               SERIAL PRIMARY KEY,
  event_id         INT NOT NULL REFERENCES events(id),
  restaurant_id    INT NOT NULL REFERENCES restaurants(id),
  package_id       INT REFERENCES sponsorship_packages(id) ON DELETE SET NULL,
  initiated_by     VARCHAR(20) NOT NULL CHECK (initiated_by IN ('ORGANISER','RESTAURANT')),
  status           VARCHAR(30) NOT NULL DEFAULT 'PROPOSAL_SENT'
                   CHECK (status IN ('PROPOSAL_SENT','NEGOTIATION','ACCEPTED','REJECTED','WITHDRAWN','EXPIRED')),
  current_offer_id INT,
  expires_at       TIMESTAMP,
  created_at       TIMESTAMP DEFAULT NOW(),
  updated_at       TIMESTAMP DEFAULT NOW()
);

-- One OPEN thread per event + restaurant pair; a rejected organiser may propose again.
CREATE UNIQUE INDEX IF NOT EXISTS uq_proposals_open_pair ON proposals(event_id, restaurant_id)
  WHERE status IN ('PROPOSAL_SENT','NEGOTIATION');

-- Append-only: application code never UPDATEs or DELETEs these rows.
CREATE TABLE IF NOT EXISTS offer_versions (
  id                 SERIAL PRIMARY KEY,
  proposal_id        INT NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
  version_no         INT NOT NULL,
  sender_role        VARCHAR(20) NOT NULL CHECK (sender_role IN ('ORGANISER','RESTAURANT')),
  sender_id          INT NOT NULL REFERENCES users(id),
  cash_amount        INT NOT NULL DEFAULT 0 CHECK (cash_amount >= 0),
  inkind_description TEXT,
  inkind_value       INT NOT NULL DEFAULT 0 CHECK (inkind_value >= 0),
  deliverables       JSONB NOT NULL DEFAULT '[]',
  message            TEXT,
  action             VARCHAR(20) NOT NULL CHECK (action IN ('PROPOSE','COUNTER','ACCEPT','REJECT','WITHDRAW')),
  created_at         TIMESTAMP DEFAULT NOW(),
  UNIQUE (proposal_id, version_no)
);

ALTER TABLE proposals DROP CONSTRAINT IF EXISTS fk_current_offer;
ALTER TABLE proposals ADD CONSTRAINT fk_current_offer
  FOREIGN KEY (current_offer_id) REFERENCES offer_versions(id);

CREATE TABLE IF NOT EXISTS agreements (
  id                       SERIAL PRIMARY KEY,
  proposal_id              INT UNIQUE NOT NULL REFERENCES proposals(id),
  final_offer_id           INT NOT NULL REFERENCES offer_versions(id),
  final_cash               INT NOT NULL,
  final_inkind_description TEXT,
  final_inkind_value       INT NOT NULL DEFAULT 0,
  organiser_confirmed_at   TIMESTAMP,
  restaurant_confirmed_at  TIMESTAMP,
  status                   VARCHAR(30) NOT NULL DEFAULT 'AWAITING_CONFIRMATION'
                           CHECK (status IN ('AWAITING_CONFIRMATION','CONFIRMED','CAMPAIGN_LIVE',
                                             'DELIVERABLES_UNDER_REVIEW','COMPLETED','REVIEWED','CANCELLED')),
  payment_mode             VARCHAR(30) NOT NULL DEFAULT 'DIRECT',  -- tracked only; payments are P1
  created_at               TIMESTAMP DEFAULT NOW(),
  updated_at               TIMESTAMP DEFAULT NOW()
);

-- Agreed commitments, copied from the final offer when both parties confirm.
CREATE TABLE IF NOT EXISTS deliverables (
  id                SERIAL PRIMARY KEY,
  agreement_id      INT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  type              VARCHAR(40) NOT NULL,
  description       TEXT NOT NULL,
  quantity          INT,
  owner             VARCHAR(20) NOT NULL CHECK (owner IN ('ORGANISER','RESTAURANT')),
  due_date          DATE,
  evidence_required BOOLEAN NOT NULL DEFAULT TRUE,
  status            VARCHAR(30) NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING','EVIDENCE_SUBMITTED','APPROVED','CHANGES_REQUESTED'))
);

CREATE TABLE IF NOT EXISTS deliverable_evidence (
  id             SERIAL PRIMARY KEY,
  deliverable_id INT NOT NULL REFERENCES deliverables(id) ON DELETE CASCADE,
  uploader_id    INT NOT NULL REFERENCES users(id),
  file_url       TEXT,
  link_url       TEXT,
  note           TEXT,
  review_status  VARCHAR(20) NOT NULL DEFAULT 'PENDING'
                 CHECK (review_status IN ('PENDING','APPROVED','CHANGES_REQUESTED')),
  reviewer_note  TEXT,
  created_at     TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS campaigns (
  id           SERIAL PRIMARY KEY,
  agreement_id INT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  type         VARCHAR(30) NOT NULL CHECK (type IN ('COUPON','SPONSORED_MEAL','FOOD_STALL','EVENT_OFFER')),
  title        VARCHAR(120) NOT NULL,
  coupon_code  VARCHAR(30),
  start_date   DATE,
  end_date     DATE,
  status       VARCHAR(20) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','LIVE','ENDED'))
);

-- The single analytics store. Demo rows use source 'DEMO_SAMPLE'; a real Swiggy feed
-- would write 'SWIGGY_TRANSACTIONS' rows here.
CREATE TABLE IF NOT EXISTS campaign_metrics (
  id           SERIAL PRIMARY KEY,
  campaign_id  INT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  metric_name  VARCHAR(40) NOT NULL CHECK (metric_name IN
               ('COUPON_REDEMPTIONS','NEW_CUSTOMERS','ORDERS','SALES','REPEAT_PURCHASES',
                'IMPRESSIONS','REACH','QR_SCANS')),
  value        NUMERIC NOT NULL,
  source       VARCHAR(40) NOT NULL CHECK (source IN ('SWIGGY_TRANSACTIONS','MANUAL','DEMO_SAMPLE')),
  quality      VARCHAR(12) NOT NULL CHECK (quality IN ('VERIFIED','ESTIMATED')),
  period_start DATE,
  period_end   DATE,
  recorded_at  TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id           SERIAL PRIMARY KEY,
  agreement_id INT NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  reviewer_id  INT NOT NULL REFERENCES users(id),
  reviewee_id  INT NOT NULL REFERENCES users(id),
  rating       INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment      TEXT,
  created_at   TIMESTAMP DEFAULT NOW(),
  UNIQUE (agreement_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id         SERIAL PRIMARY KEY,
  user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      VARCHAR(150) NOT NULL,
  body       TEXT,
  link       TEXT,
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Indexes on foreign keys and status columns
CREATE INDEX IF NOT EXISTS idx_organiser_college    ON organiser_profiles(college_id);
CREATE INDEX IF NOT EXISTS idx_events_organiser     ON events(organiser_id);
CREATE INDEX IF NOT EXISTS idx_events_college       ON events(college_id);
CREATE INDEX IF NOT EXISTS idx_events_status        ON events(status, event_date);
CREATE INDEX IF NOT EXISTS idx_event_evidence_event ON event_evidence(event_id);
CREATE INDEX IF NOT EXISTS idx_packages_event       ON sponsorship_packages(event_id);
CREATE INDEX IF NOT EXISTS idx_proposals_event      ON proposals(event_id);
CREATE INDEX IF NOT EXISTS idx_proposals_restaurant ON proposals(restaurant_id, status);
CREATE INDEX IF NOT EXISTS idx_offers_proposal      ON offer_versions(proposal_id);
CREATE INDEX IF NOT EXISTS idx_agreements_status    ON agreements(status);
CREATE INDEX IF NOT EXISTS idx_deliverables_agree   ON deliverables(agreement_id);
CREATE INDEX IF NOT EXISTS idx_deliv_evidence_deliv ON deliverable_evidence(deliverable_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_agreement  ON campaigns(agreement_id);
CREATE INDEX IF NOT EXISTS idx_metrics_campaign     ON campaign_metrics(campaign_id);
CREATE INDEX IF NOT EXISTS idx_reviews_reviewee     ON reviews(reviewee_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user   ON notifications(user_id, is_read);
