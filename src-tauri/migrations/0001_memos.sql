CREATE TABLE IF NOT EXISTS memos (
    id TEXT PRIMARY KEY NOT NULL,
    content TEXT NOT NULL,
    styles TEXT NOT NULL,
    bg_color TEXT NOT NULL,
    author_name TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memos_created_at ON memos (created_at);
