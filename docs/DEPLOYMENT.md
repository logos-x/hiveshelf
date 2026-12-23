# Deploy HiveShelf — Vercel + Render

## Trạng thái và kiến trúc

Frontend Next.js chạy trên Vercel Hobby; API NestJS chạy trên Render Free.
PostgreSQL và file storage dùng Supabase Free. Email gửi qua Brevo HTTPS API.
MinIO/SILO và Mailpit tiếp tục phục vụ môi trường local.

Đây là cấu hình beta có giới hạn của các gói miễn phí: API có thể ngủ khi
không có truy cập, project Supabase có thể bị pause và các dịch vụ có quota riêng.
Vercel Hobby dành cho mục đích cá nhân, phi thương mại. Kiểm tra điều kiện và
quota hiện hành trước khi mở rộng sử dụng; dùng tên miền mặc định để bắt đầu.

Lần phát hành đầu dùng `main`. Sau khi smoke test đạt, tạo `staging` và `develop`
từ đúng commit đã phát hành. Quy ước PR xem [CONTRIBUTING](CONTRIBUTING.md).

| Nhánh     | Web                                                      | API và dữ liệu                                          |
| --------- | -------------------------------------------------------- | ------------------------------------------------------- |
| `develop` | Local; có thể dùng Vercel Preview                        | DB local/dev; không dùng DB production                  |
| `staging` | Project Vercel riêng, production branch đặt là `staging` | Service Render riêng theo `staging`, DB và bucket riêng |
| `main`    | Project Vercel production, production branch là `main`   | Blueprint `render.yaml`, DB và bucket production        |

Dùng project Vercel riêng cho staging để có URL ổn định và biến môi trường độc
lập. Vercel gọi deployment của nhánh production của mỗi project là Production;
project staging vẫn chỉ nối dữ liệu staging. Preview của feature branch phải
trỏ API testing/dev, không thừa hưởng API production.

## 1. Chuẩn bị tài khoản và dữ liệu

- Cho Vercel và Render truy cập repo GitHub `logos-x/hiveshelf`.
- Chọn URL Vercel dự kiến hoặc tên miền riêng để điền `WEB_ORIGIN` và `APP_URL`.
- Chọn Render Free. Template không tạo PostgreSQL trên Render.
- Chuẩn bị Supabase Session pooler cổng 5432, bucket private và S3 credentials.
- Lưu CA tải từ Supabase tại `infra/certs/supabase-ca.crt`.
- Chuẩn bị Brevo API key có quyền gửi transactional email và sender đã xác minh.
- Chỉ nhập secrets trên dashboard hosting hoặc biến môi trường tạm khi kiểm tra;
  không commit chúng vào repo.
- Kiểm tra quyền sử dụng nội dung trước khi đưa sách thật lên production.

## 2. Deploy API trên Render Free

1. Commit/push cấu hình đã review lên repo; tạo Blueprint từ `render.yaml`,
   chọn nhánh `main`. Root của API là **root monorepo**, không phải `apps/api`,
   vì cần `packages/shared`, workspace và lockfile.
2. Review tên resource, region Singapore và `plan: free`.
3. Điền `DATABASE_URL` bằng URI Supabase Session pooler cổng 5432, thay
   placeholder bằng mật khẩu đã percent-encode. Không thêm SSL parameters vào
   URI; code cấu hình TLS riêng cho API và Prisma CLI.
4. Giữ `DATABASE_SSL_CA_FILE=../../infra/certs/supabase-ca.crt`. Đường dẫn tính
   từ `apps/api`, nơi workspace commands chạy. Certificate CA công khai cần được
   commit cùng dự án; không phải private key.
5. Điền `WEB_ORIGIN` bằng origin HTTPS của web, không có path. Thêm biến môi
   trường API `APP_URL` bằng origin HTTPS công khai dùng trong link email, ví dụ
   `https://hiveshelf.example`; không có credentials, path, query hoặc fragment.
   `APP_URL` bắt buộc và production từ chối HTTP. Blueprint khai báo biến này
   với `sync: false`; cần điền trên dashboard Render trước khi khởi động API. Nếu
   chưa có web, dùng hostname HTTPS dự kiến rồi cập nhật trước khi gửi email thật.
