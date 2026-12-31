import crypto from 'crypto';
import { getStorageBackend } from '../storage/storageBackend.js';
import { buildLandingAssetUrl } from './landingAsset.service.js';
import { getIndustryRule } from './industryDesignRules.js';

const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.0-flash-exp-image-generation';
const IMAGE_GEN_TIMEOUT_MS = 25_000;

/**
 * Gọi Gemini Image Generation API để tự tạo ảnh thật đúng ngành nghề và lưu thẳng vào kho /lp-assets/.
 * Nếu API ảnh không khả dụng hoặc hết quota → tự động trả ảnh chất lượng cao tuyển chọn theo ngành
 * (đảm bảo 100% không bao giờ lỗi ảnh).
 */
export async function generateIndustryImage({
  prompt,
  industryKey = 'ecommerce_retail',
  slot = 'hero',
  ownerUserId = 0,
}) {
  const rule = getIndustryRule(industryKey);
  const fallbackUrl = rule.fallbackImages?.[slot] || rule.fallbackImages?.hero;
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();

  if (!apiKey || process.env.NODE_ENV === 'test') {
    return { url: fallbackUrl, source: 'curated', prompt };
  }

  const fullPrompt = [
    String(prompt || '').trim(),
    `Art direction: ${rule.photoStyle}.`,
    'High-resolution commercial photography, clean bright lighting, absolutely no text, no letters, no logos, no watermarks.',
  ]
    .filter(Boolean)
    .join(' ');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    GEMINI_IMAGE_MODEL
  )}:generateContent`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_GEN_TIMEOUT_MS);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: fullPrompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
        },
      }),
    });

    if (!resp.ok) {
      return { url: fallbackUrl, source: 'curated', prompt: fullPrompt };
    }

    const json = await resp.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    const imgPart = parts.find((p) => p?.inlineData?.data && /^image\//i.test(p.inlineData.mimeType || ''));
    if (!imgPart) {
      return { url: fallbackUrl, source: 'curated', prompt: fullPrompt };
    }

    const mimeType = imgPart.inlineData.mimeType || 'image/png';
    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : mimeType.includes('webp') ? 'webp' : 'png';
    const buffer = Buffer.from(imgPart.inlineData.data, 'base64');
    if (buffer.length < 1024) {
      return { url: fallbackUrl, source: 'curated', prompt: fullPrompt };
    }

    const safeOwner = Number(ownerUserId) || 0;
    const rand = crypto.randomBytes(4).toString('hex');
    const storageKey = `uploads/${safeOwner}/landing/ai_${slot}_${Date.now()}_${rand}.${ext}`;
    const storage = getStorageBackend();
    await storage.put(storageKey, buffer, { contentType: mimeType });
    const publicUrl = buildLandingAssetUrl(storageKey);

    return {
      url: publicUrl,
      source: 'ai_generated',
      storageKey,
      prompt: fullPrompt,
    };
  } catch (err) {
    console.warn(`[LandingImageGen] Fallback to curated image (${industryKey}/${slot}):`, err?.message || err);
    return { url: fallbackUrl, source: 'curated', prompt: fullPrompt };
  } finally {
    clearTimeout(timer);
  }
}
