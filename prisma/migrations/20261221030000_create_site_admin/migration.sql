CREATE TABLE "makeuplounge"."site_pages" (
    "page_key" VARCHAR(32) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "draft_content" JSONB,
    "published_content" JSONB,
    "published_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" VARCHAR(254),
    CONSTRAINT "site_pages_pkey" PRIMARY KEY ("page_key"),
    CONSTRAINT "site_pages_page_key_check" CHECK (
        "page_key" IN ('home', 'our-services', 'bridal-groom', 'our-artists', 'gallery', 'contact')
    ),
    CONSTRAINT "site_pages_publication_check" CHECK (("published_content" IS NULL) = ("published_at" IS NULL)),
    CONSTRAINT "site_pages_version_check" CHECK ("version" >= 0)
);

INSERT INTO "makeuplounge"."site_pages" ("page_key")
VALUES ('home'), ('our-services'), ('bridal-groom'), ('our-artists'), ('gallery'), ('contact');

CREATE TABLE "makeuplounge"."admin_accounts" (
    "email" VARCHAR(254) NOT NULL,
    "password_hash" VARCHAR(256) NOT NULL,
    "credential_version" INTEGER NOT NULL DEFAULT 1,
    "active" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "admin_accounts_pkey" PRIMARY KEY ("email")
);

CREATE TABLE "makeuplounge"."admin_sessions" (
    "token_digest" VARCHAR(64) NOT NULL,
    "account_email" VARCHAR(254) NOT NULL,
    "credential_version" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("token_digest"),
    CONSTRAINT "admin_sessions_account_email_fkey"
        FOREIGN KEY ("account_email") REFERENCES "makeuplounge"."admin_accounts"("email")
        ON DELETE CASCADE ON UPDATE RESTRICT
);

CREATE INDEX "admin_sessions_expires_at_idx" ON "makeuplounge"."admin_sessions"("expires_at");
CREATE INDEX "admin_sessions_account_email_idx" ON "makeuplounge"."admin_sessions"("account_email");
