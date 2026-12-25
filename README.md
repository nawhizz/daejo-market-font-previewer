# Market Font Lab — 오프라인 폰트 체험

폰트와 화면 브랜드를 교체하고 메시지를 저장하는 **Windows 오프라인 앱**입니다. 기본 프리셋은 대조시장입니다.
설치 후 앱 아이콘을 실행하면 됩니다. 사용 시 Node.js, 별도 서버, 인터넷 연결이 필요하지 않습니다.

## 사용자 매뉴얼

비개발자 고객 및 행사 운영 담당자를 위한 설치·사용·설정·초기화 안내서입니다.

- **PDF 매뉴얼 (배포·인쇄용 A4)**: [Market_Font_Lab_사용자_매뉴얼.pdf](docs/Market_Font_Lab_사용자_매뉴얼.pdf)
- **HTML 원본 (스크린샷 base64 내장)**: [user-manual.html](docs/user-manual.html)

## 지원 플랫폼과 배포 방향

| 플랫폼 | 설치본 | 현재 상태 |
| --- | --- | --- |
| Windows | NSIS `*-setup.exe` | 구현됨. 설치·제거 및 오프라인 동작 검증 대상 |
| MacBook (macOS) | `.dmg` | 추가 지원 준비 단계. 빌드·서명·Mac 실행 검증 필요 |
| iPad | 이번 배포에서 제외 | iPad 설치본은 만들지 않음 |

다음 작업은 같은 Tauri·SQLite 소스로 Windows와 macOS 설치본을 제공하는 것입니다. 현재 `npm run app:build`와 설치본 설정은 Windows용이며, macOS 설치본과 전용 빌드 명령은 아직 제공하지 않습니다.

## 주요 기능

- 랜딩 → 폰트 체험 → 저장된 메모 화면 이동
- 글자 크기·색상·배경·굵기·기울임 조절, 작성자 입력과 여러 줄 메모
- SQLite 자동 저장, 앱 종료·재실행 후 메모 보존, 최신순 목록
- 저장 성공 후 내용·작성자만 초기화하고 공통 작성 설정은 유지
- 체험 화면에서 20초 무활동 시 홈 복귀; 입력·터치 시 초기화, 설정 창을 연 동안 일시 정지
- 처음 화면 오른쪽 아래 **앱 설정** 버튼: 작성 스타일은 변경 즉시 SQLite에 자동 저장
- 설정은 작성 중·이후 모든 메모에 적용하고 화면 이동·앱 재실행 후 복원
- 앱의 모든 화면에서 `Ctrl+Alt+M` 또는 `F2`로 같은 설정 창을 열고 닫음. Windows native 단축키는 앱 focus 시 등록하고 다른 앱으로 이동하면 해제
- 메모보기는 글자 크기 32px 고정, 폰트·글자색·배경색·굵기·기울임은 각 메모를 저장할 당시 값으로 표시

## 폰트·브랜드 교체와 데이터 관리

**앱 설정 → 폰트·브랜드**에서 체험 이름, 폰트 이름, 작성 안내·미리보기 문구와 다음 파일을 선택합니다.

- 체험 폰트: TTF, OTF, WOFF, WOFF2 / 파일당 20MB
- 첫 화면 전체 배경, 체험 시작 버튼 이미지, 작성 화면 배너와 작성 화면의 뒤로 가기·메모 보기·저장하기 버튼: PNG, JPEG, WebP, SVG / 파일당 10MB

이미지는 확대해도 선명한 SVG를 권장하며 버튼은 투명 배경을 권장합니다. 설정 화면에서 각 이미지의 권장 크기와 표시 비율을 확인할 수 있습니다. 크기는 권장값으로, 다른 크기도 사용할 수 있습니다.

미리보기 후 **미리보기 설정 적용**을 누르면 파일 내용과 설정이 SQLite에 함께 저장됩니다. 원본 파일을 이동·삭제해도 앱에서 사용할 수 있습니다. SVG는 이미지로 표시하며 script·외부 참조 등은 제거합니다. 이전 메모에 사용한 폰트도 DB에 보관합니다. 폰트의 한글·기호 지원은 미리보기로 확인해주세요.

