// Small declarations for pdfmake's browser bundles; no external @types package required.
declare module "pdfmake/build/pdfmake" {
  const pdfMake: unknown;
  export = pdfMake;
}
declare module "pdfmake/build/vfs_fonts" {
  const fonts: unknown;
  export = fonts;
}
