# Tệp âm thanh

Đặt các tệp âm thanh được phép sử dụng vào thư mục này. Máy chủ nhận `.ogg`, `.mp3` hoặc `.wav`, theo thứ tự ưu tiên đó. Khởi động lại máy chủ sau khi thêm tệp.

| Tên tệp (không gồm phần mở rộng) | Sự kiện |
| --- | --- |
| `gun`, `shotgun` | Bắn |
| `reload`, `melee` | Nạp, đánh cận chiến |
| `chainsaw`, `steps`, `vehicle`, `ambience` | Cưa, bước chân, xe, môi trường; phát lặp |
| `car-crash` | Xe va chạm với vật cản hoặc nhân vật |
| `zombie`, `hurt` | Zombie ở gần, người chơi bị thương |
| `loot`, `repair`, `explosion`, `select` | Nhặt đồ, sửa xe, nổ, đổi vật phẩm |

Các tên có thể dùng file thay thế: `shot` cho `gun` và `shotgun`, `piston_reload` cho `reload`, `shotgun_reload` cho nạp shotgun, `vehicle_start` và `vehicle_stop` cho vào/ra xe, `animal_hurt` cho hươu bị thương, `rob` cho tiếng cướp báo động.

Các tệp đều tùy chọn. Game không phát âm thanh cho sự kiện chưa có tệp. Dùng nút loa trên thanh đầu trang để tắt hoặc bật âm thanh. Kiểm tra giấy phép trước khi phân phối tệp cùng dự án.
