package com.fitos.supplier;

import com.fitos.common.security.Roles;
import com.fitos.supplier.SupplierDtos.SaveSupplierRequest;
import com.fitos.supplier.SupplierDtos.SupplierResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/suppliers")
@RequiredArgsConstructor
public class SupplierController {

    private final SupplierService supplierService;

    @GetMapping
    @PreAuthorize(Roles.STAFF)
    public List<SupplierResponse> list(
            @RequestParam(required = false) String search,
            @RequestParam(defaultValue = "false") boolean includeInactive) {
        return supplierService.list(search, includeInactive);
    }

    @GetMapping("/{id}")
    @PreAuthorize(Roles.STAFF)
    public SupplierResponse get(@PathVariable Long id) {
        return supplierService.get(id);
    }

    @PostMapping
    @PreAuthorize(Roles.STAFF)
    public ResponseEntity<SupplierResponse> create(@Valid @RequestBody SaveSupplierRequest request) {
        return new ResponseEntity<>(supplierService.create(request), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    @PreAuthorize(Roles.MANAGEMENT)
    public SupplierResponse update(@PathVariable Long id, @Valid @RequestBody SaveSupplierRequest request) {
        return supplierService.update(id, request);
    }

    @PatchMapping("/{id}/toggle")
    @PreAuthorize(Roles.MANAGEMENT)
    public SupplierResponse toggle(@PathVariable Long id) {
        return supplierService.toggle(id);
    }
}
