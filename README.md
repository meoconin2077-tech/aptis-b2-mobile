# Aptis B2 Mobile — Học đúng chủ đề

Bản mobile-first (PWA) để ôn Aptis B2 trên điện thoại: chỉ giữ đúng danh sách chủ đề cô giao, có audio, chấm điểm ngay, bản dịch P5, cheat sheet và thẻ ghi nhớ.

## Tính năng
- **Reading P5**: 13 topic cô giao (6 mới + 7 cũ), 7 đoạn/topic, chọn heading, dịch từng đoạn, cảnh báo thiếu heading nhiễu thứ 8 trên web.
- **Reading P2+3**: 12 topic cô giao, xếp 5 câu theo thứ tự, dịch + giải thích.
- **Reading P4**: 6 nhóm / 8 biến thể, đọc 4 đoạn theo tab, chọn người cho 7 câu, gợi ý cặp đáp án.
- **Listening P3**: 17 topic, audio, 4 câu Man/Woman/Both, Bảng Mẹo Nhớ 2 giọng Nữ/Nam.
- **Listening P2**: 8 topic cô giao, audio, ghép 4 người nói.
- **Listening P4**: 71 topic (ưu tiên 25 đầu), audio + 2 câu, đáp án nhanh + transcript.
- **Listening P1**: 11 câu mẹo cô cho (theatre / 5:30–6:30–7:30).
- **Ôn nhanh**: thẻ ghi nhớ trộn mọi phần.
- **Cheat sheet**: mở nhanh trước giờ thi.
- **Tiến độ**: lưu mastery theo topic (localStorage), giao diện tối AMOLED / sáng, cài lên màn hình chính (PWA), offline phần chữ & đáp án.
- Audio phát trực tiếp từ aptis.betheo.id.vn (cần mạng).

## Chạy local
```bash
python3 -m http.server 8080
# mở http://localhost:8080
```

## Deploy
Static site — deploy trực tiếp lên Vercel (không cần build).

## Bản cập nhật v3 — Speaking + Writing
- **Writing**: chiến thuật làm bài, khung email Q4.1/Q4.2 (tích cực/tiêu cực), **76 mẫu câu solution chia 19 nhóm**, 4 combo 3-solution, 104 câu Part 1 kèm trả lời mẫu, Part 2/3 mẫu câu, thư viện **42 đề Writing web** đủ 4 part kèm bài mẫu.
- **Speaking**: khung Part 2/3/4 (bản đầy đủ + rút gọn), 4 câu cảm xúc + câu thần chú, 28 câu Part 1, thư viện **51 tranh Part 2**, **47 cặp tranh Part 3**, **58 topic Part 4 + 6 đề gộp** kèm bài mẫu web.
- **Cheat sheet Reading P5**: bổ sung **bản từ khóa cô giáo** cho 8 topic cô đã ghi thứ tự (7 cũ + Film Critics), 5 topic mới dùng heading web.
- Thêm 13 thẻ ghi nhớ mới (từ khóa cô, solution, email, speaking).

## Bản cập nhật v4 — Listening P3 mẹo cô giáo
- Thêm trang **Mẹo cô giáo Q15** (nguyên văn Word `LR cho các bạn B2 New (21.12.26).docx`): đủ 17 topic dạng thơ/cách đọc dễ nhớ (Bố Win bừa bộn, Win Bảo Mẹ bán ruộng, Mẹ Win Bừa Bộn…), nhóm nam nói trước & nữ nói trước, quy ước 0/1/2.
- Trang từng topic Listening P3, cheat sheet và thẻ ghi nhớ chỉ dùng **mẹo cô giáo nguyên văn** (bỏ bảng mẹo web cũ).

## Bản cập nhật v5 — sửa lỗi audio sau 4 bài
- Dùng **1 phần tử audio dùng chung** cho toàn app (không render nhiều thẻ `<audio>` trên trang Listening P1 11 câu hay khi chuyển bài).
- Tự động dừng/nhả audio khi chuyển trang để tránh chạm giới hạn media của Chrome Android (thường 4 phần tử) → các bài sau vẫn có tiếng.
