-- Encrypt stored AI conversation text using the existing AES-GCM envelope format.
-- This demo database contains no real conversation data at the time of this migration.
ALTER TABLE org_chat_messages RENAME COLUMN content TO content_ciphertext;
ALTER TABLE org_chat_conversations RENAME COLUMN memory_summary TO memory_summary_ciphertext;
