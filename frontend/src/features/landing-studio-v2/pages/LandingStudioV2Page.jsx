import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  HiOutlineArrowDown,
  HiOutlineArrowUp,
  HiOutlineCheck,
  HiOutlineChevronLeft,
  HiOutlineClipboardList,
  HiOutlineCog,
  HiOutlineDesktopComputer,
  HiOutlineDeviceMobile,
  HiOutlineDocumentText,
  HiOutlineDuplicate,
  HiOutlineHome,
  HiOutlineMenuAlt2,
  HiOutlinePhotograph,
  HiOutlinePlus,
  HiOutlineRefresh,
  HiOutlineSparkles,
  HiOutlineTrash,
  HiOutlineUpload,
  HiOutlineX,
} from 'react-icons/hi';
import api from '../../../services/api';
import {
  createLandingPageAdmin,
  createLandingSubpage,
  fetchLandingPageAdminById,
  listLandingSubpages,
  updateLandingPageAdmin,
  updateLandingSubpage,
} from '../../landing-pages/services/landingPagesAdminApi.service';
import {
  defaultLeadFormConfig,
  normalizeLeadFormConfig,
  prepareLeadFormConfigForSave,
  snapshotLeadFormPersistedMeta,
} from '../../landing-pages/utils/landingLeadFormConfig.js';
import { buildLinkedFormsPayload, pickLinkedFormFields } from '../../landing-canvas/utils/landingFormLink.js';
import SettingsModal from '../../landing-canvas/components/SettingsModal.jsx';
import LandingCreateV2View from '../components/LandingCreateV2View';
import {
  MANUAL_SECTION_LIBRARY,
  appendHtmlSection,
  duplicateHtmlSection,
  listHtmlSections,
  moveHtmlSection,
  removeHtmlSection,
  slugifyManualTitle,
} from '../utils/manualSectionTemplates';

const V2_PREVIEW_BRIDGE = `<script data-fai-v2-bridge>
(function(){
  var style = document.createElement('style');
  style.textContent = [
    '[data-fai-txt]:hover{outline:2px dashed #E85A1B;outline-offset:3px;cursor:text;}',
    '[data-fai-txt]:focus{outline:2px solid #E85A1B;outline-offset:3px;background:rgba(232,90,27,0.06);}',
    'img:hover{outline:3px solid #E85A1B;outline-offset:2px;cursor:pointer;}'
  ].join('');
  document.head.appendChild(style);

  document.querySelectorAll('h1,h2,h3,p,a.btn-primary,a.btn-secondary,button.btn-primary').forEach(function(el){
    if(el.children.length > 0) return;
    if(!(el.textContent || '').trim()) return;
    el.setAttribute('data-fai-txt', '1');
    el.setAttribute('contenteditable', 'true');
    el.setAttribute('spellcheck', 'false');
    el.addEventListener('focus', function(){ el.dataset.orig = (el.textContent || '').trim(); });
    el.addEventListener('blur', function(){
      var o = (el.dataset.orig || '').trim();
      var n = (el.textContent || '').trim();
      if(o && n && o !== n){
        window.parent.postMessage({ type: 'fai-v2:text-edit', oldText: o, newText: n }, '*');
        el.dataset.orig = n;
      }
    });
  });

  document.querySelectorAll('img').forEach(function(img){
    img.addEventListener('click', function(e){
      e.preventDefault();
      e.stopPropagation();
      window.parent.postMessage({
        type: 'fai-v2:img-select',
        src: img.getAttribute('src') || '',
        slot: img.getAttribute('data-fai-slot') || 'hero'
      }, '*');
    });
  });

  document.addEventListener('click', function(e){
    var link = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if(!link) return;
    var href = link.getAttribute('href') || '';
    if(href.startsWith('/') && !href.startsWith('/#')){
      e.preventDefault();
      window.parent.postMessage({ type: 'fai-v2:navigate', path: href }, '*');
    }
  }, true);
})();
</script>`;

/**
 * Founder AI Landing Studio V2 — Xây mới hoàn toàn, sạch đẹp, 100% cho người low-tech:
 * - /landing/new: Kể 1 câu → AI tự nhận diện ngành, tự tạo ảnh thật, tự dựng trọn bộ 4 trang liên kết.
 * - /landing/:id: 80% màn hình xem trước thật, bấm sửa chữ/ảnh trực tiếp, đổi phong cách ngành 1 giây,
 *   chuyển qua lại các trang con mượt như web thật, 1 nút Lưu & Xuất bản lưu cả bộ trang.
 */
