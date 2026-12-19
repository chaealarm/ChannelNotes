# Channel Notes

Channel Notes는 Discord에서 영감을 받은 그룹·채널·카테고리 구조의 Windows 로컬 메모 애플리케이션입니다. Go와 Wails v3로 작성되며 별도 서버나 계정 없이 PC에 데이터를 저장합니다.

## 주요 기능

- 그룹 → 채널 → 카테고리 → 메모장 계층 구조
- 제목·목록 명칭 연동과 사용자 지정 명칭
- 시스템 글꼴, 직접 입력 가능한 글자 크기, 테마 대응 텍스트 색상
- JPG, JPEG, PNG, WEBP, GIF 이미지 삽입 및 클립보드·드래그 앤 드롭
- 본문 이미지 크기·정렬 조절과 채널 아이콘 크롭 편집
- 시스템 설정 연동, 어두운 테마, 밝은 테마
- 변경 후 자동저장 및 저장 완료 시각 표시
- 전체 데이터 또는 개별 그룹 ZIP 백업·복원
- 현재 메모 HTML 저장 및 HTML 메모 불러오기
- 프로세스 간 그룹 잠금과 그룹 단위 병합 저장
- 여러 메모를 전환하는 편집기 탭과 순서 변경
- 탭을 창 밖으로 끌어 분리 편집하고 메인 창 상단으로 되돌려 합치기
- 앱 UI와 조화되는 프레임리스 창 제목 표시줄 및 사용자 지정 PNG 창 아이콘

## 요구 사항

- Windows 10/11
- [Go](https://go.dev/) 1.25 이상
- [Node.js](https://nodejs.org/) 20 이상
- [Wails v3 CLI](https://v3.wails.io/getting-started/installation/) 3.0.0-beta.16 이상
- Microsoft Edge WebView2 Runtime

## 개발 실행

```powershell
cd frontend
npm install
npm run dev
```

다른 터미널에서 개발용 Go 프로세스를 실행합니다.

```powershell
cd ..
go run .
```

## 프로덕션 빌드

```powershell
cd frontend
npm install
npm run build
cd ..
wails3 generate icons -input build/appicon.png -windowsfilename build/windows/icon.ico
wails3 generate syso -arch amd64 -icon build/windows/icon.ico -manifest build/windows/wails.exe.manifest -info build/windows/info.json -out wails_windows_amd64.syso
go build -tags production -trimpath -buildvcs=false -ldflags="-w -s -H windowsgui" -o ChannelNotes.exe .
```

완성된 실행 파일은 프로젝트 루트의 `ChannelNotes.exe`입니다. 반드시 `production` 빌드 태그를 포함해야 합니다. 태그 없는 `go build`는 Wails 애플리케이션을 정상 구성하지 않습니다.
기본 실행 파일 아이콘은 `build/appicon.png`에서 생성합니다. 설정에서 선택한 PNG 아이콘은 `%AppData%\ChannelNotes\program-icon.png`에 저장되며 실행 중 창과 제목 표시줄에 적용됩니다. 이미 빌드된 EXE 자체의 아이콘 리소스는 변경되지 않습니다.

## 데이터 저장 위치

```text
%AppData%\ChannelNotes\data\settings.json
%AppData%\ChannelNotes\data\groups\{groupId}\group.json
%AppData%\ChannelNotes\data\groups\{groupId}\channels\{channelId}\channel.json
%AppData%\ChannelNotes\data\groups\{groupId}\channels\{channelId}\categories\{categoryId}\category.json
%AppData%\ChannelNotes\data\groups\{groupId}\channels\{channelId}\categories\{categoryId}\notes\{noteId}\meta.json
%AppData%\ChannelNotes\data\groups\{groupId}\channels\{channelId}\categories\{categoryId}\notes\{noteId}\content.html
```

메모 본문과 이미지는 각 메모의 `content.html`에 저장되며 선택한 메모만 지연 로딩됩니다. 따라서 데이터가 커져도 하나의 거대한 JSON 파일을 매번 역직렬화하지 않습니다. 그룹 편집 잠금 파일은 `%AppData%\ChannelNotes\locks`에 저장되며, 비정상 종료로 남은 잠금은 프로세스 상태 확인 후 자동 정리됩니다.

자동저장은 입력 후 약 1.2초, 최대 5초 주기, 그룹·채널·카테고리·메모 전환 및 종료 요청 시 수행됩니다. 여러 메인 창을 실행하면 한 그룹은 한 창에서만 선택할 수 있고, 서로 다른 그룹의 저장 내용은 병합되어 다른 창의 작업을 덮어쓰지 않습니다. 분리 편집기는 해당 메인 창이 보유한 그룹 세션에 종속됩니다.

## 백업 권장 사항

중요한 데이터를 이동하거나 대규모로 정리하기 전에는 설정의 **전체 백업**을 권장합니다. 그룹 단위 이동에는 **선택 그룹 백업**과 **그룹 복원**을 사용할 수 있습니다. 복원된 그룹은 기존 그룹과 충돌하지 않도록 새 식별자로 추가됩니다.

## 서드파티 고지

Channel Notes는 화면 표시에 **Microsoft Edge WebView2 런타임**을 사용하며, 런타임이 없는 PC에서는 **Microsoft Edge WebView2 Evergreen 부트스트래퍼**를 내장해 자동 설치합니다. WebView2 런타임은 Microsoft Software License Terms가 적용됩니다.

- WebView2 런타임 약관: https://developer.microsoft.com/microsoft-edge/api/eula/webview2
- 배포 및 런타임 안내: https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution
- 부트스트래퍼 버전·출처·해시, 폰트, 아이콘, 오픈소스 의존성 상세 고지: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

앱의 **설정 → WebView2 런타임 → WebView2 런타임 약관 보기**에서 WebView2 약관을, **설정 → 오픈소스 라이선스 → 라이선스 고지 보기**에서 폰트·아이콘·오픈소스 의존성 고지 전문을 확인할 수 있습니다.

생성형 AI를 이용하여 작성된 코드
Special Thanks to Yw
