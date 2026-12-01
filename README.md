# Chung — Sổ chi tiêu nhóm

Chung là ứng dụng cho nhóm bạn đi chơi, ở chung hoặc làm dự án: ghi khoản chi, chọn người trả, chọn người cùng chia và nhận gợi ý ai cần trả ai. Đây là sản phẩm hoạt động với dữ liệu người dùng nhập; sổ Đà Lạt ban đầu là dữ liệu mẫu có gắn nhãn.

## Chức năng

- Thêm, sửa, xóa khoản chi; chọn ngày, loại chi, người trả và người tham gia chia.
- Tìm theo tên/ghi chú, lọc người trả, sắp xếp theo ngày hoặc số tiền.
- Chia đều từng khoản, giữ chính xác số nguyên đồng khi chia lẻ; tính số dư và các khoản chuyển để cân bằng sổ.
- Đổi tên nhóm, thêm/đổi tên/xóa thành viên chưa có khoản chi; tạo sổ mới.
- Lưu trên trình duyệt, tải/nhập bản sao JSON; chặn file sai và yêu cầu xác nhận trước khi thay sổ.
- Phiên bản v2 bật xuất toàn bộ khoản chi thành CSV dùng với Excel/Google Sheets.

**Cách lưu:** một trình duyệt tại một origin giữ một sổ trong `localStorage`. Đổi domain, trình duyệt, thiết bị hoặc xóa dữ liệu website sẽ không mang sổ theo. Dùng bản sao JSON để chuyển sổ. Không có tài khoản, đồng bộ nhiều người, thanh toán hoặc cơ sở dữ liệu trên máy chủ. API nhận dữ liệu để tính tiền, không lưu nội dung khoản chi. Log ứng dụng chỉ ghi route, phương thức, thời gian và mã HTTP.

## Chạy trên máy

Yêu cầu Node.js **24.x**, npm và Git. Ứng dụng không có thư viện phụ thuộc bên ngoài.

```bash
npm ci
npm test
npm run build
npm start
```

Mở `http://127.0.0.1:3000`. Dừng bằng `Ctrl+C`. `npm run build` kiểm tra cú pháp và chuẩn bị tài nguyên tĩnh trong `dist/`; máy chủ Node phục vụ trực tiếp `public/`.

Biến tùy chọn: `PORT` (mặc định `3000`), `DEPLOY_TARGET` (nhãn công khai của nơi chạy), `APP_VERSION` (mã triển khai do Mini PaaS truyền lúc build). File `.env.example` chỉ là mẫu; nếu dùng `.env`, chạy `node --env-file=.env server.mjs`. Không đặt bí mật vào `DEPLOY_TARGET`.

## Tạo repository GitHub để deploy

Thực hiện trong **repo độc lập này**, không chạy ở repo mã nguồn Mini PaaS. Nếu nhận mã qua ZIP chưa có Git, chạy `git init -b main`, `git add .`, `git commit -m "feat: Chung group expense manager"` trước. Nếu đã có commit bàn giao thì bỏ qua bước đó.

```bash
gh auth login -h github.com
gh repo create chung-demo --public --source=. --remote=origin --push
```

Chỉ tạo khi repository tên này chưa tồn tại; nếu trùng, chọn tên mới và dùng đúng URL mới khi deploy. Tài khoản sở hữu phải có trong allowlist của Mini PaaS. Nếu không dùng `gh`, tạo repository công khai trống trên GitHub rồi thêm remote và push theo hướng dẫn GitHub. Không đẩy `.env`, dữ liệu thật hoặc thông tin đăng nhập.

## Deploy trên Mini PaaS

1. Đẩy **repo này** lên GitHub công khai dưới owner đã có trong `TRUSTED_GITHUB_OWNERS`. Không nới allowlist ra mọi owner.
2. Mở Dashboard → Ứng dụng → Tạo Web Service (`/applications/new`).
3. Nhập cấu hình:

| Trường | Giá trị |
| --- | --- |
| Tên dịch vụ | `Chung — Chi tiêu nhóm` |
| Slug | `chung` nếu chưa được dùng; nếu trùng chọn slug mới |
| Repository | `https://github.com/OWNER/chung-demo` — thay OWNER bằng tài khoản thực |
| Nhánh hoặc tag | `main` |
| Build context | `.` |

