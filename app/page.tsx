import { redirect } from "next/navigation";

// The desk (same design and features as the Claude artifact) is served as a static page.
// The older React dashboard is kept at /classic.
export default function Home() {
  redirect("/desk.html");
}
