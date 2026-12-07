# Token Guard (`@lean`)

> **Cài nhanh:** tải `release/token-guard-0.5.0.vsix` → VS Code: `Extensions` → `…` → `Install from VSIX…`. Benchmark: `benchmark/RESULTS.md`.

Chat participant cho VS Code giúp **Copilot tiết kiệm token**, bằng cách dùng **model nội bộ của công ty** (endpoint OpenAI-compatible) để làm các việc "rẻ" trước khi gửi sang Copilot.

```
@lean <câu hỏi>
  ├─ Router (model công ty): câu hỏi kiến thức → model công ty trả lời luôn (0 token Copilot)
  ├─ History: giữ N lượt gần nhất, các lượt cũ → model công ty tóm tắt (có cache, tóm tắt tăng dần)
  ├─ Log: lọc bằng rule (logcat / stack trace) → nếu vẫn dài, model công ty rút gọn + kiểm tra không mất exception
  ├─ Spec: prompt tiếng Việt → spec tiếng Anh gọn (code được bảo vệ bằng placeholder, không bị AI sửa)
  ├─ Code context: chỉ selection / hàm đang đứng / #file đính kèm (giới hạn số dòng)
  └─ Copilot (vscode.lm) + rules "chỉ trả code đã sửa" + budget trên status bar
```

## Cài đặt & chạy thử

```bash
npm install
npm run compile
```
Mở thư mục này trong VS Code → nhấn **F5** → cửa sổ Extension Development Host hiện ra.

Hoặc đóng gói thành `.vsix` để cài: `npm run package` → Extensions → `...` → *Install from VSIX*.

Yêu cầu: VS Code ≥ 1.96, đã đăng nhập GitHub Copilot Chat.

## Cấu hình model công ty

`settings.json`:
```jsonc
{
  "tokenGuard.company.baseUrl": "https://<noa-host>/v1",   // hoặc URL đầy đủ .../v1/chat/completions
  "tokenGuard.company.model": "<tên model>",
  "tokenGuard.company.apiStyle": "chat",                     // "completion" nếu chỉ có /v1/completions
  "tokenGuard.budget.limit": 50000
}
```
Command Palette → **Token Guard: Set Company API Key** (lưu trong SecretStorage, không nằm trong settings).
Kiểm tra kết nối: **Token Guard: Test Company Endpoint**.

> Endpoint nội bộ dùng chứng chỉ tự ký? Thêm CA công ty bằng biến môi trường `NODE_EXTRA_CA_CERTS=/path/ca.pem` trước khi mở VS Code.
> Nếu gateway cần header riêng: `tokenGuard.company.extraHeaders`.

Chưa cấu hình model công ty thì extension vẫn chạy: lọc log bằng rule, giới hạn context, rules output gọn, budget — chỉ không có router/tóm tắt/spec.

## Cách dùng

| Lệnh | Ý nghĩa |
|---|---|
| `@lean <câu hỏi>` | Tự động: router → nén → Copilot |
| `@lean /code ...` | Bỏ qua router, chắc chắn gửi Copilot |
| `@lean /ask ...` | Hỏi model công ty, 0 token Copilot |
| `@lean /raw ...` | Gửi Copilot **không nén** — dùng để so sánh |
| `@lean /stats` | Bảng token theo thành phần + tổng tiết kiệm |

Cuối mỗi câu trả lời có dòng `🛡️ in · out · tiết kiệm · tổng/budget`. Status bar đổi vàng ở 70%, đỏ ở 90%, chặn khi vượt budget.

Mẹo: bôi đen đúng đoạn code cần sửa trước khi hỏi — extension chỉ gửi phần đó. Không bôi đen thì gửi hàm/class đang đặt con trỏ.

## Settings khác

| Key | Mặc định | |
|---|---|---|
| `tokenGuard.history.keepRecentTurns` | 3 | Lượt giữ nguyên văn |
| `tokenGuard.router.enabled` | true | Bật router |
| `tokenGuard.spec.rewrite` | auto | auto / always / never |
| `tokenGuard.log.minLines` | 20 | Ngưỡng nhận diện log |
| `tokenGuard.log.aiDigestAboveLines` | 80 | Sau rule còn > N dòng thì nhờ AI rút gọn |
| `tokenGuard.context.maxLines` | 200 | Giới hạn dòng code đưa vào |
| `tokenGuard.output.language` | auto | Ngôn ngữ phần giải thích — xem bên dưới |

