package com.fitos.employee;

import com.fitos.common.security.Roles;
import com.fitos.employee.StudioEmployeeDtos.*;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/employees")
@RequiredArgsConstructor
@Tag(name = "Studio Employees", description = "Danh bạ nhân viên Studio & Cấp mã nhân viên riêng trong Database")
public class StudioEmployeeController {

    private final StudioEmployeeService employeeService;

    @GetMapping
    @PreAuthorize(Roles.STAFF_OR_TRAINER)
    @Operation(summary = "Danh sách nhân viên Studio kèm Mã NV riêng")
    public ResponseEntity<List<EmployeeResponse>> list(
            @RequestParam(defaultValue = "false") boolean includeInactive) {
        return ResponseEntity.ok(employeeService.list(includeInactive));
    }

    @GetMapping("/lookup")
    @PreAuthorize(Roles.STAFF_OR_TRAINER)
    @Operation(summary = "Tra cứu tên nhân viên để tự động điền Mã nhân viên khi xác nhận đơn hàng")
    public ResponseEntity<EmployeeLookupResponse> lookup(@RequestParam(defaultValue = "") String name) {
        return ResponseEntity.ok(employeeService.lookupByName(name));
    }

    @PostMapping
    @PreAuthorize(Roles.MANAGEMENT)
    @Operation(summary = "Cấp Mã nhân viên mới và lưu vào Database hệ thống")
    public ResponseEntity<EmployeeResponse> create(@Valid @RequestBody EmployeeUpsertRequest req) {
        return new ResponseEntity<>(employeeService.create(req), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    @PreAuthorize(Roles.MANAGEMENT)
    @Operation(summary = "Cập nhật thông tin nhân viên và Mã NV")
    public ResponseEntity<EmployeeResponse> update(@PathVariable Long id,
                                                   @Valid @RequestBody EmployeeUpsertRequest req) {
        return ResponseEntity.ok(employeeService.update(id, req));
    }

    @PatchMapping("/{id}/toggle")
    @PreAuthorize(Roles.MANAGEMENT)
    @Operation(summary = "Tạm ngưng hoặc kích hoạt lại Mã nhân viên")
    public ResponseEntity<EmployeeResponse> toggle(@PathVariable Long id) {
        return ResponseEntity.ok(employeeService.toggleActive(id));
    }
}
