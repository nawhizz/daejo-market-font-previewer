import { getDesktopDatabase } from "./desktop-db";
import { createMemoService } from "./memo-service";
import { sanitizeMemoContent } from "./sanitize-memo";

const service = createMemoService(getDesktopDatabase, sanitizeMemoContent);

export const { saveMemo, getMemos } = service;
