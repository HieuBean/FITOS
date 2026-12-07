package com.fitos.invoice;

import com.fitos.common.security.Roles;
import com.fitos.invoice.InvoiceDtos.Detail;
import com.fitos.invoice.InvoiceDtos.Page;
import com.fitos.invoice.InvoiceDtos.SearchRequest;
import com.fitos.invoice.InvoiceDtos.UpdateNoteRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/invoices")
@RequiredArgsConstructor
@PreAuthorize(Roles.STAFF)
public class InvoiceController {
    private final InvoiceService service;

    @PostMapping("/search")
    public Page search(@RequestBody(required = false) SearchRequest request) {
        return service.search(request);
    }

    @GetMapping("/{id}")
    public Detail get(@PathVariable Long id) {
        return service.get(id);
    }

    @GetMapping("/{id}/export.pdf")
    public ResponseEntity<byte[]> exportPdf(@PathVariable Long id) {
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=fitos-invoice-" + id + ".pdf")
                .contentType(MediaType.APPLICATION_PDF)
                .body(service.exportPdf(id));
    }

    @PatchMapping("/{id}/note")
    public Detail updateNote(@PathVariable Long id, @Valid @RequestBody UpdateNoteRequest request) {
        return service.updateNote(id, request);
    }
}
