# Phân tích yêu cầu đăng ký tài khoản HiveShelf

## 1. Tổng quan kiểm tra độ phủ

- Phân hệ: đăng ký bằng email/mật khẩu; định danh story chưa được xác nhận bằng issue trong repo.
- Ngày rà soát: 2026-12-15.
- Phương pháp: OpenBA-Kit `/gap`, quy tắc mã nghiệp vụ và phát hiện yêu cầu mơ hồ; tham khảo quy tắc Gherkin và API.
- Căn cứ: story người dùng cung cấp trong chat; ADR-001/003/005/008; docs/erd.md; README; schema Prisma; shared errors/Language; Origin guard, auth rate limit, validation pipe và exception filter.
- Chưa có SRS, wireframe hoặc test cases riêng của tính năng để đối chiếu. Mã nền tảng và test có trong source không đồng nghĩa đã chạy pass trong lần phân tích này.
- Theo quyết định của người dùng: không dùng README-W2.md làm điều kiện triển khai. ADR-005/008 vẫn Proposed; quyết định này không thay đổi trạng thái ADR.
- Trạng thái báo cáo: phân tích đã hoàn tất; người dùng giao quyền quyết định contract trong chat. Mục 4 ghi quyết định triển khai, không xác nhận đã viết code hoặc chạy test.

## 2. Phạm vi và quy tắc đã có căn cứ

| Mã          | Điều kiện                                                          | Kết quả bắt buộc                                                                                | Ngoại lệ / giới hạn                                                              |
| ----------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| BR-AUTH-001 | Request đăng ký hợp lệ và email chưa tồn tại                       | Tạo User UNVERIFIED, emailVerifiedAt null và gán READER trong cùng transaction                  | Không tự đăng nhập hoặc chuyển ACTIVE trong story này                            |
| BR-AUTH-002 | Nhận email                                                         | Chuẩn hóa trim/lowercase, unique tại DB                                                         | Không tự bỏ dấu chấm hoặc phần +tag                                              |
| BR-AUTH-003 | Mật khẩu dưới 8 ký tự, trùng email hoặc xác nhận không khớp        | Trả lỗi theo trường; không tạo tài khoản                                                        | Cách đếm ký tự và phép so sánh được chốt ở mục 4                                 |
| BR-AUTH-004 | acceptTerms khác true, kể cả client bỏ qua form                    | Từ chối đăng ký phía server; nút UI bị vô hiệu khi chưa đồng ý                                  | Chưa có yêu cầu lưu lịch sử chấp thuận                                           |
| BR-AUTH-005 | Email mới, email trùng không phân biệt hoa thường hoặc unique race | Response cùng status/body; email trùng không sinh user/role/event mới                           | Lỗi hạ tầng thực sự vẫn là lỗi; không hứa thời gian tuyệt đối giống nhau         |
| BR-AUTH-006 | Lưu mật khẩu                                                       | Chỉ lưu bản băm argon2; không ghi mật khẩu gốc vào DB/log/event                                 | Shared không phụ thuộc argon2, Prisma hoặc NestJS                                |
| BR-AUTH-007 | Transaction tạo user và role đã commit                             | Phát user.registered, payload tối thiểu userId/locale                                           | Không giữ transaction khi gửi mail; lỗi handler không đảo thành thất bại đăng ký |
| BR-AUTH-008 | Origin thiếu/null/ngoài WEB_ORIGIN                                 | Từ chối qua AuthOriginGuard                                                                     | Cần tích hợp guard vào endpoint thật                                             |
| BR-AUTH-009 | Vượt policy đăng ký hiện có                                        | HTTP 429, ApiError TOO_MANY_REQUESTS, Retry-After                                               | Nền tảng hiện là 3 request/15 phút/IP/route, bộ đếm trong RAM từng tiến trình    |
| BR-AUTH-010 | Tạo User                                                           | uiLocale dùng Language vi/en, mặc định vi; status thuộc UNVERIFIED/ACTIVE/LOCKED/BANNED/DELETED | Không thêm uiLanguage; quyền của các trạng thái về sau thuộc story liên quan     |

