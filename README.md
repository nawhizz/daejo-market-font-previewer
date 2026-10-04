# 대조시장체 폰트 체험 (Market Font Lab)

대조시장 폰트를 체험하고 나만의 메시지를 작성할 수 있는 웹 애플리케이션입니다.

![Next.js](https://img.shields.io/badge/Next.js-16.0-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)
![SQLite](https://img.shields.io/badge/SQLite-local-blue)

**Repository**: [https://github.com/nawhizz/daejo-market-font-previewer](https://github.com/nawhizz/daejo-market-font-previewer)

현재 버전은 로컬 PC 또는 단일 서버의 SQLite 파일을 사용합니다.

## ✨ 주요 기능

- 🏠 **반응형 랜딩 페이지**: 대조시장체 브랜딩 이미지가 화면 크기에 맞춰 자동 조정
- 🎯 **정밀한 버튼 클릭**: 홈 화면의 특정 버튼 영역("은평대조어울림체 체험하기") 클릭 시에만 체험 페이지로 이동
- 📱 **반응형 UI**: 화면 크기 변경 시 배경 이미지와 버튼이 동일한 비율로 확대/축소
- ⏱️ **스마트 자동 홈 복귀**: 
  - 20초간 사용자 활동이 없으면 자동으로 랜딩 페이지로 돌아감 (키오스크 모드)
  - **입력 감지 개선**: 텍스트 입력 중(`input`, `keydown` 이벤트 감지)에는 타이머가 지속적으로 초기화되어 작업이 중단되지 않음
- 🎨 **실시간 폰트 미리보기**: 대조시장체를 사용하여 실시간으로 텍스트 스타일 조정
- 🖌️ **다양한 커스터마이징**: 
  - 글자 색상 (7가지 프리셋)
  - 배경 색상 (7가지 프리셋)
  - 글자 크기 (16px ~ 72px)
  - 굵기 (보통/굵게)
  - 스타일 (보통/이탤릭)
- 💾 **스마트 메모 저장**: 
  - 작성한 메시지를 서버의 SQLite 파일에 저장
  - **작성자 이름(From.)** 입력 기능 (가독성 좋은 **Pretendard** 폰트 적용)
  - 저장 성공 시 자동으로 입력창과 스타일 초기화
- 📋 **메모 목록**: 
  - 저장된 모든 메모를 카드 형태로 확인
  - 카드 하단에 작성자 이름 표시 (**Pretendard** 폰트)
  - **향상된 시각 효과**: 
    - 깊이감 있는 부드러운 그림자 효과 (`blur-3xl`)
    - 현실적인 접힌 종이 모서리 효과 (그라데이션 + 드롭 섀도우)
    - 세련된 배경색 (#FDFDFD)

## 🛠️ 기술 스택

### Frontend
- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS v3
- **UI Components**: Radix UI + Shadcn/ui
- **Icons**: Lucide React
- **Fonts**: DaejoMarket (대조시장체), Pretendard (작성자 표시용)

### Backend
- **Database**: SQLite (`better-sqlite3`)
- **ORM**: Drizzle ORM
- **Validation**: Zod
- **Security**: sanitize-html (XSS 방지)

### DevOps
- **Package Manager**: npm
- **Build Tool**: Next.js Turbopack

## 📦 설치 및 실행

### 사전 요구사항

- Node.js 24.x와 npm
- DB 파일을 보관할 로컬 영구 디스크와 쓰기 권한
- Windows에서는 native driver 설치 실패 시 Python과 Visual Studio C++ Build Tools가 필요할 수 있습니다.

### 1. 프로젝트 클론

```bash
git clone https://github.com/nawhizz/daejo-market-font-previewer.git
cd daejo-market-font-previewer
```

### 2. 의존성 설치

```bash
npm ci
```

### 3. 환경 변수 설정

`.env.example`을 참고해 `.env.local`을 생성합니다. 환경 파일이 없어도 아래 기본 경로를 사용합니다.

```env
SQLITE_DB_PATH=./data/market-font-lab.sqlite
```

상대 경로는 저장소 루트 기준입니다. 운영 시에는 배포·재설치로 삭제되지 않는 디렉터리의 절대 경로를 권장합니다. 모든 명령은 저장소 루트에서 실행합니다.

### 4. 데이터베이스 초기화

다음 명령이 DB 디렉터리와 파일을 생성하고 미적용 migration을 실행합니다. 최초 DB는 비어 있습니다. 반복 실행해도 기존 메모는 유지됩니다.

```bash
npm run db:migrate
```

### 5. 개발 서버 실행

```bash
npm run dev
```

브라우저에서 [http://localhost:3000](http://localhost:3000)을 열어 확인하세요.

## 📁 프로젝트 구조

```
MarketFontLab/
├── src/
│   ├── actions/          # Server Actions
│   │   ├── get-memos.ts  # 메모 목록 조회
│   │   └── save-memo.ts  # 메모 저장
│   ├── app/              # Next.js App Router
│   │   ├── page.tsx      # 홈 (폰트 체험)
│   │   ├── saved-memos/  # 저장된 메모 목록
│   │   ├── layout.tsx    # 루트 레이아웃
│   │   └── globals.css   # 전역 스타일
│   ├── components/       # UI 컴포넌트
│   │   └── ui/           # Shadcn/ui 컴포넌트
│   ├── hooks/            # React Hooks
│   │   └── use-toast.ts  # Toast 알림
│   └── lib/              # 유틸리티
│       ├── db/           # SQLite 연결, schema, migration
│       └── utils.ts      # 헬퍼 함수
├── public/               # 정적 파일
│   ├── images/           # 이미지 리소스 (SVG)
│   │   ├── home-banner.svg       # 홈 화면 배경 이미지
│   │   ├── home-cta.svg          # 홈 화면 버튼 이미지
│   │   ├── daejo-font-image.svg  # 체험 화면 상단 이미지
│   │   ├── save-button.svg       # 저장 버튼
│   │   ├── memo-button.svg       # 메모 보기 버튼
│   │   ├── back-button.svg       # 뒤로 가기 버튼
│   │   └── first-button.svg      # 처음으로 버튼
│   └── fonts/            # 폰트 파일
│       ├── DaejoMarket-Regular.ttf   # 대조시장 폰트
│       └── Pretendard-Regular.woff   # Pretendard 폰트
└── _legacy/              # 마이그레이션 이전 코드
```

## 🚀 배포

### 로컬 PC 또는 단일 서버

Node.js 24 환경에서 실행하며, SQLite 파일은 서버의 로컬 영구 디스크에 보관합니다. 동일 서버 접속자는 같은 메모를 조회합니다. Vercel Functions나 여러 서버에서 로컬 파일을 공유하는 운영 방식은 지원하지 않습니다.

```bash
npm run db:migrate
npm run build
npm start
```

앱은 DB 파일을 자동 생성하지 않습니다. 파일 누락 또는 미초기화 오류가 나면 `SQLITE_DB_PATH`와 `npm run db:migrate` 실행 여부를 확인합니다. build는 DB 없이도 가능하며 DB를 생성하거나 migration을 실행하지 않습니다. migration은 `tsx`를 사용하므로 설치 시 devDependencies도 포함합니다.

### Schema 변경 및 검증

```bash
npm run db:generate
npm run db:migrate
npm test
npx tsc --noEmit
npm run lint
```

`drizzle/`의 SQL과 metadata는 Git에 포함합니다. 테스트는 임시 SQLite 파일을 사용하며 실제 메모를 변경하지 않습니다. 전체 lint에는 기존 `_legacy/`, UI 등의 오류가 있으므로 새 오류와 구분합니다.

### 백업과 복원

```bash
npm run db:backup -- ./data/backups/market-font-lab-20261004.sqlite
```

백업 명령은 SQLite backup API로 WAL의 변경 내용까지 포함한 일관된 파일을 만듭니다. 기존 출력 파일은 덮어쓰지 않습니다. 실행 중인 DB 파일만 직접 복사하지 마세요.

복원할 때는 앱과 DB를 사용하는 모든 프로세스를 종료하고 현재 DB를 백업합니다. 복원 파일을 **새 경로**에 복사한 뒤 `.env.local`의 `SQLITE_DB_PATH`를 그 경로로 변경합니다. `npm run db:migrate` 후 서버를 시작해 메모를 확인합니다. 원래 파일은 복원 검증이 끝날 때까지 보존합니다. 운영 백업은 별도 디스크에도 보관합니다.

## 🔒 보안

- **XSS 방지**: `sanitize-html`을 사용하여 사용자 입력 검증
- **입력 검증**: Zod 스키마를 통한 서버 측 유효성 검사
- **DB 접근**: Server Actions를 통해서만 접근하며 SQLite 파일과 백업은 공개 디렉터리(`public/`)에 두지 않습니다. 서버 계정의 파일 권한으로 보호합니다.
- **환경 설정**: DB 경로는 서버 전용 `SQLITE_DB_PATH`를 사용합니다. 환경 파일과 DB·WAL·SHM 파일은 Git에서 제외합니다.

## 📝 라이선스

MIT License

## 🤝 기여

이슈 및 풀 리퀘스트를 환영합니다!

---

**Made with ❤️ using 대조시장체**
