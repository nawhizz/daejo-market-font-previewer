# Technical Requirements Document (TRD): 대조시장 폰트 체험 웹페이지

## 1. 기술 개요 (Technical Overview)

- **프로젝트 목표:** PRD의 비즈니스 목표(폰트 홍보)를 달성하기 위해, 빠르고 안정적이며 iPad에 최적화된 인터랙티브 웹 애플리케이션을 구축한다.
    
- **핵심 기술 과제:**
    - ✅ Next.js App Router 기반의 최신 웹 아키텍처 구축
    - ✅ 웹폰트의 최적화된 로딩 (FOUC 방지) - @font-face 및 Next.js Font Optimization
    - ✅ 사용자 스타일(CSS)을 텍스트와 함께 DB에 저장하고 처리하는 로직 구현 - SQLite TEXT JSON mode 사용
    - ✅ 줄바꿈을 포함한 텍스트 저장 및 표시 - innerText + whitespace-pre-wrap
    - ✅ XSS 공격 방지 - 다층 보안 시스템 구축
        
- **관련 문서:** [docs/PRD.md]
- **현재 상태:** SQLite 로컬 PC·단일 서버 운영 버전 (2026-10-04). 기존 Vercel 배포의 변경은 별도 작업이다.

## 2. 시스템 아키텍처 (System Architecture)

### 실제 구현 아키텍처

```
[User (Browser - iPad)]
         |
         v
[Frontend (Next.js 16 - Local PC / Single Server)]
    - App Router (Server Components + Client Components)
    - Tailwind CSS + Shadcn UI
         |
         v (Server Actions)
[Backend Logic (Next.js Server Actions)]
    - src/actions/*.ts
    - Drizzle ORM
    - sanitize-html
         |
         v (SQL Queries)
[Database (SQLite - local persistent disk)]
    - memos 테이블
```

### 핵심 컴포넌트 설명

- **Frontend (클라이언트):**
  - Next.js 16 (React 19)
  - App Router 구조
  - UI 컴포넌트: Shadcn UI (Radix UI 기반)
  - 스타일링: Tailwind CSS
  - 폰트: DaejoMarket-Regular.ttf (public/fonts/)
  
- **Backend (서버 로직):**
  - Next.js Server Actions (API Routes 대체)
  - ORM: Drizzle (TypeScript-first)
  - 보안: sanitize-html, Zod validation
  
- **Database (데이터베이스):**
  - SQLite + better-sqlite3 (Node.js 24)
  - 스키마 관리: Drizzle ORM
  - 마이그레이션: Drizzle Kit

### 배포 환경
- **플랫폼:** 로컬 PC 또는 단일 Node.js 서버
- **DB:** 서버의 로컬 영구 디스크에 저장한 SQLite 파일
- **설정:** `SQLITE_DB_PATH`, 기본값 `./data/market-font-lab.sqlite`. 상대 경로는 저장소 루트 기준.
- **연결:** 요청 시 연결, 프로세스 내 재사용, WAL mode, lock timeout 5초, synchronous FULL.
- **운영:** Vercel Functions, 다중 서버와 네트워크 파일시스템 공유는 지원하지 않는다.

## 3. 기술 스택 (Technology Stack)

### 실제 사용 기술 스택

| **구분**       | **기술 / 라이브러리**                          | **선택 사유**                                                |
| :----------- | :--------------------------------------- | :------------------------------------------------------- |
| **프레임워크**    | Next.js 16 (App Router)                  | 최신 React 기능(Server Actions) 활용, SEO 및 성능 최적화              |
| **언어**        | TypeScript                               | 타입 안정성, 유지보수 용이                                        |
| **UI 라이브러리** | React 19                                 | 최신 UI 라이브러리                                            |
| **스타일링**     | Tailwind CSS + Shadcn UI                 | 유틸리티 우선, 컴포넌트 재사용성                                     |
| **아이콘**      | Lucide React                             | 경량, 일관된 디자인                                             |
| **백엔드 로직**   | Next.js Server Actions                   | 별도 API 서버 없이 함수처럼 백엔드 로직 호출 가능                         |
| **ORM**      | Drizzle ORM                              | TypeScript 네이티브, 타입 안전성, 경량                            |
| **데이터베이스**   | SQLite + better-sqlite3                 | 로컬 파일 기반 영속 저장, 별도 DB 서비스 불필요                         |
| **보안**       | sanitize-html, Zod                       | XSS 방지, 입력값 검증                                          |
| **배포**       | 로컬 PC / 단일 Node.js 서버                 | 영구 디스크의 SQLite 파일 사용                                    |

## 4. 데이터 모델 및 관리 (Data Model & Management)

### 테이블 스키마 (Drizzle ORM)

**memos 테이블:**
```typescript
// src/lib/db/schema.ts (예시)
export const memos = sqliteTable("memos", {
  id: text("id").primaryKey().notNull(), // 서버에서 crypto.randomUUID() 생성
  content: text("content").notNull(),
  styles: text("styles", { mode: "json" }).notNull(),
  bgColor: text("bg_color").notNull(),
  authorName: text("author_name"), // 미입력은 NULL
  createdAt: text("created_at").notNull(), // UTC ISO 8601 문자열
}, (table) => [index("idx_memos_created_at").on(table.createdAt)]);
```

### Zod 스키마 검증

기존 입력 검증 규칙은 유지한다. Drizzle이 styles의 JSON 직렬화·역직렬화를 처리한다. 최초 초기화 시 빈 DB로 시작한다.

