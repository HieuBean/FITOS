package com.fitos.employee;

import com.fitos.employee.StudioEmployeeDtos.EmployeeLookupResponse;
import com.fitos.employee.StudioEmployeeDtos.EmployeeResponse;
import com.fitos.employee.StudioEmployeeDtos.EmployeeUpsertRequest;
import com.fitos.exception.BadRequestException;
import com.fitos.security.StudioContext;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class StudioEmployeeServiceTest {

    @Mock
    private StudioEmployeeRepository repository;

    @InjectMocks
    private StudioEmployeeService service;

    @Test
    void lookupByNameAutoResolvesEmployeeCodeIgnoringVietnameseAccentsAndCase() {
        StudioEmployee emp1 = StudioEmployee.builder()
                .id(101L)
                .studioId(1L)
                .employeeCode("NV-0101")
                .fullName("Nguyễn Thị Minh Anh")
                .normalizedName("nguyen thi minh anh")
                .position("Lễ tân ca sáng")
                .isActive(true)
                .build();
        StudioEmployee emp2 = StudioEmployee.builder()
                .id(102L)
                .studioId(1L)
                .employeeCode("NV-0102")
                .fullName("Trần Hoàng Nam")
                .normalizedName("tran hoang nam")
                .position("Lễ tân ca chiều")
                .isActive(true)
                .build();

        when(repository.findByStudioIdAndIsActiveTrueOrderByEmployeeCodeAsc(1L))
                .thenReturn(List.of(emp1, emp2));

        EmployeeLookupResponse exactNoAccent = service.lookupByNameInStudio(1L, "nguyen thi minh anh");
        assertThat(exactNoAccent.matched()).isTrue();
        assertThat(exactNoAccent.resolvedEmployee()).isNotNull();
        assertThat(exactNoAccent.resolvedEmployee().employeeCode()).isEqualTo("NV-0101");
        assertThat(exactNoAccent.resolvedEmployee().fullName()).isEqualTo("Nguyễn Thị Minh Anh");

        EmployeeLookupResponse uniqueSuffix = service.lookupByNameInStudio(1L, "Hoàng Nam");
        assertThat(uniqueSuffix.matched()).isTrue();
        assertThat(uniqueSuffix.resolvedEmployee().employeeCode()).isEqualTo("NV-0102");
    }

    @Test
    void resolveRequiredForOrderConfirmationRejectsBlankAndUnknownNames() {
        StudioEmployee emp1 = StudioEmployee.builder()
                .id(101L)
                .studioId(1L)
                .employeeCode("NV-0101")
                .fullName("Nguyễn Thị Minh Anh")
                .normalizedName("nguyen thi minh anh")
                .position("Lễ tân ca sáng")
                .isActive(true)
                .build();
        when(repository.findByStudioIdAndIsActiveTrueOrderByEmployeeCodeAsc(1L))
                .thenReturn(List.of(emp1));
        when(repository.findByIdAndStudioId(101L, 1L)).thenReturn(Optional.of(emp1));

        assertThatThrownBy(() -> service.resolveRequiredForOrderConfirmation(1L, "   ", null))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Bắt buộc nhập họ và tên nhân viên");

        assertThatThrownBy(() -> service.resolveRequiredForOrderConfirmation(1L, "Người Lạ Không Có Mã", null))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("Không tìm thấy nhân viên");

        StudioEmployee resolved = service.resolveRequiredForOrderConfirmation(1L, "Nguyễn Thị Minh Anh", null);
        assertThat(resolved.getEmployeeCode()).isEqualTo("NV-0101");
    }

    @Test
    void createAutoGeneratesNextUniqueEmployeeCode() {
        StudioEmployee existing = StudioEmployee.builder()
                .id(105L)
                .studioId(1L)
                .employeeCode("NV-0105")
                .fullName("Võ Thanh Trúc")
                .normalizedName("vo thanh truc")
                .isActive(true)
                .build();
        when(repository.findByStudioIdOrderByEmployeeCodeAsc(1L)).thenReturn(List.of(existing));
        when(repository.existsByStudioIdAndEmployeeCodeIgnoreCase(1L, "NV-0106")).thenReturn(false);
        when(repository.save(any(StudioEmployee.class))).thenAnswer(inv -> {
            StudioEmployee saved = inv.getArgument(0);
            saved.setId(106L);
            return saved;
        });

        EmployeeResponse created = StudioContext.callWithStudio(1L, () ->
                service.create(new EmployeeUpsertRequest("Đặng Quốc Huy", "", "Lễ tân ca tối", "0909888777", true))
        );
        assertThat(created.employeeCode()).isEqualTo("NV-0106");
        assertThat(created.fullName()).isEqualTo("Đặng Quốc Huy");
    }
}
