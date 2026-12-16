<a id="stock-look-up-dashboard"></a>
# Stock Lookup — Dashboard

Website tĩnh (HTML, CSS, JavaScript thuần, không cần bước build) hiển thị kết quả
nghiên cứu do [stocklookup-engine](https://github.com/tungthanhnguyen2312-wq/stocklookup-engine)
tính toán. Dashboard chỉ **đọc, kiểm tra hợp đồng dữ liệu và hiển thị**: mọi con
số được Producer tính tất định bằng Python và phát hành kèm phiên dữ liệu, nguồn
gốc và trạng thái độ mới.

Website: <https://tungthanhnguyen2312-wq.github.io/stocklookup-dashboard/>

<a id="how-it-works"></a>
## Cách hoạt động

```
stocklookup-engine (Producer, chạy cục bộ)
  thu thập → lưu bằng chứng → chuẩn hóa → tính toán tất định
        │  publisher kiểm tra schema, phiên, danh tính Producer
        ▼
data/*.json  (bản chiếu chỉ-đọc, đã tuần tự hóa)
        │  Dashboard CI → GitHub Pages
        ▼
Trình duyệt: kiểm tra contract_version / phiên → hiển thị
```

- **Không tự tính lại.** Frontend không tính điểm, xếp hạng, giá mục tiêu, xác
  suất, quy mô vị thế hay lệnh giao dịch. Nó chỉ xác thực và hiển thị bản chiếu
  do Producer phát hành.
- **Fail-closed theo hợp đồng.** Dữ liệu sai `contract_version`, lệch phiên hoặc
  thiếu được hiển thị là thiếu, cũ hoặc không khớp, không bị lấp bằng giá trị
  mặc định và không im lặng trộn lẫn.
- **Workspace chia mảnh.** Chỉ mục gọn `data/workspace_index.json` cùng các mảnh
  chi tiết `data/workspace_detail/<A-Z|_>.json` thay cho tệp Workspace nguyên
  khối trước đây, để trang tải nhanh hơn.
- **Danh mục ở phía trình duyệt.** Trang Danh mục chỉ lưu dữ liệu trong trình
  duyệt của người dùng; repository không chứa danh mục hay dữ liệu cá nhân.

<a id="current-product-surfaces"></a>
## Các trang hiện tại

Thanh điều hướng: **Tổng quan | Cơ hội | Danh mục | Vĩ mô | Lịch sử**.
Trang Cơ hội giữ route tương thích `investment-workspace.html`; khám phá, phân
tích, evidence kỹ thuật và danh sách theo dõi là các chế độ xem bên trong, URL
cũ vẫn được chuyển hướng.

Quy ước giao diện:
[docs/INVESTOR_FIRST_UX_V1.md](docs/INVESTOR_FIRST_UX_V1.md) (trình bày tiếng
Việt, hiển thị chi tiết theo nhu cầu),
[docs/MINIMAL_GLASS_UX_V1.md](docs/MINIMAL_GLASS_UX_V1.md) (bố cục, nút, bảng,
điều hướng di động),
[docs/GLASSY_SHELL_V1.md](docs/GLASSY_SHELL_V1.md) (lớp kính, dock điều hướng,
chuyển trang).

<a id="stock-lookup-repositories"></a>
## Các repository của Stock Lookup

| Repository | Vai trò | Thư mục cục bộ |
|---|---|---|
| [stocklookup-engine](https://github.com/tungthanhnguyen2312-wq/stocklookup-engine) | Producer: thu thập bằng chứng, chuẩn hóa, tính toán tất định, phát hành | `stock-core-private` |
| stocklookup-ai-research (riêng tư) | Consumer: kiểm tra gói bàn giao, ngữ cảnh nghiên cứu AI | `ai-core-private` |
| stocklookup-dashboard (repository này) | Website tĩnh hiển thị kết quả đã phát hành | `market-dashboard` |

<a id="repository-boundary"></a>
## Ranh giới repository

- Repository này chỉ chứa mã giao diện, tài nguyên tĩnh, dữ liệu web đã phát
  hành và tài liệu phát triển.
- Pipeline dữ liệu, cơ sở dữ liệu runtime, báo cáo sinh cục bộ và bản sao lưu
  nằm ngoài repository.
- Tích hợp cục bộ dùng `STOCK_LOOKUP_RUNTIME_ROOT` do người vận hành hoặc cấu
  hình triển khai cung cấp. Không giả định runtime nằm cạnh checkout này.

<a id="local-preview"></a>
## Xem trước cục bộ

Chạy từ thư mục gốc của repository:

```powershell
python -m http.server 8017
```

Sau đó mở `http://localhost:8017/dashboard.html`.

<a id="testing"></a>
## Kiểm thử

Dashboard CI ([.github/workflows/dashboard-ci.yml](.github/workflows/dashboard-ci.yml))
chạy kiểm thử Node và Python cho mỗi pull request; triển khai GitHub Pages chỉ
nhận commit đã qua CI. Cách chọn nhóm kiểm thử xem tại
[tests/README.md](tests/README.md).

<a id="documentation"></a>
## Tài liệu

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): ranh giới dashboard và luồng dữ liệu.
- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) và [docs/CLI_REFERENCE.md](docs/CLI_REFERENCE.md): tài liệu tham khảo cho người phát triển.
- Các bản đánh giá lịch sử trong `docs/` là bằng chứng tại thời điểm ghi nhận, không phải hướng dẫn vận hành hiện tại.

Đóng góp và bảo mật: [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md).

*Chỉ phục vụ nghiên cứu, không phải khuyến nghị đầu tư.*
