# Third-Party Notices

Channel Notes는 화면 표시를 위해 Microsoft Edge WebView2 런타임을 사용하며, 런타임이 없는 PC에서는 Microsoft Edge WebView2 Evergreen 부트스트래퍼를 내장하여 자동 설치합니다.

## Microsoft Edge WebView2 Runtime

- 제공자: Microsoft Corporation
- 용도: Channel Notes의 화면(UI) 렌더링
- 라이선스: Microsoft Software License Terms — Microsoft Edge WebView2 Runtime
- 라이선스 전문: https://developer.microsoft.com/microsoft-edge/api/eula/webview2
- 배포 및 배포 방식 안내: https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution
- 개인정보 처리 안내: https://learn.microsoft.com/microsoft-edge/webview2/concepts/data-privacy

WebView2 런타임은 오픈소스가 아니며 Microsoft의 소프트웨어 라이선스 약관이 적용됩니다. 최종 사용자는 위 링크에서 약관을 확인할 수 있으며, 앱 설정 화면의 **WebView2 런타임 약관 보기** 버튼으로도 열 수 있습니다.

## Microsoft Edge WebView2 Evergreen Bootstrapper

- 파일: `webview2/MicrosoftEdgeWebView2Setup.exe`
- 제공자: Microsoft Corporation
- 버전: 1.3.327.25
- 취득처: https://go.microsoft.com/fwlink/p/?LinkId=2124703
- SHA-256: `AA0D34BC63AE42C4F6164C2EE6ECFDF573004A2D073234EF23394A8D8ADA2577`

Channel Notes 실행 파일에는 위 부트스트래퍼가 수정 없이 그대로 내장되어 있습니다. WebView2 런타임이 설치되어 있지 않은 PC에서만 임시 폴더에 풀어 `/silent /install`로 실행되며, 설치는 Microsoft Edge Update를 통해 Microsoft에서 제공하는 런타임을 내려받아 진행합니다. 부트스트래퍼와 WebView2 런타임의 라이선스 및 고지는 Microsoft가 제공하는 약관을 따릅니다.