Không mở rộng card sang login/session, thực thi xác thực email, bảng permission, UI quản trị role hoặc outbox bền vững. Contract chuyển giao cho US-1.2 vẫn thuộc card.

## 3. Bảng phát hiện lỗ hổng và điểm nghẽn

High: có thể sai AC, lộ thông tin hoặc phá tính toàn vẹn dữ liệu. Medium: chưa xác định được hành vi/kiểm thử. Đây là mức tác động, không phải xác nhận lỗi đã xảy ra.

| Gap ID  | Phân loại          | Vị trí                   | Thiếu sót / rủi ro                                                                                            | Tác động | Giải pháp đề xuất                                                                                                                                     |
| ------- | ------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| GAP-001 | Dữ liệu biên       | Contract đầu vào         | Chưa chốt giới hạn email/tên/mật khẩu, cách đếm Unicode, email quốc tế                                        | Medium   | Chốt các giới hạn và chính sách Unicode; kiểm thử biên trước khi viết schema; không âm thầm cắt chuỗi                                                 |
| GAP-002 | Quy tắc nghiệp vụ  | Mật khẩu trùng email     | Story nói có quy tắc thống nhất nhưng chưa ghi phép so sánh cụ thể                                            | High     | Đề xuất so sánh password.trim().toLowerCase() với email chuẩn hóa; giữ nguyên mật khẩu để băm và xác nhận                                             |
| GAP-003 | Contract API       | Success response         | HTTP 200/202 và code đã được đề xuất nhưng chưa chốt                                                          | Medium   | Chọn một status/code trung tính; không userId/status/Location phân biệt; UI không khẳng định tạo user hoặc gửi mail thành công                        |
| GAP-004 | Error/i18n         | Zod + exception filter   | Filter hiện trả details.code = Zod issue code; các lỗi refine có thể cùng custom, không phân biệt nguyên nhân | High     | Chốt cơ chế truyền mã validation ổn định tới UI trong details của ApiError; không đổi envelope toàn repo chỉ để theo mẫu BA                           |
| GAP-005 | Toàn vẹn DB        | User + UserRole          | Chưa có schema hoặc test rollback/unique race                                                                 | High     | Unique email chuẩn hóa tại DB; tạo user+role atomically; bắt đúng unique constraint email; không che lỗi FK/constraint khác                           |
| GAP-006 | Mô hình role       | Shared/Prisma/ERD        | Contract Role thuần không tự quyết định enum hay bảng DB; ERD hiện mô tả Role + UserRole                      | High     | Đề xuất giữ bảng roles(code unique) + user_roles(user_id, role_id), seed bốn code ổn định; shared export contract thuần; chưa triển khai Permission   |
| GAP-007 | Sự kiện / tích hợp | user.registered → US-1.2 | Chưa rõ ai sở hữu retry, xử lý gọi lặp và lỗi dispatch                                                        | High     | Chốt handler bất đồng bộ, báo lỗi an toàn, xử lý gọi lặp; US-1.2 sở hữu retry/resend; không tự kích hoạt gửi mail lại chỉ vì request trùng            |
| GAP-008 | Luồng ngoại lệ     | Timeout/mất mạng         | Client không biết request đã commit; retry có thể gặp email đã tồn tại                                        | Medium   | Dùng thông báo chưa xác nhận kết quả; cho thử lại có kiểm soát; cùng response trung tính và tối đa một user; không tự retry vô hạn                    |
| GAP-009 | Chống dò email     | Các status tài khoản     | Cần xác nhận response với email ACTIVE/LOCKED/BANNED/DELETED; soft-deleted email có được tái sử dụng không    | High     | Đề xuất cùng response cho mọi email đang có hàng unique, không đổi mật khẩu/trạng thái/role; không tái sử dụng email trong card này                   |
| GAP-010 | Giới hạn vận hành  | US-16.1                  | Có policy/guard/test nền nhưng chưa gắn endpoint; storage RAM không dùng chung                                | High     | Gắn đúng nền có sẵn; test endpoint thật và Origin; tuân thủ cổng deploy/proxy/IP hiện có, không mặc định nền đã đủ cho nhiều instance                 |
| GAP-011 | Logging            | Request/errors           | Redaction hiện có không chứng minh mọi error path đăng ký đều an toàn                                         | High     | Không log DTO/mật khẩu/hash; test marker bí mật qua response, validation, lỗi DB/hash/event; rà soát log exception có thể mang dữ liệu query          |
| GAP-012 | Doc drift          | docs/erd.md              | Bản review ghi ACTIVE default, SUSPENDED/DEACTIVATED và VI/EN                                                 | High     | Đồng bộ status theo story và uiLocale vi/en; cập nhật nguồn sơ đồ/render liên quan theo workflow hiện có, không sửa trạng thái ADR                    |
| GAP-013 | UX/a11y            | Form                     | Chưa định nghĩa focus lỗi, kết quả gửi, lỗi mạng/429 và thao tác bàn phím                                     | Medium   | Label, mô tả lỗi liên kết field, focus lỗi đầu tiên, thông báo kết quả có thể được công nghệ hỗ trợ đọc; chặn submit lặp khi pending; vi/en           |
| GAP-014 | Điều khoản         | Nội dung tạm             | Chưa xác định URL/nội dung bản tạm và có cần lịch sử chấp thuận không                                         | Medium   | Có nội dung truy cập được bằng bàn phím; card hiện chỉ kiểm tra boolean; nếu cần lưu version/time phải bổ sung yêu cầu rõ ràng                        |
| GAP-015 | Tài nguyên băm     | API                      | Chưa chốt biến thể/tham số argon2 và giới hạn input trước băm                                                 | High     | Chọn, ghi lại cấu hình phía API; benchmark trong môi trường mục tiêu và kiểm tra env nếu cấu hình hóa; không tự đặt SLA hay tuyên bố timing bằng nhau |

