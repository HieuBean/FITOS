package com.fitos.controller;

import com.fitos.dto.commerce.PlanDtos.PlanResponse;
import com.fitos.dto.retail.RetailDtos.*;
import com.fitos.exception.BadRequestException;
import com.fitos.model.Customer;
import com.fitos.model.Product;
import com.fitos.promotion.PromotionDtos.CartItemInput;
import com.fitos.promotion.PromotionDtos.PreviewPricingRequest;
import com.fitos.promotion.PromotionDtos.PricingPreviewResponse;
import com.fitos.promotion.PromotionDtos.PromotionResponse;
import com.fitos.promotion.PromotionDtos.VipStatus;
import com.fitos.promotion.PromotionService;
import com.fitos.repository.CustomerRepository;
import com.fitos.repository.ProductRepository;
import com.fitos.repository.ServicePlanRepository;
import com.fitos.security.StudioContext;
import com.fitos.security.StudioResolver;
import com.fitos.security.UserPrincipal;
import com.fitos.service.PlanService;
import com.fitos.service.ProductService;
import com.fitos.service.RetailOrderService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Optional;

@RestController
@RequestMapping("/api/public/storefront")
@RequiredArgsConstructor
public class PublicStorefrontController {

    private final StudioResolver studioResolver;
    private final ProductService productService;
    private final PlanService planService;
    private final PromotionService promotionService;
    private final RetailOrderService retailOrderService;
    private final CustomerRepository customerRepository;
    private final ProductRepository productRepository;
    private final ServicePlanRepository servicePlanRepository;
    private final com.fitos.repository.OrderRepository orderRepository;

    /** Sản phẩm công khai hiển thị trên trang chủ bán hàng (không lộ giá vốn costPrice). */
    public record PublicProductItem(
            Long id,
            String sku,
            String barcode,
            String name,
            String description,
            Long categoryId,
            String categoryName,
            String unit,
            String unitLabel,
            BigDecimal sellPrice,
            BigDecimal vatRate,
            Integer stockQuantity,
            Boolean trackInventory,
            String imageUrl,
            boolean lowStock,
            boolean outOfStock
    ) {
        public static PublicProductItem from(ProductResponse p) {
            return new PublicProductItem(
                    p.getId(), p.getSku(), p.getBarcode(), p.getName(), p.getDescription(),
                    p.getCategoryId(), p.getCategoryName(), p.getUnit(), p.getUnitLabel(),
                    p.getSellPrice(), p.getVatRate(), p.getStockQuantity(), p.getTrackInventory(),
                    p.getImageUrl(), p.isLowStock(), p.isOutOfStock()
            );
        }
    }

    public record StorefrontCatalogResponse(
            Long studioId,
            List<CategoryResponse> categories,
            List<PublicProductItem> products,
            List<PlanResponse> plans,
            List<PromotionResponse> promotions,
            CustomerVipLookup loggedInCustomer
    ) {}

    public record CustomerVipLookup(
            boolean found,
            Long customerId,
            String fullName,
            String phone,
            String email,
            String address,
            VipStatus vip
    ) {}

    public record PublicPreviewRequest(
            @NotEmpty List<@Valid RetailOrderItemRequest> items,
            String discountCode,
            String customerPhone
    ) {}

    public record PublicCheckoutRequest(
            @Size(max = 100) String fullName,
            @Pattern(regexp = "^$|^[0-9+()\\-\\s]{8,20}$", message = "Số điện thoại không hợp lệ")
            String phone,
            @Size(max = 100) String email,
            @Size(max = 255) String address,
            @NotEmpty List<@Valid RetailOrderItemRequest> items,
            String discountCode,
            @Pattern(regexp = "CASH|CARD|BANK_TRANSFER|VNPAY|MOMO|OTHER",
                    message = "Phương thức thanh toán không hợp lệ")
            String paymentMethod,
            @Size(max = 500) String notes,
            @Size(max = 64) String clientRequestId
    ) {}

