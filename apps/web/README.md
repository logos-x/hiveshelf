This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the home page by modifying `src/app/[locale]/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Đa ngôn ngữ

Web hỗ trợ tiếng Việt và tiếng Anh qua `/vi/...` và `/en/...`.
Truy cập `/` sẽ chọn ngôn ngữ theo cookie `NEXT_LOCALE`, sau đó là
`Accept-Language`, mặc định tiếng Việt.

Quy ước phát triển, cấu trúc bản dịch và lệnh kiểm tra:
[Tài liệu i18n](../../docs/i18n.md).

## Bảo mật nội dung chương

Policy: [ADR-007](../../docs/adr/007-sanitized-chapter-html.md).

ChapterContent trong src/components/reader chỉ render HTML đã sanitize từ API chương,
được phía server bổ sung data-p trước khi hiển thị. Snapshot trong database không đổi.
Component giữ nguyên paragraph anchors và không sanitize lại trên client.
Không truyền HTML nguồn từ editor/import vào dangerouslySetInnerHTML.

CSS Modules dùng xử lý mặc định của Next.js.
Rule @tailwindcss/turbopack phải loại trừ *.module.css để giữ mapping class.

### Security headers và CSP

next.config.ts cấu hình X-Content-Type-Options: nosniff và
Referrer-Policy: strict-origin-when-cross-origin.

src/proxy.ts sinh nonce mới theo request, ghi đè nonce/CSP từ client,
truyền policy cho Next renderer và trả Content-Security-Policy enforce.
Root layout đọc nonce và truyền cho next-themes.

Production script-src dùng nonce và strict-dynamic, không có unsafe-inline
hoặc unsafe-eval. Development thêm unsafe-eval và WebSocket cho HMR.
style-src còn cho unsafe-inline để tương thích UI; HTML chương vẫn cấm style.
connect-src cho self và origin NEXT_PUBLIC_API_URL.

Nonce làm các trang dùng root layout render theo request.
Không phục vụ HTML chứa nonce qua static export hoặc cache HTML dùng chung
mà không có thiết kế CSP/cache phù hợp.

### Kiểm chứng

Chạy từ thư mục gốc repo; build package shared trước nếu chưa có output mới nhất.

```bash
pnpm --filter @hiveshelf/web test
pnpm --filter @hiveshelf/shared build
pnpm --filter @hiveshelf/web build
pnpm --filter @hiveshelf/web start
```

Kiểm tra response document có ba security headers, nonce thay đổi giữa request
và khớp script hợp lệ. Trên production, xác nhận hydration/theme hoạt động
và inline script không có nonce bị trình duyệt chặn.

Vitest/jsdom kiểm tra policy và DOM, không thay thế kiểm chứng CSP/layout
trong trình duyệt. Preview kiểm tra ba mẫu là trang tạm và không được commit.

## Trang đọc chương

Route: `/[locale]/books/[slug]/chapters/[order]`.

`order` là số thứ tự chương nguyên dương. Trang là Server Component,
lấy dữ liệu từ `GET /books/:slug/chapters/:order`. Tham số không hợp lệ,
sách hoặc chương không tồn tại hay không được phép đọc công khai dẫn tới 404.

Web bổ sung `data-p="1"`, `data-p="2"`, ... cho từng phần tử `p`, giữ nguyên
anchor `id="p-N"` và `chapterVersionId`. Chỉ số đoạn có ý nghĩa trong phạm vi
một chapter version; vị trí đọc và bookmark được triển khai ở W4.

Trang có `main`, tiêu đề chương `h1` và `article` được đặt tên bằng
`aria-labelledby`. Metadata gồm title `Tên chương - Tên sách` và description
trích từ văn bản đầu chương, bỏ markup và chuẩn hóa khoảng trắng.

Typography giữ font hiện có. CSS của reader khai báo các biến
`--reader-font-size`, `--reader-line-height`, `--reader-measure` để chuẩn bị
cho cá nhân hóa. Cột chữ giới hạn theo `ch` và co lại theo viewport.

### SSR và trạng thái tải

Nội dung chương có trong HTML server trả về và đọc được khi tắt JavaScript.

Route chương không có loading boundary bọc nội dung. Loading boundary dùng
Suspense streaming có thể gửi skeleton trước rồi cần script để hiển thị nội dung
đến sau, khiến trình duyệt tắt JavaScript kẹt ở trạng thái đang tải.

Khi bật JavaScript, liên kết chương trong mục lục hiển thị trạng thái đang
điều hướng bằng `useLinkStatus`. Khi dữ liệu đã được prefetch hoặc điều hướng
hoàn tất nhanh, chỉ báo có thể không xuất hiện.

Loading của trang chi tiết sách nằm trong route group `(detail)`, không bọc
route chương. Route group này không thay đổi URL trang sách.

Trang chương hỗ trợ lỗi có nút thử lại, nội dung rỗng và 404, với bản dịch
tiếng Việt và tiếng Anh. Nút thử lại dùng `retry()` của error boundary để
tải lại dữ liệu; thao tác này cần JavaScript.

### Cache và cập nhật nội dung

HTML trang được render động để tương thích CSP nonce theo request.
Không cache toàn bộ response HTML chứa nonce để dùng chung giữa các request.

Request lấy sách và chương giữ `cache: "no-store"` để kiểm tra trạng thái
truy cập công khai ở mỗi request mới tới server. React `cache` tái sử dụng
kết quả giữa page và metadata trong cùng request.

Kết quả bổ sung chỉ số đoạn và tạo description được cache bằng `unstable_cache`
trong `src/lib/reader-cache.ts`, với `revalidate: 3600`. Đây là ngưỡng
revalidation, không phải cơ chế xóa dữ liệu chính xác sau một giờ.
Cache key bao gồm chapter version, content format version, HTML đầu vào
và khóa phiên bản xử lý `reader-content-v2`.

Chỉ truy cập cache xử lý sau khi API xác nhận chương có thể đọc. Nếu API trả
404 hoặc lỗi, không dùng nội dung cache làm fallback. Version hoặc HTML mới
tạo cache key mới. Khi thay đổi logic trong các hàm xử lý HTML được import,
tăng khóa phiên bản trong `reader-cache.ts` để tránh tái sử dụng kết quả cũ.

Cache này giảm xử lý HTML lặp lại; chưa cache response API hoặc toàn bộ trang.
Muốn cache response API cần bổ sung cơ chế invalidation hoặc kiểm tra trạng thái
xuất bản đáng tin cậy, bao gồm sửa chương, gỡ xuất bản và khóa sách.
Trang đã mở hoặc dữ liệu điều hướng đang giữ ở client không tự bị thu hồi
khi trạng thái xuất bản thay đổi.

### Kiểm tra chương dài

Fixture: `apps/api/prisma/fixtures/long-chapter.ts`.
Chạy từ thư mục gốc repo, với database local đã migrate:

```bash
pnpm --filter @hiveshelf/api exec tsx scripts/seed-reader-performance.ts
```

Script chỉ cho phép database ở localhost và không chạy với
`NODE_ENV=production`. Script tạo sách riêng có slug `reader-performance-fixture`,
dùng `createChapterVersion` để sanitize nội dung trước khi lưu và xuất bản
trong cùng transaction. Script dừng nếu sách thử đã tồn tại, không ghi đè dữ liệu.
Không cần chạy lại seed chung hoặc reset database.

Trang thử: `/vi/books/reader-performance-fixture/chapters/1`.
Marker cuối chương: `KẾT THÚC CHƯƠNG THỬ HIỆU NĂNG.`
Anchor cuối chương: `#p-1201`.

Kiểm tra thủ công trên bản production local trong phiên triển khai reader:

- Nội dung có 1201 đoạn, khoảng 38406 từ tính theo khoảng trắng.
- Viewport 1366px, 390px và 320px không có cuộn ngang.
- `data-p` và `id` đánh số liên tiếp; anchor cuối chương đưa đúng tới marker.
- Mở trực tiếp trang chương khi tắt JavaScript vẫn đọc được nội dung.

Kiểm tra bố cục và anchor không thay thế phép đo hiệu năng. Chưa ghi nhận
đủ TTFB, tổng thời gian nhận response, FCP/LCP và long tasks để kết luận
tiêu chí hiệu năng đã hoàn tất. Khi đo, ghi kèm môi trường, cấu hình CPU/network
và trạng thái cache lạnh/ấm; viewport hẹp không mô phỏng hiệu năng điện thoại thật.
