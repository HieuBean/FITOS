package com.fitos.promotion;

import com.fitos.common.security.Roles;
import com.fitos.promotion.PromotionDtos.PreviewPricingRequest;
import com.fitos.promotion.PromotionDtos.PricingPreviewResponse;
import com.fitos.promotion.PromotionDtos.PromotionAppliedOrder;
import com.fitos.promotion.PromotionDtos.PromotionResponse;
import com.fitos.promotion.PromotionDtos.SavePromotionRequest;
import com.fitos.security.StudioContext;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/promotions")
@RequiredArgsConstructor
public class PromotionController {

    private final PromotionService promotionService;

    @GetMapping
    @PreAuthorize(Roles.STAFF_OR_MEMBER)
    public List<PromotionResponse> list(@RequestParam(defaultValue = "false") boolean includeInactive) {
        return promotionService.list(includeInactive);
    }

    @GetMapping("/{id}")
    @PreAuthorize(Roles.STAFF)
    public PromotionResponse get(@PathVariable Long id) {
        return promotionService.get(id);
    }

    @GetMapping("/{id}/orders")
    @PreAuthorize(Roles.STAFF)
    public List<PromotionAppliedOrder> listAppliedOrders(@PathVariable Long id) {
        return promotionService.listAppliedOrders(id);
    }

    @PostMapping
    @PreAuthorize(Roles.MANAGEMENT)
    public ResponseEntity<PromotionResponse> create(@Valid @RequestBody SavePromotionRequest request) {
        return new ResponseEntity<>(promotionService.create(request), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    @PreAuthorize(Roles.MANAGEMENT)
    public PromotionResponse update(@PathVariable Long id, @Valid @RequestBody SavePromotionRequest request) {
        return promotionService.update(id, request);
    }

    @PatchMapping("/{id}/toggle")
    @PreAuthorize(Roles.MANAGEMENT)
    public PromotionResponse toggle(@PathVariable Long id) {
        return promotionService.toggle(id);
    }

    @DeleteMapping("/{id}")
    @PreAuthorize(Roles.MANAGEMENT)
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        promotionService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/preview")
    @PreAuthorize(Roles.STAFF_OR_MEMBER)
    public PricingPreviewResponse preview(@Valid @RequestBody PreviewPricingRequest request) {
        return promotionService.preview(StudioContext.currentStudioId(), request);
    }
}
