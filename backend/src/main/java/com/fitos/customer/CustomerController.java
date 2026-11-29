package com.fitos.customer;

import com.fitos.common.security.Roles;
import com.fitos.customer.dto.CustomerDtos.*;
import com.fitos.dto.common.PageResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/customers")
@RequiredArgsConstructor
public class CustomerController {

    private final CustomerService customerService;

    @GetMapping("/summary")
    @PreAuthorize(Roles.STAFF_OR_TRAINER)
    public CustomerSummaryKpi summary() {
        return customerService.summary();
    }

    @GetMapping
    @PreAuthorize(Roles.STAFF_OR_TRAINER)
    public PageResponse<CustomerListItem> list(@RequestParam(required = false) String search,
                                               @RequestParam(required = false) String membershipStatus,
                                               @RequestParam(required = false) Boolean vipOnly,
                                               @RequestParam(defaultValue = "0") int page,
                                               @RequestParam(defaultValue = "20") int size) {
        return customerService.list(search, membershipStatus, vipOnly, page, size);
    }

    @GetMapping("/{id}")
    @PreAuthorize(Roles.STAFF_OR_TRAINER)
    public CustomerDetailResponse get(@PathVariable Long id) {
        return customerService.getDetail(id);
    }

    @PostMapping
    @PreAuthorize(Roles.STAFF)
    public ResponseEntity<CustomerProfile> create(@Valid @RequestBody CreateCustomerRequest req) {
        return new ResponseEntity<>(customerService.create(req), HttpStatus.CREATED);
    }

    @PutMapping("/{id}")
    @PreAuthorize(Roles.STAFF)
    public CustomerProfile update(@PathVariable Long id, @Valid @RequestBody UpdateCustomerRequest req) {
        return customerService.update(id, req);
    }
}
