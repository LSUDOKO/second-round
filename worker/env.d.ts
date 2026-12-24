/** The parts of Cloudflare's runtime that the service uses. */
declare module "cloudflare:workers" {
  export abstract class DurableObject<Env> {
    protected ctx: { storage: DurableStorage };
    protected env: Env;
    constructor(ctx: { storage: DurableStorage }, env: Env);
  }
  type DurableStorage = {
    get<T>(key: string): Promise<T | undefined>;
    put(key: string, value: unknown): Promise<void>;
    setAlarm(time: number): Promise<void>;
  };
}
declare module "*.wasm" {
  const bytes: ArrayBuffer;
  export default bytes;
}
