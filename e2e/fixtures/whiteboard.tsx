import { createRoot } from "react-dom/client";
import { createMemoryArticle } from "../../src/features/library/preview/memory";
import { Whiteboard } from "../../src/features/library/whiteboard/Whiteboard";
import { setLocale } from "../../src/paraglide/runtime";
import "../../src/styles/base.css";

setLocale("zh", { reload: false });
const root = document.getElementById("root")!;
root.style.width = "100%";
const article = createMemoryArticle(location.href);
createRoot(root).render(<Whiteboard article={article} preview onBack={() => {}} />);
