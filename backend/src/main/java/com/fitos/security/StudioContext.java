package com.fitos.security;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.function.Supplier;

public final class StudioContext {
    private static final ThreadLocal<Long> PUBLIC_STUDIO = new ThreadLocal<>();

    private StudioContext() {}

    public static <T> T callWithStudio(Long studioId, Supplier<T> action) {
        Long previous = PUBLIC_STUDIO.get();
        PUBLIC_STUDIO.set(studioId);
        try {
            return action.get();
        } finally {
            if (previous == null) {
                PUBLIC_STUDIO.remove();
            } else {
                PUBLIC_STUDIO.set(previous);
            }
        }
    }

    public static Long currentStudioId() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getPrincipal() instanceof UserPrincipal principal
                && principal.getStudioId() != null) {
            return principal.getStudioId();
        }
        Long fallback = PUBLIC_STUDIO.get();
        if (fallback != null) {
            return fallback;
        }
        throw new org.springframework.security.access.AccessDeniedException("Studio context is required");
    }
}
