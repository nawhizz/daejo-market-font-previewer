CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    styles TEXT NOT NULL,
    bg_color TEXT NOT NULL
);
INSERT OR IGNORE INTO app_settings (id, styles, bg_color) VALUES (
    1,
    '{"color":"#212121","fontSize":"56px","fontWeight":"normal","fontStyle":"normal","lineHeight":1.5,"letterSpacing":"0em"}',
    '#FFFFFF'
);
