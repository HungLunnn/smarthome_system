Giai đoạn 1: Xây dựng nền tảng Backend
Mã	Nhiệm vụ	Kết quả cần đạt	Ưu tiên
B1	Thiết lập MQTT: xác định topic, payload, chạy Mosquitto và thử gửi/nhận dữ liệu.	Quy ước topic/payload và ảnh hoặc log kiểm thử MQTT.	P0
B2	Tạo project Spring Boot, cấu hình MQTT Client và API kiểm tra sức khỏe hệ thống.	Backend chạy được và kết nối được MQTT Broker.	P0
B3	Viết chương trình nhận và xử lý dữ liệu MQTT: trạng thái thiết bị, cảm biến, tình trạng kết nối. Kiểm tra tính hợp lệ của dữ liệu nhận được.	Message Handler và log xử lý rõ ràng.	P0
B4	Viết chức năng gửi lệnh MQTT, API điều khiển thiết bị và API truy vấn dữ liệu.	API contract và kết quả kiểm thử request/response.	P0

Giai đoạn 2: Tích hợp dữ liệu và AI
Mã	Nhiệm vụ	Kết quả cần đạt	Ưu tiên
B5	Tích hợp Firebase Realtime Database để lưu trạng thái thiết bị, cấu hình và lịch sử hoạt động.	Cấu trúc dữ liệu và Service/Repository.	P1
B6	Xây dựng AI Service và API /api/ai/chat.	Bộ kết nối AI, prompt mẫu, xử lý timeout và lỗi.	P1

Giai đoạn 3: Hoàn thiện hệ thống
Mã	Nhiệm vụ	Kết quả cần đạt	Ưu tiên
B7	Xử lý tự động kết nối lại MQTT, chống xử lý lệnh trùng lặp, ghi log và xử lý lỗi tích hợp.	Log kiểm thử và hướng dẫn khôi phục khi xảy ra lỗi.	P1
B8	Phối hợp với người làm Firmware, tích hợp toàn bộ hệ thống và viết báo cáo Backend.	Bảng kiểm thử, sơ đồ hệ thống và tài liệu hướng dẫn chạy.