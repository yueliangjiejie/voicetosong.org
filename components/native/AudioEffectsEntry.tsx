"use client";

import dynamic from "next/dynamic";

// Keep the editor server-rendered on its own routes without shipping it to the song maker.
export default dynamic(() => import("./AudioEffectsTool"));