**다층 검증 시스템:**
- **Client:** React State 및 Event Handler에서 1차 검증
- **Server Action:** Zod Schema를 통한 2차 엄격 검증 (Server Actions 내부)

## 5. API 명세 (Server Actions)

Next.js Server Actions를 사용하므로 전통적인 REST API 엔드포인트 대신 함수 시그니처로 정의됩니다.

### 1. saveMemo (메모 저장)

- **Input:** `FormData` (content, styles(JSON), bgColor, authorName)
- **Process:**
  1. Zod Validation
  2. sanitize-html (XSS 방지)
  3. DB Insert via Drizzle
- **Output:** `{ success: true, data: SavedMemoRow[] }` 또는 `{ success: false, error: string }`. 성공 배열은 기존 snake_case 컬럼명을 유지한다. DB 내부 오류는 서버 로그에만 남긴다.

### 2. getMemos (메모 목록 조회)

- **Input:** 없음 (Pagination 추후 추가 가능)
- **Output:** `Memo[]` (camelCase 필드, styles 객체, createdAt 문자열). 작성 시각 내림차순으로 전체 목록을 반환한다.

## 6. 주요 비기능 요구사항 (Key Non-Functional Requirements)

### 보안 (구현 완료)

**다층 XSS 방지 시스템:**
1. **Zod Validation:** 입력 데이터의 타입과 포맷을 엄격하게 검증
2. **Sanitize-html:** 저장 전 HTML 태그 제거
3. **React Escaping:** 렌더링 시 자동 이스케이프

### 성능 (달성됨)

**웹폰트 최적화:**
- `next/font` 또는 CSS `@font-face` 사용
- `font-display: swap`으로 FOUC 최소화

**이미지 최적화:**
- SVG 포맷 사용으로 해상도 독립적 선명함 제공
- `next/image` 컴포넌트 활용

### 안정성
- **에러 핸들링:** Server Actions 내 `try-catch` 블록 및 클라이언트 `toast` 알림
- **타입 안정성:** End-to-End TypeScript 적용 (DB ~ Client)

## 7. 프론트엔드 아키텍처

### 디렉토리 구조

```
src/
├── app/
│   ├── page.tsx             # 홈 (랜딩)
│   ├── experience/          # 체험 페이지 (에디터)
│   │   └── page.tsx
│   ├── saved-memos/         # 저장된 메모 목록
│   │   └── page.tsx
│   ├── layout.tsx           # Root Layout
│   └── globals.css          # 전역 스타일
├── components/
│   └── ui/                  # Shadcn UI 컴포넌트
├── lib/
│   └── db/                  # SQLite 연결, schema, 경로 및 migration
├── actions/                 # Server Actions
│   ├── save-memo.ts
│   └── get-memos.ts
└── hooks/
    └── use-toast.ts         # Toast 훅
```

### 주요 컴포넌트

**ExperiencePage (src/app/experience/page.tsx):**
- 상태 관리: `useState` (content, styles, visibility)
- 20초 유휴 타이머 (키오스크 모드)
- 히든 컨트롤 패널 (Ctrl+Shift+P)

**SavedMemosPage (src/app/saved-memos/page.tsx):**
- Server Component로 구현하여 초기 로딩 속도 확보 (또는 Client Component + useEffect)
- Grid Layout

## 8. 개발 및 배포 워크플로우

### 개발
```bash
npm run dev
# 접속: http://localhost:3000
```

### DB 마이그레이션
```bash
npm run db:generate # schema 변경 시 SQL과 metadata 생성
npm run db:migrate  # DB 준비 및 미적용 migration 실행
```

### 배포
- 저장소 루트에서 `npm ci`, `npm run db:migrate`, `npm run build`, `npm start` 순서로 실행한다.
- 앱은 DB 파일이나 테이블을 자동 생성하지 않는다. 파일 누락·미초기화 시 `db:migrate`를 안내하는 서버 오류를 기록한다.
- build는 DB 연결과 migration을 실행하지 않는다. CLI는 `.env.local`을 읽고 앱과 같은 DB 경로를 사용한다.
- SQLite와 백업은 Git 및 `public/`에서 제외하고, migration 파일은 Git으로 관리한다.
- 백업: `npm run db:backup -- <새 파일.sqlite>`. 기존 출력 파일은 덮어쓰지 않는다. 복원은 모든 프로세스를 종료하고 새 경로에 파일을 배치한 뒤 `SQLITE_DB_PATH`를 변경한다. 자세한 절차는 README를 따른다.

## 9. 테스트 전략

### 테스트 커버리지

- 자동 테스트: Node.js `node:test` + `tsx`, `tests/*.test.ts`, 실행 명령 `npm test`.
- 임시 파일에서 초기화, 저장·조회, 입력 검증·HTML 제거, 최신순 전체 조회, migration 반복, 재연결, 파일 누락·쓰기 실패와 백업 복원을 확인한다.
- 타입 검사: `npx tsc --noEmit`; production 확인: `npm run build` 후 `npm start`.
- 전체 lint의 기존 오류는 새 오류와 구분하며, 변경 파일은 ESLint 검사에 통과해야 한다.
- ✅ 텍스트 입력 및 편집
- ✅ 스타일 적용 (색상, 크기, 굵기 등)
- ✅ 메모 저장 및 로드
- ✅ 페이지 이동 및 라우팅

---

**문서 관리:**
- 초안: Gemini (2025-11-12)
- 현행화: Replit Agent (2025-11-17)
- SQLite 운영 및 검증 절차 현행화: Codex (2026-10-04)
