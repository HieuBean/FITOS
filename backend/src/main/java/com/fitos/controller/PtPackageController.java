package com.fitos.controller;

import com.fitos.common.security.Roles;
import com.fitos.dto.PTDto;
import com.fitos.security.UserPrincipal;
import com.fitos.service.PTPackageService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/pt-packages")
@RequiredArgsConstructor
@Tag(name = "PT Package Management API", description = "Quản lý gói tập PT (Task 62)")
public class PtPackageController {

    private final PTPackageService ptPackageService;

    @GetMapping("/me")
    @PreAuthorize(Roles.MEMBER)
    @Operation(summary = "Lấy danh sách gói tập PT của hội viên đang đăng nhập")
    public ResponseEntity<List<PTDto.PackageResponse>> getMyPackages(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(ptPackageService.getPackagesForUser(principal.getId()));
    }

    @PatchMapping("/{id}/use")
    @PreAuthorize(Roles.FRONT_DESK_OR_TRAINER)
    @Operation(summary = "Trừ 1 buổi tập PT với Optimistic Locking (@Version chống race condition)")
    public ResponseEntity<PTDto.PackageResponse> usePackageSession(@PathVariable Long id) {
        return ResponseEntity.ok(ptPackageService.useSession(id));
    }
}