## Thay đổi v0.5 — bộ agent Android Automotive
Cài extension là có sẵn 6 agent trong dropdown **Agent** (tắt bằng setting `tokenGuard.agents.automotive`):
AAOS Architect (plan) · AAOS App Dev (Kotlin) · AAOS Platform Dev (Java/CarService/AIDL) · AAOS Test Engineer · AAOS Code Reviewer · AAOS Debugger.
Có nút handoff giữa các agent (Plan → Implement → Tests → Review → Fix) và file instructions chung cho `.kt/.java/Android.bp/AndroidManifest.xml`.
Muốn sửa: chép file từ `agents/automotive/` vào `.github/agents/` của project rồi đổi `name`.

## Thay đổi v0.4 — Lean agent, skills, tools
- **Custom agent "Lean"** (chọn trong dropdown Agent của Copilot Chat): chỉ dùng tool `read`, `search`, `edit`, `todo` + 3 tool của Token Guard; instructions bắt đọc theo đoạn, không đọc log thô, trả lời ngắn.
- **3 tool cho agent mode** (cũng gọi được bằng `#trimLog`, `#readSymbol`, `#runTrimmed`):
  - `trimLog`: lọc logcat / tombstone / Gradle / Soong / JUnit, lưu log đầy đủ ra file.
  - `readSymbol`: chỉ đọc một hàm / class (Kotlin, Java, C/C++, Python, TS…).
  - `runTrimmed`: chạy build/test (có hỏi xác nhận), chỉ trả lỗi; output đầy đủ lưu ra file.
- **2 skill**: `/android-log-triage`, `/build-error-fix`.
- Lệnh **Token Guard: Customize Lean Agent** chép agent ra `.github/agents/lean-custom.agent.md` để sửa tools (nút "Configure Tools..." của VS Code) và instructions.
- `/stats` có thêm dòng token mà các tool đã giữ lại không cho vào agent loop.

## Thay đổi v0.3.1 / v0.3.2
- Chọn model ngay trong Settings: link "Select…" mở QuickPick (lệnh `Token Guard: Select Helper Model` / `Select Lean Model`), ghi vendor+family vào settings.
- Mục **Auto** = model Copilot rẻ nhất theo bảng giá GitHub: GPT-6 Luna → Claude Haiku 5.5 ($0.10 in · $0.50 out / 1M) → GPT-5.4 nano → nhóm flash/mini.
- Benchmark v0.3 (model công ty chết, helper = Copilot rẻ nhất, tính cả token helper): −80% token, −80% chi phí, 58/58 test — xem `aict-bench/RESULTS.md`.

## Thay đổi v0.3

- **Toàn bộ UI tiếng Anh**: menu, command, setting, thông báo, progress, `/stats`.
- **Helper model có dự phòng** (`tokenGuard.helper.provider`, mặc định `auto`): helper làm router, tóm tắt history, viết spec, rút gọn log, dịch. `auto` = dùng model công ty trước; nếu chưa cấu hình hoặc lỗi/timeout thì chuyển sang **model Copilot rẻ** và tạm bỏ qua model công ty 5 phút.
  - `tokenGuard.helper.copilotFamily`: family của model Copilot dùng làm helper (vd. `gpt-4o-mini`); để trống = tự chọn model có tên kiểu mini/nano/flash/haiku.
  - `tokenGuard.helper.copilotTasks` (mặc định `["summary"]`): việc nào được chạy trên Copilot helper. Token của helper trên Copilot **được tính vào budget**, nên mặc định chỉ bật `summary` (trả một lần, tiết kiệm ở mọi lượt sau). Thêm `router`/`answer` nếu model rẻ là miễn phí trong gói của anh; `spec`, `logDigest`, `translate` thường tốn hơn phần tiết kiệm khi tính bằng token Copilot.
  - Lệnh mới **Token Guard: Test Helper Model** cho biết helper đang chạy qua model công ty hay model Copilot nào.
- `tokenGuard.model.vendor` / `tokenGuard.model.family`: ép `@lean` dùng một model cố định.

## Thay đổi v0.2

