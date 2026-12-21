CREATE TABLE "makeuplounge"."appointment_enquiries" (
    "id" UUID NOT NULL,
    "submission_key" UUID NOT NULL,
    "request_fingerprint" VARCHAR(64) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254),
    "phone" VARCHAR(40),
    "source_page" VARCHAR(32) NOT NULL,
    "service_slug" VARCHAR(100),
    "message" VARCHAR(2000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appointment_enquiries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "appointment_enquiries_name_check" CHECK (btrim("name") <> ''),
    CONSTRAINT "appointment_enquiries_contact_check" CHECK (
        ("email" IS NOT NULL AND btrim("email") <> '')
        OR ("phone" IS NOT NULL AND btrim("phone") <> '')
    ),
    CONSTRAINT "appointment_enquiries_source_page_check" CHECK (
        "source_page" IN ('home', 'our-services', 'bridal-groom', 'our-artists', 'gallery', 'contact')
    )
);

CREATE UNIQUE INDEX "appointment_enquiries_submission_key_key"
    ON "makeuplounge"."appointment_enquiries"("submission_key");

CREATE INDEX "appointment_enquiries_created_at_id_idx"
    ON "makeuplounge"."appointment_enquiries"("created_at" DESC, "id" DESC);
