"use client";

import { useEffect } from "react";
import { accentFromPixels, accentVars } from "@/lib/theme";
import { wallpaperAccents } from "@/lib/look";

/** The accent a wallpaper gives, or null (a greyscale image, one that refuses CORS or fails to load). */
function decodeAccent(image: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 48;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, 48, 48);
        resolve(accentFromPixels(ctx.getImageData(0, 0, 48, 48).data));
      } catch {
        // tainted canvas
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = image;
  });
}

/**
 * The accents of the wallpapers this page has shown, each decoded once: the page's AutoAccent and the
 * look preview in settings share them, so a preview over a known wallpaper draws its accent at once.
 */
export const pageAccents = wallpaperAccents(decodeAccent);

/** Set --accent (and the text on it) on the page. */
export function setPageAccent(color: string) {
  for (const [v, value] of Object.entries(accentVars(color))) document.documentElement.style.setProperty(v, value);
}

/** Derive --accent from the wallpaper. Images that refuse CORS keep the server-rendered accent. */
export function AutoAccent({ image }: { image: string }) {
  useEffect(() => {
    let live = true;
    void pageAccents.get(image).then((color) => {
      if (live && color) setPageAccent(color);
    });
    return () => {
      live = false;
    };
  }, [image]);
  return null;
}
