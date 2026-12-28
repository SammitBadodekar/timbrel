import "astro";

declare module "astro" {
  interface AstroClientDirectives {
    /** src/lib/client-settled.ts */
    "client:settled"?: boolean;
  }
}