6. Điền `S3_ENDPOINT`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` từ cấu hình
   S3 của Supabase. Giữ phần `/storage/v1/s3` trong endpoint, không thêm tên
   bucket. Bucket là `hiveshelf-production`; `S3_FORCE_PATH_STYLE=true`.
7. Điền `BREVO_API_KEY` và `BREVO_SENDER_EMAIL`. Giữ `EMAIL_DRIVER=brevo`,
   `BREVO_SENDER_NAME=HiveShelf` và `AUTH_SPIKE_ENABLED=false`.
8. Build cài pnpm 11.21.0 cùng devDependencies để có Prisma CLI/Nest CLI,
   rồi build API cùng shared package.
9. Start command chạy `pnpm db:deploy` trước khi khởi động API. Render Free
   không dùng pre-deploy command. Migration lỗi thì API không chạy; migration
   đã áp dụng không chạy lại. Cách này dành cho bản beta một instance hiện tại.
10. Template đặt `PORT=10000`. Kiểm tra `/health/live`, `/health/ready` và
    `/books`, rồi ghi lại URL HTTPS của API để cấu hình Vercel.

API dùng CA với `rejectUnauthorized: true`. Prisma CLI tạo URL riêng có
`sslmode=require`, `sslcert` trỏ tới CA và `sslaccept=strict`; không thay đổi
`DATABASE_URL` gốc. Nếu Prisma CLI trên macOS báo lỗi trust dù phép thử bằng
`pg`/OpenSSL đã đạt, kiểm tra trong Linux container trước khi sửa cấu hình TLS.
Không bỏ qua xác thực chứng chỉ.

Không tự chạy seed dev trên production. Nếu cần sách mẫu, review fixture và
upload bìa vào đúng bucket trước khi chủ động chạy seed một lần. DB trống vẫn
deploy được nhưng trang sách chưa có nội dung để kiểm tra.

Kiểm tra Brevo bằng `apps/api/scripts/send-test-email.ts` và Supabase Storage
bằng `apps/api/scripts/check-deploy-storage.ts`. Cấp biến môi trường tạm theo
đầu vào của từng script rồi xóa sau phép thử. Script email gửi thư thật; script
storage upload file mẫu, đọc signed URL và xóa file vừa tạo. Không tự retry gửi
email khi timeout; kiểm tra log Brevo trước để tránh gửi trùng.

Render Free chặn các cổng SMTP phổ biến, nên môi trường này dùng Brevo HTTPS
API. SMTP/Mailpit vẫn dùng ở local. Provider email hoạt động không đồng nghĩa
các luồng đăng ký, xác thực email và reset mật khẩu đã hoàn thành; từng luồng
cần tích hợp và kiểm thử riêng.

## 3. Deploy web trên Vercel

Import cùng repo với cấu hình:

| Setting                                     | Giá trị                           |
| ------------------------------------------- | --------------------------------- |
| Framework Preset                            | Next.js                           |
| Root Directory                              | `apps/web`                        |
| Include source files outside Root Directory | Bật để truy cập `packages/shared` |
| Node.js Version                             | 24.x                              |
| Production Branch                           | `main`                            |
| Install / Build                             | Lấy từ `apps/web/vercel.json`     |
| Output Directory                            | Mặc định của Next.js              |

Biến môi trường cho project production:

| Biến                           | Giá trị                                             |
| ------------------------------ | --------------------------------------------------- |
| `ENABLE_EXPERIMENTAL_COREPACK` | `1` để dùng pnpm trong `packageManager`             |
| `API_INTERNAL_URL`             | URL HTTPS thực tế của API Render, không thêm `/api` |
| `NEXT_PUBLIC_API_URL`          | URL web + `/api`, ví dụ `https://<web-host>/api`    |
| `NEXT_PUBLIC_SITE_URL`         | Origin HTTPS của web                                |

`API_INTERNAL_URL` cũng được dùng lúc build cho rewrite `/api/*` sang Render.
`NEXT_PUBLIC_*` được nhúng vào bundle; thay biến phải redeploy. Không đưa
`DATABASE_URL`, S3 credentials hoặc Brevo API key lên frontend.

