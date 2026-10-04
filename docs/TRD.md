# Technical Requirements Document: Market Font Lab

## 1. 운영 목표

Windows에 설치하여 서버 기동이나 인터넷 연결 없이 폰트를 체험하고 메모를 SQLite에 자동 저장한다.
PC·iPad의 메모는 기기별로 독립 보관한다. iPad 빌드·서명·실기기 검증은 후속 단계다.

## 2. 실행 아키텍처

```text
Tauri WebView
  └─ Next.js static export (out/, React 19, Tailwind CSS, local SVG/fonts)
       └─ 메모 서비스 (Zod validation + DOMPurify)
            └─ Tauri IPC → SQL plugin (SQLx) → local SQLite
```

- Next.js는 build 시 정적 화면을 생성한다. 사용자 실행 시 Next.js/Node.js 서버를 사용하지 않는다.
- 이미지 최적화 API는 사용하지 않으며 public assets를 앱에 포함한다.
- 화면 경로는 /, /experience/, /saved-memos/를 유지한다.
- 앱 identifier는 `com.marketfontlab.app`으로 고정한다.
- DB는 Tauri AppConfig 디렉터리의 `market-font-lab.sqlite`에 저장한다.
- Windows 경로는 `%APPDATA%\com.marketfontlab.app\market-font-lab.sqlite`이다.
- 일반 브라우저에서는 DB 기능을 제공하지 않는다. browser storage로 대체하지 않는다.

## 3. 메모 서비스 계약

### saveMemo(formData: FormData)

입력: content, styles(JSON), bgColor, authorName.
Zod 검증 → DOMPurify로 HTML 제거 및 plain text 변환 → UUID/UTC ISO 시각 생성 → parameterized INSERT 순서로 처리한다.
DB 쓰기가 완료된 뒤 `{ success: true, data: SavedMemoRow[] }`를 반환한다.
성공 row의 bg_color, author_name, created_at은 기존 snake_case 이름을 유지한다.
실패 시 `{ success: false, error: string }`을 반환하며 원본 입력을 초기화하지 않는다.

### getMemos(): Promise<Memo[]>

SQLite TEXT JSON을 styles 객체로 변환·검증하여 camelCase 필드로 반환한다.
created_at 내림차순, 동일 시각은 id 내림차순이며 결과 수 제한은 없다.
화면은 로딩·빈 목록·조회 실패·재시도를 구분한다. 실패를 빈 목록으로 표시하지 않는다.

## 4. SQLite schema와 migration

`memos`: id TEXT PRIMARY KEY NOT NULL, content TEXT NOT NULL, styles TEXT NOT NULL,
bg_color TEXT NOT NULL, author_name TEXT NULL, created_at TEXT NOT NULL.
created_at index를 유지한다. styles는 JSON 문자열로 저장하며 font size 16–72px, hex color,
normal/bold, normal/italic, lineHeight 0.8–2.0, em letterSpacing만 허용한다.

Tauri SQL plugin은 최초 DB load 시 transaction 안에서 versioned migration을 적용한다.
초기 CREATE TABLE/INDEX는 IF NOT EXISTS를 사용해 이전 DB를 보존한다.
앱 시작 시 read-only schema/integrity 검사 결과를 보관하고, 실패한 DB는 연결·migration을 차단한다.
DB 오류는 화면에서 저장·조회 실패로 알린다. SQLx 기본 synchronous FULL과 5초 busy timeout을 사용한다.

## 5. 이전·백업과 개발 도구

- Node.js 24의 better-sqlite3/Drizzle은 기존 DB migration·이전·백업·테스트 도구에만 사용한다.
- `db:import-desktop`는 SQLITE_DB_PATH 원본을 AppConfig로 이전하며 원본을 read-only로 연다.
- SQLite backup API로 committed WAL을 포함한 일관된 snapshot을 생성한다.
- 출력 경로는 exclusive creation으로 예약하며 기존 DB는 덮어쓰지 않는다.
- 손상·비호환 source는 거부한다. 이전 후 integrity/schema를 확인한다.
- `db:backup-desktop`은 현재 앱 DB, `db:backup`은 이전 버전의 DB를 백업한다.
- DB/WAL/SHM/백업 및 .env.local은 Git과 앱 assets에서 제외한다.

## 6. Windows 배포와 후속 iPad

Tauri 2의 NSIS installer에 정적 화면과 폰트·이미지를 포함한다.
WebView2 offlineInstaller를 함께 배포해 인터넷 없는 설치를 지원한다.
빌드 도구·의존성의 최초 다운로드에는 네트워크가 필요하지만 사용자 앱 실행에는 필요하지 않다.
앱 DB는 설치 폴더와 분리해 업데이트 후 보존한다.

Rust library에 mobile entry point를 제공하고 플랫폼 공용 SQL plugin을 사용한다.
iPad는 Mac·Xcode·서명 환경 확보 후 별도 build와 실기기 검증을 진행한다.
기기 간 자동 동기화, 웹 배포와 이미지 다운로드는 이번 작업 범위 밖이다.

## 7. 검증 기준

임시 SQLite로 입력 검증, HTML 제거, 한국어·줄바꿈·스타일, NULL 작성자, 최신순 조회, persistence,
반복 migration, 오류, WAL 이전, source 보존, 덮어쓰기 거부와 backup/restore를 확인한다.
Rust SQLx로 초기·반복 migration과 비호환 schema 차단을 검사한다.
TypeScript, 변경 코드 lint, static export, Rust test, Windows release build와 installer 생성이 통과해야 한다.

사용자 검증: 서버 종료 및 네트워크 차단 상태에서 모든 화면, 저장 성공 후 초기화,
앱 재실행 후 이전 메모, 20초 타이머와 입력 중 타이머 초기화, 모바일 크기의 레이아웃을 확인한다.
