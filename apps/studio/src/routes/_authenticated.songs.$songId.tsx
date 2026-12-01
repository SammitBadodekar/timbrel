import { createFileRoute } from "@tanstack/react-router";
import Studio from "../components/Studio";
export const Route = createFileRoute("/_authenticated/songs/$songId")({
  component: SongStudio,
});
function SongStudio() {
  const { songId } = Route.useParams();
  return <Studio songId={songId} />;
}