4. Chọn **Tạo và triển khai**; đọc trạng thái deployment và build log tới khi thành công.
5. Mở URL **Dashboard trả về**, kiểm tra cả trang ứng dụng và `/health`, `/version`. Trên cấu hình domain hiện có, URL dự kiến là `https://chung.ai2p.id.vn`; URL này chỉ tồn tại sau khi bạn deploy thành công và DNS/Tunnel vẫn đúng.
6. Có thể thêm `DEPLOY_TARGET=Mini PaaS` ở mục biến môi trường; Dockerfile đã có mặc định này. Không cần secret cho Chung.

Dockerfile lắng nghe `0.0.0.0:3000`, chạy user `node`, không ghi filesystem và có health check. Base image dùng cùng digest Node 24 Alpine với App A của dự án Mini PaaS.

Kiểm tra Docker độc lập nếu cần, chỉ publish loopback:

```bash
docker build -t chung:v1 .
docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --memory=128m --cpus=0.35 --pids-limit=100 \
  -p 127.0.0.1:13000:3000 chung:v1
```

Mở `http://127.0.0.1:13000`; dừng bằng `Ctrl+C`. Không cần xóa volume hoặc chạy `docker system prune`.

## Deploy trên Vercel

1. Đăng nhập Vercel bằng tài khoản liên kết GitHub bạn dùng để tạo commit demo.
2. **Add New → Project**, import **cùng repo GitHub** đã dùng ở Mini PaaS.
3. Cấu hình ban đầu:

| Trường | Giá trị |
| --- | --- |
| Framework Preset | `Other` |
| Root Directory | `./` (gốc repo độc lập) |
| Node.js | `24.x` theo `package.json` |
| Build Command | `npm run build` theo `vercel.json` |
| Output Directory | `dist` theo `vercel.json` |
| Environment Variable | `DEPLOY_TARGET=Vercel`, cho Production; thêm Preview nếu dùng Preview |
| Production Branch | `main` |

4. Deploy, chờ thành công rồi dùng URL Production do Vercel cấp. Bản này phục vụ tài nguyên tĩnh từ `dist/` và API bằng Vercel Functions, **không chạy Dockerfile**.
5. Mở Khoản chi, Chia tiền, thêm một khoản chi, tải lại trang. Chạy lệnh verify bên dưới để kiểm tra API.

