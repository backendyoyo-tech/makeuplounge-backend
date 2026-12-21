CREATE TABLE "makeuplounge"."catalogue_services" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(100) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "price_amount" DECIMAL(14,4),
    "price_currency" VARCHAR(3),
    "published" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "catalogue_services_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "catalogue_services_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT "catalogue_services_name_check" CHECK (btrim("name") <> ''),
    CONSTRAINT "catalogue_services_description_check" CHECK (btrim("description") <> ''),
    CONSTRAINT "catalogue_services_price_check" CHECK (
        ("price_amount" IS NULL AND "price_currency" IS NULL)
        OR ("price_amount" IS NOT NULL AND "price_currency" IS NOT NULL
            AND "price_amount" >= 0 AND "price_amount" <> 'NaN'::numeric
            AND "price_currency" ~ '^[A-Z]{3}$')
    )
);

CREATE UNIQUE INDEX "catalogue_services_slug_key"
    ON "makeuplounge"."catalogue_services"("slug");

CREATE INDEX "catalogue_services_published_slug_idx"
    ON "makeuplounge"."catalogue_services"("published", "slug");

ALTER TABLE "makeuplounge"."appointment_enquiries" ADD COLUMN "service_id" UUID;

ALTER TABLE "makeuplounge"."appointment_enquiries"
    ADD CONSTRAINT "appointment_enquiries_service_id_fkey"
        FOREIGN KEY ("service_id") REFERENCES "makeuplounge"."catalogue_services"("id")
        ON DELETE RESTRICT ON UPDATE RESTRICT,
    ADD CONSTRAINT "appointment_enquiries_service_attribution_check"
        CHECK ("service_id" IS NULL OR "service_slug" IS NOT NULL);

CREATE INDEX "appointment_enquiries_service_id_idx"
    ON "makeuplounge"."appointment_enquiries"("service_id");
