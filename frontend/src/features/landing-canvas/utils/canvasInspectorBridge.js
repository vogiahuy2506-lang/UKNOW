/**
 * Cầu nối trực quan kiểu Figma / Framer cho iframe preview (an toàn 100% qua postMessage,
 * KHÔNG cần allow-same-origin).
 */

export const INSPECTOR_BRIDGE_SCRIPT = `<script data-founderai-inspector-bridge>
(function(){
  var STYLE = document.createElement('style');
  STYLE.textContent = [
    '[data-fai-hover="1"]{outline:2px dashed #E85A1B !important;outline-offset:2px;cursor:pointer !important;}',
    '[data-fai-selected="1"]{outline:2px solid #E85A1B !important;outline-offset:2px;box-shadow:0 0 0 4px rgba(232,90,27,0.14) !important;}',
    '#fai-tag-badge{position:fixed;z-index:99999;pointer-events:none;background:#E85A1B;color:#fff;font:600 11px/1 system-ui,sans-serif;padding:4px 8px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,0.18);display:none;}'
  ].join('');
  document.head.appendChild(STYLE);

  var badge = document.createElement('div');
  badge.id = 'fai-tag-badge';
  document.body.appendChild(badge);

  var SEL = 'h1,h2,h3,h4,p,a,button,img,section';
  var selectedEl = null;
  var hoveredEl = null;

  function kindLabel(el){
    var t = el.tagName.toLowerCase();
    if(t === 'h1' || t === 'h2' || t === 'h3' || t === 'h4') return 'Tiêu đề';
    if(t === 'p') return 'Đoạn văn';
    if(t === 'a' || t === 'button') return 'Nút bấm / Link';
    if(t === 'img') return 'Hình ảnh';
    if(t === 'section') return 'Khối nội dung';
    return 'Phần tử';
  }

  function findSectionIndex(el){
    var sec = el.closest ? el.closest('section') : null;
    if(!sec) return -1;
    var all = Array.prototype.slice.call(document.querySelectorAll('section'));
    return all.indexOf(sec);
  }

  function readSnapshot(el){
    var cs = window.getComputedStyle(el);
    return {
      faiId: el.dataset.faiEl || '',
      tag: el.tagName.toLowerCase(),
      kind: kindLabel(el),
      text: (el.textContent || '').trim(),
      href: el.getAttribute('href') || '',
      src: el.getAttribute('src') || '',
      color: cs.color || '',
      backgroundColor: cs.backgroundColor || '',
      fontSize: cs.fontSize || '',
      fontWeight: cs.fontWeight || '',
      textAlign: cs.textAlign || '',
      borderRadius: cs.borderRadius || '',
      sectionIndex: findSectionIndex(el)
    };
  }

  var idx = 0;
  document.querySelectorAll(SEL).forEach(function(el){
    el.dataset.faiEl = 'fai-' + (++idx);
  });

  function positionBadge(el){
    if(!el){ badge.style.display = 'none'; return; }
    var r = el.getBoundingClientRect();
    badge.textContent = kindLabel(el);
    badge.style.display = 'block';
    badge.style.top = Math.max(4, r.top - 24) + 'px';
    badge.style.left = Math.max(4, r.left) + 'px';
  }

  document.addEventListener('mouseover', function(e){
    var target = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if(hoveredEl && hoveredEl !== target){ hoveredEl.removeAttribute('data-fai-hover'); }
    hoveredEl = target;
    if(target && target !== selectedEl){
      target.setAttribute('data-fai-hover', '1');
      positionBadge(target);
    } else if(!target){
      badge.style.display = 'none';
    }
  }, true);

  document.addEventListener('click', function(e){
    var target = e.target && e.target.closest ? e.target.closest(SEL) : null;
    if(!target) return;
    e.preventDefault();
    e.stopPropagation();
    if(selectedEl){ selectedEl.removeAttribute('data-fai-selected'); }
    selectedEl = target;
    target.removeAttribute('data-fai-hover');
    target.setAttribute('data-fai-selected', '1');
    positionBadge(target);
    window.parent.postMessage({ type: 'founderai:el-select', element: readSnapshot(target) }, '*');
  }, true);

  document.addEventListener('dblclick', function(e){
    var target = e.target && e.target.closest ? e.target.closest('h1,h2,h3,h4,p,a,button') : null;
    if(!target) return;
    e.preventDefault();
    e.stopPropagation();
    target.setAttribute('contenteditable', 'true');
    target.dataset.faiOrig = (target.textContent || '').trim();
    target.focus();
    target.addEventListener('blur', function onBlur(){
      target.removeEventListener('blur', onBlur);
      target.removeAttribute('contenteditable');
      var oldT = (target.dataset.faiOrig || '').trim();
      var newT = (target.textContent || '').trim();
      if(oldT && newT && oldT !== newT){
        window.parent.postMessage({ type: 'founderai:inline-text-edit', oldText: oldT, newText: newT }, '*');
      }
    });
  }, true);

  window.addEventListener('message', function(e){
    var d = e.data;
    if(!d || d.type !== 'founderai:el-preview-style') return;
    if(!selectedEl) return;
    if(d.patch && d.patch.text !== undefined) selectedEl.textContent = d.patch.text;
    if(d.patch && d.patch.color) selectedEl.style.color = d.patch.color;
    if(d.patch && d.patch.backgroundColor) selectedEl.style.backgroundColor = d.patch.backgroundColor;
    if(d.patch && d.patch.fontSize) selectedEl.style.fontSize = d.patch.fontSize;
    if(d.patch && d.patch.fontWeight) selectedEl.style.fontWeight = d.patch.fontWeight;
    if(d.patch && d.patch.textAlign) selectedEl.style.textAlign = d.patch.textAlign;
    if(d.patch && d.patch.borderRadius) selectedEl.style.borderRadius = d.patch.borderRadius;
    if(d.patch && d.patch.src !== undefined && selectedEl.tagName === 'IMG') selectedEl.setAttribute('src', d.patch.src);
    if(d.patch && d.patch.href !== undefined && selectedEl.tagName === 'A') selectedEl.setAttribute('href', d.patch.href);
  });
})();
</script>`;

