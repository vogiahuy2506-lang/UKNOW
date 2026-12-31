/**
 * Bộ Quy Tắc Thiết Kế Chuẩn 8 Ngành Nghề (Industry Design Rules Engine)
 * Tham khảo chuẩn thiết kế từ UI/UX Pro Max, Ant Design Landing và Framer Industry Systems.
 *
 * Mỗi ngành có:
 * - Bảng màu chuẩn tâm lý khách hàng (tuyệt đối không dùng tím-đen AI slop)
 * - Cặp Google Fonts tiếng Việt chuẩn (Playfair Display / Lexend / Plus Jakarta Sans / Be Vietnam Pro)
 * - Trang con dịch vụ đặt tên đúng ngành (/lieu-trinh, /thuc-don, /khoa-hoc, /san-pham, /bang-gia...)
 * - Chỉ dẫn nghệ thuật nhiếp ảnh cho Gemini Image Generation + ảnh chất lượng cao dự phòng
 */

export const INDUSTRY_DESIGN_RULES = {
  spa_wellness: {
    key: 'spa_wellness',
    label: 'Spa & Thẩm mỹ',
    shortLabel: 'Spa & Làm đẹp',
    tagline: 'Thanh lịch, thư giãn, tạo cảm giác an tâm tuyệt đối',
    servicePage: { path: 'lieu-trinh', title: 'Bảng liệu trình' },
    palette: {
      bg: '#FBF9F5',
      surface: '#FFFFFF',
      surfaceAlt: '#F3EFE7',
      ink: '#2C2825',
      muted: '#6E665E',
      accent: '#5E7454',
      accentHover: '#4B5E42',
      accentSoft: '#EDF2EA',
      border: '#E7E0D5',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap',
      heading: "'Playfair Display', Georgia, serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '24px', button: '999px', image: '28px' },
    photoStyle:
      'bright serene luxury botanical spa interior, warm natural sunlight, linen textures, eucalyptus leaves, editorial lifestyle photography, clean composition, no text, no watermark',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1519823551278-64ac92734fb1?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['spa', 'thẩm mỹ', 'da', 'mụn', 'massage', 'gội đầu', 'dưỡng sinh', 'nail', 'mi', 'làm đẹp', 'skincare', 'chăm sóc da'],
  },

  fnb_restaurant: {
    key: 'fnb_restaurant',
    label: 'Ẩm thực & Cà phê',
    shortLabel: 'F&B / Quán ăn',
    tagline: 'Ấm áp, kích thích vị giác, đặt bàn & xem thực đơn nhanh',
    servicePage: { path: 'thuc-don', title: 'Thực đơn nổi bật' },
    palette: {
      bg: '#FCF8F2',
      surface: '#FFFFFF',
      surfaceAlt: '#F5ECE0',
      ink: '#2D1E17',
      muted: '#6D5A4E',
      accent: '#C84B24',
      accentHover: '#A83B19',
      accentSoft: '#FDF0EB',
      border: '#EADFD1',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap',
      heading: "'Playfair Display', Georgia, serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '20px', button: '999px', image: '22px' },
    photoStyle:
      'warm artisan Vietnamese cafe and gourmet restaurant food photography, golden morning light, ceramic plates, wooden table, appetizing editorial shot, no text, no watermark',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['cà phê', 'cafe', 'coffee', 'trà sữa', 'nhà hàng', 'quán ăn', 'bánh', 'phở', 'bún', 'ẩm thực', 'đồ ăn', 'f&b', 'tiệm bánh'],
  },

  education_course: {
    key: 'education_course',
    label: 'Giáo dục & Khóa học',
    shortLabel: 'Khóa học',
    tagline: 'Uy tín, lộ trình rõ ràng, thúc đẩy đăng ký học thử',
    servicePage: { path: 'khoa-hoc', title: 'Lộ trình & Học phí' },
    palette: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      surfaceAlt: '#EFF4FA',
      ink: '#152238',
      muted: '#526075',
      accent: '#1E3A8A',
      accentHover: '#172E6E',
      accentSoft: '#EBF0FA',
      border: '#DCE4F0',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Lexend:wght@600;700;800&display=swap',
      heading: "'Lexend', system-ui, sans-serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '20px', button: '14px', image: '22px' },
    photoStyle:
      'bright modern study workspace, mentor coaching smiling Asian professional student with laptop and notebook, natural daylight, clean editorial education photography, no text',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['khóa học', 'tiếng anh', 'ielts', 'đào tạo', 'coaching', 'học', 'giảng dạy', 'gia sư', 'kỹ năng', 'lớp học', 'trung tâm'],
  },

  ecommerce_retail: {
    key: 'ecommerce_retail',
    label: 'Bán lẻ & Sản phẩm',
    shortLabel: 'Bán lẻ',
    tagline: 'Nổi bật sản phẩm, ưu đãi rõ ràng, tối ưu chốt đơn',
    servicePage: { path: 'san-pham', title: 'Sản phẩm nổi bật' },
    palette: {
      bg: '#FBF8F3',
      surface: '#FFFFFF',
      surfaceAlt: '#F4EFE7',
      ink: '#2C2825',
      muted: '#66625B',
      accent: '#E85A1B',
      accentHover: '#D14C12',
      accentSoft: '#FFF3EC',
      border: '#ECE6DC',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@700;800&display=swap',
      heading: "'Plus Jakarta Sans', system-ui, sans-serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '20px', button: '999px', image: '20px' },
    photoStyle:
      'clean minimalist studio product photography on warm cream pedestal, soft diffused daylight, subtle natural shadows, high-end lifestyle retail aesthetic, no text, no watermark',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1556228578-0d85b1a4d571?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['thời trang', 'quần áo', 'mỹ phẩm', 'nước hoa', 'túi xách', 'giày', 'phụ kiện', 'bán hàng', 'sản phẩm', 'đồng hồ', 'trang sức', 'đồ gia dụng'],
  },

  saas_b2b: {
    key: 'saas_b2b',
    label: 'Dịch vụ Chuyên nghiệp & B2B',
    shortLabel: 'Dịch vụ / B2B',
    tagline: 'Chuyên nghiệp, sắc nét, tạo độ tin cậy cao cho dịch vụ & doanh nghiệp',
    servicePage: { path: 'bang-gia', title: 'Bảng giá dịch vụ' },
    palette: {
      bg: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceAlt: '#F8FAFC',
      ink: '#0F172A',
      muted: '#475569',
      accent: '#2563EB',
      accentHover: '#1D4ED8',
      accentSoft: '#EFF6FF',
      border: '#E2E8F0',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@700;800&display=swap',
      heading: "'Plus Jakarta Sans', system-ui, sans-serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '16px', button: '12px', image: '18px' },
    photoStyle:
      'clean bright modern professional office desk, official documents, laptop, warm daylight, trustworthy corporate service photography, no text, no watermark',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['phần mềm', 'saas', 'agency', 'marketing', 'kế toán', 'luật', 'dịch thuật', 'công chứng', 'visa', 'pháp lý', 'hồ sơ', 'tư vấn doanh nghiệp', 'công nghệ', 'app', 'website', 'b2b', 'dịch vụ'],
  },

  real_estate_interior: {
    key: 'real_estate_interior',
    label: 'Nội thất & Bất động sản',
    shortLabel: 'Nội thất / BĐS',
    tagline: 'Sang trọng, không gian rộng mở, tôn vinh công trình',
    servicePage: { path: 'du-an', title: 'Dự án & Báo giá' },
    palette: {
      bg: '#FAF8F5',
      surface: '#FFFFFF',
      surfaceAlt: '#F1EDE6',
      ink: '#1E2A26',
      muted: '#5D6662',
      accent: '#1F4A3E',
      accentHover: '#16382E',
      accentSoft: '#EBF3F0',
      border: '#E4DDD2',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Playfair+Display:wght@600;700&display=swap',
      heading: "'Playfair Display', Georgia, serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '16px', button: '10px', image: '18px' },
    photoStyle:
      'luxury modern minimalist living room interior architecture, warm oak wood, travertine stone, soft natural sunlight through floor-to-ceiling windows, architectural digest photography, no text',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['nội thất', 'kiến trúc', 'xây dựng', 'bất động sản', 'căn hộ', 'nhà phố', 'thi công', 'biệt thự', 'decor', 'sofa'],
  },

  healthcare_clinic: {
    key: 'healthcare_clinic',
    label: 'Phòng khám & Nha khoa',
    shortLabel: 'Y tế / Nha khoa',
    tagline: 'Sạch sẽ, chuẩn y khoa, đặt lịch khám nhanh chóng',
    servicePage: { path: 'dich-vu', title: 'Dịch vụ chuyên khoa' },
    palette: {
      bg: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceAlt: '#F0FDFA',
      ink: '#132A2E',
      muted: '#4E676B',
      accent: '#0F766E',
      accentHover: '#0D5F59',
      accentSoft: '#CCFBF1',
      border: '#D5ECE8',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@700;800&display=swap',
      heading: "'Plus Jakarta Sans', system-ui, sans-serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '20px', button: '999px', image: '22px' },
    photoStyle:
      'bright spotless modern dental and medical clinic interior, friendly doctor consulting patient in clean warm white space, trustworthy healthcare editorial photography, no text',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1576091160550-2173dba999ef?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['nha khoa', 'răng', 'phòng khám', 'bác sĩ', 'y tế', 'sức khỏe', 'trị liệu', 'dinh dưỡng', 'gym', 'pilates', 'yoga'],
  },

  event_workshop: {
    key: 'event_workshop',
    label: 'Sự kiện & Workshop',
    shortLabel: 'Sự kiện',
    tagline: 'Nổi bật lịch trình, diễn giả & đăng ký giữ chỗ',
    servicePage: { path: 'lich-trinh', title: 'Lịch trình & Vé' },
    palette: {
      bg: '#FFFBF7',
      surface: '#FFFFFF',
      surfaceAlt: '#FDF3EA',
      ink: '#2C2825',
      muted: '#66625B',
      accent: '#E85A1B',
      accentHover: '#D14C12',
      accentSoft: '#FFF0E6',
      border: '#EFE2D6',
      ctaText: '#FFFFFF',
    },
    fonts: {
      googleImport:
        'https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Lexend:wght@600;700;800&display=swap',
      heading: "'Lexend', system-ui, sans-serif",
      body: "'Be Vietnam Pro', system-ui, sans-serif",
    },
    radius: { card: '20px', button: '999px', image: '22px' },
    photoStyle:
      'vibrant warm daytime business workshop and creative conference, speaker engaging smiling audience in sunlit modern venue, candid editorial event photography, no text',
    fallbackImages: {
      hero: 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=1200&q=85',
      story: 'https://images.unsplash.com/photo-1515187029135-18ee286d815b?auto=format&fit=crop&w=1000&q=85',
    },
    keywords: ['workshop', 'sự kiện', 'hội thảo', 'talkshow', 'offline', 'livestream', 'vé', 'khai trương', 'hội nghị'],
  },
};

export const INDUSTRY_LIST = Object.values(INDUSTRY_DESIGN_RULES);

export function getIndustryRule(industryKey) {
  return INDUSTRY_DESIGN_RULES[industryKey] || INDUSTRY_DESIGN_RULES.ecommerce_retail;
}

/**
 * Tự động nhận diện 1 trong 8 ngành nghề từ câu mô tả tự nhiên của người dùng.
 */
export function detectIndustryFromBrief(brief = '') {
  const lower = String(brief || '').toLowerCase();
  let bestKey = 'ecommerce_retail';
  let bestScore = 0;

  for (const rule of INDUSTRY_LIST) {
    let score = 0;
    for (const kw of rule.keywords) {
      if (lower.includes(kw)) score += kw.length >= 6 ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestKey = rule.key;
    }
  }
  return bestKey;
}