## 4. Contract đã chốt trong bước 2

| ID   | Quyết định                    | Nội dung triển khai                                                                                                                                                                                                                                                                                                          | Trạng thái                                              |
| ---- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| D-01 | Giới hạn input                | Email tối đa 254 ký tự ASCII sau chuẩn hóa; displayName trim, 1–100 Unicode code points; password và confirmPassword tối đa 128 Unicode code points; password tối thiểu 8. Dùng Array.from(value).length cho code points; không dùng riêng string.length. Xác nhận phải khớp nguyên bản, không tự cắt hoặc chuẩn hóa Unicode | Đã chốt; các giới hạn ngoài min 8 là quyết định bổ sung |
| D-02 | Chính sách email              | Trim/lowercase rồi kiểm tra email ASCII bằng Zod dùng chung. Chưa hỗ trợ local-part hoặc domain viết trực tiếp bằng Unicode; domain punycode ASCII được kiểm tra như domain ASCII. Không bỏ dấu chấm/+tag, không tự chuyển IDN hoặc kiểm tra mailbox tồn tại                                                                 | Đã chốt cho card này                                    |
| D-03 | So sánh mật khẩu/email        | Dùng password.trim().toLowerCase() chỉ để từ chối trùng email chuẩn hóa; băm và so khớp confirmPassword bằng chuỗi nguyên bản                                                                                                                                                                                                | Đã chốt                                                 |
| D-04 | Success                       | HTTP 202 + {code: REGISTRATION_RECEIVED} cho email mới/trùng/race. Không Set-Cookie hoặc Location theo user. UI vi: “Yêu cầu đăng ký đã được tiếp nhận. Nếu đủ điều kiện, bạn sẽ nhận được email hướng dẫn.”; en: “Your registration request has been received. If eligible, you will receive an email with instructions.”   | Đã chốt; không bảo đảm mail đã được gửi                 |
| D-05 | Validation errors             | HTTP 400 VALIDATION_ERROR, giữ ApiError hiện có. Khai báo mã validation thuần trong shared; custom Zod issues mang params.validationCode, adapter API chỉ nhận mã trong danh sách cho phép để đưa vào details.code; giữ fallback cho schema cũ. Không dùng message tự do làm mã dịch                                         | Đã chốt; adapter và UI sẽ triển khai ở bước tương ứng   |
| D-06 | Role DB                       | Bảng roles có id UUID sinh ở DB, code unique gồm READER/CONTRIBUTOR/EDITOR/ADMIN; user_roles dùng khóa ghép user_id/role_id và created_at. Seed role bằng upsert code; shared export Role dạng const + union type; không thêm Permission                                                                                     | Đã chốt                                                 |
| D-07 | Email đã có ở mọi status      | Response trung tính; không tái sử dụng email kể cả DELETED, không cập nhật password/status/role và không phát lại event hoặc gửi mail do request trùng                                                                                                                                                                       | Đã chốt; khôi phục/xóa danh tính là scope riêng         |
| D-08 | Contract ngoài field cho phép | Request và success response dùng strict object; role/status do server quyết định. acceptTerms chỉ nhận boolean true, không coerce string. Chỉ có sáu field request đã liệt kê dưới đây                                                                                                                                       | Đã chốt                                                 |
| D-09 | Locale                        | Thiếu uiLocale dùng vi; null/chuỗi rỗng/ngoài vi,en trả lỗi; trang en gửi en tường minh. Dùng Language hiện có                                                                                                                                                                                                               | Đã chốt                                                 |

