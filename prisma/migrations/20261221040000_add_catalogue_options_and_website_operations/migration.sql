ALTER TABLE makeuplounge.catalogue_services
  ADD COLUMN category VARCHAR(32),
  ADD COLUMN variants JSONB,
  ADD CONSTRAINT catalogue_services_category_check
    CHECK (category IS NULL OR category IN ('bridal', 'side-bride', 'pre-bride', 'groom', 'pre-groom', 'other')),
  ADD CONSTRAINT catalogue_services_variants_check
    CHECK (variants IS NULL OR (jsonb_typeof(variants) = 'array' AND price_amount IS NULL));

ALTER TABLE makeuplounge.appointment_enquiries
  ADD COLUMN service_variant VARCHAR(100),
  ADD COLUMN service_variant_label VARCHAR(120),
  ADD CONSTRAINT appointment_enquiries_service_variant_check CHECK (
    (service_variant IS NULL AND service_variant_label IS NULL)
    OR (service_id IS NOT NULL AND service_variant IS NOT NULL AND service_variant_label IS NOT NULL)
  );

CREATE TABLE makeuplounge.site_media (
  id UUID PRIMARY KEY,
  kind VARCHAR(12) NOT NULL,
  mime_type VARCHAR(32) NOT NULL,
  bytes INTEGER NOT NULL,
  uploaded_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT site_media_upload_check CHECK (
    (kind = 'photo' AND mime_type IN ('image/jpeg', 'image/png', 'image/webp') AND bytes BETWEEN 1 AND 10485760)
    OR (kind = 'reel' AND mime_type IN ('video/mp4', 'video/webm') AND bytes BETWEEN 1 AND 83886080)
  )
);

CREATE TABLE makeuplounge.site_page_media (
  page_key VARCHAR(32) NOT NULL,
  media_id UUID NOT NULL,
  PRIMARY KEY (page_key, media_id),
  FOREIGN KEY (page_key) REFERENCES makeuplounge.site_pages(page_key) ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY (media_id) REFERENCES makeuplounge.site_media(id) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX site_page_media_media_id_idx ON makeuplounge.site_page_media(media_id);

CREATE TABLE makeuplounge.contact_queries (
  id UUID PRIMARY KEY,
  submission_key UUID NOT NULL,
  request_fingerprint VARCHAR(64) NOT NULL,
  name VARCHAR(100) NOT NULL CHECK (btrim(name) <> ''),
  email VARCHAR(254),
  phone VARCHAR(40),
  subject VARCHAR(140) NOT NULL CHECK (btrim(subject) <> ''),
  message VARCHAR(2000) NOT NULL CHECK (btrim(message) <> ''),
  created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at TIMESTAMPTZ(3),
  CONSTRAINT contact_queries_contact_check CHECK (
    (email IS NOT NULL AND btrim(email) <> '') OR (phone IS NOT NULL AND btrim(phone) <> '')
  )
);
CREATE UNIQUE INDEX contact_queries_submission_key_key ON makeuplounge.contact_queries(submission_key);
CREATE INDEX contact_queries_created_at_id_idx ON makeuplounge.contact_queries(created_at DESC, id DESC);
