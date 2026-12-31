<div align="center">

# automotive-android-skills

**Bộ Agent Skills cho Android Automotive (AAOS) — platform và app trên xe — dùng được với mọi coding agent.**

[English](README.md) · **Tiếng Việt**

![npm](https://img.shields.io/badge/npm-automotive--android--skills-cb3837?logo=npm)
![skills](https://img.shields.io/badge/skills-21-2563eb)
![agents](https://img.shields.io/badge/agents-Claude%20Code%20%7C%20Copilot%20%7C%20Codex%20%7C%20Cursor%20%7C%20Gemini%20%7C%20custom-6b7280)
![license](https://img.shields.io/badge/license-MIT-16a34a)

</div>

Cùng đội chuyên gia như extension VS Code [Token Guard](../../README.vi.md), nhưng đóng gói thành **[Agent Skills](https://agentskills.io)** (thư mục `SKILL.md`) kèm **toolkit** không phụ thuộc thư viện nào (`aas-tools`) cho adb, log, build và evidence — nên chạy được cả với agent không phải Copilot.

## Cài đặt

```bash
# ở thư mục gốc project Android / AAOS
npx automotive-android-skills install
```
Cài vào mọi agent tìm thấy trong project (`.claude`, `.github`, `.cursor`, `.gemini`, `.codex`) **và** thư mục chung `.agents/skills`, chép toolkit vào `.aas/aas-tools.mjs`, cập nhật `.gitignore`.

| Agent của anh/chị | Lệnh |
|---|---|
| Claude Code | `npx automotive-android-skills install -a claude-code` |
| GitHub Copilot | `npx automotive-android-skills install -a github-copilot` |
| Codex / Amp / OpenCode | `npx automotive-android-skills install -a universal` |
| Cursor · Gemini CLI | `-a cursor` · `-a gemini-cli` |
| Agent riêng của công ty đọc `SKILL.md` từ một thư mục | `npx automotive-android-skills install -d duong/dan/skills` |
| Agent chỉ đọc một file luật | `npx automotive-android-skills export --agents-md` (mục lục vào `AGENTS.md`) hoặc `export -o rules.md` (tất cả skill trong một file) |
| Cài cho user (mọi project) | thêm `-g` |

Ghim vào project thay vì dùng `npx`:
```bash
npm install -D automotive-android-skills
npx automotive-android-skills install
```
Khi package chưa có trên npm registry, cài từ file tarball trong GitHub Release:
```bash
npx https://github.com/Thuongst97/VSCode_Extension/releases/download/skills-v1.0.0/automotive-android-skills-1.0.0.tgz install
```
Hoặc bằng skills CLI mở: `npx skills add https://github.com/Thuongst97/VSCode_Extension/tree/main/packages/automotive-android-skills/skills`.

Lệnh khác: `list` · `doctor` (Node, adb, head unit đang nối, skill đã cài) · `uninstall` · `help`.

## Danh sách skill

| Skill | Dùng khi |
|---|---|
| `aaos-architect` | Lập kế hoạch: tầng, Car API, permission, test, rủi ro |
| `aaos-app-dev` | App Kotlin trên xe: CarPropertyManager, Car App Library, Compose, coroutines |
| `aaos-platform-dev` | Platform Java: CarService, AIDL, VHAL client, Android.bp, SELinux |
| `aaos-test-engineer` | Unit test + instrumented test, trên JVM và trên head unit qua adb |
| `aaos-code-reviewer` | Review theo checklist automotive, xếp hạng lỗi |
| `aaos-debugger` | Tìm nguyên nhân từ logcat, tombstone, ANR, dumpsys — hoặc trực tiếp trên board |
| `aaos-figma-ui-dev` | Frame Figma → UI Compose/XML trên xe (76 dp, rotary, giới hạn khi lái, ngày/đêm) |
| `aaos-ux-reviewer` | So code với Figma + luật Design-for-Driving |
| `aaos-compose-test-engineer` | Test UI Compose theo từng trạng thái Figma, rotary, giới hạn khi lái, a11y; JVM + head unit |
| `aaos-figma-delivery` | Figma → code → build → cài lên board → test → báo cáo evidence |
| `lean-coding` | Cách làm việc tiết kiệm token cho mọi task |
| `android-log-triage` · `build-error-fix` | Phân tích crash/ANR · lỗi Gradle/Soong/test |
| `figma-to-compose` · `design-tokens-sync` | Figma → Compose · biến Figma → theme |
| `ui-accessibility-check` · `compose-ui-testing` | Checklist a11y trên xe · mẫu test Compose |
| `device-test-evidence` | Cài, test trên head unit, ảnh chụp evidence |
| `android-ui-automation` | Đọc UI tree (View và Compose), phân biệt icon giống nhau, bấm và kiểm tra kết quả, nhiều màn hình, viết test UI Automator |
| `figma-compose-tdd` | Figma → UX spec → test Compose (duyệt rồi khoá) → implement đến khi xanh → báo cáo Robot Framework → so pixel với Figma → báo cáo |
| `aaos-toolkit` | CLI mà các skill trên dùng (luôn được cài) |

Hỏi agent bình thường ("debug crash này: logs/crash.txt") hoặc gọi tên ("dùng aaos-figma-delivery: <link figma> → HvacScreen.kt, board 192.168.1.50").

## Giao hàng test-first: `figma-compose-tdd`

Dành cho tính năng cần bằng chứng, không chỉ có code. Agent đọc Figma, viết UX spec có bảng test tag
và các tiêu chí nghiệm thu đánh số, viết test UI Compose trước (đỏ) rồi **dừng để anh duyệt**. Duyệt
xong agent khoá test (`tests.lock.json`; `test-lock.py check` báo lỗi nếu test bị sửa), implement đến
khi mọi test xanh, chạy qua Robot Framework (`report.html`/`log.html` có video, logcat, ảnh chụp, tag
flaky), so ảnh app với frame Figma và viết `RESULTS.md`, rồi dừng lần nữa để anh duyệt cuối.

Khi repo có [UI Match](https://github.com/Thuongst97/AndroidCarApplicationTest/tree/main/tools/ui-match)
(`ui-match/screens.yaml`), skill dùng `ui-match sync, gen, status, run, verify` để lấy thiết kế, sinh test
và chấm điểm, không tự đọc Figma nữa.

Cần Python 3.9+ (một lần mỗi máy): `pip install -r <thư mục skills>/figma-compose-tdd/engine/requirements.txt Pillow`,
rồi `python <thư mục skills>/figma-compose-tdd/scripts/doctor.py`. Với GitHub Copilot, chép thêm
`figma-compose-tdd/copilot/*.instructions.md` vào `.github/instructions/` để Copilot không bao giờ sửa
test đã khoá. Gọi: `/figma-compose-tdd <link figma>` (Copilot Chat agent mode, Copilot CLI, Claude Code).

## Toolkit (`aas-tools`)

```bash
node .aas/aas-tools.mjs help
node .aas/aas-tools.mjs trim-log logs/crash.txt --focus com.acme.hvac
node .aas/aas-tools.mjs run -- ./gradlew :app:assembleDebug
node .aas/aas-tools.mjs device connect 192.168.1.50
node .aas/aas-tools.mjs install-apk --module app
node .aas/aas-tools.mjs ui-dump --package com.acme.hvac
node .aas/aas-tools.mjs device tap --desc "Raise temperature" --near "68°" --diff
node .aas/aas-tools.mjs screenshot shot.png
node .aas/aas-tools.mjs device instrument com.acme.hvac.test --class com.acme.HvacScreenTest
node .aas/aas-tools.mjs evidence start "HVAC" && node .aas/aas-tools.mjs evidence capture "Fan up" --result pass && node .aas/aas-tools.mjs evidence finish
```
Output được rút gọn cho model; log đầy đủ lưu ở `.aas/logs/`. Cài APK bằng `adb install -r -t -g --user current` (user 10+ của AAOS).

## Yêu cầu
Node 18+. Bước thiết bị cần Android SDK platform-tools (`adb`) và head unit kết nối qua USB hoặc TCP (`adb tcpip 5555`). Bước Figma cần Figma MCP server chính thức trong agent (`https://mcp.figma.com/mcp`).

## License
MIT
