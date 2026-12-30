import { QueryClient, queryOptions } from "@tanstack/react-query";
import { api, ApiError } from "./api";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // A 4xx (signed out, not found) says the same thing a second later.
      retry: (failures, error) =>
        failures < 1 &&
        !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});
/** `/me`: user, plan and feature flags. Plan hooks live in ./billing. */
export const meQuery = queryOptions({ queryKey: ["me"], queryFn: api.me });
export const songsQuery = queryOptions({
  queryKey: ["songs"],
  queryFn: api.songs,
});
export const songQuery = (id: string) =>
  queryOptions({ queryKey: ["song", id], queryFn: () => api.song(id) });
