package com.fitos.invoice;

import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class InvoiceDtos {
    private InvoiceDtos() {}

    public record SearchRequest(
            Integer page,
            Integer size,
            String keyword,
            String orderType,
            LocalDate from,
            LocalDate to,
            String customerKeyword,
            String employeeKeyword,
            String discountKeyword,
            BigDecimal minAmount,
            BigDecimal maxAmount,
            String matchMode
    ) {}

    public record UpdateNoteRequest(@Size(max = 1000) String notes) {}

    public record Summary(Long id, String reference, String orderType,
                          Long customerId, String customerName, String customerPhone,
                          String shippingAddress,
                          boolean customerIsVip, String customerVipLabel,
                          String employeeCode, String employeeName,
                          BigDecimal subtotalAmount, BigDecimal discountAmount,
                          String discountCode, String discountReason,
                          BigDecimal totalAmount, BigDecimal returnedAmount,
                          BigDecimal netAmount, String notes, Instant paidAt) {}

    public record Item(Long id, String itemType, Long productId, String name,
                       int quantity, BigDecimal unitPrice, BigDecimal totalPrice) {}

    public record Detail(Summary invoice, List<Item> items, List<Summary> returns) {}

    public record Page(List<Summary> content, long totalElements, int page, int size) {}
}
