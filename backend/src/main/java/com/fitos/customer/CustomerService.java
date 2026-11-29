package com.fitos.customer;

import com.fitos.customer.dto.CustomerDtos.*;
import com.fitos.dto.common.PageResponse;
import com.fitos.exception.BadRequestException;
import com.fitos.model.*;
import com.fitos.promotion.PromotionDtos.VipStatus;
import com.fitos.promotion.PromotionService;
import com.fitos.repository.*;
import com.fitos.security.StudioContext;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Subquery;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.stream.Collectors;
import java.util.stream.Stream;

@Service
@RequiredArgsConstructor
public class CustomerService {

    public static final String FILTER_NO_MEMBERSHIP = "NONE";
    private static final Set<String> ALLOWED_GOALS = Set.of(
            "WEIGHT_LOSS", "MUSCLE_GAIN", "GENERAL_FITNESS", "STRENGTH", "MOBILITY", "OTHER"
    );

    private final CustomerRepository customerRepository;
    private final MembershipRepository membershipRepository;
    private final PtPackageRepository ptPackageRepository;
    private final ServicePlanRepository planRepository;
    private final OrderRepository orderRepository;
    private final PaymentRepository paymentRepository;
    private final CustomerActivityQueries activityQueries;
    private final PromotionService promotionService;
    private final JdbcTemplate jdbc;
    private final Clock clock;

    @Transactional(readOnly = true)
    public CustomerSummaryKpi summary() {
        Long studioId = StudioContext.currentStudioId();
        Long totalCustomers = jdbc.queryForObject(
                "SELECT COUNT(*) FROM customers WHERE studio_id = ?", Long.class, studioId);
        Long activeMembers = jdbc.queryForObject("""
                SELECT COUNT(DISTINCT c.id) FROM customers c
                JOIN memberships m ON m.customer_id = c.id AND m.studio_id = c.studio_id
                WHERE c.studio_id = ? AND m.status = 'ACTIVE'
                """, Long.class, studioId);
        Long vipCustomers = jdbc.queryForObject("""
                SELECT COUNT(*) FROM customers c
                WHERE c.studio_id = ? AND (
                    c.is_vip_manual = TRUE OR
                    (COALESCE((SELECT SUM(o.total_amount) FROM orders o
                               WHERE o.studio_id = c.studio_id AND o.customer_id = c.id
                                 AND o.status = 'PAID' AND o.order_type <> 'RETAIL_RETURN'), 0)
                     - COALESCE((SELECT SUM(r.total_amount) FROM orders r
                                 WHERE r.studio_id = c.studio_id AND r.customer_id = c.id
                                   AND r.status = 'REFUNDED' AND r.order_type = 'RETAIL_RETURN'), 0)) >= ?
                )
                """, Long.class, studioId, PromotionService.VIP_THRESHOLD);
        BigDecimal totalRevenue = jdbc.queryForObject("""
                SELECT COALESCE(SUM(o.total_amount), 0)
                     - COALESCE((SELECT SUM(r.total_amount) FROM orders r
                                 WHERE r.studio_id = ? AND r.status = 'REFUNDED' AND r.order_type = 'RETAIL_RETURN'), 0)
                FROM orders o
                WHERE o.studio_id = ? AND o.status = 'PAID' AND o.order_type <> 'RETAIL_RETURN'
                """, BigDecimal.class, studioId, studioId);

        return new CustomerSummaryKpi(
                totalCustomers == null ? 0 : totalCustomers,
                activeMembers == null ? 0 : activeMembers,
                vipCustomers == null ? 0 : vipCustomers,
                totalRevenue == null ? BigDecimal.ZERO : totalRevenue
        );
    }

    @Transactional(readOnly = true)
    public PageResponse<CustomerListItem> list(String search, String membershipStatus, Boolean vipOnly, int page, int size) {
        Long studioId = StudioContext.currentStudioId();
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 100);

