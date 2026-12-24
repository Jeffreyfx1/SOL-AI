/**
 * Stand-in for the Render node-server build only.
 * The real package is a Postgres build compiled to WASM. Instantiating it
 * takes about 475MB, which is over the 512MB instance. Preview and Vercel
 * still import the real package.
 */
export class PGlite {
  constructor() {
    throw new Error(
      "PGLite is not included in the Render server. Set DATABASE_URL to the Render Postgres internal URL.",
    );
  }
}
