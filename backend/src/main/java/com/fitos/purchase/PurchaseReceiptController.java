package com.fitos.purchase;

import com.fitos.common.security.Roles;
import com.fitos.purchase.PurchaseReceiptDtos.Page;
import com.fitos.purchase.PurchaseReceiptDtos.Receipt;
import com.fitos.purchase.PurchaseReceiptDtos.SaveRequest;
import com.fitos.purchase.PurchaseReceiptDtos.StaffOption;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/purchase-receipts")
@RequiredArgsConstructor
@PreAuthorize(Roles.STAFF)
public class PurchaseReceiptController {
    private final PurchaseReceiptService service;

    @GetMapping("/staff")
    public List<StaffOption> staffOptions() {
        return service.listStaffOptions();
    }

    @PostMapping
    public ResponseEntity<Receipt> create(@Valid @RequestBody SaveRequest request) {
        return new ResponseEntity<>(service.create(request), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    public Receipt update(@PathVariable Long id, @Valid @RequestBody SaveRequest request) {
        return service.update(id, request);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDraft(@PathVariable Long id) {
        service.deleteDraft(id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/confirm")
    public Receipt confirm(@PathVariable Long id) { return service.confirm(id); }

    @GetMapping("/{id}")
    public Receipt get(@PathVariable Long id) { return service.get(id); }

    @GetMapping
    public Page list(@RequestParam(defaultValue = "0") int page,
                     @RequestParam(defaultValue = "20") int size,
                     @RequestParam(required = false) String keyword,
                     @RequestParam(required = false) String status,
                     @RequestParam(required = false) Long supplierId,
                     @RequestParam(required = false) Long responsibleUserId) {
        return service.list(page, size, keyword, status, supplierId, responsibleUserId);
    }
}