/**
 * Áp dụng thay đổi từ Inspector vào chuỗi HTML gốc một cách an toàn (text, href, src, inline style).
 */
export function applyInspectorPatchToHtml(html = '', selected = null, patch = {}) {
  let next = String(html || '');
  if (!selected || !next) return next;

  // 1. Đổi nội dung chữ
  if (patch.text !== undefined && selected.text && patch.text !== selected.text && next.includes(selected.text)) {
    next = next.replace(selected.text, patch.text);
  }

  // 2. Đổi đường dẫn ảnh (src)
  if (patch.src !== undefined && selected.src && patch.src !== selected.src && next.includes(selected.src)) {
    next = next.replace(selected.src, patch.src);
  }

  // 3. Đổi đường dẫn link (href) cho nút/thẻ <a>
  if (patch.href !== undefined && selected.tag === 'a') {
    if (selected.href && next.includes(`href="${selected.href}"`)) {
      next = next.replace(`href="${selected.href}"`, `href="${patch.href}"`);
    } else if (selected.href && next.includes(`href='${selected.href}'`)) {
      next = next.replace(`href='${selected.href}'`, `href='${patch.href}'`);
    }
  }

  // 4. Đổi inline style (màu chữ, màu nền, cỡ chữ, căn lề, bo góc) bằng cách tìm thẻ chứa text/src tương ứng
  const stylePairs = [];
  if (patch.color) stylePairs.push(`color:${patch.color}`);
  if (patch.backgroundColor) stylePairs.push(`background-color:${patch.backgroundColor}`);
  if (patch.fontSize) stylePairs.push(`font-size:${patch.fontSize}`);
  if (patch.fontWeight) stylePairs.push(`font-weight:${patch.fontWeight}`);
  if (patch.textAlign) stylePairs.push(`text-align:${patch.textAlign}`);
  if (patch.borderRadius) stylePairs.push(`border-radius:${patch.borderRadius}`);

  if (stylePairs.length > 0) {
    const styleSnippet = stylePairs.join(';');
    const anchorToken = patch.text || selected.text || patch.src || selected.src;
    if (anchorToken) {
      const escapedAnchor = anchorToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const tag = selected.tag || '[a-z0-9]+';
      const re = new RegExp(`(<${tag}\\b[^>]*)(>[^<]*${escapedAnchor})`, 'i');
      if (re.test(next)) {
        next = next.replace(re, (full, openTag, rest) => {
          if (/style=["']/i.test(openTag)) {
            const updatedOpen = openTag.replace(/style=(["'])([\s\S]*?)\1/i, (_, q, existing) => {
              const cleaned = existing.trim().replace(/;$/, '');
              return `style=${q}${cleaned ? `${cleaned};` : ''}${styleSnippet};${q}`;
            });
            return `${updatedOpen}${rest}`;
          }
          return `${openTag} style="${styleSnippet};"${rest}`;
        });
      }
    }
  }

  return next;
}
