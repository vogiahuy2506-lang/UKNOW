import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NewsIndexPage from '../NewsIndexPage';
import NewsArticlePage from '../NewsArticlePage';
import * as newsService from '../../../services/news.service';

vi.mock('../../../services/news.service', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    listPublicNews: vi.fn(),
    getPublicNewsBySlug: vi.fn(),
  };
});

vi.mock('../../../i18n', async () => (await import('../../../test/realI18n.js')).realI18nModule());

describe('NewsIndexPage & NewsArticlePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hiển thị bài viết nổi bật và danh sách bài viết trên /tin-tuc', async () => {
    newsService.listPublicNews.mockResolvedValue({
      data: {
        result: {
          items: [
            {
              id: 1,
              slug: 'ra-mat-ai-chatbot',
              title: 'Ra mắt AI Chatbot đa kênh',
              summary: 'Tự động trả lời khách hàng Zalo, Messenger, Telegram.',
              category: 'product_update',
              author_name: 'FounderAI Team',
              is_featured: true,
              published_at: '2026-12-03T00:00:00.000Z',
            },
            {
              id: 2,
              slug: 'huong-dan-zalo-oa',
              title: 'Hướng dẫn gửi tin Zalo OA hiệu quả',
              summary: 'Mẹo tối ưu tỷ lệ mở tin.',
              category: 'guide',
              author_name: 'FounderAI Team',
              is_featured: false,
              published_at: '2026-12-02T00:00:00.000Z',
            },
          ],
          total: 2,
          totalPages: 1,
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/tin-tuc']}>
        <NewsIndexPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Ra mắt AI Chatbot đa kênh')).toBeInTheDocument();
      expect(screen.getByText('Hướng dẫn gửi tin Zalo OA hiệu quả')).toBeInTheDocument();
      expect(screen.getByText('Nổi bật')).toBeInTheDocument();
    });
  });

  it('hiển thị chi tiết bài viết và bài liên quan trên /tin-tuc/:slug', async () => {
    newsService.getPublicNewsBySlug.mockResolvedValue({
      data: {
        result: {
          article: {
            id: 1,
            slug: 'ra-mat-ai-chatbot',
            title: 'Ra mắt AI Chatbot đa kênh',
            summary: 'Tóm tắt bài viết.',
            category: 'product_update',
            body_html: '<h2>Tính năng mới</h2><p>Nội dung chi tiết bài viết.</p>',
            author_name: 'FounderAI Team',
            view_count: 120,
            published_at: '2026-12-03T00:00:00.000Z',
          },
          related: [
            {
              id: 2,
              slug: 'huong-dan-zalo-oa',
              title: 'Hướng dẫn gửi tin Zalo OA hiệu quả',
              category: 'guide',
            },
          ],
        },
      },
    });

    render(
      <MemoryRouter initialEntries={['/tin-tuc/ra-mat-ai-chatbot']}>
        <Routes>
          <Route path="/tin-tuc/:slug" element={<NewsArticlePage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Ra mắt AI Chatbot đa kênh' })).toBeInTheDocument();
      expect(screen.getByText('Nội dung chi tiết bài viết.')).toBeInTheDocument();
      expect(screen.getByText('Hướng dẫn gửi tin Zalo OA hiệu quả')).toBeInTheDocument();
    });
  });
});
