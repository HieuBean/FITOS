package com.fitos.employee;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface StudioEmployeeRepository extends JpaRepository<StudioEmployee, Long> {

    List<StudioEmployee> findByStudioIdOrderByEmployeeCodeAsc(Long studioId);

    List<StudioEmployee> findByStudioIdAndIsActiveTrueOrderByEmployeeCodeAsc(Long studioId);

    Optional<StudioEmployee> findByIdAndStudioId(Long id, Long studioId);

    Optional<StudioEmployee> findByStudioIdAndEmployeeCodeIgnoreCase(Long studioId, String employeeCode);

    boolean existsByStudioIdAndEmployeeCodeIgnoreCase(Long studioId, String employeeCode);
}
