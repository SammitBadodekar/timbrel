import { QueryClient, queryOptions } from "@tanstack/react-query";
import { api } from "./api";
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000, refetchOnWindowFocus: false },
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
