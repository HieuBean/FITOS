package com.fitos.supplier;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;

public final class SupplierDtos {
    private SupplierDtos() {}

    public record SaveSupplierRequest(
            @Size(max = 40) String code,
            @NotBlank(message = "Tên nhà cung cấp không được để trống")
            @Size(max = 150) String name,
            @Size(max = 100) String contactPerson,
            @Size(max = 25) String phone,
            @Email(message = "Email không hợp lệ")
            @Size(max = 120) String email,
            @Size(max = 255) String address,
            @Size(max = 40) String taxCode,
            @Size(max = 500) String note,
            Boolean isActive
    ) {}

    public record SupplierResponse(
            Long id,
            String code,
            String name,
            String contactPerson,
            String phone,
            String email,
            String address,
            String taxCode,
            String note,
            boolean isActive,
            long receiptCount,
            BigDecimal totalPurchased,
            Instant createdAt
    ) {}
}
