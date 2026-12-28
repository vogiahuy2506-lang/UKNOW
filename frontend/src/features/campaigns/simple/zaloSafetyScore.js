/**
 * Chấm điểm an toàn tin nhắn Zalo trước khi gửi chiến dịch (0–100, realtime 0ms).
 * Giúp chủ shop low-tech tránh gửi tin giống hệt nhau, chứa nhiều link hoặc viết HOA toàn bộ.
 */
const SPAM_PHRASES = [
  'miễn phí 100%',
  'trúng thưởng',
  'nhấn ngay',
  'click ngay',
  'khuyến mãi sốc',
  'chỉ hôm nay',
  'giảm giá 90%',
  'giảm giá 80%',
];

export function evaluateZaloMessageSafety(rawText = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    return {
      score: 0,
      level: 'empty',
      label: 'Chưa có nội dung',
      tips: [],
      hasNameToken: false,
    };
  }

  let score = 100;
  const tips = [];

  const hasNameToken = /\{\{\s*(name|ten|full_name|customer_name)\s*\}\}/i.test(text);
  if (!hasNameToken) {
    score -= 22;
    tips.push('Chưa có {{name}} để gọi tên từng khách — gửi giống hệt nhau dễ bị Zalo đánh dấu spam.');
  }

  const urls = text.match(/https?:\/\/\S+/gi) || [];
  if (urls.length >= 3) {
    score -= 28;
    tips.push(`Có ${urls.length} đường link trong 1 tin — nên giữ tối đa 1 link để tránh bị chặn.`);
  } else if (urls.length === 2) {
    score -= 12;
    tips.push('Có 2 đường link — nếu không bắt buộc, rút gọn còn 1 link sẽ an toàn hơn.');
  }

  const letters = text.replace(/[^a-zA-ZÀ-ỹ]/g, '');
  if (letters.length >= 20) {
    const upperCount = (letters.match(/[A-ZÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚĂĐĨŨƠƯẠ-Ỹ]/g) || []).length;
    const upperRatio = upperCount / letters.length;
    if (upperRatio > 0.45) {
      score -= 20;
      tips.push('Viết IN HOA quá nhiều dễ bị lọc tin quảng cáo — nên viết chữ thường tự nhiên.');
    }
  }

  if (text.length < 25) {
    score -= 10;
    tips.push('Tin hơi ngắn — thêm lời chào tự nhiên giúp khách dễ tin tưởng và trả lời.');
  } else if (text.length > 900) {
    score -= 15;
    tips.push('Tin khá dài (>900 ký tự) — nên rút gọn 3–5 dòng để khách đọc hết trên điện thoại.');
  }

  const lower = text.toLowerCase();
  const matchedSpam = SPAM_PHRASES.filter((phrase) => lower.includes(phrase));
  if (matchedSpam.length > 0) {
    score -= Math.min(25, matchedSpam.length * 12);
    tips.push(`Có cụm từ dễ bị lọc quảng cáo ("${matchedSpam[0]}") — đổi sang giọng trò chuyện tự nhiên hơn.`);
  }

  const finalScore = Math.max(10, Math.min(100, score));
  const level = finalScore >= 80 ? 'safe' : finalScore >= 55 ? 'caution' : 'risk';
  const label =
    level === 'safe'
      ? 'An toàn cao'
      : level === 'caution'
        ? 'Nên chỉnh nhẹ'
        : 'Rủi ro bị hạn chế';

  return {
    score: finalScore,
    level,
    label,
    tips: tips.slice(0, 3),
    hasNameToken,
  };
}
