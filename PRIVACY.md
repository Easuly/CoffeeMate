# CoffeeMate 개인정보처리방침

시행일: 2026년 12월 27일

> **In short (English):** CoffeeMate has no server, account, ads or analytics, and its developer does not receive your data. Pictures and settings stay on your PC. The app contacts GitHub to check for updates. Only if you enter your own OpenRouter API key and press an online AI button is your character picture sent to OpenRouter. The Korean text below is the authoritative version.

## 한눈에 보기

| 질문 | 답 |
|---|---|
| 개발자가 내 정보를 수집하나요? | 아니요. 서버, 회원 가입, 광고, 사용 통계 수집이 없습니다. |
| 내 그림은 어디에 있나요? | 내 PC에만 저장됩니다. |
| 인터넷에 접속하나요? | 업데이트를 확인하고 받을 때 GitHub에 접속합니다. |
| 그림이 밖으로 나가는 경우가 있나요? | 직접 OpenRouter API 키를 넣고 온라인 AI 기능을 누른 경우에만 나갑니다. |

이 방침은 GitHub의 [Easuly/CoffeeMate](https://github.com/Easuly/CoffeeMate)에서 배포하는 Windows용 CoffeeMate(이하 "앱")에 적용됩니다. "개발자"는 앱을 배포하는 GitHub 계정 [Easuly](https://github.com/Easuly)의 운영자를 말합니다.

## 1. 개발자가 수집하는 정보

앱은 이용자의 개인정보를 개발자에게 보내지 않습니다. 개발자는 앱을 통해 개인정보를 수집하거나 보관하지 않으며, 제3자에게 제공하거나 판매하거나 처리를 위탁하지도 않습니다.

## 2. 내 PC에 저장되는 정보

아래 정보는 앱이 동작하는 데 필요해서 이용자의 PC에만 저장되며, 개발자는 볼 수 없습니다.

- 넣은 그림의 원본, 배경을 지운 그림, 부위 인식 결과, 보관함에 저장한 캐릭터와 이름
- 출퇴근·점심 시간, 근무 요일, 알림 내용, 말풍선 문구, 표시 설정
- 캐릭터 창의 위치
- 직접 입력한 경우: OpenRouter API 키와 모델 이름

API 키는 별도로 암호화하지 않고 저장합니다. 여러 사람이 함께 쓰는 PC에서는 입력하지 않는 것이 좋습니다.

## 3. 앱이 외부와 통신하는 경우

### 업데이트 (GitHub)

앱은 켜져 있는 동안 정해진 간격으로, 또는 이용자가 "업데이트 확인"을 누를 때 GitHub에 접속합니다. 새 버전이 있으면 내려받아 설치합니다. 현재 자동 확인을 끄는 설정은 없습니다.

이때 GitHub는 IP 주소, 접속 시각, 앱의 업데이트 기능임을 나타내는 이름(`CoffeeMate-updater`) 같은 일반적인 접속 정보를 받을 수 있습니다. 그림과 설정은 보내지 않습니다. GitHub의 처리는 [GitHub 개인정보처리방침](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)을 따릅니다.

### 온라인 AI (OpenRouter, 선택 기능)

기본 캐릭터 인식과 배경 제거는 PC 안에서 처리됩니다. 이용자가 본인의 OpenRouter API 키를 입력하고 아래 기능을 직접 실행할 때만 정보가 전송됩니다.

| 기능 | OpenRouter로 보내는 정보 |
|---|---|
| 부위 인식 탭의 "온라인 AI" | 배경을 지운 캐릭터 그림, 작업 지시문, 모델 이름, API 키 |
| "리깅용으로 다시 그리기" | 저장된 원본 그림(없으면 배경을 지운 그림), 작업 지시문, 모델 이름, API 키 |

요청에는 IP 주소와 앱 이름(`CoffeeMate`)도 함께 전달됩니다. 그림은 OpenRouter를 거쳐 선택한 AI 모델의 제공 회사로 전달되며, 한국 밖에서 처리될 수 있습니다. 보관 기간과 학습 사용 여부는 각 회사의 정책과 이용자의 OpenRouter 계정 설정에 따릅니다. [OpenRouter 개인정보처리방침](https://openrouter.ai/privacy)을 먼저 확인해 주세요.

원하지 않으면 API 키를 입력하지 않으면 됩니다. 이미 입력했다면 설정의 "온라인 AI" 탭에서 지울 수 있습니다. 얼굴 사진처럼 민감한 그림에는 이 기능을 쓰지 않는 것을 권합니다.

### Microsoft WebView2

앱은 화면을 표시하기 위해 Windows의 Microsoft Edge WebView2를 사용합니다. WebView2에는 Microsoft Defender SmartScreen이 포함되어 있으며, WebView2와 SmartScreen은 진단 정보, 오류 기록, 보안 확인에 필요한 정보를 수집해 Microsoft로 보낼 수 있습니다. 이 정보는 개발자에게 전달되지 않으며 [Microsoft 개인정보처리방침](https://privacy.microsoft.com/privacystatement)에 따라 처리됩니다.

선택적 진단 데이터는 Windows 설정의 "개인 정보 및 보안 → 진단 및 피드백"에서 조절할 수 있습니다. 필수 진단 데이터는 계속 전송될 수 있습니다.

## 4. 캐릭터 파일을 공유할 때

내보낸 `.coffeemate` 파일에는 캐릭터 이름, 부위 인식 결과, 배경을 지운 그림과 함께 **처음 넣은 원본 그림**도 들어갈 수 있습니다. 원본에 배경이나 다른 사람이 있다면 공유하기 전에 확인해 주세요. API 키와 근무 시간은 들어가지 않습니다.

## 5. 보관 기간과 삭제

PC에 저장된 정보는 이용자가 지울 때까지 남습니다. 실행 파일만 삭제하면 저장된 정보는 지워지지 않습니다. 모두 지우려면 다음 순서로 진행하세요.

1. 설정에서 "Windows 시작할 때 자동 실행"을 끄고 앱을 종료합니다.
2. `%LOCALAPPDATA%\com.easuly.deskmate` 폴더를 삭제합니다. (그림, 설정, API 키)
3. `%APPDATA%\com.easuly.deskmate` 폴더가 있으면 삭제합니다. (창 위치)
4. `CoffeeMate.exe`를 삭제합니다.

내보낸 `.coffeemate` 파일은 저장한 위치에서 따로 삭제해야 합니다.

## 6. 이용자의 권리와 아동의 개인정보

개발자가 보관하는 앱 이용자 정보가 없으므로, 열람·수정·삭제는 이용자가 PC에서 직접 할 수 있습니다. GitHub, OpenRouter, Microsoft가 보관하는 정보는 각 회사에 요청해야 합니다. 개발자는 만 14세 미만 아동의 개인정보도 앱을 통해 수집하지 않습니다.

## 7. 문의

개인정보 관련 문의는 앱 개발자(Easuly)가 담당하며, [GitHub Issues 문의 양식](https://github.com/Easuly/CoffeeMate/issues/new/choose)에서 받습니다. Issues는 누구나 볼 수 있으니 개인정보, API 키, 공개하고 싶지 않은 그림은 올리지 마세요. 올린 글은 GitHub에 공개되며 작성자가 수정하거나 개발자에게 삭제를 요청할 수 있습니다.

## 8. 방침 변경

앱의 정보 처리 방식이 바뀌면 이 문서를 고치고 시행일을 갱신합니다. 이전 내용은 [변경 기록](https://github.com/Easuly/CoffeeMate/commits/main/PRIVACY.md)에서 볼 수 있습니다.
