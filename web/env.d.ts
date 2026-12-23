/// <reference types="vite/client" />

declare module "virtual:contract-reads" {
  const reads: import("./reads").ContractReads;
  export default reads;
}