파일을 선택하면 실제 파일명과 항목별 미리보기가 바로 표시됩니다. **첫 화면 전체 배경**은 화면 전체를 채우며, **체험 시작 버튼 이미지**는 배경 위 중앙에 작게 배치됩니다. 각 항목의 선택 버튼으로 구분해 선택해주세요.
미적용 선택은 설정 창 닫기·탭 이동·화면 이동 후에도 앱 실행 중 유지됩니다. **변경 취소**로 적용된 설정으로 돌아갈 수 있습니다. 실제 화면과 DB는 적용할 때만 변경되며, 적용된 파일명과 이미지는 재실행 후에도 복원됩니다. 미적용 선택은 앱 종료 시 폐기됩니다.

**앱 설정 → 데이터 관리**에서는 메모 수를 확인하고 두 가지 삭제 기능을 사용할 수 있습니다.

- **메모 전체 삭제**: 확인 후 메모만 삭제합니다. 선택한 폰트·이미지와 작성 스타일은 유지합니다.
- **앱 전체 초기화**: `초기화`를 입력하고 확인하면 메모·추가 파일·사용자 설정을 지우고 기본 대조시장 설정을 다시 생성합니다.

삭제는 되돌릴 수 없습니다. 별도 DB 백업 파일은 유지하며 자동 백업은 만들지 않습니다. 삭제 중에는 저장·설정 변경·앱 종료를 잠시 막고, 실패하면 transaction을 rollback합니다. `npm run db:backup-desktop -- <새파일.sqlite>`는 폰트·이미지·설정을 포함한 DB 전체를 백업합니다.

DB·폰트·이미지·설정은 기기별로 독립 관리하며 자동 동기화하지 않습니다. macOS 지원을 추가해도 기존 Windows DB와 메모를 보존합니다.

## Windows 설치와 실행

`npm run app:build`로 생성한 `src-tauri/target/release/bundle/nsis/*-setup.exe` 파일 1개만 사용자 PC에 전달해 실행하면 설치됩니다.
설치 파일에는 화면, 기본 SVG 이미지, 기본 폰트, SQLite 엔진과 WebView2 오프라인 설치 프로그램이 모두 포함됩니다(약 290 MiB). 개발 PC의 로컬 DB는 설치 파일에 포함되지 않으므로, 사용자 PC에서는 기본 대조시장 프리셋으로 시작합니다.
별도 코드 서명 인증서가 없는 설치본은 Windows SmartScreen 경고가 표시될 수 있으며, 이 경우 **추가 정보 → 실행**을 눌러 진행합니다.
설치 후 **Market Font Lab** 바로가기를 실행합니다. 앱 DB는 설치 폴더와 분리되어 업데이트 후에도 유지됩니다.

uninstall은 설치 폴더와 하위 파일을 모두 삭제합니다. 설치 폴더에 직접 넣은 파일도 삭제되므로 보관할 파일은 다른 위치로 옮겨주세요. 메모·폰트·이미지 설정 DB는 기본 보존하며, uninstall의 **Delete app data** 옵션을 선택할 때만 제거합니다. 잠긴 설치 파일은 Windows 재부팅 후 제거될 수 있습니다. 업데이트는 설치 폴더 전체 정리를 수행하지 않습니다.

설치본에서 기존 앱을 제거할 때는 등록된 설치 경로를 검증한 뒤 `uninstall.exe`를 임시 폴더로 복사하여 실행하고 종료까지 기다립니다. 실행 중인 자기 파일이 설치 폴더에 남는 문제를 방지하며, 제거 취소·복사·실행 실패 시 다음 설치를 진행하지 않습니다.

DB 위치:

```text
%APPDATA%\com.marketfontlab.app\market-font-lab.sqlite
```

