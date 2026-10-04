# Repository Guidelines

## Project Structure & Module Organization

Market Font Lab은 Next.js 16, React 19, TypeScript 기반의 대조시장 폰트 체험 앱입니다.

- `src/app/`: App Router 페이지와 전역 스타일. `/`는 랜딩, `/experience`는 폰트 체험, `/saved-memos`는 저장된 메모 목록입니다.
- `src/lib/memos.ts`: Tauri SQLite에 저장·조회하는 클라이언트 서비스입니다. `memo-schema.ts`는 브라우저용 타입과 Zod 검증입니다.
- `src-tauri/`: Rust 앱, SQLite migration, capabilities, 아이콘과 NSIS 배포 설정입니다.
- `src/components/ui/`: Radix UI 기반 공용 컴포넌트입니다. 일반 컴포넌트는 `src/components/`, React Hooks는 `src/hooks/`에 둡니다.
- `src/lib/db/`, `scripts/`, `drizzle/`: Node.js 전용 기존 DB migration·이전·백업 도구입니다. 화면에서 import하지 않습니다.
- `public/images/`, `public/fonts/`: SVG 이미지와 폰트 파일입니다.
- `docs/PRD.md`, `docs/TRD.md`: 요구사항 문서입니다. `_legacy/`는 이전 코드이므로 신규 기능은 `src/`에 구현합니다.

## Build, Test, and Development Commands

저장소 루트에서 npm을 사용합니다. 의존성 변경 시 `package-lock.json`도 함께 갱신합니다.

- `npm ci`: lockfile에 지정된 의존성을 설치합니다.
- `npm run app:dev`: 개발용 Next.js 서버와 Tauri 앱을 실행합니다. `npm run dev`는 화면 미리보기만 제공합니다.
- `npm run build`: DB 없이 `out/`에 정적 화면을 생성합니다.
- `npm run app:build`: Windows release 실행 파일과 NSIS installer를 만듭니다.
- `npm run app:test`: Rust SQLx 테스트를 실행합니다.
- `npm run app:smoke`: static build 후 격리된 Windows WebView2에서 오프라인 저장·재실행을 검사합니다.
- `npm run lint`: ESLint의 Next.js Core Web Vitals와 TypeScript 규칙을 검사합니다.
- `npx tsc --noEmit`: TypeScript 타입을 검사합니다.
- `npm test`: 임시 SQLite 파일에서 저장·조회 및 오류 처리를 검사합니다.
- `npm run db:migrate`: DB 파일을 준비하고 미적용 migration을 실행합니다.
- `npm run db:generate`: schema 변경에 따른 migration을 생성합니다.
- `npm run db:import-desktop`: 최초 실행 전 기존 DB를 앱 디렉터리로 이전합니다. 대상 파일은 덮어쓰지 않습니다.
- `npm run db:backup-desktop -- <파일.sqlite>`: 현재 앱 DB를 백업합니다. `db:backup`은 이전 버전 DB를 백업합니다.

## Coding Style & Naming Conventions

TypeScript strict mode와 `@/*` import alias를 유지합니다. 파일명은 `save-memo.ts`, `use-toast.ts`처럼 kebab-case를, React 컴포넌트는 PascalCase를, 함수와 변수는 camelCase를 사용합니다.

수정하는 파일의 스타일을 따릅니다. 앱 페이지와 메모 서비스는 주로 4칸, 공용 UI는 2칸 들여쓰기를 사용하며 따옴표와 세미콜론도 기존 형식을 유지합니다. 별도 Prettier 설정은 없습니다. 스타일은 Tailwind CSS를 사용하고 공용 UI를 재사용합니다. 브라우저 상태와 이벤트가 필요한 컴포넌트에만 `"use client"`를 추가합니다.

## Testing Guidelines

Node.js `node:test`와 `tsx`를 사용하며 테스트는 `tests/*.test.ts`에 둡니다. `npm test`로 실행하고 실제 DB 대신 임시 파일을 사용합니다. 별도 coverage 기준은 없습니다. 변경 후 lint, 타입 검사, static build를 실행하고 기존 오류는 새 오류와 구분합니다. 저장소의 native 변경에는 Rust test와 앱 build도 실행합니다.

수동으로 랜딩 이동, 폰트·색상 조절, 작성자 입력, 메모 저장과 목록 표시를 확인합니다. 모바일 화면, 빈 입력, 저장 실패도 점검합니다. 타이머 변경 시 20초 무활동 홈 복귀와 입력 중 타이머 초기화를 확인합니다. 테스트 도입 시 `*.test.ts` 또는 `*.test.tsx` 명명과 실행 명령을 함께 문서화합니다.

## Commit & Pull Request Guidelines

Git 기록에는 짧은 한국어 변경 요약과 `feat:`, `chore:`, `docs:` 형식이 혼용됩니다. 커밋은 하나의 목적에 집중하고 변경 동작을 명확히 요약합니다.

PR에는 변경 이유, 영향받는 경로, 검증 명령과 결과를 적습니다. 관련 issue가 있으면 연결하고 UI 변경에는 화면 캡처를 첨부합니다. 환경 변수나 DB schema 변경은 별도로 설명합니다.

## Security & Configuration Tips

개발에는 Node.js 24, Rust stable MSVC와 C++ Build Tools가 필요합니다. 설치된 앱은 서버와 인터넷 없이 실행하며 SQLite는 Tauri AppConfig에 보관합니다. `.env.local`의 `SQLITE_DB_PATH`는 기존 DB 도구 전용이며 기본값은 `./data/market-font-lab.sqlite`입니다. 앱 DB migration은 자동 실행합니다. 환경 파일·DB·백업·빌드 도구를 커밋하거나 `public/`에 두지 않습니다. Zod 검증, DOMPurify HTML 제거와 parameter binding을 유지합니다. iPad는 후속 빌드·서명·실기기 검증이 필요합니다.
