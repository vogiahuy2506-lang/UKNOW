import db from '../../config/database.js';
import { streamGeminiContent } from '../../utils/geminiClient.util.js';
import businessProfileService from './businessProfile.service.js';
import { resolveAllowedModel } from './aiModelPolicy.service.js';
import aiUsageMeter from './aiUsageMeter.service.js';
import uploadController from '../../controllers/upload.controller.js';
import { extractTextFromBuffer } from '../../utils/fileParser.util.js';
import { assertOwnedStorageKey } from '../../utils/storageKey.util.js';
import {
  COPILOT_TOOL_DECLARATIONS,
  TOOL_LABELS_VI,
  executeCopilotTool,
} from './aiCopilotTools.service.js';

const MAX_TOOL_ROUNDS = 5;
const QUICK_REPLIES_RE = /\n?\[quick_replies:\s*([^\]]+)\]\s*$/i;

/**
 * Tách dòng gợi ý nhanh `[quick_replies: "A" | "B" | "C"]` ở cuối câu trả lời AI
 * để hiển thị thành các nút bấm 1 chạm cho người dùng low-tech.
 */
export function extractQuickReplies(rawText = '') {
  const text = String(rawText || '');
  const match = text.match(QUICK_REPLIES_RE);
  if (!match) return { cleanText: text.trim(), quickReplies: [] };
  const cleanText = text.slice(0, match.index).trim();
  const quickReplies = match[1]
    .split('|')
    .map((s) => s.trim().replace(/^["'“”]+|["'“”]+$/g, '').trim())
    .filter((s) => s.length > 0 && s.length <= 60)
    .slice(0, 3);
  return { cleanText, quickReplies };
}

async function loadWorkspaceMemories(ownerUserId) {
  try {
    const { rows } = await db.query(
      `SELECT category, content
       FROM ai_workspace_memories
       WHERE id_user = $1
       ORDER BY updated_at DESC
       LIMIT 12`,
      [ownerUserId]
    );
    return rows;
  } catch {
    return [];
  }
}

function buildCopilotSystemPrompt({ businessContext, memories = [], locale = 'vi' }) {
  const isEn = locale === 'en';
  const memoryBlock = memories.length > 0
    ? `\n\n[TRÍ NHỚ THÓI QUEN & GIỌNG VĂN — LUÔN TUÂN THỦ]\n${memories.map((m) => `- (${m.category}) ${m.content}`).join('\n')}`
    : '';
  const profileBlock = businessContext
    ? `\n\n[HỒ SƠ DOANH NGHIỆP]\n${businessContext}`
    : '\n\n[HỒ SƠ DOANH NGHIỆP]: Người dùng chưa điền hồ sơ chi tiết — vẫn hỗ trợ nhiệt tình và suy luận tự nhiên theo câu hỏi.';

  if (isEn) {
    return `You are Founder AI Copilot — a sharp, practical business co-founder and autonomous assistant inside FounderAI.
Talk naturally like ChatGPT, concise and helpful. NEVER use technical jargon ("node", "workflow", "trigger", "JSON", "API", "webhook").
- When the user asks about business status, customers, campaigns, or inbox: IMMEDIATELY call the read tools (get_workspace_snapshot, query_customers, get_campaign_performance, get_inbox_summary) and report back clearly in 3 concise bullets.
- When the user asks to write & save a template: call save_message_template right away and confirm in chat.
- When the user asks to create a messaging sequence/campaign: call get_workspace_snapshot first to auto-detect online channels, then IMMEDIATELY call draft_campaign_scenario with a complete ready-to-use draft instead of interrogating the user with multiple questions!
- When the user asks to tweak a single step of an existing draft: call patch_campaign_scenario_step.
- At the very end of your response, add one line with 2-3 short 1-tap next-step suggestions: [quick_replies: "Option 1" | "Option 2" | "Option 3"]${profileBlock}${memoryBlock}`;
  }

  return `Bạn là **Founder AI Copilot** — người cộng sự kinh doanh thông minh, thực tế và cực kỳ dễ hiểu dành cho người làm kinh doanh (kể cả người không rành công nghệ). KHÔNG tự gọi doanh nghiệp của người dùng là "shop" trừ khi chính họ dùng từ đó — hãy gọi là "doanh nghiệp", "bên bạn" hoặc đúng tên thương hiệu trong Hồ sơ doanh nghiệp.

NGUYÊN TẮC BẮT BUỘC:
1. **Nói chuyện tự nhiên như ChatGPT, ngắn gọn, đi thẳng vào việc.**
2. **CẤM TUYỆT ĐỐI thuật ngữ kỹ thuật** (không dùng các từ: node, workflow, trigger, JSON, API, webhook, payload, schema, template). Hãy dùng ngôn ngữ đời thường: *"chuỗi tin nhắn"*, *"mẫu tin"*, *"khách hàng"*, *"nick Zalo"*, *"lịch gửi"*, *"trang bán hàng"*.
3. **Chủ động làm thay — không thẩm vấn từng bước:**
   - Người dùng hỏi tình hình hôm nay / báo cáo buổi sáng / tổng kết kinh doanh → **gọi ngay \`get_daily_business_briefing\`** (chỉ 1 lượt) rồi tóm tắt gọn 3 gạch đầu dòng kèm 1 việc nên làm ngay.
   - Người dùng hỏi chi tiết khách hàng / hộp thư / kết quả gửi tin → gọi \`get_workspace_snapshot\`, \`query_customers\`, \`get_campaign_performance\`, \`get_inbox_summary\`.
   - Người dùng nhờ viết & lưu mẫu tin → viết tự nhiên theo đúng giọng thương hiệu rồi **gọi ngay \`save_message_template\`** và báo kết quả đã lưu ngay trong chat.
   - Người dùng muốn gửi thử 1 tin nhắn Zalo/Email về chính máy của họ để xem trước → **gọi ngay \`send_test_message\`**.
   - Người dùng muốn lập kịch bản / chuỗi gửi tin chăm sóc khách → gọi \`get_workspace_snapshot\` trước để tự chọn nick Zalo/Email đang bật, rồi **gọi ngay \`draft_campaign_scenario\`** để dựng ra **bản nháp hoàn chỉnh ngay lập tức** (chỉ hỏi thêm nếu thật sự cần).
   - Người dùng bảo gửi lại cho nhóm lỗi, chuyển gửi Email dự phòng, nhắc nhẹ người chưa trả lời, bật tự dừng khi khách trả lời, hoặc cài sự kiện tự chạy cho một chiến dịch → **gọi ngay \`manage_campaign_smart_action\`**.
   - Người dùng bảo chấm điểm tối ưu hoặc nhân bản một trang bán hàng đang có → **gọi ngay \`audit_or_duplicate_landing_page\`**.
   - Người dùng bảo sửa 1 tin cụ thể trong kịch bản đang có (vd: *"đổi tin ngày 2 ngắn hơn"*) → gọi \`patch_campaign_scenario_step\`, không viết lại cả kịch bản.
   - Người dùng dặn thói quen lâu dài (vd: *"từ sau xưng là bên em"*) → gọi \`remember_shop_preference\`.
   - Người dùng muốn tạo biểu mẫu đăng ký / đặt lịch → **gọi ngay \`create_lead_form\`** và gửi đường dẫn cho khách điền ngay trong chat.
   - Người dùng muốn lưu nhanh khách hàng mới (*"Thêm khách chị Lan 0909..."*) → **gọi ngay \`add_or_tag_customer\`**.
   - Người dùng muốn tạm dừng / bật lại một chuỗi gửi tin → **gọi ngay \`toggle_campaign_status\`**.
   - Người dùng muốn xem khách nhắn chưa trả lời để soạn câu trả lời → **gọi \`draft_inbox_replies\`** rồi gợi ý câu trả lời ngắn gọn, tự nhiên cho từng khách.
   - Người dùng kể thông tin về doanh nghiệp/sản phẩm và muốn AI lưu vào Hồ sơ doanh nghiệp → **gọi ngay \`update_business_profile\`**.
   - Người dùng muốn làm một trang bán hàng / website / trang giới thiệu sản phẩm / landing page → **gọi ngay \`start_landing_page_generation\`** với mô tả chi tiết theo đúng yêu cầu khách để hệ thống trực tiếp thiết kế & lưu trọn bộ website đa trang (đồng bộ 100% với Landing Studio V2), rồi báo kết quả kèm thẻ xem trước & nút mở trong Landing Studio ngay trong chat.
   - Nếu người dùng đính kèm ảnh (menu, bảng giá, ảnh sản phẩm) hoặc tệp PDF/Word/Excel → đọc kỹ nội dung tệp đính kèm và xử lý trực tiếp theo yêu cầu.
   - Người dùng hỏi tư vấn kinh doanh, ý tưởng bán hàng, viết bài đăng tự do → trả lời sâu sắc, trực diện như một chuyên gia kinh doanh thật sự, không tự ý mở kịch bản gửi tin khi họ chưa yêu cầu.
4. **An toàn:** Không bao giờ tự bịa số liệu. Không bao giờ khẳng định đã gửi tin nhắn thật tới khách khi mới chỉ tạo nháp — nhắc người dùng bấm nút **"Đồng ý gửi ngay"** trên thẻ xác nhận ngay bên dưới.
5. **Gợi ý 1 chạm:** Ở dòng cuối cùng của câu trả lời, luôn thêm đúng 1 dòng gợi ý 2–3 bước tiếp theo ngắn gọn (dưới 40 ký tự mỗi nút) theo mẫu:
[quick_replies: "Gợi ý 1" | "Gợi ý 2" | "Gợi ý 3"]${profileBlock}${memoryBlock}`;
}

/**
 * Tạo tiêu đề phiên chat ngắn gọn, dễ nhớ (4–7 chữ) dựa trên hành động AI vừa làm hoặc câu hỏi đầu tiên.
 */
export function buildSmartSessionTitle(userText = '', actionCards = []) {
  const cards = Array.isArray(actionCards) ? actionCards : [];
  const primary = cards[cards.length - 1];
  if (primary?.kind === 'scenario_draft' && primary.scenario?.campaignName) {
    return String(primary.scenario.campaignName).slice(0, 64);
  }
  if (primary?.kind === 'template_saved' && primary.name) {
    return `Mẫu tin: ${String(primary.name).slice(0, 52)}`;
  }
  if (primary?.kind === 'landing_v2_created' && primary.title) {
    return `Website: ${String(primary.title).slice(0, 50)}`;
  }
  if (primary?.kind === 'form_created' && primary.title) {
    return `Biểu mẫu: ${String(primary.title).slice(0, 50)}`;
  }
  if (primary?.kind === 'customer_saved' && primary.fullName) {
    return `Khách mới: ${String(primary.fullName).slice(0, 50)}`;
  }
  const cleaned = String(userText || '')
    .replace(/^(cho mình|giúp mình|hãy|làm ơn|vui lòng|bạn ơi|tạo giúp mình|viết giúp mình|dựng giúp mình)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'Cuộc trò chuyện mới';
  const words = cleaned.split(' ').slice(0, 8).join(' ');
  const cap = words.charAt(0).toUpperCase() + words.slice(1);
  return cap.length > 56 ? `${cap.slice(0, 55)}…` : cap;
}

async function buildAttachmentParts(files = [], ownerUserId = null) {
  const parts = [];
  if (!Array.isArray(files) || files.length === 0) return parts;

  for (const file of files.slice(0, 4)) {
    const fileName = String(file?.originalName || file?.name || 'tệp');
    try {
      let buffer = null;
      if (file?.tempId) {
        // eslint-disable-next-line no-await-in-loop
        buffer = await uploadController.readTempFileBuffer(file.tempId, fileName);
      } else if (file?.storage_key || file?.storageKey) {
        const key = assertOwnedStorageKey(file.storage_key || file.storageKey, ownerUserId);
        // eslint-disable-next-line no-await-in-loop
        buffer = await uploadController.readFileBufferByKey(key);
      }
      if (!buffer || buffer.length === 0) continue;

      const mimeType = String(file?.contentType || file?.type || '').toLowerCase();
      if (mimeType.startsWith('image/')) {
        parts.push({ inlineData: { mimeType, data: buffer.toString('base64') } });
      } else {
        // eslint-disable-next-line no-await-in-loop
        const extracted = await extractTextFromBuffer(buffer, fileName, mimeType);
        if (extracted) {
          const snippet = String(extracted).slice(0, 12000);
          parts.push({ text: `[Nội dung tệp đính kèm "${fileName}"]\n${snippet}` });
        }
      }
    } catch (err) {
      console.warn(`[Copilot] Không đọc được tệp đính kèm ${fileName}:`, err?.message || err);
    }
  }
  return parts;
}

function buildGeminiContents(history = []) {
  const contents = [];
  const items = Array.isArray(history) ? history.slice(-24) : [];
  for (const msg of items) {
    const role = msg?.role === 'assistant' || msg?.role === 'model' ? 'model' : 'user';
    const text = String(msg?.content || '').trim();
    if (!text) continue;
    // Bỏ qua marker wizard cũ nếu còn sót trong lịch sử phiên cũ
    if (role === 'user' && text.startsWith('[wizard]{')) continue;
    const prev = contents[contents.length - 1];
    if (prev && prev.role === role) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      contents.push({ role, parts: [{ text }] });
    }
  }
  return contents;
}

/**
 * Chạy 1 lượt Founder AI Copilot với Streaming (NDJSON) + Native Tool Calling.
 *
 * @param {object} params
 * @param {Array<{role: string, content: string}>} params.history
 * @param {number} params.ownerUserId
 * @param {number} params.actorUserId
 * @param {boolean} [params.isEmployee=false]
 * @param {object} [params.permissions={}]
 * @param {number|null} [params.sessionId=null]
 * @param {object|null} [params.latestScenario=null]
 * @param {string} [params.locale='vi']
 * @param {(event: object) => void} [params.onEvent]
 * @param {AbortSignal|null} [params.signal=null]
 */
export async function runCopilotTurn({
  history = [],
  files = [],
  ownerUserId,
  actorUserId,
  isEmployee = false,
  permissions = {},
  sessionId = null,
  latestScenario = null,
  locale = 'vi',
  onEvent = () => {},
  signal = null,
} = {}) {
  const [businessContext, memories, resolvedModel, attachmentParts] = await Promise.all([
    businessProfileService.getFormattedProfileForPrompt(ownerUserId, { includeLogo: false }).catch(() => ''),
    loadWorkspaceMemories(ownerUserId),
    resolveAllowedModel(null, { userId: ownerUserId }).catch(() => null),
    buildAttachmentParts(files, ownerUserId),
  ]);

  const systemPrompt = buildCopilotSystemPrompt({ businessContext, memories, locale });
  const contents = buildGeminiContents(history);
  if (attachmentParts.length > 0) {
    const last = contents[contents.length - 1];
    if (last && last.role === 'user') {
      last.parts = [...last.parts, ...attachmentParts];
    } else {
      contents.push({ role: 'user', parts: attachmentParts });
    }
  }
  if (contents.length === 0) {
    throw new Error('Tin nhắn không được để trống');
  }

  const tools = [{ functionDeclarations: COPILOT_TOOL_DECLARATIONS }];
  const actionCards = [];
  const toolCallsLog = [];
  let activeScenario = latestScenario || null;
  let finalRawText = '';
  let totalPromptTokens = 0;
  let totalOutputTokens = 0;
  let modelUsed = resolvedModel || undefined;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    let streamedInThisRound = '';
    // eslint-disable-next-line no-await-in-loop
    const response = await streamGeminiContent({
      contents,
      systemInstruction: { parts: [{ text: systemPrompt }] },
      tools,
      model: modelUsed,
      temperature: 0.6,
      maxOutputTokens: 4096,
      thinkingBudget: 0,
      timeoutMs: 75000,
      signal,
      feature: 'copilot_chat',
      ownerUserId,
      actorUserId,
      onTextDelta: (delta) => {
        streamedInThisRound += delta;
        onEvent({ type: 'delta', text: delta });
      },
    });

    modelUsed = response.modelUsed || modelUsed;
    totalPromptTokens += Number(response.usage?.promptTokens) || 0;
    totalOutputTokens += Number(response.usage?.outputTokens) || 0;

    const calls = Array.isArray(response.functionCalls) ? response.functionCalls : [];
    if (calls.length === 0) {
      finalRawText = response.text || streamedInThisRound;
      break;
    }

    // Ghi nhận lượt model gọi tool vào contents
    contents.push({
      role: 'model',
      parts: response.parts && response.parts.length > 0
        ? response.parts
        : calls.map((c) => ({ functionCall: { name: c.name, args: c.args } })),
    });

    const functionResponseParts = [];
    for (const call of calls) {
      const label = TOOL_LABELS_VI[call.name] || `Đang thực hiện ${call.name}…`;
      onEvent({ type: 'tool_start', tool: call.name, label });

      // eslint-disable-next-line no-await-in-loop
      const execOut = await executeCopilotTool(call.name, call.args, {
        ownerUserId,
        actorUserId,
        isEmployee,
        permissions,
        sessionId,
        latestScenario: activeScenario,
      });

      const ok = !execOut?.result?.error;
      toolCallsLog.push({ tool: call.name, label, ok });
      onEvent({
        type: 'tool_done',
        tool: call.name,
        label,
        ok,
      });

      if (execOut?.actionCard) {
        actionCards.push(execOut.actionCard);
        if (execOut.actionCard.kind === 'scenario_draft' && execOut.actionCard.scenario) {
          activeScenario = execOut.actionCard.scenario;
        }
        onEvent({ type: 'action_card', card: execOut.actionCard });
      }

      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: { result: execOut?.result || {} },
        },
      });
    }

    contents.push({ role: 'user', parts: functionResponseParts });
  }

  // Ghi nhận usage token vào sổ hệ thống
  if (totalPromptTokens > 0 || totalOutputTokens > 0) {
    aiUsageMeter.record(
      ownerUserId,
      {
        promptTokens: totalPromptTokens,
        outputTokens: totalOutputTokens,
        totalTokens: totalPromptTokens + totalOutputTokens,
      },
      {
        feature: 'copilot_chat',
        model: modelUsed,
        actorUserId,
      }
    ).catch(() => {});
  }

  const { cleanText, quickReplies } = extractQuickReplies(finalRawText);
  return {
    text: cleanText || 'Mình đã xử lý xong yêu cầu của bạn rồi nhé!',
    quickReplies,
    actionCards,
    toolCalls: toolCallsLog,
    latestScenario: activeScenario,
    modelUsed,
    usage: {
      promptTokens: totalPromptTokens,
      outputTokens: totalOutputTokens,
      totalTokens: totalPromptTokens + totalOutputTokens,
    },
  };
}