- **Che code cũ trong history** (`history.maskOldCode`, mặc định bật): code block trong câu trả lời cũ (trừ `history.keepCodeTurns` lượt gần nhất) được thay bằng 1 dòng ghi chú; extension tự gắn **bản hiện tại** của file/hàm đó từ disk ("Current code") → model không sửa trên bản cũ.
- **Spec có điều kiện** (`spec.minTokens`, mặc định 150): prompt ngắn giữ nguyên câu gốc — benchmark cho thấy viết lại prompt ngắn tiết kiệm rất ít nhưng là nguồn sai duy nhất.
- **Lọc build/test log**: Gradle (Kotlin/Java compile, unit test), Soong/Ninja (AOSP), clang/javac; bỏ progress/UP-TO-DATE/download, giữ lỗi đầu tiên + dòng code + dấu `^`, cắt dòng lệnh dài, gộp lỗi lặp.
- **Ưu tiên frame code của mình**: stack trace giữ 3 frame đầu, sau đó bỏ frame framework (android.*, junit, gradle, reflect, coroutines internals).
- **Đường lấy lại log gốc**: log bị lọc luôn được lưu nguyên văn; nút "Mở log đầy đủ" dưới câu trả lời (bài học từ GitHub: nén output mà không có đường lấy lại có thể làm tổng token *tăng*).

Benchmark proxy (5 task, 58 test ẩn, Sonnet thay Copilot, Haiku thay model công ty): raw 134.8k → v0.1 30.4k (−77%) → **v0.2 25.6k (−81%)**; đúng ngay lần đầu 20/20 lượt (v0.1: 19/20); 58/58 test; token model công ty 7.8k → 3.3k. Mỗi nhánh chạy 1 lần — cần đo lại với Copilot thật.

## Những gì Copilot trong VS Code đã tự làm (không làm lại)

Compaction khi gần đầy context, prompt caching, tool search/deferred tools, edit bằng `replace_string_in_file`, `read_file` theo dải dòng. Lưu ý: cache giảm *tiền* chứ không giảm *số token* — nếu cuộc thi đếm token thô, các bước của Token Guard vẫn có tác dụng.

## Ngôn ngữ trả lời

Prompt được đổi thành spec tiếng Anh để Copilot hiểu chính xác và tốn ít token input, nhưng phần **giải thích** vẫn có thể ra tiếng Việt:

| `output.language` | Cách làm | Token Copilot | Tốc độ |
|---|---|---|---|
| `auto` (mặc định) | Prompt có tiếng Việt → Copilot viết phần chữ bằng tiếng Việt, code giữ tiếng Anh | Phần chữ tốn hơn ~1.5–3 lần; code không đổi | Stream bình thường |
| `vi` | Luôn giải thích bằng tiếng Việt | như trên | như trên |
| `en` | Luôn tiếng Anh | Rẻ nhất | như trên |
| `translate` | Copilot trả lời tiếng Anh → model công ty dịch phần chữ (code được khoá bằng placeholder, dịch hỏng thì giữ bản tiếng Anh) | Không tăng | Chậm hơn, hiện kết quả một lần |

Vì rules đã ép "chỉ trả code, giải thích 1–2 câu", phần chữ thường rất ít → `auto` chỉ tốn thêm vài chục token. Dùng `translate` khi hay hỏi kiểu "giải thích vì sao lỗi" (câu trả lời nhiều chữ).

## Giới hạn

- Không can thiệp được Copilot Chat/Agent gốc — chỉ tối ưu khi chat qua `@lean`.
- Số token là **ước lượng** bằng `countTokens`, không phải số liệu billing chính thức.
- Mỗi lượt có thể thêm 1–3 lần gọi model công ty → chậm hơn một chút.
- Chưa có tool calling / tự sửa file (agent). Bản sau: áp diff bằng `WorkspaceEdit`, tool gate qua `vscode.lm.registerTool`.

## Cấu trúc

```
src/extension.ts   handler @lean, router, ghép message, gửi Copilot
src/companyLlm.ts  client OpenAI-compatible (chat & completion), timeout, usage
src/context.ts     history → turns, tóm tắt có cache, lấy code context
src/logTrimmer.ts  lọc logcat/stack trace bằng rule (không phụ thuộc vscode)
src/codeGuard.ts   bảo vệ code bằng placeholder, nhận diện tiếng Việt
src/budget.ts      status bar, thống kê, /stats
src/prompts.ts     toàn bộ system prompt — chỉnh ở đây
```