        Set<Long> vipFilterIds = null;
        if (Boolean.TRUE.equals(vipOnly)) {
            vipFilterIds = new HashSet<>(jdbc.query("""
                    SELECT c.id FROM customers c
                    WHERE c.studio_id = ? AND (
                        c.is_vip_manual = TRUE OR
                        (COALESCE((SELECT SUM(o.total_amount) FROM orders o
                                   WHERE o.studio_id = c.studio_id AND o.customer_id = c.id
                                     AND o.status = 'PAID' AND o.order_type <> 'RETAIL_RETURN'), 0)
                         - COALESCE((SELECT SUM(r.total_amount) FROM orders r
                                     WHERE r.studio_id = c.studio_id AND r.customer_id = c.id
                                       AND r.status = 'REFUNDED' AND r.order_type = 'RETAIL_RETURN'), 0)) >= ?
                    )
                    """, (rs, row) -> rs.getLong(1), studioId, PromotionService.VIP_THRESHOLD));
            if (vipFilterIds.isEmpty()) {
                return PageResponse.of(new PageImpl<>(List.of(), PageRequest.of(safePage, safeSize), 0), c -> null);
            }
        }

        final Set<Long> allowedVipIds = vipFilterIds;
        Specification<Customer> spec = studioSpec(studioId)
                .and(searchSpec(search))
                .and(membershipSpec(membershipStatus))
                .and((root, query, cb) -> allowedVipIds == null ? cb.conjunction() : root.get("id").in(allowedVipIds));

        Page<Customer> result = customerRepository.findAll(spec,
                PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt")));

        List<Long> ids = result.getContent().stream().map(Customer::getId).toList();
        Map<Long, Membership> current = currentMemberships(ids);
        Map<Long, String> planNames = planNames(current.values().stream().map(Membership::getPlanId));
        Map<Long, VipStatus> vipMap = promotionService.getVipStatusMap(studioId, ids);
        LocalDate today = LocalDate.now(clock);

        return PageResponse.of(result, c -> {
            Membership m = current.get(c.getId());
            VipStatus vip = vipMap.getOrDefault(c.getId(), PromotionService.buildVipStatus(BigDecimal.ZERO, 0, Boolean.TRUE.equals(c.getIsVipManual())));
            var cat = c.getCreatedAt() != null ? c.getCreatedAt().atOffset(ZoneOffset.UTC) : null;
            return new CustomerListItem(
                    c.getId(), c.getFullName(), c.getEmail(), c.getPhone(), c.getFitnessGoal(),
                    c.getGender(), c.getDateOfBirth(), c.getAddress(), c.getNotes(),
                    Boolean.TRUE.equals(c.getIsVipManual()),
                    vip.isVip(), vip.vipTier(), vip.vipLabel(), vip.vipDiscountPercent(),
                    vip.netSpent(), vip.paidOrders(), vip.amountToVip(),
                    cat,
                    m == null ? null : MembershipBrief.from(m, planNames.get(m.getPlanId()), today)
            );
        });
    }

    private Specification<Customer> studioSpec(Long studioId) {
        return (root, query, cb) -> cb.equal(root.get("studioId"), studioId);
    }

    private Specification<Customer> searchSpec(String search) {
        return (root, query, cb) -> {
            if (search == null || search.isBlank()) {
                return cb.conjunction();
            }
            String like = "%" + search.trim().toLowerCase(Locale.ROOT) + "%";
            return cb.or(
                    cb.like(cb.lower(root.get("fullName")), like),
                    cb.like(cb.lower(cb.coalesce(root.get("email"), "")), like),
                    cb.like(root.get("phone"), like));
        };
    }