`api/*.mjs` là các entry point Functions, dùng chung `lib/api.mjs` và nghiệp vụ `public/model.mjs`. Rewrite ánh xạ `/health` và `/version` tới các Functions tương ứng. Những API còn lại là `/api/info` và `POST /api/settle`. Cấu hình tuân theo [Node.js runtime](https://vercel.com/docs/functions/runtimes/node-js), [Node.js versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions) và [vercel.json](https://vercel.com/docs/project-configuration/vercel-json) của Vercel, đối chiếu ngày 01/12/2026.

## Cùng dữ liệu trên hai website

Tại website thứ nhất: **Nhóm & bản sao → Tải bản sao JSON**. Sang website thứ hai: **Nhập từ bản sao**, chọn đúng file và xác nhận. So sánh cùng một commit và cùng file dữ liệu. Hai nơi không tự đồng bộ dữ liệu cho nhau.

File ví dụ có thể dùng ngay: `fixtures/da-lat.json` (dữ liệu giả, tổng 2.840.000 đồng). Với file này:

| Người | Đã trả | Phần chịu | Số dư |
| --- | ---: | ---: | ---: |
| An | 1.600.000 | 710.000 | +890.000 |
| Bình | 480.000 | 710.000 | −230.000 |
| Chi | 520.000 | 710.000 | −190.000 |
| Dũng | 240.000 | 710.000 | −470.000 |

Gợi ý: Bình trả An 230.000 đồng, Chi trả An 190.000 đồng, Dũng trả An 470.000 đồng. Thuật toán ghép người cần trả với người được nhận, không cam kết số giao dịch là tối ưu toán học trong mọi trường hợp.

## Demo cập nhật v1 sang v2

Repo được bàn giao ở **v1.0.0**. Sau khi cả hai bên đã chạy v1, thực hiện trong repo độc lập:

```bash
npm run release:v2
npm test
npm run build
git add release.json
git commit -m "feat: release v2 with CSV expense reports"
git push origin main
git rev-parse HEAD
```

Lưu SHA cuối. Script sửa `release.json`, bật tính năng xuất CSV đã có trong mã nguồn và đổi nhãn release; đây là một đợt phát hành theo cấu hình tính năng. Không mô tả nó là viết mới toàn bộ chức năng ngay trên sân khấu.

- Vercel: khi Git integration hoạt động, push vào production branch kích hoạt deployment. Xem đúng SHA trong deployment ([tài liệu Git](https://vercel.com/docs/git)).
- Mini PaaS: mở Chung → Triển khai → triển khai commit mới nhất hoặc nhập SHA đầy đủ. Nền tảng hiện cần quản trị viên kích hoạt, chưa tự deploy bằng webhook.
- Tải lại **cùng URL Production** ở mỗi nơi. Footer phải là `v2.0.0`; mục Khoản chi xuất hiện **Xuất CSV**. Tải file và mở thử bảng dữ liệu. Khoản chi trên cùng trình duyệt/domain vẫn được giữ bởi schema lưu trữ v1.

`APP_VERSION=git-…` là mã triển khai của Mini PaaS, còn `v2.0.0` là phiên bản sản phẩm. `/version` trả cả `version` và `release`, không đánh đồng hai giá trị.

## Rollback và diễn tập lại

- Mini PaaS: chọn đúng release v1 trong lịch sử release, rollback rồi kiểm tra `/version`, tải lại trang và xác nhận nút CSV biến mất. Chỉ hoạt động khi image cũ còn trên Docker host.
- Vercel: dùng Instant Rollback về deployment Production v1 đủ điều kiện. Hobby hiện chỉ rollback trực tiếp về deployment ngay trước đó; diễn tập trước bằng tài khoản thật. Xem [Instant Rollback](https://vercel.com/docs/instant-rollback).
- Rollback bản triển khai **không đổi Git `main`**. Nếu `main` vẫn là v2, bấm triển khai latest trên Mini PaaS sẽ đưa lại v2. Muốn quay về v1 bằng commit mới để diễn tập, chạy `npm run release:v1`, commit và push; đây là một lần triển khai mới, khác với rollback image/deployment cũ.
- Không dùng reset/rebase/force push để diễn tập. Trước khi thay sổ hoặc đổi domain, tải bản sao JSON.

## Kiểm tra và lưu bằng chứng

```bash
npm run verify -- http://127.0.0.1:3000 v1.0.0
# Thay URL dưới đây bằng URL Production bạn thực sự nhận được:
npm run verify -- https://YOUR-PRODUCTION-URL v2.0.0
```

Lệnh verify gửi tổng cộng 4 request: health, version, info và tính sổ mẫu; in JSON có thời gian UTC và exit code khác 0 nếu sai. Nó không đo tải hoặc đánh giá tốc độ nền tảng. Lưu bằng chứng riêng cho hai nơi:

```bash
mkdir -p evidence/rehearsal
node scripts/verify.mjs https://YOUR-MINI-PAAS-URL v2.0.0 > evidence/rehearsal/mini-paas-v2.json
node scripts/verify.mjs https://YOUR-VERCEL-URL v2.0.0 > evidence/rehearsal/vercel-v2.json
```

Chọn thư mục bằng dấu thời gian cho mỗi lần diễn tập. Ghi thêm SHA, deployment ID, môi trường và thao tác thực tế; không ghi đạt trước khi chạy trên cloud. Không cần chụp ảnh giao diện để xác nhận API/build.

## Cấu trúc và giới hạn

```text
public/          Giao diện và hợp đồng sổ; không dùng CDN/font bên ngoài
lib/api.mjs      HTTP API dùng chung hai nơi
api/             Entry point cho Vercel Functions
server.mjs       Máy chủ Node.js cho local và Docker
release.json     Phiên bản sản phẩm và tính năng CSV
fixtures/        Sổ ví dụ bằng dữ liệu giả
test/            Kiểm thử tính tiền, HTTP và adapter Functions
scripts/         Build, đổi release, verify sau deploy
Dockerfile       Image tương thích Web Service của Mini PaaS
vercel.json      Tài nguyên tĩnh, Functions, rewrite và HTTP header
```

Sổ hỗ trợ 20 người, 500 khoản chi, mỗi khoản tối đa 1 tỷ đồng và chỉ chia đều bằng VND; không hỗ trợ tỷ lệ tùy ý, nhiều tiền tệ hoặc ghi nhận đã thanh toán. Cùng dữ liệu nghiệp vụ và logic tính tiền, nhưng hai bên dùng mô hình runtime khác nhau; không dùng demo này để kết luận bên nào nhanh/rẻ/an toàn hơn. Chưa đo hiệu năng riêng cho Chung.

Mã Chung được tạo cho bài tập lớn với hỗ trợ AI; nhóm cần đọc, chỉnh sửa, kiểm thử và tự giải thích sản phẩm. Kết quả kiểm tra cục bộ không thay thế việc nghiệm thu trên hai nền tảng bằng tài khoản và URL thực tế.
