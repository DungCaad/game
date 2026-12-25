# Outpost 09

Game sinh tồn 3D trên mặt phẳng. Zombie truy đuổi người chơi theo các đợt tăng dần.

Chu kỳ gồm 60 giây ban ngày và 90 giây ban đêm. Zombie chỉ xuất hiện ban đêm. Zombie còn sống lúc bình minh vẫn tiếp tục truy đuổi.

Khu vực rộng 240 × 240 đơn vị nối vòng theo cả hai trục. Đi qua một mép sẽ xuất hiện ở mép đối diện, kể cả khi lái xe.

Các công trình sử dụng mô hình `map/home_1.glb`. Vị trí và hướng đặt nhà có thể chỉnh trong `HOUSE_LAYOUT` của `houses.mjs`. Tường có va chạm với nhân vật, xe và đạn.

## Chạy trên Windows

Cài Node.js 18 trở lên. Trong CMD chạy

~~~cmd
cd /d D:\game
npm install
npm start
~~~

Mở URL hiện sau dòng `Outpost 09:`. Giữ CMD mở khi chơi. Máy chủ tự thử cổng khác nếu cổng 3000 không mở được.

## Đưa lên GitHub Pages

Game chạy hoàn toàn trong trình duyệt, nên có thể host dạng trang tĩnh. Mỗi người mở link sẽ chơi một ván riêng; bản hiện tại chưa có multiplayer đồng bộ.

1. Tạo repository GitHub mới và đẩy mã nguồn lên nhánh `main`.
2. Vào **Settings → Pages**, chọn **GitHub Actions** làm nguồn deploy.
3. Workflow `Deploy playable game` sẽ build gói tĩnh và xuất bản sau mỗi lần push lên `main`. Mở URL trong phần Pages sau khi workflow hoàn tất.

Gói Pages chỉ chứa những mô hình game đang tải, nhưng vẫn khoảng 225 MB mô hình 3D trước khi tính âm thanh. Lần tải đầu có thể mất thời gian trên mạng chậm.

## Phòng chơi trực tuyến

GitHub Pages phục vụ game tĩnh; Cloudflare Worker `outpost-09-rooms` giữ kết nối WebSocket và Durable Object quản lý phòng (tối đa 8 người). Người tạo phòng gửi mã 4 ký tự cho bạn bè; người chơi khác nhập mã ở màn hình đầu.

Để cập nhật máy chủ phòng sau khi sửa `worker/index.js`, chạy `npm run deploy:rooms` trong terminal đã đăng nhập Wrangler. Để cập nhật game, đẩy mã lên `main`; GitHub Actions sẽ build và deploy Pages.

Phòng đồng bộ vị trí và trạng thái người chơi. Chủ phòng là máy mô phỏng đợt zombie và gửi trạng thái zombie cho cả phòng; phát bắn, sát thương zombie và các đòn zombie trúng người cũng được truyền qua Worker. Chủ phòng có thể bật PvP; đạn súng lục và shotgun chỉ gây sát thương trong phạm vi, khi không bị tường, vật cản hoặc xe chặn. Loot và xe vẫn được mô phỏng riêng trên từng trình duyệt.

## Điều khiển

| Phím | Hành động |
| --- | --- |
| WASD / phím mũi tên | Di chuyển hoặc lái xe |
| Chuột trái, giữ | Ngắm và bắn |
| Chuột phải | Mở / đóng cửa, vào / xuống xe hoặc đào khi cầm xẻng |
| Cuộn chuột / 1–7 | Chọn vật phẩm |
| R | Nạp đạn hoặc làm bao cát khi cầm xẻng |
| Q | Quỳ lục túi xác zombie ở gần / hủy lục |
| G | Vác bao cát hoặc đồ ven đường ở gần / đặt theo hướng ngắm |
| H | Băng bó 3,2 giây để hồi 45 máu; di chuyển, bắn hoặc bị trúng đòn sẽ ngắt |
| E / F | Tiếp xăng khi ở gần hoặc đang lái / sửa xe khi đứng gần |
| Space | Lướt |
| Esc | Tạm dừng / tiếp tục |

