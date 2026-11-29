package com.fitos.controller;

import com.fitos.common.security.Roles;
import com.fitos.exception.BadRequestException;
import com.fitos.exception.ResourceNotFoundException;
import com.fitos.security.StudioContext;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@RestController
@RequiredArgsConstructor
public class ProductImageController {

    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/svg+xml"
    );
    private static final long MAX_BYTES = 2 * 1024 * 1024L; // 2 MB

    private final JdbcTemplate jdbc;

    private record StoredImage(String contentType, byte[] data) {}

    @PostMapping(value = "/api/retail/products/upload-image", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize(Roles.MANAGEMENT)
    public Map<String, Object> uploadImage(@RequestParam("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Vui lòng chọn tệp hình ảnh");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new BadRequestException("Dung lượng ảnh tối đa 2 MB");
        }
        String contentType = file.getContentType() == null ? "" : file.getContentType().toLowerCase(Locale.ROOT);
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new BadRequestException("Định dạng ảnh không hỗ trợ (chỉ nhận PNG, JPG, WEBP, GIF, SVG)");
        }
        Long studioId = StudioContext.currentStudioId();
        try {
            byte[] bytes = file.getBytes();
            Long id = jdbc.queryForObject("""
                    INSERT INTO product_images (studio_id, file_name, content_type, data)
                    VALUES (?, ?, ?, ?)
                    RETURNING id
                    """, Long.class, studioId, file.getOriginalFilename(), contentType, bytes);
            return Map.of(
                    "id", id,
                    "imageUrl", "/api/public/product-images/" + id
            );
        } catch (IOException ex) {
            throw new BadRequestException("Không đọc được tệp ảnh tải lên");
        }
    }

    @GetMapping("/api/public/product-images/{id}")
    public ResponseEntity<byte[]> getImage(@PathVariable Long id) {
        List<StoredImage> rows = jdbc.query(
                "SELECT content_type, data FROM product_images WHERE id = ?",
                (rs, row) -> new StoredImage(rs.getString("content_type"), rs.getBytes("data")),
                id
        );
        if (rows.isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy ảnh sản phẩm: " + id);
        }
        StoredImage img = rows.get(0);
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_TYPE, img.contentType())
                .cacheControl(CacheControl.maxAge(Duration.ofDays(7)).cachePublic())
                .body(img.data());
    }
}
