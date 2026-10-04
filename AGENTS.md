# Repository Guidelines

## Project Structure & Module Organization

Market Font Lab은 Next.js 16, React 19, TypeScript 기반의 대조시장 폰트 체험 앱입니다.

- `src/app/`: App Router 페이지와 전역 스타일. `/`는 랜딩, `/experience`는 폰트 체험, `/saved-memos`는 저장된 메모 목록입니다.
- `src/actions/`: 메모 조회·저장을 담당하는 Server Actions입니다.
- `src/components/ui/`: Radix UI 기반 공용 컴포넌트입니다. 일반 컴포넌트는 `src/components/`, React Hooks는 `src/hooks/`에 둡니다.
- `src/lib/`: 유틸리티, SQLite 연결, Drizzle schema와 migration 코드입니다.
- `public/images/`, `public/fonts/`: SVG 이미지와 폰트 파일입니다.
- `docs/PRD.md`, `docs/TRD.md`: 요구사항 문서입니다. `_legacy/`는 이전 코드이므로 신규 기능은 `src/`에 구현합니다.

## Build, Test, and Development Commands

저장소 루트에서 npm을 사용합니다. 의존성 변경 시 `package-lock.json`도 함께 갱신합니다.

- `npm ci`: lockfile에 지정된 의존성을 설치합니다.
- `npm run dev`: 개발 서버를 실행합니다. 기본 주소는 `http://localhost:3000`입니다.
- `npm run build`: production build를 생성합니다.
- `npm start`: 생성된 production build를 실행합니다.
- `npm run lint`: ESLint의 Next.js Core Web Vitals와 TypeScript 규칙을 검사합니다.
- `npx tsc --noEmit`: TypeScript 타입을 검사합니다.
- `npm test`: 임시 SQLite 파일에서 저장·조회 및 오류 처리를 검사합니다.
- `npm run db:migrate`: DB 파일을 준비하고 미적용 migration을 실행합니다.
- `npm run db:generate`: schema 변경에 따른 migration을 생성합니다.
- `npm run db:backup -- <파일.sqlite>`: 새 파일에 DB를 백업합니다.

## Coding Style & Naming Conventions

TypeScript strict mode와 `@/*` import alias를 유지합니다. 파일명은 `save-memo.ts`, `use-toast.ts`처럼 kebab-case를, React 컴포넌트는 PascalCase를, 함수와 변수는 camelCase를 사용합니다.

수정하는 파일의 스타일을 따릅니다. 앱 페이지와 actions는 주로 4칸, 공용 UI는 2칸 들여쓰기를 사용하며 따옴표와 세미콜론도 기존 형식을 유지합니다. 별도 Prettier 설정은 없습니다. 스타일은 Tailwind CSS를 사용하고 공용 UI를 재사용합니다. 브라우저 상태와 이벤트가 필요한 컴포넌트에만 `"use client"`를 추가합니다.

## Testing Guidelines

Node.js `node:test`와 `tsx`를 사용하며 테스트는 `tests/*.test.ts`에 둡니다. `npm test`로 실행하고 실제 DB 대신 임시 파일을 사용합니다. 별도 coverage 기준은 없습니다. 변경 후 lint, 타입 검사, build를 실행하고 기존 오류가 있다면 새 오류와 구분해 기록합니다.

수동으로 랜딩 이동, 폰트·색상 조절, 작성자 입력, 메모 저장과 목록 표시를 확인합니다. 모바일 화면, 빈 입력, 저장 실패도 점검합니다. 타이머 변경 시 20초 무활동 홈 복귀와 입력 중 타이머 초기화를 확인합니다. 테스트 도입 시 `*.test.ts` 또는 `*.test.tsx` 명명과 실행 명령을 함께 문서화합니다.

## Commit & Pull Request Guidelines

Git 기록에는 짧은 한국어 변경 요약과 `feat:`, `chore:`, `docs:` 형식이 혼용됩니다. 커밋은 하나의 목적에 집중하고 변경 동작을 명확히 요약합니다.

PR에는 변경 이유, 영향받는 경로, 검증 명령과 결과를 적습니다. 관련 issue가 있으면 연결하고 UI 변경에는 화면 캡처를 첨부합니다. 환경 변수나 DB schema 변경은 별도로 설명합니다.

## Security & Configuration Tips

Node.js 24에서 실행합니다. `.env.local`의 서버 전용 `SQLITE_DB_PATH`로 DB 경로를 지정하며 기본값은 `./data/market-font-lab.sqlite`입니다. 상대 경로는 저장소 루트 기준입니다. 환경 파일, DB 및 백업 파일을 커밋하거나 `public/`에 두지 않습니다. 앱 시작 전 `npm run db:migrate`를 실행하고, 메모 저장의 Zod 검증과 `sanitize-html` 처리를 유지합니다.
