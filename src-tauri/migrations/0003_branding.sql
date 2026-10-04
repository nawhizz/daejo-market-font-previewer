-- The native initialization command adds font_id only when it is absent.
-- Imported Node databases may already contain this column.
CREATE TABLE assets (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('font', 'image')),
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE brand_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    settings TEXT NOT NULL
);
INSERT INTO brand_settings VALUES (1, '{"title":"대조시장 폰트 체험","fontName":"은평대조어울림체","fontId":"builtin:daejo","homeBackgroundId":"builtin:home-background","homeButtonId":"builtin:home-button","experienceBannerId":"builtin:experience-banner","placeholder":"은평대조어울림체를 타이핑해보세요. . .","previewText":"은평대조어울림체\n우리 시장, 우리 이야기"}');
