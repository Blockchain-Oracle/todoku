"use client";

import { useEffect } from "react";

/**
 * Loads the page's dealt moments (tasteskill: letters-assemble and line-carries-colour, copied into
 * public/taste/moments) once React has hydrated, so the moments' own DOM changes (letters split into spans, a stage
 * added to a section) never meet React's first render. The loader mounts each [data-moment] once; reduced motion and
 * phones get the finished state.
 */
export function Moments() {
  useEffect(() => {
    if (document.querySelector("script[data-taste-moments]")) return;
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/taste/moments/moments.js";
    script.dataset.tasteMoments = "";
    document.body.append(script);
  }, []);
  return null;
}