Mỗi 5 zombie bị hạ thưởng một túi cứu thương, một can xăng và một bộ sửa xe nếu còn chỗ. Xác và vệt máu tồn tại 60 giây.

Cửa nhà có 100 độ bền mỗi cánh. Cửa đóng chặn di chuyển và đạn. Zombie có thể phá cửa, người chơi có thể đánh hoặc bắn vào cửa. Cánh bị phá sẽ biến mất trong lượt chơi hiện tại.

Zombie tìm đường theo lưới chung, tính cả tường và thời gian phá cửa. Chúng đi vòng khi đường vòng có chi phí thấp hơn, hoặc đập cửa để đi qua.

Bao cát xuất hiện quanh cửa nhà, có 80 độ bền mỗi bao. Nhấn G để vác hoặc đặt. Khi vác, tốc độ giảm và không thể tấn công hay lướt. Zombie có thể đập bao để mở đường. Màu xem trước xanh cho biết có thể đặt, màu đỏ báo vị trí bị chặn.

Lục xác zombie để tìm xẻng và túi vải. Chọn xẻng bằng 4, nhấn chuột phải xuống đất gần bạn để đào cát. Nhấn R khi có một túi vải và một phần cát để làm bao. Hoàn tất sẽ tự vác bao; nhấn G để đặt. Di chuyển hoặc đổi vật phẩm sẽ hủy thao tác đang làm và giữ nguyên nguyên liệu.

Giữ chuột trái với tay không, cuốc chim, xẻng hoặc đuốc để đánh cận chiến. Sát thương xảy ra khi động tác đánh chạm tới mục tiêu.

Mỗi xác có thể lục một lần trong 2,2 giây. Di chuyển sẽ hủy thao tác. Phần thưởng ngẫu nhiên gồm đạn dự trữ, túi cứu thương, xăng hoặc bộ sửa xe.

Xe bốc khói nhiều hơn khi độ bền giảm, cháy khi hư hỏng nặng và nổ khi hết độ bền. Vụ nổ gây sát thương cho nhân vật và zombie ở gần. Có thể dùng bộ sửa xe để khôi phục xe.

Nhấn F khi đứng gần xe để sửa trong 3,5 giây, hồi 35 độ bền khi hoàn tất. Di chuyển hoặc nhấn F lần nữa để hủy.

Chọn cưa máy bằng 6, giữ chuột trái để chạy và nhấn R để châm nhiên liệu. Bình cưa dùng được 18 giây, mang tối đa 2 can dự trữ. Có thể nhặt can từ xác zombie.

Súng lục có 10 viên mỗi băng. Chọn shotgun bằng 7, giữ chuột trái để bắn và nhấn R để nạp. Shotgun có 6 viên mỗi lần nạp, tầm bắn bằng một phần ba súng lục và đạn dự trữ riêng. Có thể nhặt đạn shotgun từ xác zombie.

## Âm thanh

Game hỗ trợ tệp âm thanh tùy chọn trong `audio/`. Xem `audio/README.md` để biết tên tệp và sự kiện tương ứng. Khởi động lại máy chủ sau khi thêm tệp. Trình duyệt chỉ cho phép phát sau thao tác của người chơi.

## Cấu trúc

- `game3d.js` — cảnh Three.js, camera và điều khiển.
- `simulation.js` — luật sinh tồn và các đợt zombie.
- `server.js` — phục vụ tệp cục bộ.
- `main/`, `zombie/`, `car/` — mô hình GLB đang dùng.
- `survivor-model.mjs` — hiệu chỉnh bộ xương của mô hình nhân vật.
- `equipment.mjs` — hiển thị vật phẩm trên nhân vật.
- `zombie-rig.mjs` — chuyển động chân tay cho zombie 1.
- `worker/index.js` — Worker và Durable Object cho phòng WebSocket.

Chạy kiểm thử bằng `npm test`. Sau khi cài thư viện, game chạy cục bộ không cần Internet. Kiểm tra quyền phân phối mô hình trước khi công khai dự án.
