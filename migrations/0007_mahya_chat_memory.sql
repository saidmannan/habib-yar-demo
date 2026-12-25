-- Durable private AI conversation memory per organization account.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS org_chat_conversations (
 id TEXT PRIMARY KEY,
 organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 title TEXT NOT NULL DEFAULT 'گفتگوی تازه',
 memory_summary TEXT NOT NULL DEFAULT '',
 summary_message_count INTEGER NOT NULL DEFAULT 0 CHECK(summary_message_count >= 0),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 UNIQUE(id,organization_id,user_id)
);
CREATE INDEX IF NOT EXISTS idx_org_chat_conversations_owner
 ON org_chat_conversations(organization_id,user_id,updated_at DESC);
CREATE TABLE IF NOT EXISTS org_chat_messages (
 id TEXT PRIMARY KEY,
 conversation_id TEXT NOT NULL,
 organization_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('user','assistant')),
 content TEXT NOT NULL CHECK(length(content) BETWEEN 1 AND 12000),
 created_at INTEGER NOT NULL,
 FOREIGN KEY(conversation_id,organization_id,user_id)
 REFERENCES org_chat_conversations(id,organization_id,user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_org_chat_messages_history
 ON org_chat_messages(conversation_id,organization_id,user_id,created_at,id);