    @GetMapping("/catalog")
    @Transactional(readOnly = true)
    public StorefrontCatalogResponse catalog() {
        Long studioId = studioResolver.resolveForPublicRead(null);
        return StudioContext.callWithStudio(studioId, () -> {
            List<CategoryResponse> categories = productService.listCategories(false);
            List<PublicProductItem> products = productService.searchProducts(null, null, true, 0, 100)
                    .content().stream().map(PublicProductItem::from).toList();
            List<PlanResponse> plans = planService.list(false);
            List<PromotionResponse> promotions = promotionService.list(false);
            CustomerVipLookup current = resolveAuthenticatedCustomer(studioId).orElse(null);
            return new StorefrontCatalogResponse(studioId, categories, products, plans, promotions, current);
        });
    }

    @GetMapping("/vip-lookup")
    @Transactional(readOnly = true)
    public CustomerVipLookup lookupCustomerVip(@RequestParam(required = false) String phone) {
        Long studioId = studioResolver.resolveForPublicRead(null);
        Optional<CustomerVipLookup> authCust = resolveAuthenticatedCustomer(studioId);
        if ((phone == null || phone.isBlank()) && authCust.isPresent()) {
            return authCust.get();
        }
        if (phone == null || phone.isBlank()) {
            return new CustomerVipLookup(false, null, null, null, null, null,
                    PromotionService.buildVipStatus(BigDecimal.ZERO, 0, false));
        }
        String cleanPhone = phone.trim();
        Optional<Customer> found = customerRepository.findByPhoneAndStudioId(cleanPhone, studioId);
        if (found.isEmpty()) {
            return new CustomerVipLookup(false, null, null, cleanPhone, null, null,
                    PromotionService.buildVipStatus(BigDecimal.ZERO, 0, false));
        }
        Customer c = found.get();
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, c.getId());
        return new CustomerVipLookup(true, c.getId(), c.getFullName(), c.getPhone(), c.getEmail(), c.getAddress(), vip);
    }

    @PostMapping("/preview")
    @Transactional(readOnly = true)
    public PricingPreviewResponse preview(@Valid @RequestBody PublicPreviewRequest req) {
        Long studioId = studioResolver.resolveForPublicRead(null);
        Long customerId = resolveCustomerIdForPreview(studioId, req.customerPhone());

        BigDecimal subtotal = BigDecimal.ZERO;
        int totalQty = 0;
        List<CartItemInput> promoItems = new java.util.ArrayList<>();
        for (RetailOrderItemRequest line : req.items()) {
            int qty = line.getQuantity() == null ? 1 : line.getQuantity();
            if (line.getProductId() != null) {
                Product p = productRepository.findByIdAndStudioId(line.getProductId(), studioId)
                        .orElseThrow(() -> new BadRequestException("Sản phẩm không tồn tại"));
                subtotal = subtotal.add(p.getSellPrice().multiply(BigDecimal.valueOf(qty)));
                totalQty += qty;
                promoItems.add(new CartItemInput(p.getId(), p.getCategoryId(), null, qty, p.getSellPrice()));
            } else if (line.getPlanId() != null) {
                var plan = servicePlanRepository.findByIdAndStudioId(line.getPlanId(), studioId)
                        .orElseThrow(() -> new BadRequestException("Gói dịch vụ không tồn tại"));
                subtotal = subtotal.add(plan.getPrice().multiply(BigDecimal.valueOf(qty)));
                totalQty += qty;
                promoItems.add(new CartItemInput(null, null, plan.getId(), qty, plan.getPrice()));
            }
        }
        subtotal = subtotal.setScale(2, RoundingMode.HALF_UP);

        return promotionService.preview(studioId, new PreviewPricingRequest(
                customerId,
                subtotal,
                Math.max(1, totalQty),
                req.discountCode(),
                null,
                promoItems
        ));
    }

    @PostMapping("/checkout")
    @Transactional
    public ResponseEntity<RetailOrderResponse> checkout(@Valid @RequestBody PublicCheckoutRequest req) {
        Long studioId = studioResolver.resolveForPublicRead(null);
        return StudioContext.callWithStudio(studioId, () -> {
            Customer customer = resolveOrCreateCheckoutCustomer(studioId, req);
            String method = (req.paymentMethod() == null || req.paymentMethod().isBlank())
                    ? "BANK_TRANSFER" : req.paymentMethod();
            String effectiveAddress = (req.address() != null && !req.address().isBlank())
                    ? req.address().trim()
                    : (customer.getAddress() != null && !customer.getAddress().isBlank()
                        ? customer.getAddress().trim()
                        : null);
            String cleanNote = (req.notes() != null && !req.notes().isBlank())
                    ? req.notes().trim()
                    : "Đặt hàng trực tuyến trên trang Khách hàng FITOS";

            RetailOrderCreateRequest orderReq = RetailOrderCreateRequest.builder()
                    .customerId(customer.getId())
                    .items(req.items())
                    .discountCode(req.discountCode())
                    .paymentMethod(method)
                    .shippingAddress(effectiveAddress)
                    .notes(cleanNote)
                    .clientRequestId(req.clientRequestId())
                    .autoSettle(false)
                    .build();

            RetailOrderResponse created = sanitizeForCustomer(retailOrderService.createCustomerOrder(orderReq));
            return new ResponseEntity<>(created, HttpStatus.CREATED);
        });
    }

    /** Ẩn thông tin nhân sự nội bộ (Mã NV, Tên NV xác nhận) trên API công khai phía khách hàng. */
    private RetailOrderResponse sanitizeForCustomer(RetailOrderResponse resp) {
        if (resp == null) return null;
        resp.setConfirmedEmployeeId(null);
        resp.setConfirmedByUserId(null);
        resp.setConfirmedByCode(null);
        resp.setConfirmedByName(null);
        return resp;
    }

    @GetMapping("/orders")
    @Transactional(readOnly = true)
    public List<RetailOrderResponse> customerOrderHistory(
            @RequestParam(required = false) String phone,
            @RequestParam(required = false) List<String> refs) {
        Long studioId = studioResolver.resolveForPublicRead(null);
        return StudioContext.callWithStudio(studioId, () -> {
            java.util.LinkedHashMap<Long, com.fitos.model.Order> collected = new java.util.LinkedHashMap<>();

            // 1) Nếu hội viên đã đăng nhập: CHỈ trả về đơn hàng của chính tài khoản đó (cô lập tuyệt đối, không gộp theo SĐT/refs khác)
            Optional<CustomerVipLookup> authCust = resolveAuthenticatedCustomer(studioId);
            if (authCust.isPresent()) {
                Long authCustomerId = authCust.get().customerId();
                if (authCustomerId == null) {
                    return List.of();
                }
                return orderRepository.findByCustomerIdAndStudioIdOrderByCreatedAtDesc(authCustomerId, studioId)
                        .stream()
                        .filter(o -> !"RETAIL_RETURN".equalsIgnoreCase(o.getOrderType()))
                        .limit(50)
                        .map(retailOrderService::toResponse)
                        .map(this::sanitizeForCustomer)
                        .toList();
            }

            // 2) Khách vãng lai chưa đăng nhập: tra cứu theo SĐT mua hàng hoặc mã đơn lưu trên trình duyệt
            if (phone != null && !phone.isBlank()) {
                customerRepository.findByPhoneAndStudioId(phone.trim(), studioId).ifPresent(cust ->
                        orderRepository.findByCustomerIdAndStudioIdOrderByCreatedAtDesc(cust.getId(), studioId)
                                .stream()
                                .filter(o -> !"RETAIL_RETURN".equalsIgnoreCase(o.getOrderType()))
                                .forEach(o -> collected.put(o.getId(), o)));
            }

            if (refs != null) {
                for (String ref : refs) {
                    if (ref != null && !ref.isBlank()) {
                        orderRepository.findByOrderReference(ref.trim()).ifPresent(o -> {
                            if (java.util.Objects.equals(o.getStudioId(), studioId)
                                    && !"RETAIL_RETURN".equalsIgnoreCase(o.getOrderType())) {
                                collected.put(o.getId(), o);
                            }
                        });
                    }
                }
            }

            return collected.values().stream()
                    .sorted(java.util.Comparator.comparing(com.fitos.model.Order::getCreatedAt).reversed())
                    .limit(50)
                    .map(retailOrderService::toResponse)
                    .map(this::sanitizeForCustomer)
                    .toList();
        });
    }

    private Optional<CustomerVipLookup> resolveAuthenticatedCustomer(Long studioId) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal principal)) {
            return Optional.empty();
        }
        return customerRepository.findByUserIdAndStudioId(principal.getId(), studioId)
                .map(c -> new CustomerVipLookup(
                        true,
                        c.getId(),
                        c.getFullName(),
                        c.getPhone(),
                        c.getEmail(),
                        c.getAddress(),
                        promotionService.getCustomerVipStatus(studioId, c.getId())
                ));
    }

    private Long resolveCustomerIdForPreview(Long studioId, String phone) {
        if (phone != null && !phone.isBlank()) {
            Optional<Customer> byPhone = customerRepository.findByPhoneAndStudioId(phone.trim(), studioId);
            if (byPhone.isPresent()) {
                return byPhone.get().getId();
            }
        }
        return resolveAuthenticatedCustomer(studioId).map(CustomerVipLookup::customerId).orElse(null);
    }

    private Customer resolveOrCreateCheckoutCustomer(Long studioId, PublicCheckoutRequest req) {
        String phone = req.phone() == null ? "" : req.phone().trim();
        if (!phone.isBlank()) {
            Optional<Customer> existingByPhone = customerRepository.findByPhoneAndStudioId(phone, studioId);
            if (existingByPhone.isPresent()) {
                Customer c = existingByPhone.get();
                if (req.address() != null && !req.address().isBlank() && (c.getAddress() == null || c.getAddress().isBlank())) {
                    c.setAddress(req.address().trim());
                    customerRepository.save(c);
                }
                return c;
            }
        }

        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal principal) {
            Optional<Customer> byUser = customerRepository.findByUserIdAndStudioId(principal.getId(), studioId);
            if (byUser.isPresent()) {
                Customer c = byUser.get();
                if (req.address() != null && !req.address().isBlank() && (c.getAddress() == null || c.getAddress().isBlank())) {
                    c.setAddress(req.address().trim());
                    customerRepository.save(c);
                }
                return c;
            }
        }

        if (req.fullName() == null || req.fullName().isBlank() || phone.isBlank()) {
            throw new BadRequestException("Vui lòng nhập Họ tên và Số điện thoại nhận hàng (hoặc đăng nhập tài khoản Hội viên)");
        }

        String cleanEmail = (req.email() == null || req.email().isBlank()) ? null : req.email().trim();
        if (cleanEmail != null) {
            Optional<Customer> existingByEmail = customerRepository.findByEmailAndStudioId(cleanEmail, studioId);
            if (existingByEmail.isPresent()) {
                return existingByEmail.get();
            }
        }

        Customer created = Customer.builder()
                .studioId(studioId)
                .fullName(req.fullName().trim())
                .phone(phone)
                .email(cleanEmail)
                .address(req.address() == null || req.address().isBlank() ? null : req.address().trim())
                .status("ACTIVE")
                .build();
        return customerRepository.save(created);
    }

    private String buildOrderNote(String address, String note) {
        String a = address == null ? "" : address.trim();
        String n = note == null ? "" : note.trim();
        if (!a.isEmpty() && !n.isEmpty()) return "Đ/c: " + a + " | " + n;
        if (!a.isEmpty()) return "Đ/c nhận: " + a;
        if (!n.isEmpty()) return n;
        return "Đặt hàng trực tuyến trên trang Khách hàng FITOS";
    }
}
