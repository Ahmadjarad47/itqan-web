/** occt-import-js is served as a plain script from /vendor/occt (it is not bundled: its Node branches pull in fs and path). */
declare global {
  interface Window {
    occtimportjs?: (options?: { locateFile?: (file: string) => string }) => Promise<unknown>;
  }
}

export {};
