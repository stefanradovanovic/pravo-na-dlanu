declare module "wawoff2" {
  export function decompress(bytes: Uint8Array): Promise<Uint8Array>;
}
declare module "@resvg/resvg-wasm/index_bg.wasm" {
  const wasm: WebAssembly.Module;
  export default wasm;
}