Request gồm email, displayName, password, confirmPassword, acceptTerms, uiLocale. Tên public exports: RegisterRequestSchema, RegisterRequest (kiểu sau parse), RegisterRequestInput (kiểu đầu vào), RegisterResponseSchema, RegisterResponse. Phân biệt input/output do uiLocale có default.

Mã validation được chốt: REQUIRED, INVALID_TYPE, INVALID_EMAIL, EMAIL_TOO_LONG, DISPLAY_NAME_REQUIRED, DISPLAY_NAME_TOO_LONG, PASSWORD_TOO_SHORT, PASSWORD_TOO_LONG, PASSWORD_MATCHES_EMAIL, PASSWORD_CONFIRMATION_MISMATCH, TERMS_REQUIRED, INVALID_LOCALE, UNKNOWN_FIELD. Có thể trả nhiều lỗi trên các field khác nhau; không chèn giá trị người dùng vào message/code. Field confirmPassword thiếu dùng REQUIRED, khác password dùng PASSWORD_CONFIRMATION_MISMATCH. TERMS_REQUIRED áp dụng acceptTerms thiếu hoặc khác boolean true; INVALID_LOCALE áp dụng giá trị locale không hợp lệ. Tại UI, nhãn và thông báo đều lấy từ i18n.

Các quyết định vận hành kèm theo:

- Event contract: user.registered, payload {userId, locale}, trong đó locale lấy từ uiLocale đã lưu. Handler trả Promise<void>; dispatcher bắt cả lỗi sync/async, chỉ log mã lỗi an toàn và userId, không log DTO/raw exception. US-1.2 sở hữu retry/resend và xử lý gọi lặp; card này không thêm queue/retry bền vững. Không await việc gửi email để giữ request/transaction mở.
- Băm ở API trước thao tác tạo DB cho mọi request hợp lệ, kể cả email trùng; dùng bản băm đó khi tạo mới. Chỉ coi unique violation trên email là nhánh trùng; không dùng sleep ngẫu nhiên hoặc tuyên bố timing bằng nhau. Tham số argon2 được quyết định/kiểm chứng ở bước backend, không phải contract shared.
- Rate limit/Origin kế thừa đúng nền hiện có, HTTP 429 kèm Retry-After, HTTP 403 cho Origin không hợp lệ. Lỗi DB/hash trước commit trả ApiError 5xx; lỗi dispatch sau commit không thay response thành thất bại.
- Mất mạng/timeout: UI thông báo chưa xác nhận kết quả, kết thúc pending và cho phép thử lại thủ công; không tự retry POST. Trạng thái pending ngăn submit lặp. Khi 429, hiển thị hướng dẫn theo Retry-After.
- Điều khoản tạm: nội dung vi/en tại /[locale]/terms, liên kết qua helper i18n; xác nhận bắt buộc ở server. Chưa lưu version/time chấp thuận trong card này.
- Form dùng label/aria-describedby, focus field lỗi đầu tiên và thông báo kết quả qua vùng trạng thái; kiểm tra bằng bàn phím và ở chiều rộng 375px/1280px. Màn hình này không có danh sách nên không tạo trạng thái rỗng giả.