    private Specification<Customer> membershipSpec(String status) {
        return (root, query, cb) -> {
            if (status == null || status.isBlank()) {
                return cb.conjunction();
            }
            Subquery<Long> sub = query.subquery(Long.class);
            var m = sub.from(Membership.class);
            sub.select(m.get("id"));
            if (FILTER_NO_MEMBERSHIP.equalsIgnoreCase(status)) {
                sub.where(cb.equal(m.get("customerId"), root.get("id")),
                        m.get("status").in("ACTIVE", "PAUSED"));
                return cb.not(cb.exists(sub));
            }
            Predicate p = cb.and(cb.equal(m.get("customerId"), root.get("id")),
                    cb.equal(cb.upper(m.get("status")), status.trim().toUpperCase(Locale.ROOT)));
            sub.where(p);
            return cb.exists(sub);
        };
    }

    @Transactional(readOnly = true)
    public CustomerDetailResponse getDetail(Long id) {
        Long studioId = StudioContext.currentStudioId();
        Customer c = find(id, studioId);
        LocalDate today = LocalDate.now(clock);

        List<Membership> memberships = membershipRepository.findByCustomerIdOrderByEndDateDesc(id);
        List<PtPackage> packages = ptPackageRepository.findByCustomerIdOrderByExpiresAtDesc(id);
        List<Order> orders = orderRepository.findTop20ByCustomerIdOrderByCreatedAtDesc(id);
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, id);

        Map<Long, String> planNames = planNames(Stream.concat(
                memberships.stream().map(Membership::getPlanId),
                packages.stream().map(PtPackage::getPlanId)));

        Map<Long, List<PaymentSummary>> paymentsByOrder = orders.isEmpty() ? Map.of()
                : paymentRepository.findByOrderIdInOrderByCreatedAtDesc(orders.stream().map(Order::getId).toList())
                .stream().collect(Collectors.groupingBy(Payment::getOrderId,
                        Collectors.mapping(PaymentSummary::from, Collectors.toList())));

        List<MembershipBrief> membershipBriefs = memberships.stream()
                .map(m -> MembershipBrief.from(m, planNames.get(m.getPlanId()), today)).toList();
        MembershipBrief currentMembership = pickCurrent(memberships)
                .map(m -> MembershipBrief.from(m, planNames.get(m.getPlanId()), today)).orElse(null);

        List<OrderResponse> orderResponses = orders.stream()
                .map(o -> OrderResponse.from(o, c.getFullName(), c.getEmail(),
                        paymentsByOrder.getOrDefault(o.getId(), List.of())))
                .toList();

        CustomerStats stats = new CustomerStats(
                vip.netSpent(),
                vip.paidOrders(),
                activityQueries.countBookings(id),
                activityQueries.visitsLast30Days(id),
                activityQueries.workoutsLast30Days(id),
                activityQueries.lastVisit(id));