첫 실행 시 기본 설정(56px, #212121 글자색, 흰 배경, 일반 굵기·기울임, 줄 높이 1.5, 자간 0em)을 DB에 한 번 생성합니다. 업데이트는 기존 설정과 메모를 보존합니다.
설정 창에서 저장 중·완료·실패를 표시하며 실패 시 다시 시도할 수 있습니다. 정상 앱 종료는 대기 중 설정 저장을 완료한 뒤 진행합니다. 단축키 등록 실패도 설정 창에 표시합니다.

사용자의 DB를 설치 파일이나 Git에 포함하지 않습니다. 일반 브라우저 미리보기에서는 메모 저장·조회가 지원되지 않습니다.

## macOS 설치본 준비 계획

MacBook용 `.dmg`를 추가하고 Apple Silicon과 Intel 지원을 목표로 합니다. 공통 화면·SQLite 저장 구조를 재사용하되 Tauri 플랫폼별 배포 설정을 분리합니다. Windows의 NSIS 설치·제거 및 WebView2 설정은 유지합니다.

macOS 설치본은 Mac 환경에서 빌드합니다. 로컬 Mac에서는 Node.js 24, Rust stable과 Xcode Command Line Tools가 필요합니다. 현재 Windows용 `.tools/` toolchain 처리도 플랫폼에 맞게 보완해야 합니다. [Tauri 개발 환경 안내](https://v2.tauri.app/start/prerequisites/), [플랫폼별 설정 안내](https://v2.tauri.app/reference/config/#platform-specific-configuration)

빌드·서명 방식은 아직 확정하지 않았으며 다음을 권장합니다.

- **빌드**: GitHub Actions에서 Windows·macOS 설치본을 생성하고 다운로드합니다. 현재 저장소에는 해당 workflow가 없습니다. [Tauri GitHub Actions 안내](https://v2.tauri.app/distribute/pipelines/github/)
- **초기 테스트 배포**: Apple 인증서 없이 Ad-Hoc 서명한 `.dmg`를 만듭니다. 최초 실행 시 macOS의 개인정보 보호 및 보안 설정에서 허용 절차가 필요할 수 있습니다.
- **정식 배포**: Developer ID Application 인증서와 notarization을 준비합니다. 인증서·암호·Apple 인증 비밀값은 Git에 포함하지 않고 CI secret 등으로 관리합니다. [Tauri macOS 서명 안내](https://v2.tauri.app/distribute/sign/macos/)

Mac에서 설치·오프라인 실행, 이미지와 폰트 파일 선택·미리보기, 메모·공통 설정의 재실행 복원, 단축키 및 정상 종료 시 저장을 별도로 확인해야 합니다. macOS용 단축키와 DB·백업 경로 안내는 구현·검증 후 추가합니다.

## Windows 개발 환경

- Node.js 24.x, npm
- Rust 1.90 이상 stable MSVC toolchain
- Visual Studio C++ Build Tools의 Desktop development with C++와 Windows SDK
- WebView2 Runtime (현재 Windows에는 대체로 설치되어 있습니다)

[공식 Tauri 개발 환경 안내](https://v2.tauri.app/start/prerequisites/)

```powershell
npm ci
npm run app:dev
```

`app:dev`는 개발 전용 Next.js 서버와 Tauri 창을 함께 실행합니다.
`npm run dev`는 화면의 브라우저 미리보기만 실행합니다.

빌드:

```powershell
npm run build       # out/에 정적 화면 생성
npm run app:build   # Windows release 실행 파일과 NSIS 설치 파일 생성
```

최초 빌드는 Rust crates, NSIS, WebView2 설치 프로그램 등을 내려받으므로 인터넷이 필요합니다.
완성된 앱은 오프라인에서 사용합니다. `scripts/run-native.mjs`는 시스템 toolchain과 선택적인 저장소 내부 `.tools/` toolchain을 지원합니다.

## 기존 SQLite DB 이전

**새 앱을 처음 실행하기 전에** 기존 앱과 DB를 사용하는 프로세스를 종료하고 실행합니다.

```powershell
npm run db:import-desktop
```

원본 경로는 `.env.local`의 `SQLITE_DB_PATH`를 사용하며 기본값은 `./data/market-font-lab.sqlite`입니다.
상대 경로는 저장소 루트 기준입니다. 이전 명령은 원본을 read-only로 열고 SQLite backup API로 WAL 데이터를 포함한 snapshot을 생성합니다.
원본을 보존하며 대상 DB가 이미 있으면 덮어쓰지 않습니다. schema가 다르거나 파일이 손상되면 이전을 중단합니다.

테스트용 디렉터리는 `--app-config-dir <directory>`로 지정할 수 있습니다.
새 앱은 최초 저장·조회 시 DB와 schema를 자동 준비합니다. 기존 메모는 유지됩니다.
이전 도구의 환경 변수는 설치형 앱의 DB 경로를 변경하지 않습니다.

## 백업과 복원

앱 DB 백업:

```powershell
npm run db:backup-desktop -- ./data/backups/desktop-20261004.sqlite
```

이전 버전의 원본 DB 백업:

```powershell
npm run db:backup -- ./data/backups/original-20261004.sqlite
```

출력 파일은 새 파일이어야 합니다. 실행 중인 DB 파일만 직접 복사하면 WAL 데이터가 빠질 수 있으므로 backup API를 사용합니다.
복원할 때는 앱을 완전히 종료하고 현재 DB를 먼저 백업합니다. 기존 DB와 남아 있는 `-wal`, `-shm` 파일은 별도 보존 디렉터리로 옮긴 뒤,
snapshot을 앱 DB 위치에 복사합니다. 앱을 다시 실행해 메모를 확인하고, 검증이 끝날 때까지 원본과 백업을 보존합니다.
이 절차는 개발자용 CLI이며 기기 간 동기화 기능은 제공하지 않습니다.

## 구조와 기술

- `src/app/`: Next.js App Router 화면; static export, React 19, Tailwind CSS, Radix UI
- `src/lib/`: `memos.ts`(클라이언트 메모 서비스; Tauri SQL plugin, Zod, DOMPurify), `app-settings.ts`(공통 스타일 설정), `branding.ts`(폰트·브랜드 자산 관리), `desktop-db.ts`(Tauri SQLite 연결)
- `src/lib/db/`, `scripts/`, `drizzle/`: Node.js 전용 이전·백업·기존 DB migration 도구
- `src-tauri/`: Rust 앱, capabilities, 앱 DB migration, 아이콘과 배포 설정
- `public/images/`, `public/fonts/`: 앱에 포함되는 이미지와 폰트
- `tests/`: 임시 SQLite에서 메모 서비스와 CLI 검증
- `docs/PRD.md`, `docs/TRD.md`, `docs/Market_Font_Lab_사용자_매뉴얼.pdf`, `docs/user-manual.html`: 요구사항·아키텍처 문서와 고객용 사용자 매뉴얼

앱은 HTTP API나 Server Actions를 사용하지 않습니다. SQL에 값을 binding하며, styles JSON과 색상·크기를 Zod로 검증합니다.
DOMPurify로 HTML을 제거한 뒤 plain text를 저장하고 React escaping으로 표시합니다. Drizzle과 better-sqlite3는 개발 도구에서만 사용합니다.

## 검증

```powershell
npm test
npm run app:test
npx tsc --noEmit
npm run lint
npm run build
npm run app:smoke
npm run app:build
powershell -NoProfile -ExecutionPolicy Bypass -File tests/installer-smoke.ps1
```

Node 테스트는 실제 사용자 DB 대신 임시 파일을 사용합니다. Rust 테스트는 SQLx에서 schema 검증과 migration을 확인합니다.
`app:smoke`는 `npm run build`로 생성된 `out/`을 사용해 Windows WebView2에서 별도 테스트 앱 identifier와 DB로 오프라인 동작을 검사합니다. `.tools/native-*.png`에 화면을 남기며 테스트 프로세스와 DB는 종료·정리합니다.
`installer-smoke.ps1`은 격리된 NSIS fixture에서 일반·설치본 경유 제거, 0.1.7 uninstaller 호환, 임시 실행 파일 정리, 취소·복사·실행 실패, 추가 파일·설치 폴더 제거, junction 외부 대상과 AppData 보존, 업데이트 후 새 파일 보존 및 위험 경로 차단을 검사합니다. NSIS 도구가 필요하므로 첫 `npm run app:build` 이후 실행합니다.
전체 lint의 기존 legacy/UI 오류는 새 오류와 구분합니다.
수동으로 서버 없이 실행, 네트워크 차단, 화면 이동, 저장·재실행, 스타일, 빈 입력과 저장 실패를 확인합니다.

위 `app:smoke`와 `installer-smoke.ps1`은 Windows 전용입니다. Windows 빌드·테스트 통과를 macOS 지원 완료로 간주하지 않습니다. macOS 빌드와 실제 Mac 실행 결과는 지원 구현 후 별도로 기록합니다.

## 라이선스

MIT License
