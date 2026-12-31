import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '../..');

/**
 * Deterministic Anti-AI-Slop Guard (học theo pbakaus/impeccable + KittyGiraudel/sass-guidelines).
 * Khóa cứng các file cốt lõi của User Workspace để không bao giờ tái phát:
 *  - Tím/Chàm mặc định kiểu AI slop (purple/violet/indigo/fuchsia)
 *  - Gradient loè loẹt trên vỏ ứng dụng
 *  - Spam icon sao lấp lánh trang trí (HiOutlineSparkles)
 */
const GUARDED_USER_SHELL_FILES = [
  'components/layout/FloatingSpotlightBar.jsx',
  'components/layout/admin/Header.jsx',
  'components/motion/MotionPrimitives.jsx',
  'components/ErrorBoundary.jsx',
  'components/billing/UpgradePlanModal.jsx',
  'pages/AiHomePage.jsx',
  'features/landing-studio-v2/components/LandingCreateV2View.jsx',
  'features/forms/pages/FormsListPage.jsx',
  'features/forms/components/editor/FormAiTools.jsx',
];

const GUARDED_NO_PURPLE_FILES = [
  ...GUARDED_USER_SHELL_FILES,
  'features/chatbot/components/ChatbotSettingsComponents.jsx',
  'features/ai/components/AiChatbotCards.jsx',
  'features/ai/components/AiChatbotWizardCards.jsx',
  'pages/settings/LandingPagesAdminPage.jsx',
  'features/landing-canvas/components/LandingFormsList.jsx',
  'pages/campaigns/Campaigns.jsx',
  'features/ai/AiMessageWriter.jsx',
  'pages/settings/ZaloSettings.jsx',
  'pages/marketplace/CreateListing.jsx',
  'pages/marketplace/ListingSettings.jsx',
  'features/dashboard/components/DashboardOrdersListTable.jsx',
  'features/forms/components/editor/FieldListPane.jsx',
  'pages/public/components/CampaignFlowLauncher.jsx',
  'features/hero/components/CampaignFlowModal.jsx',
];

const PURPLE_SLOP_RE = /\b(?:bg|text|border|from|to)-(?:purple|violet|indigo|fuchsia)-\d{2,3}\b/g;

describe('Impeccable Anti-AI-Slop & Sass-Guidelines Guard', () => {
  it('index.css khai báo đầy đủ semantic design tokens Warm Editorial (--fai-*) và không dùng body slate cũ', () => {
    const css = fs.readFileSync(path.join(SRC_ROOT, 'index.css'), 'utf8');
    expect(css).toContain('--fai-canvas:');
    expect(css).toContain('--fai-surface:');
    expect(css).toContain('--fai-border:');
    expect(css).toContain('--fai-ink:');
    expect(css).toContain('--fai-accent:');
    expect(css).toContain('background-color: var(--fai-canvas);');
  });

  it('toàn bộ 23 file User Workspace được bảo vệ không chứa màu purple/violet/indigo AI-slop', () => {
    const violations = [];
    for (const rel of GUARDED_NO_PURPLE_FILES) {
      const content = fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');
      // Bỏ qua nhãn superAdmin màu tím riêng trong Header.jsx nếu có
      const filtered = rel === 'components/layout/admin/Header.jsx'
        ? content.replace(/isSuperAdmin[\s\S]{0,300}?Admin\s*<\/span>/g, '')
        : content;
      const hits = filtered.match(PURPLE_SLOP_RE);
      if (hits?.length) {
        violations.push(`${rel}: ${hits.join(', ')}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('các file cốt lõi của User Workspace không spam icon HiOutlineSparkles trang trí', () => {
    const violations = [];
    for (const rel of GUARDED_USER_SHELL_FILES) {
      const content = fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');
      if (content.includes('HiOutlineSparkles')) {
        violations.push(rel);
      }
    }
    expect(violations).toEqual([]);
  });
});