Các nhận định kỹ thuật là phân tích source và đề xuất, không thay cho benchmark, kiểm thử bảo mật hoặc quyết định sản phẩm.

## 5. Kịch bản nghiệm thu cần bổ sung

Các kịch bản dưới đây mở rộng độ phủ của story, áp dụng cùng các quyết định ở mục 4.

```gherkin
Scenario: Chặn request bỏ qua checkbox phía client
  Given một email chưa được đăng ký
  When client gửi request với acceptTerms bằng false hoặc thiếu acceptTerms
  Then API trả lỗi validation cho acceptTerms
  And không tạo user, role assignment hoặc user.registered

Scenario: Rollback khi không gán được role
  Given request hợp lệ và email chưa tồn tại
  When thao tác gán READER trong transaction thất bại
  Then transaction không để lại user hoặc role assignment mới
  And không phát user.registered
  And API trả lỗi hệ thống theo ApiError

Scenario: Tranh chấp email chuẩn hóa
  Given chưa có user cho email chuẩn hóa tương ứng
  And các request được phép qua rate limit
  When hai request hợp lệ cho cùng email với khác biệt hoa thường hoặc khoảng trắng chạy đồng thời
  Then DB chỉ có một user và một gán READER cho user đó
  And hai response có cùng status và success body
  And chỉ nhánh tạo mới phát user.registered

Scenario: Handler thất bại sau commit
  Given user UNVERIFIED và READER đã commit thành công
  When handler user.registered thất bại
  Then dữ liệu đã commit vẫn tồn tại
  And response đăng ký vẫn là response trung tính
  And lỗi handler được ghi nhận mà không chứa mật khẩu

Scenario: Request thất bại do Origin
  Given request hợp lệ về body
  When Origin bị thiếu, bằng null hoặc không nằm trong allowlist
  Then API trả 403 theo ApiError
  And không tạo user hoặc event

Scenario: Bảo vệ dữ liệu nhạy cảm
  Given request chứa một mật khẩu có marker kiểm thử
  When xử lý thành công hoặc đi qua các nhánh lỗi validation và hệ thống
  Then DB chỉ lưu bản băm argon2 nếu tạo thành công
  And response, event và log không chứa mật khẩu gốc
```

Ngoài các kịch bản trên, cần test mốc 7/8 ký tự, giới hạn trên sau khi chốt, Unicode, thiếu/sai locale, email/tên sai định dạng, confirm thiếu/không khớp, duplicate theo từng status, 429/Retry-After và log endpoint thật. Test retry sau mất response phải kiểm tra không tạo thêm user/role; không cần khẳng định event RAM giao nhận đúng một lần.

## 6. Kết luận và bước kế tiếp

Story bao phủ luồng chính và yêu cầu chống dò email; contract đã chốt ở mục 4 theo quyền quyết định người dùng giao. Việc thiếu các model/endpoint/page là công việc dự kiến, không phải lỗi regression đã được xác nhận.

Bước 2 hoàn tất. Tiếp tục bước 3: shared contract và validation tests, chia nhỏ để người dùng thực hiện tuần tự. Chỉ sau khi người dùng hoàn thành bước đang hướng dẫn mới chuyển tiếp. Báo cáo này không xác nhận DoR/DoD, CI hoặc test đã pass. Các khoảng trống trong mục 3 ghi lại phát hiện ban đầu; quyết định ở mục 4 là căn cứ triển khai mới nhất.