        return new CustomerDetailResponse(
                CustomerProfile.from(c, vip),
                currentMembership,
                membershipBriefs,
                packages.stream().map(p -> PtPackageBrief.from(p, planNames.get(p.getPlanId()))).toList(),
                orderResponses,
                activityQueries.recentBookings(id),
                activityQueries.recentWorkouts(id),
                activityQueries.recentAttendance(id),
                stats);
    }

    @Transactional
    public CustomerProfile create(CreateCustomerRequest req) {
        Long studioId = StudioContext.currentStudioId();
        String phone = req.phone().trim();
        if (customerRepository.findByPhoneAndStudioId(phone, studioId).isPresent()) {
            throw new BadRequestException("Số điện thoại này đã được đăng ký cho khách hàng khác");
        }
        String email = trimOrNull(req.email());
        if (email != null && customerRepository.findByEmailAndStudioId(email, studioId).isPresent()) {
            throw new BadRequestException("Email này đã được sử dụng cho khách hàng khác");
        }
        Customer c = Customer.builder()
                .studioId(studioId)
                .fullName(req.fullName().trim())
                .phone(phone)
                .email(email)
                .dob(req.dateOfBirth())
                .gender(normalizeGender(req.gender()))
                .fitnessGoal(normalizeGoal(req.fitnessGoal()))
                .address(trimOrNull(req.address()))
                .notes(trimOrNull(req.notes()))
                .isVipManual(Boolean.TRUE.equals(req.isVipManual()))
                .status("ACTIVE")
                .build();
        c = customerRepository.save(c);
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, c.getId());
        return CustomerProfile.from(c, vip);
    }

    @Transactional
    public CustomerProfile update(Long id, UpdateCustomerRequest req) {
        Long studioId = StudioContext.currentStudioId();
        Customer c = find(id, studioId);
        String phone = req.phone() == null || req.phone().isBlank() ? c.getPhone() : req.phone().trim();
        if (phone != null && customerRepository.existsByPhoneAndIdNot(phone, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Số điện thoại đã được sử dụng bởi khách hàng khác");
        }
        String email = trimOrNull(req.email());
        c.setFullName(req.fullName().trim());
        c.setPhone(phone);
        if (req.email() != null) {
            c.setEmail(email);
        }
        c.setDateOfBirth(req.dateOfBirth());
        c.setGender(normalizeGender(req.gender()));
        c.setFitnessGoal(normalizeGoal(req.fitnessGoal()));
        if (req.address() != null) {
            c.setAddress(trimOrNull(req.address()));
        }
        c.setNotes(trimOrNull(req.notes()));
        if (req.isVipManual() != null) {
            c.setIsVipManual(req.isVipManual());
        }
        c = customerRepository.save(c);
        VipStatus vip = promotionService.getCustomerVipStatus(studioId, c.getId());
        return CustomerProfile.from(c, vip);
    }

    private Customer find(Long id, Long studioId) {
        return customerRepository.findByIdAndStudioId(id, studioId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Không tìm thấy khách hàng"));
    }

    private String normalizeGender(String gender) {
        if (gender == null || gender.isBlank()) return null;
        String g = gender.trim().toUpperCase(Locale.ROOT);
        return Set.of("MALE", "FEMALE", "OTHER").contains(g) ? g : null;
    }

    private String normalizeGoal(String goal) {
        if (goal == null || goal.isBlank()) return null;
        String g = goal.trim().toUpperCase(Locale.ROOT);
        return ALLOWED_GOALS.contains(g) ? g : "OTHER";
    }

    private String trimOrNull(String v) {
        return (v == null || v.isBlank()) ? null : v.trim();
    }

    static Optional<Membership> pickCurrent(List<Membership> memberships) {
        Comparator<Membership> byPriority = Comparator
                .comparingInt((Membership m) -> {
                    String st = m.getStatus() == null ? "" : m.getStatus().toUpperCase(Locale.ROOT);
                    return switch (st) {
                        case "ACTIVE" -> 0;
                        case "PAUSED" -> 1;
                        case "EXPIRED" -> 2;
                        default -> 3;
                    };
                })
                .thenComparing(Membership::getEndDate, Comparator.reverseOrder());
        return memberships.stream().min(byPriority);
    }

    private Map<Long, Membership> currentMemberships(List<Long> customerIds) {
        if (customerIds.isEmpty()) {
            return Map.of();
        }
        return membershipRepository.findByCustomerIdInOrderByEndDateDesc(customerIds).stream()
                .collect(Collectors.groupingBy(Membership::getCustomerId))
                .entrySet().stream()
                .map(e -> Map.entry(e.getKey(), pickCurrent(e.getValue())))
                .filter(e -> e.getValue().isPresent())
                .collect(Collectors.toMap(Map.Entry::getKey, e -> e.getValue().get()));
    }

    private Map<Long, String> planNames(Stream<Long> planIds) {
        Set<Long> ids = planIds.filter(Objects::nonNull).collect(Collectors.toSet());
        if (ids.isEmpty()) {
            return Map.of();
        }
        return planRepository.findAllById(ids).stream()
                .collect(Collectors.toMap(ServicePlan::getId, ServicePlan::getName, (a, b) -> a));
    }
}
