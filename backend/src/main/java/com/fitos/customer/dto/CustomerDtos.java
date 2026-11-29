package com.fitos.customer.dto;

import com.fitos.model.Customer;
import com.fitos.model.Membership;
import com.fitos.model.Order;
import com.fitos.model.Payment;
import com.fitos.model.PtPackage;
import com.fitos.promotion.PromotionDtos.VipStatus;
import jakarta.validation.constraints.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

public final class CustomerDtos {

    private CustomerDtos() {
    }

    // ------------------------------------------------------------ list (#30)

    public record MembershipBrief(Long id, Long planId, String planName, String status,
                                  LocalDate startDate, LocalDate endDate, long daysRemaining) {
        public static MembershipBrief from(Membership m, String planName, LocalDate today) {
            return new MembershipBrief(m.getId(), m.getPlanId(), planName, m.getStatus(), m.getStartDate(),
                    m.getEndDate(), m.daysRemaining(today));
        }
    }

    public record CustomerListItem(Long id, String fullName, String email, String phone, String fitnessGoal,
                                   String gender, LocalDate dateOfBirth, String address, String notes,
                                   boolean isVipManual, boolean isVip, String vipTier, String vipLabel,
                                   int vipDiscountPercent, BigDecimal totalSpent, long paidOrders,
                                   BigDecimal amountToVip, OffsetDateTime createdAt, MembershipBrief membership) {
    }

    public record CustomerSummaryKpi(long totalCustomers, long activeMembers, long vipCustomers,
                                     BigDecimal totalRevenue) {
    }

    // ------------------------------------------------------------ detail (#31)

    public record CustomerProfile(Long id, Long userId, Long leadId, String fullName, String email, String phone,
                                  LocalDate dateOfBirth, String gender, String fitnessGoal, String address,
                                  String notes, boolean isVipManual, boolean isVip, String vipTier, String vipLabel,
                                  int vipDiscountPercent, BigDecimal amountToVip,
                                  OffsetDateTime createdAt, OffsetDateTime updatedAt) {
        public static CustomerProfile from(Customer c, VipStatus vip) {
            OffsetDateTime cat = c.getCreatedAt() != null ? c.getCreatedAt().atOffset(ZoneOffset.UTC) : null;
            OffsetDateTime uat = c.getUpdatedAt() != null ? c.getUpdatedAt().atOffset(ZoneOffset.UTC) : null;
            return new CustomerProfile(
                    c.getId(), c.getUserId(), c.getLeadId(), c.getFullName(), c.getEmail(),
                    c.getPhone(), c.getDateOfBirth(), c.getGender(), c.getFitnessGoal(),
                    c.getAddress(), c.getNotes(),
                    Boolean.TRUE.equals(c.getIsVipManual()),
                    vip != null && vip.isVip(),
                    vip != null ? vip.vipTier() : "STANDARD",
                    vip != null ? vip.vipLabel() : "Thành viên",
                    vip != null ? vip.vipDiscountPercent() : 0,
                    vip != null ? vip.amountToVip() : new BigDecimal("5000000.00"),
                    cat, uat
            );
        }
    }

    public record PtPackageBrief(Long id, Long planId, String planName, String status,
                                 int totalSessions, int remainingSessions, LocalDate startDate,
                                 LocalDate expiryDate) {
        public static PtPackageBrief from(PtPackage p, String planName) {
            return new PtPackageBrief(p.getId(), p.getPlanId(), planName, p.getStatus(),
                    p.getTotalSessions() == null ? 0 : p.getTotalSessions(),
                    p.getRemainingSessions() == null ? 0 : p.getRemainingSessions(),
                    null, p.getExpiresAt());
        }
    }

    public record PaymentSummary(Long id, String transactionRef, BigDecimal amount, String paymentMethod,
                                 String status, Instant paidAt, String failureReason) {
        public static PaymentSummary from(Payment p) {
            return new PaymentSummary(p.getId(), p.getTransactionRef(), p.getAmount(),
                    p.getPaymentMethod(), p.getStatus(), p.getPaidAt(), null);
        }
    }

    public record OrderResponse(
            Long id,
            String orderReference,
            String orderType,
            Long customerId,
            String customerName,
            String customerEmail,
            String status,
            BigDecimal subtotalAmount,
            BigDecimal discountAmount,
            String discountCode,
            String discountReason,
            BigDecimal totalAmount,
            Instant createdAt,
            List<PaymentSummary> payments
    ) {
        public static OrderResponse from(Order o, String customerName, String customerEmail,
                                         List<PaymentSummary> payments) {
            return new OrderResponse(o.getId(), o.getOrderReference(), o.getOrderType(), o.getCustomerId(),
                    customerName, customerEmail, o.getStatus(), o.getSubtotalAmount(), o.getDiscountAmount(),
                    o.getDiscountCode(), o.getDiscountReason(), o.getTotalAmount(),
                    o.getCreatedAt(), payments);
        }
    }

    public record BookingItem(Long id, String className, OffsetDateTime sessionStart, String status,
                              OffsetDateTime bookedAt, Double noShowProbability) {
    }

    public record WorkoutItem(Long id, String title, OffsetDateTime startedAt, OffsetDateTime completedAt,
                              String status) {
    }

    public record AttendanceItem(Long id, OffsetDateTime checkedInAt, String source) {
    }

    public record CustomerStats(BigDecimal totalSpent, long paidOrders, long totalBookings,
                                long visitsLast30Days, long workoutsLast30Days, OffsetDateTime lastVisitAt) {
    }

    public record CustomerDetailResponse(
            CustomerProfile profile,
            MembershipBrief currentMembership,
            List<MembershipBrief> memberships,
            List<PtPackageBrief> ptPackages,
            List<OrderResponse> orders,
            List<BookingItem> bookings,
            List<WorkoutItem> workouts,
            List<AttendanceItem> attendance,
            CustomerStats stats
    ) {
    }

    // ------------------------------------------------------------ create / update (#32)

    public record CreateCustomerRequest(
            @NotBlank(message = "Họ tên không được để trống") @Size(max = 100) String fullName,
            @NotBlank(message = "Số điện thoại không được để trống")
            @Pattern(regexp = "^[0-9+()\\-\\s]{8,20}$", message = "Số điện thoại không hợp lệ") String phone,
            @Email(message = "Email không hợp lệ") @Size(max = 100) String email,
            @Past(message = "Ngày sinh phải ở quá khứ") LocalDate dateOfBirth,
            @Pattern(regexp = "^(MALE|FEMALE|OTHER)?$", message = "Giới tính không hợp lệ") String gender,
            @Size(max = 50) String fitnessGoal,
            @Size(max = 255) String address,
            @Size(max = 2000) String notes,
            Boolean isVipManual
    ) {
    }

    public record UpdateCustomerRequest(
            @NotBlank(message = "Họ tên không được để trống") @Size(max = 100) String fullName,
            @Pattern(regexp = "^[0-9+()\\-\\s]{8,20}$", message = "Số điện thoại không hợp lệ") String phone,
            @Email(message = "Email không hợp lệ") @Size(max = 100) String email,
            @Past(message = "Ngày sinh phải ở quá khứ") LocalDate dateOfBirth,
            @Pattern(regexp = "^(MALE|FEMALE|OTHER)?$", message = "Giới tính không hợp lệ") String gender,
            @Size(max = 50) String fitnessGoal,
            @Size(max = 255) String address,
            @Size(max = 2000) String notes,
            Boolean isVipManual
    ) {
    }
}
