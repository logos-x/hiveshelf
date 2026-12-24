# HiveShelf

[![CI](https://github.com/logos-x/hiveshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/<owner>/<repo>/actions/workflows/ci.yml)

Website đọc ebook cộng đồng: người dùng đóng góp nội dung, hệ thống biên tập và xuất bản.

Hướng dẫn triển khai: [Vercel + Render và luồng develop → staging → main](docs/DEPLOYMENT.md).

## Cấu trúc dự án

Monorepo được quản lý bằng [pnpm workspaces](https://pnpm.io/workspaces) và [Turborepo](https://turbo.build/repo):

```text
.
├── apps/
│   ├── api/             # Backend NestJS (REST API)
│   └── web/             # Frontend Next.js (App Router, Tailwind CSS, shadcn/base-ui)
├── packages/
│   ├── shared/          # Types, validation schemas và hằng số dùng chung
│   └── config/          # Cấu hình TypeScript, ESLint, Prettier chia sẻ
└── docs/                # Tài liệu nghiệp vụ, quy ước và thiết kế hệ thống
```

### Thông tin các ứng dụng

| Ứng dụng       | Công nghệ             | Cổng mặc định | Biến môi trường                                                                             | Mục đích                                                                           |
| -------------- | --------------------- | ------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **`apps/api`** | NestJS 12, Node.js    | `3001`        | `PORT=3001`<br>`WEB_ORIGIN=http://localhost:3000`                                           | REST API, xử lý nghiệp vụ, xác thực, cơ sở dữ liệu. Endpoint kiểm tra: `GET /ping` |
| **`apps/web`** | Next.js 16 (React 19) | `3000`        | `API_INTERNAL_URL=http://localhost:3001`<br>`NEXT_PUBLIC_API_URL=http://localhost:3000/api` | Giao diện người dùng web, Server-Side Rendering & Server Components                |

---

## Yêu cầu môi trường

- **Node.js**: `>= 24 < 25` (khuyến nghị dùng `nvm` qua file `.nvmrc`)
- **Package Manager**: `pnpm >= 9` (`11.21.0`)

---

## Bắt đầu nhanh

### 1. Chuẩn bị môi trường & cài đặt dependencies

```bash
nvm use                  # Chuyển sang Node 24 theo .nvmrc
pnpm install             # Cài đặt toàn bộ dependencies trong monorepo
```

### 2. Thiết lập biến môi trường

Sao chép các file môi trường mẫu:

```bash
# Cấu hình hạ tầng dùng chung (Postgres, S3/MinIO, SMTP)
cp .env.example .env

# Cấu hình cho API
cp apps/api/.env.example apps/api/.env

# Cấu hình cho Web
cp apps/web/.env.example apps/web/.env.local
```

- Root `.env` chứa cấu hình hạ tầng dùng chung; `apps/api/.env` chứa `NODE_ENV`, `PORT`, `WEB_ORIGIN`, `LOG_LEVEL`, `STORAGE_DRIVER` và `EMAIL_DRIVER`.
- Với các lệnh API chạy từ `apps/api` (bao gồm `pnpm --filter @hiveshelf/api ...`), thứ tự ưu tiên là: biến môi trường của tiến trình → `apps/api/.env.local` → `apps/api/.env` → root `.env`. Prisma cũng dùng thứ tự này. Root `.env.local` không được API nạp.
- Web dùng các file môi trường trong `apps/web`, không tự nạp root `.env`. `API_INTERNAL_URL` dành cho server; `NEXT_PUBLIC_API_URL` và `NEXT_PUBLIC_SITE_URL` được đưa vào bundle khi build. Không đặt bí mật trong biến `NEXT_PUBLIC_*`.
- Kiểm tra cấu hình API: `pnpm --filter @hiveshelf/api env:check`. Lệnh này kiểm tra schema, không kiểm tra kết nối dịch vụ.
- Khi triển khai, cấp biến môi trường qua nền tảng chạy ứng dụng, đặt `NODE_ENV=production` và dùng thông tin truy cập riêng cho môi trường đó.

### 3. Khởi động hạ tầng dev (Postgres, MinIO, Mailpit)

Yêu cầu: **Docker** (kèm Compose v2). Không cần cài Postgres hay MinIO lên máy.

```bash
pnpm infra:up
```

| Dịch vụ             | Địa chỉ                                                     |
| ------------------- | ----------------------------------------------------------- |
| Postgres            | `localhost:5432` (DB `hiveshelf`, DB test `hiveshelf_test`) |
| MinIO API / Console | http://localhost:9000 / http://localhost:9001               |
| Mailpit UI / SMTP   | http://localhost:8025 / `localhost:1025`                    |

Tài khoản đăng nhập MinIO Console và mật khẩu DB nằm trong `.env`. Chúng chỉ dùng cục bộ, không dùng lại cho staging/prod.

**Khi bị trùng cổng:**

1. Tìm tiến trình đang chiếm cổng: `lsof -i :5432` (macOS/Linux) hoặc `netstat -ano | findstr :5432` (Windows).
2. Sửa cổng trong `.env` (ví dụ `POSTGRES_PORT=5433`).
3. Cập nhật cổng tương ứng trong `DATABASE_URL`, `DATABASE_URL_TEST`, `S3_ENDPOINT`. `SMTP_PORT` đồng thời là cổng publish của Mailpit và cổng kết nối SMTP của API. Kiểm tra các file override trong `apps/api` nếu có.
4. Chạy lại `pnpm infra:up`.

### 4. Khởi tạo database

Sau khi Postgres đã khởi động, chạy từ thư mục gốc để sinh Prisma Client, áp dụng các migration đã commit và seed dữ liệu khung:

```bash
pnpm db:generate
pnpm db:deploy
pnpm db:seed
```

### 5. Chạy dự án ở môi trường phát triển (Dev)

Chạy đồng thời cả **API** (`http://localhost:3001`) và **Web** (`http://localhost:3000`):

```bash
pnpm dev
```

- Sau khi khởi động:
  - Truy cập Web tại: [http://localhost:3000](http://localhost:3000) (trang chủ tự động kết nối và hiển thị trạng thái API ping).
  - Kiểm tra API tại: [http://localhost:3001/health/live](http://localhost:3001/health/live)
    hoặc [http://localhost:3001/health/ready](http://localhost:3001/health/ready) (trả về JSON `{ "status": "ok" }`).

Hoặc có thể chạy riêng từng ứng dụng nếu cần:

```bash
pnpm --filter @hiveshelf/api dev   # Chỉ chạy API (cổng 3001)
pnpm --filter @hiveshelf/web dev   # Chỉ chạy Web (cổng 3000)
```

---

## Nền bảo mật HTTP

### CORS và đường gọi API

API dùng `WEB_ORIGIN` làm allowlist origin và bật `credentials: true`.
Origin phải khớp chính xác scheme, host và port nếu có; không thêm path hoặc
dấu `/` cuối. Có thể khai báo nhiều origin phân cách bằng dấu phẩy.
Không cấu hình wildcard hoặc origin `null`.

Browser gọi URL tương đối `/api/*` trên origin web. Next.js rewrite chuyển
request tới `API_INTERNAL_URL` do server cấu hình; URL upstream không thêm `/api`.
Local dùng `WEB_ORIGIN=http://localhost:3000`,
`NEXT_PUBLIC_API_URL=http://localhost:3000/api` và
`API_INTERNAL_URL=http://localhost:3001`.
Không gọi domain API khác site trực tiếp cho browser auth theo phương án A của
[ADR-008](docs/adr/008-auth-cookie-topology.md), hiện vẫn **Proposed**.
Thay biến `NEXT_PUBLIC_*` hoặc upstream rewrite cần build/redeploy web.

CORS không thay thế kiểm tra Origin cho auth. Origin ngoài allowlist không nhận
`Access-Control-Allow-Origin`; trình duyệt chặn truy cập response, nhưng API
không nhất thiết trả 403 hoặc ngăn request thay đổi trạng thái chỉ bằng CORS.

### Headers, body và validation

API bật Helmet, tắt `X-Powered-By` và cấp request ID trước body parser.
JSON và URL-encoded body có giới hạn **100 KiB**; form có tối đa 100 parameters.
JSON sai cú pháp trả `400 VALIDATION_ERROR`; body vượt giới hạn trả
`413 PAYLOAD_TOO_LARGE`, kể cả form vượt giới hạn số parameters.
Body nén hỏng trả `400 VALIDATION_ERROR`; charset/encoding không hỗ trợ trả
`415 HTTP_ERROR`. Lỗi đi qua error filter hiện có theo contract `ApiError`,
có `requestId` khớp header `X-Request-Id`.

`ZodValidationPipe` nhận schema riêng theo route. Catalog tiếp tục dùng `.parse()`
và contract hiện có; không có một schema toàn cục cho mọi endpoint.
CSP nonce/i18n của web nằm tại `apps/web/src/proxy.ts`; headers và rewrite
nằm trong `apps/web/next.config.ts`. CSP của response API không thay thế CSP
có nonce của trang HTML.

### Rate limit và Origin guard cho auth

`ApiRateLimitModule` áp dụng giới hạn mặc định **120 request/phút cho mỗi IP
trên mỗi route**. Vượt ngưỡng trả `429 TOO_MANY_REQUESTS` theo `ApiError`, kèm
`Retry-After` tính bằng giây.

| Thao tác auth | Giới hạn theo IP trên từng route |
| ------------- | -------------------------------- |
| register      | 3 request / 15 phút              |
| login         | 5 request / phút                 |
| refresh       | 30 request / phút                |
| resend        | 3 request / 15 phút              |
| forgot        | 3 request / 15 phút              |
| reset         | 5 request / 15 phút              |

`AuthRateLimit` chuẩn bị các policy trên để gắn riêng vào endpoint auth thật.
Thời gian chặn sau khi vượt ngưỡng bằng cửa sổ của policy. Các policy đã có
controller test; chưa có endpoint auth thật được tích hợp bởi story nền này.
Điều chỉnh ngưỡng theo quan sát vận hành, kể cả trường hợp nhiều người dùng
chung IP.

`AuthOriginGuard` yêu cầu Origin khớp chính xác `WEB_ORIGIN` trên
POST/PUT/PATCH/DELETE, từ chối thiếu/null/sai origin và không dùng forwarded
Origin hoặc Referer thay thế. GET/HEAD/OPTIONS đi qua guard; GET không được
thay đổi trạng thái. Khi triển khai auth thật, cần gắn guard và decorator vào
controller/route tương ứng. Guard không đăng ký toàn cục; catalog và health
tiếp tục công khai. Mã spike vẫn chỉ phục vụ thử nghiệm, không dùng làm auth thật.

Storage rate limit hiện nằm trong **RAM của từng tiến trình**: bộ đếm mất khi
restart, không chia sẻ giữa các instance/worker và có thể bị reset khi deploy.
Chuyển sang Redis hoặc storage dùng chung trước khi chạy nhiều instance/worker,
kể cả các tiến trình chạy chồng nhau khi deploy, hoặc khi cần giữ bộ đếm qua
restart/deploy. Không cần tách auth thành dịch vụ riêng để thay storage.

### Logging và giới hạn kiểm chứng

Logger che các trường mật khẩu/token đã khai báo tại
`apps/api/src/logging/logger.config.ts`, cùng Authorization, Cookie, API key và
Set-Cookie. Redaction chỉ bao phủ các tên trường/đường dẫn đã cấu hình, không
thay thế việc tránh đưa secret vào message hoặc object tùy ý.
URL request và Referer được log bỏ toàn bộ query string/fragment; request gốc
vẫn giữ nguyên để xử lý nghiệp vụ. Token trong query object được che theo danh
sách trường đã khai báo.

`PROXY_IP_DIAGNOSTICS=false` là mặc định. `trust proxy` hiện là `false`;
local đã kiểm tra header IP giả không thay đổi IP làm khóa giới hạn.
**Chưa xác minh IP thật qua Vercel → Render** vì chưa có staging; nhiều người
dùng trên hosting có thể bị tính chung theo IP proxy.
Xem [cổng kiểm chứng hosting](docs/DEPLOYMENT.md#kiểm-chứng-proxyip-trước-khi-triển-khai-auth)
và [các suite bảo mật](docs/TESTING.md#kiểm-thử-nền-bảo-mật-http).

## Các lệnh cơ bản

Các lệnh điều phối qua Turborepo từ thư mục gốc:

| Lệnh             | Mục đích                                                 |
| ---------------- | -------------------------------------------------------- |
| `pnpm dev`       | Chạy dev server cho tất cả các app song song             |
| `pnpm build`     | Build production cho toàn bộ ứng dụng và packages        |
| `pnpm lint`      | Kiểm tra lỗi code với ESLint toàn monorepo               |
| `pnpm typecheck` | Kiểm tra kiểu dữ liệu TypeScript (`tsc --noEmit`)        |
| `pnpm test`      | Chạy test shared, web và API, gồm API e2e với PostgreSQL |
| `pnpm format`    | Tự động định dạng code bằng Prettier                     |
|                  |                                                          |

Các lệnh quản lý hạ tầng dev (gọi `docker compose`):

| Lệnh               | Mục đích                                       |
| ------------------ | ---------------------------------------------- |
| `pnpm infra:up`    | Khởi động Postgres, MinIO, Mailpit             |
| `pnpm infra:down`  | Dừng hạ tầng, **giữ** dữ liệu                  |
| `pnpm infra:logs`  | Xem log các dịch vụ                            |
| `pnpm infra:reset` | **Xóa toàn bộ dữ liệu dev** và dựng lại từ đầu |

### Database workflow

Chạy các lệnh sau từ thư mục gốc, sau khi cấu hình biến môi trường và khởi động Postgres.

- `pnpm db:generate`: sinh Prisma Client từ schema.
- `pnpm db:migrate --name <name>`: tạo và áp dụng migration local.
- `pnpm db:deploy`: áp dụng migration đã commit.
- `pnpm db:seed`: seed dữ liệu khung, có thể chạy nhiều lần.
- `pnpm db:status`: kiểm tra trạng thái migration.
- `pnpm db:studio`: mở Prisma Studio.
- `pnpm db:reset`: xóa dữ liệu schema public của DB local được cho phép,
  áp dụng lại migration và chạy seed.

`db:reset` chỉ cho phép database `hiveshelf` hoặc `hiveshelf_test`
trên host local; từ chối môi trường production và yêu cầu xác nhận.

Reset dựng lại schema và dữ liệu seed; không phục hồi dữ liệu đã xóa.

### Tạo migration mới

1. Sửa apps/api/prisma/schema.prisma.
2. Chạy từ root:

   ```bash
   pnpm db:migrate --name describe_schema_change
   pnpm db:generate
   ```

3. Review migration.sql, kiểm tra tác động dữ liệu.
4. Chạy lint, typecheck, build, unit tests và e2e.
5. Commit schema cùng migration.

Không sửa migration đã chia sẻ hoặc áp dụng.
Không dùng db push thay migration trong quy trình dự án.

### Migration SQL tùy chỉnh

```bash
pnpm db:migrate --name describe_custom_sql --create-only
```

Sửa và review migration.sql, sau đó áp dụng:

```bash
pnpm db:migrate
```

US-4.3 có thể cần unaccent hoặc pg_trgm.
Khi triển khai tính năng đó, tạo extension và index bằng migration SQL;
task hiện tại chưa cài extension.

### Quy ước review schema

- Model PascalCase, field camelCase; bảng/cột snake_case.
- Dùng @map/@@map khi cần.
- PK UUID v4 sinh tại DB; FK phải có kiểu tương thích.
- Timestamp dùng timestamptz(3).
- @updatedAt hoạt động qua Prisma, không phải DB trigger.
- Unique/index và hành vi xóa quan hệ phải có lý do rõ ràng.
- Soft delete được quyết định theo từng model.
- Migration phải dựng được schema trên DB trống.

### Kiểm tra database và API

- /health/live: liveness, không truy vấn DB.
- /health/ready: readiness, SELECT 1 qua Prisma.
- /health: alias readiness.
- Readiness lỗi trả HTTP 503 theo error envelope của API.
- API cần kết nối DB thành công lúc startup.
- SELECT 1 không xác nhận schema đã được migrate đầy đủ.

## Storage và email

API đã đăng ký `StorageModule` và `EmailModule` trong `AppModule`. Các module export token `STORAGE_SERVICE` và `EMAIL_SERVICE` để inject vào service nghiệp vụ; driver được chọn bằng biến môi trường.

### Cấu hình local

Trong `apps/api/.env`:

```dotenv
STORAGE_DRIVER=s3
EMAIL_DRIVER=smtp
```

Các thông số kết nối nằm ở root `.env` (giá trị mẫu chỉ dành cho local):

```dotenv
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_BUCKET=hiveshelf-dev
S3_ACCESS_KEY=hiveshelf
S3_SECRET_KEY=hiveshelf_dev_secret
S3_FORCE_PATH_STYLE=true

SMTP_HOST=localhost
SMTP_PORT=1025
MAIL_FROM="HiveShelf <no-reply@hiveshelf.local>"
MAILPIT_UI_PORT=8025
```

Khởi động riêng các dịch vụ cần cho storage/email từ root:

```bash
docker compose up -d --wait minio minio-init mailpit
pnpm --filter @hiveshelf/api env:check
```

`minio-init` tạo bucket theo `S3_BUCKET` và đặt bucket ở chế độ private. Mở [MinIO Console](http://localhost:9001) để xem object và [Mailpit](http://localhost:8025) để xem email nhận qua SMTP local. Các địa chỉ này dùng cổng mặc định; điều chỉnh nếu đã đổi `.env`.

| Driver                  | Hành vi                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `STORAGE_DRIVER=memory` | Lưu object trong RAM; mất khi tiến trình kết thúc. Signed URL có dạng `memory:///...`, chỉ dùng cho test, không truy cập qua HTTP.                                        |
| `STORAGE_DRIVER=s3`     | Dùng S3-compatible storage; yêu cầu `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`. `S3_ENDPOINT` dành cho endpoint tùy chỉnh như MinIO; `S3_REGION` mặc định `us-east-1`. |
| `EMAIL_DRIVER=memory`   | Render email vào `InMemoryEmailService.outbox`; không gửi qua SMTP. Có thể gọi `clear()` để xóa outbox trong test.                                                        |
| `EMAIL_DRIVER=smtp`     | Gửi email qua SMTP; yêu cầu `SMTP_HOST`, `MAIL_FROM`; `SMTP_PORT` mặc định `1025`.                                                                                        |

Schema mặc định cả hai driver là `memory` nếu không khai báo. File mẫu local chọn `s3` và `smtp` để dùng hạ tầng Docker. SMTP adapter hiện cấu hình `secure: false`, chưa có tùy chọn tài khoản/mật khẩu hay cấu hình TLS riêng qua env; cấu hình này phục vụ Mailpit local.

### Sử dụng trong API

Ví dụ service trong `apps/api/src`:

```ts
import { Inject, Injectable } from "@nestjs/common";
import { STORAGE_SERVICE, type StorageService } from "./storage/storage.service.ts";
import { EMAIL_SERVICE, type EmailService } from "./email/email.service.ts";

@Injectable()
export class ExampleService {
  constructor(
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
  ) {}

  async run() {
    const key = "examples/hello.txt";
    await this.storage.put(key, Buffer.from("Hello HiveShelf"), "text/plain");
    const downloadUrl = await this.storage.getSignedUrl(key, 60);

    await this.email.send({
      template: "welcome",
      to: "reader@example.com",
      data: { name: "Reader", appUrl: "http://localhost:3000" },
    });

    return { downloadUrl };
  }
}
```

Storage hỗ trợ `put` với `Buffer` hoặc Node.js `Readable`, `get` trả về stream cùng metadata, `exists`, `delete` và signed URL tải xuống. `get` ném `StorageObjectNotFoundError` khi object không tồn tại; xóa object không tồn tại vẫn thành công. TTL của signed URL là số nguyên từ `1` đến `604800` giây; range read chưa được hỗ trợ. Endpoint S3 dùng để ký URL phải truy cập được từ nơi tải file. Xem [quy ước storage key](docs/storage-keys.md) khi đặt key cho dữ liệu nghiệp vụ.

Email nhận `to` là một địa chỉ hoặc mảng địa chỉ và `locale` tùy chọn (`vi`/`en`, fallback `vi`). Cả memory, SMTP và Brevo dùng chung contract và renderer; Brevo gửi cả HTML lẫn plain text.

- `welcome` nhận `name`, `appUrl` và giữ template tiếng Anh cũ trong `apps/api/src/email/templates/welcome/`.
- `verify-email` nhận `name`, `verificationUrl`, `expiresInHours`; template vi/en nằm trong `apps/api/src/email/templates/verify-email/<locale>/`.

Mỗi bộ template có ba file: `subject.hbs`, `html.hbs`, `text.hbs`. Renderer dùng Handlebars strict mode, escape dữ liệu trong HTML và giữ nguyên dữ liệu trong subject/plain text. Khi thêm template, cập nhật `TemplateDataMap` trong `email.service.ts` và tạo đủ ba file. Nest CLI đã cấu hình copy các file `.hbs` khi build.

### Email xác thực sau đăng ký

Sau khi transaction tạo user và role READER commit, API phát `user.registered` trong bộ nhớ. `SendVerificationEmailHandler` cấp token và commit transaction token trước khi gọi email adapter. Email dùng địa chỉ, tên và `uiLocale` hiện tại trong database; thiếu locale được renderer xử lý bằng fallback `vi`.

`APP_URL` là origin công khai của web, bắt buộc trong cấu hình API; local dùng `http://localhost:3000`, production bắt buộc HTTPS. Không thêm credentials, path, query hoặc fragment vào biến này. Link email có dạng `APP_URL/[locale]/verify-email#token=...`, trỏ tới trang xác nhận web. Fragment không được browser gửi trong GET tải trang; việc tiêu thụ token phải qua POST khi người dùng xác nhận. `WEB_ORIGIN` vẫn là allowlist cho Origin guard, không thay thế `APP_URL`.

Token được sinh từ 32 byte ngẫu nhiên, hạn dùng hiện tại là 24 giờ; database chỉ lưu SHA-256 dạng hex trong bảng riêng `email_verification_tokens`. Không ghi token gốc, URL xác thực hoặc nội dung email vào log/analytics. Memory outbox và Mailpit chứa email đầy đủ, gồm link có token, nên chỉ dùng làm công cụ kiểm tra development/test.

Story chọn token riêng theo nghiệp vụ thay cho `AccountToken` dùng chung trong ERD cũ. `EmailVerificationToken` đã triển khai; `PasswordResetToken` là bảng riêng dự kiến, chưa được tạo. Model, index, transaction và yêu cầu xử lý token cũ khi bổ sung chức năng đổi email được mô tả tại [ERD — lựa chọn triển khai token tài khoản](docs/erd.md#lựa-chọn-triển-khai-token-tài-khoản). ADR-005 và ADR-008 vẫn Proposed.

Lỗi gửi không rollback user hoặc token. Handler chỉ log `EMAIL_VERIFICATION_SEND_FAILED` cùng `userId`, không log nguyên lỗi provider. Lỗi cấp token được publisher cô lập và log bằng `USER_REGISTERED_HANDLER_FAILED` với các trường an toàn.

Publisher hiện không tự retry và **không phải queue bền vững**. Tiến trình dừng có thể làm mất sự kiện hoặc gián đoạn gửi email. Phát lại event đăng ký không tự gửi lại nếu user đã có bản ghi token. Timeout từ provider cũng không chứng minh email chưa được gửi, nên không tự thu hồi token hoặc gửi lại ngay khi adapter báo lỗi.

Đường phục hồi là `POST /auth/resend-verification` với `{ "email": "reader@example.com" }`. Email được trim/lowercase như đăng ký. Với body hợp lệ và chưa vượt giới hạn IP, API luôn trả `202` cùng `{ "code": "VERIFICATION_EMAIL_REQUEST_RECEIVED" }`, kể cả email không tồn tại, account không đủ điều kiện hoặc hết quota. Request chỉ khởi chạy công việc trong RAM, không đợi database/provider và không cam kết email đã được gửi. Lỗi background chỉ log `EMAIL_VERIFICATION_RESEND_FAILED`, không ghi nguyên lỗi hoặc địa chỉ email. Cơ chế này cũng có thể mất công việc khi process dừng.

Gửi lại cấp token mới và thu hồi token cũ trong cùng transaction. Quota account/email là tối đa 3 lần cấp token trong 15 phút, tính cả đăng ký và token đã dùng/thu hồi hoặc gửi lỗi. Kiểm tra quota dưới khóa hàng user trước khi thu hồi token; hết quota giữ nguyên token hiện tại. Email chuẩn hóa là unique, quota được đếm theo user trong PostgreSQL nên không mất khi khởi động lại API. Không dọn bản ghi token trong cửa sổ quota. Không dùng đăng ký lặp hoặc replay event để thay thế resend.

`POST /auth/verify-email` nhận `{ "token": "..." }` và trả `200` với một trong các code `EMAIL_VERIFIED`, `VERIFICATION_TOKEN_INVALID`, `VERIFICATION_TOKEN_EXPIRED`, `VERIFICATION_TOKEN_USED`, `VERIFICATION_TOKEN_REVOKED`. Token hợp lệ được tiêu thụ một lần trong transaction, ghi `emailVerifiedAt` và chỉ chuyển `UNVERIFIED` sang `ACTIVE`; giữ nguyên `LOCKED`/`BANNED`/`DELETED`.

Trang `/[locale]/verify-email` hỗ trợ vi/en, đọc token từ fragment phía browser và chỉ gửi POST khi người dùng bấm xác nhận. GET/SSR/mount không tiêu thụ token. Trang hiển thị kết quả xác thực, lỗi mạng, giới hạn tần suất và form gửi lại không yêu cầu đăng nhập; thiếu hoặc sai token vẫn dùng được form gửi lại. Browser gọi API qua `/api/auth/*` cùng origin. Metadata chặn index và đặt referrer `no-referrer`. Không đưa token vào DOM, storage, log hoặc analytics; nếu tích hợp analytics/session replay sau này, phải loại trang này khỏi việc thu thập URL/fragment. JavaScript cần được bật để thực hiện hai thao tác trên web.

Cả hai endpoint yêu cầu Origin khớp `WEB_ORIGIN`; thiếu/null/sai Origin trả `403`. Body sai trả `400` với `VALIDATION_ERROR` và không phản chiếu dữ liệu nhạy cảm. Verify giới hạn 10 request/15 phút/IP; resend giới hạn 3 request/15 phút/IP. Vượt giới hạn IP trả `429` và `Retry-After`. Bộ đếm IP hiện ở RAM, riêng từng instance và mất khi restart; không phải giới hạn phân tán. Quota account trong PostgreSQL vẫn áp dụng khi IP hoặc instance thay đổi.

Local dùng `EMAIL_DRIVER=smtp` với SMTP/Mailpit theo cấu hình bên trên; `EMAIL_DRIVER=memory` chỉ ghi vào outbox và không gửi thư thật.

### Kiểm tra storage và email

Chạy từ root:

```bash
# Unit test: memory adapters, render template và các unit test API khác
pnpm --filter @hiveshelf/api test:unit

# Integration test: cần S3, bucket và Mailpit đang chạy; driver phải là s3/smtp
pnpm --filter @hiveshelf/api test:int

# Smoke test theo driver đang cấu hình
pnpm --filter @hiveshelf/api dev:smoke
```

Integration test kiểm tra vòng đời object, signed URL và email nhận tại Mailpit (subject, người nhận, HTML, text), đồng thời dọn dữ liệu do test tạo. Test hết hạn signed URL chủ động chờ khoảng 6 giây. Nếu gặp `ECONNREFUSED` ở cổng `9000`, `1025` hoặc `8025`, kiểm tra `docker compose ps -a`, khởi động dịch vụ và đối chiếu endpoint/cổng trong env.

Smoke test upload, đọc, ký URL rồi xóa object; gửi một email và giữ email SMTP lại để xem trong Mailpit. Với driver memory, script kiểm tra URL giả lập và outbox. Script từ chối chạy khi `NODE_ENV=production`.

## Chạy automated tests

Khởi động PostgreSQL rồi chạy test từ root:

```bash
docker compose up -d --wait postgres
pnpm test
```

Lệnh chạy test của shared, web và API, bao gồm API e2e với DB thật.
Mỗi lần chạy e2e tạo database riêng, migrate/seed và tự dọn sau test.

Hướng dẫn cấu hình DB, lệnh chạy từng suite, vị trí và quy ước viết test:
[docs/TESTING.md](docs/TESTING.md).

---

## Quy ước đóng góp

Xem chi tiết về quy tắc đặt tên nhánh, commit chuẩn Conventional Commits và luồng Pull Request tại [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md).
