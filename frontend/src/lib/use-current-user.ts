"use client";

import { useQuery } from "@tanstack/react-query";
import { authApi } from "@/lib/api";

/**
 * The signed-in user, including the role in the active workspace. Shared through
 * react-query so the shell and every page read the same answer.
 */
export function useCurrentUser() {
  return useQuery({
    queryKey: ["current-user"],
    queryFn: () => authApi.me(),
    staleTime: 60_000,
    retry: false,
  });
}

/**
 * Admin-only affordances (archive, credentials, webhook secrets, queue). The
 * API still enforces it; this only avoids showing a button that would 403.
 */
export function useIsAdmin(): boolean {
  const { data } = useCurrentUser();
  return data?.data.role === "admin";
}
