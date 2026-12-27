import LibraryBrowser from "@/components/LibraryBrowser";
import { getStorageMode, listArrangements } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const arrangements = await listArrangements();
  const storageMode = getStorageMode();

  return (
    <LibraryBrowser
      initialArrangements={arrangements}
      storageMode={storageMode}
    />
  );
}
