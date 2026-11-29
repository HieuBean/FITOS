package com.fitos.employee;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;

public final class StudioEmployeeDtos {

    private StudioEmployeeDtos() {
    }

    public record EmployeeResponse(
            Long id,
            String employeeCode,
            String fullName,
            String position,
            String phone,
            boolean isActive,
            Instant createdAt
    ) {
        public static EmployeeResponse from(StudioEmployee e) {
            return new EmployeeResponse(
                    e.getId(),
                    e.getEmployeeCode(),
                    e.getFullName(),
                    e.getPosition(),
                    e.getPhone(),
                    Boolean.TRUE.equals(e.getIsActive()),
                    e.getCreatedAt()
            );
        }
    }

    public record EmployeeLookupResponse(
            String query,
            boolean matched,
            boolean ambiguous,
            String message,
            EmployeeResponse resolvedEmployee,
            List<EmployeeResponse> candidates
    ) {
    }

    public record EmployeeUpsertRequest(
            @NotBlank(message = "Họ và tên nhân viên không được để trống")
            @Size(min = 2, max = 120, message = "Họ và tên nhân viên từ 2 đến 120 ký tự")
            String fullName,

            @Pattern(regexp = "^$|^NV-[0-9A-Za-z_-]{3,24}$",
                    message = "Mã nhân viên phải bắt đầu bằng NV- (ví dụ: NV-0106) hoặc để trống để hệ thống tự cấp")
            String employeeCode,

            @Size(max = 60, message = "Chức vụ tối đa 60 ký tự")
            String position,

            @Size(max = 30, message = "Số điện thoại tối đa 30 ký tự")
            String phone,

            Boolean isActive
    ) {
    }
}