export default function LandingStudioV2Page() {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = !id || id === 'new';
  const editingId = isNew ? null : Number(id);

  const [loadingPage, setLoadingPage] = useState(!isNew);
  const [industries, setIndustries] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [genStep, setGenStep] = useState(0);
  const [genError, setGenError] = useState('');

  // Dữ liệu Website V2 + Tên miền riêng + Biểu mẫu hệ thống (tương thích 100% SettingsModal)
  const [form, setForm] = useState(() => ({
    slug: '',
    title: '',
    htmlContent: '',
    isPublished: true,
    domainType: 'system',
    customDomainHostname: null,
    customDomainIsApex: false,
    customDomainStatus: null,
    leadFormConfig: defaultLeadFormConfig(),
    leadFormPersistedMeta: snapshotLeadFormPersistedMeta(defaultLeadFormConfig()),
    leadFormFieldErrors: {},
    pageEnhancements: {},
    linkedForms: [],
    linkedFormsPending: [],
    formDrafts: [],
  }));

  const title = form.title;
  const slug = form.slug;
  const homeHtml = form.htmlContent;
  const setTitle = useCallback((v) => setForm((p) => ({ ...p, title: typeof v === 'function' ? v(p.title) : v })), []);
  const setSlug = useCallback((v) => setForm((p) => ({ ...p, slug: typeof v === 'function' ? v(p.slug) : v })), []);
  const setHomeHtml = useCallback((v) => setForm((p) => ({ ...p, htmlContent: typeof v === 'function' ? v(p.htmlContent) : v })), []);

  const [industry, setIndustry] = useState('ecommerce_retail');
  const [industryLabel, setIndustryLabel] = useState('Bán lẻ & Sản phẩm');
  const [pageData, setPageData] = useState(null);
  const [images, setImages] = useState({});
  const [subpages, setSubpages] = useState([]); // [{ id?, path, title, htmlContent }]
  const [activePath, setActivePath] = useState('/'); // '/' | 'lieu-trinh' | 'gioi-thieu' | 'cam-on'

  // UI Studio state
  const [viewport, setViewport] = useState('desktop'); // 'desktop' | 'mobile'
  const [saving, setSaving] = useState(false);
  const [aiEditInput, setAiEditInput] = useState('');
  const [aiUpdating, setAiUpdating] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null); // { src, slot }
  const [regenImgLoading, setRegenImgLoading] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sectionPickerOpen, setSectionPickerOpen] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [showFormPicker, setShowFormPicker] = useState(false);
  const [systemForms, setSystemForms] = useState([]);
  const [loadingForms, setLoadingForms] = useState(false);

  const iframeRef = useRef(null);
  const previewHostRef = useRef(null);
  const fileUploadRef = useRef(null);
  const [hostWidth, setHostWidth] = useState(0);

  // Tải danh sách 8 ngành nghề chuẩn
  useEffect(() => {
    api
      .get('/admin/landing-pages/v2/industries')
      .then(({ data }) => {
        if (Array.isArray(data?.data)) setIndustries(data.data);
      })
      .catch(() => {});
  }, []);

  // Tải trang đã lưu khi mở /landing/:id
  useEffect(() => {
    if (!editingId) {
      setLoadingPage(false);
      return;
    }
    let cancelled = false;
    setLoadingPage(true);
    Promise.all([
      fetchLandingPageAdminById(editingId),
      listLandingSubpages(editingId).catch(() => []),
    ])
      .then(([page, subs]) => {
        if (cancelled) return;
        const enh = page.pageEnhancements || {};
        setForm({
          slug: page.slug || '',
          title: page.title || '',
          htmlContent: page.htmlContent || '',
          isPublished: page.isPublished !== false,
          domainType: page.domainType === 'custom' ? 'custom' : 'system',
          customDomainHostname: page.customDomainHostname || null,
          customDomainIsApex: Boolean(page.customDomainIsApex),
          customDomainStatus: page.customDomainStatus || null,
          leadFormConfig: normalizeLeadFormConfig(page.leadFormConfig),
          leadFormPersistedMeta: snapshotLeadFormPersistedMeta(page.leadFormConfig),
          leadFormFieldErrors: {},
          pageEnhancements: enh,
          ...pickLinkedFormFields(page),
          linkedFormsPending: [],
          formDrafts: [],
        });
        setSubpages(Array.isArray(subs) ? subs : []);
        if (enh?.v2Meta?.pageData) setPageData(enh.v2Meta.pageData);
        if (enh?.v2Meta?.images) setImages(enh.v2Meta.images);
        if (enh?.v2Meta?.industry) setIndustry(enh.v2Meta.industry);
        if (enh?.v2Meta?.industryLabel) setIndustryLabel(enh.v2Meta.industryLabel);
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('Không tìm thấy trang này');
          navigate('/landing', { replace: true });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPage(false);
      });
    return () => {
      cancelled = true;
    };
  }, [editingId, navigate]);

  // Đo độ rộng khung preview để auto-scale mượt
  useEffect(() => {
    const el = previewHostRef.current;
    if (!el) return undefined;
    const measure = () => setHostWidth(el.clientWidth || 0);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const obs = new ResizeObserver(() => measure());
    obs.observe(el);
    return () => obs.disconnect();
  }, [homeHtml]);

  const activeHtml = useMemo(() => {
    if (activePath === '/') return homeHtml;
    const found = subpages.find((p) => `/${p.path}` === activePath || p.path === activePath);
    return found?.htmlContent || homeHtml;
  }, [activePath, homeHtml, subpages]);

  const activeSections = useMemo(() => listHtmlSections(activeHtml), [activeHtml]);

  const updateActiveHtml = useCallback(
    (nextHtml) => {
      if (activePath === '/') {
        setHomeHtml(nextHtml);
      } else {
        setSubpages((prev) =>
          prev.map((sp) =>
            `/${sp.path}` === activePath || sp.path === activePath ? { ...sp, htmlContent: nextHtml } : sp
          )
        );
      }
    },
    [activePath, setHomeHtml]
  );

  // Mở danh sách Biểu mẫu có sẵn trong hệ thống để chèn thẳng vào trang đang xem
  const handleToggleFormPicker = async () => {
    const next = !showFormPicker;
    setShowFormPicker(next);
    if (!next || systemForms.length > 0) return;
    setLoadingForms(true);
    try {
      const { data } = await api.get('/forms', { params: { limit: 30 } });
      const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.forms) ? data.forms : [];
      setSystemForms(rows);
    } catch {
      toast.error('Không tải được danh sách Biểu mẫu của hệ thống');
    } finally {
      setLoadingForms(false);
    }
  };

  const handleInsertSystemForm = (sysForm) => {
    if (!sysForm?.id) return;
    const publicKey = sysForm.publicKey || sysForm.public_key || '';
    const embedTitle = sysForm.title || 'Biểu mẫu đăng ký';
    const embedSection = `\n<section id="dang-ky" class="section" data-founderai-form-embed="${sysForm.id}">
  <div class="wrap">
    <div class="lead-box">
      <span class="badge">Biểu mẫu đăng ký</span>
      <h2 style="font-size:28px;margin:12px 0 8px;">${embedTitle}</h2>
      <div data-founderai-form-slot="existing" data-form-id="${sysForm.id}" data-form-key="${publicKey}" style="margin-top:18px;padding:24px;border-radius:16px;border:1px dashed var(--accent);background:var(--accent-soft);color:var(--ink);font-size:14px;font-weight:600;">
        Biểu mẫu "${embedTitle}" đã được gắn tại đây — hiển thị đầy đủ ngay khi lưu &amp; xuất bản trang.
      </div>
    </div>
  </div>
</section>\n`;

    const current = activeHtml || '';
    const nextHtml = /<footer\b/i.test(current)
      ? current.replace(/<footer\b/i, `${embedSection}<footer`)
      : /<\/body>/i.test(current)
        ? current.replace(/<\/body>/i, `${embedSection}</body>`)
        : `${current}${embedSection}`;

    updateActiveHtml(nextHtml);
    setForm((prev) => {
      const existingPending = Array.isArray(prev.linkedFormsPending) ? prev.linkedFormsPending : [];
      if (existingPending.some((f) => Number(f.id) === Number(sysForm.id))) return prev;
      return {
        ...prev,
        linkedFormsPending: [...existingPending, { id: sysForm.id, title: embedTitle, publicKey }],
      };
    });
    setShowFormPicker(false);
    toast.success(`Đã chèn biểu mẫu "${embedTitle}" vào trang!`);
  };

  // Lắng nghe sửa chữ, bấm ảnh, và bấm link chuyển trang con trong iframe
  useEffect(() => {
    const onMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const d = event.data;
      if (!d) return;
      if (d.type === 'fai-v2:text-edit') {
        const { oldText, newText } = d;
        if (oldText && newText && oldText !== newText && activeHtml.includes(oldText)) {
          updateActiveHtml(activeHtml.replace(oldText, newText));
          toast.success('Đã cập nhật chữ trực tiếp!');
        }
      } else if (d.type === 'fai-v2:img-select') {
        setSelectedImage({ src: d.src, slot: d.slot || 'hero' });
      } else if (d.type === 'fai-v2:navigate' && d.path) {
        const target = String(d.path).trim();
        if (target === '/' || subpages.some((sp) => `/${sp.path}` === target)) {
          setActivePath(target);
          setSelectedImage(null);
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [activeHtml, subpages, updateActiveHtml]);

  const effectiveSrcDoc = useMemo(() => {
    if (!activeHtml) return '';
    if (/<\/body>/i.test(activeHtml)) {
      return activeHtml.replace(/<\/body>/i, `${V2_PREVIEW_BRIDGE}</body>`);
    }
    return `${activeHtml}${V2_PREVIEW_BRIDGE}`;
  }, [activeHtml]);

  // Bước tạo mới trọn bộ 4 trang với AI Creative Director
  const handleGenerateSite = async (briefText) => {
    setGenerating(true);
    setGenError('');
    setGenStep(0);
    const timers = [
      setTimeout(() => setGenStep(1), 1600),
      setTimeout(() => setGenStep(2), 4000),
      setTimeout(() => setGenStep(3), 7800),
      setTimeout(() => setGenStep(4), 12000),
    ];
    try {
      const { data } = await api.post('/admin/landing-pages/v2/generate', { brief: briefText });
      const res = data?.data;
      if (!res?.htmlContent) throw new Error('Không nhận được kết quả từ AI');
      setTitle(res.title || '');
      setSlug(res.slugSuggestion || '');
      setIndustry(res.industry || 'ecommerce_retail');
      setIndustryLabel(res.industryLabel || '');
      setPageData(res.pageData || null);
      setImages(res.images || {});
      setHomeHtml(res.htmlContent || '');
      setSubpages(Array.isArray(res.subpages) ? res.subpages : []);
      setActivePath('/');
      toast.success(`Đã thiết kế xong trọn bộ ${1 + (res.subpages?.length || 0)} trang chuẩn ngành ${res.industryLabel}!`);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể tạo trang bằng AI lúc này. Bạn có thể thử lại hoặc chuyển sang Tự tạo thủ công.';
      setGenError(msg);
      toast.error(msg);
    } finally {
      timers.forEach(clearTimeout);
      setGenerating(false);
    }
  };

  // Đổi phong cách ngành trong 1 giây cho cả Trang chủ + mọi trang con
  const handleSwitchIndustry = async (nextIndustryKey) => {
    if (!pageData) {
      toast('Đổi phong cách ngành hoạt động trên các trang tạo bằng Studio V2.', { icon: '💡' });
      return;
    }
    try {
      const { data } = await api.post('/admin/landing-pages/v2/rerender', {
        industry: nextIndustryKey,
        pageData,
        images,
      });
      const res = data?.data;
      if (!res?.htmlContent) return;
      setIndustry(res.industry);
      setIndustryLabel(res.industryLabel);
      setHomeHtml(res.htmlContent);
      setSubpages((prev) =>
        (res.subpages || []).map((nextSp, idx) => ({
          ...(prev[idx]?.id ? { id: prev[idx].id } : {}),
          ...nextSp,
        }))
      );
      setActivePath('/');
      toast.success(`Đã đổi sang phong cách "${res.industryLabel}" cho toàn bộ Website!`);
    } catch {
      toast.error('Không thể đổi phong cách lúc này');
    }
  };

  // Chỉnh nhanh với AI giữ nguyên khung đẹp
  const handleAiQuickEdit = async (e) => {
    e.preventDefault();
    if (!aiEditInput.trim() || aiUpdating) return;
    setAiUpdating(true);
    try {
      const { data } = await api.post('/admin/landing-pages/v2/generate', {
        brief: aiEditInput.trim(),
        industry,
        existingPageData: pageData,
        existingImages: images,
      });
      const res = data?.data;
      if (res?.htmlContent) {
        setPageData(res.pageData || pageData);
        setHomeHtml(res.htmlContent);
        setSubpages((prev) =>
          (res.subpages || []).map((nextSp, idx) => ({
            ...(prev[idx]?.id ? { id: prev[idx].id } : {}),
            ...nextSp,
          }))
        );
        setAiEditInput('');
        toast.success('AI đã cập nhật nội dung đồng bộ cho cả Website!');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Không thể cập nhật lúc này');
    } finally {
      setAiUpdating(false);
    }
  };

  // Tạo lại ảnh bằng AI cho ảnh đang chọn
  const handleRegenerateSelectedImage = async () => {
    if (!selectedImage || regenImgLoading) return;
    setRegenImgLoading(true);
    try {
      const prompt =
        selectedImage.slot === 'story'
          ? pageData?.storyImagePrompt || title
          : pageData?.heroImagePrompt || title;
      const { data } = await api.post('/admin/landing-pages/v2/regenerate-image', {
        prompt,
        industry,
        slot: selectedImage.slot,
      });
      const newUrl = data?.data?.url;
      if (!newUrl) throw new Error('Không tạo được ảnh');
      replaceImageAcrossSite(selectedImage.src, newUrl, selectedImage.slot);
      toast.success('Đã thay ảnh mới do AI tạo!');
    } catch {
      toast.error('Không thể tạo ảnh mới lúc này');
    } finally {
      setRegenImgLoading(false);
    }
  };

  const replaceImageAcrossSite = (oldSrc, newUrl, slot) => {
    if (oldSrc && homeHtml.includes(oldSrc)) {
      setHomeHtml((prev) => prev.split(oldSrc).join(newUrl));
    }
    setSubpages((prev) =>
      prev.map((sp) =>
        oldSrc && sp.htmlContent?.includes(oldSrc)
          ? { ...sp, htmlContent: sp.htmlContent.split(oldSrc).join(newUrl) }
          : sp
      )
    );
    setImages((prev) => ({ ...prev, [slot]: newUrl }));
    setSelectedImage((prev) => (prev ? { ...prev, src: newUrl } : null));
  };

  const handleUploadImageFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !selectedImage) return;
    setRegenImgLoading(true);
    try {
      const fd = new FormData();
      fd.append('files', file);
      const { data } = await api.post('/admin/landing-pages/assets', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = data?.data?.[0]?.url || data?.assets?.[0]?.url || data?.url || '';
      if (!url) throw new Error('Không lấy được URL ảnh');
      replaceImageAcrossSite(selectedImage.src, url, selectedImage.slot);
      toast.success('Đã tải ảnh của bạn lên trang!');
    } catch {
      toast.error('Tải ảnh thất bại');
    } finally {
      setRegenImgLoading(false);
      if (fileUploadRef.current) fileUploadRef.current.value = '';
    }
  };

  // Lưu & Xuất bản đồng bộ cả Trang chủ + Tên miền + Biểu mẫu hệ thống + toàn bộ trang con
  const handleSaveAll = async () => {
    if (!title.trim()) {
      toast.error('Hãy nhập tên cho Website của bạn');
      return;
    }
    const { config: preparedLeadForm, errors: formErrors } = prepareLeadFormConfigForSave(
      form.leadFormConfig,
      form.leadFormPersistedMeta
    );
    if (formErrors?.length) {
      toast.error(formErrors[0].message);
      return;
    }
    setSaving(true);
    try {
      const pageEnhancements = {
        ...(form.pageEnhancements || {}),
        v2Meta: {
          industry,
          industryLabel,
          pageData,
          images,
        },
      };

      let savedSiteId = editingId;
      let savedSlug = slug;

      if (savedSiteId) {
        const updated = await updateLandingPageAdmin(savedSiteId, {
          slug: slug.trim() || null,
          title: title.trim(),
          htmlContent: homeHtml,
          isPublished: form.isPublished,
          leadFormConfig: preparedLeadForm,
          pageEnhancements,
          ...buildLinkedFormsPayload(form.linkedFormsPending),
        });
        savedSlug = updated?.slug || slug;
      } else {
        let created;
        try {
          created = await createLandingPageAdmin({
            slug: slug.trim() || null,
            title: title.trim(),
            htmlContent: homeHtml,
            isPublished: form.isPublished,
            domainType: form.domainType,
            customDomainHostname: form.customDomainHostname,
            customDomainIsApex: form.customDomainIsApex,
            leadFormConfig: preparedLeadForm,
            pageEnhancements,
            ...buildLinkedFormsPayload(form.linkedFormsPending),
          });
        } catch (createErr) {
          if (createErr?.response?.status === 409) {
            const suffix = Math.random().toString(36).slice(2, 6);
            const fallbackSlug = `${(slug.trim() || slugifyManualTitle(title)).slice(0, 42)}-${suffix}`;
            created = await createLandingPageAdmin({
              slug: fallbackSlug,
              title: title.trim(),
              htmlContent: homeHtml,
              isPublished: form.isPublished,
              domainType: form.domainType,
              customDomainHostname: form.customDomainHostname,
              customDomainIsApex: form.customDomainIsApex,
              leadFormConfig: preparedLeadForm,
              pageEnhancements,
              ...buildLinkedFormsPayload(form.linkedFormsPending),
            });
          } else {
            throw createErr;
          }
        }
        savedSiteId = created?.id || created?.data?.id;
        savedSlug = created?.slug || created?.data?.slug || slug;
      }

      if (savedSiteId && subpages.length > 0) {
        const persistedSubs = [];
        for (const sp of subpages) {
          if (sp.id) {
            const up = await updateLandingSubpage(savedSiteId, sp.id, {
              title: sp.title,
              path: sp.path,
              htmlContent: sp.htmlContent,
              isPublished: true,
            }).catch(() => sp);
            persistedSubs.push(up);
          } else {
            const cr = await createLandingSubpage(savedSiteId, {
              title: sp.title,
              path: sp.path,
              htmlContent: sp.htmlContent,
              isPublished: true,
            }).catch(() => sp);
            persistedSubs.push(cr);
          }
        }
        setSubpages(persistedSubs);
      }

      setSlug(savedSlug);
      toast.success('Đã lưu & xuất bản trọn bộ Website thành công!');
      if (!editingId && savedSiteId) {
        navigate(`/landing/${savedSiteId}`, { replace: true });
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Không thể lưu trang lúc này');
    } finally {
      setSaving(false);
    }
  };

  if (loadingPage) {
    return (
      <div className="h-full flex items-center justify-center bg-[#FBF8F3] dark:bg-dk-bg text-sm text-[#66625B] dark:text-dk-text2">
        Đang tải Website của bạn...
      </div>
    );
  }

  const handleCreateManual = (site) => {
    if (!site?.htmlContent) return;
    setIndustry(site.industry || 'ecommerce_retail');
    setIndustryLabel(site.industryLabel || '');
    setTitle(site.title || 'Website mới');
    setSlug(site.slugSuggestion || '');
    setPageData(site.pageData || null);
    setImages(site.images || null);
    setHomeHtml(site.htmlContent || '');
    setSubpages(Array.isArray(site.subpages) ? site.subpages : []);
    setActivePath('/');
    toast.success('Đã mở khung Website thủ công — bấm vào chữ/ảnh để sửa hoặc bấm "+ Thêm khối"!');
  };

  const updateActivePageHtml = (updater) => {
    if (activePath === '/') {
      setHomeHtml((prev) => updater(prev));
    } else {
      const targetPath = activePath.replace(/^\/+/, '');
      setSubpages((prev) =>
        prev.map((sp) => (sp.path === targetPath ? { ...sp, htmlContent: updater(sp.htmlContent || '') } : sp))
      );
    }
  };

  const handleAddManualSubpage = () => {
    const name = window.prompt('Nhập tên trang con muốn thêm (VD: Bảng giá, Quy trình, Liên hệ):');
    if (!name || !name.trim()) return;
    const cleanTitle = name.trim().slice(0, 80);
    const cleanPath = slugifyManualTitle(cleanTitle);
    if (subpages.some((sp) => sp.path === cleanPath)) {
      toast.error(`Trang "/${cleanPath}" đã tồn tại`);
      return;
    }
    const baseTemplate = homeHtml || '';
    const heroHtml = MANUAL_SECTION_LIBRARY[0].buildHtml(cleanTitle);
    let newPageHtml = baseTemplate;
    try {
      const doc = new DOMParser().parseFromString(baseTemplate, 'text/html');
      const main = doc.querySelector('main');
      if (main) {
        main.innerHTML = heroHtml;
        const titleEl = doc.querySelector('title');
        if (titleEl) titleEl.textContent = `${cleanTitle} — ${title || 'Website'}`;
        newPageHtml = `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
      }
    } catch {
      // fallback giữ nguyên baseTemplate
    }
    setSubpages((prev) => [...prev, { path: cleanPath, title: cleanTitle, htmlContent: newPageHtml }]);
    setActivePath(`/${cleanPath}`);
    toast.success(`Đã thêm trang "${cleanTitle}" — bạn có thể thêm khối hoặc sửa trực tiếp!`);
  };

  // Khi tạo mới chưa có nội dung → Hiện màn hình 2 chế độ (Thủ công | AI)
  if (!homeHtml) {
    return (
      <LandingCreateV2View
        onGenerate={handleGenerateSite}
        onCreateManual={handleCreateManual}
        onBack={() => navigate('/landing')}
        errorMessage={genError}
        generating={generating}
        activeStep={genStep}
      />
    );
  }

  const deviceW = viewport === 'mobile' ? 390 : 1280;
  const availableW = Math.max(280, hostWidth - 24);
  const scale = hostWidth > 0 ? Math.min(1, availableW / deviceW) : 1;

  return (
    <div className="flex flex-col h-[calc(100dvh-56px)] min-h-0 bg-[#F5F1EA] dark:bg-dk-bg">
      {/* 1 THANH TOPBAR DUY NHẤT, SIÊU GỌN */}
      <header className="h-14 px-2.5 sm:px-4 bg-white dark:bg-dk-surface border-b border-[#ECE6DC] dark:border-dk-border flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 max-w-md">
          <button
            type="button"
            onClick={() => navigate('/landing')}
            className="p-2 rounded-full text-[#66625B] dark:text-dk-text2 hover:bg-[#F3EFE8] dark:hover:bg-dk-raised hover:text-[#2C2825] dark:hover:text-dk-text transition-colors shrink-0"
            title="Quay về danh sách trang"
            aria-label="Quay về danh sách trang"
          >
            <HiOutlineChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setMobileToolsOpen(true)}
            className="lg:hidden inline-flex items-center gap-1 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised px-2.5 py-1.5 text-xs font-semibold text-[#2C2825] dark:text-dk-text shrink-0"
            aria-label="Mở bảng chỉnh sửa"
          >
            <HiOutlineMenuAlt2 className="w-4 h-4 text-[#E85A1B]" />
            <span className="hidden xs:inline">Sửa</span>
          </button>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Tên Website của bạn..."
            className="min-w-0 flex-1 rounded-full border border-[#E5DDD0] bg-[#FBF8F3] focus:bg-white px-3 py-1.5 text-xs sm:text-sm font-bold text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-inset dark:focus:bg-dk-surface dark:text-dk-text"
          />
          {industryLabel && (
            <span className="hidden xl:inline-flex items-center rounded-full bg-[#FFF4EE] dark:bg-orange-950/40 border border-[#F5CBB6] dark:border-orange-800/60 px-2.5 py-0.5 text-[11px] font-bold text-[#B84312] dark:text-orange-300 shrink-0">
              {industryLabel}
            </span>
          )}
        </div>

        {/* Chuyển Máy tính / Điện thoại */}
        <div className="hidden sm:inline-flex items-center gap-0.5 p-1 rounded-full bg-[#F3EFE8] dark:bg-dk-raised border border-[#ECE6DC] dark:border-dk-border">
          <button
            type="button"
            onClick={() => setViewport('desktop')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
              viewport === 'desktop'
                ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 shadow-2xs'
                : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
            }`}
          >
            <HiOutlineDesktopComputer className="w-3.5 h-3.5" />
            <span>Máy tính</span>
          </button>
          <button
            type="button"
            onClick={() => setViewport('mobile')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
              viewport === 'mobile'
                ? 'bg-white dark:bg-dk-surface text-[#E85A1B] dark:text-orange-400 shadow-2xs'
                : 'text-[#57514A] dark:text-dk-text2 hover:text-[#2C2825] dark:hover:text-dk-text'
            }`}
          >
            <HiOutlineDeviceMobile className="w-3.5 h-3.5" />
            <span>Điện thoại</span>
          </button>
        </div>

        {/* Phải: Cài đặt & Xuất bản */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] bg-[#FBF8F3] hover:bg-[#F3EFE8] px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-[#2C2825] dark:border-dk-border dark:bg-dk-raised dark:hover:bg-dk-strong dark:text-dk-text transition-colors"
            title="Tên miền & Biểu mẫu"
            aria-label="Tên miền & Biểu mẫu"
          >
            <HiOutlineCog className="w-4 h-4" />
            <span className="hidden md:inline">Tên miền &amp; Biểu mẫu</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm disabled:opacity-60 transition-colors"
          >
            {saving ? <HiOutlineRefresh className="w-4 h-4 animate-spin" /> : <HiOutlineCheck className="w-4 h-4" />}
            <span className="hidden sm:inline">{saving ? 'Đang lưu...' : 'Lưu & Xuất bản'}</span>
            <span className="sm:hidden">{saving ? 'Lưu...' : 'Lưu'}</span>
          </button>
        </div>
      </header>

      {/* KHÔNG GIAN LÀM VIỆC 2 VÙNG THOÁNG: TRÁI 268PX (DRAWER TRÊN MOBILE) + PHẢI XEM TRƯỚC THẬT */}
      <div className="flex-1 min-h-0 flex relative">
        {mobileToolsOpen && (
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-30 lg:hidden"
            onClick={() => setMobileToolsOpen(false)}
            aria-hidden="true"
          />
        )}
        {/* Cột trái gọn gàng — trượt ra dạng drawer trên mobile, cố định trên desktop */}
        <aside
          className={`${
            mobileToolsOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } fixed lg:static inset-y-0 left-0 z-40 lg:z-auto w-[280px] max-w-[85vw] lg:w-[268px] shrink-0 bg-white dark:bg-dk-surface border-r border-[#ECE6DC] dark:border-dk-border flex flex-col min-h-0 transition-transform duration-200 shadow-2xl lg:shadow-none`}
        >
          <div className="lg:hidden flex items-center justify-between px-3.5 py-2.5 border-b border-[#ECE6DC] dark:border-dk-border">
            <span className="text-xs font-bold text-[#2C2825] dark:text-dk-text">Bảng chỉnh sửa Website</span>
            <button
              type="button"
              onClick={() => setMobileToolsOpen(false)}
              className="p-1.5 rounded-full text-[#66625B] dark:text-dk-text2 hover:bg-[#F3EFE8] dark:hover:bg-dk-raised"
              aria-label="Đóng bảng chỉnh sửa"
            >
              <HiOutlineX className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
            {/* 1. Các trang liên kết trong Website */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
                  Các trang ({1 + subpages.length})
                </p>
                <button
                  type="button"
                  onClick={handleAddManualSubpage}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#E85A1B] dark:text-orange-400 hover:underline"
                >
                  <HiOutlinePlus className="w-3.5 h-3.5" />
                  <span>Thêm trang</span>
                </button>
              </div>
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setActivePath('/');
                    setSelectedImage(null);
                    setMobileToolsOpen(false);
                  }}
                  className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                    activePath === '/'
                      ? 'bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60'
                      : 'text-[#57514A] dark:text-dk-text2 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised border border-transparent'
                  }`}
                >
                  <HiOutlineHome className="w-4 h-4 shrink-0" />
                  <span className="truncate flex-1">Trang chủ</span>
                  <span className="text-[10px] font-mono opacity-60">/</span>
                </button>
                {subpages.map((sp) => {
                  const fullPath = `/${sp.path}`;
                  const active = activePath === fullPath;
                  return (
                    <button
                      key={sp.path}
                      type="button"
                      onClick={() => {
                        setActivePath(fullPath);
                        setSelectedImage(null);
                        setMobileToolsOpen(false);
                      }}
                      className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300 border border-[#F5CBB6] dark:border-orange-800/60'
                          : 'text-[#57514A] dark:text-dk-text2 hover:bg-[#FBF8F3] dark:hover:bg-dk-raised border border-transparent'
                      }`}
                    >
                      <HiOutlineDocumentText className="w-4 h-4 shrink-0" />
                      <span className="truncate flex-1">{sp.title}</span>
                      <span className="text-[10px] font-mono opacity-60 truncate max-w-[70px]">{fullPath}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 1.5. Bộ lắp ráp khối thủ công trên trang đang xem */}
            <div className="space-y-2 pt-3 border-t border-[#F0EAE0] dark:border-dk-border">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
                  Các khối trên trang ({activeSections.length})
                </p>
                <button
                  type="button"
                  onClick={() => setSectionPickerOpen((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#E85A1B] dark:text-orange-400 hover:underline"
                >
                  <HiOutlinePlus className="w-3.5 h-3.5" />
                  <span>Thêm khối</span>
                </button>
              </div>

              {sectionPickerOpen && (
                <div className="rounded-2xl border border-[#F5CBB6] bg-[#FFF9F5] dark:bg-dk-raised dark:border-dk-border p-2 space-y-1">
                  <div className="flex items-center justify-between px-1.5 pb-1">
                    <span className="text-[11px] font-bold text-[#2C2825] dark:text-dk-text">Chọn khối để chèn</span>
                    <button
                      type="button"
                      onClick={() => setSectionPickerOpen(false)}
                      className="text-[#8A8177] dark:text-dk-muted hover:text-[#2C2825] dark:hover:text-dk-text"
                    >
                      <HiOutlineX className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {MANUAL_SECTION_LIBRARY.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => {
                        updateActivePageHtml((prev) => appendHtmlSection(prev, sec.buildHtml(title || 'Thương hiệu của bạn')));
                        setSectionPickerOpen(false);
                        toast.success(`Đã thêm "${sec.name}" vào trang!`);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl bg-white dark:bg-dk-surface border border-[#ECE6DC] dark:border-dk-border hover:border-[#E85A1B] transition-colors"
                    >
                      <p className="text-xs font-semibold text-[#2C2825] dark:text-dk-text">{sec.name}</p>
                      <p className="text-[10px] text-[#7D756D] dark:text-dk-text2 line-clamp-1">{sec.desc}</p>
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                {activeSections.map((sec, idx) => (
                  <div
                    key={`${sec.index}-${sec.label}`}
                    className="flex items-center justify-between gap-1 rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/70 dark:bg-dk-raised px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium text-[#2C2825] dark:text-dk-text flex-1">
                      {idx + 1}. {sec.label}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => updateActivePageHtml((prev) => moveHtmlSection(prev, idx, -1))}
                        title="Đưa lên"
                        className="p-1 rounded text-[#7D756D] dark:text-dk-text2 hover:text-[#E85A1B] disabled:opacity-30"
                      >
                        <HiOutlineArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === activeSections.length - 1}
                        onClick={() => updateActivePageHtml((prev) => moveHtmlSection(prev, idx, 1))}
                        title="Đưa xuống"
                        className="p-1 rounded text-[#7D756D] dark:text-dk-text2 hover:text-[#E85A1B] disabled:opacity-30"
                      >
                        <HiOutlineArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateActivePageHtml((prev) => duplicateHtmlSection(prev, idx));
                          toast.success('Đã nhân bản khối');
                        }}
                        title="Nhân bản khối"
                        className="p-1 rounded text-[#7D756D] dark:text-dk-text2 hover:text-[#E85A1B]"
                      >
                        <HiOutlineDuplicate className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={activeSections.length <= 1}
                        onClick={() => {
                          updateActivePageHtml((prev) => removeHtmlSection(prev, idx));
                          toast.success('Đã xoá khối');
                        }}
                        title="Xoá khối"
                        className="p-1 rounded text-[#7D756D] dark:text-dk-text2 hover:text-rose-600 disabled:opacity-30"
                      >
                        <HiOutlineTrash className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 1b. Chèn Biểu mẫu có sẵn từ hệ thống */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleToggleFormPicker}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#F5CBB6] dark:border-orange-800/60 bg-[#FFF4EE] dark:bg-orange-950/40 hover:bg-[#FFE6D9] dark:hover:bg-orange-950/70 px-3 py-2 text-xs font-bold text-[#B84312] dark:text-orange-300 transition-colors"
              >
                <HiOutlineClipboardList className="w-4 h-4" />
                <span>Chèn biểu mẫu có sẵn</span>
              </button>
              {showFormPicker && (
                <div className="rounded-2xl border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset p-2.5 space-y-1.5">
                  {loadingForms ? (
                    <p className="text-[11px] text-[#8A8177] dark:text-dk-muted text-center py-2">Đang tải biểu mẫu...</p>
                  ) : systemForms.length === 0 ? (
                    <p className="text-[11px] text-[#8A8177] dark:text-dk-muted text-center py-2">
                      Bạn chưa tạo biểu mẫu nào. Hãy tạo trong mục <strong>Biểu mẫu</strong> trước nhé!
                    </p>
                  ) : (
                    systemForms.map((sf) => (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => handleInsertSystemForm(sf)}
                        className="w-full text-left rounded-xl border border-[#ECE6DC] dark:border-dk-border bg-white dark:bg-dk-surface hover:border-[#E85A1B] px-2.5 py-2 text-xs font-semibold text-[#2C2825] dark:text-dk-text transition-colors flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{sf.title || `Biểu mẫu #${sf.id}`}</span>
                        <span className="text-[10px] font-bold text-[#E85A1B] dark:text-orange-400 shrink-0">+ Chèn</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* 2. Đổi phong cách ngành trong 1 giây */}
            {industries.length > 0 && pageData && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A8177] dark:text-dk-muted">
                  Đổi phong cách ngành (1 giây)
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {industries.map((ind) => {
                    const active = industry === ind.key;
                    return (
                      <button
                        key={ind.key}
                        type="button"
                        onClick={() => handleSwitchIndustry(ind.key)}
                        className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#E85A1B] bg-[#FFF4EE] dark:bg-orange-950/40 text-[#B84312] dark:text-orange-300'
                            : 'border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3]/60 dark:bg-dk-raised text-[#57514A] dark:text-dk-text2 hover:border-[#F5CBB6]'
                        }`}
                      >
                        <span className="flex items-center -space-x-1 shrink-0">
                          {(ind.swatches || []).map((hex) => (
                            <span
                              key={hex}
                              className="h-3.5 w-3.5 rounded-full border border-white dark:border-dk-surface shadow-2xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </span>
                        <span className="truncate">{ind.shortLabel || ind.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 3. Ô nhắn nhanh sửa bằng AI */}
          <form
            onSubmit={handleAiQuickEdit}
            className="p-3 border-t border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-inset space-y-2"
          >
            <label className="block text-[11px] font-bold text-[#2C2825] dark:text-dk-text">
              Muốn AI sửa gì thêm cứ nói
            </label>
            <textarea
              rows={2}
              value={aiEditInput}
              onChange={(e) => setAiEditInput(e.target.value)}
              placeholder="VD: Đổi giá còn 790k, thêm địa chỉ 123 Nguyễn Huệ..."
              className="w-full rounded-xl border border-[#E5DDD0] bg-white px-3 py-2 text-xs text-[#2C2825] focus:border-[#E85A1B] focus:outline-none dark:border-dk-border dark:bg-dk-surface dark:text-dk-text resize-none"
            />
            <button
              type="submit"
              disabled={!aiEditInput.trim() || aiUpdating}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] py-2 text-xs font-semibold text-white disabled:opacity-50 transition-colors"
            >
              <HiOutlineSparkles className="w-3.5 h-3.5" />
              <span>{aiUpdating ? 'AI đang cập nhật...' : 'Cập nhật với AI'}</span>
            </button>
          </form>
        </aside>

        {/* Vùng xem trước 80% — thoáng, rõ, bấm trực tiếp sửa chữ & đổi ảnh */}
        <main
          ref={previewHostRef}
          className="flex-1 min-w-0 overflow-auto p-3 sm:p-4 flex flex-col items-center gap-3"
        >
          {/* Thanh nổi đổi ảnh CHỈ hiện khi người dùng bấm vào 1 tấm ảnh trên trang */}
          {selectedImage && (
            <div className="w-full max-w-2xl rounded-2xl border border-[#F5CBB6] dark:border-orange-800/60 bg-white dark:bg-dk-surface px-4 py-2.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2C2825] dark:text-dk-text">
                <HiOutlinePhotograph className="w-4 h-4 text-[#E85A1B]" />
                <span>Đang chọn ảnh trên trang</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileUploadRef}
                  type="file"
                  accept="image/*"
                  onChange={handleUploadImageFile}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={regenImgLoading}
                  onClick={handleRegenerateSelectedImage}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#E85A1B] hover:bg-[#D14C12] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  <HiOutlineSparkles className="w-3.5 h-3.5" />
                  <span>{regenImgLoading ? 'Đang tạo ảnh...' : 'Tạo ảnh AI khác'}</span>
                </button>
                <button
                  type="button"
                  disabled={regenImgLoading}
                  onClick={() => fileUploadRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#ECE6DC] dark:border-dk-border bg-[#FBF8F3] dark:bg-dk-raised hover:border-[#E85A1B] px-3 py-1.5 text-xs font-semibold text-[#2C2825] dark:text-dk-text"
                >
                  <HiOutlineUpload className="w-3.5 h-3.5" />
                  <span>Tải ảnh từ máy</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="p-1 rounded-full text-[#8A8177] dark:text-dk-muted hover:bg-[#F3EFE8] dark:hover:bg-dk-raised"
                >
                  <HiOutlineX className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Khung xem trang web thật */}
          <div
            className="bg-white rounded-2xl border border-[#E5DDD0] dark:border-dk-border shadow-md overflow-hidden shrink-0"
            style={{
              width: `${Math.round(deviceW * scale)}px`,
              height: viewport === 'mobile' ? '760px' : 'calc(100dvh - 104px)',
            }}
          >
            <iframe
              ref={iframeRef}
              title="Website Preview V2"
              sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox"
              srcDoc={effectiveSrcDoc}
              className="border-0 block bg-white"
              style={{
                width: `${deviceW}px`,
                height: `${Math.round((viewport === 'mobile' ? 760 : 900) / scale)}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
            />
          </div>
        </main>
      </div>

      {/* Modal Cài đặt đầy đủ: Tên miền riêng (DNS/Verify), Biểu mẫu hệ thống, SEO/Pixel/Zalo & Ảnh */}
      <SettingsModal
        open={settingsOpen}
        tab="page"
        onClose={() => setSettingsOpen(false)}
        form={form}
        setForm={setForm}
        editingId={editingId}
      />
    </div>
  );
}
