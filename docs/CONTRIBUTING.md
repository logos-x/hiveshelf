# Quy ước đóng góp

## Nhánh

- `develop`: tích hợp thay đổi đang phát triển. Nhánh công việc tách từ đây và mở PR về đây.
- `staging`: bản chuẩn bị phát hành để testing; nhận PR từ `develop`.
- `main`: phiên bản production; nhận PR từ `staging` sau khi kiểm thử đạt.
- Luồng phát hành: nhánh công việc → `develop` → `staging` → `main`.
- Không commit trực tiếp hoặc force-push lên ba nhánh dài hạn. Khi thiết lập
  branch protection trên GitHub, yêu cầu PR và hai status check `CI`, `test`.
- PR giữa ba nhánh dài hạn dùng merge commit để giữ quan hệ lịch sử;
  không squash/rebase các PR này. PR từ nhánh công việc có thể squash.
- Hotfix khẩn cấp tách từ `main`, mở PR về `main`; sau khi phát hành phải
  merge ngược `main` về `staging` và `develop` để giữ đồng bộ.
- Sau lần deploy đầu tiên, tạo `staging` và `develop` từ cùng commit `main`
  đã triển khai thành công. Branch protection và liên kết branch với môi trường
  deploy cần cấu hình riêng trên GitHub/nền tảng hosting.
- Đặt tên: `<loại>/us-<epic>-<số>-<mô-tả-ngắn>`, ví dụ `feat/us-1-2-dang-ky-tai-khoan`.
- Loại: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`.

## Commit (Conventional Commits)

Định dạng: `<loại>(<phạm vi>): <mô tả ngắn, thể mệnh lệnh>`
Ví dụ: `feat(api): add contribution submit endpoint`
Hook commitlint sẽ từ chối commit sai định dạng.

## Pull Request

- Một PR giải quyết một user story hoặc một phần nhỏ của nó.
- Mô tả có dòng `Closes #<số issue>` để tự đóng issue khi merge.
- CI (lint, typecheck, test, build) phải xanh trước khi merge.
- Kiểm tra đúng base branch theo luồng trên; thay đổi tính năng thông thường
  mở PR về `develop`.

## Nguyên tắc WIP

- Chỉ làm một đầu việc tại một thời điểm; xong và merge rồi mới nhận việc mới.
- Giữ PR nhỏ, dễ review; việc dở dang thì để ở nhánh riêng, không trộn vào PR khác.
