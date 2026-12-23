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
