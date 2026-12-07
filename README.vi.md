<div align="center">

<img src="media/icon-128.png" width="96" alt="Token Guard icon"/>

# Token Guard

**Tiết kiệm token Copilot mà không giảm chất lượng code — kèm sẵn bộ agent cho Android Automotive: platform và app chạy trên xe.**

[English](README.md) · **Tiếng Việt**

![version](https://img.shields.io/badge/version-0.9.1-2563eb)
![VS Code](https://img.shields.io/badge/VS%20Code-%E2%89%A5%201.96-007ACC?logo=visualstudiocode&logoColor=white)
![platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-6b7280)
![license](https://img.shields.io/badge/license-MIT-16a34a)

</div>

---

## Mục lục
- [Vì sao cần Token Guard](#vì-sao-cần-token-guard)
- [Tính năng](#tính-năng)
- [Cài đặt](#cài-đặt)
- [Bắt đầu nhanh](#bắt-đầu-nhanh)
- [Bộ agent Android Automotive](#bộ-agent-android-automotive)
- [Agent UI trên xe (Figma)](#agent-ui-trên-xe-figma)
- [Tool và skill cho agent mode](#tool-và-skill-cho-agent-mode)
- [Helper model (model công ty hoặc model Copilot rẻ)](#helper-model)
- [Cấu hình](#cấu-hình)
- [Lệnh](#lệnh)
- [Benchmark](#benchmark)
- [Cách hoạt động](#cách-hoạt-động)
- [Giới hạn](#giới-hạn)
- [Cấu trúc mã nguồn](#cấu-trúc-mã-nguồn)
- [Dùng với coding agent khác (npm skills)](#dùng-với-coding-agent-khác-npm-skills)
- [Changelog](CHANGELOG.md) · [License](LICENSE)

## Vì sao cần Token Guard

Coding agent tốn phần lớn token vào những thứ model không cần: log thô, code cũ lặp lại trong lịch sử chat, đọc cả file chỉ để xem một hàm, output build dài. Token Guard loại bỏ phần thừa đó **trước khi** gửi sang Copilot, luôn giữ đường lấy lại dữ liệu đầy đủ, và theo dõi ngân sách token — hữu ích cho công việc hằng ngày lẫn các cuộc thi giới hạn token.

## Tính năng

| | Tính năng | Tác dụng |
|---|---|---|
| 💬 | **Chat participant `@lean`** | Nén log, lịch sử và code context rồi gửi sang Copilot. Sau mỗi câu trả lời hiện số token vào / ra / tiết kiệm. |
| 🤖 | **Agent Lean** | Agent Copilot với bộ tool giới hạn và luật tiết kiệm: đọc theo đoạn, không đọc log thô, trả lời ngắn. |
| 🚗 | **6 agent Android Automotive** | Kiến trúc, dev app Kotlin, dev platform Java, test, review, debug — nối với nhau bằng nút handoff. |
| 🎨 | **4 agent UI trên xe** | AAOS Figma UI Dev (Figma → Compose / XML), AAOS UX Reviewer (so code với Figma), **AAOS Compose Test Engineer** (test Compose cho mọi trạng thái trong Figma) và **AAOS Figma Delivery** — Figma → code → build → cài lên board → test → báo cáo evidence. |
| 🛠️ | **8 tool cho agent mode** | `#trimLog`, `#readSymbol`, `#runTrimmed`, `#designTokens`, `#device`, `#installApk`, `#uiDump`, `#evidence` — kết quả gọn, output đầy đủ lưu ra file. |
| 📚 | **7 skill** | `/android-log-triage`, `/build-error-fix`, `/figma-to-compose`, `/design-tokens-sync`, `/ui-accessibility-check`, `/device-test-evidence`, `/compose-ui-testing`. |
| 🧠 | **Helper model** | Dùng model OpenAI-compatible của công ty cho việc rẻ (phân loại câu hỏi, tóm tắt, rút gọn log); dự phòng bằng model Copilot rẻ nhất. |
| 📊 | **Ngân sách token** | Bộ đếm trên status bar, cảnh báo ở 70 % / 90 %, báo cáo `/stats`. |

<p align="center">
  <img src="docs/images/agents-dropdown.png" width="280" alt="Danh sách agent"/>
  &nbsp;
  <img src="docs/images/extension.png" width="520" alt="Trang extension"/>
</p>

## Cài đặt

1. Tải [`release/token-guard-0.9.1.vsix`](release/token-guard-0.9.1.vsix).
2. VS Code → **Extensions** → `…` → **Install from VSIX…** (hoặc `code --install-extension token-guard-0.9.1.vsix`).
3. Đăng nhập GitHub Copilot, hoặc tự thêm model bằng **Chat: Manage Language Models** (BYOK).

Yêu cầu: VS Code 1.96 trở lên (custom agent và skill cần bản VS Code mới). Chạy trên Windows, macOS và Linux.

## Bắt đầu nhanh

**Cách A — chat participant.** Gõ `@lean` một lần trong Copilot Chat; các tin nhắn sau tự giữ `@lean`.

| Lệnh | Ý nghĩa |
|---|---|
| `@lean <câu hỏi>` | Phân loại → nén → Copilot |
| `@lean /code …` | Bỏ qua bước phân loại, luôn gửi Copilot (vẫn nén) |
| `@lean /ask …` | Chỉ hỏi helper model (0 token Copilot nếu dùng model công ty) |
| `@lean /raw …` | Gửi Copilot **không nén** — dùng để so sánh |
| `@lean /stats` | Báo cáo token theo thành phần và tổng tiết kiệm |

**Cách B — agent.** Chọn **Lean** (hoặc một agent **AAOS**) trong dropdown **Agent**. Mọi tin nhắn trong phiên sẽ dùng agent đó — không cần gõ `@`.

> **Mẹo:** nếu gặp lỗi *"Language model unavailable"*, hãy chọn một model cụ thể (vd. Claude Haiku 5.5) thay cho **Auto** trong model picker.

## Bộ agent Android Automotive

| Agent | Vai trò | Sửa file | Chuyển tiếp sang |
|---|---|---|---|
| **AAOS Architect** | Lập kế hoạch: tầng nào, Car API, permission, test, rủi ro | Không | App Dev · Platform Dev · Test Engineer |
| **AAOS App Dev** | App Kotlin: `CarPropertyManager`, Car App Library, Compose, coroutines/Flow | Có | Test Engineer · Code Reviewer |
| **AAOS Platform Dev** | Platform Java: CarService, AIDL, VHAL client, `Android.bp`, SELinux | Có | Test Engineer · Code Reviewer |
| **AAOS Test Engineer** | JUnit, MockK/Mockito, coroutines-test, Robolectric, atest | Có | App Dev · Code Reviewer |
| **AAOS Code Reviewer** | Review theo checklist automotive, xếp lỗi từ Critical → Nit | Không | App Dev · Platform Dev |
| **AAOS Debugger** | Tìm nguyên nhân từ logcat, tombstone, ANR, `dumpsys car_service` | Không | App Dev · Platform Dev |

Luồng thường dùng: **Architect → Implement → Write tests → Review → Fix findings**. Khi có bug: **Debugger → Fix it**.
Luật chung cho `.kt`, `.java`, `Android.bp`, `AndroidManifest.xml` được áp dụng tự động.
Tắt cả bộ bằng `tokenGuard.agents.automotive: false`. Muốn chỉnh một agent: chép file từ `agents/automotive/` vào `.github/agents/` của project rồi đổi `name`.

## Agent UI trên xe (Figma)

| Agent | Vai trò | Sửa file | Chuyển tiếp sang |
|---|---|---|---|
| **AAOS Figma UI Dev** | Frame Figma → UI Compose hoặc XML trên xe: token, tái sử dụng component, đủ trạng thái, touch 76 dp, rotary, giới hạn khi lái, ngày/đêm | Có | AAOS UX Reviewer · AAOS Compose Test Engineer |
| **AAOS Compose Test Engineer** | Test UI Compose: mỗi trạng thái Figma một test, tương tác → event, giới hạn khi lái, focus rotary, touch 76 dp, ngày/đêm, accessibility (API 34+), screenshot test ở độ phân giải xe; chạy trên JVM (Robolectric) và trên head unit; cấm sleep, cấm assert yếu | Có | AAOS Figma UI Dev · AAOS Code Reviewer |
| **AAOS UX Reviewer** | So code với Figma: điểm khớp thiết kế, trạng thái còn thiếu, token, mất tập trung khi lái, rotary, ngày/đêm, accessibility | Không | AAOS Figma UI Dev |
| **AAOS Figma Delivery** | Trọn quy trình: đọc Figma → spec màn hình → code (qua AAOS Figma UI Dev) → build → `adb connect` + cài → test trên board → báo cáo evidence | Có | AAOS Compose Test Engineer · AAOS UX Reviewer |

**Kết nối Figma.** Token Guard tự đăng ký Figma MCP server chính thức (`figma`) — không cần sửa `mcp.json`. Lần đầu dùng, VS Code sẽ yêu cầu đăng nhập Figma.
`tokenGuard.figma.mcpServer`: `remote` (mặc định, `https://mcp.figma.com/mcp`, cần link frame có `node-id`) · `desktop` (MCP server của app Figma desktop, bật trong Dev Mode, dùng được vùng đang chọn) · `off` (nếu đã tự cấu hình Figma trong `mcp.json`).

**Quy trình tiết kiệm token** có sẵn trong agent: gọi `get_metadata` lấy khung trước → chỉ gọi `get_design_context` cho phần cần làm → một lần `get_screenshot` cuối cùng. Design token từ `get_variable_defs` được `#designTokens` chuyển thành code (cố định, không tốn token output của model).

Cách dùng: chọn **AAOS Figma UI Dev**, dán link frame và màn hình đích, vd. `https://www.figma.com/design/<file>?node-id=12-345 → SettingsScreen.kt`.

### Quy trình Figma → board (AAOS Figma Delivery)

```
Link Figma ─► 1 Đọc thiết kế ─► 2 Spec màn hình ─► 3 Code ─► 4 Build (Gradle)
           ─► 5 adb connect + cài + mở app ─► 6 Test trên board (tap / gõ / uiDump / chụp màn hình) ─► 7 report.html
```
Ví dụ: `https://www.figma.com/design/<file>?node-id=12-345 → HvacScreen.kt, board 192.168.1.50`.
Thêm *"dừng sau bước spec để tôi duyệt"* nếu muốn xem kế hoạch trước. Cài APK và lệnh shell trên thiết bị đều hỏi xác nhận.

Evidence lưu ở `evidence/<thời-gian>_<tên>/`: mỗi bước kiểm tra một ảnh chụp, logcat warning/error khi lỗi, `report.md` và `report.html` (thiết bị, phiên bản Android, APK, link Figma, pass/fail từng bước).

<p align="center"><img src="docs/images/evidence-report.png" width="620" alt="Báo cáo evidence"/></p>

<p align="center"><img src="docs/images/figma-mcp.png" width="560" alt="Figma MCP server do Token Guard đăng ký"/></p>

## Tool và skill cho agent mode

| Tool | Dùng thay cho | Kết quả |
|---|---|---|
| `#trimLog` | Đọc log thô | Log logcat / tombstone / Gradle / Soong / JUnit chỉ còn lỗi và frame liên quan (vd. 689 → 20 dòng) |
| `#readSymbol` | Đọc cả file | Đúng một hàm, method hoặc class kèm số dòng (Kotlin, Java, C/C++, Python, TS, …) |
| `#runTrimmed` | Chạy build trong terminal | Exit code + chỉ phần lỗi; hỏi xác nhận trước khi chạy |
| `#designTokens` | Tự viết file theme | Biến Figma → `FigmaColors.kt` / `FigmaDimens.kt` / `FigmaTypography.kt` hoặc `figma_colors.xml` / `figma_dimens.xml` |
| `#device` | Gõ lệnh adb | `connect`, `info`, `launch`, `tap` (theo id / text / mô tả), `text`, `key`, `swipe`, `back`, `wait`, `shell` chỉ đọc, `instrument` (chạy instrumented test dưới user hiện tại) |
| `#installApk` | Tự `adb install` | APK app mới nhất (hoặc APK androidTest với `test: true`), `-r -t -g --user current` (user 10+ của AAOS), hỏi xác nhận |
| `#uiDump` | XML uiautomator thô / ảnh chụp | Danh sách màn hình gọn: text, id, tâm, kích thước dp, ⚠ touch target < 76 dp |
| `#evidence` | Tự chụp và gom ảnh | `start` → `capture` (ảnh + pass/fail + ghi chú + log) → `finish` (`report.md`, `report.html`) |

Skill: **`/android-log-triage`** (nguyên nhân crash/ANR), **`/build-error-fix`** (Gradle, Soong, CMake, test), **`/figma-to-compose`** (thiết kế → Compose, tiết kiệm token), **`/design-tokens-sync`** (biến Figma → theme), **`/ui-accessibility-check`** (touch 76 dp, chữ dễ liếc, rotary, giới hạn khi lái, tương phản ngày/đêm), **`/device-test-evidence`** (cài, test trên board, báo cáo evidence), **`/compose-ui-testing`** (mẫu test Compose và luật chống test chập chờn).

Chạy **Token Guard: Customize Lean Agent** để chép agent Lean vào `.github/agents/` rồi đổi tool bằng **Configure Tools…**

<p align="center"><img src="docs/images/configure-tools.png" width="720" alt="Configure tools"/></p>

## Helper model

Helper làm các việc rẻ: phân loại câu hỏi kiến thức, tóm tắt lượt cũ, viết lại prompt tiếng Việt dài thành spec tiếng Anh, rút gọn log, dịch câu trả lời.

```jsonc
// settings.json
{
  "tokenGuard.company.baseUrl": "https://<company-host>/v1",
  "tokenGuard.company.model": "<tên model>",
  "tokenGuard.company.apiStyle": "chat",        // hoặc "completion"
  "tokenGuard.helper.provider": "auto"          // model công ty trước, rồi model Copilot rẻ nhất
}
```
Lưu API key bằng **Token Guard: Set Company API Key** (nằm trong SecretStorage của VS Code). Endpoint dùng chứng chỉ tự ký? Mở VS Code với `NODE_EXTRA_CA_CERTS=/path/ca.pem`.

Với `auto`, nếu model công ty chưa cấu hình hoặc lỗi, Token Guard chuyển sang **model Copilot rẻ nhất** (GPT-6 Luna → Claude Haiku 5.5 → GPT-5.4 nano → nhóm mini/flash) và thử lại model công ty sau 5 phút. Token của helper trên Copilot được tính vào ngân sách, nên mặc định chỉ việc `summary` chạy trên Copilot (`tokenGuard.helper.copilotTasks`).

## Dùng với coding agent khác (npm skills)

Không dùng Copilot? Toàn bộ agent và skill cũng có dạng **Agent Skills** kèm toolkit CLI — cho Claude Code, Codex, Cursor, Gemini CLI hoặc agent riêng của công ty:

```bash
npx automotive-android-skills install            # agent tìm thấy + .agents/skills
npx automotive-android-skills install -d <thư-mục> # agent riêng đọc SKILL.md từ một thư mục
```
Chi tiết: [`packages/automotive-android-skills`](packages/automotive-android-skills/README.vi.md).

## Cấu hình

| Setting | Mặc định | Mô tả |
|---|---|---|
| `tokenGuard.budget.limit` | `50000` | Ngân sách token Copilot mỗi phiên |
| `tokenGuard.history.keepRecentTurns` | `3` | Số lượt giữ nguyên văn; lượt cũ hơn được tóm tắt |
| `tokenGuard.history.maskOldCode` | `true` | Thay code cũ bằng ghi chú + gắn code hiện tại từ disk |
| `tokenGuard.history.keepCodeTurns` | `1` | Số câu trả lời gần nhất giữ nguyên code |
| `tokenGuard.router.enabled` | `true` | Cho helper trả lời câu hỏi kiến thức |
| `tokenGuard.spec.rewrite` / `spec.minTokens` | `auto` / `150` | Viết lại prompt dài thành spec tiếng Anh |
| `tokenGuard.log.minLines` / `log.aiDigestAboveLines` | `20` / `80` | Ngưỡng nhận diện log và nhờ AI rút gọn |
| `tokenGuard.context.maxLines` | `200` | Số dòng code tối đa đưa vào context |
| `tokenGuard.output.language` | `auto` | `auto` · `vi` · `en` · `translate` |
| `tokenGuard.helper.provider` | `auto` | `auto` · `company` · `copilot` · `off` |
| `tokenGuard.helper.copilotTasks` | `["summary"]` | Việc helper được phép chạy trên Copilot |
| `tokenGuard.model.vendor` / `model.family` | trống | Cố định model cho `@lean` |
| `tokenGuard.agents.automotive` | `true` | Hiện bộ agent AAOS và luật chung |
| `tokenGuard.agents.androidUi` | `true` | Hiện agent UI trên xe và luật UI chung |
| `tokenGuard.figma.mcpServer` | `remote` | `remote` · `desktop` · `off` |
| `tokenGuard.adb.path` | trống | Đường dẫn `adb` (mặc định: `$ANDROID_HOME/platform-tools`, rồi PATH) |
| `tokenGuard.device.serial` | trống | Serial hoặc `ip:port` mặc định của thiết bị |
| `tokenGuard.evidence.dir` | `evidence` | Thư mục lưu evidence |

## Lệnh

`Token Guard:` Set Company API Key · Test Company Endpoint · Test Helper Model · Select Helper Model… · Select Model for @lean… · Customize Lean Agent · Open Test Evidence Folder · Show Stats · Reset Budget · Open Full Log

## Benchmark

5 bài code (CAN parser, sửa bug từ logcat, file 596 dòng, SOME/IP, phiên 8 lượt), 58 test ẩn. Claude Sonnet đóng vai Copilot; helper = model Copilot rẻ nhất; **đã tính cả token của helper**.

| Bài | Không dùng Token Guard | Có Token Guard | Tiết kiệm | Test |
|---|---|---|---|---|
| Sửa bug từ logcat (log 560 dòng) | 49.9k | 4.2k | **−92 %** | 8/8 |
| File lớn (596 dòng) | 21.5k | 2.1k | **−90 %** | 9/9 |
| Phiên dài (8 lượt) | 39.3k | 12.1k | **−69 %** | 12/12 |
| CAN parser | 16.9k | 5.5k | −67 % | 15/15 |
| SOME/IP | 7.2k | 3.4k | −53 % | 14/14 |
| **Tổng** | **134.8k** | **27.3k** | **−80 %** | **58/58**, đúng ngay lần đầu 20/20 |

Chi phí ước tính (Sonnet 5.5 làm model chính, Haiku 5.5 làm helper): $0.42 → $0.084. Mỗi nhánh chạy 1 lần; giá theo bảng giá GitHub Copilot (10/2026). Chi tiết và harness: [`benchmark/RESULTS.md`](benchmark/RESULTS.md).

## Cách hoạt động

```
@lean <câu hỏi>
  ├─ Router (helper)      câu hỏi kiến thức → helper trả lời (0 token Copilot)
  ├─ Lịch sử              giữ N lượt gần nhất, lượt cũ được tóm tắt (có cache, tăng dần)
  ├─ Code cũ              được che; bản hiện tại đọc lại từ disk
  ├─ Log                  lọc bằng rule (logcat, tombstone, Gradle, Soong, JUnit) → lưu log đầy đủ
  ├─ Spec                 prompt tiếng Việt dài → spec tiếng Anh gọn (code được bảo vệ bằng placeholder)
  ├─ Code context         selection / hàm đang đứng / #file, có giới hạn số dòng
  └─ Copilot (vscode.lm)  + luật "chỉ trả code đã sửa" + ngân sách
```

Copilot trong VS Code đã tự làm compaction, prompt caching, deferred tools, sửa bằng diff và `read_file` theo dải dòng; Token Guard không làm lại những phần đó. Cache giảm **tiền** chứ không giảm **số token** — khi cuộc thi đếm token, các bước lọc của Token Guard vẫn có tác dụng.

## Giới hạn

- `@lean` chỉ tối ưu các yêu cầu đi qua `@lean`; các agent tối ưu bằng luật và tool, không sửa prompt gốc của Copilot.
- Số token là ước lượng bằng `countTokens`, không phải số liệu tính tiền.
- Mỗi lượt `@lean` có thể thêm 1–3 lần gọi helper (chậm hơn một chút).
- Build AOSP (`m`) cần Linux; các phần khác chạy được trên mọi hệ điều hành.
- Tool thiết bị cần `adb` (Android SDK platform-tools) và board kết nối qua USB hoặc TCP (`adb tcpip 5555`).

## Cấu trúc mã nguồn

```
src/extension.ts      handler @lean, phân loại, ghép message, lệnh
src/tools.ts          trimLog, readSymbol, runTrimmed (tool cho agent mode)
src/helper.ts         chọn helper: model công ty ↔ model Copilot rẻ nhất
src/companyLlm.ts     client OpenAI-compatible (chat & completion)
src/context.ts        lịch sử → lượt, tóm tắt có cache, code context
src/logTrimmer.ts     lọc log bằng rule
src/codeGuard.ts      che code và placeholder
src/budget.ts         status bar, thống kê
src/modelPicker.ts    QuickPick chọn model trong Settings
src/designTokens.ts   biến Figma → token Compose / XML
src/figmaMcp.ts       đăng ký Figma MCP server chính thức
src/device.ts         tool adb: device, installApk, uiDump, báo cáo evidence
src/prompts.ts        toàn bộ system prompt
agents/               Lean, automotive/*.agent.md, android-ui/*.agent.md
skills/               log triage, build fix, figma-to-compose, design-tokens-sync, ui-accessibility-check
instructions/         luật chung AAOS Kotlin/Java và UI Android
benchmark/            harness benchmark và kết quả
```

Build từ mã nguồn: `npm install && npm run compile`, nhấn **F5** để debug, `npx @vscode/vsce package` để tạo file `.vsix`.

## License

[MIT](LICENSE)
