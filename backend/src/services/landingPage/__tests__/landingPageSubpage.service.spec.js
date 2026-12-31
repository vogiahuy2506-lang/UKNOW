import { jest, describe, it, expect, beforeEach } from '@jest/globals';

const mockLandingPageRepo = {
  findById: jest.fn(),
};

const mockSubpageRepo = {
  listByLandingPageId: jest.fn(),
  findById: jest.fn(),
  findByPath: jest.fn(),
  countByLandingPageId: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  reorder: jest.fn(),
};

jest.unstable_mockModule('../../../repositories/landingPage.repository.js', () => ({
  default: mockLandingPageRepo,
}));
jest.unstable_mockModule('../../../repositories/landingPageSubpage.repository.js', () => ({
  default: mockSubpageRepo,
}));
jest.unstable_mockModule('../../../middleware/domainResolver.js', () => ({
  invalidateDomainResolverPayload: jest.fn(),
}));

const {
  default: subpageService,
  normalizeSubpagePath,
  validateSubpagePath,
} = await import('../landingPageSubpage.service.js');

describe('landingPageSubpage.service', () => {
  const user = { id: 10, workspaceOwnerId: 10, role: 'user' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockLandingPageRepo.findById.mockResolvedValue({
      id: 99,
      slug: 'demo-brand',
      workspaceOwnerId: 10,
      idUser: 10,
    });
  });

  it('chuẩn hoá đường dẫn tiếng Việt có dấu thành slug sạch', () => {
    expect(normalizeSubpagePath('/Bảng Giá Dịch Vụ/')).toBe('bang-gia-dich-vu');
    expect(normalizeSubpagePath('  Cảm ơn  ')).toBe('cam-on');
  });

  it('chặn đường dẫn hệ thống (api, admin, lp-assets)', () => {
    expect(() => validateSubpagePath('api')).toThrow(/thuộc hệ thống/);
    expect(() => validateSubpagePath('lp-assets')).toThrow(/thuộc hệ thống/);
    expect(() => validateSubpagePath('a')).toThrow(/ít nhất 2 ký tự/);
  });

  it('tạo trang con mới hợp lệ và chặn trùng đường dẫn', async () => {
    mockSubpageRepo.countByLandingPageId.mockResolvedValue(1);
    mockSubpageRepo.findByPath.mockResolvedValue(null);
    mockSubpageRepo.create.mockResolvedValue({
      id: 5,
      landingPageId: 99,
      path: 'bang-gia',
      title: 'Bảng giá',
    });

    const created = await subpageService.create(99, { title: 'Bảng giá', htmlContent: '<section>Giá</section>' }, user);
    expect(created.path).toBe('bang-gia');
    expect(mockSubpageRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        landingPageId: 99,
        path: 'bang-gia',
        title: 'Bảng giá',
      })
    );

    mockSubpageRepo.findByPath.mockResolvedValue({ id: 5, path: 'bang-gia' });
    await expect(subpageService.create(99, { title: 'Bảng giá' }, user)).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('từ chối người dùng thuộc workspace khác', async () => {
    const outsider = { id: 77, workspaceOwnerId: 77, role: 'user' };
    await expect(subpageService.list(99, outsider)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