Deploy rồi cập nhật `WEB_ORIGIN` và `APP_URL` trên Render bằng origin web thực tế nếu URL
khác dự kiến. Rewrite giữ các request browser cùng origin web; SSR gọi trực tiếp
API Render. Giữ cấu hình URL đúng theo từng môi trường.

## Kiểm chứng proxy/IP trước khi triển khai auth

API hiện đặt `trust proxy=false`. Local đã kiểm tra `X-Forwarded-For` giả
không thay đổi `req.ip` và không tạo bộ đếm rate limit mới. Người thực hiện
đã xác nhận các kiểm tra runtime qua Next rewrite local, gồm CSP và i18n, đạt.
Kết quả này không chứng minh hành vi của proxy trên hosting.

**Chưa có staging để kiểm chứng chuỗi Vercel rewrite → Render.** IP hiện tại
trên hosting có thể là IP proxy; nhiều người dùng có thể bị tính chung giới hạn.
Acceptance criterion lấy đúng IP thật sau Render còn mở. Không coi cấu hình
này là đã hoàn tất nền IP cho auth production.

Trước khi tích hợp auth trên hosting:

1. Chuẩn bị web/API staging và dữ liệu riêng theo bảng môi trường ở đầu tài liệu.
2. Bật tạm `PROXY_IP_DIAGNOSTICS=true` trên API, với `LOG_LEVEL=info`.
   Gọi GET `/ping` hoặc `/api/ping` qua web kèm `X-Request-Id` dạng
   `proxy-probe-<nhãn>` (nhãn chỉ gồm chữ thường, số, dấu gạch ngang; tối đa 64 ký tự).
   Log `proxy-ip-probe` ghi socket address, `req.ip`, `req.ips`, các header IP
   được chọn và Origin; response không trả dữ liệu chẩn đoán và có `no-store`.
3. Thu thập bằng chứng cho các đường vào thực tế:

   | Đường gọi                         | Các trường hợp cần thử                                                                          |
   | --------------------------------- | ----------------------------------------------------------------------------------------------- |
   | Client → Render trực tiếp         | Không có header IP; IP giả đơn; chuỗi X-Forwarded-For giả; X-Real-IP và header Vercel giả       |
   | Client → Vercel `/api/*` → Render | Cùng các trường hợp trên; Origin đúng, sai và thiếu                                             |
   | Server Component → API            | Xác định đây là IP server; không coi header client chuyển tiếp tùy ý là bằng chứng danh tính/IP |

4. Đối chiếu log với IP kết nối của nguồn thử, thử từ ít nhất hai mạng/IP khác
   nhau; ghi commit SHA, thời điểm, đường gọi và proxy nào ghi đè/nối header.
   Giữ Origin gốc cho guard, không thay bằng forwarded Origin. Dữ liệu quan sát
   trong header chưa tự trở thành dữ liệu đáng tin.
5. Chọn cấu hình proxy theo ranh giới tin cậy có căn cứ từ hạ tầng và tài liệu
   nền tảng. Không bật `trust proxy=true`, chọn số hop hoặc lấy phần tử đầu của
   `X-Forwarded-For` theo phỏng đoán. Kiểm tra cả đường gọi ngắn hơn trực tiếp
   Render để tránh giả IP khi có nhiều đường vào.
6. Thêm test hồi quy cho policy đã chọn: phân biệt đúng hai client, thay header
   giả không đổi khóa giới hạn và vượt ngưỡng vẫn trả `429 TOO_MANY_REQUESTS`.
   Kiểm tra lại cookie/Origin theo ADR-008, gồm nhiều Set-Cookie, redirect và
   cache cách ly người dùng trên hosting. Tắt chẩn đoán sau phép thử.

