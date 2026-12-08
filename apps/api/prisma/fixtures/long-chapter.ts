const paragraphText =
  'Buổi sáng, ánh nắng xuyên qua cửa sổ. ' +
  'Người đọc chậm rãi lật từng trang sách, theo dõi câu chuyện ' +
  'và ghi nhớ những chi tiết nhỏ trong hành trình.';

const paragraphs = Array.from(
  { length: 1200 },
  (_, index) => `Đoạn ${index + 1}. ${paragraphText}`,
);

paragraphs.push('KẾT THÚC CHƯƠNG THỬ HIỆU NĂNG.');

export const longChapterFixture = {
  title: 'Chương thử hiệu năng',
  html: paragraphs.map((text) => `<p>${text}</p>`).join('\n'),
  paragraphCount: paragraphs.length,
  wordCount: paragraphs.join(' ').split(/\s+/u).length,
};
