package com.fitos.controller;

import com.fitos.common.security.Roles;
import com.fitos.dto.commerce.PlanDtos.PlanResponse;
import com.fitos.dto.retail.RetailDtos.*;
import com.fitos.exception.BadRequestException;
import com.fitos.model.Customer;
import com.fitos.model.Order;
import com.fitos.model.Product;
import com.fitos.model.User;
import com.fitos.promotion.PromotionDtos.CartItemInput;
import com.fitos.promotion.PromotionDtos.PreviewPricingRequest;
import com.fitos.promotion.PromotionDtos.PricingPreviewResponse;
import com.fitos.promotion.PromotionDtos.PromotionResponse;
import com.fitos.promotion.PromotionDtos.VipStatus;
import com.fitos.promotion.PromotionService;
import com.fitos.repository.CustomerRepository;
import com.fitos.repository.OrderRepository;
import com.fitos.repository.ProductRepository;
import com.fitos.repository.ServicePlanRepository;
import com.fitos.repository.UserRepository;
import com.fitos.security.StudioContext;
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
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/member/shop")
@RequiredArgsConstructor
@PreAuthorize(Roles.STAFF_OR_MEMBER)
public class MemberShopController {

    private final ProductService productService;
    private final PlanService planService;
    private final PromotionService promotionService;
    private final RetailOrderService retailOrderService;
    private final CustomerRepository customerRepository;
    private final UserRepository userRepository;
    private final ProductRepository productRepository;
    private final ServicePlanRepository servicePlanRepository;
    private final OrderRepository orderRepository;

    public record ShopCatalogResponse(
            Long customerId,
            String customerName,
            VipStatus vipStatus,
            List<CategoryResponse> categories,
            List<ProductResponse> products,
            List<PlanResponse> plans,
            List<PromotionResponse> promotions
    ) {}

    public record MemberCartPreviewRequest(
            @NotEmpty List<@Valid RetailOrderItemRequest> items,
            String discountCode
    ) {}

    public record MemberCheckoutRequest(
            @NotEmpty List<@Valid RetailOrderItemRequest> items,
            String discountCode,
            @Pattern(regexp = "CASH|CARD|BANK_TRANSFER|VNPAY|MOMO|OTHER",
                    message = "Phương thức thanh toán không hợp lệ")
            String paymentMethod,
            @Size(max = 500) String notes,
            @Size(max = 64) String clientRequestId
    ) {}

    @GetMapping("/catalog")
    @Transactional
    public ShopCatalogResponse catalog() {
        Long studioId = StudioContext.currentStudioId();
        Customer customer = resolveOrCreateCurrentCustomer(studioId);
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, customer.getId());

        List<CategoryResponse> categories = productService.listCategories(false);
        List<ProductResponse> products = productService.searchProducts(null, null, true, 0, 100).content()
                .stream()
                .peek(p -> p.setCostPrice(null))
                .toList();
        List<PlanResponse> plans = planService.list(false);
        List<PromotionResponse> promotions = promotionService.list(false);

        return new ShopCatalogResponse(
                customer.getId(),
                customer.getFullName(),
                vip,
                categories,
                products,
                plans,
                promotions
        );
    }

    @PostMapping("/preview")
    @Transactional
    public PricingPreviewResponse preview(@Valid @RequestBody MemberCartPreviewRequest req) {
        Long studioId = StudioContext.currentStudioId();
        Customer customer = resolveOrCreateCurrentCustomer(studioId);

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
                customer.getId(),
                subtotal,
                Math.max(1, totalQty),
                req.discountCode(),
                null,
                promoItems
        ));
    }

    @PostMapping("/checkout")
    @Transactional
    public ResponseEntity<RetailOrderResponse> checkout(@Valid @RequestBody MemberCheckoutRequest req) {
        Long studioId = StudioContext.currentStudioId();
        Customer customer = resolveOrCreateCurrentCustomer(studioId);
        String method = (req.paymentMethod() == null || req.paymentMethod().isBlank())
                ? "BANK_TRANSFER" : req.paymentMethod();

        RetailOrderCreateRequest orderReq = RetailOrderCreateRequest.builder()
                .customerId(customer.getId())
                .items(req.items())
                .discountCode(req.discountCode())
                .paymentMethod(method)
                .shippingAddress(customer.getAddress())
                .notes(req.notes())
                .clientRequestId(req.clientRequestId())
                .autoSettle(false)
                .build();

        RetailOrderResponse created = sanitizeForCustomer(retailOrderService.createCustomerOrder(orderReq));
        return new ResponseEntity<>(created, HttpStatus.CREATED);
    }

    @GetMapping("/orders")
    @Transactional
    public List<RetailOrderResponse> myOrders() {
        Long studioId = StudioContext.currentStudioId();
        Customer customer = resolveOrCreateCurrentCustomer(studioId);
        List<Order> orders = orderRepository.findByCustomerIdAndStudioIdOrderByCreatedAtDesc(customer.getId(), studioId);
        return orders.stream()
                .filter(o -> !"RETAIL_RETURN".equalsIgnoreCase(o.getOrderType()))
                .limit(30)
                .map(retailOrderService::toResponse)
                .map(this::sanitizeForCustomer)
                .toList();
    }

    private RetailOrderResponse sanitizeForCustomer(RetailOrderResponse resp) {
        if (resp == null) return null;
        resp.setConfirmedEmployeeId(null);
        resp.setConfirmedByUserId(null);
        resp.setConfirmedByCode(null);
        resp.setConfirmedByName(null);
        return resp;
    }

    private Customer resolveOrCreateCurrentCustomer(Long studioId) {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UserPrincipal principal)) {
            throw new BadRequestException("Phiên đăng nhập không hợp lệ");
        }
        Long userId = principal.getId();
        return customerRepository.findByUserIdAndStudioId(userId, studioId)
                .orElseGet(() -> {
                    User user = userRepository.findById(userId)
                            .orElseThrow(() -> new BadRequestException("Không tìm thấy người dùng"));
                    String phone = (user.getPhone() != null && !user.getPhone().isBlank())
                            ? user.getPhone()
                            : "09" + String.format("%08d", userId % 100_000_000L);
                    if (customerRepository.findByPhoneAndStudioId(phone, studioId).isPresent()) {
                        phone = "09" + UUID.randomUUID().toString().replaceAll("[^0-9]", "").concat("00000000").substring(0, 8);
                    }
                    Customer created = Customer.builder()
                            .studioId(studioId)
                            .user(user)
                            .fullName(user.getFullName() != null && !user.getFullName().isBlank()
                                    ? user.getFullName() : user.getEmail())
                            .phone(phone)
                            .email(user.getEmail())
                            .status("ACTIVE")
                            .build();
                    return customerRepository.save(created);
                });
    }
}
