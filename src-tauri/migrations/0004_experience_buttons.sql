-- Add only missing keys. Preserve existing selections and invalid JSON for error handling.
UPDATE brand_settings
SET settings = json_insert(settings,
    '$.experienceBackButtonId', 'builtin:experience-back-button',
    '$.experienceMemoButtonId', 'builtin:experience-memo-button',
    '$.experienceSaveButtonId', 'builtin:experience-save-button')
WHERE json_valid(settings);
