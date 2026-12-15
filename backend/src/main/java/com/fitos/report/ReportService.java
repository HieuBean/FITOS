package com.fitos.report;

import com.fitos.report.dto.ReportDtos.*;
import com.fitos.security.StudioContext;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

/**
 * Task #68: Reports service for Sales, Memberships, and Classes.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ReportService {

    private final JdbcTemplate jdbc;

    public SalesReportResponse getSalesReport(LocalDate from, LocalDate to) {
        Long studioId = StudioContext.currentStudioId();
        LocalDate startDate = from != null ? from : LocalDate.now().minusDays(30);
        LocalDate endDate = to != null ? to : LocalDate.now();

        BigDecimal totalRevenue = BigDecimal.ZERO;
        long totalOrders = 0;

        String sqlTotals = """
                SELECT COALESCE(SUM(CASE WHEN status = 'PAID' AND order_type <> 'RETAIL_RETURN' THEN total_amount
                                         WHEN status = 'REFUNDED' AND order_type = 'RETAIL_RETURN' THEN -total_amount
                                         ELSE 0 END), 0) AS total_rev,
                       COUNT(*) FILTER (WHERE status = 'PAID' AND order_type <> 'RETAIL_RETURN') AS count
                FROM orders
                WHERE studio_id = ?
                  AND ((status = 'PAID' AND order_type <> 'RETAIL_RETURN' AND COALESCE(paid_at, created_at) >= ?::date AND COALESCE(paid_at, created_at) < (?::date + INTERVAL '1 day'))
                    OR (status = 'REFUNDED' AND order_type = 'RETAIL_RETURN' AND created_at >= ?::date AND created_at < (?::date + INTERVAL '1 day')))
                """;

        try {
            var row = jdbc.queryForMap(sqlTotals, studioId, startDate, endDate, startDate, endDate);
            Object revObj = row.get("total_rev");
            if (revObj instanceof BigDecimal bd) {
                totalRevenue = bd;
            } else if (revObj instanceof Number n) {
                totalRevenue = BigDecimal.valueOf(n.doubleValue()).setScale(2, RoundingMode.HALF_UP);
            }
            Object countObj = row.get("count");
            if (countObj instanceof Number n) {
                totalOrders = n.longValue();
            }
        } catch (DataAccessException e) {
            log.warn("Error reading orders for sales report: {}", e.getMessage());
        }

        BigDecimal aov = totalOrders > 0
                ? totalRevenue.divide(BigDecimal.valueOf(totalOrders), 2, RoundingMode.HALF_UP)
                : BigDecimal.ZERO;

        String sqlTimeline = """
                SELECT TO_CHAR(COALESCE(paid_at, created_at), 'YYYY-MM-DD') AS day,
                       COALESCE(SUM(CASE WHEN order_type = 'RETAIL_RETURN' THEN -total_amount ELSE total_amount END), 0) AS amount,
                       COUNT(*) FILTER (WHERE order_type <> 'RETAIL_RETURN') AS cnt
                FROM orders
                WHERE studio_id = ?
                  AND ((status = 'PAID' AND order_type <> 'RETAIL_RETURN' AND COALESCE(paid_at, created_at) >= ?::date AND COALESCE(paid_at, created_at) < (?::date + INTERVAL '1 day'))
                    OR (status = 'REFUNDED' AND order_type = 'RETAIL_RETURN' AND created_at >= ?::date AND created_at < (?::date + INTERVAL '1 day')))
                GROUP BY TO_CHAR(COALESCE(paid_at, created_at), 'YYYY-MM-DD')
                ORDER BY day ASC
                """;

        List<DailyRevenue> timeline = new ArrayList<>();
        try {
            timeline = jdbc.query(sqlTimeline, (rs, i) -> new DailyRevenue(
                    rs.getString("day"),
                    rs.getBigDecimal("amount"),
                    rs.getLong("cnt")
            ), studioId, startDate, endDate, startDate, endDate);
        } catch (DataAccessException e) {
            log.warn("Error reading daily sales: {}", e.getMessage());
        }

        String sqlBreakdown = """
                SELECT oi.item_name, COUNT(*) AS cnt, SUM(oi.total_price) AS total
                FROM order_items oi
                JOIN orders o ON o.id = oi.order_id AND o.studio_id = oi.studio_id
                WHERE o.studio_id = ?
                  AND o.status = 'PAID'
                  AND o.order_type <> 'RETAIL_RETURN'
                  AND COALESCE(o.paid_at, o.created_at) >= ?::date
                  AND COALESCE(o.paid_at, o.created_at) < (?::date + INTERVAL '1 day')
                GROUP BY oi.item_name
                ORDER BY total DESC
                """;

        List<PlanSalesBreakdown> breakdown = new ArrayList<>();
        try {
            breakdown = jdbc.query(sqlBreakdown, (rs, i) -> new PlanSalesBreakdown(
                    rs.getString("item_name"),
                    rs.getLong("cnt"),
                    rs.getBigDecimal("total")
            ), studioId, startDate, endDate);
        } catch (DataAccessException e) {
            log.warn("Error reading plan breakdown: {}", e.getMessage());
        }

        return new SalesReportResponse(totalRevenue, totalOrders, aov, timeline, breakdown);
    }

    public MembershipReportResponse getMembershipsReport() {
        Long studioId = StudioContext.currentStudioId();
        String sql = "SELECT status, COUNT(*) AS cnt FROM memberships WHERE studio_id = ? GROUP BY status";
        List<MembershipStatusCount> counts = new ArrayList<>();
        long active = 0, paused = 0, expired = 0, total = 0;

        try {
            counts = jdbc.query(sql, (rs, i) -> new MembershipStatusCount(
                    rs.getString("status"),
                    rs.getLong("cnt")
            ), studioId);
            for (MembershipStatusCount c : counts) {
                total += c.count();
                if ("ACTIVE".equalsIgnoreCase(c.status())) active = c.count();
                else if ("PAUSED".equalsIgnoreCase(c.status())) paused = c.count();
                else if ("EXPIRED".equalsIgnoreCase(c.status())) expired = c.count();
            }
        } catch (DataAccessException e) {
            log.warn("Error querying memberships report: {}", e.getMessage());
        }

        double retentionRate = total > 0 ? ((double) (active + paused) / total) * 100 : 100.0;
        return new MembershipReportResponse(active, paused, expired, total, counts, Math.round(retentionRate * 10.0) / 10.0);
    }

    public ClassesReportResponse getClassesReport() {
        Long studioId = StudioContext.currentStudioId();
        String sql = """
                SELECT c.name, COUNT(cs.id) AS sessions_cnt, COALESCE(SUM(cs.booked_count), 0) AS bookings_cnt,
                       COALESCE(AVG(NULLIF(cs.capacity, 0)), 20) AS avg_cap
                FROM classes c
                LEFT JOIN class_sessions cs ON cs.class_id = c.id AND cs.studio_id = c.studio_id
                WHERE c.studio_id = ?
                GROUP BY c.id, c.name
                ORDER BY bookings_cnt DESC
                """;

        List<ClassUtilization> topClasses = new ArrayList<>();
        long totalSessions = 0;
        long totalBookings = 0;

        try {
            topClasses = jdbc.query(sql, (rs, i) -> {
                long sessions = rs.getLong("sessions_cnt");
                long bookings = rs.getLong("bookings_cnt");
                double avgCap = rs.getDouble("avg_cap");
                double occ = (sessions > 0 && avgCap > 0) ? (bookings / (sessions * avgCap)) * 100.0 : 0.0;
                return new ClassUtilization(
                        rs.getString("name"),
                        sessions,
                        bookings,
                        Math.round(occ * 10.0) / 10.0
                );
            }, studioId);

            for (ClassUtilization u : topClasses) {
                totalSessions += u.totalSessions();
                totalBookings += u.totalBookings();
            }
        } catch (DataAccessException e) {
            log.warn("Error querying class report: {}", e.getMessage());
        }

        double overallOccupancy = totalSessions > 0 ? Math.min(100.0, (double) totalBookings / (totalSessions * 20.0) * 100.0) : 0.0;
        return new ClassesReportResponse(totalSessions, totalBookings, Math.round(overallOccupancy * 10.0) / 10.0, topClasses);
    }
}
