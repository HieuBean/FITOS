-- ============================================================================
-- V6.5: Gắn bộ hình ảnh sản phẩm minh họa chi tiết chuẩn Studio cho toàn bộ
--       danh mục sản phẩm bán lẻ (bao gồm cả nhóm sản phẩm Demo).
-- ============================================================================

UPDATE products
SET image_url = CASE UPPER(BTRIM(sku))
    WHEN 'WHEY-CONC-2K'     THEN '/assets/products/whey-conc-2k.svg'
    WHEN 'WHEY-ISO-18'      THEN '/assets/products/whey-iso-18.svg'
    WHEN 'CREA-300'         THEN '/assets/products/crea-300.svg'
    WHEN 'BCAA-300'         THEN '/assets/products/bcaa-300.svg'
    WHEN 'PREWO-300'        THEN '/assets/products/prewo-300.svg'
    WHEN 'WAT-AQUA-500'     THEN '/assets/products/wat-aqua-500.svg'
    WHEN 'DRK-STING-330'    THEN '/assets/products/drk-sting-330.svg'
    WHEN 'DRK-REVIVE-500'   THEN '/assets/products/drk-revive-500.svg'
    WHEN 'DRK-C2-500'       THEN '/assets/products/drk-c2-500.svg'
    WHEN 'ACC-GLOVE-01'     THEN '/assets/products/acc-glove-01.svg'
    WHEN 'ACC-BELT-4I'      THEN '/assets/products/acc-belt-4i.svg'
    WHEN 'ACC-BAND-S5'      THEN '/assets/products/acc-band-s5.svg'
    WHEN 'ACC-SHAKER-600'   THEN '/assets/products/acc-shaker-600.svg'
    WHEN 'ACC-TOWEL-MF'     THEN '/assets/products/acc-towel-mf.svg'
    WHEN 'ACC-STRAP-ID'     THEN '/assets/products/acc-strap-id.svg'
    WHEN 'DEMO-ISO-500'     THEN '/assets/products/demo-iso-500.svg'
    WHEN 'DEMO-PROTEIN-BAR' THEN '/assets/products/demo-protein-bar.svg'
    WHEN 'DEMO-SHAKER-750'  THEN '/assets/products/demo-shaker-750.svg'
    ELSE COALESCE(NULLIF(BTRIM(image_url), ''), '/assets/products/default-product.svg')
END;
