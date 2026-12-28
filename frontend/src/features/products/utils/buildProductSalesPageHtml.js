/**
 * Dựng sẵn HTML Trang bán hàng chuẩn Warm Editorial từ 1 Sản phẩm trong danh mục.
 * Chủ shop bấm 1 nút là có ngay trang giới thiệu đẹp (ảnh, giá, USP, mô tả, form đăng ký) để chỉnh sửa hoặc xuất bản.
 */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildProductSalesPageHtml(product) {
  const name = esc(product?.productName || product?.product_name || 'Sản phẩm mới');
  const price = esc(product?.price || (product?.priceAmount ? `${Number(product.priceAmount).toLocaleString('vi-VN')}đ` : 'Liên hệ'));
  const originalPrice = esc(product?.originalPrice || product?.original_price || '');
  const description = esc(
    product?.description ||
      'Sản phẩm chất lượng cao, hỗ trợ tư vấn 1-1 nhanh chóng và giao hàng toàn quốc.'
  );
  const usp = esc(
    product?.usp ||
      'Tư vấn tận tâm · Giao hàng nhanh toàn quốc · Bảo hành và hỗ trợ sau bán rõ ràng'
  );
  const category = esc(product?.category || 'SẢN PHẨM NỔI BẬT');
  const thumb = product?.thumbnailUrl || product?.thumbnail_url || '';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${name}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif; background: #FBF8F3; color: #141413; line-height: 1.6; }
    .wrap { max-width: 980px; margin: 0 auto; padding: 48px 20px 72px; }
    .badge { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; background: #FEF3C7; color: #9A3412; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; margin-bottom: 18px; }
    .hero { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 36px; align-items: center; background: #FFFFFF; border: 1px solid #ECE6DC; border-radius: 28px; padding: 36px; }
    @media (max-width: 768px) { .hero { grid-template-columns: 1fr; padding: 24px; } }
    h1 { font-size: clamp(28px, 4vw, 42px); line-height: 1.12; letter-spacing: -0.02em; margin-bottom: 14px; }
    .price-row { display: flex; align-items: baseline; gap: 12px; margin: 18px 0; }
    .price { font-size: 32px; font-weight: 700; color: #E85A1B; }
    .old-price { font-size: 16px; color: #8A847A; text-decoration: line-through; }
    .desc { color: #524E47; font-size: 15px; margin-bottom: 20px; white-space: pre-line; }
    .usp-box { background: #FBF8F3; border: 1px solid #ECE6DC; border-radius: 16px; padding: 16px 18px; font-size: 14px; color: #2B2926; margin-bottom: 24px; }
    .cta { display: inline-block; background: #E85A1B; color: #FFFFFF; text-decoration: none; font-weight: 600; font-size: 15px; padding: 14px 28px; border-radius: 999px; }
    .media { width: 100%; border-radius: 20px; object-fit: cover; border: 1px solid #ECE6DC; aspect-ratio: 4/3; background: #F4EFE6; }
    .order-card { margin-top: 32px; background: #0F1115; color: #FFFFFF; border-radius: 28px; padding: 36px; }
    .order-card h2 { font-size: 26px; margin-bottom: 8px; }
    .order-card p { color: #A8A29E; font-size: 14px; margin-bottom: 24px; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    @media (max-width: 640px) { .form-grid { grid-template-columns: 1fr; } }
    input, textarea { width: 100%; padding: 13px 16px; border-radius: 12px; border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.06); color: #FFFFFF; font-size: 14px; }
    textarea { margin-top: 14px; min-height: 90px; resize: vertical; }
    button[type="submit"] { margin-top: 16px; width: 100%; padding: 14px; border-radius: 999px; border: none; background: #E85A1B; color: #FFFFFF; font-size: 15px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <div>
        <span class="badge">${category}</span>
        <h1>${name}</h1>
        <div class="price-row">
          <span class="price">${price}</span>
          ${originalPrice ? `<span class="old-price">${originalPrice}</span>` : ''}
        </div>
        <p class="desc">${description}</p>
        <div class="usp-box">${usp}</div>
        <a href="#dat-hang" class="cta">Đăng ký nhận tư vấn ngay →</a>
      </div>
      <div>
        ${
          thumb
            ? `<img class="media" src="${esc(thumb)}" alt="${name}" />`
            : `<div class="media" style="display:flex;align-items:center;justify-content:center;color:#8A847A;font-size:14px;">Hình ảnh sản phẩm</div>`
        }
      </div>
    </section>

    <section id="dat-hang" class="order-card">
      <h2>Đặt mua / Nhận tư vấn nhanh</h2>
      <p>Để lại thông tin bên dưới, shop sẽ liên hệ xác nhận cho bạn qua Zalo hoặc điện thoại trong ít phút.</p>
      <form data-founderai-lead-form="true">
        <div class="form-grid">
          <input type="text" name="name" placeholder="Họ và tên của bạn *" required />
          <input type="tel" name="phone" placeholder="Số điện thoại / Zalo *" required />
        </div>
        <textarea name="note" placeholder="Ghi chú (số lượng, màu sắc, địa chỉ nhận hàng)..."></textarea>
        <button type="submit">Gửi thông tin đặt hàng</button>
      </form>
    </section>
  </div>
</body>
</html>`;
}