Nếu chuỗi rewrite không cung cấp IP người dùng có thể xác thực tin cậy, cần
review cách truyền thông tin client hoặc vị trí áp dụng limiter trước khi
đánh dấu tiêu chí IP hoàn tất. Bộ đếm RAM chỉ dùng cho một tiến trình; chuyển
sang storage dùng chung theo [điều kiện trong README](../README.md#rate-limit-và-origin-guard-cho-auth).

ADR-008 và ADR-005 vẫn **Proposed**. Phần kiểm chứng trên không tự thay trạng
thái ADR và không thay thế review phương án auth trước tích hợp thật.

## 4. Smoke test lần phát hành đầu

- API: `/health/live`, `/health/ready`, `/books` trả kết quả hợp lệ.
- Web: `/vi`, `/en`, và `/api/health/ready` hoạt động.
- Khi đã nhập nội dung hợp lệ: mở chi tiết sách, chương, mục lục, chuyển chương;
  thử URL không tồn tại và kiểm tra sách/chương không công khai không bị lộ.
- Kiểm tra bìa truy cập được qua HTTPS và trang auth spike không tạo phiên thật.
- Kiểm tra lần truy cập đầu sau khi API ngủ. Web hiện có timeout gọi API ngắn;
  request có thể thất bại trước khi API khởi động xong. Đây là giới hạn cần xử lý
  và kiểm thử trước khi kỳ vọng trải nghiệm liên tục trên Free.
- Ghi lại commit SHA, URL web/API, kết quả kiểm tra và migration đã áp dụng.

## 5. Tạo nhánh và bật luồng phát hành

Sau khi deploy đầu tiên thành công, fetch repo và tạo cả hai nhánh từ SHA của
`main` đã deploy (thay `<deployed-sha>` bằng SHA đã kiểm chứng):

```bash
git fetch origin
git branch staging <deployed-sha>
git branch develop <deployed-sha>
git push origin staging develop
```

Chỉ dùng lệnh trên khi nhánh chưa tồn tại; nếu đã có thì kiểm tra lịch sử trước,
không force-push. Sau đó:

- Đặt default branch GitHub là `develop`; giữ production branch Vercel là `main`.
- Bật branch protection cho cả ba nhánh, yêu cầu PR và status `CI`, `test`.
  CI đã khai báo chạy khi push lên cả ba nhánh và trên PR.
- Đổi Dependabot target branch sang `develop` sau khi nhánh này tồn tại.
- Tạo API staging và project Supabase staging riêng từ cấu hình tương đương,
  đổi tên resource, nhánh thành `staging` và các biến môi trường tương ứng;
  không dùng chung `DATABASE_URL` hoặc credentials production. Bucket có thể
  dùng cùng tên trong project staging riêng. Dùng Brevo key riêng cho staging.
- Tạo project Vercel staging theo bảng trên và trỏ tới API staging.
- Render dùng `autoDeployTrigger: checksPass`. Kiểm tra các required checks trên
  dashboard. Với Vercel, cấu hình deployment checks/approval nếu tài khoản hỗ trợ,
  hoặc trigger production deploy sau khi CI của commit đích đã xanh.

Kiểm thử trên staging trước khi merge PR `staging` → `main`. Kiểm tra API
production đã deploy contract tương thích trước khi phát hành web phụ thuộc vào
contract mới; hai nền tảng không deploy nguyên tử. Migration phải tương thích
ngược với phiên bản ứng dụng đang phục vụ.

## Khôi phục

Nếu lỗi ứng dụng, redeploy commit/image đã kiểm chứng trên từng nền tảng và
kiểm tra tương thích schema. Rollback ứng dụng không rollback migration. Không
chạy `db:reset` hoặc `migrate dev` trên staging/production. Kiểm tra backup và
khả năng restore của plan PostgreSQL trước khi có dữ liệu thật. Backup DB và
file storage riêng; backup database không thay thế bản sao các file trong bucket.

## Tài liệu nền tảng

- [Vercel monorepos](https://vercel.com/docs/monorepos)
- [Vercel package managers / Corepack](https://vercel.com/docs/package-managers)
- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
- [Render deployments](https://render.com/docs/deploys)
- [Render Free và các giới hạn](https://render.com/docs/free)
- [Vercel Hobby](https://vercel.com/docs/plans/hobby)
- [Supabase database connections](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase S3 authentication](https://supabase.com/docs/guides/storage/s3/authentication)
- [Brevo transactional email API](https://developers.brevo.com/docs/send-a-transactional-email)
