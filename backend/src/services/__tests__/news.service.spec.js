import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockRepo = {
  listPublic: jest.fn(),
  findPublicBySlug: jest.fn(),
  incrementViewCount: jest.fn(),
  listRelated: jest.fn(),
  findSlugExists: jest.fn(),
  adminList: jest.fn(),
  adminFindById: jest.fn(),
  adminCreate: jest.fn(),
  adminUpdate: jest.fn(),
  adminDelete: jest.fn(),
};

jest.unstable_mockModule('../../repositories/news.repository.js', () => mockRepo);

const newsService = await import('../news.service.js');

describe('news.service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRepo.incrementViewCount.mockResolvedValue(undefined);
  });

  it('slugifyNewsTitle chuẩn hoá tiếng Việt có dấu và ký tự đặc biệt', () => {
    expect(newsService.slugifyNewsTitle('Ra mắt AI Chatbot Đa Kênh & Đồng bộ Zalo!')).toBe(
      'ra-mat-ai-chatbot-da-kenh-dong-bo-zalo'
    );
    expect(newsService.slugifyNewsTitle('   ')).toBe('bai-viet');
  });

  it('buildNewsOgHtml escape HTML/XSS và sinh đủ thẻ OpenGraph', () => {
    const html = newsService.buildNewsOgHtml({
      title: 'Tin <script>alert(1)</script> & "Mới"',
      description: 'Mô tả "ngắn" <img onerror=alert(1)>',
      image: 'https://founderai.biz/uploads/cover.png',
      url: 'https://founderai.biz/tin-tuc/test',
      type: 'article',
      publishedTime: '2026-12-03T03:00:00.000Z',
    });

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Mới&quot;');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<meta property="og:image" content="https://founderai.biz/uploads/cover.png" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<meta property="article:published_time" content="2026-12-03T03:00:00.000Z" />');
  });

  it('getNewsArticleOgHtml dùng fallback /og-cover.png khi bài không có cover_image_url', async () => {
    mockRepo.findPublicBySlug.mockResolvedValue({
      slug: 'bai-viet-1',
      title: 'Bài viết 1',
      summary: 'Tóm tắt 1',
      cover_image_url: null,
      published_at: '2026-12-03T00:00:00.000Z',
    });

    const html = await newsService.getNewsArticleOgHtml('bai-viet-1');
    expect(html).toContain('<meta property="og:image" content="https://founderai.biz/og-cover.png" />');
    expect(html).toContain('<meta property="og:url" content="https://founderai.biz/tin-tuc/bai-viet-1" />');
  });

  it('adminCreateNews báo lỗi 400 nếu thiếu tiêu đề, tự tăng hậu tố slug nếu trùng', async () => {
    await expect(newsService.adminCreateNews({ title: '   ' }, 1)).rejects.toMatchObject({ status: 400 });

    mockRepo.findSlugExists
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    mockRepo.adminCreate.mockImplementation(async (data) => ({ id: 10, ...data }));

    const created = await newsService.adminCreateNews(
      {
        title: 'Cập nhật mới',
        category: 'guide',
        status: 'published',
        body_html: '<p>Nội dung</p>',
      },
      7
    );

    expect(created.slug).toBe('cap-nhat-moi-2');
    expect(created.status).toBe('published');
    expect(created.published_at).toBeInstanceOf(Date);
    expect(created.created_by).toBe(7);
  });

  it('getPublicNewsBySlug trả về 404 nếu bài viết không tồn tại', async () => {
    mockRepo.findPublicBySlug.mockResolvedValue(null);
    await expect(newsService.getPublicNewsBySlug('khong-ton-tai')).rejects.toMatchObject({ status: 404 });
  });
});
