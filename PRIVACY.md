# CoffeeMate Privacy Policy

Effective date: December 30, 2026

## At a glance

| Question | Answer |
|---|---|
| Does the developer collect my information? | No. There is no server, account, advertising or usage analytics. |
| Where are my pictures? | Only on your PC. |
| Does the app use the internet? | It contacts GitHub to check for and download updates. |
| Can my picture ever leave my PC? | Only if you enter your own OpenRouter API key and run an online AI feature yourself. |

This policy applies to CoffeeMate for Windows, macOS and Linux (the "app"), distributed on GitHub at [Easuly/CoffeeMate](https://github.com/Easuly/CoffeeMate). The "developer" is the operator of the GitHub account [Easuly](https://github.com/Easuly), which distributes the app.

## 1. Information the developer collects

The app does not send your personal information to the developer. The developer does not collect or keep personal information through the app, and does not sell it, share it with third parties or have others process it.

## 2. Information stored on your PC

The app needs the following information to work. It is stored only on your PC, and the developer cannot see it.

- The original picture you add, the picture with its background removed, body part recognition results, and the characters and names saved in your library
- Work and lunch hours, work days, reminders, speech bubble lines and display settings
- The position of the character window
- If you enter them: your OpenRouter API key and model names

The API key is stored without separate encryption. We recommend not entering it on a PC you share with others.

## 3. When the app connects to other services

### Updates (GitHub)

The app contacts GitHub at set intervals while it is running, and when you choose to check for updates. If there is a new version, the app downloads and installs it. There is currently no setting to turn off automatic checks.

GitHub may receive ordinary connection information, such as your IP address, the time of access and a name identifying the app's updater (`CoffeeMate-updater`). Your pictures and settings are not sent. GitHub handles this information under the [GitHub General Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).

### Online AI (OpenRouter, optional)

Standard character recognition and background removal run on your PC. Information is sent only when you enter your own OpenRouter API key and run one of these features yourself.

| Feature | Information sent to OpenRouter |
|---|---|
| "온라인 AI" (Online AI) on the "부위 인식" (body parts) tab | The character picture with its background removed, instructions for the task, the model name and your API key |
| "리깅용으로 다시 그리기" (Redraw for rigging) | The stored original picture (or, if there is none, the picture with its background removed), instructions for the task, the model name and your API key |

The request also carries your IP address and the app name (`CoffeeMate`). OpenRouter passes the picture to the company that provides the AI model you selected, and it may be processed outside your country. How long it is kept and whether it is used for training depend on those companies' policies and your OpenRouter account settings. Please read the [OpenRouter Privacy Policy](https://openrouter.ai/privacy) first.

If you do not want this, do not enter an API key. If you have already entered one, you can remove it on the "온라인 AI" (Online AI) tab in settings. We recommend not using these features with sensitive pictures, such as photos of faces.

### Microsoft WebView2 (Windows only)

On Windows, the app uses Microsoft Edge WebView2, a Windows component, to display its screens. WebView2 includes Microsoft Defender SmartScreen. WebView2 and SmartScreen may collect diagnostic data, crash data and information needed for security checks, and send it to Microsoft. The developer does not receive this information. Microsoft handles it under the [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement).

You can control optional diagnostic data in Windows Settings under "Privacy & security > Diagnostics & feedback". Required diagnostic data may still be sent.

On macOS and Linux, the app displays its screens with WebKit (the one built into macOS, or the one included in the Linux file) and does not use WebView2.

## 4. When you share a character file

An exported `.coffeemate` file can contain **the original picture you first added**, along with the character's name, its body part recognition results and the picture with its background removed. If the original shows a background or other people, check it before sharing. The file does not contain your API key or work hours.

## 5. Retention and deletion

Information stored on your PC stays there until you delete it. Deleting only the program file does not remove it. To delete everything:

1. In settings, turn off automatic start ("Windows 시작할 때 자동 실행" or "컴퓨터 켤 때 자동 실행"), then quit the app.
2. Delete the folders and the app itself:

| | Windows | macOS | Linux |
|---|---|---|---|
| Pictures, settings and API key | `%LOCALAPPDATA%\com.easuly.deskmate` | `~/Library/WebKit/com.easuly.deskmate` | `~/.local/share/com.easuly.deskmate` |
| Window position and cache, if present | `%APPDATA%\com.easuly.deskmate` | `~/Library/Application Support/com.easuly.deskmate`, `~/Library/Caches/com.easuly.deskmate` | `~/.config/com.easuly.deskmate`, `~/.cache/com.easuly.deskmate` |
| The app | `CoffeeMate.exe` | `CoffeeMate.app` | the `.AppImage` file |

Exported `.coffeemate` files must be deleted separately from wherever you saved them.

## 6. Your rights and children's privacy

The developer holds no information about app users, so you can view, change and delete your information directly on your PC. For information held by GitHub, OpenRouter or Microsoft, please contact those companies. The developer also does not collect personal information from children through the app.

## 7. Contact

The app's developer (Easuly) handles privacy questions through the [contact form on GitHub Issues](https://github.com/Easuly/CoffeeMate/issues/new/choose). Issues are public, so please do not post personal information, API keys or pictures you want to keep private. You can edit what you post, or ask the developer to delete it.

## 8. Changes to this policy

If the way the app handles information changes, this document and its effective date will be updated. Earlier versions are available in the [change history](https://github.com/Easuly/CoffeeMate/commits/main/PRIVACY.md).
