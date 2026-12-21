-- Provision the roles required by registration on every database.
INSERT INTO "roles" ("code", "updated_at")
VALUES
    ('READER', CURRENT_TIMESTAMP),
    ('CONTRIBUTOR', CURRENT_TIMESTAMP),
    ('EDITOR', CURRENT_TIMESTAMP),
    ('ADMIN', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
